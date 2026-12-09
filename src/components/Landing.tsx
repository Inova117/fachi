"use client";

import { useRef, useState } from "react";
import { ArrowRight, FileArchive, Flame, KeyRound, Loader2, Plane, ShieldCheck, Trash2, Upload } from "lucide-react";
import { firstName } from "@/lib/format";
import type { SavedPass } from "@/lib/passStorage";
import type { PersistedCase } from "@/lib/vaultStorage";
import { ExportWalkthrough } from "./ExportWalkthrough";
import { LegalFooter } from "./LegalFooter";
import { Wordmark } from "./Wordmark";

interface Props {
  onFile: (file: File) => void;
  onSample: () => void;
  busy: boolean;
  error: string | null;
  savedPass: SavedPass | null;
  resumableCase: PersistedCase | null;
  onResumeCase: () => void;
  onDiscardCase: () => void;
}

export function Landing({
  onFile,
  onSample,
  busy,
  error,
  savedPass,
  resumableCase,
  onResumeCase,
  onDiscardCase,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  return (
    <main className="forensic-grid mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-16 pt-5">
      <header className="flex items-center justify-between gap-2">
        <Wordmark />
        {savedPass && savedPass.creditsRemaining > 0 ? (
          <span className="flex items-center gap-1.5 rounded-full border border-neon/40 bg-neon/10 px-2.5 py-1 font-mono text-[0.68rem] font-semibold text-neon">
            <KeyRound className="size-3" aria-hidden />
            {savedPass.code} · {savedPass.creditsRemaining}/{savedPass.creditsTotal}
          </span>
        ) : (
          <span className="label text-ash">Expediente abierto</span>
        )}
      </header>

      {resumableCase && (
        <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-neon/35 bg-neon/[0.08] px-3.5 py-2.5 text-xs">
          <button
            type="button"
            onClick={onResumeCase}
            className="flex min-w-0 flex-1 items-center gap-2 text-left text-bone hover:text-neon"
          >
            <span className="truncate">
              Chat guardado con <strong>{firstName(resumableCase.telemetry.meta.them)}</strong> (
              {resumableCase.telemetry.meta.totalMessages.toLocaleString("es")} msj)
            </span>
            <ArrowRight className="size-3.5 shrink-0 text-neon" aria-hidden />
          </button>
          <button
            type="button"
            onClick={onDiscardCase}
            aria-label="Descartar chat guardado"
            className="rounded-md p-1 text-ash hover:bg-white/5 hover:text-blood"
          >
            <Trash2 className="size-3.5" aria-hidden />
          </button>
        </div>
      )}

      <section className="mt-7">
        <p className="label text-neon">Autopsia forense de WhatsApp</p>
        <h1 className="mt-2.5 font-display text-[2.45rem] font-extrabold leading-[0.94] tracking-tight text-bone">
          Tu chat ya dijo la verdad.
          <span className="block text-blood">Tú no la quisiste leer.</span>
        </h1>
        <p className="mt-3 text-[0.96rem] leading-relaxed text-ash">
          En 15 segundos ves quién ruega, el día exacto en que se enfrió y a qué horas desaparece.
          Matemática pura sobre tu chat, cero horóscopos.
        </p>
      </section>

      {/* Preview above-the-fold de 2 tarjetas reales para impacto inmediato */}
      <section className="mt-5" aria-label="Ejemplo de resultados reales">
        <div className="grid grid-cols-2 gap-3">
          {/* Tarjeta preview 1: 91/100 Migajero */}
          <div
            className="relative flex flex-col overflow-hidden rounded-2xl border border-amber/35 bg-ink p-3.5"
            style={{
              backgroundImage:
                "radial-gradient(120% 70% at 50% -15%, rgb(255 178 36 / 0.22), transparent 65%)",
            }}
          >
            <div className="flex items-center justify-between font-mono text-[0.58rem] uppercase tracking-[0.14em] text-amber">
              <span>Migajero</span>
              <span className="text-ash">01/05</span>
            </div>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="font-display text-[2.6rem] font-extrabold leading-none tracking-tighter text-amber">
                91
              </span>
              <span className="font-mono text-xs text-ash">/100</span>
            </div>
            <p className="mt-1.5 font-display text-[0.86rem] font-extrabold leading-tight text-bone">
              Migajero nivel leyenda
            </p>
            <p className="mt-1 text-[0.68rem] leading-snug text-ash">Tú abres el 84% · 14 dobles textos</p>
            <div className="mt-auto pt-3">
              <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className="h-full w-[84%] rounded-full bg-amber" />
              </div>
            </div>
          </div>

          {/* Tarjeta preview 2: 9.4x Ventana Fantasma */}
          <div
            className="relative flex flex-col overflow-hidden rounded-2xl border border-blood/40 bg-ink p-3.5"
            style={{
              backgroundImage:
                "radial-gradient(120% 70% at 50% -15%, rgb(255 46 77 / 0.24), transparent 65%)",
            }}
          >
            <div className="flex items-center justify-between font-mono text-[0.58rem] uppercase tracking-[0.14em] text-blood">
              <span>Ventana fantasma</span>
              <span className="text-ash">05/05</span>
            </div>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="font-display text-[2.6rem] font-extrabold leading-none tracking-tighter text-blood">
                9.4×
              </span>
            </div>
            <p className="mt-1.5 font-display text-[0.86rem] font-extrabold leading-tight text-bone">
              Más lento viernes de noche
            </p>
            <p className="mt-1 text-[0.68rem] leading-snug text-ash">Normal: 4 min → 20h–02h: 38 min</p>
            <div className="mt-auto grid grid-cols-7 gap-1 pt-3" aria-hidden>
              {[0.15, 0.2, 0.18, 0.25, 0.95, 0.9, 0.22].map((op, i) => (
                <span
                  key={i}
                  className="h-1.5 rounded-[2px]"
                  style={{ background: op > 0.7 ? "#ff2e4d" : `rgb(255 255 255 / ${op})` }}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="mt-5">
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const f = e.dataTransfer.files[0];
            if (f) onFile(f);
          }}
          className={`flex w-full flex-col items-center gap-2.5 rounded-2xl border-2 border-dashed px-5 py-7 text-center transition-colors ${
            over ? "border-neon bg-neon/10" : "border-neon/45 bg-panel hover:border-neon"
          } disabled:opacity-60`}
        >
          {busy ? (
            <Loader2 className="size-7 animate-spin text-neon" aria-hidden />
          ) : (
            <Upload className="size-7 text-neon" aria-hidden />
          )}
          <span className="font-display text-xl font-bold text-bone">
            {busy ? "Abriendo el archivo…" : "Sube tu chat exportado"}
          </span>
          <span className="flex items-center gap-1.5 text-xs text-ash">
            <FileArchive className="size-3.5" aria-hidden />
            Acepta .zip o .txt de iPhone y Android · 5 tarjetas gratis
          </span>
        </button>
        <input
          ref={input}
          type="file"
          accept=".zip,.txt,application/zip,text/plain"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            e.target.value = "";
          }}
        />
        {error && (
          <p role="alert" className="mt-3 rounded-xl border border-blood/40 bg-blood/10 px-4 py-3 text-sm text-bone">
            {error}
          </p>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={onSample}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-amber/40 bg-amber/10 px-5 py-3.5 text-sm font-semibold text-amber transition-colors hover:bg-amber/20 disabled:opacity-60"
        >
          <Flame className="size-4" aria-hidden />
          Probar ahora con un chat tóxico de ejemplo
        </button>
      </section>

      <section className="mt-5 rounded-2xl border border-neon/25 bg-neon/[0.05] p-3.5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-neon" aria-hidden />
          <div>
            <p className="text-sm font-semibold text-bone">Modo Bóveda Local · Zero-Upload</p>
            <p className="mt-0.5 text-xs leading-relaxed text-ash">
              Tus mensajes se leen en la memoria de tu teléfono, nunca en nuestros servidores.
            </p>
            <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-neon">
              <Plane className="size-3.5" aria-hidden />
              ¿No nos crees? Activa el modo avión y sube tu chat.
            </p>
          </div>
        </div>
      </section>

      <ExportWalkthrough />

      <LegalFooter />
    </main>
  );
}
