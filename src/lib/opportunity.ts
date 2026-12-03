// ============================================================================
// opportunity — qué tan buen prospecto es un negocio para venderle una web.
// PURO. 0-100. Pesa lo que predice una venta: no tener web propia, ser un
// negocio activo y querido (reseñas, calificación) y poder contactarlo.
// ============================================================================
export interface OpportunityInput {
  webStatus?: 'own' | 'profile' | 'none' | null;
  website?: string | null;
  reviewCount?: number | null;
  rating?: number | null;
  phone?: string | null;
}

export function opportunityScore(p: OpportunityInput): number {
  const status = p.webStatus ?? (p.website ? 'own' : 'none');
  let s = status === 'none' ? 45 : status === 'profile' ? 35 : 0;
  const reviews = Math.max(0, p.reviewCount ?? 0);
  s += Math.round(Math.min(Math.log10(reviews + 1) / Math.log10(301), 1) * 30); // 300+ reseñas = tope
  const rating = p.rating ?? 0;
  s += rating >= 4.5 ? 10 : rating >= 4 ? 6 : rating > 0 ? 2 : 0;
  if (p.phone && p.phone.replace(/\D/g, '').length >= 8) s += 15;
  return Math.max(0, Math.min(100, s));
}

export type OpportunityLevel = 'alta' | 'media' | 'baja';
export function opportunityLevel(score: number): OpportunityLevel {
  return score >= 70 ? 'alta' : score >= 45 ? 'media' : 'baja';
}
