-- ============================================================================
-- Alta de usuarios: membresía cuando llega app_metadata (IDEMPOTENTE).
-- ----------------------------------------------------------------------------
-- Bug (F1, detectado en la prueba de humo del 2026-12-02): auth.admin.createUser
-- inserta la fila de auth.users y escribe app_metadata DESPUÉS, con un UPDATE.
-- handle_new_user (AFTER INSERT) no veía workspace_id → el usuario quedaba sin
-- workspace (no podía entrar) y no contaba para max_members. Los tests locales
-- no lo veían porque insertan auth.users con app_metadata completo.
-- Este trigger completa el alta en el UPDATE. Solo actúa si el usuario todavía
-- NO tiene workspace (no sirve para mudarse) y app_metadata solo lo escribe
-- service_role. El límite de usuarios (enforce_member_limit) sigue aplicando.
-- ============================================================================
create or replace function public.handle_user_app_metadata()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_ws   uuid;
  v_role role_t;
begin
  if new.raw_app_meta_data is not distinct from old.raw_app_meta_data then return new; end if;
  if exists (select 1 from public.workspace_members where user_id = new.id) then return new; end if;
  begin
    v_ws := nullif(new.raw_app_meta_data->>'workspace_id', '')::uuid;
  exception when invalid_text_representation then v_ws := null;
  end;
  if v_ws is null or not exists (select 1 from public.workspaces where id = v_ws) then return new; end if;

  v_role := case
    when new.raw_app_meta_data->>'role' = 'admin'
      or new.raw_app_meta_data->>'workspace_role' = 'owner' then 'admin'::role_t
    else 'employee'::role_t end;
  update public.profiles set role = v_role where id = new.id and role is distinct from v_role;
  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_ws, new.id,
          case when new.raw_app_meta_data->>'workspace_role' = 'owner' then 'owner'::workspace_role_t
               when v_role = 'admin' then 'admin'::workspace_role_t
               else 'member'::workspace_role_t end)
  on conflict do nothing;
  return new;
end; $$;
revoke execute on function public.handle_user_app_metadata() from public, anon, authenticated;

drop trigger if exists on_auth_user_app_metadata on auth.users;
create trigger on_auth_user_app_metadata after update of raw_app_meta_data on auth.users
  for each row execute function public.handle_user_app_metadata();
