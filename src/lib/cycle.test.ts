import { describe, expect, it } from 'vitest';
import { cycleTotals, stageOf } from './cycle';
import type { SitePreview } from '../services/sitePreviewsService';

const p = (o: Partial<SitePreview>): SitePreview => ({
  id: 'x', slug: 's', placeId: null, businessName: 'B', phone: null, nicheKey: null, data: { name: 'B' },
  sentAt: null, views: 0, firstViewedAt: null, lastViewedAt: null, requests: 0, lastRequestAt: null, createdAt: '2026-01-01', ...o,
});

describe('ciclo', () => {
  it('stageOf avanza por el paso más alto alcanzado', () => {
    expect(stageOf(p({}), false)).toBe(0);
    expect(stageOf(p({ sentAt: 'x' }), false)).toBe(1);
    expect(stageOf(p({ views: 2 }), false)).toBe(2);
    expect(stageOf(p({ views: 2, requests: 1 }), false)).toBe(3);
    expect(stageOf(p({}), true)).toBe(4);
  });
  it('cycleTotals cuenta cada paso y las ganadas por web', () => {
    const list = [p({ id: 'a', sentAt: 'x', views: 1, requests: 2 }), p({ id: 'b', sentAt: 'x' }), p({ id: 'c' })];
    const t = cycleTotals(list, [
      { id: 'r1', previewId: 'a', name: 'n', phone: '1', message: null, status: 'won', createdAt: '' },
      { id: 'r2', previewId: 'a', name: 'n', phone: '1', message: null, status: 'won', createdAt: '' },
    ]);
    expect(t.map((x) => x.value)).toEqual([3, 2, 1, 1, 1]);
  });
});
