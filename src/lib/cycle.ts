// El ciclo de cada web: Creada → Enviada → La vio → La pidió → Ganada. PURO.
import type { SitePreview, SiteRequest } from '../services/sitePreviewsService';

export const STAGES = ['Creada', 'Enviada', 'La vio', 'La pidió', 'Ganada'] as const;

/** Índice del paso alcanzado por una web (0..4). */
export function stageOf(p: SitePreview, won: boolean): number {
  if (won) return 4;
  if (p.requests > 0) return 3;
  if (p.views > 0) return 2;
  if (p.sentAt) return 1;
  return 0;
}

export function cycleTotals(previews: SitePreview[], requests: SiteRequest[]) {
  const wonIds = new Set(requests.filter((r) => r.status === 'won').map((r) => r.previewId));
  return [
    { label: 'Webs creadas', value: previews.length },
    { label: 'Enviadas', value: previews.filter((p) => p.sentAt).length },
    { label: 'Las vieron', value: previews.filter((p) => p.views > 0).length },
    { label: 'Las pidieron', value: previews.filter((p) => p.requests > 0).length },
    { label: 'Ganadas', value: previews.filter((p) => wonIds.has(p.id)).length },
  ];
}
