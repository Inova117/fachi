-- ============================================================================
-- F1.2 — Tope mensual de Monid por cliente: $25 USD (decisión del fundador,
-- 2026-11-27). Red de seguridad sobre los límites diarios (100 leads/día,
-- 10 búsquedas/hora). La plataforma sigue sin tope (NULL).
-- IDEMPOTENTE. Espejo al final de supabase/schema.sql.
-- ============================================================================
alter table public.workspaces alter column monid_cap_usd set default 25;
update public.workspaces set monid_cap_usd = null where is_platform;
update public.workspaces set monid_cap_usd = 25 where not is_platform and monid_cap_usd is null;
