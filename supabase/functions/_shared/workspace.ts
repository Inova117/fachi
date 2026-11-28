// ============================================================================
// workspace — resolución usuario → workspace → keys, para TODAS las edge fns.
// ----------------------------------------------------------------------------
// Las edge functions escriben con service_role (saltan RLS), así que el
// aislamiento entre clientes depende de que cada una use este helper y filtre
// por ctx.workspaceId. Errores tipados → respuesta HTTP clara.
// ============================================================================
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { budgetStatus, type BudgetStatus, type SearchLimits } from './budget.ts';

export type SecretKind = 'llm' | 'deepgram' | 'netlify' | 'smtp' | 'monid';
export type WorkspaceRole = 'owner' | 'admin' | 'member';

export class WorkspaceError extends Error {
  constructor(
    public readonly code: 'unauthenticated' | 'no_profile' | 'inactive' | 'no_workspace' | 'forbidden',
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'WorkspaceError';
  }
}

export interface CallerContext {
  userId: string;
  /** profiles.role (legacy, sincronizado con workspaceRole). */
  role: 'admin' | 'employee';
  workspaceId: string;
  workspaceRole: WorkspaceRole;
  isWorkspaceAdmin: boolean;
  /** El workspace es el de ZerionStudio (módulos internos, keys de entorno). */
  isPlatformWorkspace: boolean;
  isPlatformAdmin: boolean;
  country: string;
  currency: string;
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;

export function serviceClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SERVICE_ROLE);
}

/** Autentica el request y carga perfil + workspace. Lanza WorkspaceError. */
export async function resolveCaller(req: Request, admin: SupabaseClient = serviceClient()): Promise<CallerContext> {
  const asCaller = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: auth, error } = await asCaller.auth.getUser();
  if (error || !auth?.user) throw new WorkspaceError('unauthenticated', 'No autenticado — vuelve a iniciar sesión', 401);

  const [{ data: profile }, { data: member }, { data: pa }] = await Promise.all([
    admin.from('profiles').select('id, role, active').eq('id', auth.user.id).maybeSingle(),
    admin.from('workspace_members').select('workspace_id, role').eq('user_id', auth.user.id).maybeSingle(),
    admin.from('platform_admins').select('user_id').eq('user_id', auth.user.id).maybeSingle(),
  ]);
  if (!profile) throw new WorkspaceError('no_profile', 'Tu usuario no tiene perfil.', 403);
  if (profile.active === false) throw new WorkspaceError('inactive', 'Tu cuenta está inactiva', 403);
  if (!member) throw new WorkspaceError('no_workspace', 'Tu usuario no pertenece a ningún espacio de trabajo.', 403);

  const { data: ws } = await admin.from('workspaces')
    .select('is_platform, country, currency').eq('id', member.workspace_id).maybeSingle();
  if (!ws) throw new WorkspaceError('no_workspace', 'Tu espacio de trabajo no existe.', 403);
  const workspaceRole = member.role as WorkspaceRole;
  return {
    userId: auth.user.id,
    role: profile.role === 'admin' ? 'admin' : 'employee',
    workspaceId: member.workspace_id as string,
    workspaceRole,
    isWorkspaceAdmin: workspaceRole === 'owner' || workspaceRole === 'admin',
    isPlatformWorkspace: ws.is_platform === true,
    isPlatformAdmin: !!pa,
    country: ws.country ?? 'Ecuador',
    currency: ws.currency ?? 'USD',
  };
}

/** Exige que el caller sea del workspace de plataforma (módulos internos con keys nuestras). */
export function requirePlatformWorkspace(ctx: CallerContext): void {
  if (!ctx.isPlatformWorkspace) {
    throw new WorkspaceError('forbidden', 'Esta función no está disponible en tu plan.', 403);
  }
}

/** Key guardada en Vault para el workspace (null si no hay). */
export async function getWorkspaceSecret(admin: SupabaseClient, workspaceId: string, kind: SecretKind): Promise<string | null> {
  const { data, error } = await admin.rpc('ws_secret_get', { p_ws: workspaceId, p_kind: kind });
  if (error) throw new Error(`No se pudo leer la key (${kind}): ${error.message}`);
  return typeof data === 'string' && data ? data : null;
}

