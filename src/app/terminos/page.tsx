import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/LegalPageShell";
import { SUPPORT_EMAIL } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Términos y Condiciones · Fachi",
  description: "Condiciones de uso de Fachi, herramienta web SaaS de analítica estadística y psicolingüística client-side.",
};

export default function TerminosPage() {
  return (
    <LegalPageShell kicker="Marco legal" title="Términos y Condiciones" updated="Diciembre 2026">
      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold text-bone">1. Naturaleza del servicio</h2>
        <p>
          Fachi es una <strong className="text-bone">herramienta web SaaS de analítica estadística y psicolingüística client-side para archivos de texto exportados</strong>{" "}
          (formatos <code className="font-mono text-xs text-bone">.txt</code> y{" "}
          <code className="font-mono text-xs text-bone">.zip</code>). El servicio calcula métricas de frecuencia,
          tiempos de respuesta, distribución temporal y patrones léxicos directamente en el navegador del usuario y, de
          forma opcional mediante pago único, genera reportes textuales interpretativos automatizados.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold text-bone">2. Uso permitido y responsabilidad</h2>
        <p>
          Al utilizar Fachi declaras que eres mayor de 18 años y que únicamente cargas archivos de conversaciones en
          las que participas directamente o sobre las que cuentas con autorización legítima. Queda prohibido el uso de
          la plataforma para acoso, doxing, suplantación o análisis de datos obtenidos sin consentimiento.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold text-bone">3. Alcance informativo</h2>
        <p>
          Los resultados estadísticos y reportes generados tienen fines estrictamente informativos y de
          entretenimiento analítico. No constituyen diagnóstico médico, psicológico, legal ni forense judicial, ni
          verifican hechos ocurridos fuera del archivo de texto analizado.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold text-bone">4. Pagos, pases y facturación</h2>
        <p>
          Los reportes avanzados y el Pase de 3 Chats (código <code className="font-mono text-xs text-bone">FCH-XXXX</code>)
          se ofrecen bajo modalidad de pago único sin suscripciones automáticas. El procesamiento de pagos, impuestos y
          facturación se realiza de forma segura a través de nuestro Merchant of Record (<strong className="text-bone">Polar.sh</strong>).
          Consulta nuestra{" "}
          <Link href="/reembolsos" className="text-neon underline underline-offset-4">
            Política de Reembolsos de 7 días
          </Link>
          .
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold text-bone">5. Contacto y soporte</h2>
        <p>
          Para consultas técnicas, dudas sobre un pase o solicitudes relacionadas con estos términos, escríbenos a{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="text-neon underline underline-offset-4">
            {SUPPORT_EMAIL}
          </a>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
