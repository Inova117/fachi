// ============================================================================
// MonidPage — centro de outreach pay-per-use (V2).
// ----------------------------------------------------------------------------
// Reemplaza 5 suscripciones en una pasarela Monid:
//   1. Apify   → buscador Google Maps (pay-per-use)
//   2. Clay    → búsqueda avanzada de personas
//   3. Apollo  → discovery de prospects
//   4. Hunter  → emails de dominio
//   5. PDL/Akta → enriquecimiento de empresa (firmographics/funding/tech)
//   6. ContactOut → decision-makers + emails laborales
// Independiente del Minero V1 (Apify, plan B intacto).
// ============================================================================
import { useEffect, useState } from 'react';
import {
  Search, Users, Globe, Mail, Building2, Contact, Wallet,
  Loader2, AlertCircle, ExternalLink, ChevronDown, Zap,
  Briefcase, Phone, BadgeCheck, MapPin, TrendingUp, Hash, CalendarDays, Sparkles,
} from 'lucide-react';
import { AppLayout } from '../components/layout/AppLayout';
import { useAuth } from '../context/AuthContext';
import { isPlatformOwner } from '../lib/productModules';
import { COUNTRIES, getActiveCountry } from '../lib/locale';
import { cn } from '../lib/utils';
import { SitePreviewModal } from '../components/sites/SitePreviewModal';
import type { SiteData } from '../lib/sitegen/render';
import {
  monidSearch, monidPeople, monidFirm, monidDecisionMakers, monidBalance, monidEnrich, monidOrchestrate, monidReveal,
  type MonidPlace, type OrchestrateResult,
} from '../v2/monid';

const inputCls =
  'rounded-lg border border-surface-200 bg-white px-3 py-2 text-sm text-surface-800 outline-none transition focus:border-brand-400 focus:ring-2 focus:ring-brand-100';

// ---------------------------------------------------------------------------
// Tipos de resultado (del módulo puro monidMapping — fuente única de verdad)
// ---------------------------------------------------------------------------
import {
  mapContactOutProfiles, mapApolloPeople, mapClayPeople,
  type ContactPerson, type HunterEmail, type ClayPerson, type ApolloPerson, type FirmSignals,
} from '../lib/monidMapping';

