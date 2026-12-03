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
