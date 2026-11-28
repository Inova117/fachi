-- ============================================================================
-- F1 — Multi-workspace (multi-tenant) + keys por workspace (Vault) + uso Monid
-- ----------------------------------------------------------------------------
-- IDEMPOTENTE (se puede correr N veces). Espejo al final de supabase/schema.sql.
-- Decisiones: docs/adr/0001-multi-workspace.md
--
--   * workspaces / workspace_members (owner|admin|member) / platform_admins.
--   * v1: un usuario pertenece a UN workspace (índice único en user_id).
--   * workspace_id NOT NULL en las tablas de negocio; un trigger lo rellena al
--     insertar (sesión del usuario → su workspace; service_role → el workspace
--     del usuario referido por la fila). Así el front y las edge functions no
--     cambian sus inserts.
--   * RLS: toda política exige is_member(workspace_id). is_admin() pasa a
--     significar "admin del workspace actual".
--   * profiles.role se mantiene (lo leen las edge functions) y se sincroniza
--     hacia workspace_members.role.
--   * Datos existentes → workspace "ZerionStudio" (is_platform = true).
--   * Roadmap/Finanzas y Minero (roadmap_*, prospectos) son módulos internos de
--     la plataforma con RLS owner_id = auth.uid(): no llevan workspace_id.
-- ============================================================================

-- 1) Tablas de tenencia -------------------------------------------------------
do $$ begin
  create type workspace_role_t as enum ('owner','admin','member');
exception when duplicate_object then null; end $$;

create table if not exists public.workspaces (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  country       text not null default 'Ecuador',
  currency      text not null default 'USD',
  plan          text not null default 'lifetime',
  is_platform   boolean not null default false,
  -- Tope mensual de gasto Monid (USD). NULL = sin tope (solo el workspace de
  -- plataforma). El valor por defecto de los clientes se fija en F2.
  monid_cap_usd numeric check (monid_cap_usd is null or monid_cap_usd >= 0),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
-- Un solo workspace de plataforma.
create unique index if not exists workspaces_one_platform_uidx
  on public.workspaces ((true)) where is_platform;

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  role         workspace_role_t not null default 'member',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
-- v1: un usuario = un workspace (ADR 0001). Quitar este índice habilita multi.
create unique index if not exists workspace_members_user_uidx on public.workspace_members(user_id);

-- Super-admins de la plataforma (reemplaza el hardcode "117mgd" del front).
-- Sin política de escritura: solo service_role / SQL editor.
create table if not exists public.platform_admins (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- 2) Helpers (security definer: leen membresías sin recursión de RLS) --------
create or replace function public.current_workspace_id()
returns uuid language sql stable security definer set search_path = public as $$
  select workspace_id from public.workspace_members where user_id = auth.uid() limit 1;
$$;

create or replace function public.workspace_of_user(p_user uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select workspace_id from public.workspace_members where user_id = p_user limit 1;
$$;

create or replace function public.is_member(p_ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_ws is not null and exists (
    select 1 from public.workspace_members where workspace_id = p_ws and user_id = auth.uid());
$$;

create or replace function public.is_user_in_workspace(p_ws uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.workspace_members where workspace_id = p_ws and user_id = p_user);
$$;

-- has_role(ws, 'admin') = admin u owner; has_role(ws, 'owner') = solo owner.
create or replace function public.has_role(p_ws uuid, p_min workspace_role_t)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_ws and m.user_id = auth.uid()
      and case m.role when 'owner' then 3 when 'admin' then 2 else 1 end
          >= case p_min when 'owner' then 3 when 'admin' then 2 else 1 end);
$$;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;

-- is_admin() conserva su firma (políticas viejas y código) pero ahora es
-- "admin del workspace actual", no admin global.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(public.current_workspace_id(), 'admin');
$$;

-- 3) Backfill: workspace de plataforma + membresías --------------------------
insert into public.workspaces (id, name, country, currency, plan, is_platform)
values ('00000000-0000-4000-8000-000000000001', 'ZerionStudio', 'Ecuador', 'USD', 'platform', true)
on conflict (id) do nothing;

insert into public.workspace_members (workspace_id, user_id, role)
select '00000000-0000-4000-8000-000000000001', p.id,
       case when p.role = 'admin' then 'admin'::workspace_role_t else 'member'::workspace_role_t end
from public.profiles p
where not exists (select 1 from public.workspace_members m where m.user_id = p.id);

-- Dueño de la plataforma = el admin que hoy pasa el gate del front ("117mgd").
-- Es una migración de DATOS una sola vez; la app ya no usa ese marcador.
update public.workspace_members m set role = 'owner'
from public.profiles p
where m.user_id = p.id and p.role = 'admin'
  and m.workspace_id = '00000000-0000-4000-8000-000000000001'
  and (p.name ilike '%117mgd%' or p.email ilike '%117mgd%');

insert into public.platform_admins (user_id)
select p.id from public.profiles p
where p.role = 'admin' and (p.name ilike '%117mgd%' or p.email ilike '%117mgd%')
on conflict (user_id) do nothing;

-- 4) Alta de usuarios: el workspace viene en app_metadata (solo lo escribe
--    service_role, el usuario NO puede falsearlo). Sin workspace → sin acceso.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_role role_t := coalesce((new.raw_user_meta_data->>'role')::role_t, 'employee');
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

