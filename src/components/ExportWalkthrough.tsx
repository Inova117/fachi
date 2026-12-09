"use client";

import { useEffect, useState } from "react";
import { Check, ChevronLeft, ChevronRight, MoreVertical, Share } from "lucide-react";

type OS = "ios" | "android";

const STEP_DURATION_MS = 2000; // 3 pasos × 2s = bucle exacto de 6 segundos

const META: Record<OS, { n: string; title: string; detail: string }[]> = {
  ios: [
    { n: "01", title: "Toca el nombre arriba", detail: "Dentro del chat, toca su nombre en la barra superior." },
    { n: "02", title: "Baja y toca «Exportar chat»", detail: "Al final de su info verás el botón de exportar." },
    { n: "03", title: "Elige «Sin archivos»", detail: "Pesa menos de 300 KB y se guarda en 2 segundos." },
  ],
  android: [
    { n: "01", title: "Toca ⋮ y luego «Más»", detail: "En la esquina superior derecha del chat." },
    { n: "02", title: "Toca «Exportar chat»", detail: "Aparece dentro del submenú «Más»." },
    { n: "03", title: "Elige «Sin archivos»", detail: "Se genera un .zip ligero listo para subir aquí." },
  ],
};

function TapRing() {
  return (
    <span className="pointer-events-none relative flex size-5 items-center justify-center" aria-hidden>
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-neon/60" />
      <span className="relative inline-flex size-2.5 rounded-full bg-neon shadow-[0_0_10px_#1df5a4]" />
    </span>
  );
}

