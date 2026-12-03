-- ============================================================================
-- Zerion CRM — Supabase schema + Row Level Security  (IDEMPOTENTE)
-- ----------------------------------------------------------------------------
-- Este script es SEGURO de correr varias veces, incluso si una corrida previa
-- se aplicó a medias (p. ej. por el "Failed to fetch" durante un incidente).
-- No falla con "type ... already exists" ni "relation ... already exists".
--
-- Cómo usarlo: pégalo completo en el SQL Editor de Supabase y dale Run.
-- Al terminar, verifica con las consultas del final de este archivo.
--
-- Seguridad: los registros en Auth deben crearse SOLO por el admin (desactiva
-- "Enable sign ups" en Authentication → Providers → Email). Ver README.
--
-- NOTA (#26): este archivo y supabase/migrations/20260704000000_init.sql son
--   ESPEJOS; si editas uno, edita el otro (schema.sql = pegar en el editor SQL;
--   migrations = flujo CLI `supabase db push`).
-- NOTA (#24): leads.position no tiene lógica de "siguiente posición" en el
--   servidor; el cliente asigna max(position)+1 al crear (igual que el mock). Si
--   insertas leads por SQL directo, setea position explícitamente para no colisionar.
-- ============================================================================

create extension if not exists "pgcrypto";

-- Enum types -----------------------------------------------------------------
-- (envueltos en DO/EXCEPTION para que un re-run no truene si ya existen)
do $$ begin
  create type role_t as enum ('admin','employee');
exception when duplicate_object then null; end $$;

do $$ begin
  -- Pipeline v2 (ago 2026): etapas = PRÓXIMA ACCIÓN con fecha, no temperatura.
  -- Los valores legacy (frio..no-acepto) quedan al final por compatibilidad con
  -- restores viejos; PG no permite borrar valores de enum.
  create type temperature_t as enum ('nuevo','en-contacto','demo-enviada','negociando','cliente','reactivacion','perdido','frio','tibio','caliente','reunion','no-acepto');
exception when duplicate_object then null; end $$;

-- Migración (bases existentes): etapa demo-first "vio su página hecha y no la
-- compró" — cerrado pero reactivable a 90 días. Idempotente.
alter type temperature_t add value if not exists 'no-acepto' before 'perdido';

-- Pipeline v2 (ago 2026): las etapas nuevas del embudo demo-first. No-op en
-- bases frescas (ya vienen en el create type) y agregan en las existentes.
alter type temperature_t add value if not exists 'en-contacto' after 'nuevo';
alter type temperature_t add value if not exists 'demo-enviada' after 'en-contacto';
alter type temperature_t add value if not exists 'negociando' after 'demo-enviada';
alter type temperature_t add value if not exists 'reactivacion' after 'cliente';

do $$ begin
  create type source_t as enum ('linkedin','instagram','email','whatsapp','referido','web','evento','llamada','scraper','otro');
exception when duplicate_object then null; end $$;

-- Parche idempotente: agrega 'scraper' a source_t en BDs ya creadas sin ese valor
-- (integración ZerionScraperAI → CRM). ADD VALUE IF NOT EXISTS es no-op si ya existe.
alter type source_t add value if not exists 'scraper';

-- Parche idempotente: agrega 'meta' a source_t (integración Facebook/Meta Lead
-- Ads → CRM vía webhook leadgen). No-op si ya existe.
alter type source_t add value if not exists 'meta';

do $$ begin
  create type cadence_t as enum ('daily','weekly','monthly');
exception when duplicate_object then null; end $$;

do $$ begin
  create type activity_t as enum ('comment','stage_change','contact','meeting');
exception when duplicate_object then null; end $$;

do $$ begin
  create type service_t as enum ('web','app','ecommerce','branding','marketing','mantenimiento','consultoria','otro');
  alter type service_t add value if not exists 'aaas';
exception when duplicate_object then null; end $$;

-- Profiles (1:1 con auth.users) ----------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key references auth.users on delete cascade,
  email        text not null unique,
  name         text not null,
  role         role_t not null default 'employee',
  avatar_color text not null default '#6366f1',
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

-- Leads ----------------------------------------------------------------------
create table if not exists public.leads (
  id              uuid primary key default gen_random_uuid(),
  company         text not null,
  contact_name    text default '',
  role            text default '',
  email           text default '',
  phone           text default '',
  website         text default '',
  industry        text default '',
  source          source_t not null default 'otro',
  channel         text default '',
  reason          text default '',
  script          text not null default '',
  temperature     temperature_t not null default 'nuevo',
  service         service_t not null default 'otro',
  value           numeric not null default 0,
  mrr             numeric not null default 0,
  position        int not null default 0,
  assigned_to     uuid not null references public.profiles(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  last_contact_at timestamptz,
  meeting_at      timestamptz,
  -- Pipeline v2: sistema de seguimiento con fecha (vista HOY).
  next_action_at  timestamptz,
  touch           int not null default 0,
  enrichment      jsonb
);

-- Enriquecimiento del scraper (rating, ciudad, segmento, whatsapp, score) para
-- BDs ya creadas. Alimenta las tarjetas del Lead Finder. (integración ScraperAI)
alter table public.leads add column if not exists enrichment jsonb;
create index if not exists leads_assigned_idx    on public.leads(assigned_to);
create index if not exists leads_temperature_idx on public.leads(temperature);
-- For DBs where the leads table already exists (create-if-not-exists won't alter it):
alter table public.leads add column if not exists service service_t not null default 'otro';
alter table public.leads add column if not exists mrr numeric not null default 0;
-- Guion de llamada específico por prospecto (Sales Copilot): se lee en pantalla
-- durante la llamada; '' = se usa el guion genérico Hormozi.
alter table public.leads add column if not exists script text not null default '';

-- Pipeline v2 (ago 2026): seguimiento con fecha + contador de toque. Idempotente
-- para bases existentes; la vista HOY trabaja con next_action_at.
alter table public.leads add column if not exists next_action_at timestamptz;
alter table public.leads add column if not exists touch int not null default 0;

-- Migración de DATOS (filas viejas → etapas v2) vive aparte en
-- migrations/20260814000001_pipeline_v2_data.sql: los valores de enum nuevos
-- no se pueden usar en la misma transacción que los agrega (error 55P04).
-- Igual la app normaliza filas legacy al leer (LEGACY_TEMP_MAP), así que
-- aplicar ese archivo es limpieza opcional.

-- Integración Meta (Facebook): id de lead que Meta genera (15-17 dígitos) y el
-- click id (fbclid/fbc). Llaves de match de máxima prioridad para la Conversions
-- API; meta_lead_id lo puebla el webhook de Lead Ads al entrar el prospecto.
alter table public.leads add column if not exists meta_lead_id text;
alter table public.leads add column if not exists fbclid       text;
-- Un lead de Meta es único por su leadgen_id: evita duplicar si el webhook
-- reintenta (Meta reenvía si no respondes 200 en ~20s). Índice parcial: solo
-- aplica a filas con meta_lead_id, así los leads no-Meta (NULL) no colisionan.
create unique index if not exists leads_meta_lead_id_uidx
  on public.leads(meta_lead_id) where meta_lead_id is not null;

-- Comments / activity --------------------------------------------------------
-- author_id is ON DELETE SET NULL: deleting an ex-employee must not be blocked by
-- their past comments; the history stays and the UI shows "Usuario eliminado". (#17)
create table if not exists public.comments (
  id         uuid primary key default gen_random_uuid(),
  lead_id    uuid not null references public.leads(id) on delete cascade,
  author_id  uuid references public.profiles(id) on delete set null,
  type       activity_t not null default 'comment',
  body       text not null,
  created_at timestamptz not null default now()
);
create index if not exists comments_lead_idx on public.comments(lead_id);
-- For DBs where the table already exists (create-if-not-exists won't alter it):
alter table public.comments alter column author_id drop not null;
do $$ begin
  alter table public.comments drop constraint if exists comments_author_id_fkey;
  alter table public.comments add constraint comments_author_id_fkey
    foreign key (author_id) references public.profiles(id) on delete set null;
exception when others then null; end $$;

-- NOTE: leads.assigned_to and tasks.assigned_to are NOT NULL with the default
-- ON DELETE (RESTRICT) on purpose: you must REASSIGN a user's leads/tasks before
-- deleting them (the app / Edge Function does this), so a delete can never orphan
-- rows with an invalid owner. (bug #17 companion)

-- Contacts (people/stakeholders at an account) ------------------------------
create table if not exists public.contacts (
  id         uuid primary key default gen_random_uuid(),
  lead_id    uuid not null references public.leads(id) on delete cascade,
  name       text not null,
  role       text default '',
  email      text default '',
  phone      text default '',
  created_at timestamptz not null default now()
);
create index if not exists contacts_lead_idx on public.contacts(lead_id);

-- Tasks ----------------------------------------------------------------------
create table if not exists public.tasks (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  notes        text default '',
  cadence      cadence_t not null default 'daily',
  done         boolean not null default false,
  assigned_to  uuid not null references public.profiles(id),
  lead_id      uuid references public.leads(id) on delete set null,
  due_date     timestamptz,
  created_at   timestamptz not null default now(),
  completed_at timestamptz,
  recurring    boolean not null default false,
  target       numeric not null default 0,
  progress     numeric not null default 0,
  period_key   text
);
create index if not exists tasks_assigned_idx on public.tasks(assigned_to);
-- For DBs where the tasks table already exists (create-if-not-exists won't alter it):
alter table public.tasks add column if not exists recurring  boolean not null default false;
alter table public.tasks add column if not exists target     numeric not null default 0;
alter table public.tasks add column if not exists progress   numeric not null default 0;
alter table public.tasks add column if not exists period_key text;

-- Lead Finder searches (async Apify jobs) ------------------------------------
-- One row per "Buscar leads". The Edge Function starts an Apify run, records it
-- here, and the app polls until status=done. Escrituras SOLO por la Edge
-- Function (service_role); el usuario únicamente lee las suyas.
create table if not exists public.lead_searches (
  id            uuid primary key default gen_random_uuid(),
  apify_run_id  text,
  requested_by  uuid not null references public.profiles(id),
  assigned_to   uuid not null references public.profiles(id),
  business_type text not null,
  location      text not null,
  status        text not null default 'running', -- running | ingesting | done | failed
  error         text,
  found         int not null default 0,
  inserted      int not null default 0,
  duplicates    int not null default 0,
  no_website    int not null default 0,
  results       jsonb, -- candidatos encontrados (aún NO guardados como leads)
  created_at    timestamptz not null default now(),
  finished_at   timestamptz
);
create index if not exists lead_searches_by_idx on public.lead_searches(requested_by);
alter table public.lead_searches add column if not exists results jsonb;

-- Lead Finder discoveries (persistentes) -------------------------------------
-- Cada negocio ENCONTRADO por el scraper, aunque no se guarde como lead. Sirve
-- para (a) no repetir negocios en corridas futuras y (b) la pestaña "Descubiertos".
-- "Guardado" NO se guarda aquí: se deriva casando place_id contra los leads.
-- Inserta SOLO la Edge Function (service_role); el usuario lee/borra los suyos.
create table if not exists public.lead_discoveries (
  id            uuid primary key default gen_random_uuid(),
  place_id      text not null unique,
  discovered_by uuid not null references public.profiles(id),
  assigned_to   uuid not null references public.profiles(id),
  company       text not null,
  contact_name  text default '',
  role          text default '',
  email         text default '',
  phone         text default '',
  website       text default '',
  industry      text default '',
  channel       text default '',
  reason        text default '',
  service       service_t not null default 'otro',
  enrichment    jsonb,
  created_at    timestamptz not null default now()
);
create index if not exists lead_discoveries_assigned_idx on public.lead_discoveries(assigned_to);

-- ---------------------------------------------------------------------------
-- Helper: ¿el usuario actual es admin?
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
--   * Admin: lectura/escritura total.
--   * Empleado: solo las filas asignadas a él.
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.leads    enable row level security;
alter table public.contacts enable row level security;
alter table public.comments enable row level security;
alter table public.tasks    enable row level security;
alter table public.lead_searches enable row level security;
alter table public.lead_discoveries enable row level security;

-- profiles
drop policy if exists "profiles read"        on public.profiles;
create policy "profiles read"        on public.profiles for select using (auth.role() = 'authenticated');
drop policy if exists "profiles admin write" on public.profiles;
create policy "profiles admin write" on public.profiles for all   using (public.is_admin()) with check (public.is_admin());

-- leads
drop policy if exists "leads read"   on public.leads;
create policy "leads read"   on public.leads for select
  using (public.is_admin() or assigned_to = auth.uid());
drop policy if exists "leads insert" on public.leads;
create policy "leads insert" on public.leads for insert
  with check (public.is_admin() or assigned_to = auth.uid());
drop policy if exists "leads update" on public.leads;
create policy "leads update" on public.leads for update
  using (public.is_admin() or assigned_to = auth.uid())
  with check (public.is_admin() or assigned_to = auth.uid());
drop policy if exists "leads delete" on public.leads;
create policy "leads delete" on public.leads for delete
  using (public.is_admin() or assigned_to = auth.uid());

-- contacts: readable/writable by admin or the owner of the parent lead
drop policy if exists "contacts read"  on public.contacts;
create policy "contacts read"  on public.contacts for select
  using (public.is_admin() or exists (
    select 1 from public.leads l where l.id = lead_id and l.assigned_to = auth.uid()));
drop policy if exists "contacts write" on public.contacts;
create policy "contacts write" on public.contacts for all
  using (public.is_admin() or exists (
    select 1 from public.leads l where l.id = lead_id and l.assigned_to = auth.uid()))
  with check (public.is_admin() or exists (
    select 1 from public.leads l where l.id = lead_id and l.assigned_to = auth.uid()));

-- comments
drop policy if exists "comments read"   on public.comments;
create policy "comments read"   on public.comments for select
  using (public.is_admin() or exists (
    select 1 from public.leads l where l.id = lead_id and l.assigned_to = auth.uid()));
drop policy if exists "comments insert" on public.comments;
create policy "comments insert" on public.comments for insert
  with check (
    author_id = auth.uid()
    and exists (
      select 1 from public.leads l
      where l.id = lead_id and (public.is_admin() or l.assigned_to = auth.uid())
    )
  );
drop policy if exists "comments delete" on public.comments;
create policy "comments delete" on public.comments for delete
  using (public.is_admin() or author_id = auth.uid());

-- tasks
drop policy if exists "tasks read"   on public.tasks;
create policy "tasks read"   on public.tasks for select
  using (public.is_admin() or assigned_to = auth.uid());
drop policy if exists "tasks insert" on public.tasks;
create policy "tasks insert" on public.tasks for insert
  with check (public.is_admin() or assigned_to = auth.uid());
drop policy if exists "tasks update" on public.tasks;
create policy "tasks update" on public.tasks for update
  using (public.is_admin() or assigned_to = auth.uid())
  with check (public.is_admin() or assigned_to = auth.uid());
drop policy if exists "tasks delete" on public.tasks;
create policy "tasks delete" on public.tasks for delete
  using (public.is_admin() or assigned_to = auth.uid());

-- lead_searches: cada quien lee sus búsquedas (admin todas). Escritura solo por
-- la Edge Function (service_role) — sin policy de write para authenticated.
drop policy if exists "lead_searches read" on public.lead_searches;
create policy "lead_searches read" on public.lead_searches for select
  using (public.is_admin() or requested_by = auth.uid());

-- lead_discoveries: el usuario lee/borra lo suyo (admin todo). El insert lo hace
-- la Edge Function con service_role (sin policy de insert para authenticated).
-- Igual que leads: el admin ve/borra todo; el empleado solo lo asignado a él.
drop policy if exists "discoveries read" on public.lead_discoveries;
create policy "discoveries read" on public.lead_discoveries for select
  using (public.is_admin() or assigned_to = auth.uid());
drop policy if exists "discoveries delete" on public.lead_discoveries;
create policy "discoveries delete" on public.lead_discoveries for delete
  using (public.is_admin() or assigned_to = auth.uid());

-- ---------------------------------------------------------------------------
-- Mantener updated_at fresco en leads
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;

drop trigger if exists leads_touch on public.leads;
create trigger leads_touch before update on public.leads
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- GRANTS (CRÍTICO) — sin esto PostgREST devuelve "42501 permission denied".
-- Toda la app corre autenticada; RLS filtra las filas. anon no necesita nada
-- (el login usa la Auth API, no la REST API).
-- ---------------------------------------------------------------------------
grant usage on schema public to authenticated;
grant all on all tables in schema public to authenticated;
grant all on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
-- Que las tablas/funciones FUTURAS también hereden el grant:
alter default privileges in schema public grant all on tables to authenticated;
alter default privileges in schema public grant all on sequences to authenticated;
alter default privileges in schema public grant execute on functions to authenticated;

-- service_role: lo usan las Edge Functions (find-leads, admin-users) para
-- escribir saltando RLS. Salta las POLÍTICAS, pero NO el GRANT de tabla, así que
-- hay que dárselo explícito — incluidas las tablas nuevas (p. ej. lead_searches).
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

-- ---------------------------------------------------------------------------
-- Al crear un usuario en Auth (dashboard o Edge Function) se crea su perfil
-- automáticamente. El rol/nombre/color salen de user_metadata. (Cuentas SOLO por
-- el admin: recuerda desactivar "Enable sign ups" en Auth → Providers → Email.)
-- ---------------------------------------------------------------------------
-- ============================================================================
-- SALES COPILOT — llamadas grabadas (transcript + coaching) y memoria del nicho
-- ============================================================================
-- Cada llamada queda completa (transcript, resumen, stats, coaching) para
-- revisarla después; copilot_memory es el documento de lecciones acumuladas
-- que el propio coach mantiene y que se inyecta en las llamadas siguientes.

create table if not exists public.copilot_calls (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid not null references public.leads(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  transcript  text not null default '',
  summary     text not null default '',
  temperature text not null default '',
  next_action text not null default '',
  stats       text not null default '',
  coaching    text not null default '',
  created_at  timestamptz not null default now()
);
-- `outcome`: el resultado ESTRUCTURADO de la llamada (stats es texto para leer;
-- esto es para MEDIR). Alimenta el dashboard de métricas: embudo contacto →
-- oferta → hora amarrada → cierre, cash cobrado y A/B de aperturas.
--   { apertura:'A'|'B', durationMin, contacto, llegoAOferta, horaAmarrada,
--     cerrado, cashCollected, objeciones:{id:n}, ticket, perdidos, momentos:[] }
alter table public.copilot_calls add column if not exists outcome jsonb;
create index if not exists copilot_calls_lead_idx on public.copilot_calls (lead_id, created_at desc);
-- El dashboard consulta "mis llamadas de los últimos N días", no por lead.
create index if not exists copilot_calls_user_idx on public.copilot_calls (user_id, created_at desc);

create table if not exists public.copilot_memory (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  memory     text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.copilot_calls  enable row level security;
alter table public.copilot_memory enable row level security;

drop policy if exists "copilot_calls read"  on public.copilot_calls;
create policy "copilot_calls read"  on public.copilot_calls for select
  using (public.is_admin() or user_id = auth.uid());
drop policy if exists "copilot_calls insert" on public.copilot_calls;
create policy "copilot_calls insert" on public.copilot_calls for insert
  with check (user_id = auth.uid());
drop policy if exists "copilot_calls delete" on public.copilot_calls;
create policy "copilot_calls delete" on public.copilot_calls for delete
  using (public.is_admin() or user_id = auth.uid());

drop policy if exists "copilot_memory own" on public.copilot_memory;
create policy "copilot_memory own" on public.copilot_memory for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name, role, avatar_color)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    coalesce((new.raw_user_meta_data->>'role')::role_t, 'employee'),
    coalesce(new.raw_user_meta_data->>'avatar_color', '#6366f1')
  )
  on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- ROADMAP ZERION (Guía Diaria V1) — módulo personal del fundador (12 semanas)
-- ----------------------------------------------------------------------------
-- 5 tablas con owner_id. RLS "solo el dueño": es personal de Martín (admin id
-- 117mgd…); no usa is_admin(), así que NI empleados NI otros admins lo ven.
-- Espejo de supabase/migrations/20260812000000_roadmap.sql (NOTA #26).
-- ============================================================================

-- Diario: captura diaria, fuente de verdad (hoja DIARIO del Excel) ------------
create table if not exists public.roadmap_days (
  owner_id    uuid not null references public.profiles(id) on delete cascade,
  day         date not null,
  contacts    int not null default 0,
  demos       int not null default 0,
  webs        int not null default 0,
  aaas        int not null default 0,
  income      numeric not null default 0,
  content     boolean not null default false,
  notes       text not null default '',
  updated_at  timestamptz not null default now(),
  primary key (owner_id, day)
);

-- Actividades del roadmap (hoja ROADMAP: 16 filas, 2 gates) ------------------
create table if not exists public.roadmap_activities (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles(id) on delete cascade,
  week        int not null,
  phase       text not null,
  title       text not null,
  responsible text not null default 'Martin',
  due_date    date,
  status      text not null default 'pendiente',
  is_gate     boolean not null default false,
  sort        int not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists roadmap_activities_owner_idx on public.roadmap_activities(owner_id, week, sort);
-- v2 (merge con ROADMAP-ZERION-12-SEMANAS.md): horas estimadas + reparto de trabajo
alter table public.roadmap_activities add column if not exists hours   int  not null default 0;
alter table public.roadmap_activities add column if not exists reparto text not null default 'verde';

-- Clientes con mensualidad (hoja FINANZAS → MRR actual) ----------------------
create table if not exists public.roadmap_clients (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles(id) on delete cascade,
  name        text not null,
  product     text not null default 'web',
  start_date  date,
  setup       numeric not null default 0,
  monthly     numeric not null default 0,
  status      text not null default 'activo',
  notes       text not null default '',
  created_at  timestamptz not null default now()
);
create index if not exists roadmap_clients_owner_idx on public.roadmap_clients(owner_id);

-- Caja: ingresos y egresos (hoja FINANZAS → CAJA) ----------------------------
create table if not exists public.roadmap_cash (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles(id) on delete cascade,
  day         date not null default now()::date,
  concept     text not null default '',
  income      numeric not null default 0,
  expense     numeric not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists roadmap_cash_owner_idx on public.roadmap_cash(owner_id, day desc);

-- Meta del módulo: metas mensuales, pitch, reserva, planStart -----------------
create table if not exists public.roadmap_meta (
  owner_id    uuid primary key references public.profiles(id) on delete cascade,
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

alter table public.roadmap_days       enable row level security;
alter table public.roadmap_activities enable row level security;
alter table public.roadmap_clients    enable row level security;
alter table public.roadmap_cash       enable row level security;
alter table public.roadmap_meta       enable row level security;

drop policy if exists "roadmap_days own"       on public.roadmap_days;
create policy "roadmap_days own"       on public.roadmap_days       for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "roadmap_activities own" on public.roadmap_activities;
create policy "roadmap_activities own" on public.roadmap_activities for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "roadmap_clients own"    on public.roadmap_clients;
create policy "roadmap_clients own"    on public.roadmap_clients    for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "roadmap_cash own"       on public.roadmap_cash;
create policy "roadmap_cash own"       on public.roadmap_cash       for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "roadmap_meta own"       on public.roadmap_meta;
create policy "roadmap_meta own"       on public.roadmap_meta       for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- ---------------------------------------------------------------------------
-- daily_activity: check-in diario del vendedor (supervisión del equipo)
-- Un registro por vendedor y día. RLS: cada quien escribe SOLO su día; el
-- admin lee/edita todo (supervisión). Espejo de
-- migrations/20260813000000_daily_activity.sql.
-- ---------------------------------------------------------------------------
create table if not exists public.daily_activity (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  day        date not null,
  calls      int  not null default 0,
  contacts   int  not null default 0,
  demos      int  not null default 0,
  closes     int  not null default 0,
  notes      text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, day)
);
create index if not exists daily_activity_user_day_idx on public.daily_activity(user_id, day desc);
alter table public.daily_activity enable row level security;
drop policy if exists "daily_activity self" on public.daily_activity;
create policy "daily_activity self" on public.daily_activity for all
  using (public.is_admin() or user_id = auth.uid())
  with check (public.is_admin() or user_id = auth.uid());

-- Prospección automática diaria: campañas configurables ---------------------
create table if not exists public.prospecting_campaigns (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.profiles(id),
  name            text not null default '',
  niche           text not null,
  location        text not null,
  limit_per_day   int  not null default 30,
  thresholds      jsonb not null default '{"web":70,"aaas":70}',
  assigned_to     uuid not null references public.profiles(id),
  active          boolean not null default true,
  demo_agent_url  text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
alter table public.prospecting_campaigns enable row level security;
drop policy if exists "campaigns read" on public.prospecting_campaigns;
create policy "campaigns read" on public.prospecting_campaigns for select
  using (public.is_admin() or owner_id = auth.uid());
drop policy if exists "campaigns write" on public.prospecting_campaigns;
create policy "campaigns write" on public.prospecting_campaigns for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Espejo de supabase/migrations/20260817000000_prospecting_decisions.sql (Fase D).
create table if not exists public.prospecting_decisions (
  id           uuid primary key default gen_random_uuid(),
  niche        text not null,
  city         text not null,
  service      text not null default 'web',
  priority     int  not null default 50,
  reason       text not null default '',
  found        int  not null default 0,
  created      int  not null default 0,
  discoveries  int  not null default 0,
  created_at   timestamptz not null default now()
);
alter table public.prospecting_decisions enable row level security;
drop policy if exists "decisions read" on public.prospecting_decisions;
create policy "decisions read" on public.prospecting_decisions for select
  using (public.is_admin());

-- ============================================================================
-- Minero de Prospectos del fundador (sistema personal de outreach, solo él).
-- owner_id = auth.uid() (NO is_admin): ni empleados NI otros admins lo ven.
-- Espejo de supabase/migrations/20260826000000_prospectos.sql.
-- ============================================================================
create table if not exists public.prospectos (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles(id) on delete cascade,
  company     text not null,
  segment     text not null default 'otro',
  city        text not null default 'Quito',
  pais        text not null default 'Ecuador',
  size        text,
  website     text,
  contact     jsonb not null default '{}'::jsonb,
  score       numeric not null default 0,
  temperatura text not null default 'tibio',
  objetivo    boolean not null default true,
  gap         text,
  notas       text,
  technical   jsonb,
  source      text not null default 'manual',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists prospectos_owner_idx on public.prospectos(owner_id, score desc);
alter table public.prospectos add column if not exists senales jsonb;
alter table public.prospectos enable row level security;
drop policy if exists "prospectos own" on public.prospectos;
create policy "prospectos own" on public.prospectos for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());
grant all on table public.prospectos to authenticated;
grant all on table public.prospectos to service_role;

-- ============================================================================
-- VERIFICACIÓN — corre esto después para confirmar que todo quedó bien:
--
--   select table_name from information_schema.tables
--   where table_schema = 'public' order by 1;
--   -- Debe listar: comments, contacts, copilot_calls, copilot_memory,
--   --   daily_activity, leads, lead_discoveries, lead_searches, profiles,
--   --   prospecting_campaigns, prospecting_decisions, prospectos,
--   --   roadmap_activities, roadmap_cash, roadmap_clients, roadmap_days,
--   --   roadmap_meta, tasks
--
--   select count(*) as policies from pg_policies where schemaname = 'public';
--   -- Debe dar: 32 (22 base + 5 del roadmap + 1 de daily_activity + 2 de campaigns + 1 de decisions + 1 de prospectos)
-- ============================================================================

-- >>> F1 MULTI-WORKSPACE (espejo de migrations/20261127000000_workspaces.sql) <<<
-- scripts/test-rls.sh aplica schema.sql HASTA esta marca para simular la base previa a F1.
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

-- ============================================================================
-- F1.2 — Tope mensual de Monid por cliente: $25 USD (decisión del fundador,
-- 2026-11-27). Red de seguridad sobre los límites diarios (100 leads/día,
-- 10 búsquedas/hora). La plataforma sigue sin tope (NULL).
-- IDEMPOTENTE. Espejo al final de supabase/schema.sql.
-- ============================================================================
alter table public.workspaces alter column monid_cap_usd set default 25;
update public.workspaces set monid_cap_usd = null where is_platform;
update public.workspaces set monid_cap_usd = 25 where not is_platform and monid_cap_usd is null;

-- ============================================================================
-- >>> AUDITORÍA 2026-12-02 (espejo de migrations/20261202000000_audit_fixes.sql) <<<
-- ============================================================================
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

-- ============================================================================
-- >>> ALTA VÍA app_metadata (espejo de migrations/20261202000001_membership_on_app_metadata.sql) <<<
-- ============================================================================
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

-- ============================================================================
-- >>> SEMANA 2: VISTAS PREVIAS (espejo de migrations/20261203000000_site_previews.sql) <<<
-- ============================================================================
-- ============================================================================
-- Semana 2 — Links de vista previa de webs + registro de visitas (IDEMPOTENTE).
-- Espejo en schema.sql.
--
--   * site_previews: una web de muestra por negocio y workspace. Guarda los
--     DATOS (jsonb), nunca HTML: la función de Netlify /w/<slug> arma la web con
--     el render del producto (todo escapado + CSP sin scripts). Así nadie puede
--     servir HTML propio desde nuestro dominio.
--   * slug impredecible: nombre + 10 hex aleatorios.
--   * site_preview_views: una fila por visita real (sin bots, sin el vendedor),
--     deduplicada por visitante cada 30 min. La escribe SOLO site_preview_open.
--   * site_preview_open(slug, visitante, contar): la única puerta pública (anon),
--     la usa la función de Netlify para leer los datos y registrar la visita.
-- ============================================================================

create or replace function public.preview_slug(p_name text)
returns text language sql volatile set search_path = public as $$
  select coalesce(nullif(left(trim(both '-' from regexp_replace(
           lower(translate(coalesce(p_name, ''), 'ÁÉÍÓÚÜÑáéíóúüñÀÈÌÒÙàèìòùÇç', 'AEIOUUNaeiouunAEIOUaeiouCc')),
           '[^a-z0-9]+', '-', 'g')), 40), ''), 'web')
         || '-' || substr(md5(gen_random_uuid()::text), 1, 10);
$$;

create table if not exists public.site_previews (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces(id) on delete cascade,
  created_by      uuid not null references public.profiles(id) on delete cascade,
  slug            text not null unique check (slug ~ '^[a-z0-9-]{3,80}$'),
  place_id        text check (place_id is null or length(place_id) <= 200),
  business_name   text not null check (length(business_name) between 1 and 200),
  phone           text check (phone is null or length(phone) <= 40),
  niche_key       text check (niche_key is null or niche_key ~ '^[a-z]{2,20}$'),
  data            jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 32768),
  sent_at         timestamptz,
  views           int not null default 0,
  first_viewed_at timestamptz,
  last_viewed_at  timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- Una web por negocio y workspace (place_id NULL = sin dedupe).
  unique (workspace_id, place_id)
);
create index if not exists site_previews_ws_idx on public.site_previews(workspace_id, last_viewed_at desc nulls last);

create or replace function public.site_previews_defaults()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.slug := public.preview_slug(new.business_name);   -- el cliente no elige el slug
    new.views := 0; new.first_viewed_at := null; new.last_viewed_at := null;
  end if;
  new.updated_at := now();
  return new;
end; $$;
drop trigger if exists site_previews_defaults on public.site_previews;
create trigger site_previews_defaults before insert or update on public.site_previews
  for each row execute function public.site_previews_defaults();
-- workspace_id: del usuario en sesión (o de created_by con service_role).
drop trigger if exists site_previews_set_workspace on public.site_previews;
create trigger site_previews_set_workspace before insert on public.site_previews
  for each row execute function public.set_workspace_id('created_by');

create table if not exists public.site_preview_views (
  id           bigserial primary key,
  preview_id   uuid not null references public.site_previews(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  visitor      text not null,
  viewed_at    timestamptz not null default now()
);
create index if not exists site_preview_views_preview_idx on public.site_preview_views(preview_id, viewed_at desc);

-- RLS -------------------------------------------------------------------------
alter table public.site_previews enable row level security;
alter table public.site_preview_views enable row level security;

drop policy if exists "site_previews read" on public.site_previews;
create policy "site_previews read" on public.site_previews for select
  using (public.is_member(workspace_id) and (public.is_admin() or created_by = auth.uid()));
drop policy if exists "site_previews insert" on public.site_previews;
create policy "site_previews insert" on public.site_previews for insert
  with check (created_by = auth.uid() and public.is_member(workspace_id));
drop policy if exists "site_previews update" on public.site_previews;
create policy "site_previews update" on public.site_previews for update
  using (public.is_member(workspace_id) and (public.is_admin() or created_by = auth.uid()))
  with check (public.is_member(workspace_id) and (public.is_admin() or created_by = auth.uid()));
drop policy if exists "site_previews delete" on public.site_previews;
create policy "site_previews delete" on public.site_previews for delete
  using (public.is_member(workspace_id) and (public.is_admin() or created_by = auth.uid()));

-- El cliente edita los datos; las visitas y el slug solo los toca el servidor.
revoke insert, update on public.site_previews from authenticated, anon;
grant insert (place_id, business_name, phone, niche_key, data, created_by, workspace_id) on public.site_previews to authenticated;
grant update (business_name, phone, niche_key, data, sent_at) on public.site_previews to authenticated;
grant select, delete on public.site_previews to authenticated;

drop policy if exists "site_preview_views read" on public.site_preview_views;
create policy "site_preview_views read" on public.site_preview_views for select
  using (public.is_member(workspace_id) and exists (
    select 1 from public.site_previews p where p.id = preview_id
      and (public.is_admin() or p.created_by = auth.uid())));
revoke insert, update, delete on public.site_preview_views from authenticated, anon;
grant select on public.site_preview_views to authenticated;
grant all on public.site_previews, public.site_preview_views to service_role;
grant usage, select on sequence public.site_preview_views_id_seq to service_role;

-- La puerta pública ----------------------------------------------------------
create or replace function public.site_preview_open(p_slug text, p_visitor text, p_count boolean)
returns table (data jsonb, niche_key text, business_name text)
language plpgsql volatile security definer set search_path = public as $$
declare v record;
begin
  if p_slug is null or p_slug !~ '^[a-z0-9-]{3,80}$' then return; end if;
  select s.id, s.workspace_id, s.data, s.niche_key, s.business_name into v
  from public.site_previews s where s.slug = p_slug;
  if not found then return; end if;

  if p_count and p_visitor ~ '^[a-f0-9]{16,64}$' and not exists (
       select 1 from public.site_preview_views w
       where w.preview_id = v.id and w.visitor = p_visitor and w.viewed_at > now() - interval '30 minutes')
     -- Tope anti-inflado: como mucho 200 visitas registradas por web y día.
     and (select count(*) from public.site_preview_views w
          where w.preview_id = v.id and w.viewed_at > now() - interval '1 day') < 200 then
    insert into public.site_preview_views (preview_id, workspace_id, visitor) values (v.id, v.workspace_id, p_visitor);
    update public.site_previews
       set views = views + 1,
           first_viewed_at = coalesce(first_viewed_at, now()),
           last_viewed_at = now()
     where id = v.id;
  end if;
  return query select v.data, v.niche_key, v.business_name;
end; $$;
revoke execute on function public.site_preview_open(text, text, boolean) from public;
grant execute on function public.site_preview_open(text, text, boolean) to anon, authenticated, service_role;
revoke execute on function public.site_previews_defaults() from public, anon, authenticated;

-- ============================================================================
-- >>> PALANCA #1: OFERTA + "QUIERO ESTA WEB" (espejo de migrations/20261203000001_site_requests.sql) <<<
-- ============================================================================
-- ============================================================================
-- Palanca #1 — "La web de muestra se vende sola" (IDEMPOTENTE). Espejo en schema.sql.
--
--   * seller_offers: la oferta de CADA vendedor (precio único + hosting ANUAL +
--     su propio link de cobro). Nosotros no procesamos ese dinero: solo mostramos
--     el link (https obligatorio) en la web de muestra.
--   * site_preview_requests: "Quiero esta web" — el dueño del negocio deja nombre
--     y teléfono desde /w/<slug>. Escritura SOLO por site_preview_request (anon,
--     security definer) con validación y topes anti-spam.
--   * site_preview_open devuelve además la oferta del creador de la web.
-- ============================================================================

-- 1) Oferta del vendedor -----------------------------------------------------
create table if not exists public.seller_offers (
  user_id         uuid primary key references public.profiles(id) on delete cascade,
  workspace_id    uuid not null references public.workspaces(id) on delete cascade,
  price_once      numeric check (price_once is null or (price_once >= 0 and price_once < 100000000)),
  hosting_yearly  numeric check (hosting_yearly is null or (hosting_yearly >= 0 and hosting_yearly < 100000000)),
  currency        text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  payment_url     text check (payment_url is null or (payment_url ~ '^https://[^\s<>"'']+$' and length(payment_url) <= 500)),
  payment_note    text check (payment_note is null or length(payment_note) <= 200),
  updated_at      timestamptz not null default now()
);
drop trigger if exists seller_offers_set_workspace on public.seller_offers;
create trigger seller_offers_set_workspace before insert on public.seller_offers
  for each row execute function public.set_workspace_id('user_id');

alter table public.seller_offers enable row level security;
drop policy if exists "seller_offers own" on public.seller_offers;
create policy "seller_offers own" on public.seller_offers for all
  using (user_id = auth.uid() and public.is_member(workspace_id))
  with check (user_id = auth.uid() and public.is_member(workspace_id));
drop policy if exists "seller_offers admin read" on public.seller_offers;
create policy "seller_offers admin read" on public.seller_offers for select
  using (public.is_member(workspace_id) and public.is_admin());
grant select, insert, update, delete on public.seller_offers to authenticated;
grant all on public.seller_offers to service_role;

-- 2) Solicitudes "Quiero esta web" --------------------------------------------
alter table public.site_previews add column if not exists requests int not null default 0;
alter table public.site_previews add column if not exists last_request_at timestamptz;

create table if not exists public.site_preview_requests (
  id           uuid primary key default gen_random_uuid(),
  preview_id   uuid not null references public.site_previews(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name         text not null check (length(name) between 2 and 80),
  phone        text not null check (phone ~ '^\+?[0-9 ()-]{7,24}$'),
  message      text check (message is null or length(message) <= 500),
  visitor      text not null,
  status       text not null default 'new' check (status in ('new', 'contacted', 'won', 'lost')),
  created_at   timestamptz not null default now()
);
create index if not exists site_preview_requests_preview_idx on public.site_preview_requests(preview_id, created_at desc);
create index if not exists site_preview_requests_ws_idx on public.site_preview_requests(workspace_id, created_at desc);

alter table public.site_preview_requests enable row level security;
drop policy if exists "site_preview_requests read" on public.site_preview_requests;
create policy "site_preview_requests read" on public.site_preview_requests for select
  using (public.is_member(workspace_id) and exists (
    select 1 from public.site_previews p where p.id = preview_id
      and (public.is_admin() or p.created_by = auth.uid())));
drop policy if exists "site_preview_requests update" on public.site_preview_requests;
create policy "site_preview_requests update" on public.site_preview_requests for update
  using (public.is_member(workspace_id) and exists (
    select 1 from public.site_previews p where p.id = preview_id
      and (public.is_admin() or p.created_by = auth.uid())))
  with check (public.is_member(workspace_id));
revoke insert, update, delete on public.site_preview_requests from authenticated, anon;
grant select on public.site_preview_requests to authenticated;
grant update (status) on public.site_preview_requests to authenticated;
grant all on public.site_preview_requests to service_role;

-- La puerta pública: valida, frena spam y registra. Devuelve un código:
-- 'ok' | 'invalid' | 'not_found' | 'limited'.
create or replace function public.site_preview_request(
  p_slug text, p_name text, p_phone text, p_message text, p_visitor text)
returns text language plpgsql volatile security definer set search_path = public as $$
declare v record; v_name text; v_phone text; v_msg text;
begin
  if p_slug is null or p_slug !~ '^[a-z0-9-]{3,80}$' or p_visitor is null or p_visitor !~ '^[a-f0-9]{16,64}$' then
    return 'invalid';
  end if;
  v_name  := left(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), 80);
  v_phone := btrim(coalesce(p_phone, ''));
  v_msg   := nullif(left(btrim(coalesce(p_message, '')), 500), '');
  if length(v_name) < 2 or v_phone !~ '^\+?[0-9 ()-]{7,24}$'
     or length(regexp_replace(v_phone, '\D', '', 'g')) not between 7 and 15 then
    return 'invalid';
  end if;

  select s.id, s.workspace_id into v from public.site_previews s where s.slug = p_slug;
  if not found then return 'not_found'; end if;

  -- Topes: 3 por visitante y web al día; 20 por web al día.
  if (select count(*) from public.site_preview_requests r
      where r.preview_id = v.id and r.visitor = p_visitor and r.created_at > now() - interval '1 day') >= 3
     or (select count(*) from public.site_preview_requests r
      where r.preview_id = v.id and r.created_at > now() - interval '1 day') >= 20 then
    return 'limited';
  end if;

  insert into public.site_preview_requests (preview_id, workspace_id, name, phone, message, visitor)
  values (v.id, v.workspace_id, v_name, v_phone, v_msg, p_visitor);
  update public.site_previews set requests = requests + 1, last_request_at = now() where id = v.id;
  return 'ok';
end; $$;
revoke execute on function public.site_preview_request(text, text, text, text, text) from public;
grant execute on function public.site_preview_request(text, text, text, text, text) to anon, authenticated, service_role;

-- 3) site_preview_open + oferta del creador ----------------------------------
-- Cambia el tipo de retorno: hay que borrarla antes (idempotente).
drop function if exists public.site_preview_open(text, text, boolean);
create function public.site_preview_open(p_slug text, p_visitor text, p_count boolean)
returns table (data jsonb, niche_key text, business_name text, offer jsonb)
language plpgsql volatile security definer set search_path = public as $$
declare v record; v_offer jsonb;
begin
  if p_slug is null or p_slug !~ '^[a-z0-9-]{3,80}$' then return; end if;
  select s.id, s.workspace_id, s.data, s.niche_key, s.business_name, s.created_by into v
  from public.site_previews s where s.slug = p_slug;
  if not found then return; end if;

  if p_count and p_visitor ~ '^[a-f0-9]{16,64}$' and not exists (
       select 1 from public.site_preview_views w
       where w.preview_id = v.id and w.visitor = p_visitor and w.viewed_at > now() - interval '30 minutes')
     and (select count(*) from public.site_preview_views w
          where w.preview_id = v.id and w.viewed_at > now() - interval '1 day') < 200 then
    insert into public.site_preview_views (preview_id, workspace_id, visitor) values (v.id, v.workspace_id, p_visitor);
    update public.site_previews
       set views = views + 1,
           first_viewed_at = coalesce(first_viewed_at, now()),
           last_viewed_at = now()
     where id = v.id;
  end if;

  -- Solo lo que se muestra en la web: nada del vendedor más allá de su oferta.
  select jsonb_build_object(
           'priceOnce', o.price_once, 'hostingYearly', o.hosting_yearly, 'currency', o.currency,
           'paymentUrl', o.payment_url, 'paymentNote', o.payment_note,
           'sellerName', split_part(coalesce(p.name, ''), ' ', 1))
    into v_offer
  from public.profiles p left join public.seller_offers o on o.user_id = p.id
  where p.id = v.created_by;

  return query select v.data, v.niche_key, v.business_name, v_offer;
end; $$;
revoke execute on function public.site_preview_open(text, text, boolean) from public;
grant execute on function public.site_preview_open(text, text, boolean) to anon, authenticated, service_role;

-- ============================================================================
-- >>> PALANCA #2: TUS 10 DE HOY (espejo de migrations/20261203000002_daily_prospects.sql) <<<
-- ============================================================================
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
