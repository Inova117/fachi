import type { Metadata } from "next";
import { LegalPageShell } from "@/components/LegalPageShell";
import { SUPPORT_EMAIL } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Política de Privacidad · Fachi",
  description: "Cómo protege Fachi tus archivos exportados mediante procesamiento client-side y anonimización local.",
};

export default function PrivacidadPage() {
  return (
    <LegalPageShell kicker="Privacidad por diseño" title="Política de Privacidad" updated="Diciembre 2026">
      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold text-bone">1. Procesamiento 100% client-side (Zero-Upload)</h2>
        <p>
          Fachi es una <strong className="text-bone">herramienta web SaaS de analítica estadística y psicolingüística client-side para archivos de texto exportados</strong>.
          El archivo <code className="font-mono text-xs text-bone">.zip</code> o{" "}
          <code className="font-mono text-xs text-bone">.txt</code> que seleccionas se descomprime, analiza y convierte
          en métricas y tarjetas visuales íntegramente en la memoria de tu propio navegador. Nunca subimos tu historial
          completo a nuestros servidores.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold text-bone">2. Anonimización local antes del reporte avanzado</h2>
        <p>
          Únicamente cuando decides desbloquear un reporte avanzado con IA, tu navegador reemplaza localmente los
          nombres de los participantes por alias genéricos (<code className="font-mono text-xs text-bone">SUJETO_USUARIO</code>,{" "}
          <code className="font-mono text-xs text-bone">SUJETO_OBJETIVO</code>) y enmascara números de teléfono,
          correos electrónicos, enlaces y secuencias numéricas largas antes de enviar solo un resumen estadístico y
          hasta 20 fragmentos acotados al proveedor de inferencia. No almacenamos los textos de tus chats en ninguna
          base de datos.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold text-bone">3. Almacenamiento local en tu dispositivo</h2>
        <p>
          Para evitar que pierdas tu análisis durante un proceso de pago en móvil, guardamos temporalmente los
          resultados ya calculados en el almacenamiento local (<code className="font-mono text-xs text-bone">IndexedDB</code>)
          de tu navegador (caducan automáticamente en 24 horas o al pulsar «Otro chat»). Si compras un Pase de 3 Chats,
          tu código <code className="font-mono text-xs text-bone">FCH-XXXX</code> se guarda en{" "}
          <code className="font-mono text-xs text-bone">localStorage</code> para facilitar su uso sin requerir registro.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold text-bone">4. Datos de pago y terceros</h2>
        <p>
          No recopilamos ni almacenamos datos de tarjetas bancarias. Todos los cobros son procesados por{" "}
          <strong className="text-bone">Polar.sh</strong> como Merchant of Record. En nuestro backend únicamente
          conservamos el identificador de sesión/orden, el plan adquirido, el código de pase{" "}
          <code className="font-mono text-xs text-bone">FCH-XXXX</code>, sus créditos restantes y huellas criptográficas
          sin datos personales para evitar descuentos duplicados.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold text-bone">5. Derechos y contacto</h2>
        <p>
          Puedes borrar todos los datos locales desde tu navegador en cualquier momento. Para solicitudes de
          privacidad o eliminación de registros de soporte/pases, escribe a{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="text-neon underline underline-offset-4">
            {SUPPORT_EMAIL}
          </a>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
