// ============================================================================
// Supabase Edge Function — monid (V2 — pasarela Monid pay-per-use)
// ----------------------------------------------------------------------------
// Reemplazo INDEPENDIENTE de find-leads/enrich-linkedin (V1 = Apify, plan B
// intacto). Una sola pasarela Monid para BUSCADOR (Google Maps) + ENRIQUECIMIENTO
// (señales de facturación: empleados, antigüedad, emails).
//
// La key de Monid vive server-side (MONID_API_KEY). El navegador NUNCA la ve.
//
// Endpoints (todos verificados en vivo contra api.monid.ai):
//   • empleados   → ploid/linkedin/company        $0.01  (queryParams: { url })
//                   out.data.element.employeeCount
//   • empleados·2 → tikhub/.../get_company_profile $0.012 (queryParams: { url })
//                   out.employees_in_linkedin
//   • emails      → hunterio/email-finder          $0.024 (queryParams: { domain })
//   • buscador    → apify/damilo/google-maps-scraper $0.0045/result (body: query/location)
//   • antigüedad  → indeed/get_company_profile      $0.01  (queryParams: { company })
//                   (campo founded sin confirmar campo exacto — marcar optional)
//
// Monid REST (clave, ver skill "monid"):
//   POST /v1/run  { provider, endpoint, input: { body?, queryParams?, pathParams? } } → { runId }
//   GET  /v1/runs/:id → { status, output, cost }
//   GET  /v1/wallet/balance
//   Auth: Authorization: Bearer <MONID_API_KEY>
//
// Multi-workspace (F1): cada request resuelve su workspace. La key de Monid es
// la de ZerionStudio salvo que el workspace guarde la suya (Vault, kind 'monid').
// Con nuestra key rige el tope mensual del workspace (monid_budget): se valida
// ANTES de cada run y se registra el costo real de cada run en monid_usage.
// El LLM del orquestador usa la key LLM del workspace (la del entorno solo para
// el workspace de plataforma); sin key → heurística.
//
// Deploy:  supabase functions deploy monid --no-verify-jwt --use-api
// Secret:  supabase secrets set MONID_API_KEY=monid_live_xxx
// ============================================================================

import { AsyncLocalStorage } from 'node:async_hooks';
import {
  WorkspaceError, beginSearch, claimSearchTargets, finalizeSearch, finishSearch, loadSearchTargets,
  monidBudget, reserveMonidRun, resolveCaller, resolveKey, serviceClient, settleMonidRun,
  type CallerContext,
} from '../_shared/workspace.ts';
import { BUDGET_EXCEEDED_MESSAGE, estimateRunUsd, runCostUsd } from '../_shared/budget.ts';
import { classifyWeb, cleanCity, countryCode, countryFromLocation, mapMapsRow, toE164, type Place } from '../_shared/places.ts';
import { copyMessages, pickReviews, sanitizeCopy, type SiteCopy } from '../_shared/sitecopy.ts';

const VERSION = '2026-12-03.2-site-content';

// Contexto POR REQUEST (concurrencia segura dentro del mismo isolate).
interface RequestScope {
  apiKey: string;
  llmKey: string;
  ctx: CallerContext;
  admin: ReturnType<typeof serviceClient>;
  /** true = key de ZerionStudio → rige el tope mensual del workspace. */
  enforceCap: boolean;
  llmKeySource: 'workspace' | 'platform' | 'none';
  action: string;
}
const scope = new AsyncLocalStorage<RequestScope>();

class BudgetExceededError extends Error {
  constructor() { super(BUDGET_EXCEEDED_MESSAGE); this.name = 'BudgetExceededError'; }
}

/** Error cuyo mensaje SÍ se muestra al cliente (el resto se registra y se oculta). */
class UserFacingError extends Error {
  constructor(message: string, public readonly status = 400) { super(message); this.name = 'UserFacingError'; }
}

function currentScope(): RequestScope {
  const s = scope.getStore();
  if (!s) throw new Error('monid: llamada fuera de un request');
  return s;
}

const MONID = 'https://api.monid.ai';
// 30s de techo por run individual (no 60s): en orquestación, un run colgado se
// multiplica por N leads y revienta el presupuesto de wall-clock (546) de la
// tier gratuita de Supabase. Menos techo = menos CPU/wall-clock total por corrida.
const RUN_TIMEOUT_MS = 30_000;
const POLL_MS = 1500;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'x-monid-version': VERSION,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

// ---------------------------------------------------------------------------
// Cliente Monid (fetch nativo — Deno)
// ---------------------------------------------------------------------------
interface MonidRunInput {
  provider: string;
  endpoint: string;
  input: {
    body?: unknown;
    queryParams?: Record<string, unknown>;
    pathParams?: Record<string, unknown>;
  };
}

interface MonidRun {
  runId?: string;
  status?: string;
  output?: unknown;
  cost?: { value: number; currency: string };
}

function requireKey(): string {
  const key = currentScope().apiKey;
  if (!key) throw new UserFacingError('La búsqueda de clientes no está configurada todavía.', 503);
  return key;
}

async function monidPost(path: string, body: unknown, attempt = 1): Promise<unknown> {
  const resp = await fetch(`${MONID}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${requireKey()}`,
      'Content-Type': 'application/json',
      'X-Monid-Client': 'zerion-v2',
    },
    body: JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  // 429 = rate limit de Monid (el orquestador dispara ~20 runs en ráfaga).
  // Reintentar con backoff exponencial (1s, 2s, 4s) en vez de morir → 502.
  if (resp.status === 429 && attempt < 4) {
    await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)));
    return monidPost(path, body, attempt + 1);
  }
  if (!resp.ok) {
    const msg = (data as { error?: { message?: string } })?.error?.message
      ?? (data as { message?: string })?.message
      ?? `Monid HTTP ${resp.status}`;
    throw new Error(msg);
  }
  return data;
}

async function monidGet(path: string, attempt = 1): Promise<unknown> {
  const resp = await fetch(`${MONID}${path}`, {
    headers: { Authorization: `Bearer ${requireKey()}` },
  });
  if (resp.status === 429 && attempt < 4) {
    await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)));
    return monidGet(path, attempt + 1);
  }
  return resp.json();
}

