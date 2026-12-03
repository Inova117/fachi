import { describe, expect, it } from 'vitest';
import { opportunityLevel, opportunityScore } from './opportunity';

describe('opportunityScore', () => {
  it('sin web, muchas reseñas, buena nota y teléfono = oportunidad alta', () => {
    const s = opportunityScore({ webStatus: 'none', reviewCount: 250, rating: 4.8, phone: '+576043611815' });
    expect(s).toBeGreaterThanOrEqual(90);
    expect(opportunityLevel(s)).toBe('alta');
  });
  it('con web propia nunca es alta', () => {
    expect(opportunityLevel(opportunityScore({ webStatus: 'own', reviewCount: 900, rating: 5, phone: '+5939912345' }))).not.toBe('alta');
  });
  it('solo redes puntúa debajo de sin nada, a igualdad de lo demás', () => {
    const base = { reviewCount: 40, rating: 4.6, phone: '0991234567' };
    expect(opportunityScore({ ...base, webStatus: 'profile' })).toBeLessThan(opportunityScore({ ...base, webStatus: 'none' }));
  });
  it('sin teléfono baja (no hay cómo contactarlo)', () => {
    expect(opportunityScore({ webStatus: 'none', reviewCount: 40 })).toBeLessThan(opportunityScore({ webStatus: 'none', reviewCount: 40, phone: '0991234567' }));
  });
  it('sin webStatus usa website', () => {
    expect(opportunityScore({ website: 'https://x.com' })).toBe(0);
  });
});
