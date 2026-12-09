import { NextResponse } from "next/server";
import { getProvider, PaymentsNotConfiguredError, polarWebhooks } from "@/lib/server/payments";

/**
 * Webhook de Polar.sh.
 *
 * Verifica la firma estándar (`webhook-id`, `webhook-timestamp`, `webhook-signature`)
 * usando `validateEvent` de `@polar-sh/sdk` y, al recibir `order.paid` o
 * `checkout.updated` con estado `succeeded`, registra la sesión pagada y emite
 * de forma idempotente el pase `FCH-XXXX` en Upstash Redis (`passStore.ts`).
 */
export async function POST(request: Request) {
  const provider = getProvider();
  if (!provider) {
    return NextResponse.json({ error: "payments_not_configured" }, { status: 501 });
  }

  try {
    const event = await provider.parseWebhook(request);
    return NextResponse.json(
      {
        received: true,
        handled: event !== null,
        ...(event ? { eventType: event.eventType, sessionId: event.sessionId } : {}),
        ...(event?.passCode ? { passCode: event.passCode } : {}),
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof PaymentsNotConfiguredError) {
      return NextResponse.json({ error: "payments_not_configured", message: err.message }, { status: 501 });
    }
    if (err instanceof polarWebhooks.PolarWebhookVerificationError) {
      return NextResponse.json({ error: "Firma de webhook inválida." }, { status: 403 });
    }
    if (err instanceof polarWebhooks.PolarWebhookUnknownTypeError) {
      // Eventos no contemplados en esta versión del SDK: confirmamos recepción para evitar reintentos infinitos.
      return NextResponse.json({ received: true, handled: false, ignored: err.eventType }, { status: 200 });
    }
    if (err instanceof polarWebhooks.PolarWebhookError) {
      return NextResponse.json({ error: "Payload de webhook inválido." }, { status: 400 });
    }
    console.error("[webhooks/payment] Error inesperado:", err);
    return NextResponse.json({ error: "Error interno procesando el webhook." }, { status: 500 });
  }
}
