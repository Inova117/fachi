// ============================================================================
// Buscar negocios — la pantalla principal del producto.
// Una búsqueda (qué + dónde) → negocios reales de Google Maps ordenados por
// oportunidad → "Ver su web" abre la web de muestra lista para enviar.
// Las herramientas técnicas (Monid, enriquecimiento…) viven en /monid/avanzado.
// ============================================================================
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Globe, Loader2, MapPin, Phone, Search, Sparkles, Star, Wrench } from 'lucide-react';
import { AppLayout } from '../components/layout/AppLayout';
import { SitePreviewModal } from '../components/sites/SitePreviewModal';
import { useAuth } from '../context/AuthContext';
import { COUNTRIES, getActiveCountry } from '../lib/locale';
import { isPlatformOwner } from '../lib/productModules';
import { opportunityLevel, opportunityScore } from '../lib/opportunity';
import type { SiteData } from '../lib/sitegen/render';
import { cn } from '../lib/utils';
import { monidSearch, type MonidPlace } from '../v2/monid';

const NICHE_IDEAS = ['Talleres mecánicos', 'Dentistas', 'Restaurantes', 'Peluquerías', 'Veterinarias', 'Gimnasios', 'Abogados', 'Ferreterías'];

type Row = MonidPlace & { score: number };

const hasOwnWeb = (p: MonidPlace) => (p.webStatus ? p.webStatus === 'own' : !!p.website);