/** Fire + poll hasta COMPLETED (o terminal). */
async function monidRun(input: MonidRunInput): Promise<MonidRun> {
  requireKey();
  // Tope mensual: ANTES de gastar se reserva el techo estimado del run de forma
  // atómica en la base (requests en paralelo no pueden pasarse del tope). Al
  // terminar se reemplaza por el costo real; si la función muere a mitad, queda
  // cobrado el estimado (nunca se cobra de menos).
  const sc = currentScope();
  const results = Number((input.input.body as { max_results?: number } | undefined)?.max_results ?? 1);
  const reservation = await reserveMonidRun(sc.admin, sc.ctx, {
    action: sc.action,
    provider: input.provider,
    endpoint: input.endpoint,
    estimateUsd: estimateRunUsd(input.provider, input.endpoint, results),
    enforce: sc.enforceCap,
  });
  if (!reservation) throw new BudgetExceededError();
  const req: Record<string, unknown> = { provider: input.provider, endpoint: input.endpoint };
  if (Object.keys(input.input).length) req.input = input.input;

  let runId: string | undefined;
  try {
    const started = (await monidPost('/v1/run', req)) as { runId?: string };
    runId = started.runId;
  } catch (e) {
    // Monid rechazó el run: no hubo cobro.
    await settleMonidRun(sc.admin, reservation, 0, null, 'void');
    throw e;
  }
  if (!runId) {
    await settleMonidRun(sc.admin, reservation, 0, null, 'void');
    throw new Error('Monid no devolvió runId');
  }

  const deadline = Date.now() + RUN_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const run = (await monidGet(`/v1/runs/${encodeURIComponent(runId)}`)) as MonidRun;
    const terminal = run.status === 'COMPLETED' || run.status === 'FAILED' || run.status === 'BLOCKED';
    if (terminal) await settleMonidRun(sc.admin, reservation, runCostUsd(run.cost), runId, 'final');
    if (run.status === 'COMPLETED') return run;
    if (run.status === 'FAILED' || run.status === 'BLOCKED') {
      throw new Error(`Run Monid ${run.status}`);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  // Timeout: el run puede seguir corriendo y cobrar → la reserva queda con el estimado.
  throw new Error(`Monid run superó los ${RUN_TIMEOUT_MS / 1000}s`);
}

// ---------------------------------------------------------------------------
// BUSCADOR — Google Maps via Monid (V2)
// ---------------------------------------------------------------------------
const MAPS_PROVIDER = 'apify';
const MAPS_ENDPOINT = '/damilo/google-maps-scraper';
const MAX_MAPS_RESULTS = 50;

interface MapsPlace {
  placeId?: string;
  cid?: string;
  title?: string;
  address?: string;
  rating?: number;
  ratingCount?: number;
  type?: string;
  types?: string[];
  website?: string;
  phoneNumber?: string;
}

async function searchMapsMonid(businessType: string, location: string, limit: number): Promise<{ places: Place[]; cost: MonidRun['cost'] | null }> {
  const run = await monidRun({
    provider: MAPS_PROVIDER,
    endpoint: MAPS_ENDPOINT,
    input: {
      body: {
        query: businessType,
        location,
        max_results: Math.min(Math.max(limit, 1), MAX_MAPS_RESULTS),
        language: 'es',
      },
    },
  });

  const raw = Array.isArray(run.output) ? (run.output as MapsPlace[]) : [];
  const places: Place[] = raw
    .filter((p) => p.placeId || p.cid || p.title)
    .slice(0, Math.min(limit, MAX_MAPS_RESULTS))
    .map((p) => ({
      placeId: p.placeId ?? p.cid ?? null,
      company: p.title ?? null,
      address: p.address ?? null,
      city: null,
      rating: typeof p.rating === 'number' ? p.rating : null,
      reviewCount: typeof p.ratingCount === 'number' ? p.ratingCount : null,
      type: p.type ?? (Array.isArray(p.types) ? p.types[0] : null) ?? null,
      categories: Array.isArray(p.types) ? p.types : p.type ? [p.type] : [],
      ...classifyWeb(p.website),
      phone: p.phoneNumber ?? null,
      claimed: null, image: null, photos: null, lat: null, lng: null, hours: null, mapsUrl: null,
    }))
    .filter((p) => p.placeId && p.company);

  return { places, cost: run.cost ?? null };
}

// ---------------------------------------------------------------------------
// BUSCADOR principal — Google Maps vía Treg (DataForSEO, ~$0.002 por ~100
// negocios, 7-20 s). Monid queda de respaldo si Treg falla o no está configurado.
// ---------------------------------------------------------------------------
const TREG_TOKEN = Deno.env.get('TREG_TOKEN') ?? '';
const TREG_MAPS_TOOL = 'treg.google.serp.maps';
const TREG_MAX_COST_USD = 0.02;
const TREG_TIMEOUT_MS = 45_000;

/**
 * Llamada a una herramienta de Treg con reserva de presupuesto. Es NUESTRA key:
 * rige el tope del workspace aunque tenga key propia de Monid.
 * null = Treg no respondió con datos (el llamador decide el respaldo).
 */
async function tregCall(tool: string, body: unknown, maxCostUsd: number, extraHeaders: Record<string, string> = {}): Promise<{ output: Record<string, unknown>; costUsd: number } | null> {
  if (!TREG_TOKEN) return null;
  const sc = currentScope();
  const reservation = await reserveMonidRun(sc.admin, sc.ctx, {
    action: sc.action, provider: 'treg', endpoint: tool,
    estimateUsd: estimateRunUsd('treg', tool), enforce: true,
  });
  if (!reservation) throw new BudgetExceededError();
  let resp: Response;
  try {
    resp = await fetch(`https://treg.to/call/${tool}`, {
      method: 'POST',
      headers: { 'X-Treg-Token': TREG_TOKEN, 'X-Treg-Route-Max-Cost': String(maxCostUsd), 'Content-Type': 'application/json', ...extraHeaders },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TREG_TIMEOUT_MS),
    });
  } catch (e) {
    // Timeout/red: puede haber cobrado → la reserva queda con el estimado.
    console.error('[monid] treg sin respuesta', tool, String(e));
    return null;
  }
  const costUsd = Number(resp.headers.get('X-Treg-Cost-Micro') ?? 0) / 1_000_000;
  const json = await resp.json().catch(() => null) as { output?: Record<string, unknown> } | null;
  // Treg no cobra llamadas fallidas (4xx/5xx).
  await settleMonidRun(sc.admin, reservation, resp.ok ? costUsd : 0, resp.headers.get('X-Treg-Call-Id'), resp.ok ? 'final' : 'void');
  if (!resp.ok || !json?.output) {
    console.error('[monid] treg falló', tool, resp.status, resp.headers.get('X-Treg-Error') ?? '');
    return null;
  }
  return { output: json.output, costUsd };
}

async function searchMapsTreg(businessType: string, location: string, limit: number) {
  // País de la ciudad buscada (Medellín → co); si no se reconoce, el del workspace.
  const country = countryFromLocation(location) ?? countryCode(currentScope().ctx.country);
  // DataForSEO: ~100 negocios con foto, nota y categoría por $0.002. Sin
  // preferencia, Treg a veces cae en SerpApi ($0.015, 20 resultados).
  const r = await tregCall(TREG_MAPS_TOOL, {
    q: `${businessType} en ${location}`, country, language: 'es',
  }, TREG_MAX_COST_USD, { 'X-Treg-Route-Prefer': 'dataforseo' });
  if (!r || !Array.isArray(r.output.places)) return null;
  const fallbackCity = cleanCity(location.split(',')[0]?.trim() || null);
  const places = (r.output.places as Record<string, unknown>[])
    .map(mapMapsRow)
    .map((p) => ({ ...p, phone: toE164(p.phone, country), city: p.city ?? fallbackCity }))
    .filter((p) => p.placeId && p.company)
    .slice(0, Math.max(1, limit));
  return { places, cost: { value: r.costUsd, currency: 'USD' } };
}

