export type PlanId = "simple" | "completa" | "detective";

export interface Plan {
  id: PlanId;
  name: string;
  usd: number;
  tagline: string;
  includes: string[];
  excludes: string[];
  featured?: boolean;
  /** Opción secundaria/señuelo al final de la escalera en móvil. */
  secondary?: boolean;
}

export const PLANS: Plan[] = [
  {
    id: "completa",
    name: "Autopsia Forense Completa",
    usd: 6.99,
    tagline: "Todo el expediente, con citas literales y fechas exactas.",
    includes: [
      "Veredicto ejecutivo sin anestesia + Tarjeta Final 9:16",
      "Coqueteo y atracción real con citas de tu chat",
      "Ventanas fantasma y radar de terceros",
      "Mapa de manipulación, episodio por episodio",
      "Probabilidad matemática de ghosting a 30 días",
    ],
    excludes: [],
    featured: true,
  },
  {
    id: "detective",
    name: "Pase Detective · 3 Chats",
    usd: 9.99,
    tagline: "Código FCH-XXXX para 3 chats + qué responderle hoy.",
    includes: [
      "Todo lo de la Autopsia Completa",
      "Pase de 3 chats distintos sin crear cuenta (código FCH-XXXX)",
      "Protocolo de Poder: 3 mensajes reales listos para WhatsApp",
      "Simulador táctico para su último mensaje",
    ],
    excludes: [],
  },
  {
    id: "simple",
    name: "Radiografía Simple",
    usd: 3.99,
    tagline: "Solo el titular, sin citas ni pruebas.",
    includes: ["Veredicto ejecutivo + Tarjeta Final 9:16", "Pronóstico a 30 días"],
    excludes: ["Citas textuales de tu chat", "Radar de terceros", "Mapa de manipulación"],
    secondary: true,
  },
];

export const planIncludes = {
  detalle: (p: PlanId) => p !== "simple",
  protocolo: (p: PlanId) => p === "detective",
};

export interface Currency {
  code: string;
  /** Unidades por 1 USD. Tasas de referencia fijas: son una estimación, no un cobro. */
  rate: number;
  decimals: number;
}

const BY_REGION: Record<string, Currency> = {
  MX: { code: "MXN", rate: 18.5, decimals: 0 },
  CO: { code: "COP", rate: 4100, decimals: 0 },
  AR: { code: "ARS", rate: 1400, decimals: 0 },
  CL: { code: "CLP", rate: 950, decimals: 0 },
  PE: { code: "PEN", rate: 3.7, decimals: 2 },
  BR: { code: "BRL", rate: 5.5, decimals: 2 },
  UY: { code: "UYU", rate: 40, decimals: 0 },
  BO: { code: "BOB", rate: 6.9, decimals: 2 },
  PY: { code: "PYG", rate: 7500, decimals: 0 },
  GT: { code: "GTQ", rate: 7.7, decimals: 2 },
  CR: { code: "CRC", rate: 510, decimals: 0 },
  DO: { code: "DOP", rate: 60, decimals: 0 },
  ES: { code: "EUR", rate: 0.92, decimals: 2 },
};

const TZ_REGION: [RegExp, string][] = [
  [/Mexico|Monterrey|Tijuana|Cancun|Merida|Chihuahua|Mazatlan|Hermosillo/i, "MX"],
  [/Bogota/i, "CO"],
  [/Buenos_Aires|Argentina/i, "AR"],
  [/Santiago/i, "CL"],
  [/Lima/i, "PE"],
  [/Sao_Paulo|Brazil|Bahia|Fortaleza|Manaus|Recife/i, "BR"],
  [/Montevideo/i, "UY"],
  [/La_Paz/i, "BO"],
  [/Asuncion/i, "PY"],
  [/Guatemala/i, "GT"],
  [/Costa_Rica/i, "CR"],
  [/Santo_Domingo/i, "DO"],
  [/Madrid|Canary/i, "ES"],
];

/** Moneda local estimada por zona horaria y, si no, por idioma del navegador. */
export function detectLocalCurrency(): Currency | null {
  if (typeof Intl === "undefined") return null;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  for (const [re, region] of TZ_REGION) if (re.test(tz)) return BY_REGION[region];
  const region =
    typeof navigator !== "undefined" ? navigator.language.split("-")[1]?.toUpperCase() : undefined;
  return (region && BY_REGION[region]) || null;
}

export function formatLocal(usd: number, c: Currency): string {
  const v = usd * c.rate;
  const step = c.decimals === 0 && v > 1000 ? 100 : 1;
  const rounded = c.decimals === 0 ? Math.round(v / step) * step : v;
  return `${rounded.toLocaleString("es", {
    minimumFractionDigits: c.decimals,
    maximumFractionDigits: c.decimals,
  })} ${c.code}`;
}

export const formatUsd = (usd: number) => `$${usd.toFixed(2)}`;