-- profiles.role (lo edita el admin desde Equipo) → workspace_members.role.
create or replace function public.sync_member_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role then
    if new.role = 'employee' and exists (
      select 1 from public.workspace_members where user_id = new.id and role = 'owner') then
      raise exception 'No puedes quitarle el rol de admin al dueño del workspace';
    end if;
    update public.workspace_members
       set role = case when new.role = 'admin' then 'admin'::workspace_role_t else 'member'::workspace_role_t end,
           updated_at = now()
     where user_id = new.id and role <> 'owner';
  end if;
  return new;
end; $$;
drop trigger if exists profiles_sync_member_role on public.profiles;
create trigger profiles_sync_member_role after update of role on public.profiles
  for each row execute function public.sync_member_role();

-- 5) workspace_id en tablas de negocio ---------------------------------------
-- Rellena workspace_id al insertar. TG_ARGV[0] = columna de usuario a usar
-- cuando no hay sesión (service_role), 'lead_id' = heredar del lead,
-- 'platform' = workspace de plataforma (tablas internas del decisor).
create or replace function public.set_workspace_id()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_hint text := tg_argv[0];
  v_ws   uuid;
begin
  if new.workspace_id is not null then return new; end if;
  v_ws := public.current_workspace_id();
  if v_ws is null then
    if v_hint = 'lead_id' then
      select workspace_id into v_ws from public.leads where id = (to_jsonb(new)->>'lead_id')::uuid;
    elsif v_hint = 'platform' then
      select id into v_ws from public.workspaces where is_platform;
    elsif v_hint is not null then
      v_ws := public.workspace_of_user((to_jsonb(new)->>v_hint)::uuid);
    end if;
  end if;
  if v_ws is null then
    raise exception 'workspace_id no resuelto para %', tg_table_name;
  end if;
  new.workspace_id := v_ws;
  return new;
end; $$;

