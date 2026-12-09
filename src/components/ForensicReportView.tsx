"use client";

import { useRef, useState, type ReactNode } from "react";
import { toBlob } from "html-to-image";
import { Check, Copy, Download, Eye, EyeOff, FlaskConical, KeyRound, Loader2, Send } from "lucide-react";
import { BRAND_WATERMARK } from "@/lib/brand";
import type { ForensicTelemetry } from "@/lib/forensicMetrics";
import { firstName } from "@/lib/format";
import type { SavedPass } from "@/lib/passStorage";
import { PLANS, type PlanId } from "@/lib/pricing";
import type { ReportResponse } from "@/lib/report";

export interface SimReply {
  estilo: string;
  mensaje: string;
  porQue: string;
}

interface Props {
  telemetry: ForensicTelemetry;
  response: ReportResponse;
  plan: PlanId;
  savedPass: SavedPass | null;
  onSimulate: (lastMessage: string) => Promise<SimReply[]>;
}

function Section({ n, title, accent, children }: { n: string; title: string; accent: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-panel p-5">
      <p className={`label ${accent}`}>Sección {n}</p>
      <h3 className="mt-1 font-display text-xl font-bold text-bone">{title}</h3>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Quote({ date, children, note }: { date?: string; children: ReactNode; note?: string }) {
  return (
    <figure className="border-l-2 border-line pl-3">
      {date && <figcaption className="font-mono text-xs text-ash">{date}</figcaption>}
      <blockquote className="mt-0.5 text-bone">«{children}»</blockquote>
      {note && <p className="mt-1 text-sm text-ash">{note}</p>}
    </figure>
  );
}

function CopyButton({ text, label = "Copiar" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        } catch {
          // Sin permiso de portapapeles: el texto sigue seleccionable en pantalla.
        }
      }}
      className="flex shrink-0 items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-bone hover:border-neon"
    >
      {done ? <Check className="size-3.5 text-neon" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      {done ? "Copiado" : label}
    </button>
  );
}

function Bar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="text-sm text-ash">{label}</span>
        <span className="font-display text-2xl font-extrabold text-bone">{value}%</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-line">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

/**
 * Limpia el texto del veredicto para la tarjeta compartible 9:16:
 * elimina cualquier cita literal privada entre comillas y opcionalmente
 * oculta el nombre real de la otra persona tras su inicial.
 */
function sanitizeVerdictForCard(verdict: string, themReal: string, hideName: boolean): string {
  let clean = verdict
    .replace(/«[^»]{3,}»/g, "[cita reservada]")
    .replace(/"[^"]{12,}"/g, "[cita reservada]")
    .replace(/\s+/g, " ")
    .trim();
  if (hideName && themReal.length >= 2) {
    const initial = `${themReal.charAt(0).toUpperCase()}.`;
    const escaped = themReal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    clean = clean.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "giu"), initial);
  }
  return clean.length > 270 ? clean.slice(0, 267).trimEnd() + "…" : clean;
}

const LEVEL = {
  bajo: "text-neon border-neon/40 bg-neon/10",
  medio: "text-amber border-amber/40 bg-amber/10",
  alto: "text-blood border-blood/40 bg-blood/10",
} as const;

