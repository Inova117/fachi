-- ============================================================================
-- F1.1 — Límites anti-abuso de búsqueda (Monid) por workspace
-- ----------------------------------------------------------------------------
-- IDEMPOTENTE. Espejo al final de supabase/schema.sql.
-- Decisión (fundador, 2026-11-27): 100 leads por día + 10 búsquedas por hora
-- por cliente. NULL = sin límite (workspace de plataforma).
-- El "día" se cuenta en la zona horaria del workspace.
-- ============================================================================

alter table public.workspaces add column if not exists leads_per_day int
  check (leads_per_day is null or leads_per_day >= 0);
alter table public.workspaces add column if not exists searches_per_hour int
  check (searches_per_hour is null or searches_per_hour >= 0);
alter table public.workspaces add column if not exists timezone text not null default 'America/Guayaquil';

-- Clientes: 100/día y 10/hora por defecto. La plataforma queda sin límite.
alter table public.workspaces alter column leads_per_day set default 100;
alter table public.workspaces alter column searches_per_hour set default 10;
update public.workspaces set leads_per_day = null, searches_per_hour = null where is_platform;
update public.workspaces set leads_per_day = 100 where not is_platform and leads_per_day is null;
update public.workspaces set searches_per_hour = 10 where not is_platform and searches_per_hour is null;

-- Una fila por búsqueda que descubre negocios (orchestrate / search).
create table if not exists public.monid_searches (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id      uuid references public.profiles(id) on delete set null,
  action       text not null,
  leads        int not null default 0 check (leads >= 0),
  created_at   timestamptz not null default now()
);
create index if not exists monid_searches_ws_created_idx on public.monid_searches(workspace_id, created_at desc);
alter table public.monid_searches enable row level security;
drop policy if exists "monid_searches read" on public.monid_searches;
create policy "monid_searches read" on public.monid_searches for select
  using (public.is_member(workspace_id) or public.is_platform_admin());
revoke insert, update, delete on public.monid_searches from authenticated, anon;
grant all on table public.monid_searches to service_role;
grant select on table public.monid_searches to authenticated;

-- Estado de los límites: búsquedas en la última hora y leads de "hoy" (zona
-- horaria del workspace). Solo service_role (lo usa la edge function monid).
create or replace function public.monid_limits(p_ws uuid)
returns table (leads_per_day int, searches_per_hour int, leads_today int, searches_last_hour int)
language sql stable security definer set search_path = public as $$
  select w.leads_per_day, w.searches_per_hour,
    coalesce((select sum(s.leads) from public.monid_searches s
              where s.workspace_id = p_ws
                and s.created_at >= (date_trunc('day', now() at time zone w.timezone) at time zone w.timezone)), 0)::int,
    (select count(*) from public.monid_searches s
      where s.workspace_id = p_ws and s.created_at >= now() - interval '1 hour')::int
  from public.workspaces w where w.id = p_ws;
$$;
revoke execute on function public.monid_limits(uuid) from public, anon, authenticated;
grant execute on function public.monid_limits(uuid) to service_role;

-- El cliente no puede subirse sus propios límites (solo name/country/currency).
revoke update on public.workspaces from authenticated, anon;
grant update (name, country, currency, updated_at) on public.workspaces to authenticated;
