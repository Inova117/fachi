"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import type { ForensicTelemetry } from "@/lib/forensicMetrics";
import { fmtDate, fmtMult } from "@/lib/format";

const TOTAL_MS = 6500;

type Tone = "info" | "warn" | "alert" | "ok";

/** Cada línea sale de los datos reales del archivo recién leído. */
function buildLines(t: ForensicTelemetry, systemMessages: number): { text: string; tone: Tone }[] {
  const lines: { text: string; tone: Tone }[] = [
    { text: `Escaneando ${t.meta.totalMessages.toLocaleString("es")} mensajes…`, tone: "info" },
    {
      text: `Periodo: ${fmtDate(t.meta.firstTs)} a ${fmtDate(t.meta.lastTs)} (${t.meta.days} días)`,
      tone: "info",
    },
    { text: `Descartados ${systemMessages} avisos del sistema`, tone: "info" },
    {
      text: `Midiendo ${(t.dignidad.mySamples + t.dignidad.theirSamples).toLocaleString("es")} tiempos de respuesta…`,
      tone: "info",
    },
  ];
  lines.push(
    t.eventos.deleted > 0
      ? { text: `Detectados ${t.eventos.deleted} mensajes eliminados`, tone: "warn" }
      : { text: "Sin mensajes eliminados", tone: "ok" },
  );
  lines.push(
    t.fantasma.detected
      ? {
          text: `Anomalía horaria hallada ${t.fantasma.slotLabel}: ${fmtMult(t.fantasma.multiplier)} su demora normal`,
          tone: "alert",
        }
      : { text: "Sin anomalías horarias en sus respuestas", tone: "ok" },
  );
  if (t.cambio.type === "drop")
    lines.push({ text: `Punto de quiebre ubicado: ${fmtDate(t.cambio.ts)} (−${t.cambio.pct}%)`, tone: "alert" });
  lines.push(
    t.eventos.darvoCount > 0
      ? {
          text: `${t.eventos.darvoCount} ${t.eventos.darvoCount === 1 ? "inversión de culpa aislada" : "inversiones de culpa aisladas"}`,
          tone: "alert",
        }
      : { text: "Sin inversiones de culpa detectadas", tone: "ok" },
  );
  lines.push({ text: `${t.episodios.length} episodios críticos seleccionados`, tone: "warn" });
  lines.push({ text: "Expediente listo.", tone: "ok" });
  return lines;
}

const TONE: Record<Tone, string> = {
  info: "text-ash",
  warn: "text-amber",
  alert: "text-blood",
  ok: "text-neon",
};
const MARK: Record<Tone, string> = { info: "›", warn: "!", alert: "⚠", ok: "✓" };

export function ForensicConsole({
  telemetry,
  systemMessages,
  onDone,
}: {
  telemetry: ForensicTelemetry;
  systemMessages: number;
  onDone: () => void;
}) {
  const [lines] = useState(() => buildLines(telemetry, systemMessages));
  const [shown, setShown] = useState(1);

  useEffect(() => {
    const step = (TOTAL_MS - 700) / lines.length;
    const id = setInterval(() => setShown((n) => Math.min(lines.length, n + 1)), step);
    const done = setTimeout(onDone, TOTAL_MS);
    return () => {
      clearInterval(id);
      clearTimeout(done);
    };
  }, [lines.length, onDone]);

  const pct = Math.round((shown / lines.length) * 100);

  return (
    <main className="forensic-grid mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <p className="label text-neon">Procesando en tu dispositivo</p>
      <h1 className="mt-2 font-display text-3xl font-extrabold text-bone">Abriendo el expediente</h1>

      <div
        className="mt-6 min-h-[19rem] rounded-2xl border border-line bg-black/60 p-4 font-mono text-[0.8rem] leading-relaxed"
        aria-live="polite"
      >
        {lines.slice(0, shown).map((l, i) => (
          <motion.p
            key={i}
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.18 }}
            className={`flex gap-2 ${TONE[l.tone]}`}
          >
            <span aria-hidden className="w-3 shrink-0">
              {MARK[l.tone]}
            </span>
            <span>{l.text}</span>
          </motion.p>
        ))}
        {shown < lines.length && <span className="caret text-neon">▍</span>}
      </div>

      <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-neon transition-[width] duration-500 ease-out" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 font-mono text-xs text-ash">{pct}% · nada de esto salió de tu teléfono</p>
    </main>
  );
}
