# Fachi

Análisis forense de chats exportados de WhatsApp. Webapp mobile-first (Next.js App Router + TypeScript + Tailwind + Gemini).

El archivo se lee y se mide **en el navegador**. Al servidor solo viaja, y solo cuando se desbloquea el expediente, un resumen de métricas y hasta 20 fragmentos con nombres, teléfonos, correos y enlaces ya reemplazados.

## Arrancar

```bash
npm install
cp .env.example .env.local   # pon tu GEMINI_API_KEY
npm run dev                  # http://localhost:3000
```

Para abrirlo desde el celular en la misma wifi: `npx next dev -H 0.0.0.0` y entra a `http://<ip-de-tu-compu>:3000`.

Sin `GEMINI_API_KEY` todo funciona igual, pero el expediente se arma con plantillas y la pantalla lo marca como "Modo demostración".

## Probar

1. Botón **Probar con un chat tóxico de ejemplo**, o sube un `.zip` / `.txt` exportado de WhatsApp ("Exportar chat" → "Sin archivos").
2. Mira las 5 tarjetas y descárgalas (PNG 1080 × 1920).
3. Activa **Modo Fundador** en la barra de arriba y pulsa "Simular pago" en cualquier plan: llama de verdad a `/api/forensic-report`.

```bash
npm test          # parser (iOS, Android, .zip), métricas, anonimizador, expediente
npm run typecheck
npm run lint
npm run build
```

## Mapa del código

| Archivo | Qué hace |
| --- | --- |
| `src/lib/whatsappParser.ts` | Parser universal: iOS/Android, 12h/24h, es/en, `.zip`, multilínea, avisos del sistema, eliminados |
| `src/lib/forensicMetrics.ts` | `ForensicTelemetry`: migajero, brecha de dignidad, punto de quiebre, coqueteo, ventana fantasma, episodios críticos, pronóstico base |
| `src/lib/piiScrubber.ts` | Anonimización local y restitución de nombres |
| `src/lib/report.ts` | Contrato con la API, validación de la respuesta del modelo, recorte por plan |
| `src/lib/demoReport.ts` | Expediente por plantillas cuando no hay llave o Gemini falla |
| `src/lib/sampleChat.ts` | Chat de ejemplo, generado en formato real de Android |
| `src/lib/brand.ts` | Marca de agua (`NEXT_PUBLIC_BRAND_WATERMARK`) y correo de soporte (`NEXT_PUBLIC_SUPPORT_EMAIL`) |
| `src/lib/vaultStorage.ts` | Bóveda en IndexedDB para persistir telemetría + episodios anonimizados antes del checkout |
| `src/lib/passStorage.ts` | Autoguardado local (`localStorage`) del Pase Detective `FCH-XXXX` |
| `src/lib/server/passStore.ts` | Persistencia en Upstash Redis (fallback a memoria solo en dev/tests) para pases `FCH-XXXX` y sesiones pagadas |
| `src/lib/server/gemini.ts` | Prompt del sistema, esquema JSON y llamada a Gemini |
| `src/lib/server/payments.ts` | Adaptador Polar.sh (Embedded Checkout + Webhooks) y verificación de pases |
| `src/app/api/*` | `forensic-report`, `reply-simulator`, `pass`, `checkout`, `webhooks/payment` |
| `src/app/terminos,privacidad,reembolsos` | Páginas legales y garantía de reembolso de 7 días para Polar.sh |
| `src/components/*` | Landing (+ guía animada 6s), selector de identidad, consola, tarjetas, muro de pago, expediente (+ tarjeta final 9:16) |

## Configuración en Vercel / Producción

- **Upstash Redis**: define `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN`. Sin estas variables, el backend falla de forma explícita en `NODE_ENV=production` para no perder pases.
- **Polar.sh**: define `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET`, `POLAR_SERVER` (`sandbox` o `production`) y los 3 productos `POLAR_PRODUCT_BASIC_ID`, `POLAR_PRODUCT_FORENSIC_ID`, `POLAR_PRODUCT_DETECTIVE_ID`. Apunta el webhook de Polar a `https://<tu-dominio>/api/webhooks/payment` escuchando `order.paid` y `checkout.updated`.
- **Modo Fundador**: desactivado por defecto en todos los entornos; solo se enciende con `NEXT_PUBLIC_FOUNDER_MODE=true`. No lo actives en producción.
- **Sin conexión**: el análisis y las tarjetas funcionan sin internet una vez cargada la página. No hay service worker, así que la página no abre en frío sin red.
- **Precios en moneda local**: son una conversión estimada con tasas fijas en `src/lib/pricing.ts`.
