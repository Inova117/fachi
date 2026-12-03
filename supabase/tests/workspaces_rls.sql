-- ============================================================================
-- Tests de aislamiento multi-workspace (F1). Corre en una transacción y hace
-- ROLLBACK al final: no deja datos. Cada bloque falla con 'FAIL: ...' si una
-- garantía se rompe (psql -v ON_ERROR_STOP=1 corta la corrida).
-- Ejecutar con: scripts/test-rls.sh
-- ============================================================================
\set QUIET on
begin;

-- ---------------------------------------------------------------------------
-- 0) Backfill del estado legacy → workspace de plataforma
-- ---------------------------------------------------------------------------
do $$ begin
  if (select count(*) from public.workspaces where is_platform) <> 1 then
    raise exception 'FAIL: debe existir exactamente 1 workspace de plataforma'; end if;
  if exists (select 1 from public.leads where workspace_id is null) then
    raise exception 'FAIL: leads sin workspace tras backfill'; end if;
  if (select workspace_id from public.leads where id = '1a000000-0000-4000-8000-000000000001')
     <> '00000000-0000-4000-8000-000000000001' then
    raise exception 'FAIL: lead legacy no quedó en ZerionStudio'; end if;
  if (select role from public.workspace_members where user_id = 'a0000000-0000-4000-8000-000000000001') <> 'owner' then
    raise exception 'FAIL: el admin 117mgd debe ser owner'; end if;
  if (select role from public.workspace_members where user_id = 'a0000000-0000-4000-8000-000000000002') <> 'member' then
    raise exception 'FAIL: el empleado debe ser member'; end if;
  if not exists (select 1 from public.platform_admins where user_id = 'a0000000-0000-4000-8000-000000000001') then
    raise exception 'FAIL: el dueño debe ser platform admin'; end if;
  if (select workspace_id from public.comments where id = 'c0000000-0000-4000-8000-000000000001')
     <> '00000000-0000-4000-8000-000000000001' then
    raise exception 'FAIL: comentario legacy sin workspace'; end if;
  raise notice 'PASS backfill';
end $$;

-- ---------------------------------------------------------------------------
-- 1) Alta de un cliente nuevo (workspace B) como lo hará F2: service_role crea
--    el workspace y los usuarios con app_metadata.workspace_id.
-- ---------------------------------------------------------------------------
insert into public.workspaces (id, name, country, currency, monid_cap_usd)
values ('b0000000-0000-4000-8000-00000000000b', 'Agencia B', 'México', 'MXN', 5);

insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data, aud, role) values
  ('b0000000-0000-4000-8000-000000000001', 'owner@b.test',
   '{"name":"Owner B","role":"admin"}',
   '{"workspace_id":"b0000000-0000-4000-8000-00000000000b","workspace_role":"owner"}', 'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-000000000002', 'vendedor@b.test',
   '{"name":"Vendedor B","role":"employee"}',
   '{"workspace_id":"b0000000-0000-4000-8000-00000000000b"}', 'authenticated', 'authenticated'),
  -- Usuario sin workspace (p. ej. signup suelto): no debe ver nada.
  ('e0000000-0000-4000-8000-000000000001', 'suelto@x.test',
   '{"name":"Suelto","role":"admin"}', '{}', 'authenticated', 'authenticated');

do $$ begin
  if (select role from public.workspace_members where user_id = 'b0000000-0000-4000-8000-000000000001') <> 'owner' then
    raise exception 'FAIL: owner B no quedó owner'; end if;
  if (select role from public.workspace_members where user_id = 'b0000000-0000-4000-8000-000000000002') <> 'member' then
    raise exception 'FAIL: vendedor B no quedó member'; end if;
  if exists (select 1 from public.workspace_members where user_id = 'e0000000-0000-4000-8000-000000000001') then
    raise exception 'FAIL: un usuario sin app_metadata no debe tener workspace'; end if;
  raise notice 'PASS alta de workspace B';
end $$;

-- ---------------------------------------------------------------------------
-- 2) Owner B: no ve, no escribe y no asigna nada del workspace A
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"b0000000-0000-4000-8000-000000000001","role":"authenticated"}';

