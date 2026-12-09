import { NextResponse } from "next/server";
import { getProvider, isPlanId, PaymentsNotConfiguredError } from "@/lib/server/payments";

function safeOrigin(candidate: unknown, fallback: string): string {
  if (typeof candidate === "string" && candidate.trim()) {
    try {
      const u = new URL(candidate.trim());
      if (u.protocol === "http:" || u.protocol === "https:") return u.origin;
    } catch {
      // ignore invalid origin
    }
  }
  return fallback;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    plan?: unknown;
    chatFingerprint?: unknown;
    embedOrigin?: unknown;
  } | null;

  if (!body || !isPlanId(body.plan)) {
    return NextResponse.json({ error: "Plan inválido." }, { status: 400 });
  }

  const provider = getProvider();
  if (!provider) {
    return NextResponse.json(
      { error: "payments_not_configured", message: "Los pagos con Polar todavía no están configurados." },
      { status: 501 },
    );
  }

  const reqOrigin = new URL(request.url).origin;
  const headerOrigin = request.headers.get("origin");
  const embedOrigin = safeOrigin(body.embedOrigin ?? headerOrigin, reqOrigin);
  const chatFingerprint =
    typeof body.chatFingerprint === "string" ? body.chatFingerprint.trim().slice(0, 64) : undefined;

  try {
    const session = await provider.createCheckout({
      plan: body.plan,
      embedOrigin,
      // Polar sustituye {CHECKOUT_ID} en la URL de retorno si hay redirect en móvil.
      successUrl: `${embedOrigin}/?pago=ok&plan=${body.plan}&session={CHECKOUT_ID}`,
      returnUrl: `${embedOrigin}/?pago=cancelado`,
      chatFingerprint,
    });
    return NextResponse.json(session, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof PaymentsNotConfiguredError) {
      return NextResponse.json(
        { error: "payments_not_configured", message: err.message },
        { status: 501 },
      );
    }
    console.error("[checkout] Error al crear sesión de Polar:", err);
    return NextResponse.json(
      { error: "checkout_failed", message: "No pudimos iniciar el checkout de Polar. Intenta de nuevo." },
      { status: 502 },
    );
  }
}