do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('leads', 'assigned_to'),
      ('comments', 'lead_id'),
      ('contacts', 'lead_id'),
      ('tasks', 'assigned_to'),
      ('lead_searches', 'requested_by'),
      ('lead_discoveries', 'assigned_to'),
      ('copilot_calls', 'user_id'),
      ('copilot_memory', 'user_id'),
      ('daily_activity', 'user_id'),
      ('prospecting_campaigns', 'owner_id'),
      ('prospecting_decisions', 'platform')
    ) as x(tbl, hint)
  loop
    execute format('alter table public.%I add column if not exists workspace_id uuid
                    references public.workspaces(id) on delete cascade', t.tbl);
    execute format('update public.%I set workspace_id = %L where workspace_id is null',
                   t.tbl, '00000000-0000-4000-8000-000000000001');
    execute format('alter table public.%I alter column workspace_id set not null', t.tbl);
    execute format('create index if not exists %I on public.%I(workspace_id)', t.tbl || '_workspace_idx', t.tbl);
    execute format('drop trigger if exists %I on public.%I', t.tbl || '_set_workspace', t.tbl);
    execute format('create trigger %I before insert on public.%I for each row
                    execute function public.set_workspace_id(%L)', t.tbl || '_set_workspace', t.tbl, t.hint);
  end loop;
end $$;

-- lead_discoveries: el dedupe por place_id pasa a ser POR workspace (dos
-- clientes pueden descubrir el mismo negocio).
alter table public.lead_discoveries drop constraint if exists lead_discoveries_place_id_key;
create unique index if not exists lead_discoveries_ws_place_uidx
  on public.lead_discoveries(workspace_id, place_id);

-- 6) RLS reescritas -----------------------------------------------------------
alter table public.workspaces        enable row level security;
alter table public.workspace_members enable row level security;
alter table public.platform_admins   enable row level security;

drop policy if exists "workspaces read" on public.workspaces;
create policy "workspaces read" on public.workspaces for select
  using (public.is_member(id) or public.is_platform_admin());
drop policy if exists "workspaces update" on public.workspaces;
create policy "workspaces update" on public.workspaces for update
  using (public.has_role(id, 'admin')) with check (public.has_role(id, 'admin'));
-- Plan, tope Monid e is_platform NO los toca el cliente: solo estas columnas.
revoke update on public.workspaces from authenticated, anon;
grant update (name, country, currency, updated_at) on public.workspaces to authenticated;

drop policy if exists "members read" on public.workspace_members;
create policy "members read" on public.workspace_members for select
  using (public.is_member(workspace_id));

drop policy if exists "platform_admins self" on public.platform_admins;
create policy "platform_admins self" on public.platform_admins for select
  using (user_id = auth.uid());

-- profiles: solo los de mi workspace (antes: cualquier autenticado veía todos).
drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select
  using (id = auth.uid() or public.is_user_in_workspace(public.current_workspace_id(), id));
drop policy if exists "profiles admin write" on public.profiles;
create policy "profiles admin write" on public.profiles for all
  using (public.is_admin() and public.is_user_in_workspace(public.current_workspace_id(), id))
  with check (public.is_admin() and public.is_user_in_workspace(public.current_workspace_id(), id));

-- leads
drop policy if exists "leads read" on public.leads;
create policy "leads read" on public.leads for select
  using (public.is_member(workspace_id) and (public.is_admin() or assigned_to = auth.uid()));
drop policy if exists "leads insert" on public.leads;
create policy "leads insert" on public.leads for insert
  with check (public.is_member(workspace_id)
    and public.is_user_in_workspace(workspace_id, assigned_to)
    and (public.is_admin() or assigned_to = auth.uid()));
drop policy if exists "leads update" on public.leads;
create policy "leads update" on public.leads for update
  using (public.is_member(workspace_id) and (public.is_admin() or assigned_to = auth.uid()))
  with check (public.is_member(workspace_id)
    and public.is_user_in_workspace(workspace_id, assigned_to)
    and (public.is_admin() or assigned_to = auth.uid()));
drop policy if exists "leads delete" on public.leads;
create policy "leads delete" on public.leads for delete
  using (public.is_member(workspace_id) and (public.is_admin() or assigned_to = auth.uid()));

-- contacts
drop policy if exists "contacts read" on public.contacts;
create policy "contacts read" on public.contacts for select
  using (public.is_member(workspace_id) and (public.is_admin() or exists (
    select 1 from public.leads l where l.id = lead_id and l.assigned_to = auth.uid())));
drop policy if exists "contacts write" on public.contacts;
create policy "contacts write" on public.contacts for all
  using (public.is_member(workspace_id) and (public.is_admin() or exists (
    select 1 from public.leads l where l.id = lead_id and l.assigned_to = auth.uid())))
  with check (public.is_member(workspace_id) and exists (
    select 1 from public.leads l where l.id = contacts.lead_id and l.workspace_id = contacts.workspace_id
      and (public.is_admin() or l.assigned_to = auth.uid())));

-- comments
drop policy if exists "comments read" on public.comments;
create policy "comments read" on public.comments for select
  using (public.is_member(workspace_id) and (public.is_admin() or exists (
    select 1 from public.leads l where l.id = lead_id and l.assigned_to = auth.uid())));
drop policy if exists "comments insert" on public.comments;
create policy "comments insert" on public.comments for insert
  with check (
    author_id = auth.uid()
    and public.is_member(workspace_id)
    and exists (
      select 1 from public.leads l
      where l.id = comments.lead_id and l.workspace_id = comments.workspace_id
        and (public.is_admin() or l.assigned_to = auth.uid())));
drop policy if exists "comments delete" on public.comments;
create policy "comments delete" on public.comments for delete
  using (public.is_member(workspace_id) and (public.is_admin() or author_id = auth.uid()));

-- tasks
drop policy if exists "tasks read" on public.tasks;
create policy "tasks read" on public.tasks for select
  using (public.is_member(workspace_id) and (public.is_admin() or assigned_to = auth.uid()));
drop policy if exists "tasks insert" on public.tasks;
create policy "tasks insert" on public.tasks for insert
  with check (public.is_member(workspace_id)
    and public.is_user_in_workspace(workspace_id, assigned_to)
    and (public.is_admin() or assigned_to = auth.uid()));
drop policy if exists "tasks update" on public.tasks;
create policy "tasks update" on public.tasks for update
  using (public.is_member(workspace_id) and (public.is_admin() or assigned_to = auth.uid()))
  with check (public.is_member(workspace_id)
    and public.is_user_in_workspace(workspace_id, assigned_to)
    and (public.is_admin() or assigned_to = auth.uid()));
drop policy if exists "tasks delete" on public.tasks;
create policy "tasks delete" on public.tasks for delete
  using (public.is_member(workspace_id) and (public.is_admin() or assigned_to = auth.uid()));

-- lead_searches / lead_discoveries (escritura solo service_role)
drop policy if exists "lead_searches read" on public.lead_searches;
create policy "lead_searches read" on public.lead_searches for select
  using (public.is_member(workspace_id) and (public.is_admin() or requested_by = auth.uid()));
drop policy if exists "discoveries read" on public.lead_discoveries;
create policy "discoveries read" on public.lead_discoveries for select
  using (public.is_member(workspace_id) and (public.is_admin() or assigned_to = auth.uid()));
drop policy if exists "discoveries delete" on public.lead_discoveries;
create policy "discoveries delete" on public.lead_discoveries for delete
  using (public.is_member(workspace_id) and (public.is_admin() or assigned_to = auth.uid()));

-- copilot
drop policy if exists "copilot_calls read" on public.copilot_calls;
create policy "copilot_calls read" on public.copilot_calls for select
  using (public.is_member(workspace_id) and (public.is_admin() or user_id = auth.uid()));
drop policy if exists "copilot_calls insert" on public.copilot_calls;
create policy "copilot_calls insert" on public.copilot_calls for insert
  with check (user_id = auth.uid() and public.is_member(workspace_id));
drop policy if exists "copilot_calls delete" on public.copilot_calls;
create policy "copilot_calls delete" on public.copilot_calls for delete
  using (public.is_member(workspace_id) and (public.is_admin() or user_id = auth.uid()));
drop policy if exists "copilot_memory own" on public.copilot_memory;
create policy "copilot_memory own" on public.copilot_memory for all
  using (user_id = auth.uid() and public.is_member(workspace_id))
  with check (user_id = auth.uid() and public.is_member(workspace_id));

-- daily_activity
drop policy if exists "daily_activity self" on public.daily_activity;
create policy "daily_activity self" on public.daily_activity for all
  using (public.is_member(workspace_id) and (public.is_admin() or user_id = auth.uid()))
  with check (public.is_member(workspace_id)
    and public.is_user_in_workspace(workspace_id, user_id)
    and (public.is_admin() or user_id = auth.uid()));

-- campañas / decisiones (internas del decisor; plataforma)
drop policy if exists "campaigns read" on public.prospecting_campaigns;
create policy "campaigns read" on public.prospecting_campaigns for select
  using (public.is_member(workspace_id) and (public.is_admin() or owner_id = auth.uid()));
drop policy if exists "campaigns write" on public.prospecting_campaigns;
create policy "campaigns write" on public.prospecting_campaigns for all
  using (owner_id = auth.uid() and public.is_member(workspace_id))
  with check (owner_id = auth.uid() and public.is_member(workspace_id)
    and public.is_user_in_workspace(workspace_id, assigned_to));
drop policy if exists "decisions read" on public.prospecting_decisions;
create policy "decisions read" on public.prospecting_decisions for select
  using (public.is_member(workspace_id) and public.is_admin());

-- 7) Keys por workspace (Supabase Vault) -------------------------------------
-- La tabla NO guarda el secreto: solo el id del secreto en vault.secrets y una
-- pista (últimos 4) para mostrar en la UI. Escritura/lectura del valor SOLO por
-- funciones con grant exclusivo a service_role (edge functions).
create table if not exists public.workspace_secrets (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  kind         text not null check (kind in ('llm','deepgram','netlify','smtp','monid')),
  secret_id    uuid not null,
  hint         text not null default '',
  status       text not null default 'unknown' check (status in ('unknown','ok','error')),
  status_msg   text not null default '',
  checked_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (workspace_id, kind)
);
alter table public.workspace_secrets enable row level security;
drop policy if exists "secrets meta read" on public.workspace_secrets;
create policy "secrets meta read" on public.workspace_secrets for select
  using (public.is_member(workspace_id) and public.is_admin());