do $$
declare n int;
begin
  if (select count(*) from public.leads) <> 0 then raise exception 'FAIL: B ve leads de A'; end if;
  if (select count(*) from public.comments) <> 0 then raise exception 'FAIL: B ve comentarios de A'; end if;
  if (select count(*) from public.tasks) <> 0 then raise exception 'FAIL: B ve tareas de A'; end if;
  if (select count(*) from public.lead_discoveries) <> 0 then raise exception 'FAIL: B ve discoveries de A'; end if;
  if exists (select 1 from public.profiles where email like '%test.local') then
    raise exception 'FAIL: B ve perfiles de A'; end if;
  if (select count(*) from public.profiles) <> 2 then raise exception 'FAIL: B debe ver solo sus 2 perfiles'; end if;
  if (select count(*) from public.workspaces) <> 1 then raise exception 'FAIL: B ve otros workspaces'; end if;
  if (select count(*) from public.platform_admins) <> 0 then raise exception 'FAIL: B ve platform_admins'; end if;

  update public.leads set company = 'hackeado' where id = '1a000000-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B pudo editar un lead de A'; end if;
  delete from public.leads where id = '1a000000-0000-4000-8000-000000000002';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B pudo borrar un lead de A'; end if;
  update public.profiles set name = 'x' where id = 'a0000000-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B pudo editar un perfil de A'; end if;

  -- Insert propio: workspace_id se rellena solo con el de B.
  insert into public.leads (id, company, assigned_to)
  values ('1b000000-0000-4000-8000-000000000001', 'Lead de B', 'b0000000-0000-4000-8000-000000000002');
  if (select workspace_id from public.leads where id = '1b000000-0000-4000-8000-000000000001')
     <> 'b0000000-0000-4000-8000-00000000000b' then
    raise exception 'FAIL: el lead de B no quedó en B'; end if;

  -- El mismo place_id que ya descubrió A no choca en B (dedupe por workspace).
  raise notice 'PASS B aislado de A (lectura/edición/borrado)';
end $$;

-- Asignar un lead a un usuario de A → rechazado.
do $$ begin
  begin
    insert into public.leads (company, assigned_to) values ('trampa', 'a0000000-0000-4000-8000-000000000001');
    raise exception 'FAIL: B asignó un lead a un usuario de A';
  exception when insufficient_privilege then null; end;
  -- Forzar workspace_id = A → rechazado.
  begin
    insert into public.leads (company, assigned_to, workspace_id)
    values ('trampa2', 'b0000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001');
    raise exception 'FAIL: B insertó un lead dentro del workspace A';
  exception when insufficient_privilege then null; end;
  -- Comentar un lead de A → rechazado.
  begin
    insert into public.comments (lead_id, author_id, body)
    values ('1a000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'x');
    raise exception 'FAIL: B comentó un lead de A';
  exception when insufficient_privilege or raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  -- Mover un lead propio al workspace A → rechazado.
  begin
    update public.leads set workspace_id = '00000000-0000-4000-8000-000000000001'
    where id = '1b000000-0000-4000-8000-000000000001';
    raise exception 'FAIL: B movió su lead al workspace A';
  exception when insufficient_privilege then null; end;
  -- Subirse el tope de Monid o volverse plataforma → sin permiso de columna.
  begin
    update public.workspaces set monid_cap_usd = 99999 where id = 'b0000000-0000-4000-8000-00000000000b';
    raise exception 'FAIL: B cambió su tope de Monid';
  exception when insufficient_privilege then null; end;
  begin
    update public.workspaces set is_platform = true where id = 'b0000000-0000-4000-8000-00000000000b';
    raise exception 'FAIL: B se volvió plataforma';
  exception when insufficient_privilege then null; end;
  -- Auto-ascenderse a platform admin → sin política de escritura.
  begin
    insert into public.platform_admins (user_id) values ('b0000000-0000-4000-8000-000000000001');
    raise exception 'FAIL: B se hizo platform admin';
  exception when insufficient_privilege then null; end;
  -- Unirse a otro workspace → sin política de escritura.
  begin
    insert into public.workspace_members (workspace_id, user_id)
    values ('00000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002');
    raise exception 'FAIL: B metió un usuario al workspace A';
  exception when insufficient_privilege or unique_violation then null; end;
  raise notice 'PASS B no puede escribir en A ni escalar privilegios';
end $$;

-- Sí puede editar nombre/país de su propio workspace.
do $$
declare n int;
begin
  update public.workspaces set name = 'Agencia B2', country = 'Colombia' where id = 'b0000000-0000-4000-8000-00000000000b';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: el owner B no pudo editar su workspace'; end if;
  update public.workspaces set name = 'x' where id = '00000000-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B editó el workspace A'; end if;
  raise notice 'PASS edición del propio workspace';
end $$;

-- ---------------------------------------------------------------------------
-- 3) Keys (Vault): el navegador no puede leer valores ni secret_id
-- ---------------------------------------------------------------------------
do $$ begin
  begin
    perform public.ws_secret_get('b0000000-0000-4000-8000-00000000000b', 'llm');
    raise exception 'FAIL: authenticated pudo llamar ws_secret_get';
  exception when insufficient_privilege then null; end;
  begin
    perform public.ws_secret_set('b0000000-0000-4000-8000-00000000000b', 'llm', 'sk-robada');
    raise exception 'FAIL: authenticated pudo llamar ws_secret_set';
  exception when insufficient_privilege then null; end;
  begin
    perform secret_id from public.workspace_secrets;
    raise exception 'FAIL: authenticated leyó secret_id';
  exception when insufficient_privilege then null; end;
  begin
    perform public.monid_budget('b0000000-0000-4000-8000-00000000000b');
    raise exception 'FAIL: authenticated pudo llamar monid_budget';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS secretos inaccesibles desde el navegador';
