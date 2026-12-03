-- ============================================================================
-- Arreglos de la auditoría del 2026-12-02 (IDEMPOTENTE). Espejo en schema.sql.
--
--   A. Campañas automáticas (run-campaign usa NUESTRA key de Apify): solo el
--      workspace de plataforma puede crearlas/activarlas.
--   B. Jerarquía owner > admin > member: un admin no puede editar, desactivar
--      ni (vía edge fn) cambiar la contraseña del owner ni de otro admin.
--   C. Alta: el rol sale de app_metadata (solo service_role), no de
--      user_metadata (lo controla quien se registra).
--   D. Límite de usuarios por workspace (max_members, 3 por defecto).
--   E. Helpers security definer: no permiten averiguar el workspace de otros.
--   F. Monid: reserva ATÓMICA de presupuesto antes de cada run (no se puede
--      pasar del tope con requests en paralelo ni si la función muere).
--   G. Monid: límites de búsqueda atómicos + búsquedas ligadas a sus targets
--      (enrich-batch/finalize solo sobre lo que descubrió el servidor).
-- ============================================================================

-- A) Campañas solo en plataforma ---------------------------------------------
create or replace function public.is_platform_workspace(p_ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.workspaces where id = p_ws and is_platform);
$$;

drop policy if exists "campaigns write" on public.prospecting_campaigns;
create policy "campaigns write" on public.prospecting_campaigns for all
  using (owner_id = auth.uid() and public.is_member(workspace_id)
    and public.is_platform_workspace(workspace_id))
  with check (owner_id = auth.uid() and public.is_member(workspace_id)
    and public.is_platform_workspace(workspace_id)
    and public.is_user_in_workspace(workspace_id, assigned_to));

-- Cualquier campaña que un cliente haya creado antes de este arreglo, apagada.
update public.prospecting_campaigns c set active = false
where active and not public.is_platform_workspace(c.workspace_id);

-- B) Jerarquía de roles en profiles ------------------------------------------
-- ¿Puede el caller administrar el perfil `p_target`?
--   owner → a cualquiera de su workspace; admin → a sí mismo y a members.
create or replace function public.can_manage_profile(p_target uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.workspace_members me
    join public.workspace_members t on t.workspace_id = me.workspace_id
    where me.user_id = auth.uid() and t.user_id = p_target
      and (me.role = 'owner'
           or (me.role = 'admin' and (t.role = 'member' or t.user_id = me.user_id))));
$$;

drop policy if exists "profiles admin write" on public.profiles;
create policy "profiles admin write" on public.profiles for all
  using (public.can_manage_profile(id))
  with check (public.can_manage_profile(id));

-- C) Alta: rol desde app_metadata -------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  -- app_metadata solo lo escribe service_role (edge fn admin-users / alta Whop).
  -- user_metadata lo controla el propio usuario: de ahí solo nombre y color.
  v_role role_t := case
    when new.raw_app_meta_data->>'role' = 'admin'
      or new.raw_app_meta_data->>'workspace_role' = 'owner' then 'admin'::role_t
    else 'employee'::role_t end;
  v_ws   uuid;
begin
  insert into public.profiles (id, email, name, role, avatar_color)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    v_role,
    coalesce(new.raw_user_meta_data->>'avatar_color', '#6366f1')
  )
  on conflict (id) do nothing;

  begin
    v_ws := nullif(new.raw_app_meta_data->>'workspace_id', '')::uuid;
  exception when invalid_text_representation then v_ws := null;
  end;
  if v_ws is not null and exists (select 1 from public.workspaces where id = v_ws) then
    insert into public.workspace_members (workspace_id, user_id, role)
    values (v_ws, new.id,
            case when new.raw_app_meta_data->>'workspace_role' = 'owner' then 'owner'::workspace_role_t
                 when v_role = 'admin' then 'admin'::workspace_role_t
                 else 'member'::workspace_role_t end)
    on conflict do nothing;
  end if;
  return new;
end; $$;

-- D) Límite de usuarios por workspace ---------------------------------------
alter table public.workspaces add column if not exists max_members int
  check (max_members is null or max_members >= 1);
alter table public.workspaces alter column max_members set default 3;
update public.workspaces set max_members = null where is_platform;
update public.workspaces set max_members = 3 where not is_platform and max_members is null;

create or replace function public.enforce_member_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_max int; v_count int;
begin
  -- Bloquea la fila del workspace: dos altas simultáneas no pasan ambas.
  select max_members into v_max from public.workspaces where id = new.workspace_id for update;
  if v_max is not null then
    select count(*) into v_count from public.workspace_members where workspace_id = new.workspace_id;
    if v_count >= v_max then
      raise exception 'seat_limit: este espacio permite % usuarios', v_max using errcode = 'P0001';
    end if;
  end if;
  return new;
