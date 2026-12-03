// ============================================================================
// workspace — resolución usuario → workspace → keys, para TODAS las edge fns.
// ----------------------------------------------------------------------------
// Las edge functions escriben con service_role (saltan RLS), así que el
// aislamiento entre clientes depende de que cada una use este helper y filtre
// por ctx.workspaceId. Errores tipados → respuesta HTTP clara.
// ============================================================================
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { DAILY_LIMIT_MESSAGE, HOURLY_LIMIT_MESSAGE, budgetStatus, type BudgetStatus } from './budget.ts';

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

/**
 * Reserva ATÓMICA del techo estimado de un run de Monid (RPC monid_reserve,
 * bloquea la fila del workspace). Devuelve el id de la reserva o null si el
 * run pasaría el tope. enforce=false → key propia: se registra pero sin tope.
 */
export async function reserveMonidRun(
  admin: SupabaseClient, ctx: CallerContext,
  r: { action: string; provider: string; endpoint: string; estimateUsd: number; enforce: boolean },
): Promise<string | null> {
  const { data, error } = await admin.rpc('monid_reserve', {
    p_ws: ctx.workspaceId, p_user: ctx.userId, p_action: r.action, p_provider: r.provider,
    p_endpoint: r.endpoint, p_estimate: r.estimateUsd, p_enforce: r.enforce,
  });
  // Si no se puede reservar, NO se lanza el run (fallar cerrado: es plata).
  if (error) throw new Error(`No se pudo reservar presupuesto: ${error.message}`);
  return typeof data === 'string' ? data : null;
}

/** Cierra una reserva: 'final' con el costo real, 'void' si Monid no cobró. Nunca lanza. */
export async function settleMonidRun(
  admin: SupabaseClient, reservationId: string, costUsd: number, runId: string | null, status: 'final' | 'void',
): Promise<void> {
  const { error } = await admin.rpc('monid_settle', {
    p_id: reservationId, p_cost: costUsd, p_run_id: runId, p_status: status,
  });
  // Si falla, la reserva queda con el estimado (techo): nunca se cobra de menos.
  if (error) console.error('[monid_settle] no se pudo cerrar la reserva', reservationId, error.message);
}

export type SearchBegin =
  | { allowed: true; searchId: string; granted: number }
  | { allowed: false; reason: 'hourly' | 'daily'; message: string };

/**
 * Comprueba límites (leads/día, búsquedas/hora) y registra la búsqueda en una
 * sola transacción (RPC monid_search_begin). countsAsSearch=false → acciones
 * sueltas: gastan leads del día pero no cuentan para el límite por hora.
 */
export async function beginSearch(
  admin: SupabaseClient, ctx: CallerContext, action: string, requested: number, countsAsSearch: boolean,
): Promise<SearchBegin> {
  const { data, error } = await admin.rpc('monid_search_begin', {
    p_ws: ctx.workspaceId, p_user: ctx.userId, p_action: action,
    p_requested: Math.max(0, Math.floor(requested)), p_counts_as_search: countsAsSearch,
  });
  if (error) throw new Error(`No se pudieron validar los límites: ${error.message}`);
  const row = (Array.isArray(data) ? data[0] : data) as { search_id: string | null; granted: number; reason: string | null } | undefined;
  if (!row || !row.search_id) {
    const reason = row?.reason === 'hourly' ? 'hourly' : 'daily';
    return { allowed: false, reason, message: reason === 'hourly' ? HOURLY_LIMIT_MESSAGE : DAILY_LIMIT_MESSAGE };
  }
  return { allowed: true, searchId: row.search_id, granted: Number(row.granted) };
}

/** Ajusta los leads entregados (≤ concedidos) y guarda los targets. Nunca lanza. */
export async function finishSearch(
  admin: SupabaseClient, searchId: string, leads: number,
  targets?: { targets: unknown[]; keys: string[] },
): Promise<void> {
  const { error } = await admin.rpc('monid_search_finish', {
    p_id: searchId, p_leads: Math.max(0, Math.floor(leads)),
    p_targets: targets ? targets.targets : null, p_target_keys: targets ? targets.keys : null,
  });
  if (error) console.error('[monid_search_finish]', searchId, error.message);
}

/** Reclama targets de una búsqueda; devuelve solo las claves válidas y nuevas. */
export async function claimSearchTargets(
  admin: SupabaseClient, ctx: CallerContext, searchId: string, keys: string[],
): Promise<string[]> {
  const { data, error } = await admin.rpc('monid_search_claim', { p_id: searchId, p_ws: ctx.workspaceId, p_keys: keys });
  if (error) throw new Error(`No se pudo validar la búsqueda: ${error.message}`);
  return Array.isArray(data) ? (data as string[]) : [];
}

/** Targets guardados de una búsqueda del workspace (null si no existe). */
export async function loadSearchTargets(
  admin: SupabaseClient, ctx: CallerContext, searchId: string,
): Promise<unknown[] | null> {
  const { data, error } = await admin.from('monid_searches').select('targets')
    .eq('id', searchId).eq('workspace_id', ctx.workspaceId).maybeSingle();
  if (error) throw new Error(`No se pudo leer la búsqueda: ${error.message}`);
  return Array.isArray(data?.targets) ? (data.targets as unknown[]) : null;
}

/** Marca la búsqueda como finalizada; false si ya lo estaba o no es del workspace. */
export async function finalizeSearch(admin: SupabaseClient, ctx: CallerContext, searchId: string): Promise<boolean> {
  const { data, error } = await admin.rpc('monid_search_finalize', { p_id: searchId, p_ws: ctx.workspaceId });
  if (error) throw new Error(`No se pudo validar la búsqueda: ${error.message}`);
  return data === true;
}

/** ¿El usuario `userId` pertenece al workspace? (para validar targets de edge fns) */
export async function isUserInWorkspace(admin: SupabaseClient, workspaceId: string, userId: string): Promise<boolean> {
  const { data } = await admin.from('workspace_members').select('user_id')
    .eq('workspace_id', workspaceId).eq('user_id', userId).maybeSingle();
  return !!data;
}
