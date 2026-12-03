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


// Los límites de búsqueda se validan ATÓMICAMENTE en la base
// (RPC monid_search_begin, tests en supabase/tests/workspaces_rls.sql).
export const HOURLY_LIMIT_MESSAGE =
  'Hiciste muchas búsquedas en la última hora. Espera unos minutos y vuelve a intentar.';
export const DAILY_LIMIT_MESSAGE =
  'Llegaste a tus leads de hoy. Mañana tienes una tanda nueva.';

// ---------------------------------------------------------------------------
// Reserva de presupuesto ANTES de cada run de Monid.
// El costo real solo se conoce al terminar; para que dos requests en paralelo
// (o una función que muere a mitad) no se pasen del tope, cada run reserva
// primero un ESTIMADO (techo) de forma atómica en la base y al terminar lo
// reemplaza por el costo real. Si la función muere, queda cobrado el estimado.
// Los valores son techos conservadores medidos en producción (nov 2026).
// ---------------------------------------------------------------------------
const RUN_ESTIMATES_USD: Record<string, number> = {
  'apify /damilo/google-maps-scraper': 0.0045, // por resultado (se multiplica)
  'treg treg.google.serp.maps': 0.02, // = X-Treg-Route-Max-Cost (real ~$0.002 por ~100 negocios)
  'treg treg.google.maps.reviews': 0.01, // real ~$0.00014 por 10-20 reseñas
  'openrouter chat/completions': 0.01, // textos de una web: real ~$0.001-0.003
  'ploid /linkedin/company': 0.012,
  'tikhub /api/v1/linkedin/web_v2/get_company_profile': 0.015,
  'hunterio /domain-search': 0.03,
  'crunchbase /get_organization_profile': 0.015,
  'pdl /v5/company/enrich': 0.12,
  'contactout /v1/people/decision-makers/work-email': 0.4, // con reveal: ~$0.07/email
  'clay /search/query-mode': 0.005,
  'clay /search/query-mode/run': 0.3,
  'apollo /mixed_people/api_search': 0.1,
};
/** Para un endpoint que no está en la tabla: techo alto a propósito. */
export const UNKNOWN_RUN_ESTIMATE_USD = 0.5;

/** Techo estimado (USD) de un run. `results` = max_results en endpoints por resultado. */
export function estimateRunUsd(provider: string, endpoint: string, results = 1): number {
  const key = `${provider} ${endpoint}`;
  const unit = RUN_ESTIMATES_USD[key];
  if (unit === undefined) return UNKNOWN_RUN_ESTIMATE_USD;
  if (key === 'apify /damilo/google-maps-scraper') return round4(unit * Math.max(1, Math.floor(results)));
  return unit;
}
