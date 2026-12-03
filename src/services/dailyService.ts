// ============================================================================
// "Tus 10 de hoy": preferencias del vendedor, lote diario y resultado de cada
// llamada. La RLS limita todo al propio vendedor.
// ============================================================================
import { supabase } from '../lib/supabaseClient';
import { nextSearch, selectCandidates, type DailyStatus, type Prefs } from '../lib/daily';
import { monidSearch, type MonidPlace } from '../v2/monid';

function db() {
  if (!supabase) throw new Error('Supabase no configurado');
  return supabase;
}

export interface DailyProspect {
  id: string;
  placeId: string;
  businessName: string;
  data: MonidPlace;
  score: number;
  search: string | null;
  status: DailyStatus;
  attempts: number;
  day: string;
  updatedAt: string;
}

export async function getPrefs(userId: string): Promise<Prefs | null> {
  const { data, error } = await db().from('seller_prefs').select('niches, cities, rotation, daily_target').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data ? { niches: data.niches ?? [], cities: data.cities ?? [], rotation: data.rotation ?? 0, dailyTarget: data.daily_target ?? 10 } : null;
}

export async function savePrefs(userId: string, p: { niches: string[]; cities: string[]; rotation?: number }): Promise<void> {
  const row: Record<string, unknown> = {
    user_id: userId,
    niches: p.niches.map((x) => x.trim()).filter(Boolean).slice(0, 12),
    cities: p.cities.map((x) => x.trim()).filter(Boolean).slice(0, 8),
    updated_at: new Date().toISOString(),
  };
  if (p.rotation !== undefined) row.rotation = p.rotation;
  const { error } = await db().from('seller_prefs').upsert(row, { onConflict: 'user_id' });
  if (error) throw error;
}

export async function listDaily(): Promise<DailyProspect[]> {
  const { data, error } = await db().from('daily_prospects')
    .select('id, place_id, business_name, data, score, search, status, attempts, day, updated_at')
    .in('status', ['pending', 'no_answer'])
    .order('score', { ascending: false }).limit(200);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: String(r.id), placeId: String(r.place_id), businessName: String(r.business_name), data: r.data as MonidPlace,
    score: Number(r.score ?? 0), search: r.search ?? null, status: r.status as DailyStatus, attempts: Number(r.attempts ?? 0),
    day: String(r.day), updatedAt: String(r.updated_at),
  }));
}

/** place_ids que este vendedor ya trabajó (propuestos o con web creada): no se repiten. */
async function knownPlaceIds(): Promise<Set<string>> {
  const [a, b] = await Promise.all([
    db().from('daily_prospects').select('place_id').limit(5000),
    db().from('site_previews').select('place_id').not('place_id', 'is', null).limit(5000),
  ]);
  if (a.error) throw a.error;
  if (b.error) throw b.error;
  return new Set([...(a.data ?? []).map((r) => String(r.place_id)), ...(b.data ?? []).map((r) => String(r.place_id))]);
}

/**
 * Prepara hasta `need` negocios nuevos con 1-2 búsquedas (rotando rubro ×
 * ciudad). Devuelve cuántos agregó y qué buscó.
 */
export async function generateDaily(userId: string, prefs: Prefs, need: number): Promise<{ added: number; searches: string[] }> {
  const known = await knownPlaceIds();
  let rotation = prefs.rotation;
  let added = 0;
  const searches: string[] = [];
  const total = Math.max(1, prefs.niches.length * prefs.cities.length);
  for (let attempt = 0; attempt < Math.min(2, total) && added < need; attempt++) {
    const next = nextSearch({ ...prefs, rotation });
    if (!next) break;
    rotation = next.rotation;
    const label = `${next.niche} en ${next.city}`;
    searches.push(label);
    const r = await monidSearch(next.niche, next.city, 50);
    const picked = selectCandidates(r.places, known, need - added);
    if (picked.length) {
      const rows = picked.map((p) => ({
        user_id: userId, place_id: p.placeId!, business_name: (p.company ?? 'Negocio').slice(0, 200),
        data: { ...p, score: undefined }, score: p.score, search: label.slice(0, 200),
      }));
      const { error } = await db().from('daily_prospects').upsert(rows, { onConflict: 'user_id,place_id', ignoreDuplicates: true });
      if (error) throw error;
      picked.forEach((p) => known.add(p.placeId!));
      added += picked.length;
    }
  }
  await savePrefs(userId, { niches: prefs.niches, cities: prefs.cities, rotation });
  return { added, searches };
}

export async function setDailyStatus(p: DailyProspect, status: DailyStatus): Promise<void> {
  const { error } = await db().from('daily_prospects').update({
    status,
    attempts: status === 'no_answer' ? p.attempts + 1 : p.attempts,
    updated_at: new Date().toISOString(),
  }).eq('id', p.id);
  if (error) throw error;
}
