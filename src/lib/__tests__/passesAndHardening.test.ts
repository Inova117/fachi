import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BRAND_WATERMARK, SUPPORT_EMAIL } from "@/lib/brand";
import { computeTelemetry } from "@/lib/forensicMetrics";
import { isValidPassFormat, normalizePassCode } from "@/lib/passStorage";
import { PLANS } from "@/lib/pricing";
import { getSampleChatText, SAMPLE_ME } from "@/lib/sampleChat";
import {
  consumePassCredit,
  createPass,
  generatePassCode,
  getPaidSession,
  getPass,
  getPassBySession,
  resetMemoryPassStore,
} from "@/lib/server/passStore";
import { founderModeAllowed } from "@/lib/server/payments";
import { POST as webhookPost } from "@/app/api/webhooks/payment/route";
import { computeChatFingerprint } from "@/lib/vaultStorage";
import { parseWhatsAppText } from "@/lib/whatsappParser";
import { computeThirtyDayRiskPct } from "@/components/PaywallSection";

const ORIG_ENV = { ...process.env };

function signStandardWebhook(secret: string, id: string, timestamp: string, body: string): string {
  const key = Buffer.from(secret, "utf8");
  const sig = crypto.createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
  return `v1,${sig}`;
}

beforeEach(() => {
  resetMemoryPassStore();
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
});

afterEach(() => {
  process.env = { ...ORIG_ENV };
});

describe("Bloque 1: marca, soporte, orden de planes y riesgo heurístico", () => {
  it("marca de agua y soporte por defecto", () => {
    expect(BRAND_WATERMARK).toBe("fachi.app · autopsia de chats");
    expect(SUPPORT_EMAIL).toBe("soporte@fachi.app");
  });

  it("ordena planes para móvil: $6.99 primero destacado, $9.99 segundo, $3.99 señuelo al final", () => {
    expect(PLANS.map((p) => p.id)).toEqual(["completa", "detective", "simple"]);
    expect(PLANS[0].usd).toBe(6.99);
    expect(PLANS[0].featured).toBe(true);
    expect(PLANS[1].usd).toBe(9.99);
    expect(PLANS[2].usd).toBe(3.99);
    expect(PLANS[2].secondary).toBe(true);
  });

  it("calcula un porcentaje heurístico real de riesgo a 30 días (nunca 00%)", () => {
    const chat = parseWhatsAppText(getSampleChatText());
    const t = computeTelemetry(chat, SAMPLE_ME);
    const risk = computeThirtyDayRiskPct(t);
    expect(risk).toBeGreaterThanOrEqual(14);
    expect(risk).toBeLessThanOrEqual(96);
    expect(risk).not.toBe(0);
  });
});

describe("Bloque 2: Pase de 3 chats (FCH-XXXX), Redis/dev-fallback y Modo Fundador estricto", () => {
  it("Modo Fundador solo funciona cuando NEXT_PUBLIC_FOUNDER_MODE === 'true'", () => {
    delete process.env.NEXT_PUBLIC_FOUNDER_MODE;
    expect(founderModeAllowed()).toBe(false);
    process.env.NEXT_PUBLIC_FOUNDER_MODE = "1";
    expect(founderModeAllowed()).toBe(false);
    process.env.NEXT_PUBLIC_FOUNDER_MODE = "false";
    expect(founderModeAllowed()).toBe(false);
    process.env.NEXT_PUBLIC_FOUNDER_MODE = "true";
    expect(founderModeAllowed()).toBe(true);
  });

  it("genera y normaliza códigos de 8 caracteres FCH-XXXX", () => {
    const code = generatePassCode();
    expect(code).toMatch(/^FCH-[A-Z0-9]{4}$/);
    expect(code).toHaveLength(8);
    expect(normalizePassCode("fch7k4m")).toBe("FCH-7K4M");
    expect(isValidPassFormat("fch-7k4m")).toBe(true);
    expect(isValidPassFormat("BAD-123")).toBe(false);
  });

  it("descuenta créditos 3 -> 2 -> 1 -> 0, es idempotente por sessionId/orderId/chatFingerprint y rechaza el 4to", async () => {
    const created = await createPass({
      plan: "detective",
      credits: 3,
      sessionId: "chk_test_1",
      orderId: "ord_test_1",
    });
    expect(created.code).toMatch(/^FCH-[A-Z0-9]{4}$/);
    expect(created.creditsRemaining).toBe(3);

    // Idempotencia por sessionId y por orderId
    const sameBySession = await createPass({ plan: "detective", credits: 3, sessionId: "chk_test_1" });
    const sameByOrder = await createPass({ plan: "detective", credits: 3, orderId: "ord_test_1" });
    expect(sameBySession.code).toBe(created.code);
    expect(sameByOrder.code).toBe(created.code);

    // Chat 1: 3 -> 2
    const c1 = await consumePassCredit(created.code, "fp_chat_1");
    expect(c1.ok).toBe(true);
    if (c1.ok) {
      expect(c1.consumed).toBe(true);
      expect(c1.pass.creditsRemaining).toBe(2);
    }

    // Re-abrir Chat 1 no vuelve a descontar crédito
    const c1Repeat = await consumePassCredit(created.code, "fp_chat_1");
    expect(c1Repeat.ok).toBe(true);
    if (c1Repeat.ok) {
      expect(c1Repeat.consumed).toBe(false);
      expect(c1Repeat.pass.creditsRemaining).toBe(2);
    }

    // Chat 2: 2 -> 1
    const c2 = await consumePassCredit(created.code, "fp_chat_2");
    expect(c2.ok && c2.pass.creditsRemaining).toBe(1);

    // Chat 3: 1 -> 0
    const c3 = await consumePassCredit(created.code, "fp_chat_3");
    expect(c3.ok && c3.pass.creditsRemaining).toBe(0);

    // Chat 4: agotado
    const c4 = await consumePassCredit(created.code, "fp_chat_4");
    expect(c4).toEqual({ ok: false, reason: "exhausted" });

    const loaded = await getPass(created.code);
    expect(loaded?.creditsRemaining).toBe(0);
  });

  it("la huella del chat es determinista y no contiene nombres", () => {
    const chat = parseWhatsAppText(getSampleChatText());
    const t = computeTelemetry(chat, SAMPLE_ME);
    const fp1 = computeChatFingerprint(t);
    const fp2 = computeChatFingerprint(t);
    expect(fp1).toBe(fp2);
    expect(fp1).toMatch(/^[0-9a-f]{16}$/);
    expect(fp1).not.toContain(SAMPLE_ME);
  });
});

