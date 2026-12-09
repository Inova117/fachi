/**
 * Capa de pagos con Polar.sh (Embedded Checkout + Webhooks) y pases FCH-XXXX.
 *
 * Variables de entorno de Polar:
 *   - POLAR_ACCESS_TOKEN
 *   - POLAR_WEBHOOK_SECRET
 *   - POLAR_SERVER ("sandbox" | "production", por defecto "production")
 *   - POLAR_PRODUCT_BASIC_ID      -> plan "simple"    ($3.99)
 *   - POLAR_PRODUCT_FORENSIC_ID   -> plan "completa"  ($6.99)
 *   - POLAR_PRODUCT_DETECTIVE_ID  -> plan "detective" ($9.99)
 *
 * Modo Fundador: funciona ÚNICAMENTE cuando `NEXT_PUBLIC_FOUNDER_MODE=true`.
 */
import { createPolar, webhooks, type Environment } from "@polar-sh/sdk/2026-10";
import { PLANS, type PlanId } from "../pricing";
import {
  consumePassCredit,
  createPass,
  getPaidSession,
  getPass,
  recordPaidSession,
  toPublicPass,
  type PublicPassInfo,
} from "./passStore";

export type ProviderId = "polar";

export interface CheckoutSession {
  url: string;
  sessionId: string;
  plan: PlanId;
  embed: boolean;
}

export interface WebhookEventHandled {
  eventType: string;
  sessionId: string;
  orderId?: string;
  plan: PlanId;
  chatFingerprint?: string;
  passCode?: string;
}

export interface PaymentProvider {
  id: ProviderId;
  createCheckout(input: {
    plan: PlanId;
    embedOrigin: string;
    successUrl: string;
    returnUrl: string;
    chatFingerprint?: string;
  }): Promise<CheckoutSession>;
  /** Verifica la firma de Polar y procesa `order.paid` / `checkout.updated` (succeeded). */
  parseWebhook(request: Request): Promise<WebhookEventHandled | null>;
  /** Plan pagado para una sesión (Redis primero, Polar API como respaldo inmediato). */
  getPaidPlan(sessionId: string): Promise<PlanId | null>;
}

export class PaymentsNotConfiguredError extends Error {
  constructor(message = "Todavía no hay un proveedor de pagos conectado.") {
    super(message);
    this.name = "PaymentsNotConfiguredError";
  }
}

export { webhooks as polarWebhooks };

function getPolarEnvironment(): Environment {
  return process.env.POLAR_SERVER?.trim().toLowerCase() === "sandbox" ? "sandbox" : "production";
}

export function getPolarProductMap(): Record<PlanId, string> {
  return {
    simple: process.env.POLAR_PRODUCT_BASIC_ID?.trim() ?? "",
    completa: process.env.POLAR_PRODUCT_FORENSIC_ID?.trim() ?? "",
    detective: process.env.POLAR_PRODUCT_DETECTIVE_ID?.trim() ?? "",
  };
}

export function resolvePlanFromPolar(
  metadata?: Record<string, unknown> | null,
  productId?: string | null,
): PlanId | null {
  const fromMeta = metadata?.planId;
  if (isPlanId(fromMeta)) return fromMeta;
  if (productId) {
    const map = getPolarProductMap();
    for (const [plan, id] of Object.entries(map) as [PlanId, string][]) {
      if (id && id === productId) return plan;
    }
  }
  return null;
}

