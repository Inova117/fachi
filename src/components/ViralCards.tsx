"use client";

import { useRef, useState, type ReactNode } from "react";
import { toBlob } from "html-to-image";
import { Download, EyeOff, Eye, Loader2 } from "lucide-react";
import { BRAND_WATERMARK } from "@/lib/brand";
import type { ForensicTelemetry, Split } from "@/lib/forensicMetrics";
import { fmtDate, fmtDateLong, fmtDuration, fmtMult, firstName, truncate } from "@/lib/format";

type Accent = "neon" | "amber" | "blood";
const HEX: Record<Accent, string> = { neon: "#1df5a4", amber: "#ffb224", blood: "#ff2e4d" };

/**
 * Marco 9:16. Todas las medidas internas van en `cqw` (porcentaje del ancho de
 * la tarjeta) para que el PNG exportado a 1080x1920 sea idéntico a la vista.
 */
function Frame({
  index,
  kicker,
  accent,
  children,
  setRef,
}: {
  index: number;
  kicker: string;
  accent: Accent;
  children: ReactNode;
  setRef: (el: HTMLDivElement | null) => void;
}) {
  return (
    <div
      ref={setRef}
      className="relative flex aspect-[9/16] w-full flex-col overflow-hidden bg-ink text-bone"
      style={{
        containerType: "inline-size",
        backgroundImage: `radial-gradient(120% 60% at 50% -10%, ${HEX[accent]}22, transparent 60%), linear-gradient(to right, rgb(255 255 255 / 0.03) 1px, transparent 1px), linear-gradient(to bottom, rgb(255 255 255 / 0.03) 1px, transparent 1px)`,
        backgroundSize: "auto, 7cqw 7cqw, 7cqw 7cqw",
      }}
    >
      <div className="flex items-center justify-between px-[7cqw] pt-[7cqw]">
        <span className="font-display text-[5.4cqw] font-extrabold tracking-tight">
          fachi<span style={{ color: HEX.blood }}>.</span>
        </span>
        <span className="font-mono text-[2.7cqw] uppercase tracking-[0.18em] text-ash">
          Exp. 0{index}/05
        </span>
      </div>
      <p
        className="mt-[6cqw] px-[7cqw] font-mono text-[3cqw] uppercase tracking-[0.2em]"
        style={{ color: HEX[accent] }}
      >
        {kicker}
      </p>
      <div className="flex min-h-0 flex-1 flex-col px-[7cqw] pb-[5cqw] pt-[2cqw]">{children}</div>
      <div className="flex items-center justify-between gap-2 border-t border-white/10 px-[7cqw] py-[4cqw] font-mono text-[2.3cqw] uppercase tracking-[0.14em] text-ash">
        <span className="truncate">{BRAND_WATERMARK}</span>
      </div>
    </div>
  );
}

function SplitBar({ label, s, meLabel, themLabel, fmt = String }: { label: string; s: Split; meLabel: string; themLabel: string; fmt?: (n: number) => string }) {
  const pct = Math.round(s.share * 100);
  return (
    <div>
      <div className="flex justify-between font-mono text-[2.7cqw] uppercase tracking-[0.12em] text-ash">
        <span>{label}</span>
        <span>
          {meLabel} {fmt(s.me)} · {themLabel} {fmt(s.them)}
        </span>
      </div>
      <div className="mt-[1.4cqw] flex h-[2.4cqw] overflow-hidden rounded-full bg-white/10">
        <div style={{ width: `${pct}%`, background: HEX.amber }} />
      </div>
    </div>
  );
}

