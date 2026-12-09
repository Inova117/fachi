"use client";

import { useState } from "react";
import { AlertTriangle, Check, KeyRound, Loader2, Lock, X } from "lucide-react";
import { EPISODE_LABEL, type Episode, type ForensicTelemetry } from "@/lib/forensicMetrics";
import { fmtDateTime, fmtMult, firstName } from "@/lib/format";
import { isValidPassFormat, normalizePassCode, type SavedPass } from "@/lib/passStorage";
import { detectLocalCurrency, formatLocal, formatUsd, PLANS, type Currency, type PlanId } from "@/lib/pricing";

interface Props {
  t: ForensicTelemetry;
  founder: boolean;
  loadingPlan: PlanId | null;
  loadingPass: boolean;
  error: string | null;
  savedPass: SavedPass | null;
  onUnlock: (plan: PlanId) => void;
  onUnlockWithPass: (code: string) => void;
}

/** Relleno que se muestra difuminado. El análisis real no existe hasta desbloquear. */
const FILLER = [
  "Esta secuencia coincide con una maniobra recurrente en tus fechas críticas y explica el cambio brusco de poder en el vínculo.",
  "El patrón horario se repite en semanas consecutivas con la misma caída de interés y el mismo tipo de excusa posterior.",
  "Lo que buscaba provocar con ese mensaje contradice lo que dice en voz alta y encaja con las otras dos pruebas del chat.",
];

const ORDER: Episode["type"][] = ["darvo", "excusa", "coqueteo", "tension", "caida_tono"];

/**
 * Porcentaje heurístico real de riesgo de enfriamiento/ghosting a 30 días
 * calculado 100% en JS a partir de la telemetría del chat (jamás "00%").
 */
export function computeThirtyDayRiskPct(t: ForensicTelemetry): number {
  const base = t.pronostico.ghosting + Math.round(t.pronostico.enfriamiento * 0.45);
  const boost = (t.fantasma.detected ? 4 : 0) + Math.min(6, t.eventos.darvoCount * 2);
  return Math.min(96, Math.max(14, Math.round(base + boost)));
}

/** Tres evidencias de tipos distintos; solo se enseñan las primeras palabras. */
function pickEvidence(episodes: Episode[]): Episode[] {
  const picked: Episode[] = [];
  for (const type of ORDER) {
    const best = episodes.filter((e) => e.type === type).sort((a, b) => b.score - a.score)[0];
    if (best) picked.push(best);
    if (picked.length === 3) break;
  }
  return picked;
}

function teaser(text: string): string {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  return words.slice(0, Math.min(5, Math.max(2, Math.ceil(words.length / 2)))).join(" ");
}

const TYPE_COLOR: Record<Episode["type"], string> = {
  darvo: "text-blood border-blood/40 bg-blood/10",
  tension: "text-blood border-blood/40 bg-blood/10",
  excusa: "text-amber border-amber/40 bg-amber/10",
  caida_tono: "text-amber border-amber/40 bg-amber/10",
  coqueteo: "text-neon border-neon/40 bg-neon/10",
};