// ---------------------------------------------------------------------------
// Componentes de tarjeta
// ---------------------------------------------------------------------------
function Section({ icon: Icon, title, killed, children }: {
  icon: typeof Search;
  title: string;
  /** Qué suscripción reemplaza — jerga interna, solo la ve el dueño de la plataforma. */
  killed?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <section className="card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 p-4 text-left"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
            <Icon className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-surface-900">{title}</p>
            {killed && (
              <p className="text-xs text-surface-400">
                <span className="font-medium text-brand-600">Mata</span> {killed}
              </p>
            )}
          </div>
        </div>
        <ChevronDown className={cn('h-4 w-4 text-surface-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="border-t border-surface-100 p-4">{children}</div>}
    </section>
  );
}

function Busy({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-surface-500">
      <Loader2 className="h-3.5 w-3.5 animate-spin" /> {text}
    </span>
  );
}

function Pill({ children, tone = 'gray' }: { children: React.ReactNode; tone?: 'gray' | 'green' | 'amber' | 'brand' }) {
  const tones = {
    gray: 'bg-surface-100 text-surface-600',
    green: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    brand: 'bg-brand-50 text-brand-700',
  };
  return <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium', tones[tone])}>{children}</span>;
}

// --- persona (Clay / Apollo) ---
function PersonCard({ name, title, company, meta }: {
  name: string;
  title?: string;
  company?: string;
  meta?: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-surface-100 p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-surface-900">{name}</p>
        {meta}
      </div>
      {title && <p className="mt-0.5 text-xs font-medium text-brand-600">{title}</p>}
      {company && <p className="text-xs text-surface-500">{company}</p>}
    </div>
  );
}

// --- email (Hunter) ---
function EmailCard({ email }: { email: HunterEmail }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-surface-100 p-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-surface-900">{email.email}</p>
        {email.position && <p className="text-xs text-surface-500">{email.position}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {email.confidence != null && (
          <Pill tone={email.confidence >= 80 ? 'green' : email.confidence >= 50 ? 'amber' : 'gray'}>
            {email.confidence}% confianza
          </Pill>
        )}
        <Pill tone={email.type === 'personal' ? 'brand' : 'gray'}>{email.type === 'personal' ? 'Personal' : 'Genérico'}</Pill>
      </div>
    </div>
  );
}

// --- decision-maker (ContactOut) ---
function DecisionMakerCard({ p }: { p: ContactPerson }) {
  const av = p.contact_availability;
  return (
    <div className="rounded-lg border border-surface-100 p-3">
      <p className="text-sm font-semibold text-surface-900">{p.full_name}</p>
      {p.title && <p className="mt-0.5 text-xs font-medium text-brand-600">{p.title}</p>}
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {p.seniority && <Pill tone="gray">{p.seniority}</Pill>}
        {p.job_function && <Pill tone="gray">{p.job_function}</Pill>}
        {av?.work_email && <Pill tone="green"><Mail className="h-3 w-3" /> Email laboral</Pill>}
        {av?.phone && <Pill tone="green"><Phone className="h-3 w-3" /> Teléfono</Pill>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------
export function MonidPage() {
  const { user } = useAuth();
  // El saldo es de la wallet Monid de ZerionStudio: solo lo ve el dueño.
  const owner = isPlatformOwner(user);
  // Ejemplos según el país del workspace (no asumir Ecuador).
  const country = getActiveCountry();
  const exampleCity = COUNTRIES[country].exampleCity;
  const [balance, setBalance] = useState<{ value: number; currency: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 1 — Maps
  const [biz, setBiz] = useState('');
  const [loc, setLoc] = useState('');
  const [places, setPlaces] = useState<MonidPlace[]>([]);
  const [onlyOpportunities, setOnlyOpportunities] = useState(true);
  const [preview, setPreview] = useState<{ data: SiteData; placeId: string | null } | null>(null);
  const [searchCost, setSearchCost] = useState<{ value: number; currency: string } | null>(null);
  const [searching, setSearching] = useState(false);

  // 2/3 — Personas (Clay + Apollo)
  const [clayQuery, setClayQuery] = useState('');
  const [personTitles, setPersonTitles] = useState('');
  const [clayPeople, setClayPeople] = useState<ClayPerson[]>([]);
  const [apolloPeople, setApolloPeople] = useState<ApolloPerson[]>([]);
  const [searchingPeople, setSearchingPeople] = useState(false);

  // 4 — Emails (Hunter)
  const [emailDomain, setEmailDomain] = useState('');
  const [emails, setEmails] = useState<HunterEmail[]>([]);
  const [hunting, setHunting] = useState(false);

  // 5 — Firma (PDL)
  const [firmWebsite, setFirmWebsite] = useState('');
  const [firmSignals, setFirmSignals] = useState<FirmSignals | null>(null);
  const [firming, setFirming] = useState(false);

  // 6 — Decision-makers (ContactOut)
  const [dmCompany, setDmCompany] = useState('');
  const [dmPeople, setDmPeople] = useState<ContactPerson[]>([]);
  const [dming, setDming] = useState(false);

  // Orquestación — un solo disparo
  const [prompt, setPrompt] = useState('');
  // Análisis profundo (PDL): opcional porque cuesta ~5x más créditos por lead.
  const [deep, setDeep] = useState(false);
  const [orch, setOrch] = useState<OrchestrateResult | null>(null);
  const [orching, setOrching] = useState(false);
  const [orchProgress, setOrchProgress] = useState<string | null>(null);
  const [revealingFor, setRevealingFor] = useState<string | null>(null);

  useEffect(() => {
    if (!owner) return;
    monidBalance().then((b) => setBalance(b.balance)).catch(() => undefined);
  }, [owner]);

  async function runOrchestrate(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim() || orching) return;
    setOrching(true);
    setError(null);
    setOrch(null);
    setOrchProgress('Descubriendo prospectos…');
    try {
      const result = await monidOrchestrate(prompt.trim(), (p) => {
        if (p.phase === 'discover') setOrchProgress(`Encontré ${p.total} prospectos, enriqueciendo…`);
        else if (p.phase === 'enrich') setOrchProgress(`Enriqueciendo ${p.done}/${p.total}…`);
        else setOrchProgress('Buscando contactos de decisión…');
      }, { maxLeads: 8, deep });
      setOrchProgress(null);
      setOrch(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fallo la prospección completa.');
    } finally {
      setOrching(false);
      setOrchProgress(null);
    }
  }

  async function revealDm(company: string) {
    if (revealingFor) return;
    setRevealingFor(company);
    setError(null);
    try {
      const r = await monidReveal(company);
      // Reemplaza los decisionMakers de ESE lead con la versión revelada.
      const people = mapContactOutProfiles((r.people as { profiles?: unknown } | undefined)?.profiles);
      setOrch((prev) => prev && {
        ...prev,
        leads: prev.leads.map((l) => (l.company === company ? { ...l, decisionMakers: people, revealed: true } : l)),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fallo la revelación de emails.');
    } finally {
      setRevealingFor(null);
    }
  }

  async function runSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!biz.trim() || !loc.trim() || searching) return;
    setSearching(true);
    setError(null);
    try {
      const r = await monidSearch(biz.trim(), loc.trim(), 50);
      setPlaces(r.places);
      setSearchCost(r.cost);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fallo la búsqueda.');
    } finally {
      setSearching(false);
    }
  }

  async function runPeople(e: React.FormEvent) {
    e.preventDefault();
    if (searchingPeople) return;
    setSearchingPeople(true);
    setError(null);
    try {
      const titles = personTitles.split(',').map((s) => s.trim()).filter(Boolean);
      const r = await monidPeople({ query: clayQuery.trim() || undefined, personTitles: titles.length ? titles : undefined });
      const clay = mapClayPeople(r.clay);
      const apollo = mapApolloPeople(r.apollo);
      setClayPeople(clay);
      setApolloPeople(apollo);
      if (!clay.length && !apollo.length) {
        setError('Sin resultados de Clay ni Apollo. Prueba otro cargo o búsqueda.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fallo la búsqueda de personas.');
    } finally {
      setSearchingPeople(false);
    }
  }

  async function runHunter(e: React.FormEvent) {
    e.preventDefault();
    if (!emailDomain.trim() || hunting) return;
    setHunting(true);
    setError(null);
    try {
      const s = await monidEnrich({ domain: emailDomain.trim() });
      const list = s.emails ?? (s.email ? [{ email: s.email }] : []);
      setEmails(list);
      if (!list.length) setError(`Sin emails publicados para ${emailDomain.trim()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fallo la búsqueda de emails.');
    } finally {
      setHunting(false);
    }
  }

  async function runFirm(e: React.FormEvent) {
    e.preventDefault();
    if (!firmWebsite.trim() || firming) return;
    setFirming(true);
    setError(null);
    try {
      const r = await monidFirm(firmWebsite.trim());
      setFirmSignals((r.senales as FirmSignals) ?? null);
      if (!r.senales) setError('Sin datos de firma para ese sitio.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fallo el enriquecimiento.');
    } finally {
      setFirming(false);
    }
  }

  async function runDm(e: React.FormEvent) {
    e.preventDefault();
    if (!dmCompany.trim() || dming) return;
    setDming(true);
    setError(null);
    try {
      const r = await monidDecisionMakers(dmCompany.trim());
      const people = mapContactOutProfiles((r.people as { profiles?: unknown } | undefined)?.profiles);
      setDmPeople(people);
      if (!people.length) setError(`Sin decision-makers para ${dmCompany.trim()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fallo la búsqueda de decision-makers.');
    } finally {
      setDming(false);
    }
  }

  return (
    <AppLayout
      title="Buscar clientes"
      subtitle="Dile qué tipo de negocio y en qué ciudad: encontramos empresas reales, sus datos y quién decide."
    >
      {/* Balanza + status (solo dueño de la plataforma) */}
      {owner && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-100 bg-brand-50/50 px-4 py-3">
          <span className="inline-flex items-center gap-2 text-sm text-surface-700">
            <Zap className="h-4 w-4 text-brand-600" />
            Pasarela <span className="font-semibold">Monid</span> activa
          </span>
          <span className="inline-flex items-center gap-1.5 text-sm text-surface-600">
            <Wallet className="h-4 w-4 text-surface-400" />
            {balance ? (
              <>Saldo <span className="font-semibold tabular-nums">{balance.currency} {balance.value.toFixed(2)}</span></>
            ) : (
              <Busy text="leyendo saldo…" />
            )}
          </span>
        </div>
      )}

      {error && (
        <p className="mb-5 flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </p>
      )}

      <div className="space-y-3">
        {/* 0. Orquestación — un solo disparo */}
        <section className="card overflow-hidden border-2 border-brand-200">
          <div className="p-4">
            <div className="mb-2 flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-brand-500 to-brand-700 text-white">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-surface-900">Prospección completa</p>
                <p className="text-xs text-surface-400">Dime qué buscas y la app encuentra los negocios, sus emails, qué tan grandes son y quién decide.</p>
              </div>
            </div>
            <form onSubmit={runOrchestrate} className="flex flex-wrap items-end gap-2">
              <label className="flex-1 min-w-[260px]">
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-surface-400">Qué quieres encontrar</span>
                <input
                  className={inputCls}
                  placeholder={`Dame dentistas en ${exampleCity} que sostengan el ticket de $500/mes`}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                />
              </label>
              <button type="submit" className="btn-primary" disabled={orching}>
                {orching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {orching ? 'Minando…' : 'Encontrar'}
              </button>
            </form>
            <label className="mt-3 flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border border-surface-200 px-3 py-2.5 hover:bg-surface-50">
              <input
                type="checkbox"
                className="mt-0.5 h-5 w-5 rounded border-surface-300 text-brand-600"
                checked={deep}
                onChange={(e) => setDeep(e.target.checked)}
              />
              <span className="text-sm leading-snug">
                <span className="font-medium text-surface-800">Análisis profundo de cada empresa</span>
                <span className="block text-xs text-surface-500">Agrega empleados y año de fundación. Úsalo con empresas grandes o B2B.</span>
                {deep && (
                  <span className="mt-1 flex items-center gap-1 text-xs font-medium text-amber-700">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    Consume unas 5 veces más créditos por búsqueda.
                  </span>
                )}
              </span>
            </label>
            {orching && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-surface-400">
                <Loader2 className="h-3 w-3 animate-spin" />
                {orchProgress ?? 'Procesando…'}
              </p>
            )}
          </div>

          {orch && (
            <div className="border-t border-surface-100 p-4">
              <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                <Pill tone="brand">{orch.intent.niche} · {orch.intent.city}</Pill>
                <Pill tone="gray">{orch.intent.objetivo}</Pill>
                {orch.intent.tipo && (
                  <Pill tone={orch.intent.tipo === 'b2b' ? 'green' : 'amber'}>
                    {orch.intent.tipo === 'b2b' ? 'B2B (Clay/Apollo)' : 'Local (Maps)'}
                  </Pill>
                )}
                <span className="text-surface-500">{orch.matched} de {orch.total} cumplen el objetivo</span>
              </div>
              {orch.leads.length === 0 ? (
                <p className="text-sm text-surface-500">Ningún negocio alcanzó ese nivel. Afloja el filtro o prueba otra ciudad.</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {orch.leads.map((l, i) => (
                    <div key={i} className="rounded-lg border border-surface-100 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-surface-900">{l.company}</p>
                        <NivelBadge nivel={l.nivel} />
                      </div>
                      <p className="mt-0.5 text-xs text-surface-500">
                        {l.empleados != null ? `${l.empleados} empleados` : ''}
                        {l.founded != null ? ` · fundada ${l.founded}` : ''}
                        {l.industry ? ` · ${l.industry}` : ''}
                      </p>
                      {l.email && (
                        <p className="mt-1 flex items-center gap-1 text-xs text-brand-600">
                          <Mail className="h-3 w-3" /> {l.email}
                        </p>
                      )}
                      {l.decisionMakers && l.decisionMakers.length > 0 && (
                        <div className="mt-1.5">
                          <div className="flex flex-wrap gap-1">
                            {l.decisionMakers.slice(0, 3).map((dm, j) => (
                              <Pill key={j} tone="green">
                                {(dm as { full_name?: string }).full_name?.split(' ').slice(0, 2).join(' ') ?? 'Contacto'}
                              </Pill>
                            ))}
                          </div>
                          {(revealingFor === l.company) ? (
                            <span className="mt-1.5 inline-flex items-center gap-1 text-xs text-surface-400">
                              <Loader2 className="h-3 w-3 animate-spin" /> Revelando emails…
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => revealDm(l.company ?? '')}
                              disabled={revealingFor !== null}
                              className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700 disabled:opacity-50"
                            >
                              <Mail className="h-3 w-3" /> Revelar emails (~$0.07/c/u)
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* 1. Apify → Google Maps */}
        <Section icon={Search} title="Buscador local (Google Maps)" killed={owner ? 'Apify mensualidad → pay-per-use' : undefined}>
          <form onSubmit={runSearch} className="flex flex-wrap items-end gap-2">
            <label className="flex-1 min-w-[160px]">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-surface-400">Tipo de negocio</span>
              <input className={inputCls} placeholder="Dentistas, talleres…" value={biz} onChange={(e) => setBiz(e.target.value)} />
            </label>
            <label className="flex-1 min-w-[160px]">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-surface-400">Ubicación</span>
              <input className={inputCls} placeholder={`${exampleCity}, ${country}`} value={loc} onChange={(e) => setLoc(e.target.value)} />
            </label>
            <button type="submit" className="btn-primary" disabled={searching}>
              {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Buscar
            </button>
          </form>
          {searchCost && !searching && (
            <p className="mt-2 text-xs text-surface-500">
              Costó <span className="font-medium">{searchCost.currency} {searchCost.value.toFixed(4)}</span>
            </p>
          )}
          {places.length > 0 && (() => {
            const hasOwnWeb = (p: MonidPlace) => (p.webStatus ? p.webStatus === 'own' : !!p.website);
            const opportunities = places.filter((p) => !hasOwnWeb(p)).length;
            const shown = onlyOpportunities ? places.filter((p) => !hasOwnWeb(p)) : places;
            return (
              <>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm">
                  <p className="text-brand-900">
                    <span className="font-semibold">{opportunities} de {places.length}</span> negocios no tienen web propia.
                    Toca <span className="font-semibold">Ver su web</span> para mostrarle cómo se vería.
                  </p>
                  <label className="flex items-center gap-1.5 text-xs text-brand-800">
                    <input type="checkbox" checked={onlyOpportunities} onChange={(e) => setOnlyOpportunities(e.target.checked)} />
                    Solo sin web
                  </label>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {shown.map((p) => (
                    <div key={p.placeId ?? p.company} className="flex gap-3 rounded-lg border border-surface-100 p-3">
                      {p.image ? (
                        <img src={p.image} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-16 w-16 flex-none rounded-md object-cover" />
                      ) : (
                        <div className="grid h-16 w-16 flex-none place-items-center rounded-md bg-surface-100 text-surface-400"><Globe className="h-5 w-5" /></div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-surface-900">{p.company}</p>
                          {p.rating != null && <Pill tone="amber">★ {p.rating}{p.reviewCount ? ` (${p.reviewCount})` : ''}</Pill>}
                        </div>
                        <p className="truncate text-xs text-surface-500">{p.type ?? p.address}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {hasOwnWeb(p) && p.website ? (
                            <a href={p.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-brand-600 hover:underline">
                              <Globe className="h-3 w-3" /> {p.website.replace(/^https?:\/\//, '').replace(/\/$/, '')} <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : p.webStatus === 'profile' ? (
                            <Pill tone="brand">Solo redes</Pill>
                          ) : (
                            <Pill tone="brand">Sin web</Pill>
                          )}
                          {p.claimed === false && <Pill tone="amber">Ficha de Google sin reclamar</Pill>}
                          {p.reviewCount != null && p.reviewCount < 20 && <Pill tone="gray">Pocas reseñas</Pill>}
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreview({
                            placeId: p.placeId,
                            data: {
                              name: p.company ?? 'Negocio', category: p.type, categories: p.categories, city: p.city ?? loc.split(',')[0],
                              address: p.address, phone: p.phone, rating: p.rating, reviewCount: p.reviewCount, image: p.image,
                              lat: p.lat, lng: p.lng, hours: p.hours, mapsUrl: p.mapsUrl, profileUrl: p.profileUrl,
                              webStatus: p.webStatus ?? (p.website ? 'own' : 'none'),
                            },
                          })}
                          className="mt-2 inline-flex items-center gap-1 rounded-md bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-700"
                        >
                          <Sparkles className="h-3.5 w-3.5" /> Ver su web
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            );
          })()}
        </Section>

        {/* 2/3. Clay + Apollo → personas: herramienta interna (jerga técnica y la
            acción más cara de Monid) → solo el dueño de la plataforma. */}
        {owner && (
          <>
        <Section icon={Users} title="Prospección de personas" killed={owner ? 'Clay $349 · Apollo $49' : undefined}>
          <form onSubmit={runPeople} className="space-y-2">
            <div>
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-surface-400">Query Clay (avanzado)</span>
              <textarea className={cn(inputCls, 'w-full')} rows={2} placeholder='select from people where experiences.any(is_current = true and job_title is_similar_to ("VP Sales"))' value={clayQuery} onChange={(e) => setClayQuery(e.target.value)} />
            </div>
            <div>
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-surface-400">Títulos Apollo (coma-separados)</span>
              <input className={inputCls} placeholder="CEO, Founder, VP Sales" value={personTitles} onChange={(e) => setPersonTitles(e.target.value)} />
            </div>
            <button type="submit" className="btn-primary" disabled={searchingPeople}>
              {searchingPeople ? <Loader2 className="h-4 w-4 animate-spin" /> : <Users className="h-4 w-4" />}
              Buscar personas
            </button>
          </form>

          {(clayPeople.length > 0 || apolloPeople.length > 0) && (
            <div className="mt-4 space-y-4">
              {clayPeople.length > 0 && (
                <div>
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-surface-400">
                    <BadgeCheck className="h-3.5 w-3.5 text-brand-500" /> Clay · {clayPeople.length} perfiles
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {clayPeople.map((p, i) => {
                      const exp = p.matched_experiences?.[0];
                      return (
                        <PersonCard
                          key={`clay-${i}`}
                          name={p.name ?? `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim()}
                          title={exp?.title}
                          company={exp?.company}
                          meta={p.location?.name ? <Pill tone="gray"><MapPin className="h-3 w-3" /> {p.location.name}</Pill> : undefined}
                        />
                      );
                    })}
                  </div>
                </div>
              )}
              {apolloPeople.length > 0 && (
                <div>
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-surface-400">
                    <BadgeCheck className="h-3.5 w-3.5 text-brand-500" /> Apollo · {apolloPeople.length} perfiles
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {apolloPeople.map((p, i) => (
                      <PersonCard
                        key={`apollo-${i}`}
                        name={`${p.first_name ?? ''} ${p.last_name_obfuscated ?? ''}`.trim()}
                        title={p.title}
                        company={p.organization?.name}
                        meta={p.has_email ? <Pill tone="green"><Mail className="h-3 w-3" /> Email</Pill> : undefined}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </Section>
          </>
        )}

        {/* 4. Hunter → emails */}
        <Section icon={Mail} title="Emails de empresa" killed={owner ? 'Hunter.io plan' : undefined}>
          <form onSubmit={runHunter} className="flex flex-wrap items-end gap-2">
            <label className="flex-1 min-w-[200px]">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-surface-400">Dominio</span>
              <input className={inputCls} placeholder="empresa.com" value={emailDomain} onChange={(e) => setEmailDomain(e.target.value)} />
            </label>
            <button type="submit" className="btn-primary" disabled={hunting}>
              {hunting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
              Buscar emails
            </button>
          </form>
          {emails.length > 0 && (
            <div className="mt-3 space-y-2">
              {emails.map((e, i) => <EmailCard key={i} email={e} />)}
            </div>
          )}
        </Section>

        {/* 5. PDL → firma */}
        <Section icon={Building2} title="Enriquecimiento de empresa" killed={owner ? 'PDL · Akta · Clay' : undefined}>
          <form onSubmit={runFirm} className="flex flex-wrap items-end gap-2">
            <label className="flex-1 min-w-[200px]">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-surface-400">Sitio web</span>
              <input className={inputCls} placeholder="https://empresa.com" value={firmWebsite} onChange={(e) => setFirmWebsite(e.target.value)} />
            </label>
            <button type="submit" className="btn-primary" disabled={firming}>
              {firming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Building2 className="h-4 w-4" />}
              Enriquecer
            </button>
          </form>
          {firmSignals && (
            <div className="mt-3 rounded-lg border border-surface-100 p-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Stat icon={Users} label="Empleados" value={firmSignals.empleados != null ? firmSignals.empleados.toLocaleString() : '—'} />
                <Stat icon={CalendarDays} label="Fundada" value={firmSignals.founded != null ? String(firmSignals.founded) : '—'} />
                <Stat icon={Hash} label="Tamaño" value={firmSignals.size ?? '—'} />
                <Stat icon={Briefcase} label="Industria" value={firmSignals.industry ?? '—'} />
                <Stat icon={TrendingUp} label="Funding total" value={firmSignals.totalFunding != null ? `$${(firmSignals.totalFunding / 1e6).toFixed(1)}M` : '—'} />
                <Stat icon={Zap} label="Stage" value={firmSignals.fundingStage ?? '—'} />
              </div>
              {firmSignals.linkedinUrl && (
                <a href={`https://${firmSignals.linkedinUrl.replace(/^https?:\/\//, '')}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-brand-600 hover:underline">
                  <ExternalLink className="h-3 w-3" /> LinkedIn
                </a>
              )}
            </div>
          )}
        </Section>

        {/* 6. ContactOut → decision-makers */}
        <Section icon={Contact} title="Decision-makers" killed={owner ? 'ContactOut' : undefined}>
          <form onSubmit={runDm} className="flex flex-wrap items-end gap-2">
            <label className="flex-1 min-w-[200px]">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-surface-400">Empresa (nombre o dominio)</span>
              <input className={inputCls} placeholder="Stripe" value={dmCompany} onChange={(e) => setDmCompany(e.target.value)} />
            </label>
            <button type="submit" className="btn-primary" disabled={dming}>
              {dming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Contact className="h-4 w-4" />}
              Buscar
            </button>
          </form>
          {dmPeople.length > 0 && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {dmPeople.map((p, i) => <DecisionMakerCard key={i} p={p} />)}
            </div>
          )}
        </Section>
      </div>
    <SitePreviewModal data={preview?.data ?? null} placeId={preview?.placeId ?? null} onClose={() => setPreview(null)} />
    </AppLayout>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Users; label: string; value: string }) {
  return (
    <div>
      <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-surface-400">
        <Icon className="h-3 w-3" /> {label}
      </p>
      <p className="mt-0.5 text-sm font-semibold text-surface-900">{value}</p>
    </div>
  );
}

function NivelBadge({ nivel }: { nivel: string }) {
  if (nivel === 'sostiene') return <Pill tone="green">Sostiene el ticket</Pill>;
  if (nivel === 'probable') return <Pill tone="amber">Probable</Pill>;
  if (nivel === 'no') return <Pill tone="gray">No</Pill>;
  return <Pill tone="gray">Sin datos</Pill>;
}