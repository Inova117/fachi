import type { Metadata } from "next";
import { LegalPageShell } from "@/components/LegalPageShell";
import { SUPPORT_EMAIL } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Política de Reembolsos · Fachi",
  description: "Política clara de reembolso de 7 días para todos los planes de Fachi procesados mediante Polar.sh.",
};

export default function ReembolsosPage() {
  return (
    <LegalPageShell kicker="Garantía de compra" title="Política de Reembolsos (7 días)" updated="Diciembre 2026">
      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold text-bone">1. Garantía de reembolso de 7 días</h2>
        <p>
          Fachi es una <strong className="text-bone">herramienta web SaaS de analítica estadística y psicolingüística client-side para archivos de texto exportados</strong>.
          Ofrecemos una política de reembolso transparente de <strong className="text-bone">7 días calendario</strong>{" "}
          desde la fecha de compra en cualquiera de nuestros planes de pago único (Radiografía Simple, Autopsia Forense
          Completa y Pase Detective de 3 Chats).
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold text-bone">2. Cuándo aplica</h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Si ocurrió un fallo técnico que impidió generar o visualizar tu reporte tras completar el pago.</li>
          <li>Si el archivo exportado no pudo procesarse correctamente o se produjo un cargo duplicado accidental.</li>
          <li>Si dentro de los primeros 7 días el reporte no cumplió con lo descrito en el plan adquirido.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold text-bone">3. Cómo solicitar tu reembolso</h2>
        <p>
          Envía un correo a{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="text-neon underline underline-offset-4">
            {SUPPORT_EMAIL}
          </a>{" "}
          dentro de los 7 días posteriores a tu compra indicando el correo usado en el checkout, el número de orden de
          Polar o tu código de pase (<code className="font-mono text-xs text-bone">FCH-XXXX</code> si aplica).
        </p>
        <p>
          Respondemos en menos de 48 horas hábiles. Una vez aprobado, el reembolso se emite al método de pago original
          a través de <strong className="text-bone">Polar.sh</strong> (Merchant of Record) y suele reflejarse en tu
          estado de cuenta entre 5 y 10 días hábiles según tu banco. En caso de reembolso de un Pase Detective, el
          código asociado queda desactivado.
        </p>
      </section>
    </LegalPageShell>
  );
}