end; $$;
drop trigger if exists workspace_members_limit on public.workspace_members;
create trigger workspace_members_limit before insert on public.workspace_members
  for each row execute function public.enforce_member_limit();

-- E) Helpers: no revelar membresías ajenas ----------------------------------
-- Solo responde sobre workspaces de los que el caller es miembro.
create or replace function public.is_user_in_workspace(p_ws uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_member(p_ws) and exists (
    select 1 from public.workspace_members where workspace_id = p_ws and user_id = p_user);
$$;
-- Solo lo usa el trigger set_workspace_id (corre como dueño de la función).
revoke execute on function public.workspace_of_user(uuid) from public, anon, authenticated;

-- F) Monid: reserva atómica de presupuesto -----------------------------------
alter table public.monid_usage add column if not exists status text not null default 'final';
alter table public.monid_usage add column if not exists estimate_usd numeric not null default 0;
do $$ begin
  alter table public.monid_usage add constraint monid_usage_status_chk
    check (status in ('reserved', 'final', 'void'));
exception when duplicate_object then null; end $$;

-- Reserva `p_estimate` USD para un run. Devuelve el id de la reserva, o NULL si
-- (p_enforce y hay tope) lo gastado + reservado + el estimado pasa el tope.
-- Las reservas cuentan como gasto hasta que monid_settle pone el costo real.
create or replace function public.monid_reserve(
  p_ws uuid, p_user uuid, p_action text, p_provider text, p_endpoint text,
  p_estimate numeric, p_enforce boolean)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare v_cap numeric; v_spent numeric; v_id uuid;
begin
  select monid_cap_usd into v_cap from public.workspaces where id = p_ws for update;
  if not found then raise exception 'workspace inexistente'; end if;
  if p_enforce and v_cap is not null then
    select coalesce(sum(cost_usd), 0) into v_spent from public.monid_usage
    where workspace_id = p_ws
      and created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc';
    if v_spent + greatest(p_estimate, 0) > v_cap then return null; end if;
  end if;
  insert into public.monid_usage (workspace_id, user_id, action, provider, endpoint,
                                  cost_usd, estimate_usd, status)
  values (p_ws, p_user, p_action, p_provider, p_endpoint,
          greatest(p_estimate, 0), greatest(p_estimate, 0), 'reserved')
  returning id into v_id;
  return v_id;
end; $$;

-- Cierra una reserva con el costo real ('final') o la anula ('void' = Monid
-- no llegó a cobrar). Una reserva que nunca se cierra queda con el estimado.
create or replace function public.monid_settle(p_id uuid, p_cost numeric, p_run_id text, p_status text)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if p_status not in ('final', 'void') then raise exception 'status inválido'; end if;
  update public.monid_usage
     set cost_usd = case when p_status = 'void' then 0 else greatest(coalesce(p_cost, 0), 0) end,
         run_id = coalesce(p_run_id, run_id),
         status = p_status
   where id = p_id and status = 'reserved';
end; $$;

-- G) Monid: límites atómicos + búsquedas ligadas a sus targets ---------------
alter table public.monid_searches add column if not exists counts_as_search boolean not null default true;
alter table public.monid_searches add column if not exists targets jsonb;
alter table public.monid_searches add column if not exists target_keys text[] not null default '{}';
alter table public.monid_searches add column if not exists claimed_keys text[] not null default '{}';
alter table public.monid_searches add column if not exists finalized boolean not null default false;

-- Las acciones sueltas (enrich, firma, reveal…) gastan leads del día pero no
-- cuentan como "búsqueda" para el límite por hora.
create or replace function public.monid_limits(p_ws uuid)
returns table (leads_per_day int, searches_per_hour int, leads_today int, searches_last_hour int)
language sql stable security definer set search_path = public as $$
  select w.leads_per_day, w.searches_per_hour,
    coalesce((select sum(s.leads) from public.monid_searches s
              where s.workspace_id = p_ws
                and s.created_at >= (date_trunc('day', now() at time zone w.timezone) at time zone w.timezone)), 0)::int,
    (select count(*) from public.monid_searches s
      where s.workspace_id = p_ws and s.counts_as_search
        and s.created_at >= now() - interval '1 hour')::int
  from public.workspaces w where w.id = p_ws;
$$;

-- Comprueba los límites Y registra la búsqueda en la misma transacción, con la
-- fila del workspace bloqueada (antes: leer → buscar → registrar, carrera).
-- Devuelve (search_id, granted, reason): reason 'hourly'|'daily' = rechazada.
create or replace function public.monid_search_begin(
  p_ws uuid, p_user uuid, p_action text, p_requested int, p_counts_as_search boolean)
