// ============================================================================
// "Tus negocios de hoy": 10 negocios listos para llamar, con guion y un toque
// por resultado. Llamar primero → la web se envía solo a quien dijo que sí.
// ============================================================================
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Globe, Loader2, Phone, PhoneOff, RefreshCw, Settings2, Sparkles, Star, ThumbsDown, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { COUNTRIES, getActiveCountry, whatsappDigits } from '../../lib/locale';
import { callScript, todayQueue, type Prefs } from '../../lib/daily';
import type { SiteData } from '../../lib/sitegen/render';
import { generateDaily, getPrefs, listDaily, savePrefs, setDailyStatus, type DailyProspect } from '../../services/dailyService';
import { getMyOffer, type SellerOffer } from '../../services/sitePreviewsService';
import { SitePreviewModal } from '../sites/SitePreviewModal';

const NICHES = ['Talleres mecánicos', 'Dentistas', 'Restaurantes', 'Peluquerías', 'Veterinarias', 'Gimnasios', 'Abogados', 'Ferreterías', 'Médicos', 'Inmobiliarias'];
const todayStr = () => new Date().toLocaleDateString('en-CA');

export function DailyList({ userId, userName }: { userId: string; userName: string }) {
  const [prefs, setPrefs] = useState<Prefs | null | undefined>(undefined);
  const [rows, setRows] = useState<DailyProspect[]>([]);
  const [offer, setOffer] = useState<SellerOffer | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ data: SiteData; placeId: string; row: DailyProspect } | null>(null);
  const autoRan = useRef(false);

  const load = useCallback(async () => {
    const [p, r] = await Promise.all([getPrefs(userId), listDaily()]);
    setPrefs(p);
    setRows(r);
    return { p, r };
  }, [userId]);

  useEffect(() => {
    load().catch((e) => { setPrefs(null); setError(e instanceof Error ? e.message : 'No se pudo cargar.'); });
    getMyOffer(userId).then(setOffer).catch(() => undefined);
  }, [load, userId]);

  const target = prefs?.dailyTarget ?? 10;
  const queue = useMemo(() => todayQueue(rows, todayStr(), target), [rows, target]);

  const generate = useCallback(async (p: Prefs, need: number) => {
    setBusy('generate');
    setError(null);
    try {
      const r = await generateDaily(userId, p, need);
      await load();
      if (r.added === 0) setError(`No encontré negocios nuevos sin web en ${r.searches.join(' ni en ')}. Agrega otro rubro o ciudad.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron preparar los negocios.');
    } finally {
      setBusy(null);
    }
  }, [userId, load]);

  // Si hay preferencias y la cola está vacía, la prepara sola (una vez por visita).
  useEffect(() => {
    if (prefs && !autoRan.current && queue.length === 0 && busy === null) {
      autoRan.current = true;
      void generate(prefs, target);
    }
  }, [prefs, queue.length, busy, generate, target]);

  async function mark(row: DailyProspect, status: DailyProspect['status']) {
    setRows((list) => list.filter((r) => r.id !== row.id));
    await setDailyStatus(row, status).catch((e) => setError(e instanceof Error ? e.message : 'No se pudo guardar.'));
  }

  function openWeb(row: DailyProspect) {
    const p = row.data;
    setPreview({
      row,
      placeId: row.placeId,
      data: {
        name: p.company ?? row.businessName, category: p.type, categories: p.categories, city: p.city,
        address: p.address, phone: p.phone, rating: p.rating, reviewCount: p.reviewCount, image: p.image,
        lat: p.lat, lng: p.lng, hours: p.hours, mapsUrl: p.mapsUrl, profileUrl: p.profileUrl, webStatus: p.webStatus ?? 'none',
      },
    });
  }

  if (prefs === undefined) return null;

  if (prefs === null || editing) {
    return (
      <PrefsSetup
        initial={prefs}
        onCancel={prefs ? () => setEditing(false) : undefined}
        onSave={async (niches, cities) => {
          setBusy('prefs');
          try {
            await savePrefs(userId, { niches, cities, rotation: 0 });
            const p = await getPrefs(userId);
            setPrefs(p);
            setEditing(false);
            if (p) { autoRan.current = true; await generate(p, target); }
          } catch (e) {
            setError(e instanceof Error ? e.message : 'No se pudo guardar.');
          } finally {
            setBusy(null);
          }
        }}
        saving={busy === 'prefs' || busy === 'generate'}
      />
    );
  }

  return (
    <section aria-labelledby="hoy">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="hoy" className="display text-xl">Tus negocios de hoy</h2>
          <p className="mt-0.5 text-sm text-surface-500">
            Llámalos primero. Si te dicen que sí, les mandas su web con su permiso.
          </p>
        </div>
        <div className="flex gap-2">
          {queue.length < target && (
            <button type="button" className="btn-secondary py-2" disabled={busy !== null} onClick={() => generate(prefs, target - queue.length)}>
              {busy === 'generate' ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Preparar {target - queue.length} más
            </button>
          )}
          <button type="button" className="btn-ghost py-2" onClick={() => setEditing(true)} title="Cambiar rubros y ciudades">
            <Settings2 className="h-4 w-4" /> <span className="hidden sm:inline">Rubros y ciudades</span>
          </button>
        </div>
      </div>

      {error && <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

      {busy === 'generate' && queue.length === 0 ? (
        <p className="mt-6 flex items-center gap-2 text-sm text-surface-500"><Loader2 className="h-4 w-4 animate-spin" /> Buscando los mejores negocios sin web…</p>
      ) : queue.length === 0 ? (
        <div className="mt-3 rounded-2xl border border-dashed border-surface-300 bg-white px-6 py-8 text-center">
          <p className="font-semibold text-surface-900">Terminaste los de hoy.</p>
          <p className="mt-1 text-sm text-surface-600">Mañana tendrás una tanda nueva. Si quieres seguir, prepara más.</p>
        </div>
      ) : (
        <ul className="mt-3 space-y-2">
          {queue.map((row) => (
            <CallCard
              key={row.id}
              row={row}
              script={callScript({
                business: row.businessName, city: row.data.city, sellerName: userName, rating: row.data.rating,
                reviewCount: row.data.reviewCount, priceOnce: offer?.priceOnce, hostingYearly: offer?.hostingYearly, currency: offer?.currency,
              })}
              onNoAnswer={() => mark(row, 'no_answer')}
              onNo={() => mark(row, 'not_interested')}
              onYes={() => openWeb(row)}
            />
          ))}
        </ul>
      )}

      <SitePreviewModal
        data={preview?.data ?? null}
        placeId={preview?.placeId ?? null}
        onClose={() => {
          if (preview) void mark(preview.row, 'interested');
          setPreview(null);
        }}
      />
    </section>
  );
}

function CallCard({ row, script, onNoAnswer, onNo, onYes }: {
  row: DailyProspect;
  script: ReturnType<typeof callScript>;
  onNoAnswer: () => void;
  onNo: () => void;
  onYes: () => void;
}) {
  const [called, setCalled] = useState(false);
  const [showScript, setShowScript] = useState(false);
  const p = row.data;
  const phone = p.phone ?? '';
  return (
    <li className={cn('rounded-2xl border bg-white', called ? 'border-brand-300' : 'border-surface-200')}>
      <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          {p.image ? (
            <img src={p.image} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-14 w-14 flex-none rounded-xl object-cover" />
          ) : (
            <div className="grid h-14 w-14 flex-none place-items-center rounded-xl bg-surface-100 text-surface-400"><Globe className="h-5 w-5" /></div>
          )}
          <div className="min-w-0">
            <p className="truncate font-semibold text-surface-900">{row.businessName}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm text-surface-500">
              <span className="truncate">{p.type ?? row.search}</span>
              {p.rating != null && (
                <span className="inline-flex items-center gap-1 text-surface-700">
                  <Star className="h-3.5 w-3.5 fill-signal-400 text-signal-400" /> {p.rating.toFixed(1)}{p.reviewCount ? ` (${p.reviewCount})` : ''}
                </span>
              )}
              {row.status === 'no_answer' && <span className="font-medium text-surface-700">Reintento {row.attempts + 1}</span>}
            </p>
          </div>
        </div>
        <a href={`tel:+${whatsappDigits(phone)}`} onClick={() => setCalled(true)} className="btn-primary w-full sm:w-auto">
          <Phone className="h-4 w-4" /> Llamar
        </a>
      </div>

      <div className="border-t border-surface-100 px-4 py-2.5">
        <button type="button" onClick={() => setShowScript((v) => !v)} className="flex items-center gap-1 text-sm font-medium text-brand-700">
          <ChevronDown className={cn('h-4 w-4 transition', showScript && 'rotate-180')} /> {showScript ? 'Ocultar guion' : 'Qué decir'}
        </button>
        {showScript && (
          <div className="mt-2 space-y-3 pb-1 text-sm">
            <p className="rounded-xl bg-surface-50 px-3 py-2.5 leading-relaxed text-surface-800">{script.opening}</p>
            <dl className="space-y-2">
              {script.objections.map((o) => (
                <div key={o.q}>
                  <dt className="font-semibold text-surface-900">Si dice: “{o.q}”</dt>
                  <dd className="text-surface-700">{o.a}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>

      <div className={cn('flex flex-wrap gap-2 border-t border-surface-100 px-4 py-3', !called && 'bg-surface-50/60')}>
        <span className="w-full text-xs text-surface-500 sm:w-auto sm:self-center">{called ? '¿Cómo te fue?' : 'Después de llamar:'}</span>
        <button type="button" onClick={onYes} className="btn-signal py-2"><Sparkles className="h-4 w-4" /> Le interesa: enviar su web</button>
        <button type="button" onClick={onNoAnswer} className="btn-secondary py-2"><PhoneOff className="h-4 w-4" /> No contestó</button>
        <button type="button" onClick={onNo} className="btn-ghost py-2"><ThumbsDown className="h-4 w-4" /> No le interesa</button>
      </div>
    </li>
  );
}

function PrefsSetup({ initial, onSave, onCancel, saving }: {
  initial: Prefs | null;
  onSave: (niches: string[], cities: string[]) => void;
  onCancel?: () => void;
  saving: boolean;
}) {
  const [niches, setNiches] = useState<string[]>(initial?.niches ?? ['Talleres mecánicos', 'Dentistas']);
  const [custom, setCustom] = useState('');
  const [cities, setCities] = useState(initial?.cities.join(', ') ?? COUNTRIES[getActiveCountry()].exampleCity);
  const toggle = (n: string) => setNiches((l) => (l.includes(n) ? l.filter((x) => x !== n) : [...l, n]));
  const cityList = cities.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
  const all = [...new Set([...NICHES, ...niches])];

  return (
    <section className="rounded-2xl border border-surface-200 bg-white p-5" aria-labelledby="prefs">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="prefs" className="display text-xl">¿Dónde quieres vender?</h2>
          <p className="mt-0.5 text-sm text-surface-600">Cada día te preparamos 10 negocios sin web de estos rubros y ciudades, listos para llamar.</p>
        </div>
        {onCancel && <button type="button" onClick={onCancel} className="rounded-lg p-1.5 text-surface-500 hover:bg-surface-100" aria-label="Cerrar"><X className="h-5 w-5" /></button>}
      </div>
      <p className="label mt-5">Rubros</p>
      <div className="flex flex-wrap gap-2">
        {all.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={niches.includes(n)}
            onClick={() => toggle(n)}
            className={cn('rounded-full border px-3 py-1.5 text-sm', niches.includes(n) ? 'border-brand-700 bg-brand-900 text-white' : 'border-surface-200 text-surface-700 hover:border-brand-300')}
          >
            {n}
          </button>
        ))}
        <form
          className="flex"
          onSubmit={(e) => { e.preventDefault(); if (custom.trim()) { setNiches((l) => [...new Set([...l, custom.trim()])]); setCustom(''); } }}
        >
          <input className="input h-9 w-40 rounded-full py-1 text-sm" placeholder="Otro rubro…" value={custom} onChange={(e) => setCustom(e.target.value)} />
        </form>
      </div>
      <label className="mt-5 block">
        <span className="label">Ciudades (separadas por coma)</span>
        <input className="input h-11" value={cities} onChange={(e) => setCities(e.target.value)} placeholder="Quito, Cuenca, Medellín" />
      </label>
      <button
        type="button"
        className="btn-primary mt-5"
        disabled={saving || niches.length === 0 || cityList.length === 0}
        onClick={() => onSave(niches, cityList)}
      >
        {saving && <Loader2 className="h-4 w-4 animate-spin" />} Preparar mis negocios de hoy
      </button>
    </section>
  );
}