// ---------------------------------------------------------------------------
// WEB PERSONALIZADA — reseñas reales (Treg) + textos a medida (IA).
// IA incluida: key LLM del workspace o, si no tiene, la de ZerionStudio con su
// tope de gasto. Si algo falla, el front se queda con la plantilla del nicho.
// ---------------------------------------------------------------------------
const TREG_REVIEWS_TOOL = 'treg.google.maps.reviews';

async function siteContent(input: { placeId: string; name: string; category: string; city: string; nicheLabel: string; rating: number | null; reviewCount: number | null }) {
  const sc = currentScope();
  const rv = await tregCall(TREG_REVIEWS_TOOL, { place_id: input.placeId, limit: 20 }, 0.01);
  const reviews = pickReviews(Array.isArray(rv?.output.reviews) ? (rv!.output.reviews as unknown[]) : []);

  const llmKey = sc.llmKey || (Deno.env.get('OPENROUTER_API_KEY') ?? '');
  const ownLlm = !!sc.llmKey && sc.llmKeySource === 'workspace';
  let copy: SiteCopy | null = null;
  // Diagnóstico sin datos sensibles: 'ok' | 'no_key' | 'http_<status>' | 'invalid' | 'timeout'.
  let copyStatus = llmKey ? 'pending' : 'no_key';
  if (llmKey) {
    const reservation = await reserveMonidRun(sc.admin, sc.ctx, {
      action: sc.action, provider: 'openrouter', endpoint: 'chat/completions',
      estimateUsd: estimateRunUsd('openrouter', 'chat/completions'), enforce: !ownLlm,
    });
    if (!reservation) throw new BudgetExceededError();
    let costUsd = 0;
    let ok = false;
    try {
      const resp = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${llmKey}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({
          model: SITE_COPY_MODEL,
          max_tokens: 900,
          temperature: 0.6,
          reasoning: { enabled: false },
          usage: { include: true },
          response_format: { type: 'json_object' },
          messages: copyMessages({ ...input, reviews }),
        }),
      });
      const data = await resp.json().catch(() => null) as { choices?: Array<{ message?: { content?: string } }>; usage?: { cost?: number } } | null;
      ok = resp.ok;
      costUsd = Number(data?.usage?.cost ?? 0);
      if (resp.ok) {
        copy = sanitizeCopy(data?.choices?.[0]?.message?.content ?? '');
        copyStatus = copy ? 'ok' : 'invalid';
      } else {
        copyStatus = `http_${resp.status}`;
        console.error('[monid] site-content LLM', resp.status);
      }
    } catch (e) {
      copyStatus = 'timeout';
      console.error('[monid] site-content LLM sin respuesta', String(e));
    } finally {
      // Con key propia no gastamos nuestro presupuesto: se registra en 0.
      await settleMonidRun(sc.admin, reservation, ownLlm ? 0 : ok ? (costUsd || estimateRunUsd('openrouter', 'chat/completions')) : 0, null, ok ? 'final' : 'void');
    }
  }
  return { reviews, copy, copyStatus };
}

async function searchMaps(businessType: string, location: string, limit: number) {
  const viaTreg = await searchMapsTreg(businessType, location, limit);
  if (viaTreg) return { ...viaTreg, provider: 'treg' as const };
  const viaMonid = await searchMapsMonid(businessType, location, limit);
  const country = countryFromLocation(location) ?? countryCode(currentScope().ctx.country);
  const places = viaMonid.places.map((p) => ({ ...p, phone: toE164(p.phone, country) }));
  return { ...viaMonid, places, provider: 'monid' as const };
}

// ---------------------------------------------------------------------------
// ENRIQUECIMIENTO — señales de facturación del Minero via Monid (V2)
// ---------------------------------------------------------------------------

interface PloidCompany {
  data?: {
    element?: {
      name?: string;
      employeeCount?: number;
      companyType?: string;
      industries?: Array<{ name?: string }>;
      locations?: Array<{ city?: string; country?: string }>;
      website?: string;
      linkedinUrl?: string;
    };
  };
}

interface TikhubCompany {
  name?: string;
  employees_in_linkedin?: number;
  company_size?: string;
  headquarters?: string;
}

interface CrunchbaseOrg {
  data?: {
    properties?: {
      num_employees_enum?: string;
      status?: string;
      short_description?: string;
    };
    preview_properties?: {
      founded_on?: { is_present?: boolean };
    };
  };
}

async function enrichCompany(opts: {
  linkedinUrl?: string;
  domain?: string;
}): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};

  // 1) empleados + firmographics desde LinkedIn (ploid → employeeCount).
  if (opts.linkedinUrl && /linkedin\.com\/company\//i.test(opts.linkedinUrl)) {
    try {
      const run = await monidRun({
        provider: 'ploid',
        endpoint: '/linkedin/company',
        input: { queryParams: { url: opts.linkedinUrl } },
      });
      const el = (run.output as PloidCompany)?.data?.element;
      if (el) {
        if (typeof el.employeeCount === 'number') out.empleados = el.employeeCount;
        if (el.companyType) out.companyType = el.companyType;
        const ind = el.industries?.map((i) => i.name).filter(Boolean);
        if (ind?.length) out.industry = ind[0];
        const loc = el.locations?.[0];
        if (loc) out.headquarters = [loc.city, loc.country].filter(Boolean).join(', ') || null;
        if (el.website) out.website = el.website;
      }
    } catch {
      // Fallback: tikhub devuelve employees_in_linkedin (número directo).
      try {
        const run2 = await monidRun({
          provider: 'tikhub',
          endpoint: '/api/v1/linkedin/web_v2/get_company_profile',
          input: { queryParams: { url: opts.linkedinUrl } },
        });
        const el2 = run2.output as TikhubCompany;
        if (typeof el2?.employees_in_linkedin === 'number') out.empleados = el2.employees_in_linkedin;
        if (el2?.company_size) out.size = el2.company_size;
        if (el2?.headquarters) out.headquarters = el2.headquarters;
      } catch (e2) {
        out.linkedinError = String(e2);
      }
    }
  }

  // 2) emails (Hunter domain-search) si hay dominio — Body, no queryParams.
  //    domain-search lista TODOS los emails publicados del dominio (mejor que
  //    email-finder, que exige full_name de una persona concreta).
  if (opts.domain) {
    try {
      const run = await monidRun({
        provider: 'hunterio',
        endpoint: '/domain-search',
        input: { body: { domain: opts.domain, limit: 5 } },
      });
      const data = (run.output as { data?: { emails?: Array<{ value?: string; type?: string; confidence?: number; first_name?: string; last_name?: string; position?: string }> } })?.data;
      const emails = data?.emails ?? [];
      if (emails.length) {
        // El email primario = el primero personal (o el primero, si no hay).
        const prim = emails.find((e) => e.type === 'personal') ?? emails[0];
        if (prim?.value) out.email = prim.value;
        out.emails = emails.map((e) => ({ email: e.value, type: e.type, confidence: e.confidence, position: e.position }));
      }
    } catch (e) {
      out.emailError = String(e);
    }
  }

  // 3) antigüedad + firmographics (Crunchbase) — proxy: si la org existe con
  //    founded_on presente + num_employees_enum, es "establecida" (≥3 años).
  //    NO da el año exacto (el campo founded_on llega solo como is_present).
  //    Se marca antiguedad=3 (tramo mínimo de ptsAntiguedad = 15) solo cuando
  //    hay evidencia real en Crunchbase — nunca inventamos un año.
  const slug = companySlugFrom(opts.domain, opts.linkedinUrl);
  if (slug) {
    try {
      const run = await monidRun({
        provider: 'crunchbase',
        endpoint: '/get_organization_profile',
        input: { queryParams: { slug } },
      });
      const props = (run.output as CrunchbaseOrg)?.data?.properties;
      const foundedPresent = (run.output as CrunchbaseOrg)?.data?.preview_properties?.founded_on?.is_present === true;
      const hasEmployees = typeof props?.num_employees_enum === 'string' && props.num_employees_enum.startsWith('c_');
      // Solo marcamos "establecida" si Crunchbase conoce la org Y reporta fundación.
      if (props && foundedPresent) {
        out.antiguedad = 3; // proxy conservador: mínimo tramo (≥3 años)
        out.antiguedadProxy = true; // marca explícita: es heurística, no año real
      }
      if (hasEmployees) out.crunchbaseEmployees = props?.num_employees_enum;
      if (props?.status) out.status = props.status;
      if (props?.short_description) out.description = props.short_description;
    } catch (e) {
      // Crunchbase es best-effort: un 404 (slug no existe) no tumba el resto.
      out.crunchbaseError = String(e);
    }
  }

  return out;
}