returns table (search_id uuid, granted int, reason text)
language plpgsql volatile security definer set search_path = public as $$
declare w record; v_leads int; v_searches int; v_granted int; v_id uuid;
begin
  select leads_per_day, searches_per_hour, timezone into w
  from public.workspaces where id = p_ws for update;
  if not found then raise exception 'workspace inexistente'; end if;
  select coalesce(sum(s.leads), 0)::int into v_leads from public.monid_searches s
   where s.workspace_id = p_ws
     and s.created_at >= (date_trunc('day', now() at time zone w.timezone) at time zone w.timezone);
  select count(*)::int into v_searches from public.monid_searches s
   where s.workspace_id = p_ws and s.counts_as_search and s.created_at >= now() - interval '1 hour';

  if p_counts_as_search and w.searches_per_hour is not null and v_searches >= w.searches_per_hour then
    return query select null::uuid, 0, 'hourly'::text; return;
  end if;
  v_granted := greatest(coalesce(p_requested, 0), 0);
  if w.leads_per_day is not null then
    if w.leads_per_day - v_leads <= 0 then
      return query select null::uuid, 0, 'daily'::text; return;
    end if;
    v_granted := least(v_granted, w.leads_per_day - v_leads);
  end if;
  insert into public.monid_searches (workspace_id, user_id, action, leads, counts_as_search)
  values (p_ws, p_user, p_action, v_granted, p_counts_as_search)
  returning id into v_id;
  return query select v_id, v_granted, null::text;
end; $$;

-- Ajusta los leads a lo realmente entregado (nunca más de lo concedido) y
-- guarda los targets descubiertos para validar enrich-batch/finalize.
create or replace function public.monid_search_finish(
  p_id uuid, p_leads int, p_targets jsonb, p_target_keys text[])
returns void language sql volatile security definer set search_path = public as $$
  update public.monid_searches
     set leads = least(leads, greatest(coalesce(p_leads, 0), 0)),
         targets = coalesce(p_targets, targets),
         target_keys = coalesce(p_target_keys, target_keys)
   where id = p_id;
$$;

-- Reclama targets de una búsqueda para enriquecerlos. Devuelve SOLO las claves
-- que pertenecen a la búsqueda y no se habían reclamado (cada target se
-- enriquece una vez). Búsquedas de más de 2 h ya no se pueden enriquecer.
create or replace function public.monid_search_claim(p_id uuid, p_ws uuid, p_keys text[])
returns text[] language plpgsql volatile security definer set search_path = public as $$
declare s record; v_new text[];
begin
  select target_keys, claimed_keys into s from public.monid_searches
   where id = p_id and workspace_id = p_ws and created_at > now() - interval '2 hours'
   for update;
  if not found then return '{}'; end if;
  select coalesce(array_agg(distinct k), '{}') into v_new
    from unnest(coalesce(p_keys, '{}')) k
   where k = any(s.target_keys) and not (k = any(s.claimed_keys));
  update public.monid_searches set claimed_keys = claimed_keys || v_new where id = p_id;
  return v_new;
end; $$;

-- finalize corre UNA vez por búsqueda.
create or replace function public.monid_search_finalize(p_id uuid, p_ws uuid)
returns boolean language plpgsql volatile security definer set search_path = public as $$
begin
  update public.monid_searches set finalized = true
   where id = p_id and workspace_id = p_ws and not finalized
     and created_at > now() - interval '2 hours';
  return found;
end; $$;

-- Grants: todo lo de Monid, SOLO service_role ---------------------------------
revoke execute on function public.monid_reserve(uuid, uuid, text, text, text, numeric, boolean) from public, anon, authenticated;
revoke execute on function public.monid_settle(uuid, numeric, text, text)                      from public, anon, authenticated;
revoke execute on function public.monid_limits(uuid)                                            from public, anon, authenticated;
revoke execute on function public.monid_search_begin(uuid, uuid, text, int, boolean)            from public, anon, authenticated;
revoke execute on function public.monid_search_finish(uuid, int, jsonb, text[])                 from public, anon, authenticated;
revoke execute on function public.monid_search_claim(uuid, uuid, text[])                        from public, anon, authenticated;
revoke execute on function public.monid_search_finalize(uuid, uuid)                             from public, anon, authenticated;
revoke execute on function public.enforce_member_limit()                                        from public, anon, authenticated;
grant execute on function public.monid_reserve(uuid, uuid, text, text, text, numeric, boolean) to service_role;
grant execute on function public.monid_settle(uuid, numeric, text, text)                      to service_role;
grant execute on function public.monid_limits(uuid)                                            to service_role;
grant execute on function public.monid_search_begin(uuid, uuid, text, int, boolean)            to service_role;
grant execute on function public.monid_search_finish(uuid, int, jsonb, text[])                 to service_role;
grant execute on function public.monid_search_claim(uuid, uuid, text[])                        to service_role;
grant execute on function public.monid_search_finalize(uuid, uuid)                             to service_role;

-- El cliente sigue sin poder tocar tope, límites, plan ni max_members.
revoke update on public.workspaces from authenticated, anon;
grant update (name, country, currency, updated_at) on public.workspaces to authenticated;
