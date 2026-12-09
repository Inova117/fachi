import { NextResponse } from "next/server";
import { createPass, getPass, toPublicPass } from "@/lib/server/passStore";
import { founderModeAllowed, getProvider } from "@/lib/server/payments";

/** Consulta el estado y créditos restantes (3 -> 2 -> 1 -> 0) de un pase FCH-XXXX. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code")?.trim() ?? "";
  if (!code) {
    return NextResponse.json({ error: "Indica un código FCH-XXXX." }, { status: 400 });
  }
  const record = await getPass(code);
  if (!record) {
    return NextResponse.json({ error: "Código no encontrado. Revisa el formato FCH-XXXX." }, { status: 404 });
  }
  return NextResponse.json(toPublicPass(record), { headers: { "Cache-Control": "no-store" } });
}

/** Emite un pase de 3 chats para una sesión pagada de `detective` (o Modo Fundador). */
export async function POST(request: Request) {
  const isFounder = request.headers.get("x-fachi-founder") === "1" && founderModeAllowed();
  const sessionId = request.headers.get("x-fachi-session")?.trim();

  if (!isFounder) {
    const provider = getProvider();
    if (!sessionId || !provider) {
      return NextResponse.json({ error: "Pago no verificado para emitir un pase." }, { status: 402 });
    }
    const paid = await provider.getPaidPlan(sessionId);
    if (paid !== "detective") {
      return NextResponse.json({ error: "Esta sesión no corresponde a un Pase Detective." }, { status: 402 });
    }
  }

  const record = await createPass({
    plan: "detective",
    credits: 3,
    ...(sessionId ? { sessionId } : {}),
  });
  return NextResponse.json(toPublicPass(record), { status: 201, headers: { "Cache-Control": "no-store" } });
}