// ---------------------------------------------------------------------------
// PERSONAS — search de prospects (Clay query-mode / Apollo search). Mata Clay
// y Apollo: busca personas por título, seniority, empresa, tamaño de empresa.
// ---------------------------------------------------------------------------
interface PeopleSearchOptions {
  query?: string; // Clay advanced query (select from people where ...)
  personTitles?: string[]; // Apollo person_titles[]
  keywords?: string; // Apollo q_keywords
  companyDomain?: string; // Apollo q_organization_domains_list[]
  limit?: number;
}

async function searchPeople(opts: PeopleSearchOptions): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  // Clay (query-mode → run): 2 pasos. Crear search (gratis) → paginar resultados.
  if (opts.query) {
    try {
      const create = await monidRun({
        provider: 'clay',
        endpoint: '/search/query-mode',
        input: { body: { query: opts.query } },
      });
      const searchId = (create.output as { search_id?: string })?.search_id;
      if (searchId) {
        const page = await monidRun({
          provider: 'clay',
          endpoint: '/search/query-mode/run',
          input: { body: { search_id: searchId, limit: opts.limit ?? 25 } },
        });
        out.clay = page.output;
        if (page.cost) out.clayCost = page.cost;
      } else {
        out.clay = create.output;
      }
    } catch (e) {
      out.clayError = String(e);
    }
  }
  // Apollo (api_search): cuando hay títulos o keywords.
  if (opts.personTitles?.length || opts.keywords) {
    try {
      const q: Record<string, unknown> = {};
      if (opts.personTitles?.length) q['person_titles[]'] = opts.personTitles;
      if (opts.keywords) q.keywords = opts.keywords;
      if (opts.companyDomain) q['q_organization_domains_list[]'] = [opts.companyDomain];
      const run = await monidRun({
        provider: 'apollo',
        endpoint: '/mixed_people/api_search',
        input: { queryParams: q },
      });
      out.apollo = run.output;
      if (run.cost) out.apolloCost = run.cost;
    } catch (e) {
      out.apolloError = String(e);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// FIRMA — enriquecimiento completo de empresa (PDL). Mata Clay/Apollo/Akta:
// firmographics, funding, empleados, tech stack, socials en una llamada.
// PDL ES LA FUENTE DE `founded` (año exacto) → antigüedad real del Minero.
// ---------------------------------------------------------------------------
interface PdlCompany {
  status?: number;
  name?: string;
  employee_count?: number;
  founded?: number;
  size?: string;
  industry?: string;
  linkedin_url?: string;
  website?: string;
  total_funding_raised?: number;
  latest_funding_stage?: string;
  summary?: string;
}

async function enrichFirm(website: string): Promise<Record<string, unknown>> {
  const run = await monidRun({
    provider: 'pdl',
    endpoint: '/v5/company/enrich',
    input: { body: { website, min_likelihood: 1 } },
  });
  const p = run.output as PdlCompany;
  // Normalizar a las señales del Minero (mismo vocabulario que enrichCompany).
  const derived: Record<string, unknown> = {};
  if (typeof p.employee_count === 'number') derived.empleados = p.employee_count;
  if (typeof p.founded === 'number') {
    derived.founded = p.founded;
    derived.antiguedad = Math.max(0, new Date().getFullYear() - p.founded);
  }
  if (p.size) derived.size = p.size;
  if (p.industry) derived.industry = p.industry;
  if (p.linkedin_url) derived.linkedinUrl = p.linkedin_url;
  if (typeof p.total_funding_raised === 'number') derived.totalFunding = p.total_funding_raised;
  if (p.latest_funding_stage) derived.fundingStage = p.latest_funding_stage;

  return { pdl: run.output, senales: derived, cost: run.cost ?? null };
}

// ---------------------------------------------------------------------------
// DECISION-MAKERS — leadership de una empresa (ContactOut). Mata ContactOut.
// Input real: GET con queryParams { linkedin_url | domain | name, reveal_info }.
// ---------------------------------------------------------------------------
async function decisionMakers(companyRef: string, reveal = true): Promise<Record<string, unknown>> {
  const q: Record<string, unknown> = { reveal_info: reveal };
  // Detectar qué identificador es: linkedin_url / domain / name.
  if (/^https?:\/\//i.test(companyRef) && /linkedin\.com\/company\//i.test(companyRef)) {
    q.linkedin_url = companyRef;
  } else if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(companyRef)) {
    q.domain = companyRef;
  } else {
    q.name = companyRef;
  }
  const run = await monidRun({
    provider: 'contactout',
    endpoint: '/v1/people/decision-makers/work-email',
    input: { queryParams: q },
  });
  return { people: run.output, cost: run.cost ?? null };
}

/** Deriva un slug de Crunchbase desde el dominio o la URL de LinkedIn (best-effort). */
function companySlugFrom(domain?: string, linkedinUrl?: string): string | null {
  if (domain) {
    const host = domain.replace(/^www\./, '').replace(/\.com$|\.org$|\.net$|\.io$|\.co$|\.ec$|\.mx$|\.es$/i, '');
    const slug = host.split('.')[0]?.toLowerCase();
    if (slug) return slug;
  }
  if (linkedinUrl) {
    const m = linkedinUrl.match(/linkedin\.com\/company\/([^/?#]+)/i);
    const slug = m?.[1]?.toLowerCase();
    if (slug) return slug;
  }
  return null;
}

// ============================================================================
// ORCHESTRATE — un solo disparo que decide la cadena de tools.
// "dame dentistas en Quito que sostengan el ticket" →
//   parse (LLM) → Maps → emails → firma → score → decision-makers.
// ============================================================================

const OR_MODEL = Deno.env.get('ORCHESTRATE_MODEL') ?? 'deepseek/deepseek-v4-flash-0731';
const SITE_COPY_MODEL = Deno.env.get('SITE_COPY_MODEL') ?? OR_MODEL;
const OPENROUTER_BASE_URL = (Deno.env.get('OPENROUTER_BASE_URL') ?? 'https://openrouter.ai/api/v1').replace(/\/+$/, '');

/** Parseo de intención → { niche, city, objetivo, tipo }. LLM SOLO hace esto. */
interface Intent {
  niche: string;
  city: string;
  /** 'sostiene' | 'probable' | 'todos' — a qué nivel de facturación apuntar. */
  objetivo: string;
  /** 'local' (negocio físico B2C → Maps) | 'b2b' (empresa → Clay/Apollo). */
  tipo: 'local' | 'b2b';
}

// Keywords que marcan una intención B2B (empresa/servicio profesional) vs un
// negocio local B2C (dentista, taller, restaurante…).
const B2B_KEYWORDS = /software|tecnolog|tech\b|saas|\bit\b|desarrollo|consultor|consulting|agencia|marketing|publicidad|advertising|branding|diseño|fintech|startup|digital|legal|abogad|contab|auditor|ingenier|arquitect|logíst|ecommerce|e-commerce|telecom|seguros|inmobiliar/i;

/** Mapea el niche a buckets de industria válidos de Clay (companies). */
function pickIndustryBuckets(niche: string): string[] {
  const n = niche.toLowerCase();
  const buckets: string[] = [];
  if (/software|tecnolog|tech\b|saas|\bit\b|desarrollo|ingenier|programac|web|app\b|cloud/.test(n)) {
    buckets.push('Software Development', 'IT Services and IT Consulting', 'Technology, Information and Internet');
  }
  if (/consultor|consulting|asesor|estrateg/.test(n)) buckets.push('Business Consulting and Services');
  if (/marketing|publicidad|agencia|advertising|branding|diseño|creativ/.test(n)) {
    buckets.push('Advertising Services', 'Marketing Services');
  }
  if (/fintech|financier|banco|inversi|contab|auditor|seguro/.test(n)) buckets.push('Financial Services');
  if (/legal|abogad|bufete|firma legal/.test(n)) buckets.push('Legal Services');
  if (/salud|med|clinic|hospital|dental|farma/.test(n)) buckets.push('Hospitals and Health Care');
  if (buckets.length === 0) buckets.push('Software Development', 'IT Services and IT Consulting');
  return [...new Set(buckets)];
}

/** Heurística determinística (paridad con src/lib/monidMapping.ts). SIEMPRE
 *  disponible — es el piso mínimo cuando el LLM no está o falla. */
function fallbackIntent(text: string): Intent {
  const cityMatch = text.match(
    /\ben\s+([a-záéíóúñA-ZÁÉÍÓÚÑ][a-záéíóúñA-ZÁÉÍÓÚÑ]*(?:\s+[a-záéíóúñA-ZÁÉÍÓÚÑ]+)*?)(?=\s+que\b|\s+sostien|\s+probable\b|\s+todos\b|\s+y\b|$)/i,
  );
  const city = cityMatch?.[1] ?? '';
  const objetivo: Intent['objetivo'] = /sostien|sosten|sosteng|establecid|factur|plata|grande/i.test(text)
    ? 'sostiene'
    : /probable|quiz|tal vez|medio/i.test(text)
      ? 'probable'
      : 'todos';
  let niche = text;
  if (cityMatch) niche = text.slice(0, cityMatch.index).trim();
  niche = niche.replace(/^(dame|busca|quiero|necesito|encontr|empresas?)\w*\s+de\s+/i, '').replace(/^(dame|busca|quiero|necesito|encontr)\w*\s+/i, '').trim();
  const tipo: Intent['tipo'] = B2B_KEYWORDS.test(text) ? 'b2b' : 'local';
  return { niche: niche || 'negocio', city, objetivo, tipo };
}

async function parseIntent(text: string): Promise<Intent> {
  // Sin LLM → heurística pura.
  // Key LLM del workspace (o la de plataforma); sin key → heurística pura.
  const llmKey = currentScope().llmKey;
  if (!llmKey) return fallbackIntent(text);
  try {
    const resp = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${llmKey}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({
        model: OR_MODEL,
        max_tokens: 120,
        temperature: 0.2,
        reasoning: { enabled: false },
        messages: [
          {
            role: 'system',
            content: 'Extrae de la frase 4 campos para prospección y responde SOLO el JSON: {"niche":"tipo de negocio","city":"ciudad","objetivo":"sostiene|probable|todos","tipo":"local|b2b"}. city es la ciudad o vacía. tipo es "b2b" si es una empresa/servicio profesional (software, consultoría, agencia, tecnología, fintech), "local" si es un negocio físico de barrio (dentista, taller, restaurante). objetivo "sostiene" si pide grandes/establecidos, "probable" si medianos, "todos" si no filtra. niche en español sin artículos ni verbos.',
          },
          { role: 'user', content: text },
        ],
      }),
    });
    if (!resp.ok) throw new Error(`OpenRouter HTTP ${resp.status}`);
    const data = await resp.json() as { choices?: Array<{ message?: { content?: string } }> };
    const raw = data.choices?.[0]?.message?.content ?? '{}';
    const parsed = JSON.parse(raw) as Partial<Intent>;
    const city = String(parsed.city ?? '').trim();
    const objetivo = ['sostiene', 'probable', 'todos'].includes(String(parsed.objetivo)) ? String(parsed.objetivo) as Intent['objetivo'] : 'todos';
    const niche = String(parsed.niche ?? '').trim() || fallbackIntent(text).niche;
    const tipo: Intent['tipo'] = (String(parsed.tipo) === 'b2b' || String(parsed.tipo) === 'local')
      ? String(parsed.tipo) as Intent['tipo']
      : fallbackIntent(text).tipo;
    // Si el LLM no detectó ciudad, reforzar con la heurística (jamás seguir sin ciudad).
    return { niche, city: city || fallbackIntent(text).city, objetivo, tipo };
  } catch {
    // Cualquier fallo del LLM → heurística (mismo resultado que el módulo puro).
    return fallbackIntent(text);
  }
}

/** Replica la lógica de src/lib/facturacion.ts (paridad) + reseñas (señal de
 *  Maps, decisión sep 2026: los negocios locales NO están en PDL, así que las
 *  reseñas de Google son proxy válido de facturación). Score 0-100 o null. */
function scoreFacturacion(s: { empleados?: number; antiguedad?: number; founded?: number; resenas?: number }): number | null {
  const parts: number[] = [];
  if (typeof s.empleados === 'number') {
    const n = s.empleados;
    parts.push(n >= 20 ? 100 : n >= 10 ? 80 : n >= 5 ? 60 : n >= 3 ? 40 : n >= 1 ? 20 : 0);
  }
  const antig = s.antiguedad ?? (s.founded != null ? new Date().getFullYear() - s.founded : undefined);
  if (typeof antig === 'number') {
    parts.push(antig >= 21 ? 80 : antig >= 11 ? 60 : antig >= 3 ? 40 : 15);
  }
  // reseñas de Google Maps (ptsResenas de facturacion.ts): proxy de volumen de negocio.
  if (typeof s.resenas === 'number') {
    const n = s.resenas;
    parts.push(n >= 500 ? 95 : n >= 200 ? 80 : n >= 50 ? 65 : n >= 10 ? 40 : 15);
  }
  if (parts.length === 0) return null;
  return Math.round(parts.reduce((a, b) => a + b, 0) / parts.length);
}

function nivelOf(score: number | null): 'sostiene' | 'probable' | 'no' | 'sin-datos' {
  if (score === null) return 'sin-datos';
  if (score >= 70) return 'sostiene';
  if (score >= 40) return 'probable';
  return 'no';
}

interface LeadRow {
  company: string | null;
  website: string | null;
  phone: string | null;
  rating: number | null;
  reviewCount: number | null;
  empleados: unknown;
  founded: unknown;
  antiguedad: unknown;
  size: unknown;
  industry: unknown;
  totalFunding: unknown;
  email: unknown;
  emails: Record<string, unknown>[];
  nivel: 'sostiene' | 'probable' | 'no' | 'sin-datos';
  score: number | null;
  decisionMakers?: Record<string, unknown>[];
}

interface ClayCompany {
  clay_company_id?: number;
  name?: string;
  domain?: string;
  industry?: string;
  size?: string;
  type?: string;
  location?: string;
  country?: string;
  linkedin_url?: string;
  description?: string;
}

/** Descubre empresas B2B con Clay (`select from companies where industry in ...`).
 *  Clay NO filtra bien por ciudad → filtramos por subcadena en location/country
 *  del lado nuestro. Si la ciudad deja todo afuera (cobertura LatAm débil),
 *  devolvemos el top global para no quedar en vacío. */
async function searchCompaniesB2B(niche: string, city: string, limit: number) {
  const buckets = pickIndustryBuckets(niche);
  const inClause = buckets.map((b) => `"${b}"`).join(', ');
  const query = `select from companies where industry in (${inClause})`;

  const create = await monidRun({
    provider: 'clay',
    endpoint: '/search/query-mode',
    input: { body: { query } },
  });
  const searchId = (create.output as { search_id?: string })?.search_id;
  if (!searchId) return { companies: [], all: 0, matched: 0 };

  const page = await monidRun({
    provider: 'clay',
    endpoint: '/search/query-mode/run',
    input: { body: { search_id: searchId, limit: Math.min(limit * 3, 25) } },
  });
  const raw = ((page.output as { data?: ClayCompany[] })?.data ?? []).filter((c) => c.domain && c.name);

  const cityLower = city.toLowerCase().trim();
  const matched = cityLower
    ? raw.filter((c) => {
        const loc = `${c.location ?? ''} ${c.country ?? ''}`.toLowerCase();
        return loc.includes(cityLower);
      })
    : raw;

  // La ciudad es preferencia, no un filtro excluyente: si Clay no tiene cobertura
  // de esa ciudad, devolvemos el top global en vez de nada (y el front lo muestra).
  const companies = matched.length ? matched : raw;
  return { companies: companies.slice(0, limit), all: raw.length, matched: matched.length };
}

/** Un lead descubierto, ANTES de enriquecer. */
interface Target {
  name: string | null;
  website: string | null;
  domain: string | null;
  rating: number | null;
  reviewCount: number | null;
  phone: string | null;
  industry: string | null;
  size: string | null;
}

/** Clave estable de un target (dominio o nombre): liga enrich-batch/finalize a
 *  lo que el SERVIDOR descubrió en orchestrate (el cliente no puede inventar). */
function targetKey(t: { domain?: string | null; name?: string | null; website?: string | null; company?: string | null }): string {
  const rawDomain = t.domain || t.website;
  const domain = rawDomain ? domainOnly(rawDomain) : null;
  return String(domain || t.name || t.company || '').trim().toLowerCase();
}

/** FASE 1 — descubrimiento (rápido, ~10s): Maps para B2C, Clay para B2B.
 *  Devuelve targets SIN enriquecer. Cabe holgado en el límite de edge function. */
async function discoverTargets(intent: Intent, maxLeads: number): Promise<Target[]> {
  if (intent.tipo === 'b2b') {
    const r = await searchCompaniesB2B(intent.niche, intent.city, maxLeads);
    return r.companies.map((c) => ({
      name: c.name ?? null,
      website: c.domain ? `https://${c.domain}` : null,
      domain: c.domain ?? null,
      rating: null, reviewCount: null, phone: null,
      industry: c.industry ?? null, size: c.size ?? null,
    }));
  }
  const maps = await searchMaps(intent.niche, intent.city, maxLeads);
  return maps.places.map((p) => ({
    name: p.company,
    website: p.website,
    domain: p.website ? domainOnly(p.website) : null,
    rating: p.rating, reviewCount: p.reviewCount, phone: p.phone,
    industry: p.type ?? null, size: null,
  }));
}

/** FASE 2 — enriquecer UN target (Hunter emails + score; PDL solo si `deep`).
 *  PDL ($0,10/empresa) fue el 78% del costo en prod y casi no tiene negocios
 *  locales: queda OPCIONAL ("análisis profundo"), apagado por defecto. */
async function enrichTarget(d: Target, deep = false): Promise<LeadRow> {
  const domain = d.domain;
  let senales: Record<string, unknown> = {};
  let emails: Record<string, unknown>[] = [];
  if (domain) {
    if (deep) {
      try { const firm = await enrichFirm(domain); senales = (firm.senales as Record<string, unknown>) ?? {}; } catch { /* firma falla → sigue */ }
    }
    try { const enr = await enrichCompany({ domain }); emails = (enr.emails as Record<string, unknown>[]) ?? []; } catch { /* emails fallan → sigue */ }
  }
  const score = scoreFacturacion({ ...(senales as { empleados?: number; antiguedad?: number; founded?: number }), resenas: d.reviewCount ?? undefined });
  const nivel = nivelOf(score);
  return {
    company: d.name, website: d.website, phone: d.phone, rating: d.rating, reviewCount: d.reviewCount,
    empleados: senales.empleados ?? null, founded: senales.founded ?? null, antiguedad: senales.antiguedad ?? null,
    size: senales.size ?? d.size ?? null, industry: senales.industry ?? d.industry ?? null,
    totalFunding: senales.totalFunding ?? null,
    email: emails[0]?.email ?? senales.email ?? null, emails, nivel, score,
  };
}

/** Enriquecer un LOTE chico (≤3) con throttle. Una llamada = un lote < 15s. */
async function enrichBatch(targets: Target[], deep = false): Promise<LeadRow[]> {
  const leads: LeadRow[] = [];
  for (const t of targets) {
    try { leads.push(await enrichTarget(t, deep)); } catch { /* un lead que falla no tumba el lote */ }
    if (targets.length > 1) await new Promise((r) => setTimeout(r, 400));
  }
  return leads;
}

/** FASE 3 — decision-makers para los que sostienen + filtro por objetivo. Rápido. */
async function finalizeOrch(leads: LeadRow[], intent: Intent) {
  const sostienen = leads.filter((l) => l.nivel === 'sostiene').slice(0, 2);
  for (const l of sostienen) {
    const ref = l.website ?? l.company;
    try {
      const r = await decisionMakers(String(ref), false); // sin reveal → más barato
      const raw = (r.people as { profiles?: Record<string, unknown> })?.profiles ?? {};
      const people = Array.isArray(raw) ? raw : Object.values(raw);
      l.decisionMakers = people.slice(0, 3);
    } catch { l.decisionMakers = []; }
  }
  const filtered = intent.objetivo === 'todos'
    ? leads
    : leads.filter((l) => l.nivel === intent.objetivo || (intent.objetivo === 'probable' && l.nivel === 'sostiene'));
  return { total: leads.length, matched: filtered.length, leads: filtered };
}

function domainOnly(url: string): string | null {
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, '');
  } catch { return null; }
}

