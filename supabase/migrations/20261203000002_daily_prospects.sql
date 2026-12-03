-- ============================================================================
-- Palanca #2 — "Tus 10 de hoy" (IDEMPOTENTE). Espejo en schema.sql.
--
--   * seller_prefs: dónde trabaja cada vendedor (rubros + ciudades) y en qué
--     combinación va la rotación diaria.
--   * daily_prospects: los negocios que la app le preparó a cada vendedor y qué
--     pasó con cada llamada. unique(user_id, place_id) = un negocio nunca se le
--     vuelve a proponer al mismo vendedor (salvo "no contestó", que se reintenta).
-- ============================================================================

create table if not exists public.seller_prefs (
  user_id      uuid primary key references public.profiles(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  niches       text[] not null default '{}' check (cardinality(niches) <= 12),
  cities       text[] not null default '{}' check (cardinality(cities) <= 8),
  daily_target int not null default 10 check (daily_target between 1 and 30),
  rotation     int not null default 0 check (rotation >= 0),
  updated_at   timestamptz not null default now()
);
drop trigger if exists seller_prefs_set_workspace on public.seller_prefs;
create trigger seller_prefs_set_workspace before insert on public.seller_prefs
  for each row execute function public.set_workspace_id('user_id');
alter table public.seller_prefs enable row level security;
drop policy if exists "seller_prefs own" on public.seller_prefs;
create policy "seller_prefs own" on public.seller_prefs for all
  using (user_id = auth.uid() and public.is_member(workspace_id))
  with check (user_id = auth.uid() and public.is_member(workspace_id));
grant select, insert, update, delete on public.seller_prefs to authenticated;
grant all on public.seller_prefs to service_role;

create table if not exists public.daily_prospects (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  day           date not null default current_date,
  place_id      text not null check (length(place_id) between 3 and 200),
  business_name text not null check (length(business_name) between 1 and 200),
  data          jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 16384),
  score         int not null default 0 check (score between 0 and 100),
  search        text check (search is null or length(search) <= 200),
  status        text not null default 'pending'
                check (status in ('pending', 'no_answer', 'interested', 'not_interested', 'sent')),
  attempts      int not null default 0 check (attempts >= 0),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_id, place_id)
);
create index if not exists daily_prospects_user_idx on public.daily_prospects(user_id, status, day desc);
drop trigger if exists daily_prospects_set_workspace on public.daily_prospects;
create trigger daily_prospects_set_workspace before insert on public.daily_prospects
  for each row execute function public.set_workspace_id('user_id');

alter table public.daily_prospects enable row level security;
drop policy if exists "daily_prospects own" on public.daily_prospects;
create policy "daily_prospects own" on public.daily_prospects for all
  using (user_id = auth.uid() and public.is_member(workspace_id))
  with check (user_id = auth.uid() and public.is_member(workspace_id));
drop policy if exists "daily_prospects admin read" on public.daily_prospects;
create policy "daily_prospects admin read" on public.daily_prospects for select
  using (public.is_member(workspace_id) and public.is_admin());
grant select, insert, update, delete on public.daily_prospects to authenticated;
grant all on public.daily_prospects to service_role;