revoke insert, update, delete on public.workspace_secrets from authenticated, anon;
-- secret_id no se expone al navegador.
revoke select on public.workspace_secrets from authenticated, anon;
grant select (workspace_id, kind, hint, status, status_msg, checked_at, updated_at)
  on public.workspace_secrets to authenticated;

create or replace function public.ws_secret_set(p_ws uuid, p_kind text, p_value text)
returns void language plpgsql security definer set search_path = public, vault as $$
declare
  v_id uuid;
  v_hint text := case when length(p_value) > 8 then '••••' || right(p_value, 4) else '••••' end;
begin
  if p_value is null or length(trim(p_value)) = 0 then
    raise exception 'valor vacío';
  end if;
  select secret_id into v_id from public.workspace_secrets where workspace_id = p_ws and kind = p_kind;
  if v_id is null then
    v_id := vault.create_secret(p_value, 'ws:' || p_ws || ':' || p_kind, 'key de workspace');
    insert into public.workspace_secrets (workspace_id, kind, secret_id, hint)
    values (p_ws, p_kind, v_id, v_hint);
  else
    perform vault.update_secret(v_id, p_value);
    update public.workspace_secrets
       set hint = v_hint, status = 'unknown', status_msg = '', checked_at = null, updated_at = now()
     where workspace_id = p_ws and kind = p_kind;
  end if;
