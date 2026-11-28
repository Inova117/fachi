import { describe, expect, it } from 'vitest';
import { budgetStatus, runCostUsd, searchAllowance } from './budget';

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

describe('searchAllowance — 100 leads/día + 10 búsquedas/hora', () => {
  const base = { leadsPerDay: 100, searchesPerHour: 10, leadsToday: 0, searchesLastHour: 0 };

  it('día nuevo → permitido con lo pedido', () => {
    expect(searchAllowance(base, 20)).toEqual({ allowed: true, maxLeads: 20 });
  });
  it('quedan menos leads que los pedidos → recorta', () => {
    expect(searchAllowance({ ...base, leadsToday: 95 }, 20)).toEqual({ allowed: true, maxLeads: 5 });
  });
  it('100 leads ya usados → bloquea por día', () => {
    expect(searchAllowance({ ...base, leadsToday: 100 }, 1)).toMatchObject({ allowed: false, reason: 'daily' });
  });
  it('10 búsquedas en la última hora → bloquea por hora', () => {
    expect(searchAllowance({ ...base, searchesLastHour: 10 }, 5)).toMatchObject({ allowed: false, reason: 'hourly' });
  });
  it('plataforma (sin límites) → siempre permitido', () => {
    expect(searchAllowance({ leadsPerDay: null, searchesPerHour: null, leadsToday: 9999, searchesLastHour: 999 }, 50))
      .toEqual({ allowed: true, maxLeads: 50 });
  });
});
