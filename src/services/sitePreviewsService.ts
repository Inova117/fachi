// ============================================================================
// Links de vista previa (/w/<slug>): crear/actualizar la web de un negocio y
// listar las enviadas con sus visitas. La RLS limita todo al workspace.
// ============================================================================
import { supabase } from '../lib/supabaseClient';
import type { SiteData } from '../lib/sitegen/render';

export interface SitePreview {
  id: string;
  slug: string;
  placeId: string | null;
  businessName: string;
  phone: string | null;
  nicheKey: string | null;
  data: SiteData;
  sentAt: string | null;
  views: number;
  firstViewedAt: string | null;
  lastViewedAt: string | null;
  createdAt: string;
}

const COLS = 'id, slug, place_id, business_name, phone, niche_key, data, sent_at, views, first_viewed_at, last_viewed_at, created_at';

function toPreview(r: Record<string, unknown>): SitePreview {
  return {
    id: String(r.id), slug: String(r.slug), placeId: (r.place_id as string | null) ?? null,
    businessName: String(r.business_name), phone: (r.phone as string | null) ?? null,
    nicheKey: (r.niche_key as string | null) ?? null, data: r.data as SiteData,
    sentAt: (r.sent_at as string | null) ?? null, views: Number(r.views ?? 0),
    firstViewedAt: (r.first_viewed_at as string | null) ?? null, lastViewedAt: (r.last_viewed_at as string | null) ?? null,
    createdAt: String(r.created_at),
  };
}

function db() {
  if (!supabase) throw new Error('Supabase no configurado');
  return supabase;
}

/** URL pública del link (mismo dominio de la app). `own` = la abre el vendedor (no cuenta visita). */
export function previewUrl(slug: string, own = false): string {
  return `${window.location.origin}/w/${slug}${own ? '?p=1' : ''}`;
}

/** Crea la web del negocio, o actualiza la existente (una por negocio): conserva el link. */
export async function savePreview(input: { placeId: string | null; data: SiteData; nicheKey: string | null; userId: string }): Promise<SitePreview> {
  const row = {
    business_name: input.data.name.slice(0, 200),
    phone: input.data.phone?.slice(0, 40) ?? null,
    niche_key: input.nicheKey,
    data: input.data,
  };
  if (input.placeId) {
    const { data: existing, error } = await db().from('site_previews').select('id').eq('place_id', input.placeId).maybeSingle();
    if (error) throw error;
    if (existing) {
      const { data, error: upErr } = await db().from('site_previews').update(row).eq('id', existing.id).select(COLS).single();
      if (upErr) throw upErr;
      return toPreview(data);
    }
  }
  const { data, error } = await db().from('site_previews')
    .insert({ ...row, place_id: input.placeId, created_by: input.userId })
    .select(COLS).single();
  if (error) throw error;
  return toPreview(data);
}

export async function markSent(id: string): Promise<void> {
  const { error } = await db().from('site_previews').update({ sent_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

export async function listPreviews(): Promise<SitePreview[]> {
  const { data, error } = await db().from('site_previews').select(COLS)
    .order('last_viewed_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data ?? []).map(toPreview);
}

export async function deletePreview(id: string): Promise<void> {
  const { error } = await db().from('site_previews').delete().eq('id', id);
  if (error) throw error;
}
