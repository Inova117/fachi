import { describe, expect, it } from 'vitest';
import { callScript, nextSearch, selectCandidates, todayQueue, type DailyRow } from './daily';

describe('nextSearch', () => {
  it('rota rubro × ciudad', () => {
    const p = { niches: ['Dentistas', 'Talleres'], cities: ['Quito', 'Cuenca'], dailyTarget: 10 };
    const seq = [0, 1, 2, 3, 4].map((r) => { const n = nextSearch({ ...p, rotation: r })!; return `${n.niche}@${n.city}`; });
    expect(seq).toEqual(['Dentistas@Quito', 'Talleres@Quito', 'Dentistas@Cuenca', 'Talleres@Cuenca', 'Dentistas@Quito']);
  });
  it('sin rubros o ciudades → null', () => {
    expect(nextSearch({ niches: [], cities: ['Quito'], rotation: 0, dailyTarget: 10 })).toBeNull();
  });
});

describe('selectCandidates', () => {
  const pl = (id: string, o: object = {}) => ({ placeId: id, company: id, phone: '+593991234567', webStatus: 'none' as const, reviewCount: 10, rating: 4.5, ...o });
  it('sin web, con teléfono, no conocidos, mejores primero', () => {
    const out = selectCandidates([
      pl('a', { reviewCount: 300 }), pl('b'), pl('c', { webStatus: 'own' }), pl('d', { phone: null }), pl('e'), pl('a'),
    ], new Set(['e']), 10);
    expect(out.map((x) => x.placeId)).toEqual(['a', 'b']);
  });
  it('respeta cuántos faltan', () => {
    expect(selectCandidates([pl('a'), pl('b'), pl('c')], new Set(), 2)).toHaveLength(2);
    expect(selectCandidates([pl('a')], new Set(), 0)).toHaveLength(0);
  });
});

describe('todayQueue', () => {
  const r = (id: string, status: DailyRow['status'], score: number, updatedAt = '2026-12-02T10:00:00Z', attempts = 0): DailyRow =>
    ({ id, status, score, day: '2026-12-02', updatedAt, attempts });
  it('nuevos primero, luego reintentos de días anteriores (máx. 3 intentos)', () => {
    const q = todayQueue([
      r('p1', 'pending', 50), r('p2', 'pending', 90), r('n1', 'no_answer', 99, '2026-12-02T09:00:00Z', 1),
      r('n2', 'no_answer', 99, '2026-12-03T09:00:00Z', 1), r('n3', 'no_answer', 99, '2026-12-01T09:00:00Z', 3), r('x', 'sent', 100),
    ], '2026-12-03', 10);
    expect(q.map((x) => x.id)).toEqual(['p2', 'p1', 'n1']);
  });
});

describe('callScript', () => {
  it('nombre limpio, elogio por reseñas y precio en las objeciones', () => {
    const s = callScript({ business: 'Dentista Quito - Dra. Ana Ruiz', city: 'Quito', sellerName: 'Martín Gómez', rating: 4.8, reviewCount: 120, priceOnce: 250, hostingYearly: 60, currency: 'USD' });
    expect(s.opening).toContain('¿hablo con el dueño o la dueña de Dra. Ana Ruiz? Soy Martín. Tienen 120 reseñas muy buenas');
    expect(s.objections[0].a).toMatch(/USD\s?250/);
    expect(s.objections[0].a).toContain('al año');
  });
  it('sin precio configurado no inventa uno', () => {
    expect(callScript({ business: 'X' }).objections[0].a).not.toMatch(/\d/);
  });
});
