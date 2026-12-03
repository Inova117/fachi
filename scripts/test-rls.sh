#!/usr/bin/env bash
# ============================================================================
# Tests de RLS multi-workspace contra un Postgres de Supabase LOCAL (Docker).
#
#   1. Levanta (si hace falta) una base local aislada: `supabase db start` en un
#      proyecto temporal, para no tocar nada del proyecto real.
#   2. Aplica supabase/schema.sql (= forma de prod) + seed legacy + migraciones
#      de workspaces (2 veces: prueba idempotencia) + tests.
#
# Uso: scripts/test-rls.sh        (requiere docker + supabase CLI)
# Nunca apunta a la base remota.
# ============================================================================
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCRATCH="${TMPDIR:-/tmp}/zcrm-rls-db"
CONTAINER="supabase_db_zcrm-local"

if ! docker ps --format '{{.Names}}' | grep -qx "$CONTAINER"; then
  mkdir -p "$SCRATCH/supabase/migrations"
  printf 'project_id = "zcrm-local"\n[db]\nport = 54422\nshadow_port = 54420\nmajor_version = 17\n' \
    > "$SCRATCH/supabase/config.toml"
  (cd "$SCRATCH" && supabase db start >/dev/null)
fi

psql_local() { docker exec -i "$CONTAINER" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

# Base limpia en cada corrida.
psql_local -c "set client_min_messages = warning; drop schema if exists public cascade; create schema public;
  grant usage on schema public to anon, authenticated, service_role;
  delete from auth.users; delete from vault.secrets;" >/dev/null

# schema.sql hasta la marca de F1 = forma de prod previa a multi-workspace.
sed '/^-- >>> F1 MULTI-WORKSPACE/,$d' "$ROOT/supabase/schema.sql" | psql_local >/dev/null 2>&1
psql_local < "$ROOT/supabase/tests/seed_legacy.sql" >/dev/null
for f in "$ROOT"/supabase/migrations/2026112*.sql "$ROOT"/supabase/migrations/202612*.sql; do
  psql_local < "$f" >/dev/null 2>&1 || psql_local < "$f"
  psql_local < "$f" >/dev/null 2>&1 || { echo "No idempotente: $f"; psql_local < "$f"; }
done
psql_local < "$ROOT/supabase/tests/workspaces_rls.sql" 2>&1 | grep -E "PASS|FAIL|ERROR|TODOS"