// ---------------------------------------------------------------------------
// Acciones sueltas (una empresa / una búsqueda de personas)
// ---------------------------------------------------------------------------
type Validated<T> = { value: T } | { error: string };
interface SingleAction<T> {
  countsAsSearch: boolean;
  validate(body: Record<string, unknown>): Validated<T>;
  run(input: T): Promise<Record<string, unknown>>;
}
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
// deno-lint-ignore no-explicit-any -- tabla heterogénea; cada entrada tipa su input
const SINGLE_ACTIONS: Record<string, SingleAction<any>> = {
  enrich: {
    countsAsSearch: false,
    validate: (b) => {
      const linkedinUrl = str(b.linkedinUrl) || undefined;
      const domain = str(b.domain) || undefined;
      return linkedinUrl || domain ? { value: { linkedinUrl, domain } } : { error: 'Proporciona linkedinUrl o domain' };
    },
    run: async (i: { linkedinUrl?: string; domain?: string }) => ({ signals: await enrichCompany(i) }),
  },
  people: {
    countsAsSearch: true,
    validate: (b) => {
      const query = str(b.query) || undefined;
      const personTitles = Array.isArray(b.personTitles)
        ? (b.personTitles as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 10)
        : [];
      const keywords = str(b.keywords) || undefined;
      const companyDomain = str(b.companyDomain) || undefined;
      if (!query && !personTitles.length && !keywords) {
        return { error: 'Proporciona query (Clay) o personTitles/keywords (Apollo)' };
      }
      return { value: { query, personTitles, keywords, companyDomain } };
    },
    run: (i: PeopleSearchOptions) => searchPeople(i),
  },
  firma: {
    countsAsSearch: false,
    validate: (b) => (str(b.website) ? { value: str(b.website) } : { error: 'Proporciona website' }),
    run: (website: string) => enrichFirm(website),
  },
  'decision-makers': {
    countsAsSearch: false,
    validate: (b) => (str(b.company)
      ? { value: { company: str(b.company), reveal: b.reveal !== false } }
      : { error: 'Proporciona company (nombre o dominio)' }),
    run: (i: { company: string; reveal: boolean }) => decisionMakers(i.company, i.reveal),
  },
  // Revela emails/phones (~$0.07 por email) — bajo demanda, no en la corrida.
  reveal: {
    countsAsSearch: false,
    validate: (b) => (str(b.company) ? { value: str(b.company) } : { error: 'Proporciona company (nombre o dominio)' }),
    run: (company: string) => decisionMakers(company, true),
  },
};

