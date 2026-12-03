// ============================================================================
// places — lógica PURA: fila de Google Maps (Treg / DataForSEO) → negocio del
// producto. Sin APIs de Deno: la testea Vitest (places.test.ts) y la usa monid.
// ============================================================================

/** Presencia web del negocio: lo que decide si es un buen prospecto. */
export type WebStatus = 'own' | 'profile' | 'none';

export interface DayHours { open: string; close: string }
/** Lunes=0 … domingo=6; null = cerrado; [] = sin datos. */
export type WeekHours = Array<DayHours[] | null>;

export interface Place {
  placeId: string | null;
  company: string | null;
  address: string | null;
  city: string | null;
  rating: number | null;
  reviewCount: number | null;
  type: string | null;
  categories: string[];
  /** Web PROPIA (null si no tiene o si solo es un perfil de redes/directorio). */
  website: string | null;
  /** Perfil de redes o directorio que usa como "web" (Facebook, Instagram…). */
  profileUrl: string | null;
  webStatus: WebStatus;
  phone: string | null;
  /** ¿El dueño reclamó su ficha de Google? false = oportunidad de venta. */
  claimed: boolean | null;
  image: string | null;
  photos: number | null;
  lat: number | null;
  lng: number | null;
  hours: WeekHours | null;
  mapsUrl: string | null;
}

/** Hosts que NO son una web propia: redes, link-in-bio y directorios. */
const PROFILE_HOSTS = [
  'facebook.com', 'fb.com', 'instagram.com', 'wa.me', 'whatsapp.com', 'api.whatsapp.com', 'linktr.ee',
  'tiktok.com', 'youtube.com', 'x.com', 'twitter.com', 'linkedin.com', 'business.site', 'negocio.site',
  'sites.google.com', 'g.page', 'goo.gl', 'maps.app.goo.gl', 'doctoralia', 'topdoctors', 'tripadvisor',
  'rappi.', 'ubereats.', 'didi-food', 'pedidosya.', 'ifood.', 'booksy.com', 'fresha.com', 'treatwell',
  'paginasamarillas', 'seccionamarilla', 'cylex', 'hotfrog', 'yelp.', 'foursquare.com', 'linkin.bio',
  'beacons.ai', 'carrd.co', 'wixsite.com', 'blogspot.', 'wordpress.com', 'mercadolibre', 'mercadoshops',
];

export function classifyWeb(rawUrl: string | null | undefined): { webStatus: WebStatus; website: string | null; profileUrl: string | null } {
  const raw = String(rawUrl ?? '').trim();
  if (!raw) return { webStatus: 'none', website: null, profileUrl: null };
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return { webStatus: 'none', website: null, profileUrl: null };
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const href = url.toString();
  // 'facebook.com' = ese dominio o subdominio; 'rappi.' / 'doctoralia' = cualquier TLD.
  const isProfile = PROFILE_HOSTS.some((h) =>
    h.endsWith('.') || !h.includes('.') ? host.includes(h) : host === h || host.endsWith(`.${h}`));
  if (isProfile) {
    return { webStatus: 'profile', website: null, profileUrl: href };
  }
  return { webStatus: 'own', website: href, profileUrl: null };
}