export function BuscarPage() {
  const { user } = useAuth();
  const country = getActiveCountry();
  const [what, setWhat] = useState('');
  const [where, setWhere] = useState('');
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Row[] | null>(null);
  const [lastQuery, setLastQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [preview, setPreview] = useState<{ data: SiteData; placeId: string | null } | null>(null);

  async function run(e?: React.FormEvent, nicheOverride?: string) {
    e?.preventDefault();
    const q = (nicheOverride ?? what).trim();
    const loc = where.trim() || COUNTRIES[country].exampleCity;
    if (!q || searching) return;
    if (nicheOverride) setWhat(nicheOverride);
    if (!where.trim()) setWhere(loc);
    setSearching(true);
    setError(null);
    try {
      // Sin agregar el país del espacio: el servidor lo deduce de la ciudad (Medellín → Colombia).
      const r = await monidSearch(q, loc, 50);
      setResults(r.places.map((p) => ({ ...p, score: opportunityScore(p) })).sort((a, b) => b.score - a.score));
      setLastQuery(`${q} en ${loc}`);
      setShowAll(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'La búsqueda falló. Intenta de nuevo.');
    } finally {
      setSearching(false);
    }
  }

  const noWeb = useMemo(() => (results ?? []).filter((p) => !hasOwnWeb(p)), [results]);
  const shown = showAll ? results ?? [] : noWeb;

  function openPreview(p: Row) {
    setPreview({
      placeId: p.placeId,
      data: {
        name: p.company ?? 'Negocio', category: p.type, categories: p.categories, city: p.city ?? where.split(',')[0],
        address: p.address, phone: p.phone, rating: p.rating, reviewCount: p.reviewCount, image: p.image,
        lat: p.lat, lng: p.lng, hours: p.hours, mapsUrl: p.mapsUrl, profileUrl: p.profileUrl,
        webStatus: p.webStatus ?? (p.website ? 'own' : 'none'),
      },
    });
  }

  return (
    <AppLayout
      title="Buscar negocios"
      subtitle="Encuentra negocios de cualquier ciudad que todavía no tienen página web."
      actions={isPlatformOwner(user) ? (
        <Link to="/monid/avanzado" className="btn-secondary hidden sm:inline-flex"><Wrench className="h-4 w-4" /> Herramientas avanzadas</Link>
      ) : undefined}
    >
      <form onSubmit={run} className="rounded-2xl border border-surface-200 bg-white p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr_auto] sm:items-end">
          <label className="block">
            <span className="label">¿Qué negocios?</span>
            <span className="relative block">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-surface-400" />
              <input
                className="input h-12 pl-11 text-base"
                placeholder="Talleres mecánicos, dentistas…"
                value={what}
                onChange={(e) => setWhat(e.target.value)}
                autoFocus
              />
            </span>
          </label>
          <label className="block">
            <span className="label">¿Dónde?</span>
            <span className="relative block">
              <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-surface-400" />
              <input
                className="input h-12 pl-11 text-base"
                placeholder={COUNTRIES[country].exampleCity}
                value={where}
                onChange={(e) => setWhere(e.target.value)}
              />
            </span>
          </label>
          <button type="submit" className="btn-primary h-12 px-6 text-base" disabled={searching || !what.trim()}>
            {searching ? <Loader2 className="h-5 w-5 animate-spin" /> : <Search className="h-5 w-5" />}
            Buscar
          </button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-sm text-surface-500">Ideas:</span>
          {NICHE_IDEAS.map((n) => (
            <button
              key={n}
              type="button"
              disabled={searching}
              onClick={() => run(undefined, n)}
              className="rounded-full border border-surface-200 px-3 py-1 text-sm text-surface-700 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 disabled:opacity-50"
            >
              {n}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <p className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 flex-none" /> {error}
        </p>
      )}

      {searching && (
        <p className="mt-8 flex items-center justify-center gap-2 text-sm text-surface-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Buscando en Google Maps… suele tardar menos de 15 segundos.
        </p>
      )}

      {!searching && results === null && <HowItWorks />}

      {!searching && results !== null && (
        <section className="mt-6" aria-live="polite">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="display text-xl">
                {noWeb.length} de {results.length} no tienen web propia
              </h2>
              <p className="mt-0.5 text-sm text-surface-500">
                {lastQuery}. Los mejores prospectos van primero: sin web, con muchas reseñas y con teléfono.
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-surface-200 bg-white p-0.5 text-sm" role="group" aria-label="Filtro">
              <button type="button" onClick={() => setShowAll(false)} className={cn('rounded-md px-3 py-1.5 font-medium', !showAll ? 'bg-brand-900 text-white' : 'text-surface-600 hover:text-surface-900')}>
                Sin web ({noWeb.length})
              </button>
              <button type="button" onClick={() => setShowAll(true)} className={cn('rounded-md px-3 py-1.5 font-medium', showAll ? 'bg-brand-900 text-white' : 'text-surface-600 hover:text-surface-900')}>
                Todos ({results.length})
              </button>
            </div>
          </div>

          {shown.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-surface-300 bg-white px-6 py-10 text-center">
              <p className="font-medium text-surface-800">Todos los negocios de esta búsqueda ya tienen web.</p>
              <p className="mt-1 text-sm text-surface-500">Prueba otro rubro o un barrio más chico; en los barrios hay más negocios sin web.</p>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-surface-100 overflow-hidden rounded-2xl border border-surface-200 bg-white">
              {shown.map((p) => <ResultRow key={p.placeId ?? p.company} p={p} onPreview={() => openPreview(p)} />)}
            </ul>
          )}
        </section>
      )}

      <SitePreviewModal data={preview?.data ?? null} placeId={preview?.placeId ?? null} onClose={() => setPreview(null)} />
    </AppLayout>
  );
}

function ResultRow({ p, onPreview }: { p: Row; onPreview: () => void }) {
  const level = opportunityLevel(p.score);
  const web = hasOwnWeb(p);
  return (
    <li className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
      <div className="flex min-w-0 flex-1 items-start gap-4">
        {p.image ? (
          <img src={p.image} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-16 w-16 flex-none rounded-xl object-cover" />
        ) : (
          <div className="grid h-16 w-16 flex-none place-items-center rounded-xl bg-surface-100 text-surface-400"><Globe className="h-6 w-6" /></div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="truncate font-semibold text-surface-900">{p.company}</p>
            {level === 'alta' && !web && (
              <span className="rounded-full bg-signal-100 px-2 py-0.5 text-xs font-semibold text-signal-700">Muy buen prospecto</span>
            )}
          </div>
          <p className="mt-0.5 truncate text-sm text-surface-500">{p.type ?? p.address}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
            {p.rating != null && (
              <span className="inline-flex items-center gap-1 text-surface-700">
                <Star className="h-4 w-4 fill-signal-400 text-signal-400" /> {p.rating.toFixed(1)}
                {p.reviewCount ? <span className="text-surface-500">({p.reviewCount} reseñas)</span> : null}
              </span>
            )}
            {p.phone && <span className="inline-flex items-center gap-1 text-surface-600"><Phone className="h-3.5 w-3.5" /> {p.phone}</span>}
            {web && p.website ? (
              <a href={p.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                <Globe className="h-3.5 w-3.5" /> Tiene web
              </a>
            ) : p.webStatus === 'profile' ? (
              <span className="font-medium text-brand-700">Solo tiene redes</span>
            ) : (
              <span className="font-medium text-brand-700">Sin página web</span>
            )}
            {p.claimed === false && <span className="text-surface-600">Ficha de Google sin reclamar</span>}
          </div>
        </div>
      </div>
      <button type="button" onClick={onPreview} className="btn-primary w-full flex-none sm:w-auto">
        <Sparkles className="h-4 w-4" /> Ver su web
      </button>
    </li>
  );
}

function HowItWorks() {
  // Es una secuencia real, por eso va numerada.
  const steps = [
    { t: 'Busca un rubro y una ciudad', d: 'Traemos hasta 50 negocios reales de Google Maps y marcamos los que no tienen página web.' },
    { t: 'Toca "Ver su web"', d: 'Armamos su página con sus fotos, reseñas, horario y WhatsApp. Lista en segundos.' },
    { t: 'Envíale el link', d: 'Cuando la abra te avisamos, y si la quiere, te deja sus datos desde la misma página.' },
  ];
  return (
    <ol className="mt-8 grid gap-6 sm:grid-cols-3">
      {steps.map((s, i) => (
        <li key={s.t} className="flex gap-4">
          <span className="font-display text-4xl font-extrabold leading-none text-brand-200">{i + 1}</span>
          <div>
            <p className="font-semibold text-surface-900">{s.t}</p>
            <p className="mt-1 text-sm text-surface-600">{s.d}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
