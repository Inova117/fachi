// ============================================================================
// sitecopy — lógica PURA para personalizar la web de un negocio:
//   * pickReviews: elige reseñas reales buenas para testimonios (nombre corto).
//   * copyMessages: prompt para que la IA escriba los textos SIN inventar datos.
//   * sanitizeCopy: valida y recorta lo que devuelve la IA (nunca se confía).
// Sin APIs de Deno: la testea Vitest (sitecopy.test.ts) y la usa monid.
// ============================================================================

export interface SiteReview { author: string; rating: number; text: string; date: string | null }

export interface SiteCopy {
  heroTitle: string;
  heroText: string;
  highlights: [string, string, string];
  services: Array<{ title: string; text: string }>;
  aboutTitle: string;
  aboutText: string;
  finalTitle: string;
}

/** "Sergio Gomez" → "Sergio G." (privacidad: el apellido no se publica entero). */
export function shortAuthor(name: unknown): string {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Cliente';
  const raw = parts[0].replace(/[^\p{L}'-]/gu, '').slice(0, 20);
  // "JOSE" / "jose" → "Jose".
  const first = raw ? raw[0].toUpperCase() + raw.slice(1).toLowerCase() : 'Cliente';
  const last = parts.length > 1 ? parts[parts.length - 1].replace(/[^\p{L}]/gu, '') : '';
  return last ? `${first} ${last[0].toUpperCase()}.` : first;
}

const URLISH = /(https?:\/\/|www\.|\b[\w-]+\.(com|net|org|ec|mx|co|pe)\b)/i;

/** Reseñas de 4-5 estrellas, con texto útil, sin links ni teléfonos; las más descriptivas primero. */
export function pickReviews(rows: unknown[], max = 6): SiteReview[] {
  const seen = new Set<string>();
  return (Array.isArray(rows) ? rows : [])
    .map((r) => r as { author?: { name?: string } | string; rating?: number; text?: string; date?: string })
    .filter((r) => typeof r.rating === 'number' && r.rating >= 4)
    .map((r) => ({
      author: shortAuthor(typeof r.author === 'string' ? r.author : r.author?.name),
      rating: Math.round(r.rating!),
      text: String(r.text ?? '').replace(/\s+/g, ' ').trim(),
      date: typeof r.date === 'string' ? r.date : null,
    }))
    .filter((r) => r.text.length >= 25 && r.text.length <= 450 && !URLISH.test(r.text) && !/\d{7,}/.test(r.text.replace(/\D/g, ' ')))
    .filter((r) => {
      const k = r.text.toLowerCase().slice(0, 60);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => Math.min(b.text.length, 220) - Math.min(a.text.length, 220))
    .slice(0, max);
}

export interface CopyInput {
  name: string;
  category: string;
  city: string;
  nicheLabel: string;
  rating: number | null;
  reviewCount: number | null;
  reviews: SiteReview[];
}

export function copyMessages(i: CopyInput): Array<{ role: 'system' | 'user'; content: string }> {
  const reviews = i.reviews.slice(0, 8).map((r) => `- (${r.rating}★) ${r.text}`).join('\n') || '(sin reseñas con texto)';
  return [
    {
      role: 'system',
      content: [
        'Eres redactor web para negocios locales de Latinoamérica. Escribes en español neutro, tuteando al cliente, claro y cálido, sin exagerar.',
        'REGLAS ESTRICTAS: no inventes datos (años de experiencia, premios, certificaciones, precios, garantías, horarios, nombres de personas, marcas o promociones).',
        'Usa solo lo que se deduce del tipo de negocio, la ciudad y lo que los clientes destacan en sus reseñas. Sin emojis, sin links, sin teléfonos, sin comillas tipográficas raras.',
        'Responde SOLO un objeto JSON válido con esta forma exacta:',
        '{"heroTitle":"máx 60 caracteres","heroText":"máx 180","highlights":["máx 40","máx 40","máx 40"],"services":[{"title":"máx 40","text":"máx 110"}],"aboutTitle":"máx 60","aboutText":"máx 320","finalTitle":"máx 50"}',
        'services: entre 4 y 6 servicios típicos y creíbles para ese tipo de negocio. highlights: 3 fortalezas que los clientes mencionan (si no hay reseñas, fortalezas genéricas del rubro).',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        `Negocio: ${i.name}`,
        `Tipo: ${i.category} (${i.nicheLabel})`,
        `Ciudad: ${i.city}`,
        i.rating ? `Calificación en Google: ${i.rating} con ${i.reviewCount ?? 0} reseñas` : '',
        'Lo que dicen sus clientes:',
        reviews,
      ].filter(Boolean).join('\n'),
    },
  ];
}

function clean(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const s = v
    .replace(/<[^>]*>/g, ' ')
    .replace(/[<>{}[\]`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s || URLISH.test(s) || /\d{7,}/.test(s.replace(/[\s-]/g, ''))) return null;
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), Math.floor(max * 0.6))).replace(/[,;:\s]+$/, '')}…`;
}

/** Parsea la respuesta de la IA (puede venir con texto alrededor). null si no sirve. */
export function sanitizeCopy(raw: unknown): SiteCopy | null {
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) {
      try { obj = JSON.parse(m[0]); } catch { obj = null; }
    }
  } else if (raw && typeof raw === 'object') {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return null;

  const heroTitle = clean(obj.heroTitle, 70);
  const heroText = clean(obj.heroText, 200);
  const aboutTitle = clean(obj.aboutTitle, 70);
  const aboutText = clean(obj.aboutText, 360);
  const finalTitle = clean(obj.finalTitle, 60);
  const highlights = (Array.isArray(obj.highlights) ? obj.highlights : []).map((h) => clean(h, 48)).filter((h): h is string => !!h);
  const services = (Array.isArray(obj.services) ? obj.services : [])
    .map((s) => ({ title: clean((s as { title?: unknown })?.title, 48), text: clean((s as { text?: unknown })?.text, 130) }))
    .filter((s): s is { title: string; text: string } => !!s.title && !!s.text)
    .slice(0, 6);
  if (!heroTitle || !heroText || !aboutTitle || !aboutText || !finalTitle || highlights.length < 3 || services.length < 3) return null;
  return { heroTitle, heroText, highlights: [highlights[0], highlights[1], highlights[2]], services, aboutTitle, aboutText, finalTitle };
}
