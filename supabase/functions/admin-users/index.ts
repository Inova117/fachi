// ============================================================================
// Supabase Edge Function — admin-users
// ----------------------------------------------------------------------------
// The ONLY way privileged user operations happen. Runs on the server with the
// service_role key, and first verifies the CALLER is an admin. Enforces the
// product rule: employees never self-register; only the admin manages accounts.
//
//   action: 'create'       { name, email, password, role } → creates auth user
//                            (a DB trigger creates the matching profile row)
//   action: 'set-password' { userId, password }            → resets a password
//   action: 'delete'       { userId }                      → deletes the auth user
//                            (profile cascades; comments.author_id → null)
//
// Multi-workspace: el caller debe ser admin/owner de su workspace y SOLO opera
// sobre usuarios de ese workspace (los nuevos entran vía app_metadata).
//
// Deploy:  supabase functions deploy admin-users
// ============================================================================

import { WorkspaceError, isUserInWorkspace, resolveCaller, serviceClient } from '../_shared/workspace.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const AVATAR_COLORS = ['#6366f1', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#ef4444', '#14b8a6'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  // 1) Caller = admin (u owner) de SU workspace. Multi-workspace (F1): toda
  //    operación queda confinada a ese workspace — service_role salta RLS.
  const admin = serviceClient();
  let ctx: Awaited<ReturnType<typeof resolveCaller>>;
  try {
    ctx = await resolveCaller(req, admin);
  } catch (e) {
    if (e instanceof WorkspaceError) return json({ error: e.message }, e.status);
    return json({ error: 'No se pudo verificar la cuenta' }, 503);
  }
  if (!ctx.isWorkspaceAdmin) return json({ error: 'Solo el administrador puede gestionar cuentas' }, 403);

  const body = await req.json().catch(() => ({}));
  const action = body.action as string;
  // Ningún userId/reassignTo puede apuntar fuera del workspace del caller.
  const sameWs = (id: unknown) => typeof id === 'string' && isUserInWorkspace(admin, ctx.workspaceId, id);
  // Jerarquía owner > admin > member (igual que la RLS can_manage_profile):
  // el owner gestiona a todos; un admin, solo a sí mismo y a los members.
  const roleOf = async (id: string): Promise<string | null> => {
    const { data } = await admin.from('workspace_members').select('role')
      .eq('workspace_id', ctx.workspaceId).eq('user_id', id).maybeSingle();
    return (data?.role as string | undefined) ?? null;
  };
  const canManage = (targetId: string, targetRole: string | null) =>
    targetRole !== null &&
    (ctx.workspaceRole === 'owner' || targetRole === 'member' || targetId === ctx.userId);

  // 2) Dispatch.
  if (action === 'create') {
    const { name, email, password } = body;
    // Only allow known roles; anything else would abort the profile trigger's ::role_t cast. (#26)
    const role = body.role === 'admin' ? 'admin' : 'employee';
    if (!email || !password || password.length < 6) {
      return json({ error: 'Correo y contraseña (mín. 6) son obligatorios' }, 400);
    }
    if (role === 'admin' && ctx.workspaceRole !== 'owner') {
      return json({ error: 'Solo el dueño del espacio puede crear administradores' }, 403);
    }
    // Límite de usuarios del plan (la base lo vuelve a validar con bloqueo).
    const [{ data: ws }, { count }] = await Promise.all([
      admin.from('workspaces').select('max_members').eq('id', ctx.workspaceId).maybeSingle(),
      admin.from('workspace_members').select('user_id', { count: 'exact', head: true }).eq('workspace_id', ctx.workspaceId),
    ]);
    const max = ws?.max_members as number | null | undefined;
    if (max != null && (count ?? 0) >= max) {
      return json({ error: `Tu plan permite ${max} usuarios. Elimina uno o escríbenos para ampliarlo.`, code: 'seat_limit' }, 403);
    }
    const avatar_color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name, avatar_color }, // nombre/color: datos no sensibles
      // app_metadata solo lo escribe service_role: el trigger toma de aquí el
      // workspace y el ROL (user_metadata lo puede editar el propio usuario).
      app_metadata: { workspace_id: ctx.workspaceId, role },
    });
    if (error) {
      const seat = /seat_limit|database error/i.test(error.message);
      return json(seat
        ? { error: 'No se pudo crear: llegaste al límite de usuarios de tu plan.', code: 'seat_limit' }
        : { error: error.message }, seat ? 403 : 400);
    }
    // createUser escribe app_metadata en un UPDATE posterior: la membresía la crea
    // el trigger on_auth_user_app_metadata. Si no quedó, no dejamos una cuenta
    // que no puede entrar: se borra y se informa.
    const { data: member } = await admin.from('workspace_members').select('user_id')
      .eq('workspace_id', ctx.workspaceId).eq('user_id', created.user.id).maybeSingle();
    if (!member) {
      await admin.auth.admin.deleteUser(created.user.id);
      console.error('[admin-users] alta sin membresía, revertida', ctx.workspaceId, created.user.id);
      return json({ error: 'No se pudo agregar el usuario a tu espacio. Intenta de nuevo.' }, 500);
    }
    // Return the profile the trigger just created (keeps the client's shape).
    const { data: prof } = await admin.from('profiles').select('*').eq('id', created.user.id).single();
    return json({ user: prof }, 201);
  }

  if (action === 'set-password') {
    const { userId, password } = body;
    if (!userId || !password || password.length < 6) return json({ error: 'Datos inválidos' }, 400);
    if (typeof userId !== 'string') return json({ error: 'Datos inválidos' }, 400);
    const targetRole = await roleOf(userId);
    if (targetRole === null) return json({ error: 'Ese usuario no es de tu equipo' }, 403);
    if (!canManage(userId, targetRole)) {
      return json({ error: 'Solo el dueño del espacio puede cambiar la contraseña de un administrador' }, 403);
    }
    const { error } = await admin.auth.admin.updateUserById(userId, { password });
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  }

  if (action === 'delete') {
    const { userId, reassignTo } = body;
    if (!userId) return json({ error: 'userId requerido' }, 400);
    if (userId === ctx.userId) return json({ error: 'No puedes eliminar tu propia cuenta' }, 400);
    if (typeof userId !== 'string') return json({ error: 'userId inválido' }, 400);
    const targetRole = await roleOf(userId);
    if (targetRole === null) return json({ error: 'Ese usuario no es de tu equipo' }, 403);
    if (reassignTo && !(await sameWs(reassignTo))) return json({ error: 'Solo puedes reasignar a alguien de tu equipo' }, 403);
    if (targetRole === 'owner') return json({ error: 'No puedes eliminar al dueño del espacio' }, 403);
    if (!canManage(userId, targetRole)) return json({ error: 'Solo el dueño del espacio puede eliminar administradores' }, 403);
    // Reassign this user's rows FIRST (service_role) so deleting the profile can't
    // violate the assigned_to FK; then delete the auth user. (#16)
    if (reassignTo) {
      await admin.from('leads').update({ assigned_to: reassignTo }).eq('assigned_to', userId).eq('workspace_id', ctx.workspaceId);
      await admin.from('tasks').update({ assigned_to: reassignTo }).eq('assigned_to', userId).eq('workspace_id', ctx.workspaceId);
    }
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  }

  return json({ error: `Acción desconocida: ${action}` }, 400);
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}
