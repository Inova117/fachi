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
  /** Solicitudes "Quiero esta web" recibidas. */
  requests: number;
  lastRequestAt: string | null;
  createdAt: string;
}

const COLS = 'id, slug, place_id, business_name, phone, niche_key, data, sent_at, views, first_viewed_at, last_viewed_at, requests, last_request_at, created_at';

function toPreview(r: Record<string, unknown>): SitePreview {
  return {
    id: String(r.id), slug: String(r.slug), placeId: (r.place_id as string | null) ?? null,
    businessName: String(r.business_name), phone: (r.phone as string | null) ?? null,
    nicheKey: (r.niche_key as string | null) ?? null, data: r.data as SiteData,
    sentAt: (r.sent_at as string | null) ?? null, views: Number(r.views ?? 0),
    firstViewedAt: (r.first_viewed_at as string | null) ?? null, lastViewedAt: (r.last_viewed_at as string | null) ?? null,
    requests: Number(r.requests ?? 0), lastRequestAt: (r.last_request_at as string | null) ?? null,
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

// ---------------------------------------------------------------------------
// Oferta del vendedor (precio + hosting ANUAL + su link de cobro) y solicitudes
// "Quiero esta web" que deja el dueño del negocio en la web de muestra.
// ---------------------------------------------------------------------------
export interface SellerOffer {
  priceOnce: number | null;
  hostingYearly: number | null;
  currency: string;
  paymentUrl: string | null;
  paymentNote: string | null;
}

export async function getMyOffer(userId: string): Promise<SellerOffer | null> {
  const { data, error } = await db().from('seller_offers')
    .select('price_once, hosting_yearly, currency, payment_url, payment_note').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    priceOnce: data.price_once != null ? Number(data.price_once) : null,
    hostingYearly: data.hosting_yearly != null ? Number(data.hosting_yearly) : null,
    currency: String(data.currency ?? 'USD'),
    paymentUrl: data.payment_url ?? null,
    paymentNote: data.payment_note ?? null,
  };
}

export async function saveMyOffer(userId: string, o: SellerOffer): Promise<void> {
  const { error } = await db().from('seller_offers').upsert({
    user_id: userId,
    price_once: o.priceOnce,
    hosting_yearly: o.hostingYearly,
    currency: o.currency,
    payment_url: o.paymentUrl?.trim() || null,
    payment_note: o.paymentNote?.trim() || null,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
  if (error) throw error;
}

export interface SiteRequest {
  id: string;
  previewId: string;
  name: string;
  phone: string;
  message: string | null;
  status: 'new' | 'contacted' | 'won' | 'lost';
  createdAt: string;
}

export async function listRequests(): Promise<SiteRequest[]> {
  const { data, error } = await db().from('site_preview_requests')
    .select('id, preview_id, name, phone, message, status, created_at')
    .order('created_at', { ascending: false }).limit(500);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: String(r.id), previewId: String(r.preview_id), name: String(r.name), phone: String(r.phone),
    message: r.message ?? null, status: r.status as SiteRequest['status'], createdAt: String(r.created_at),
  }));
}

export async function setRequestStatus(id: string, status: SiteRequest['status']): Promise<void> {
  const { error } = await db().from('site_preview_requests').update({ status }).eq('id', id);
  if (error) throw error;
}