/** País del workspace → código ISO que entiende el buscador. */
export function countryCode(country: string | null | undefined): string {
  const c = String(country ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const map: Record<string, string> = {
    ecuador: 'ec', mexico: 'mx', colombia: 'co', peru: 'pe', chile: 'cl', argentina: 'ar',
    bolivia: 'bo', paraguay: 'py', uruguay: 'uy', venezuela: 've', guatemala: 'gt', 'costa rica': 'cr',
    panama: 'pa', 'republica dominicana': 'do', 'el salvador': 'sv', honduras: 'hn', nicaragua: 'ni',
    espana: 'es', 'estados unidos': 'us',
  };
  return map[c] ?? (/^[a-z]{2}$/.test(c) ? c : 'ec');
}

// Ciudades grandes de LatAm → país (para buscar "talleres en Medellín" desde un
// workspace de Ecuador sin que Google devuelva resultados de Ecuador).
const CITY_COUNTRY: Record<string, string> = {
  quito: 'ec', guayaquil: 'ec', cuenca: 'ec', ambato: 'ec', manta: 'ec', loja: 'ec', machala: 'ec', portoviejo: 'ec', 'santo domingo de los tsachilas': 'ec', riobamba: 'ec', ibarra: 'ec', esmeraldas: 'ec',
  bogota: 'co', medellin: 'co', cali: 'co', barranquilla: 'co', cartagena: 'co', bucaramanga: 'co', pereira: 'co', manizales: 'co', 'santa marta': 'co', cucuta: 'co', ibague: 'co', villavicencio: 'co', pasto: 'co', armenia: 'co', monteria: 'co', envigado: 'co', bello: 'co', itagui: 'co',
  lima: 'pe', arequipa: 'pe', trujillo: 'pe', chiclayo: 'pe', piura: 'pe', cusco: 'pe', iquitos: 'pe', huancayo: 'pe', tacna: 'pe', chimbote: 'pe', ica: 'pe', puno: 'pe', cajamarca: 'pe',
  'ciudad de mexico': 'mx', cdmx: 'mx', guadalajara: 'mx', monterrey: 'mx', puebla: 'mx', tijuana: 'mx', leon: 'mx', queretaro: 'mx', merida: 'mx', cancun: 'mx', toluca: 'mx', 'san luis potosi': 'mx', aguascalientes: 'mx', hermosillo: 'mx', chihuahua: 'mx', morelia: 'mx', zapopan: 'mx', veracruz: 'mx', oaxaca: 'mx', saltillo: 'mx', culiacan: 'mx', acapulco: 'mx',
  santiago: 'cl', valparaiso: 'cl', concepcion: 'cl', 'buenos aires': 'ar', cordoba: 'ar', rosario: 'ar', mendoza: 'ar', 'la paz': 'bo', 'santa cruz de la sierra': 'bo', cochabamba: 'bo',
  asuncion: 'py', montevideo: 'uy', caracas: 've', maracaibo: 've', 'ciudad de guatemala': 'gt', 'san jose': 'cr', 'ciudad de panama': 'pa', 'santo domingo': 'do', 'san salvador': 'sv', tegucigalpa: 'hn', managua: 'ni', madrid: 'es', barcelona: 'es',
};

/**
 * País de una ubicación escrita por el usuario ("Medellín", "Lima, Perú",
 * "Guadalajara, México"). null si no se reconoce: se usa el del workspace.
 * Un país escrito explícitamente gana sobre la ciudad.
 */
const COUNTRY_NAMES = /^(ecuador|mexico|colombia|peru|chile|argentina|bolivia|paraguay|uruguay|venezuela|guatemala|costa rica|panama|republica dominicana|el salvador|honduras|nicaragua|espana|estados unidos)$/;

export function countryFromLocation(location: string | null | undefined): string | null {
  const norm = String(location ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const parts = norm.split(',').map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return null;
  // 1) País escrito explícitamente ("Lima, Perú"): gana siempre.
  for (const part of [...parts].reverse()) {
    if (COUNTRY_NAMES.test(part)) return countryCode(part);
  }
  // 2) Ciudad conocida ("Medellín").
  for (const part of parts) {
    const city = part.replace(/\s+/g, ' ');
    if (CITY_COUNTRY[city]) return CITY_COUNTRY[city];
  }
  return null;
}

const DIAL: Record<string, string> = {
  ec: '593', co: '57', pe: '51', mx: '52', cl: '56', ar: '54', bo: '591', py: '595', uy: '598', ve: '58',
  gt: '502', cr: '506', pa: '507', do: '1', sv: '503', hn: '504', ni: '505', es: '34', us: '1',
};

/**
 * Teléfono a formato internacional (+57 604 3611815 → "+576043611815").
 * Google lo devuelve en formato NACIONAL cuando se busca en ese país
 * ("(604) 3611815"), y sin el código, WhatsApp y "llamar" marcarían mal.
 * Si ya trae "+", se respeta. Se quita el 0 troncal (Ecuador: 099… → +59399…).
 */
export function toE164(phone: string | null | undefined, country: string | null | undefined): string | null {
  const raw = String(phone ?? '').trim();
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 7) return null;
  if (raw.startsWith('+')) return `+${digits}`;
  if (raw.startsWith('00')) return `+${digits.slice(2)}`;
  const dial = DIAL[String(country ?? '').toLowerCase()];
  if (!dial) return raw;
  if (digits.startsWith(dial) && digits.length > 10) return `+${digits}`; // ya traía el código sin "+"
  return `+${dial}${digits.replace(/^0+/, '')}`;
}

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const hhmm = (t: { hour?: number; minute?: number } | undefined) =>
  t && typeof t.hour === 'number' ? `${String(t.hour).padStart(2, '0')}:${String(t.minute ?? 0).padStart(2, '0')}` : null;

function parseHours(wh: unknown): WeekHours | null {
  const tt = (wh as { timetable?: Record<string, unknown> } | null)?.timetable;
  if (!tt || typeof tt !== 'object') return null;
  const week: WeekHours = DAYS.map((d) => {
    const slots = tt[d];
    if (slots === null) return null;
    if (!Array.isArray(slots)) return [];
    return slots
      .map((s) => {
        const o = hhmm((s as { open?: { hour?: number; minute?: number } }).open);
        const c = hhmm((s as { close?: { hour?: number; minute?: number } }).close);
        return o && c ? { open: o, close: c } : null;
      })
      .filter((x): x is DayHours => x !== null);
  });
  return week.some((d) => d === null || d.length) ? week : null;
}

/** "Medellín, Laureles, Medellín" → "Medellín"; "Cercado De Arequipa" → "Arequipa". */
export function cleanCity(city: string | null): string | null {
  if (!city) return null;
  const first = city.split(',')[0].trim().replace(/^cercado de\s+/i, '');
  return first ? first.replace(/^\p{Ll}/u, (c) => c.toUpperCase()) : null;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/**
 * Fila de Google Maps → Place. Acepta el formato de DataForSEO (el preferido:
 * rating {value, votes_count}, main_image, category…) y el de SerpApi (rating
 * número, reviews, thumbnail, type/types, gps_coordinates), que Treg usa de
 * respaldo: así no se pierden foto, calificación ni categoría.
 */
export function mapMapsRow(row: Record<string, unknown>): Place {
  const ratingObj = (row.rating && typeof row.rating === 'object' ? row.rating : {}) as { value?: unknown; votes_count?: unknown };
  const info = (row.address_info ?? {}) as { city?: unknown };
  const gps = (row.gps_coordinates ?? {}) as { latitude?: unknown; longitude?: unknown };
  const web = classifyWeb(str(row.url) ?? str(row.website) ?? str(row.domain));
  const extra = (Array.isArray(row.additional_categories) ? row.additional_categories : Array.isArray(row.types) ? row.types : []) as unknown[];
  const cats = [str(row.category) ?? str(row.type), ...extra.map(str)].filter((x): x is string => !!x);
  const placeId = str(row.place_id) ?? str(row.cid) ?? str(row.data_cid);
  const cid = str(row.cid) ?? str(row.data_cid);
  return {
    placeId,
    company: str(row.title) ?? str(row.original_title),
    address: str(row.address) ?? str(row.snippet),
    city: cleanCity(str(info.city)),
    rating: num(ratingObj.value) ?? num(row.rating),
    reviewCount: num(ratingObj.votes_count) ?? num(row.reviews),
    type: cats[0] ?? null,
    categories: [...new Set(cats)],
    ...web,
    phone: str(row.phone),
    claimed: typeof row.is_claimed === 'boolean' ? row.is_claimed : null,
    image: str(row.main_image) ?? str(row.thumbnail),
    photos: num(row.total_photos),
    lat: num(row.latitude) ?? num(gps.latitude),
    lng: num(row.longitude) ?? num(gps.longitude),
    hours: parseHours(row.work_hours),
    mapsUrl: cid ? `https://maps.google.com/?cid=${encodeURIComponent(cid)}` : null,
  };
}