export function ExportWalkthrough() {
  const [os, setOs] = useState<OS>("ios");
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [cycleKey, setCycleKey] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setStep((s) => ((s + 1) % 3) as 0 | 1 | 2);
    }, STEP_DURATION_MS);
    return () => window.clearInterval(id);
  }, [os, cycleKey]);

  const pickOs = (next: OS) => {
    setOs(next);
    setStep(0);
    setCycleKey((k) => k + 1);
  };

  const pickStep = (next: 0 | 1 | 2) => {
    setStep(next);
    setCycleKey((k) => k + 1);
  };

  const steps = META[os];

  return (
    <section className="mt-10" aria-labelledby="export-guide-title">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="label text-neon">Guía visual · 6 segundos</p>
          <h2 id="export-guide-title" className="mt-1 font-display text-xl font-bold text-bone">
            Cómo sacar tu chat de WhatsApp
          </h2>
        </div>
        <div className="inline-flex shrink-0 rounded-full border border-line bg-panel p-1 text-xs" role="tablist">
          {(["ios", "android"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={os === k}
              onClick={() => pickOs(k)}
              className={`rounded-full px-3 py-1 font-semibold transition-colors ${
                os === k ? "bg-bone text-ink" : "text-ash hover:text-bone"
              }`}
            >
              {k === "ios" ? "iPhone" : "Android"}
            </button>
          ))}
        </div>
      </div>

      {/* Maqueta animada en bucle de 6s mostrando exactamente dónde tocar */}
      <div className="mt-4 overflow-hidden rounded-2xl border border-line bg-panel">
        {/* Barra de progreso de 3 tramos (2s cada uno = 6s total) */}
        <div className="grid grid-cols-3 gap-1.5 px-3 pt-3" aria-hidden>
          {([0, 1, 2] as const).map((idx) => (
            <div key={idx} className="h-1 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-neon transition-all duration-300"
                style={{
                  width: idx < step ? "100%" : idx === step ? "100%" : "0%",
                  opacity: idx <= step ? 1 : 0.2,
                }}
              />
            </div>
          ))}
        </div>

        {/* Pantalla simulada de WhatsApp */}
        <div className="p-3.5">
          <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0b141a] text-xs shadow-inner">
            {/* Paso 0: Chat abierto */}
            {step === 0 && (
              <div className="p-3">
                <div className="flex items-center justify-between rounded-lg bg-[#1f2c34] px-2.5 py-2">
                  <div className="flex items-center gap-2">
                    <ChevronLeft className="size-4 text-ash" aria-hidden />
                    <div className="size-6 rounded-full bg-amber/25 text-center font-bold leading-6 text-amber">D</div>
                    <div
                      className={`flex items-center gap-2 rounded-md px-1.5 py-0.5 ${
                        os === "ios" ? "border border-neon/70 bg-neon/15" : ""
                      }`}
                    >
                      <div>
                        <p className="font-semibold leading-tight text-bone">Diego</p>
                        <p className="text-[0.64rem] text-ash">últ. vez hoy 00:41</p>
                      </div>
                      {os === "ios" && <TapRing />}
                    </div>
                  </div>
                  <div
                    className={`flex items-center gap-1 rounded-md p-1 ${
                      os === "android" ? "border border-neon/70 bg-neon/15" : ""
                    }`}
                  >
                    {os === "android" && <TapRing />}
                    <MoreVertical className="size-4 text-bone" aria-hidden />
                  </div>
                </div>

                {os === "android" ? (
                  <div className="ml-auto mt-2 w-40 rounded-lg border border-white/10 bg-[#233138] p-1.5 text-[0.72rem]">
                    <p className="px-2 py-1 text-ash">Ver contacto</p>
                    <p className="px-2 py-1 text-ash">Silenciar</p>
                    <div className="flex items-center justify-between rounded bg-neon/15 px-2 py-1 font-semibold text-neon">
                      <span>Más</span>
                      <ChevronRight className="size-3.5" aria-hidden />
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 space-y-1.5 px-1">
                    <div className="ml-auto w-3/4 rounded-lg bg-[#005c4b] px-2.5 py-1.5 text-[0.7rem] text-bone/90">
                      ¿Sigues despierto?
                    </div>
                    <div className="w-2/3 rounded-lg bg-[#202c33] px-2.5 py-1.5 text-[0.7rem] text-ash">
                      perdón me quedé dormido jajaja
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Paso 1: Botón Exportar chat */}
            {step === 1 && (
              <div className="p-3">
                <p className="font-mono text-[0.64rem] uppercase tracking-wider text-ash">
                  {os === "ios" ? "Info. del contacto" : "Menú · Más"}
                </p>
                <div className="mt-2 divide-y divide-white/5 overflow-hidden rounded-lg bg-[#1f2c34] text-[0.75rem]">
                  <div className="px-3 py-2 text-ash">{os === "ios" ? "Mensajes destacados" : "Reportar"}</div>
                  <div className="px-3 py-2 text-ash">{os === "ios" ? "Bloquear contacto" : "Vaciar chat"}</div>
                  <div className="flex items-center justify-between border border-neon/70 bg-neon/15 px-3 py-2.5 font-semibold text-neon">
                    <span className="flex items-center gap-2">
                      <Share className="size-3.5" aria-hidden />
                      Exportar chat
                    </span>
                    <TapRing />
                  </div>
                </div>
              </div>
            )}

            {/* Paso 2: Modal Sin archivos */}
            {step === 2 && (
              <div className="p-3">
                <div className="rounded-lg border border-white/10 bg-[#1f2c34] p-3 text-center">
                  <p className="font-semibold text-bone">¿Incluir archivos multimedia?</p>
                  <p className="mt-1 text-[0.68rem] text-ash">
                    Sin fotos ni videos tarda 2 segundos y pesa menos de 300 KB.
                  </p>
                  <div className="mt-3 space-y-1.5">
                    <div className="rounded-lg border border-white/10 px-3 py-1.5 text-ash/70 line-through">
                      Adjuntar archivos
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-neon bg-neon/20 px-3 py-2 font-bold text-neon">
                      <span className="flex items-center gap-1.5">
                        <Check className="size-3.5" aria-hidden />
                        Sin archivos
                      </span>
                      <TapRing />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Lista clicable de los 3 pasos sincronizada con la animación */}
          <ol className="mt-3 grid grid-cols-3 gap-2">
            {steps.map((s, idx) => {
              const active = idx === step;
              return (
                <li key={s.n}>
                  <button
                    type="button"
                    onClick={() => pickStep(idx as 0 | 1 | 2)}
                    className={`flex h-full w-full flex-col rounded-xl border p-2.5 text-left transition-colors ${
                      active ? "border-neon/60 bg-neon/10" : "border-line bg-panel-2 hover:border-bone/30"
                    }`}
                  >
                    <span className={`font-mono text-[0.65rem] ${active ? "text-neon" : "text-ash"}`}>{s.n}</span>
                    <span className="mt-1 text-xs font-semibold leading-tight text-bone">{s.title}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="mt-2.5 text-xs text-ash">{steps[step].detail}</p>
        </div>
      </div>
    </section>
  );
}
