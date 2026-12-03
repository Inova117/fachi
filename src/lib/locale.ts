// ============================================================================
// locale — país del workspace: WhatsApp (código de país), moneda y ciudades.
// ----------------------------------------------------------------------------
// El país vive en workspaces.country. AuthProvider llama setActiveLocale() al
// cargar la sesión; los helpers de formato (waLink, fmtMoney) lo leen de aquí
// para no tener que pasar el país por cada componente.
//
// Planes de numeración (formato nacional → internacional para wa.me):
//   Ecuador +593: móvil nacional 09XXXXXXXX (10) → 593 9XXXXXXXX
//   México  +52 : 10 dígitos nacionales, sin 0 troncal → 52 + 10
//   Colombia +57: móvil 3XXXXXXXXX (10) → 57 + 10
//   Perú    +51 : móvil 9XXXXXXXX (9) → 51 + 9
// ============================================================================

export type CountryName = 'Ecuador' | 'México' | 'Colombia' | 'Perú';

export interface CountryConfig {
  dial: string;
  currency: string;
  /** Ciudad de ejemplo para placeholders. */
  exampleCity: string;
  /** Convierte dígitos en formato nacional a internacional (sin +), o null si no aplica. */
  nationalToIntl: (digits: string) => string | null;
  /** Precio sugerido para una web de negocio local (pago único) y su hosting ANUAL, en `currency`. */
  suggestedPrice: { once: number; hostingYearly: number };
}

export const COUNTRIES: Record<CountryName, CountryConfig> = {
  Ecuador: {
    dial: '593', currency: 'USD', exampleCity: 'Quito',
    suggestedPrice: { once: 250, hostingYearly: 60 },
    nationalToIntl: (d) => (d.length === 10 && d.startsWith('09') ? `593${d.slice(1)}` : null),
  },
  México: {
    dial: '52', currency: 'MXN', exampleCity: 'Guadalajara',
    suggestedPrice: { once: 4500, hostingYearly: 1200 },
    nationalToIntl: (d) => (d.length === 10 ? `52${d}` : null),
  },
  Colombia: {
    dial: '57', currency: 'COP', exampleCity: 'Medellín',
    suggestedPrice: { once: 900000, hostingYearly: 240000 },
    nationalToIntl: (d) => (d.length === 10 && d.startsWith('3') ? `57${d}` : null),
  },
  Perú: {
    dial: '51', currency: 'PEN', exampleCity: 'Lima',
    suggestedPrice: { once: 900, hostingYearly: 220 },
    nationalToIntl: (d) => (d.length === 9 && d.startsWith('9') ? `51${d}` : null),
  },
};

export const DEFAULT_COUNTRY: CountryName = 'Ecuador';

export function isCountryName(c: unknown): c is CountryName {
  return typeof c === 'string' && c in COUNTRIES;
}

let active: { country: CountryName; currency: string } = { country: DEFAULT_COUNTRY, currency: 'USD' };

export function setActiveLocale(country: string | null | undefined, currency?: string | null): void {
  const c = isCountryName(country) ? country : DEFAULT_COUNTRY;
  active = { country: c, currency: currency || COUNTRIES[c].currency };
}

export const getActiveCountry = (): CountryName => active.country;
export const getActiveCurrency = (): string => active.currency;

/**
 * Dígitos listos para wa.me. Si el número ya trae código de país (o no calza con
 * el formato nacional del país del workspace) se deja tal cual.
 */
export function whatsappDigits(phone: string, country: CountryName = active.country): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (phone.trim().startsWith('+')) return digits;
  return COUNTRIES[country].nationalToIntl(digits) ?? digits;
}