// ---------------------------------------------------------------------------
// handler
// ---------------------------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return json({ ok: true });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const admin = serviceClient();
  let ctx: Ctx;
  try {
    ctx = await resolveCaller(req, admin);
  } catch (e) {
    if (e instanceof WorkspaceError) return json({ error: e.message, code: e.code }, e.status);
    return json({ error: 'No se pudo validar tu sesión' }, 500);
  }

  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? '');

  // Keys efectivas: propias del workspace o (solo plataforma) las nuestras.
  let monidKey: Awaited<ReturnType<typeof resolveKey>>;
  let llm: Awaited<ReturnType<typeof resolveKey>>;
  let budget: Awaited<ReturnType<typeof monidBudget>>;
  try {
    [monidKey, llm] = await Promise.all([
      resolveKey(admin, ctx, 'monid', 'MONID_API_KEY'),
      resolveKey(admin, ctx, 'llm', 'OPENROUTER_API_KEY'),
    ]);
    // Un cliente sin key propia usa la de ZerionStudio (decisión 3) con su tope.
    if (!monidKey.key) monidKey = { key: Deno.env.get('MONID_API_KEY') ?? '', source: 'platform' };
    budget = await monidBudget(admin, ctx.workspaceId, monidKey.source === 'workspace');
  } catch (e) {
    console.error('[monid] contexto', ctx.workspaceId, String(e));
    return json({ error: 'No se pudo preparar la búsqueda. Intenta de nuevo.' }, 500);
  }
  // Chequeo rápido; el control real es la reserva atómica de cada run.
  if (action !== 'balance' && !budget.allowed) {
    return json({ error: BUDGET_EXCEEDED_MESSAGE, code: 'budget_exceeded' }, 402);
  }

  const reqScope: RequestScope = {
    apiKey: monidKey.key ?? '',
    llmKey: llm.key ?? '',
    ctx,
    admin,
    enforceCap: monidKey.source !== 'workspace',
    llmKeySource: llm.source,
    action,
  };
  return await scope.run(reqScope, () => dispatch(action, body, ctx, admin));
});