describe("Polar.sh Webhook: verificación de firma e idempotencia", () => {
  const SECRET = "polar_whs_test_secret_1234567890";

  beforeEach(() => {
    process.env.POLAR_ACCESS_TOKEN = "polar_oat_test";
    process.env.POLAR_WEBHOOK_SECRET = SECRET;
    process.env.POLAR_SERVER = "sandbox";
    process.env.POLAR_PRODUCT_BASIC_ID = "prod_basic";
    process.env.POLAR_PRODUCT_FORENSIC_ID = "prod_forensic";
    process.env.POLAR_PRODUCT_DETECTIVE_ID = "prod_detective";
  });

  it("rechaza con 403 una firma inválida", async () => {
    const req = new Request("http://localhost:3000/api/webhooks/payment", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "webhook-id": "msg_invalid",
        "webhook-timestamp": String(Math.floor(Date.now() / 1000)),
        "webhook-signature": "v1,invalidsignature==",
      },
      body: JSON.stringify({ type: "order.paid", timestamp: new Date().toISOString(), data: {} }),
    });
    const res = await webhookPost(req);
    expect(res.status).toBe(403);
  });

  it("acepta order.paid válido y emite/mantiene un pase FCH-XXXX idempotente", async () => {
    const ts = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({
      type: "order.paid",
      timestamp: new Date().toISOString(),
      api_version: "2026-10",
      data: {
        id: "ord_polar_999",
        checkout_id: "chk_polar_999",
        product_id: "prod_detective",
        metadata: { planId: "detective", chatFingerprint: "abcdef0123456789" },
      },
    });
    const makeReq = (id: string) =>
      new Request("http://localhost:3000/api/webhooks/payment", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "webhook-id": id,
          "webhook-timestamp": ts,
          "webhook-signature": signStandardWebhook(SECRET, id, ts, body),
        },
        body,
      });

    const r1 = await webhookPost(makeReq("msg_1"));
    expect(r1.status).toBe(200);
    const j1 = (await r1.json()) as { handled: boolean; passCode?: string };
    expect(j1.handled).toBe(true);
    expect(j1.passCode).toMatch(/^FCH-[A-Z0-9]{4}$/);

    // Reintento del webhook devuelve exactamente el mismo código sin duplicar
    const r2 = await webhookPost(makeReq("msg_2"));
    expect(r2.status).toBe(200);
    const j2 = (await r2.json()) as { passCode?: string };
    expect(j2.passCode).toBe(j1.passCode);

    const byCheckout = await getPassBySession("chk_polar_999");
    expect(byCheckout?.code).toBe(j1.passCode);
    expect(byCheckout?.creditsRemaining).toBe(3);

    const paid = await getPaidSession("chk_polar_999");
    expect(paid?.plan).toBe("detective");
    expect(paid?.passCode).toBe(j1.passCode);
  });

  it("acepta checkout.updated con status succeeded y registra la sesión pagada", async () => {
    const ts = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({
      type: "checkout.updated",
      timestamp: new Date().toISOString(),
      api_version: "2026-10",
      data: {
        id: "chk_forensic_77",
        status: "succeeded",
        product_id: "prod_forensic",
        metadata: { planId: "completa", chatFingerprint: "1122334455667788" },
      },
    });
    const req = new Request("http://localhost:3000/api/webhooks/payment", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "webhook-id": "msg_chk_77",
        "webhook-timestamp": ts,
        "webhook-signature": signStandardWebhook(SECRET, "msg_chk_77", ts, body),
      },
      body,
    });

    const res = await webhookPost(req);
    expect(res.status).toBe(200);
    const paid = await getPaidSession("chk_forensic_77");
    expect(paid?.plan).toBe("completa");
  });
});
