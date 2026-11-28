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

rollback;
\echo 'RLS: TODOS LOS TESTS PASARON'
