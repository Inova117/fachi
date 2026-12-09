import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { LegalFooter } from "./LegalFooter";
import { Wordmark } from "./Wordmark";

export function LegalPageShell({
  kicker,
  title,
  updated,
  children,
}: {
  kicker: string;
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <main className="forensic-grid mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-5 pb-16 pt-6">
      <header className="flex items-center justify-between gap-3">
        <Link href="/" aria-label="Volver al inicio de Fachi">
          <Wordmark />
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-3 py-1.5 text-xs font-medium text-bone hover:border-neon"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Volver a la app
        </Link>
      </header>

      <article className="mt-10 flex-1 space-y-6 text-sm leading-relaxed text-ash">
        <div>
          <p className="label text-neon">{kicker}</p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-bone">{title}</h1>
          <p className="mt-2 font-mono text-xs text-ash">Última actualización: {updated}</p>
        </div>
        <div className="space-y-5 rounded-2xl border border-line bg-panel p-6">{children}</div>
      </article>

      <LegalFooter />
    </main>
  );
}