export function ForensicReportView({ telemetry, response, plan, savedPass, onSimulate }: Props) {
  const r = response.report;
  const planName = PLANS.find((p) => p.id === plan)?.name ?? "";
  const [last, setLast] = useState("");
  const [replies, setReplies] = useState<SimReply[] | null>(null);
  const [simBusy, setSimBusy] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [hideName, setHideName] = useState(true);
  const [downloadingVerdict, setDownloadingVerdict] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const verdictCardRef = useRef<HTMLDivElement | null>(null);

  const simulate = async () => {
    if (!last.trim() || simBusy) return;
    setSimBusy(true);
    setSimError(null);
    try {
      setReplies(await onSimulate(last.trim()));
    } catch (e) {
      setSimError(e instanceof Error ? e.message : "No se pudo simular la respuesta.");
    } finally {
      setSimBusy(false);
    }
  };

  const downloadVerdictCard = async () => {
    const node = verdictCardRef.current;
    if (!node || downloadingVerdict) return;
    setDownloadingVerdict(true);
    setDownloadError(null);
    try {
      await document.fonts.ready;
      const blob = await toBlob(node, {
        pixelRatio: 1080 / node.offsetWidth,
        backgroundColor: "#07070a",
        cacheBust: true,
      });
      if (!blob) throw new Error("sin imagen");
      const file = new File([blob], "fachi-veredicto-final.png", { type: "image/png" });
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (touch && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
          return;
        } catch (e) {
          if (e instanceof DOMException && e.name === "AbortError") return;
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch {
      setDownloadError("No pudimos generar la imagen. Intenta de nuevo o toma una captura.");
    } finally {
      setDownloadingVerdict(false);
    }
  };

  const p = r.pronostico30Dias;
  const coq = r.coqueteoYAtraccion;
  const radar = r.radarTercerosYAtencionDividida;
  const mapa = r.mapaDeManipulacion;
  const prot = r.protocoloDePoder;
  const activePass = response.pass ?? savedPass;
  const themReal = firstName(telemetry.meta.them);
  const themCardLabel = hideName ? `${themReal.charAt(0).toUpperCase()}.` : themReal;
  const cardVerdictText = sanitizeVerdictForCard(r.veredictoEjecutivo, themReal, hideName);
  const anomalyLabel = radar
    ? { bajo: "Baja", medio: "Media", alto: "Alta" }[radar.nivelAnomalia]
    : telemetry.fantasma.detected
      ? "Alta"
      : "Baja";

  return (
    <section aria-labelledby="report-title" className="space-y-4 px-5">
      <div>
        <p className="label text-neon">Desbloqueado · {planName}</p>
        <h2 id="report-title" className="mt-1 font-display text-[1.9rem] font-extrabold leading-[1.02] text-bone">
          Expediente forense
        </h2>
      </div>

      {activePass && (
        <div className="rounded-2xl border border-neon/40 bg-neon/[0.07] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-mono text-xs font-bold text-neon">
              <KeyRound className="size-3.5" aria-hidden />
              TU PASE DE 3 CHATS
            </span>
            <div className="flex items-center gap-1" aria-label={`${activePass.creditsRemaining} de ${activePass.creditsTotal} créditos restantes`}>
              {Array.from({ length: activePass.creditsTotal }, (_, idx) => (
                <span
                  key={idx}
                  className={`size-2 rounded-full ${idx < activePass.creditsRemaining ? "bg-neon" : "bg-white/15"}`}
                />
              ))}
            </div>
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-3">
            <p className="font-mono text-2xl font-extrabold tracking-[0.14em] text-bone">{activePass.code}</p>
            <CopyButton text={activePass.code} label="Copiar código" />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-ash">
            {activePass.creditsRemaining > 0 ? (
              <>
                Te quedan <strong className="text-bone">{activePass.creditsRemaining}</strong> de{" "}
                {activePass.creditsTotal} chats disponibles. Guardado automáticamente en este navegador; cópialo si vas
                a abrirlo en otro dispositivo.
              </>
            ) : (
              <>Usaste los {activePass.creditsTotal} chats de este pase (0/{activePass.creditsTotal}). El simulador sigue activo aquí.</>
            )}
          </p>
        </div>
      )}

      {response.mode === "demo" && (
        <div className="flex gap-3 rounded-2xl border border-amber/40 bg-amber/10 p-4 text-sm text-bone">
          <FlaskConical className="mt-0.5 size-5 shrink-0 text-amber" aria-hidden />
          <p>
            <strong className="font-semibold">Modo demostración.</strong> {response.notice}
          </p>
        </div>
      )}

      <Section n="01" title="Veredicto ejecutivo" accent="text-blood">
        <p className="text-[1.08rem] leading-relaxed text-bone">{r.veredictoEjecutivo}</p>
      </Section>

      {/* Tarjeta 9:16 descargable del Veredicto Final (sin exponer citas privadas crudas) */}
      <section className="rounded-2xl border border-blood/35 bg-panel p-5" aria-labelledby="verdict-card-title">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="label text-blood">Exclusiva · formato 9:16</p>
            <h3 id="verdict-card-title" className="mt-1 font-display text-xl font-bold text-bone">
              Tarjeta de Veredicto Final
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setHideName((v) => !v)}
            aria-pressed={hideName}
            className="flex shrink-0 items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs text-ash hover:text-bone"
          >
            {hideName ? <EyeOff className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
            {hideName ? "Nombre oculto" : "Nombre visible"}
          </button>
        </div>
        <p className="mt-2 text-xs text-ash">
          Sin citas privadas crudas: lista para Stories, Close Friends o TikTok (1080 × 1920).
        </p>

        <div className="mx-auto mt-4 w-full max-w-[300px]">
          <div className="overflow-hidden rounded-2xl border border-blood/40">
            <div
              ref={verdictCardRef}
              className="relative flex aspect-[9/16] w-full flex-col overflow-hidden bg-ink text-bone"
              style={{
                containerType: "inline-size",
                backgroundImage:
                  "radial-gradient(125% 65% at 50% -10%, rgba(255,46,77,0.28), transparent 62%), linear-gradient(to right, rgb(255 255 255 / 0.03) 1px, transparent 1px), linear-gradient(to bottom, rgb(255 255 255 / 0.03) 1px, transparent 1px)",
                backgroundSize: "auto, 7cqw 7cqw, 7cqw 7cqw",
              }}
            >
              <div className="flex items-center justify-between px-[7cqw] pt-[7cqw]">
                <span className="font-display text-[5.4cqw] font-extrabold tracking-tight">
                  fachi<span style={{ color: "#ff2e4d" }}>.</span>
                </span>
                <span className="rounded-full border border-blood/50 bg-blood/15 px-[2.6cqw] py-[0.8cqw] font-mono text-[2.4cqw] font-bold uppercase tracking-[0.16em] text-blood">
                  Veredicto final
                </span>
              </div>

              <p className="mt-[6cqw] px-[7cqw] font-mono text-[2.8cqw] uppercase tracking-[0.18em] text-ash">
                Expediente cerrado · Tú y {themCardLabel}
              </p>

              <div className="flex min-h-0 flex-1 flex-col px-[7cqw] pb-[5cqw] pt-[3cqw]">
                <p className="font-display text-[6.1cqw] font-extrabold leading-[1.16] tracking-tight text-bone">
                  {cardVerdictText}
                </p>

                <div className="mt-auto grid grid-cols-2 gap-[2.4cqw] pt-[5cqw]">
                  <div className="rounded-[3cqw] border border-white/10 bg-white/[0.04] p-[3.4cqw]">
                    <p className="font-mono text-[2.3cqw] uppercase tracking-[0.14em] text-ash">Ghosting 30d</p>
                    <p className="mt-[1cqw] font-display text-[10cqw] font-extrabold leading-none text-blood">
                      {p.ghosting}%
                    </p>
                  </div>
                  <div className="rounded-[3cqw] border border-white/10 bg-white/[0.04] p-[3.4cqw]">
                    <p className="font-mono text-[2.3cqw] uppercase tracking-[0.14em] text-ash">Migajero</p>
                    <p className="mt-[1cqw] font-display text-[10cqw] font-extrabold leading-none text-amber">
                      {telemetry.migajero.score}
                      <span className="text-[4.2cqw] text-ash">/100</span>
                    </p>
                  </div>
                  <div className="rounded-[3cqw] border border-white/10 bg-white/[0.04] p-[3.4cqw]">
                    <p className="font-mono text-[2.3cqw] uppercase tracking-[0.14em] text-ash">Atracción</p>
                    <p className="mt-[1cqw] font-display text-[8.4cqw] font-extrabold leading-none text-neon">
                      {coq ? coq.nivel : telemetry.coqueteo.score}/100
                    </p>
                  </div>
                  <div className="rounded-[3cqw] border border-white/10 bg-white/[0.04] p-[3.4cqw]">
                    <p className="font-mono text-[2.3cqw] uppercase tracking-[0.14em] text-ash">Anomalía</p>
                    <p className="mt-[1cqw] font-display text-[8.4cqw] font-extrabold leading-none text-bone">
                      {anomalyLabel}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-white/10 px-[7cqw] py-[4cqw] font-mono text-[2.3cqw] uppercase tracking-[0.14em] text-ash">
                <span className="truncate">{BRAND_WATERMARK}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={downloadVerdictCard}
            disabled={downloadingVerdict}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-blood py-3 text-sm font-bold text-bone transition-colors hover:bg-blood/90 disabled:opacity-60"
          >
            {downloadingVerdict ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Download className="size-4" aria-hidden />
            )}
            Descargar Veredicto 9:16
          </button>
          {downloadError && (
            <p role="alert" className="mt-2 text-xs text-blood">
              {downloadError}
            </p>
          )}
        </div>
      </section>

      {coq && (
        <Section n="02" title="Coqueteo y atracción" accent="text-neon">
          <div className="flex items-end gap-3">
            <span className="font-display text-6xl font-extrabold leading-none text-neon">{coq.nivel}</span>
            <span className="pb-1 text-bone">{coq.etiqueta}</span>
          </div>
          <p className="mt-4 leading-relaxed text-bone">{coq.analisis}</p>
          {coq.tacticas.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-2">
              {coq.tacticas.map((x) => (
                <li key={x} className="rounded-full border border-neon/30 bg-neon/10 px-3 py-1 text-sm text-neon">
                  {x}
                </li>
              ))}
            </ul>
          )}
          {coq.comoLoSabemos.length > 0 && (
            <>
              <p className="label mt-6 text-ash">Cómo lo sabemos</p>
              <div className="mt-3 space-y-4">
                {coq.comoLoSabemos.map((c, i) => (
                  <Quote key={i} date={c.fecha} note={c.metrica}>
                    {c.cita}
                  </Quote>
                ))}
              </div>
            </>
          )}
        </Section>
      )}

      {radar && (
        <Section n="03" title="Radar de terceros y atención dividida" accent="text-amber">
          <span className={`inline-block rounded-full border px-3 py-1 text-sm font-semibold ${LEVEL[radar.nivelAnomalia]}`}>
            Anomalía {{ bajo: "baja", medio: "media", alto: "alta" }[radar.nivelAnomalia]}
          </span>
          <p className="mt-4 leading-relaxed text-bone">{radar.analisis}</p>
          {radar.hipotesis.length > 0 && (
            <div className="mt-5 space-y-3">
              {radar.hipotesis.map((h) => (
                <div key={h.nombre}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold text-bone">{h.nombre}</span>
                    <span className="font-mono text-sm text-amber">{h.probabilidad}%</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                    <div className="h-full rounded-full bg-amber" style={{ width: `${Math.min(100, h.probabilidad)}%` }} />
                  </div>
                  <p className="mt-1 text-sm text-ash">{h.razon}</p>
                </div>
              ))}
            </div>
          )}
          {radar.evidencias.length > 0 && (
            <ul className="mt-5 space-y-3">
              {radar.evidencias.map((e, i) => (
                <li key={i} className="rounded-xl border border-line bg-panel-2 p-3">
                  <p className="text-sm text-bone">{e.dato}</p>
                  <p className="mt-1 text-sm text-ash">{e.interpretacion}</p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-5 border-t border-line pt-4 text-sm text-ash">{radar.advertencia}</p>
        </Section>
      )}

      {mapa && (
        <Section n="04" title="Mapa de manipulación" accent="text-blood">
          {mapa.length === 0 ? (
            <p className="text-bone">No encontramos episodios de manipulación en los fragmentos analizados.</p>
          ) : (
            <ol className="space-y-5">
              {mapa.map((m, i) => (
                <li key={i}>
                  <span className="rounded-full border border-blood/40 bg-blood/10 px-2.5 py-0.5 text-xs font-semibold text-blood">
                    {m.tactica}
                  </span>
                  <div className="mt-2">
                    <Quote date={m.fecha}>{m.cita}</Quote>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-bone">
                    <span className="text-ash">Traducción: </span>
                    {m.traduccion}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </Section>
      )}

      <Section n={coq ? "05" : "02"} title="Pronóstico a 30 días" accent="text-amber">
        <div className="space-y-4">
          <Bar label="Ghosting" value={p.ghosting} color="bg-blood" />
          <Bar label="Enfriamiento" value={p.enfriamiento} color="bg-amber" />
          <Bar label="Reconciliación" value={p.reconciliacion} color="bg-neon" />
        </div>
        <p className="mt-4 text-sm leading-relaxed text-ash">{p.razonMatematica}</p>
      </Section>

      {prot && (
        <Section n="06" title="Protocolo de Poder" accent="text-neon">
          <div className="space-y-4">
            {(
              [
                ["Dignidad fría", prot.dignidadFria],
                ["Espejo psicológico", prot.espejoPsicologico],
                ["Cierre letal", prot.cierreLetal],
              ] as const
            ).map(([name, m]) => (
              <div key={name} className="rounded-xl border border-line bg-panel-2 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="label text-neon">{name}</p>
                  <CopyButton text={m.mensaje} />
                </div>
                <p className="mt-3 rounded-2xl rounded-bl-sm bg-neon/15 px-4 py-3 text-bone">{m.mensaje}</p>
                <p className="mt-2 text-sm text-ash">{m.cuando}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 border-t border-line pt-5">
            <label htmlFor="sim" className="font-display text-lg font-bold text-bone">
              Simulador de respuesta
            </label>
            <p className="mt-1 text-sm text-ash">Pega lo último que te escribió y te damos tres respuestas listas para WhatsApp.</p>
            <textarea
              id="sim"
              value={last}
              onChange={(e) => setLast(e.target.value)}
              rows={3}
              maxLength={800}
              placeholder="Ej.: perdón, se me pasó contestarte"
              className="mt-3 w-full resize-none rounded-xl border border-line bg-black/50 px-4 py-3 text-bone placeholder:text-ash/60 focus:border-neon focus:outline-none"
            />
            <button
              type="button"
              onClick={simulate}
              disabled={!last.trim() || simBusy}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-neon py-3 font-bold text-ink disabled:opacity-50"
            >
              {simBusy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
              Generar respuestas
            </button>
            {simError && (
              <p role="alert" className="mt-2 text-sm text-blood">
                {simError}
              </p>
            )}
            {replies && (
              <div className="mt-4 space-y-3">
                {replies.map((rp, i) => (
                  <div key={i} className="rounded-xl border border-line bg-panel-2 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="label text-amber">{rp.estilo}</p>
                      <CopyButton text={rp.mensaje} />
                    </div>
                    <p className="mt-2 text-bone">{rp.mensaje}</p>
                    <p className="mt-1 text-sm text-ash">{rp.porQue}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Section>
      )}

      {plan === "simple" && (
        <p className="rounded-2xl border border-line bg-panel p-4 text-sm text-ash">
          La Radiografía Simple no incluye citas, radar de terceros ni mapa de manipulación. Están en
          la Autopsia Forense Completa.
        </p>
      )}
    </section>
  );
}