export function PaywallSection({
  t,
  founder,
  loadingPlan,
  loadingPass,
  error,
  savedPass,
  onUnlock,
  onUnlockWithPass,
}: Props) {
  const evidence = pickEvidence(t.episodios);
  const them = firstName(t.meta.them);
  const riskPct = computeThirtyDayRiskPct(t);
  const riskTier = riskPct >= 70 ? "Riesgo crítico" : riskPct >= 45 ? "Alerta activa" : "Señal detectada";

  // Este componente solo se monta tras una acción del usuario, nunca en el
  // servidor, así que leer la zona horaria al iniciar no rompe la hidratación.
  const [local] = useState<Currency | null>(() => detectLocalCurrency());
  const [showLocal, setShowLocal] = useState(local !== null);
  const [showCodeInput, setShowCodeInput] = useState(false);
  const [codeDraft, setCodeDraft] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);

  const price = (usd: number) => (showLocal && local ? formatLocal(usd, local) : formatUsd(usd));
  const busy = loadingPlan !== null || loadingPass;

  const submitManualCode = () => {
    const normalized = normalizePassCode(codeDraft);
    if (!isValidPassFormat(normalized)) {
      setCodeError("El código debe tener formato FCH-XXXX (8 caracteres).");
      return;
    }
    setCodeError(null);
    onUnlockWithPass(normalized);
  };

  return (
    <section aria-labelledby="paywall-title" className="px-5">
      <div className="flex items-center gap-2">
        <AlertTriangle className="size-3.5 text-blood" aria-hidden />
        <p className="label text-blood">Expediente forense listo · evidencia retenida</p>
      </div>
      <h2 id="paywall-title" className="mt-1.5 font-display text-[1.92rem] font-extrabold leading-[0.98] text-bone">
        {t.fantasma.detected
          ? `Aislamos ${t.episodios.length} pruebas críticas y una ventana fantasma ${fmtMult(t.fantasma.multiplier)}.`
          : `Aislamos ${t.episodios.length} episodios críticos en tu chat con ${them}.`}
      </h2>
      <p className="mt-3 text-sm leading-relaxed text-ash">
        Las tarjetas son solo los números. Adentro están las citas exactas, las maniobras que usó{" "}
        {them}, si hay patrón de atención dividida y qué va a pasar en los próximos 30 días.
      </p>

      <div className="mt-5 space-y-3">
        {evidence.map((e, i) => (
          <article key={e.anchorTs + e.type} className="overflow-hidden rounded-2xl border border-line bg-panel">
            <div className="p-4">
              <div className="flex items-center justify-between gap-2">
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TYPE_COLOR[e.type]}`}>
                  {EPISODE_LABEL[e.type]}
                </span>
                <time className="font-mono text-xs text-ash">{fmtDateTime(e.anchorTs)}</time>
              </div>
              <p className="mt-3 text-[1.02rem] leading-snug text-bone">
                <span className="text-ash">{e.anchorWho === "me" ? "Tú" : them}: </span>«{teaser(e.anchorText)}{" "}
                <span className="redacted" aria-hidden>
                  resto del mensaje oculto aquí
                </span>
                »
              </p>
            </div>
            <div className="relative border-t border-line bg-black/40 p-4">
              <p className="label text-ash">Veredicto forense</p>
              <p className="redacted mt-2 text-sm leading-relaxed text-bone" aria-hidden>
                {FILLER[i % FILLER.length]}
              </p>
              <div className="absolute inset-0 grid place-items-center backdrop-blur-[2px]">
                <span className="flex items-center gap-1.5 rounded-full border border-blood/40 bg-ink/95 px-3 py-1.5 text-xs font-semibold text-bone">
                  <Lock className="size-3.5 text-blood" aria-hidden /> Desbloquear lectura
                </span>
              </div>
            </div>
          </article>
        ))}

        <div className="grid grid-cols-2 gap-3">
          <div className="relative overflow-hidden rounded-2xl border border-blood/35 bg-panel p-4">
            <p className="label text-blood">Riesgo a 30 días</p>
            <p className="redacted mt-2 font-display text-5xl font-extrabold leading-none text-blood" aria-hidden>
              {riskPct}%
            </p>
            <p className="mt-2 font-mono text-[0.66rem] uppercase tracking-wider text-ash">{riskTier}</p>
            <Lock className="absolute right-3 top-3 size-4 text-blood/80" aria-hidden />
          </div>
          <div className="relative overflow-hidden rounded-2xl border border-amber/35 bg-panel p-4">
            <p className="label text-amber">Atención dividida</p>
            <p className="mt-1.5 text-xs font-semibold text-bone">
              {t.fantasma.detected
                ? `${t.fantasma.occurrences} incidentes · ${t.fantasma.deletedByThem} borrados`
                : `${t.eventos.darvoCount} inversiones · ${t.fantasma.deletedByThem} borrados`}
            </p>
            <p className="redacted mt-1.5 text-xs leading-snug text-ash" aria-hidden>
              Hipótesis ordenadas por probabilidad matemática y citas exactas
            </p>
            <Lock className="absolute right-3 top-3 size-4 text-amber/80" aria-hidden />
          </div>
        </div>
      </div>

      {/* Pase Detective activo en localStorage (3 -> 2 -> 1) */}
      {savedPass && savedPass.creditsRemaining > 0 && (
        <div className="glow-neon mt-7 rounded-2xl border border-neon/50 bg-neon/[0.08] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-mono text-xs font-bold text-neon">
              <KeyRound className="size-4" aria-hidden />
              PASE ACTIVO · {savedPass.code}
            </span>
            <div className="flex items-center gap-1" aria-label={`${savedPass.creditsRemaining} de ${savedPass.creditsTotal} chats restantes`}>
              {Array.from({ length: savedPass.creditsTotal }, (_, idx) => (
                <span
                  key={idx}
                  className={`size-2 rounded-full ${idx < savedPass.creditsRemaining ? "bg-neon" : "bg-white/15"}`}
                />
              ))}
            </div>
          </div>
          <p className="mt-2 text-sm text-bone">
            Te quedan <strong>{savedPass.creditsRemaining}</strong> de {savedPass.creditsTotal} chats en tu Pase
            Detective.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => onUnlockWithPass(savedPass.code)}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-neon py-3.5 text-sm font-bold text-ink transition-colors hover:bg-neon/90 disabled:opacity-60"
          >
            {loadingPass && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {loadingPass
              ? "Validando tu pase…"
              : `Desbloquear ahora con ${savedPass.code} (usa 1 crédito)`}
          </button>
        </div>
      )}

      {savedPass && savedPass.creditsRemaining === 0 && (
        <p className="mt-6 rounded-xl border border-line bg-panel px-3.5 py-2.5 text-xs text-ash">
          Tu pase <span className="font-mono text-bone">{savedPass.code}</span> ya completó sus{" "}
          {savedPass.creditsTotal} chats (0/{savedPass.creditsTotal}). Elige un plan para desbloquear este expediente.
        </p>
      )}

      <div className="mt-7 flex items-center justify-between">
        <h3 className="font-display text-xl font-bold text-bone">Desbloquea el expediente</h3>
        {local && (
          <div className="inline-flex rounded-full border border-line bg-panel p-0.5 text-xs">
            {[false, true].map((v) => (
              <button
                key={String(v)}
                type="button"
                aria-pressed={showLocal === v}
                onClick={() => setShowLocal(v)}
                className={`rounded-full px-3 py-1 font-medium ${showLocal === v ? "bg-bone text-ink" : "text-ash"}`}
              >
                {v ? local.code : "USD"}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Orden móvil exacto: 1) $6.99 destacado, 2) $9.99 Pase 3 chats, 3) $3.99 señuelo secundario */}
      <div className="mt-4 space-y-3">
        {PLANS.map((p) => {
          const isFeatured = !!p.featured;
          const isDetective = p.id === "detective";
          const isSecondary = !!p.secondary;
          return (
            <div
              key={p.id}
              className={`relative rounded-2xl border p-4 ${
                isFeatured
                  ? "glow-neon border-transparent bg-neon/[0.08]"
                  : isDetective
                    ? "border-amber/40 bg-panel"
                    : "border-line/80 bg-panel/70 opacity-90"
              }`}
            >
              {isFeatured && (
                <span className="absolute -top-2.5 left-4 rounded-full bg-neon px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wider text-ink">
                  Más elegido
                </span>
              )}
              {isDetective && (
                <span className="absolute -top-2.5 left-4 rounded-full border border-amber/50 bg-ink px-2.5 py-0.5 text-[0.66rem] font-bold uppercase tracking-wider text-amber">
                  3 chats · $3.33 c/u
                </span>
              )}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className={`font-display font-bold ${isSecondary ? "text-base text-bone/85" : "text-lg text-bone"}`}>
                    {p.name}
                  </p>
                  <p className="text-sm text-ash">{p.tagline}</p>
                </div>
                <div className="text-right">
                  <p className={`font-display font-extrabold ${isSecondary ? "text-xl text-bone/85" : "text-2xl text-bone"}`}>
                    {price(p.usd)}
                  </p>
                  {showLocal && local && <p className="text-[0.68rem] text-ash">aprox. · {formatUsd(p.usd)} USD</p>}
                </div>
              </div>
              <ul className="mt-3 space-y-1.5 text-sm">
                {p.includes.map((x) => (
                  <li key={x} className={`flex gap-2 ${isSecondary ? "text-bone/80" : "text-bone"}`}>
                    <Check
                      className={`mt-0.5 size-4 shrink-0 ${isDetective ? "text-amber" : "text-neon"}`}
                      aria-hidden
                    />
                    {x}
                  </li>
                ))}
                {p.excludes.map((x) => (
                  <li key={x} className="flex gap-2 text-ash line-through decoration-ash/50">
                    <X className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {x}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                disabled={busy}
                onClick={() => onUnlock(p.id)}
                className={`mt-4 flex w-full items-center justify-center gap-2 rounded-xl py-3.5 font-bold transition-colors disabled:opacity-60 ${
                  isFeatured
                    ? "bg-neon text-ink hover:bg-neon/90"
                    : isDetective
                      ? "border border-amber/50 bg-amber/15 text-amber hover:bg-amber/25"
                      : "border border-line bg-panel-2 text-ash hover:border-bone/30 hover:text-bone"
                }`}
              >
                {loadingPlan === p.id && <Loader2 className="size-4 animate-spin" aria-hidden />}
                {loadingPlan === p.id
                  ? "Redactando tu expediente…"
                  : founder
                    ? `Simular pago de ${formatUsd(p.usd)}`
                    : `Desbloquear por ${price(p.usd)}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Canje manual de código FCH-XXXX (sin crear cuenta) */}
      <div className="mt-5 rounded-2xl border border-line bg-panel p-4">
        <button
          type="button"
          onClick={() => setShowCodeInput((v) => !v)}
          className="flex w-full items-center justify-between text-left text-xs font-semibold text-bone"
        >
          <span className="flex items-center gap-2">
            <KeyRound className="size-3.5 text-neon" aria-hidden />
            ¿Ya tienes un código de Pase Detective (FCH-XXXX)?
          </span>
          <span className="text-ash">{showCodeInput ? "Ocultar" : "Ingresar"}</span>
        </button>
        {showCodeInput && (
          <div className="mt-3">
            <div className="flex gap-2">
              <input
                type="text"
                value={codeDraft}
                onChange={(e) => setCodeDraft(e.target.value.toUpperCase())}
                maxLength={8}
                placeholder="FCH-7K4M"
                aria-label="Código de pase FCH-XXXX"
                className="min-w-0 flex-1 rounded-xl border border-line bg-black/50 px-3.5 py-2.5 font-mono text-sm uppercase tracking-wider text-bone placeholder:text-ash/50 focus:border-neon focus:outline-none"
              />
              <button
                type="button"
                disabled={busy || !codeDraft.trim()}
                onClick={submitManualCode}
                className="shrink-0 rounded-xl bg-bone px-4 py-2.5 text-sm font-bold text-ink disabled:opacity-50"
              >
                {loadingPass ? "…" : "Usar"}
              </button>
            </div>
            {codeError && (
              <p role="alert" className="mt-2 text-xs text-blood">
                {codeError}
              </p>
            )}
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-xl border border-blood/40 bg-blood/10 px-4 py-3 text-sm text-bone">
          {error}
        </p>
      )}
      <p className="mt-4 text-xs leading-relaxed text-ash">
        Pago único seguro (sin suscripción) con garantía de reembolso de 7 días. Tu chat queda guardado localmente en tu
        teléfono antes de abrir el pago para que no lo pierdas si la página recarga. A la IA solo viajan fragmentos
        anonimizados.
      </p>
    </section>
  );
}