end; $$;

create or replace function public.ws_secret_get(p_ws uuid, p_kind text)
returns text language sql stable security definer set search_path = public, vault as $$
  select d.decrypted_secret from vault.decrypted_secrets d
  join public.workspace_secrets s on s.secret_id = d.id
  where s.workspace_id = p_ws and s.kind = p_kind;
$$;

create or replace function public.ws_secret_delete(p_ws uuid, p_kind text)
returns void language plpgsql security definer set search_path = public, vault as $$
declare v_id uuid;
begin
  delete from public.workspace_secrets where workspace_id = p_ws and kind = p_kind
  returning secret_id into v_id;
  if v_id is not null then delete from vault.secrets where id = v_id; end if;
end; $$;

-- 8) Uso de Monid por workspace ---------------------------------------------
create table if not exists public.monid_usage (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id      uuid references public.profiles(id) on delete set null,
  action       text not null,
  provider     text not null default '',
  endpoint     text not null default '',
  run_id       text,
  cost_usd     numeric not null default 0 check (cost_usd >= 0),
  created_at   timestamptz not null default now()
);
create index if not exists monid_usage_ws_created_idx on public.monid_usage(workspace_id, created_at desc);
alter table public.monid_usage enable row level security;
drop policy if exists "monid_usage read" on public.monid_usage;
create policy "monid_usage read" on public.monid_usage for select
  using ((public.is_member(workspace_id) and public.is_admin()) or public.is_platform_admin());
revoke insert, update, delete on public.monid_usage from authenticated, anon;

-- Presupuesto del mes calendario (UTC): tope y gastado.
create or replace function public.monid_budget(p_ws uuid)
returns table (cap_usd numeric, spent_usd numeric)
language sql stable security definer set search_path = public as $$
  select w.monid_cap_usd,
         coalesce((select sum(u.cost_usd) from public.monid_usage u
                   where u.workspace_id = p_ws
                     and u.created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'), 0)
  from public.workspaces w where w.id = p_ws;
$$;

-- 9) Grants de funciones sensibles: SOLO service_role ------------------------
-- (alter default privileges da execute a authenticated/anon en funciones nuevas)
revoke execute on function public.ws_secret_set(uuid, text, text)  from public, anon, authenticated;
revoke execute on function public.ws_secret_get(uuid, text)        from public, anon, authenticated;
revoke execute on function public.ws_secret_delete(uuid, text)     from public, anon, authenticated;
revoke execute on function public.monid_budget(uuid)               from public, anon, authenticated;
revoke execute on function public.set_workspace_id()               from public, anon, authenticated;
grant  execute on function public.ws_secret_set(uuid, text, text)  to service_role;
grant  execute on function public.ws_secret_get(uuid, text)        to service_role;
grant  execute on function public.ws_secret_delete(uuid, text)     to service_role;
grant  execute on function public.monid_budget(uuid)               to service_role;

grant all on table public.workspaces, public.workspace_members, public.platform_admins,
  public.workspace_secrets, public.monid_usage to service_role;
grant select on table public.workspaces, public.workspace_members, public.platform_admins,
  public.monid_usage to authenticated;
