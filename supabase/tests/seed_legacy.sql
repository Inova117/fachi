-- ============================================================================
-- Seed "legacy" (estado previo a F1): reproduce la forma de prod — 1 admin
-- dueño ("117mgd") + 1 empleado, con leads/comentarios/tareas/discoveries SIN
-- workspace_id. Lo corre scripts/test-rls.sh ANTES de la migración de
-- workspaces, para probar el backfill. Solo para la base local de prueba.
-- ============================================================================
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data, aud, role)
values
  ('a0000000-0000-4000-8000-000000000001', '117mgd@test.local',
   '{"name":"117mgd","role":"admin"}', '{}', 'authenticated', 'authenticated'),
  ('a0000000-0000-4000-8000-000000000002', 'empleado@test.local',
   '{"name":"Empleado A","role":"employee"}', '{}', 'authenticated', 'authenticated')
on conflict (id) do nothing;

insert into public.leads (id, company, assigned_to)
values
  ('1a000000-0000-4000-8000-000000000001', 'Lead del admin A', 'a0000000-0000-4000-8000-000000000001'),
  ('1a000000-0000-4000-8000-000000000002', 'Lead del empleado A', 'a0000000-0000-4000-8000-000000000002')
on conflict (id) do nothing;

insert into public.comments (id, lead_id, author_id, body)
values ('c0000000-0000-4000-8000-000000000001', '1a000000-0000-4000-8000-000000000001',
        'a0000000-0000-4000-8000-000000000001', 'comentario legacy')
on conflict (id) do nothing;

insert into public.tasks (id, title, assigned_to)
values ('7a000000-0000-4000-8000-000000000001', 'Tarea legacy', 'a0000000-0000-4000-8000-000000000002')
on conflict (id) do nothing;

insert into public.lead_discoveries (id, place_id, discovered_by, assigned_to, company)
values ('d0000000-0000-4000-8000-000000000001', 'place-compartido',
        'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Dentista X')
on conflict do nothing;