function createPolarProvider(): PaymentProvider | null {
  const accessToken = process.env.POLAR_ACCESS_TOKEN?.trim();
  if (!accessToken) return null;

  const client = createPolar({
    accessToken,
    environment: getPolarEnvironment(),
  });

  return {
    id: "polar",

    async createCheckout(input) {
      const productId = getPolarProductMap()[input.plan];
      if (!productId) {
        throw new PaymentsNotConfiguredError(
          `Falta el ID de producto de Polar para el plan "${input.plan}".`,
        );
      }
      const metadata: Record<string, string> = { planId: input.plan };
      if (input.chatFingerprint) {
        metadata.chatFingerprint = input.chatFingerprint.slice(0, 64);
      }

      const checkout = await client.checkouts.create({
        products: [productId],
        embed_origin: input.embedOrigin,
        success_url: input.successUrl,
        return_url: input.returnUrl,
        metadata,
      });

      return {
        url: checkout.url,
        sessionId: checkout.id,
        plan: input.plan,
        embed: true,
      };
    },

    async parseWebhook(request) {
      const secret = process.env.POLAR_WEBHOOK_SECRET?.trim();
      if (!secret) {
        throw new PaymentsNotConfiguredError("Falta POLAR_WEBHOOK_SECRET para validar webhooks.");
      }

      const rawBody = await request.text();
      const event = await webhooks.validateEvent(
        rawBody,
        {
          "webhook-id": request.headers.get("webhook-id") ?? "",
          "webhook-timestamp": request.headers.get("webhook-timestamp") ?? "",
          "webhook-signature": request.headers.get("webhook-signature") ?? "",
        },
        secret,
      );

      let sessionId = "";
      let orderId: string | undefined;
      let plan: PlanId | null = null;
      let chatFingerprint: string | undefined;

      if (event.type === "order.paid") {
        const order = event.data;
        orderId = order.id;
        sessionId = order.checkout_id || order.id;
        const meta = order.metadata as Record<string, unknown> | undefined;
        plan = resolvePlanFromPolar(meta, order.product_id);
        chatFingerprint = typeof meta?.chatFingerprint === "string" ? meta.chatFingerprint : undefined;
      } else if (event.type === "checkout.updated" && event.data.status === "succeeded") {
        const checkout = event.data;
        sessionId = checkout.id;
        const meta = checkout.metadata as Record<string, unknown> | undefined;
        plan = resolvePlanFromPolar(meta, checkout.product_id);
        chatFingerprint = typeof meta?.chatFingerprint === "string" ? meta.chatFingerprint : undefined;
      } else {
        return null;
      }

      if (!sessionId || !plan) return null;

      let passCode: string | undefined;
      if (plan === "detective") {
        const pass = await createPass({
          plan: "detective",
          credits: 3,
          sessionId,
          orderId,
        });
        passCode = pass.code;
      }

      await recordPaidSession({
        sessionId,
        orderId,
        plan,
        chatFingerprint,
        passCode,
      });

      return {
        eventType: event.type,
        sessionId,
        orderId,
        plan,
        chatFingerprint,
        passCode,
      };
    },

    async getPaidPlan(sessionId) {
      const id = sessionId.trim();
      if (!id) return null;

      // 1) Consulta instantánea en Upstash Redis (poblado por el webhook).
      const cached = await getPaidSession(id);
      if (cached) return cached.plan;

      // 2) Respaldo directo contra Polar API por si el overlay disparó `success`
      //    unos milisegundos antes de que llegara el webhook a Vercel.
      try {
        const checkout = await client.checkouts.get(id);
        if (checkout.status !== "succeeded") return null;
        const meta = checkout.metadata as Record<string, unknown> | undefined;
        const plan = resolvePlanFromPolar(meta, checkout.product_id);
        if (!plan) return null;

        let passCode: string | undefined;
        if (plan === "detective") {
          const pass = await createPass({ plan: "detective", credits: 3, sessionId: checkout.id });
          passCode = pass.code;
        }
        await recordPaidSession({
          sessionId: checkout.id,
          plan,
          chatFingerprint: typeof meta?.chatFingerprint === "string" ? meta.chatFingerprint : undefined,
          passCode,
        });
        return plan;
      } catch {
        return null;
      }
    },
  };
}

/** Devuelve el adaptador Polar activo si `POLAR_ACCESS_TOKEN` está configurado. */
export function getProvider(): PaymentProvider | null {
  return createPolarProvider();
}

