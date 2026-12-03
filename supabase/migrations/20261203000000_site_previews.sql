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