/**
 * Key efectiva: la del workspace; si no hay y es el workspace de plataforma,
 * la del entorno (secrets de ZerionStudio). Un cliente NUNCA cae en las nuestras.
 */
export async function resolveKey(
  admin: SupabaseClient,
  ctx: CallerContext,
  kind: SecretKind,
  envName: string,
): Promise<{ key: string | null; source: 'workspace' | 'platform' | 'none' }> {
  const own = await getWorkspaceSecret(admin, ctx.workspaceId, kind);
  if (own) return { key: own, source: 'workspace' };
  if (ctx.isPlatformWorkspace) {
    const env = Deno.env.get(envName) ?? '';
    if (env) return { key: env, source: 'platform' };
  }
  return { key: null, source: 'none' };
}

/** Presupuesto Monid del mes. ownKey = el workspace paga con su propia key → sin tope. */
export async function monidBudget(admin: SupabaseClient, workspaceId: string, ownKey: boolean): Promise<BudgetStatus> {
  if (ownKey) return budgetStatus(null, 0);
  const { data, error } = await admin.rpc('monid_budget', { p_ws: workspaceId });
  if (error) throw new Error(`No se pudo leer el presupuesto: ${error.message}`);
  const row = (Array.isArray(data) ? data[0] : data) as { cap_usd: number | null; spent_usd: number } | undefined;
  return budgetStatus(row?.cap_usd ?? null, Number(row?.spent_usd ?? 0));
}

export interface MonidUsageRow {
  action: string;
  provider: string;
  endpoint: string;
  runId: string | null;
  costUsd: number;
}

/** Registra el gasto real. Nunca lanza: un fallo de log no debe romper la respuesta. */
export async function recordMonidUsage(admin: SupabaseClient, ctx: CallerContext, rows: MonidUsageRow[]): Promise<void> {
  if (!rows.length) return;
  const { error } = await admin.from('monid_usage').insert(rows.map((r) => ({
    workspace_id: ctx.workspaceId,
    user_id: ctx.userId,
    action: r.action,
    provider: r.provider,
    endpoint: r.endpoint,
    run_id: r.runId,
    cost_usd: r.costUsd,
  })));
  if (error) console.error('[monid_usage] no se pudo registrar', ctx.workspaceId, error.message);
}

/** ¿El usuario `userId` pertenece al workspace? (para validar targets de edge fns) */
export async function isUserInWorkspace(admin: SupabaseClient, workspaceId: string, userId: string): Promise<boolean> {
  const { data } = await admin.from('workspace_members').select('user_id')
    .eq('workspace_id', workspaceId).eq('user_id', userId).maybeSingle();
  return !!data;
}

/** Límites anti-abuso de búsqueda del workspace (leads/día, búsquedas/hora). */
export async function searchLimits(admin: SupabaseClient, workspaceId: string): Promise<SearchLimits> {
  const { data, error } = await admin.rpc('monid_limits', { p_ws: workspaceId });
  if (error) throw new Error(`No se pudieron leer los límites: ${error.message}`);
  const r = (Array.isArray(data) ? data[0] : data) as
    | { leads_per_day: number | null; searches_per_hour: number | null; leads_today: number; searches_last_hour: number }
    | undefined;
  return {
    leadsPerDay: r?.leads_per_day ?? null,
    searchesPerHour: r?.searches_per_hour ?? null,
    leadsToday: Number(r?.leads_today ?? 0),
    searchesLastHour: Number(r?.searches_last_hour ?? 0),
  };
}

/** Registra una búsqueda que descubrió `leads` negocios. Nunca lanza. */
export async function recordSearch(admin: SupabaseClient, ctx: CallerContext, action: string, leads: number): Promise<void> {
  const { error } = await admin.from('monid_searches').insert({
    workspace_id: ctx.workspaceId, user_id: ctx.userId, action, leads: Math.max(0, Math.floor(leads)),
  });
  if (error) console.error('[monid_searches] no se pudo registrar', ctx.workspaceId, error.message);
}
