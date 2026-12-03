// ============================================================================
// "Tus 10 de hoy" — lógica PURA: qué buscar hoy, qué negocios proponer, en qué
// orden llamarlos y qué decir. La usa services/dailyService + DailyList.
// ============================================================================
import { formatMoney } from './sitegen/render';
import { displayName } from './sitegen/render';
import { opportunityScore, type OpportunityInput } from './opportunity';

export interface Prefs { niches: string[]; cities: string[]; rotation: number; dailyTarget: number }

/** Próxima combinación rubro × ciudad, rotando para no repetir siempre la misma. */
export function nextSearch(p: Prefs): { niche: string; city: string; rotation: number } | null {
  const niches = p.niches.filter((x) => x.trim());
  const cities = p.cities.filter((x) => x.trim());
  if (!niches.length || !cities.length) return null;
  const total = niches.length * cities.length;
  const i = ((p.rotation % total) + total) % total;
  return { niche: niches[i % niches.length], city: cities[Math.floor(i / niches.length) % cities.length], rotation: p.rotation + 1 };
}

export interface CandidatePlace extends OpportunityInput { placeId: string | null; company: string | null }

/** Los mejores negocios nuevos: sin web propia, con teléfono, nunca vistos por este vendedor. */
export function selectCandidates<T extends CandidatePlace>(places: T[], known: Set<string>, need: number): Array<T & { score: number }> {
  if (need <= 0) return [];
  const seen = new Set<string>();
  return places
    .filter((p) => p.placeId && p.company && !known.has(p.placeId))
    .filter((p) => (p.webStatus ? p.webStatus !== 'own' : !p.website))
    .filter((p) => (p.phone ?? '').replace(/\D/g, '').length >= 8)
    .filter((p) => (seen.has(p.placeId!) ? false : (seen.add(p.placeId!), true)))
    .map((p) => ({ ...p, score: opportunityScore(p) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, need);
}

export type DailyStatus = 'pending' | 'no_answer' | 'interested' | 'not_interested' | 'sent';
export interface DailyRow { id: string; status: DailyStatus; score: number; day: string; updatedAt: string; attempts: number }

/**
 * La cola de hoy: primero los nuevos (mejor puntaje primero) y después los que
 * no contestaron en días anteriores (hasta 3 intentos). Los de hoy que no
 * contestaron esperan a mañana.
 */
export function todayQueue<T extends DailyRow>(rows: T[], today: string, limit: number): T[] {
  const pending = rows.filter((r) => r.status === 'pending').sort((a, b) => b.score - a.score);
  const retry = rows
    .filter((r) => r.status === 'no_answer' && r.attempts < 3 && r.updatedAt.slice(0, 10) < today)
    .sort((a, b) => b.score - a.score);
  return [...pending, ...retry].slice(0, limit);
}

export interface ScriptInput {
  business: string;
  city?: string | null;
  sellerName?: string | null;
  rating?: number | null;
  reviewCount?: number | null;
  priceOnce?: number | null;
  hostingYearly?: number | null;
  currency?: string | null;
}

/** Guion de 30 segundos + respuestas a las objeciones más comunes. */
export function callScript(i: ScriptInput): { opening: string; objections: Array<{ q: string; a: string }> } {
  const biz = displayName(i.business, i.city ?? '');
  const me = (i.sellerName ?? '').trim().split(/\s+/)[0];
  const praise = i.reviewCount && i.reviewCount >= 10 && (i.rating ?? 0) >= 4
    ? ` Tienen ${i.reviewCount} reseñas muy buenas en Google`
    : ' Vi su negocio en Google';
  const once = formatMoney(i.priceOnce, i.currency);
  const yearly = formatMoney(i.hostingYearly, i.currency);
  return {
    opening: `Hola, ¿hablo con el dueño o la dueña de ${biz}?${me ? ` Soy ${me}.` : ''}${praise} y noté que todavía no tienen página web. Les preparé una de muestra con sus fotos y reseñas, sin compromiso. ¿Se la mando por WhatsApp para que la vea?`,
    objections: [
      {
        q: '¿Cuánto cuesta?',
        a: once
          ? `La página completa cuesta ${once}${yearly ? `, y ${yearly} al año de hosting y mantenimiento` : ''}. Primero mírela; si no le gusta, no pasa nada.`
          : 'Depende de lo que necesite, pero primero mírela; si no le gusta, no pasa nada.',
      },
      { q: 'Ya tengo Facebook o Instagram', a: 'Perfecto, la web no reemplaza sus redes: hace que lo encuentren en Google y le escriban directo por WhatsApp.' },
      { q: 'No tengo tiempo', a: 'Es solo verla en el celular, un minuto. ¿Se la mando y la ve cuando pueda?' },
      { q: '¿Quién es usted?', a: `Hago páginas web para negocios de la zona.${me ? ` Me llamo ${me}.` : ''} Le preparé la suya para que vea cómo quedaría antes de decidir nada.` },
    ],
  };
}
