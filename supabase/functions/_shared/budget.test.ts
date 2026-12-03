import { describe, expect, it } from 'vitest';
import { UNKNOWN_RUN_ESTIMATE_USD, budgetStatus, estimateRunUsd, runCostUsd } from './budget';

describe('budgetStatus — tope mensual de Monid', () => {
  it('sin tope (plataforma / key propia) → siempre permitido', () => {
    expect(budgetStatus(null, 1_000_000)).toEqual({ allowed: true, remainingUsd: null });
  });

  it('bajo el tope → permitido con lo que resta', () => {
    expect(budgetStatus(22, 10.5)).toEqual({ allowed: true, remainingUsd: 11.5 });
  });

  it('exactamente en el tope → bloqueado', () => {
    expect(budgetStatus(22, 22)).toEqual({ allowed: false, remainingUsd: 0 });
  });

  it('superado el tope → bloqueado, sin restos negativos', () => {
    expect(budgetStatus(5, 5.1)).toEqual({ allowed: false, remainingUsd: 0 });
  });

  it('tope 0 → bloqueado desde el primer run', () => {
    expect(budgetStatus(0, 0).allowed).toBe(false);
  });

  it('sin errores de punto flotante en el borde', () => {
    expect(budgetStatus(0.3, 0.1 + 0.2).allowed).toBe(false);
  });
});

describe('runCostUsd', () => {
  it('toma value de Monid', () => {
    expect(runCostUsd({ value: 0.0239, currency: 'USD' })).toBe(0.0239);
  });
  it('costo ausente o inválido → 0', () => {
    expect(runCostUsd(undefined)).toBe(0);
    expect(runCostUsd(null)).toBe(0);
    expect(runCostUsd({ value: -1 })).toBe(0);
    expect(runCostUsd({ value: Number.NaN })).toBe(0);
  });
});

describe('estimateRunUsd — techo reservado antes de cada run', () => {
  it('Maps escala por resultado', () => {
    expect(estimateRunUsd('apify', '/damilo/google-maps-scraper', 20)).toBe(0.09);
  });
  it('endpoint conocido → tarifa fija', () => {
    expect(estimateRunUsd('pdl', '/v5/company/enrich')).toBe(0.12);
  });
  it('endpoint desconocido → techo alto', () => {
    expect(estimateRunUsd('nuevo', '/x')).toBe(UNKNOWN_RUN_ESTIMATE_USD);
  });
});