type Ctx = Awaited<ReturnType<typeof resolveCaller>>;

// deno-lint-ignore no-explicit-any -- body es JSON libre del cliente; cada acción valida sus campos
async function dispatch(action: string, body: any, ctx: Ctx, admin: ReturnType<typeof serviceClient>): Promise<Response> {
  try {
    if (action === 'search') {
      const businessType = String(body.businessType ?? '').trim();
      const location = String(body.location ?? '').trim();
      const requested = Math.min(Math.max(Number(body.limit) || 15, 1), MAX_MAPS_RESULTS);
      if (!businessType || !location) {
        return json({ error: 'Indica tipo de negocio y ubicación' }, 400);
      }
      const allow = await beginSearch(admin, ctx, 'search', requested, true);
      if (!allow.allowed) return json({ error: allow.message, code: `limit_${allow.reason}` }, 429);
      let delivered = 0;
      try {
        const result = await searchMaps(businessType, location, allow.granted);
        delivered = result.places.length;
        return json({ places: result.places, cost: result.cost, provider: result.provider });
      } finally {
        await finishSearch(admin, allow.searchId, delivered);
      }
    }

    // Acciones sueltas sobre UNA empresa: gastan 1 lead del día (no cuentan
    // como búsqueda por hora). 'people' es una búsqueda (sí cuenta por hora).
    const single = SINGLE_ACTIONS[action];
    if (single) {
      const input = single.validate(body);
      if ('error' in input) return json({ error: input.error }, 400);
      const allow = await beginSearch(admin, ctx, action, 1, single.countsAsSearch);
      if (!allow.allowed) return json({ error: allow.message, code: `limit_${allow.reason}` }, 429);
      let ok = false;
      try {
        const result = await single.run(input.value);
        ok = true;
        return json({ ...result, provider: 'monid' });
      } finally {
        if (!ok) await finishSearch(admin, allow.searchId, 0);
      }
    }

    if (action === 'site-content') {
      // Reseñas reales + textos a medida para la web de UN negocio.
      const placeId = String(body.placeId ?? '').trim();
      if (!/^[A-Za-z0-9_:-]{6,200}$/.test(placeId)) return json({ error: 'placeId inválido' }, 400);
      const s = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
      const result = await siteContent({
        placeId,
        name: s(body.name, 120) || 'el negocio',
        category: s(body.category, 80) || 'negocio local',
        city: s(body.city, 60) || 'su ciudad',
        nicheLabel: s(body.nicheLabel, 40) || 'negocio local',
        rating: num(body.rating),
        reviewCount: num(body.reviewCount),
      });
      return json({ ...result, provider: 'treg' });
    }

    if (action === 'balance') {
      // Saldo de la wallet de ZerionStudio: solo super-admins de plataforma.
      if (!ctx.isPlatformAdmin) return json({ error: 'Solo administradores de la plataforma' }, 403);
      requireKey();
      return json(await monidGet('/v1/wallet/balance'));
    }

    if (action === 'orchestrate') {
      // FASE 1 (rapidísimo): parsea intención + descubre targets (Maps/Clay).
      // Devuelve los targets SIN enriquecer + searchId; el front los enriquece
      // en lotes citando ese searchId (el servidor guarda qué descubrió).
      const text = String(body.text ?? body.prompt ?? '').trim().slice(0, 500);
      if (!text) return json({ error: 'Dime qué quieres buscar (ej. "dame dentistas en Quito que sostengan el ticket")' }, 400);
      const requested = Math.min(Math.max(Number(body.maxLeads) || 8, 1), 20);
      const allow = await beginSearch(admin, ctx, 'orchestrate', requested, true);
      if (!allow.allowed) return json({ error: allow.message, code: `limit_${allow.reason}` }, 429);
      let delivered = 0;
      let stored: { targets: unknown[]; keys: string[] } | undefined;
      try {
        const intent = await parseIntent(text);
        if (!intent.city && intent.tipo === 'local') {
          return json({ error: 'No detecté una ciudad. Prueba: "dame dentistas en Quito que sostengan el ticket".', intent }, 422);
        }
        const seen = new Set<string>();
        const targets = (await discoverTargets(intent, allow.granted))
          .map((t) => ({ ...t, key: targetKey(t) }))
          .filter((t) => t.key && !seen.has(t.key) && seen.add(t.key));
        delivered = targets.length;
        stored = { targets, keys: targets.map((t) => t.key) };
        return json({ intent, targets, total: targets.length, searchId: allow.searchId, provider: 'monid' });
      } finally {
        await finishSearch(admin, allow.searchId, delivered, stored);
      }
    }

    if (action === 'enrich-batch') {
      // FASE 2 (lote ≤3): enriquecer targets QUE EL SERVIDOR DESCUBRIÓ en esta
      // búsqueda. Cada target se enriquece una sola vez; los del cliente solo
      // sirven para elegir cuáles (se usan los datos guardados, no los suyos).
      const searchId = typeof body.searchId === 'string' ? body.searchId : '';
      const rawTargets = Array.isArray(body.targets) ? body.targets.slice(0, 3) : [];
      if (!searchId) return json({ error: 'Actualiza la página e intenta la búsqueda de nuevo.', code: 'search_required' }, 400);
      if (!rawTargets.length) return json({ error: 'targets requerido (lote ≤3)' }, 400);
      const wanted = rawTargets.map((t: unknown) => {
        const o = (t ?? {}) as Record<string, unknown>;
        return typeof o.key === 'string' && o.key ? o.key.toLowerCase() : targetKey(o as Partial<Target>);
      }).filter(Boolean) as string[];
      const claimed = await claimSearchTargets(admin, ctx, searchId, wanted);
      if (!claimed.length) return json({ leads: [], provider: 'monid' });
      const stored = ((await loadSearchTargets(admin, ctx, searchId)) ?? []) as Array<Target & { key: string }>;
      const targets = stored.filter((t) => claimed.includes(t.key));
      const leads = await enrichBatch(targets, body.deep === true);
      return json({ leads, provider: 'monid' });
    }

    if (action === 'finalize') {
      // FASE 3 (rápido, UNA vez por búsqueda): decision-makers para los que
      // sostienen (máx. 2 runs) + filtro. Solo leads de esta búsqueda.
      const searchId = typeof body.searchId === 'string' ? body.searchId : '';
      if (!searchId) return json({ error: 'Actualiza la página e intenta la búsqueda de nuevo.', code: 'search_required' }, 400);
      const stored = await loadSearchTargets(admin, ctx, searchId);
      if (!stored) return json({ error: 'Búsqueda no encontrada' }, 404);
      if (!(await finalizeSearch(admin, ctx, searchId))) {
        return json({ error: 'Esta búsqueda ya se completó.', code: 'already_finalized' }, 409);
      }
      const keys = new Set((stored as Array<{ key?: string }>).map((t) => t.key).filter(Boolean));
      const leads = ((Array.isArray(body.leads) ? body.leads : []) as LeadRow[])
        .filter((l) => keys.has(targetKey({ website: l.website, company: l.company })))
        .slice(0, 20);
      const intent = (body.intent ?? { niche: 'negocio', city: '', objetivo: 'todos', tipo: 'local' }) as Intent;
      const result = await finalizeOrch(leads, intent);
      return json({ ...result, provider: 'monid' });
    }

    return json({ error: `Acción desconocida: ${action}` }, 400);
  } catch (e) {
    if (e instanceof BudgetExceededError) return json({ error: e.message, code: 'budget_exceeded' }, 402);
    if (e instanceof UserFacingError) return json({ error: e.message }, e.status);
    // El detalle (mensajes de Monid/proveedores) queda en los logs, no al cliente.
    console.error('[monid]', action, ctx.workspaceId, String(e));
    return json({ error: 'La búsqueda falló. Intenta de nuevo en unos minutos.' }, 502);
  }
}