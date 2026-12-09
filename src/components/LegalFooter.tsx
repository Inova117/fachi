import Link from "next/link";
import { SUPPORT_EMAIL } from "@/lib/brand";

export function LegalFooter({ compact = false }: { compact?: boolean }) {
  return (
    <footer className={`${compact ? "mt-10 px-5" : "mt-12"} border-t border-line pt-5 text-xs leading-relaxed text-ash`}>
      <p>
        Fachi es una herramienta web SaaS de analítica estadística y psicolingüística client-side para
        archivos de texto exportados. No es un diagnóstico clínico ni prueba hechos externos al texto.
        Analiza únicamente conversaciones en las que tú participas.
      </p>
      <nav aria-label="Enlaces legales y soporte" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <Link href="/terminos" className="text-bone/80 underline-offset-4 hover:text-neon hover:underline">
          Términos
        </Link>
        <Link href="/privacidad" className="text-bone/80 underline-offset-4 hover:text-neon hover:underline">
          Privacidad
        </Link>
        <Link href="/reembolsos" className="text-bone/80 underline-offset-4 hover:text-neon hover:underline">
          Reembolsos (7 días)
        </Link>
        <a
          href={`mailto:${SUPPORT_EMAIL}`}
          className="text-bone/80 underline-offset-4 hover:text-neon hover:underline"
        >
          {SUPPORT_EMAIL}
        </a>
      </nav>
    </footer>
  );
}
