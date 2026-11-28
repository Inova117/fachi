// ============================================================================
// budget — lógica PURA de los límites de Monid por workspace (tope mensual en
// USD + leads por día + búsquedas por hora).
// Sin APIs de Deno: la testea Vitest (budget.test.ts) y la usa _shared/workspace.
// ============================================================================

export interface BudgetStatus {
  /** ¿Se puede lanzar otro run pagado? */
  allowed: boolean;
  /** USD que quedan este mes; null = sin tope. */
  remainingUsd: number | null;
}

/**
 * cap null = sin tope (workspace de plataforma o key propia de Monid).
 * Se bloquea cuando lo gastado alcanza el tope (>=): un run más ya lo pasaría.
 */
export function budgetStatus(capUsd: number | null, spentUsd: number): BudgetStatus {
  if (capUsd === null) return { allowed: true, remainingUsd: null };
  const remaining = Math.max(0, round4(capUsd - spentUsd));
  return { allowed: remaining > 0, remainingUsd: remaining };
}

/** Costo de un run de Monid en USD (Monid devuelve { value, currency }). */
export function runCostUsd(cost: { value?: number; currency?: string } | null | undefined): number {
  if (!cost || typeof cost.value !== 'number' || !Number.isFinite(cost.value) || cost.value < 0) return 0;
  return cost.value;
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

export const BUDGET_EXCEEDED_MESSAGE =
  'Llegaste al tope de búsquedas de este mes. Se renueva el día 1 o escríbenos para ampliarlo.';


export interface SearchLimits {
  leadsPerDay: number | null;
  searchesPerHour: number | null;
  leadsToday: number;
  searchesLastHour: number;
}

export type SearchAllowance =
  | { allowed: true; maxLeads: number }
  | { allowed: false; reason: 'hourly' | 'daily'; message: string };

/**
 * ¿Se puede lanzar una búsqueda que pide `requested` leads? Si quedan menos
 * leads del día que los pedidos, se recorta (no se bloquea). null = sin límite.
 */
export function searchAllowance(l: SearchLimits, requested: number): SearchAllowance {
  if (l.searchesPerHour !== null && l.searchesLastHour >= l.searchesPerHour) {
    return { allowed: false, reason: 'hourly', message: HOURLY_LIMIT_MESSAGE };
  }
  if (l.leadsPerDay === null) return { allowed: true, maxLeads: requested };
  const remaining = l.leadsPerDay - l.leadsToday;
  if (remaining <= 0) return { allowed: false, reason: 'daily', message: DAILY_LIMIT_MESSAGE };
  return { allowed: true, maxLeads: Math.min(requested, remaining) };
}

export const HOURLY_LIMIT_MESSAGE =
  'Hiciste muchas búsquedas en la última hora. Espera unos minutos y vuelve a intentar.';
export const DAILY_LIMIT_MESSAGE =
  'Llegaste a tus leads de hoy. Mañana tienes una tanda nueva.';