end $$;

-- ---------------------------------------------------------------------------
-- 4) Vendedor B (member): solo lo asignado a él
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"b0000000-0000-4000-8000-000000000002","role":"authenticated"}';
do $$ begin
  if (select count(*) from public.leads) <> 1 then raise exception 'FAIL: el vendedor B debe ver su único lead'; end if;
  begin
    insert into public.leads (company, assigned_to) values ('para el jefe', 'b0000000-0000-4000-8000-000000000001');
    raise exception 'FAIL: un member asignó un lead a otro';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS member limitado a lo suyo';
end $$;

-- ---------------------------------------------------------------------------
-- 5) Usuario sin workspace: no ve nada
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"e0000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$ begin
  if (select count(*) from public.leads) <> 0 then raise exception 'FAIL: usuario suelto ve leads'; end if;
  if (select count(*) from public.workspaces) <> 0 then raise exception 'FAIL: usuario suelto ve workspaces'; end if;
  if (select count(*) from public.profiles) <> 1 then raise exception 'FAIL: usuario suelto debe ver solo su perfil'; end if;
  begin
    insert into public.leads (company, assigned_to) values ('x', 'e0000000-0000-4000-8000-000000000001');
    raise exception 'FAIL: usuario suelto insertó un lead';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if; -- 'workspace_id no resuelto' = OK
  end;
  raise notice 'PASS usuario sin workspace bloqueado';
end $$;

-- ---------------------------------------------------------------------------
-- 6) Admin A: no ve lo de B; sí lo suyo
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$ begin
  if exists (select 1 from public.leads where id = '1b000000-0000-4000-8000-000000000001') then
    raise exception 'FAIL: A ve el lead de B'; end if;
  if (select count(*) from public.leads) <> 2 then raise exception 'FAIL: A debe ver sus 2 leads legacy'; end if;
  -- El platform admin ve todos los workspaces (soporte), pero NO sus datos.
  if (select count(*) from public.workspaces) <> 2 then raise exception 'FAIL: platform admin debe listar workspaces'; end if;
  raise notice 'PASS A aislado de B';
end $$;

