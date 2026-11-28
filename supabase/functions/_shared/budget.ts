// ============================================================================
// budget — lógica PURA del tope mensual de Monid por workspace.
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
