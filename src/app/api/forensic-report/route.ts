import { NextResponse } from "next/server";
import { buildDemoReport } from "@/lib/demoReport";
import { coerceReport, deliverForPlan, type ReportRequest, type ReportResponse } from "@/lib/report";
import { FORENSIC_SCHEMA, FORENSIC_SYSTEM_PROMPT, generateJson, hasGeminiKey } from "@/lib/server/gemini";
import { authorizeReportRequest, isPlanId } from "@/lib/server/payments";

const MAX_BODY_BYTES = 220_000;

function validate(body: unknown): ReportRequest | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (!isPlanId(b.plan) || !b.telemetria || typeof b.telemetria !== "object") return null;
  if (!Array.isArray(b.episodios) || b.episodios.length > 20) return null;
  const episodios: ReportRequest["episodios"] = [];
  for (const e of b.episodios) {
    if (!e || typeof e !== "object") return null;
    const ep = e as Record<string, unknown>;
    if (!Array.isArray(ep.mensajes) || ep.mensajes.length > 14) return null;
    const mensajes = [];
    for (const m of ep.mensajes) {
      const mm = m as Record<string, unknown> | null;
      if (!mm || typeof mm.t !== "string" || typeof mm.a !== "string" || typeof mm.m !== "string") return null;
      mensajes.push({ t: mm.t.slice(0, 20), a: mm.a.slice(0, 20), m: mm.m.slice(0, 600) });
    }
    episodios.push({ tipo: String(ep.tipo ?? "").slice(0, 40), razon: String(ep.razon ?? "").slice(0, 300), mensajes });
  }
  const estilo = Array.isArray(b.estiloObjetivo)
    ? b.estiloObjetivo.filter((x): x is string => typeof x === "string").slice(0, 20).map((x) => x.slice(0, 200))
    : [];
  const chatFingerprint = typeof b.chatFingerprint === "string" ? b.chatFingerprint.trim().slice(0, 64) : undefined;
  return {
    plan: b.plan,
    telemetria: b.telemetria as Record<string, unknown>,
    episodios,
    estiloObjetivo: estilo,
    ...(chatFingerprint ? { chatFingerprint } : {}),
  };
}

export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "La petición es demasiado grande." }, { status: 413 });
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }
  const req = validate(parsed);
  if (!req) return NextResponse.json({ error: "Petición mal formada." }, { status: 400 });

  const auth = await authorizeReportRequest(request, req.plan, req.chatFingerprint);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const demo = buildDemoReport(req);
  let body: ReportResponse;
  if (!hasGeminiKey()) {
    body = {
      mode: "demo",
      notice: "Falta GEMINI_API_KEY en .env.local. Este expediente se armó con plantillas a partir de tus métricas reales, sin IA.",
      report: deliverForPlan(demo, req.plan),
      ...(auth.pass ? { pass: auth.pass } : {}),
    };
  } else {
    try {
      const out = await generateJson({ system: FORENSIC_SYSTEM_PROMPT, input: req, schema: FORENSIC_SCHEMA });
      body = {
        mode: "ai",
        report: deliverForPlan(coerceReport(out, demo), req.plan),
        ...(auth.pass ? { pass: auth.pass } : {}),
      };
    } catch (err) {
      console.error("[forensic-report] Gemini falló:", err);
      const detail = err instanceof Error ? err.message.slice(0, 240) : "error desconocido";
      body = {
        mode: "demo",
        notice: `La llamada a Gemini falló (${detail}). Te mostramos la versión por plantillas mientras lo revisas.`,
        report: deliverForPlan(demo, req.plan),
        ...(auth.pass ? { pass: auth.pass } : {}),
      };
    }
  }
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