-- ---------------------------------------------------------------------------
-- 7) service_role: Vault + presupuesto Monid
-- ---------------------------------------------------------------------------
reset role;
set local role service_role;
-- Como una edge function: JWT de service_role, sin `sub`.
set local request.jwt.claims = '{"role":"service_role"}';
do $$
declare v text; b record;
begin
  perform public.ws_secret_set('b0000000-0000-4000-8000-00000000000b', 'llm', 'sk-or-v1-abcdefghijkl1234');
  v := public.ws_secret_get('b0000000-0000-4000-8000-00000000000b', 'llm');
  if v <> 'sk-or-v1-abcdefghijkl1234' then raise exception 'FAIL: Vault no devolvió la key'; end if;
  if (select hint from public.workspace_secrets where workspace_id = 'b0000000-0000-4000-8000-00000000000b' and kind = 'llm') <> '••••1234' then
    raise exception 'FAIL: hint incorrecto'; end if;
  perform public.ws_secret_set('b0000000-0000-4000-8000-00000000000b', 'llm', 'sk-nueva-9999');
  if public.ws_secret_get('b0000000-0000-4000-8000-00000000000b', 'llm') <> 'sk-nueva-9999' then
    raise exception 'FAIL: update de Vault'; end if;
  if public.ws_secret_get('00000000-0000-4000-8000-000000000001', 'llm') is not null then
    raise exception 'FAIL: la key de B se filtra al workspace A'; end if;

  insert into public.monid_usage (workspace_id, action, cost_usd) values
    ('b0000000-0000-4000-8000-00000000000b', 'search', 3.10),
    ('b0000000-0000-4000-8000-00000000000b', 'firma', 2.00),
    ('00000000-0000-4000-8000-000000000001', 'search', 50);
  select * into b from public.monid_budget('b0000000-0000-4000-8000-00000000000b');
  if b.cap_usd <> 5 or b.spent_usd <> 5.10 then
    raise exception 'FAIL: budget B = % / %', b.spent_usd, b.cap_usd; end if;
  select * into b from public.monid_budget('00000000-0000-4000-8000-000000000001');
  if b.cap_usd is not null then raise exception 'FAIL: plataforma debe ser sin tope'; end if;

  -- Insert service_role sin sesión: workspace_id sale del usuario de la fila.
  insert into public.leads (id, company, assigned_to)
  values ('1b000000-0000-4000-8000-000000000002', 'Lead vía edge fn', 'b0000000-0000-4000-8000-000000000002');
  if (select workspace_id from public.leads where id = '1b000000-0000-4000-8000-000000000002')
     <> 'b0000000-0000-4000-8000-00000000000b' then
    raise exception 'FAIL: trigger no resolvió el workspace en service_role'; end if;
  insert into public.lead_discoveries (place_id, discovered_by, assigned_to, company)
  values ('place-compartido', 'b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'Dentista X');
  raise notice 'PASS Vault + presupuesto + inserts de edge functions';
end $$;

-- B (admin) ve su uso de Monid, no el de A.
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"b0000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$ begin
  if (select count(*) from public.monid_usage) <> 2 then raise exception 'FAIL: B debe ver solo su uso de Monid'; end if;
  if (select count(*) from public.workspace_secrets) <> 1 then raise exception 'FAIL: B debe ver la ficha de su key'; end if;
  raise notice 'PASS uso y keys visibles solo para su workspace';
end $$;

-- Owner no puede ser degradado a empleado.
reset role;
do $$ begin
  begin
    update public.profiles set role = 'employee' where id = 'b0000000-0000-4000-8000-000000000001';
    raise exception 'FAIL: se degradó al owner';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  update public.profiles set role = 'admin' where id = 'b0000000-0000-4000-8000-000000000002';
  if (select role from public.workspace_members where user_id = 'b0000000-0000-4000-8000-000000000002') <> 'admin' then
    raise exception 'FAIL: profiles.role no se sincronizó a workspace_members'; end if;
  raise notice 'PASS sincronización de roles';
end $$;

-- Límites de búsqueda (F1.1)
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
do $$
declare l record;
begin
  select * into l from public.monid_limits('b0000000-0000-4000-8000-00000000000b');
  if l.leads_per_day <> 100 or l.searches_per_hour <> 10 then raise exception 'FAIL: defaults de cliente 100/10'; end if;
  insert into public.monid_searches (workspace_id, action, leads) values
    ('b0000000-0000-4000-8000-00000000000b', 'search', 60),
    ('b0000000-0000-4000-8000-00000000000b', 'orchestrate', 8);
  select * into l from public.monid_limits('b0000000-0000-4000-8000-00000000000b');
  if l.leads_today <> 68 or l.searches_last_hour <> 2 then
    raise exception 'FAIL: conteo % leads / % búsquedas', l.leads_today, l.searches_last_hour; end if;
  select * into l from public.monid_limits('00000000-0000-4000-8000-000000000001');
  if l.leads_per_day is not null or l.searches_per_hour is not null then raise exception 'FAIL: plataforma sin límites'; end if;
  raise notice 'PASS límites de búsqueda';
end $$;
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"b0000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$ begin
  begin
    update public.workspaces set leads_per_day = 100000 where id = 'b0000000-0000-4000-8000-00000000000b';
    raise exception 'FAIL: B se subió su límite diario';
  exception when insufficient_privilege then null; end;
  begin
    perform public.monid_limits('b0000000-0000-4000-8000-00000000000b');
    raise exception 'FAIL: authenticated llamó monid_limits';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS límites no editables por el cliente';
end $$;

-- ---------------------------------------------------------------------------
-- Auditoría 2026-12-02
-- ---------------------------------------------------------------------------
-- (C) El rol NO sale de user_metadata: un signup con "role":"admin" es employee.
reset role;
do $$ begin
  if (select role from public.profiles where id = 'e0000000-0000-4000-8000-000000000001') <> 'employee' then
    raise exception 'FAIL: user_metadata.role dio admin'; end if;
  if (select role from public.profiles where id = 'b0000000-0000-4000-8000-000000000001') <> 'admin' then
    raise exception 'FAIL: el owner debe tener profiles.role admin'; end if;
  raise notice 'PASS rol desde app_metadata';
end $$;

-- (B) Un admin (vendedor B, ascendido arriba) no puede tocar al owner.
set local role authenticated;
set local request.jwt.claims = '{"sub":"b0000000-0000-4000-8000-000000000002","role":"authenticated"}';
do $$
declare n int;
begin
  update public.profiles set active = false where id = 'b0000000-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: un admin desactivó al owner'; end if;
  delete from public.profiles where id = 'b0000000-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: un admin borró al owner'; end if;
  update public.profiles set name = 'Yo admin' where id = 'b0000000-0000-4000-8000-000000000002';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: un admin debe poder editarse a sí mismo'; end if;
  raise notice 'PASS admin no puede tocar al owner';
end $$;
-- El owner sí puede editar a su admin.
set local request.jwt.claims = '{"sub":"b0000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$
declare n int;
begin
  update public.profiles set name = 'Admin B' where id = 'b0000000-0000-4000-8000-000000000002';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: el owner debe poder editar a su admin'; end if;
  -- (E) No puede averiguar membresías de otro workspace.
  if public.is_user_in_workspace('00000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001') then
    raise exception 'FAIL: is_user_in_workspace revela membresías ajenas'; end if;
  begin
    perform public.workspace_of_user('a0000000-0000-4000-8000-000000000001');
    raise exception 'FAIL: authenticated llamó workspace_of_user';
  exception when insufficient_privilege then null; end;
  -- (A) Un cliente no puede crear campañas automáticas (usan nuestra key).
  begin
    insert into public.prospecting_campaigns (name, niche, location, owner_id, assigned_to, active)
    values ('gratis', 'dentistas', 'Quito', 'b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', true);
    raise exception 'FAIL: un cliente creó una campaña automática';
  exception when insufficient_privilege then null; end;
  begin
    perform public.monid_reserve('b0000000-0000-4000-8000-00000000000b', null, 'x', 'p', 'e', 0, false);
    raise exception 'FAIL: authenticated llamó monid_reserve';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS owner, helpers, campañas y RPCs de Monid';
end $$;

-- (D) Límite de usuarios + (F) reserva atómica + (G) búsquedas ligadas.
reset role;
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
do $$
declare r uuid; s record; k text[];
begin
  if (select max_members from public.workspaces where id = 'b0000000-0000-4000-8000-00000000000b') <> 3 then
    raise exception 'FAIL: max_members por defecto 3'; end if;
  if (select max_members from public.workspaces where is_platform) is not null then
    raise exception 'FAIL: plataforma sin límite de usuarios'; end if;

  -- Presupuesto de B: tope 5, gastado 5.10 (bloque 7) → ya no se reserva.
  update public.workspaces set monid_cap_usd = 6 where id = 'b0000000-0000-4000-8000-00000000000b';
  r := public.monid_reserve('b0000000-0000-4000-8000-00000000000b', null, 'search', 'apify', '/m', 0.5, true);
  if r is null then raise exception 'FAIL: 5.10 + 0.5 <= 6 debe reservar'; end if;
  if public.monid_reserve('b0000000-0000-4000-8000-00000000000b', null, 'search', 'apify', '/m', 0.5, true) is not null then
    raise exception 'FAIL: 5.60 + 0.5 > 6 no debe reservar (la reserva cuenta como gasto)'; end if;
  if public.monid_reserve('b0000000-0000-4000-8000-00000000000b', null, 'search', 'apify', '/m', 0.5, false) is null then
    raise exception 'FAIL: con key propia (sin enforce) siempre reserva'; end if;
  perform public.monid_settle(r, 0.1, 'run-1', 'final');
  if (select cost_usd from public.monid_usage where id = r) <> 0.1 then raise exception 'FAIL: settle no puso el costo real'; end if;
  perform public.monid_settle(r, 9, 'run-1', 'final');
  if (select cost_usd from public.monid_usage where id = r) <> 0.1 then raise exception 'FAIL: settle doble'; end if;

  -- Límites atómicos: B ya lleva 68 leads hoy y 2 búsquedas.
  select * into s from public.monid_search_begin('b0000000-0000-4000-8000-00000000000b', null, 'orchestrate', 50, true);
  if s.granted <> 32 or s.search_id is null then raise exception 'FAIL: debe recortar a 32 (quedan 32), dio %', s.granted; end if;
  perform public.monid_search_finish(s.search_id, 2, '[{"key":"a.com"},{"key":"b.com"}]', array['a.com','b.com']);
  if (select leads from public.monid_searches where id = s.search_id) <> 2 then raise exception 'FAIL: finish no ajustó leads'; end if;
  k := public.monid_search_claim(s.search_id, 'b0000000-0000-4000-8000-00000000000b', array['a.com','inventado.com','a.com']);
  if k <> array['a.com'] then raise exception 'FAIL: claim debe aceptar solo targets propios, dio %', k; end if;
  k := public.monid_search_claim(s.search_id, 'b0000000-0000-4000-8000-00000000000b', array['a.com','b.com']);
  if k <> array['b.com'] then raise exception 'FAIL: un target se enriquece una sola vez, dio %', k; end if;
  if cardinality(public.monid_search_claim(s.search_id, '00000000-0000-4000-8000-000000000001', array['a.com'])) <> 0 then
    raise exception 'FAIL: otro workspace reclamó targets de B'; end if;
  if not public.monid_search_finalize(s.search_id, 'b0000000-0000-4000-8000-00000000000b') then raise exception 'FAIL: finalize'; end if;
  if public.monid_search_finalize(s.search_id, 'b0000000-0000-4000-8000-00000000000b') then raise exception 'FAIL: finalize doble'; end if;

  -- Acción suelta: gasta leads pero no cuenta como búsqueda por hora.
  insert into public.monid_searches (workspace_id, action, leads)
  select 'b0000000-0000-4000-8000-00000000000b', 'search', 0 from generate_series(1, 7);
  select * into s from public.monid_search_begin('b0000000-0000-4000-8000-00000000000b', null, 'reveal', 1, false);
  if s.granted <> 1 then raise exception 'FAIL: acción suelta bloqueada por el límite horario'; end if;
  select * into s from public.monid_search_begin('b0000000-0000-4000-8000-00000000000b', null, 'search', 5, true);
  if s.reason <> 'hourly' then raise exception 'FAIL: 10 búsquedas/hora no bloqueó, dio %', s.reason; end if;
  update public.workspaces set searches_per_hour = null where id = 'b0000000-0000-4000-8000-00000000000b';
  insert into public.monid_searches (workspace_id, action, leads) values ('b0000000-0000-4000-8000-00000000000b', 'search', 1000);
  select * into s from public.monid_search_begin('b0000000-0000-4000-8000-00000000000b', null, 'search', 5, true);
  if s.reason <> 'daily' then raise exception 'FAIL: límite diario no bloqueó, dio %', s.reason; end if;
  raise notice 'PASS reserva atómica y búsquedas ligadas';
end $$;

-- (D) La 4.ª alta en B (tiene 2 + 1) falla por el límite de usuarios.
reset role;
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data, aud, role) values
  ('b0000000-0000-4000-8000-000000000003', 'tercero@b.test', '{}',
   '{"workspace_id":"b0000000-0000-4000-8000-00000000000b"}', 'authenticated', 'authenticated');