export function ViralCards({ t }: { t: ForensicTelemetry }) {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Por defecto no se publica el nombre de la otra persona.
  const [hideName, setHideName] = useState(true);

  const real = firstName(t.meta.them);
  const them = hideName ? `${real.charAt(0).toUpperCase()}.` : real;
  const weekly = t.cambio.weekly;
  const maxWeek = Math.max(1, ...weekly.map((w) => w.them));
  const breakWeek = t.cambio.type === "none" ? -1 : weekly.findLastIndex((w) => w.ts <= t.cambio.ts);
  const days = ["D", "L", "M", "X", "J", "V", "S"];
  const order = [1, 2, 3, 4, 5, 6, 0];
  const maxHeat = Math.max(1, ...t.fantasma.heat.flat());

  async function download(i: number) {
    const node = refs.current[i];
    if (!node) return;
    setBusy(i);
    setError(null);
    try {
      await document.fonts.ready;
      const blob = await toBlob(node, {
        pixelRatio: 1080 / node.offsetWidth,
        backgroundColor: "#07070a",
        cacheBust: true,
      });
      if (!blob) throw new Error("sin imagen");
      const file = new File([blob], `fachi-tarjeta-${i + 1}.png`, { type: "image/png" });
      // En el celular, la hoja de compartir lleva directo a Stories o TikTok.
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
      setError("No pudimos generar la imagen. Intenta de nuevo o toma una captura.");
    } finally {
      setBusy(null);
    }
  }

  const cards: ReactNode[] = [
    // 1. Índice de migajero
    <Frame key="mig" index={1} kicker="Índice de migajero" accent="amber" setRef={(el) => void (refs.current[0] = el)}>
      <div className="flex items-end gap-[2cqw]">
        <span className="font-display text-[40cqw] font-extrabold leading-[0.8] tracking-tighter" style={{ color: HEX.amber }}>
          {t.migajero.score}
        </span>
        <span className="pb-[3cqw] font-mono text-[5cqw] text-ash">/100</span>
      </div>
      <p className="mt-[5cqw] font-display text-[8cqw] font-extrabold leading-[1]">{t.migajero.label}</p>
      <p className="mt-[3cqw] text-[4.1cqw] leading-snug text-ash">{t.migajero.roast}</p>
      <div className="mt-auto space-y-[3.4cqw]">
        <SplitBar label="Doble texto" s={t.migajero.doubleText} meLabel="Tú" themLabel={them} />
        <SplitBar label="Abre el chat" s={t.migajero.initiations} meLabel="Tú" themLabel={them} />
        <SplitBar label="Palabras" s={t.migajero.words} meLabel="Tú" themLabel={them} fmt={(n) => n.toLocaleString("es")} />
      </div>
    </Frame>,

    // 2. Brecha de dignidad
    <Frame key="dig" index={2} kicker="Brecha de dignidad" accent="blood" setRef={(el) => void (refs.current[1] = el)}>
      <p className="font-display text-[8.4cqw] font-extrabold leading-[1]">Cuánto tarda cada quien en contestar</p>
      <div className="mt-[7cqw] space-y-[5cqw]">
        <div>
          <p className="font-mono text-[2.9cqw] uppercase tracking-[0.16em] text-ash">Tú</p>
          <p className="font-display text-[17cqw] font-extrabold leading-[0.95] tracking-tight" style={{ color: HEX.neon }}>
            {fmtDuration(t.dignidad.myMedianSec)}
          </p>
        </div>
        <div>
          <p className="font-mono text-[2.9cqw] uppercase tracking-[0.16em] text-ash">{them}</p>
          <p className="font-display text-[17cqw] font-extrabold leading-[0.95] tracking-tight" style={{ color: HEX.blood }}>
            {fmtDuration(t.dignidad.theirMedianSec)}
          </p>
        </div>
      </div>
      <p className="mt-[5cqw] text-[4.1cqw] leading-snug text-ash">{t.dignidad.verdict}</p>
      {t.dignidad.longestWait && (
        <div className="mt-auto rounded-[3cqw] border border-white/10 bg-white/[0.04] p-[4cqw]">
          <p className="font-mono text-[2.6cqw] uppercase tracking-[0.16em] text-ash">
            Récord de visto · {fmtDate(t.dignidad.longestWait.ts)}
          </p>
          <p className="mt-[1.5cqw] font-display text-[6.4cqw] font-bold leading-tight">
            {t.dignidad.longestWait.waiter === "me" ? "Esperaste" : `${them} esperó`}{" "}
            {fmtDuration(t.dignidad.longestWait.seconds)}
          </p>
          {t.dignidad.longestWait.waiter === "me" && (
            <p className="mt-[1.5cqw] text-[3.5cqw] italic text-ash">
              «{truncate(t.dignidad.longestWait.text, 48)}»
            </p>
          )}
        </div>
      )}
    </Frame>,

    // 3. El día en que todo cambió
    <Frame key="cam" index={3} kicker={t.cambio.type === "peak" ? "El pico de la obsesión" : "El día en que todo cambió"} accent="blood" setRef={(el) => void (refs.current[2] = el)}>
      {t.cambio.type === "none" ? (
        <p className="mt-[6cqw] font-display text-[8cqw] font-extrabold leading-[1]">
          Este chat es muy corto para ubicar un quiebre.
        </p>
      ) : (
        <>
          <p className="font-display text-[11.5cqw] font-extrabold leading-[0.95] tracking-tight first-letter:uppercase">
            {fmtDateLong(t.cambio.ts)}
          </p>
          <div className="mt-[5cqw] flex items-baseline gap-[2.5cqw]">
            <span className="font-display text-[19cqw] font-extrabold leading-none tracking-tighter" style={{ color: t.cambio.type === "drop" ? HEX.blood : HEX.neon }}>
              {t.cambio.type === "drop" ? "−" : "+"}
              {Math.abs(t.cambio.pct)}%
            </span>
            <span className="text-[3.6cqw] leading-tight text-ash">
              mensajes
              <br />
              de {them}
            </span>
          </div>
          <p className="mt-[4cqw] text-[4cqw] leading-snug text-ash">
            {t.cambio.type === "drop"
              ? `Pasó de ${t.cambio.beforePerDay} a ${t.cambio.afterPerDay} mensajes diarios. Y no volvió a subir.`
              : `Esa semana: ${t.cambio.afterPerDay} mensajes diarios contra ${t.cambio.beforePerDay} de promedio.`}
          </p>
        </>
      )}
      <div className="mt-auto">
        <div className="flex h-[30cqw] items-end gap-[1.2cqw]">
          {weekly.slice(-22).map((w, i, arr) => {
            const idx = weekly.length - arr.length + i;
            const after = breakWeek >= 0 && idx > breakWeek && t.cambio.type === "drop";
            const isPeak = t.cambio.type === "peak" && idx === breakWeek;
            return (
              <div
                key={w.ts}
                className="flex-1 rounded-t-[0.8cqw]"
                style={{
                  height: `${Math.max(4, (w.them / maxWeek) * 100)}%`,
                  background: after ? HEX.blood : isPeak ? HEX.neon : "rgb(255 255 255 / 0.28)",
                }}
              />
            );
          })}
        </div>
        <p className="mt-[2cqw] font-mono text-[2.6cqw] uppercase tracking-[0.14em] text-ash">
          Sus mensajes por semana
        </p>
      </div>
    </Frame>,

    // 4. Radar de coqueteo
    <Frame key="coq" index={4} kicker="Radar de coqueteo encubierto" accent="neon" setRef={(el) => void (refs.current[3] = el)}>
      <div className="flex items-end gap-[2cqw]">
        <span className="font-display text-[34cqw] font-extrabold leading-[0.8] tracking-tighter" style={{ color: HEX.neon }}>
          {t.coqueteo.score}
        </span>
        <span className="pb-[2.5cqw] font-mono text-[5cqw] text-ash">/100</span>
      </div>
      <p className="mt-[5cqw] font-display text-[7.4cqw] font-extrabold leading-[1.02]">{t.coqueteo.label}</p>

      <div className="mt-[6cqw] grid grid-cols-2 gap-[2.5cqw]">
        {[
          [t.coqueteo.longLaughs, "risas largas"],
          [t.coqueteo.lightningNight, "respuestas relámpago de noche"],
          [t.coqueteo.emojisPer100, "emojis afectivos cada 100 msj"],
          [t.coqueteo.nightInitiations, "veces que te buscó de noche"],
        ].map(([v, l]) => (
          <div key={l} className="rounded-[3cqw] border border-white/10 bg-white/[0.04] p-[3.4cqw]">
            <p className="font-display text-[9cqw] font-extrabold leading-none">{v}</p>
            <p className="mt-[1cqw] text-[3cqw] leading-tight text-ash">{l}</p>
          </div>
        ))}
      </div>

      <div className="mt-auto">
        {t.coqueteo.mirrored.length > 0 ? (
          <>
            <p className="font-mono text-[2.6cqw] uppercase tracking-[0.14em] text-ash">
              Palabras tuyas que ya usa {them}
            </p>
            <div className="mt-[2cqw] flex flex-wrap gap-[1.6cqw]">
              {t.coqueteo.mirrored.map((w) => (
                <span key={w} className="rounded-full px-[3cqw] py-[1.2cqw] text-[3.6cqw] font-semibold" style={{ background: `${HEX.neon}22`, color: HEX.neon }}>
                  {w}
                </span>
              ))}
            </div>
          </>
        ) : (
          <p className="text-[3.6cqw] leading-snug text-ash">
            Su risa promedio: {t.coqueteo.laughEarlyLen} letras al inicio, {t.coqueteo.laughLateLen} al final.
          </p>
        )}
      </div>
    </Frame>,

    // 5. Ventana fantasma
    <Frame key="fan" index={5} kicker="Ventana fantasma" accent="amber" setRef={(el) => void (refs.current[4] = el)}>
      {t.fantasma.detected ? (
        <>
          <span className="font-display text-[36cqw] font-extrabold leading-[0.82] tracking-tighter" style={{ color: HEX.amber }}>
            {fmtMult(t.fantasma.multiplier)}
          </span>
          <p className="mt-[4cqw] font-display text-[7cqw] font-extrabold leading-[1.02]">
            más lento {t.fantasma.slotLabel}
          </p>
          <p className="mt-[3cqw] text-[3.9cqw] leading-snug text-ash">
            Normalmente contesta en {fmtDuration(t.fantasma.baselineMedianSec)}. En esa franja:{" "}
            {fmtDuration(t.fantasma.slotMedianSec)}. Se repitió {t.fantasma.occurrences} veces.
          </p>
        </>
      ) : (
        <>
          <p className="font-display text-[11cqw] font-extrabold leading-[0.98]">Sin horarios raros</p>
          <p className="mt-[4cqw] text-[4.1cqw] leading-snug text-ash">
            {them} contesta igual a cualquier hora. No hay una franja donde desaparezca.
          </p>
        </>
      )}
      <div className="mt-auto">
        <div className="grid grid-cols-[auto_repeat(4,1fr)] gap-[1.2cqw]">
          <span />
          {["Mañ", "Tar", "17h", "Noc"].map((b) => (
            <span key={b} className="text-center font-mono text-[2.3cqw] uppercase text-ash">
              {b}
            </span>
          ))}
          {order.map((dow) => (
            <div key={dow} className="contents">
              <span className="pr-[1cqw] font-mono text-[2.5cqw] text-ash">{days[dow]}</span>
              {t.fantasma.heat[dow].map((v, b) => (
                <div
                  key={b}
                  className="h-[4.2cqw] rounded-[1cqw]"
                  style={{
                    background:
                      v === 0 ? "rgb(255 255 255 / 0.05)" : `rgb(255 178 36 / ${0.12 + 0.88 * Math.min(1, v / maxHeat)})`,
                  }}
                />
              ))}
            </div>
          ))}
        </div>
        <p className="mt-[2.4cqw] font-mono text-[2.6cqw] uppercase tracking-[0.12em] text-ash">
          Demora por día y hora · {t.fantasma.deletedByThem} mensajes eliminados
        </p>
      </div>
    </Frame>,
  ];

  return (
    <section aria-labelledby="cards-title">
      <div className="flex items-end justify-between gap-3 px-5">
        <div>
          <p className="label text-neon">Gratis · 5 tarjetas</p>
          <h2 id="cards-title" className="mt-1 font-display text-2xl font-extrabold text-bone">
            Tu expediente en imágenes
          </h2>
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

      <div className="no-scrollbar mt-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-2">
        {cards.map((card, i) => (
          <div key={i} className="w-[min(78vw,320px)] shrink-0 snap-center">
            <div className="overflow-hidden rounded-2xl border border-line">{card}</div>
            <button
              type="button"
              onClick={() => download(i)}
              disabled={busy !== null}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-panel py-3 text-sm font-semibold text-bone transition-colors hover:border-neon disabled:opacity-60"
            >
              {busy === i ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
              Descargar para Stories / TikTok
            </button>
          </div>
        ))}
      </div>
      {error && (
        <p role="alert" className="mx-5 mt-2 text-sm text-blood">
          {error}
        </p>
      )}
      <p className="mt-2 px-5 text-xs text-ash">Desliza para ver las 5. Se exportan a 1080 × 1920.</p>
    </section>
  );
}