/** Modo Fundador: funciona ÚNICAMENTE cuando `NEXT_PUBLIC_FOUNDER_MODE=true`. */
export function founderModeAllowed(): boolean {
  return process.env.NEXT_PUBLIC_FOUNDER_MODE === "true";
}

const RANK: Record<PlanId, number> = { simple: 0, completa: 1, detective: 2 };

export type ReportAuthResult =
  | { ok: true; pass?: PublicPassInfo }
  | { ok: false; status: number; error: string };

/**
 * Verifica y (si aplica) consume 1 crédito de Pase Detective (`FCH-XXXX`) para
 * desbloquear un expediente. Si el pago es nuevo para `detective`, emite un
 * código `FCH-XXXX` de 3 chats de forma idempotente y consume el primero (`3 → 2`).
 */
export async function authorizeReportRequest(
  request: Request,
  plan: PlanId,
  chatFingerprint?: string,
): Promise<ReportAuthResult> {
  const rawPass = request.headers.get("x-fachi-pass")?.trim();
  if (rawPass) {
    const existing = await getPass(rawPass);
    if (!existing) {
      return { ok: false, status: 402, error: "Código de pase no encontrado. Revisa que sea formato FCH-XXXX." };
    }
    if (RANK[existing.plan] < RANK[plan]) {
      return { ok: false, status: 402, error: "Tu pase no cubre este plan." };
    }
    const res = await consumePassCredit(existing.code, chatFingerprint);
    if (!res.ok) {
      return {
        ok: false,
        status: 402,
        error:
          res.reason === "exhausted"
            ? `Tu pase ${existing.code} ya usó sus ${existing.creditsTotal} chats disponibles.`
            : "Código de pase inválido.",
      };
    }
    return { ok: true, pass: res.pass };
  }

  if (request.headers.get("x-fachi-founder") === "1" && founderModeAllowed()) {
    if (plan === "detective") {
      const created = await createPass({ plan: "detective", credits: 3 });
      const res = await consumePassCredit(created.code, chatFingerprint);
      return { ok: true, pass: res.ok ? res.pass : toPublicPass(created) };
    }
    return { ok: true };
  }

  const sessionId = request.headers.get("x-fachi-session")?.trim();
  const provider = getProvider();
  if (!sessionId || !provider) {
    return { ok: false, status: 402, error: "Pago no verificado para este plan." };
  }

  const paid = await provider.getPaidPlan(sessionId);
  if (paid === null || RANK[paid] < RANK[plan]) {
    return { ok: false, status: 402, error: "Pago no verificado para este plan." };
  }

  if (paid === "detective") {
    const passRecord = await createPass({ plan: "detective", credits: 3, sessionId });
    const res = await consumePassCredit(passRecord.code, chatFingerprint);
    if (!res.ok) {
      return { ok: false, status: 402, error: `Tu pase ${passRecord.code} ya no tiene créditos disponibles.` };
    }
    return { ok: true, pass: res.pass };
  }

  return { ok: true };
}

/**
 * Comprueba acceso sin consumir créditos de chat (usado por `/api/reply-simulator`).
 */
export async function resolveEntitlement(request: Request, plan: PlanId): Promise<boolean> {
  if (request.headers.get("x-fachi-founder") === "1" && founderModeAllowed()) return true;

  const rawPass = request.headers.get("x-fachi-pass")?.trim();
  if (rawPass) {
    const pass = await getPass(rawPass);
    if (pass && RANK[pass.plan] >= RANK[plan]) return true;
  }

  const sessionId = request.headers.get("x-fachi-session")?.trim();
  const provider = getProvider();
  if (!sessionId || !provider) return false;
  const paid = await provider.getPaidPlan(sessionId);
  return paid !== null && RANK[paid] >= RANK[plan];
}

export function isPlanId(v: unknown): v is PlanId {
  return typeof v === "string" && PLANS.some((p) => p.id === v);
}
