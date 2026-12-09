import { NextResponse } from "next/server";
import { buildDemoReplies } from "@/lib/demoReport";
import { generateJson, hasGeminiKey, REPLY_SCHEMA, REPLY_SYSTEM_PROMPT } from "@/lib/server/gemini";
import { resolveEntitlement } from "@/lib/server/payments";

interface Reply {
  estilo: string;
  mensaje: string;
  porQue: string;
}

export async function POST(request: Request) {
  let b: Record<string, unknown>;
  try {
    b = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }
  const ultimoMensaje = typeof b.ultimoMensaje === "string" ? b.ultimoMensaje.trim().slice(0, 800) : "";
  if (!ultimoMensaje) return NextResponse.json({ error: "Falta el mensaje a responder." }, { status: 400 });

  // El simulador solo viene con el Pase Detective.
  if (!(await resolveEntitlement(request, "detective"))) {
    return NextResponse.json({ error: "Pago no verificado para este plan." }, { status: 402 });
  }

  const demo = { mode: "demo" as const, respuestas: buildDemoReplies(ultimoMensaje) };
  if (!hasGeminiKey()) return NextResponse.json(demo);
  try {
    const out = (await generateJson({
      system: REPLY_SYSTEM_PROMPT,
      schema: REPLY_SCHEMA,
      temperature: 0.9,
      input: {
        ultimoMensaje,
        diagnostico: typeof b.diagnostico === "string" ? b.diagnostico.slice(0, 1200) : "",
        estiloObjetivo: Array.isArray(b.estiloObjetivo)
          ? b.estiloObjetivo.filter((x): x is string => typeof x === "string").slice(0, 14).map((x) => x.slice(0, 200))
          : [],
      },
    })) as { respuestas?: Reply[] };
    const respuestas = (out.respuestas ?? [])
      .filter((r) => r && typeof r.mensaje === "string" && r.mensaje.trim())
      .slice(0, 3);
    if (!respuestas.length) return NextResponse.json(demo);
    return NextResponse.json({ mode: "ai", respuestas });
  } catch (err) {
    console.error("[reply-simulator] Gemini falló:", err);
    return NextResponse.json(demo);
  }
}