do $$ begin
  begin
    insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data, aud, role) values
      ('b0000000-0000-4000-8000-000000000004', 'cuarto@b.test', '{}',
       '{"workspace_id":"b0000000-0000-4000-8000-00000000000b"}', 'authenticated', 'authenticated');
    raise exception 'FAIL: se pasó el límite de 3 usuarios';
  exception when raise_exception then
    if sqlerrm not like 'seat_limit%' then raise; end if;
  end;
  raise notice 'PASS límite de usuarios por workspace';
end $$;

-- Alta como la hace auth.admin.createUser: INSERT sin workspace y luego UPDATE
-- de app_metadata (bug real de prod, 2026-12-02).
reset role;
insert into public.workspaces (id, name) values ('c0000000-0000-4000-8000-00000000000c', 'Agencia C');
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data, aud, role) values
  ('c0000000-0000-4000-8000-000000000001', 'admin@c.test', '{}', '{"provider":"email"}', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-000000000002', 'm1@c.test', '{}', '{"provider":"email"}', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-000000000003', 'm2@c.test', '{}', '{"provider":"email"}', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-000000000004', 'm3@c.test', '{}', '{"provider":"email"}', 'authenticated', 'authenticated');
do $$ begin
  update auth.users set raw_app_meta_data = raw_app_meta_data || '{"workspace_id":"c0000000-0000-4000-8000-00000000000c","role":"admin"}'
   where id = 'c0000000-0000-4000-8000-000000000001';
  if (select role from public.workspace_members where user_id = 'c0000000-0000-4000-8000-000000000001') <> 'admin' then
    raise exception 'FAIL: el UPDATE de app_metadata no creó la membresía admin'; end if;
  if (select role from public.profiles where id = 'c0000000-0000-4000-8000-000000000001') <> 'admin' then
    raise exception 'FAIL: el perfil no quedó admin'; end if;
  update auth.users set raw_app_meta_data = raw_app_meta_data || '{"workspace_id":"c0000000-0000-4000-8000-00000000000c"}'
   where id in ('c0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000003');
  if (select count(*) from public.workspace_members where workspace_id = 'c0000000-0000-4000-8000-00000000000c') <> 3 then
    raise exception 'FAIL: deberían ser 3 miembros en C'; end if;
  begin
    update auth.users set raw_app_meta_data = raw_app_meta_data || '{"workspace_id":"c0000000-0000-4000-8000-00000000000c"}'
     where id = 'c0000000-0000-4000-8000-000000000004';
    raise exception 'FAIL: el alta por UPDATE se saltó el límite de usuarios';
  exception when raise_exception then
    if sqlerrm not like 'seat_limit%' then raise; end if;
  end;
  -- No sirve para mudarse: con workspace, cambiar app_metadata no lo mueve.
  update auth.users set raw_app_meta_data = raw_app_meta_data || '{"workspace_id":"b0000000-0000-4000-8000-00000000000b"}'
   where id = 'c0000000-0000-4000-8000-000000000002';
  if (select workspace_id from public.workspace_members where user_id = 'c0000000-0000-4000-8000-000000000002')
     <> 'c0000000-0000-4000-8000-00000000000c' then
    raise exception 'FAIL: app_metadata movió al usuario de workspace'; end if;
  raise notice 'PASS alta vía UPDATE de app_metadata (createUser)';
end $$;

-- Semana 2: links de vista previa + visitas.
set local role authenticated;
set local request.jwt.claims = '{"sub":"b0000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$
declare v_slug text; n int;
begin
  insert into public.site_previews (place_id, business_name, phone, niche_key, data, created_by)
  values ('place-1', 'Taller Pérez Ñandú', '+593991234567', 'taller', '{"name":"Taller Pérez"}', 'b0000000-0000-4000-8000-000000000001')
  returning slug into v_slug;
  if v_slug !~ '^taller-perez-nandu-[a-f0-9]{10}$' then raise exception 'FAIL: slug inesperado %', v_slug; end if;
  if (select workspace_id from public.site_previews where slug = v_slug) <> 'b0000000-0000-4000-8000-00000000000b' then
    raise exception 'FAIL: workspace del preview'; end if;
  -- El cliente no puede inflar visitas ni elegir el slug.
  begin
    update public.site_previews set views = 999 where slug = v_slug;
    raise exception 'FAIL: el cliente cambió las visitas';
  exception when insufficient_privilege then null; end;
  begin
    update public.site_previews set slug = 'mio' where slug = v_slug;
    raise exception 'FAIL: el cliente cambió el slug';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.site_preview_views (preview_id, workspace_id, visitor)
    select id, workspace_id, 'abcdefabcdefabcdef' from public.site_previews where slug = v_slug;
    raise exception 'FAIL: el cliente insertó visitas';
  exception when insufficient_privilege then null; end;
  -- Una web por negocio: el mismo place_id choca.
  begin
    insert into public.site_previews (place_id, business_name, data, created_by)
    values ('place-1', 'Otro', '{}', 'b0000000-0000-4000-8000-000000000001');
    raise exception 'FAIL: dos webs para el mismo negocio';
  exception when unique_violation then null; end;
  update public.site_previews set niche_key = 'generico', sent_at = now() where slug = v_slug;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: el creador debe poder editar su web'; end if;
  perform set_config('test.slug', v_slug, true);
  raise notice 'PASS site_previews (alta, slug, columnas protegidas)';
end $$;

-- Visitas por la puerta pública (anon), con dedupe de 30 min y sin contar bots.
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
do $$
declare r record; v_slug text := current_setting('test.slug');
begin
  select * into r from public.site_preview_open(v_slug, 'aaaaaaaaaaaaaaaa1111', true);
  if r.business_name <> 'Taller Pérez Ñandú' then raise exception 'FAIL: open no devolvió los datos'; end if;
  perform public.site_preview_open(v_slug, 'aaaaaaaaaaaaaaaa1111', true);   -- mismo visitante: no cuenta
  perform public.site_preview_open(v_slug, 'bbbbbbbbbbbbbbbb2222', false);  -- bot / vendedor: no cuenta
  perform public.site_preview_open(v_slug, 'cccccccccccccccc3333', true);
  perform public.site_preview_open(v_slug, 'no-hex!', true);               -- visitante inválido: no cuenta
  if exists (select 1 from public.site_preview_open('no-existe-123', 'aaaaaaaaaaaaaaaa1111', true)) then
    raise exception 'FAIL: slug inexistente devolvió datos'; end if;
  if exists (select 1 from public.site_preview_open('x'' or 1=1 --', 'aaaaaaaaaaaaaaaa1111', true)) then
    raise exception 'FAIL: slug inválido devolvió datos'; end if;
  begin
    perform 1 from public.site_previews limit 1;
    raise exception 'FAIL: anon lee site_previews';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS site_preview_open (anon)';
end $$;

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"b0000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$
declare v_slug text := current_setting('test.slug');
begin
  if (select views from public.site_previews where slug = v_slug) <> 2 then
    raise exception 'FAIL: deberían ser 2 visitas, hay %', (select views from public.site_previews where slug = v_slug); end if;
  if (select count(*) from public.site_preview_views) <> 2 then raise exception 'FAIL: B debe ver sus 2 visitas'; end if;
  if (select last_viewed_at from public.site_previews where slug = v_slug) is null then raise exception 'FAIL: last_viewed_at'; end if;
  raise notice 'PASS conteo de visitas';
end $$;
-- Otro workspace no ve la web de B.
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$ begin
  if (select count(*) from public.site_previews) <> 0 or (select count(*) from public.site_preview_views) <> 0 then
    raise exception 'FAIL: A ve las webs de B'; end if;
  raise notice 'PASS webs aisladas por workspace';
end $$;
reset role;

-- Palanca #1: oferta del vendedor + "Quiero esta web".
set local role authenticated;
set local request.jwt.claims = '{"sub":"b0000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$ begin
  insert into public.seller_offers (user_id, price_once, hosting_yearly, currency, payment_url)
  values ('b0000000-0000-4000-8000-000000000001', 250, 60, 'USD', 'https://mpago.la/abc123');
  begin
    update public.seller_offers set payment_url = 'javascript:alert(1)' where user_id = 'b0000000-0000-4000-8000-000000000001';
    raise exception 'FAIL: link de pago no https aceptado';
  exception when check_violation then null; end;
  begin
    insert into public.seller_offers (user_id, price_once) values ('b0000000-0000-4000-8000-000000000002', 1);
    raise exception 'FAIL: creó la oferta de otro usuario';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS seller_offers';
end $$;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
do $$
declare v_slug text := current_setting('test.slug'); r record;
begin
  select * into r from public.site_preview_open(v_slug, 'dddddddddddddddd4444', false);
  if (r.offer->>'priceOnce')::numeric <> 250 or r.offer->>'paymentUrl' <> 'https://mpago.la/abc123' or r.offer->>'sellerName' <> 'Owner' then
    raise exception 'FAIL: oferta en open = %', r.offer; end if;
  if public.site_preview_request(v_slug, 'Don Carlos', '0991234567', 'Me interesa', 'eeeeeeeeeeeeeeee5555') <> 'ok' then
    raise exception 'FAIL: solicitud válida rechazada'; end if;
  if public.site_preview_request(v_slug, 'X', '0991234567', null, 'eeeeeeeeeeeeeeee5555') <> 'invalid' then
    raise exception 'FAIL: nombre de 1 letra aceptado'; end if;
  if public.site_preview_request(v_slug, 'Don Carlos', '<script>', null, 'eeeeeeeeeeeeeeee5555') <> 'invalid' then
    raise exception 'FAIL: teléfono inválido aceptado'; end if;
  if public.site_preview_request('no-existe-123', 'Don Carlos', '0991234567', null, 'eeeeeeeeeeeeeeee5555') <> 'not_found' then
    raise exception 'FAIL: slug inexistente'; end if;
  perform public.site_preview_request(v_slug, 'Don Carlos', '0991234567', null, 'eeeeeeeeeeeeeeee5555');
  perform public.site_preview_request(v_slug, 'Don Carlos', '0991234567', null, 'eeeeeeeeeeeeeeee5555');
  if public.site_preview_request(v_slug, 'Don Carlos', '0991234567', null, 'eeeeeeeeeeeeeeee5555') <> 'limited' then
    raise exception 'FAIL: 4.ª solicitud del mismo visitante no limitada'; end if;
  begin
    perform 1 from public.site_preview_requests limit 1;
    raise exception 'FAIL: anon lee solicitudes';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS site_preview_request (anon, validación y topes)';
end $$;

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"b0000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$
declare v_slug text := current_setting('test.slug'); n int;
begin
  if (select count(*) from public.site_preview_requests) <> 3 then
    raise exception 'FAIL: B debe ver 3 solicitudes, ve %', (select count(*) from public.site_preview_requests); end if;
  if (select requests from public.site_previews where slug = v_slug) <> 3 then raise exception 'FAIL: contador requests'; end if;
  update public.site_preview_requests set status = 'contacted';
  get diagnostics n = row_count;
  if n <> 3 then raise exception 'FAIL: el creador debe poder marcar contactado'; end if;
  begin
    update public.site_preview_requests set phone = '000';
    raise exception 'FAIL: el cliente editó el teléfono';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS solicitudes visibles y gestionables por su creador';
end $$;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$ begin
  if (select count(*) from public.site_preview_requests) <> 0 or (select count(*) from public.seller_offers) <> 0 then
    raise exception 'FAIL: A ve solicitudes u ofertas de B'; end if;
  raise notice 'PASS solicitudes y ofertas aisladas';
end $$;
reset role;

-- Palanca #2: preferencias y "tus 10 de hoy".
set local role authenticated;
set local request.jwt.claims = '{"sub":"b0000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$ begin
  insert into public.seller_prefs (user_id, niches, cities) values ('b0000000-0000-4000-8000-000000000001', array['Dentistas','Talleres'], array['Quito']);
  insert into public.daily_prospects (user_id, place_id, business_name, data, score)
  values ('b0000000-0000-4000-8000-000000000001', 'ChIJ-uno', 'Taller Uno', '{"company":"Taller Uno"}', 88);
  begin
    insert into public.daily_prospects (user_id, place_id, business_name, data)
    values ('b0000000-0000-4000-8000-000000000001', 'ChIJ-uno', 'Taller Uno', '{}');
    raise exception 'FAIL: el mismo negocio se propuso dos veces';
  exception when unique_violation then null; end;
  begin
    insert into public.daily_prospects (user_id, place_id, business_name, data)
    values ('b0000000-0000-4000-8000-000000000002', 'ChIJ-dos', 'Ajeno', '{}');
    raise exception 'FAIL: creó prospectos para otro usuario';
  exception when insufficient_privilege then null; end;
  update public.daily_prospects set status = 'no_answer', attempts = attempts + 1 where place_id = 'ChIJ-uno';
  if (select workspace_id from public.daily_prospects where place_id = 'ChIJ-uno') <> 'b0000000-0000-4000-8000-00000000000b' then
    raise exception 'FAIL: workspace del prospecto'; end if;
  raise notice 'PASS seller_prefs y daily_prospects';
end $$;
-- Otro miembro (vendedor B, admin) no ve los de owner B salvo lectura de admin;
-- el workspace A no ve nada.
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$ begin
  if (select count(*) from public.daily_prospects) <> 0 or (select count(*) from public.seller_prefs) <> 0 then
    raise exception 'FAIL: A ve prospectos o preferencias de B'; end if;
  raise notice 'PASS prospectos diarios aislados';
end $$;
reset role;

rollback;
\echo 'RLS: TODOS LOS TESTS PASARON'
