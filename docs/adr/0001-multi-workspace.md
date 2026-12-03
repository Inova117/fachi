# ADR 0001 — Multi-workspace (multi-tenant) en un solo Supabase

- Estado: aceptado (F1)
- Fecha: 2026-11-27

## Contexto
ZerioCRM era single-tenant: RLS admin/empleado global y secrets globales. Para
venderlo como producto hospedado por ZerionStudio (decisión fija 1) cada cliente
debe quedar aislado y traer sus keys (decisión 4), con Monid pagado por nosotros
con tope (decisión 3).

## Decisión
1. **Tablas**: `workspaces`, `workspace_members` (owner|admin|member),
   `platform_admins`. v1: **un usuario = un workspace** (índice único en
   `workspace_members.user_id`); quitar ese índice habilita multi-workspace.
2. **`workspace_id NOT NULL`** en las tablas de negocio (leads, comments,
   contacts, tasks, lead_searches, lead_discoveries, copilot_calls,
   copilot_memory, daily_activity, prospecting_campaigns, prospecting_decisions).
   Un trigger `set_workspace_id` lo rellena al insertar: sesión → su workspace;
   service_role → workspace del usuario referido por la fila. Así no cambian los
   inserts del front ni de las edge functions.
3. **RLS**: toda política exige `is_member(workspace_id)`; `is_admin()` pasa a
   ser "admin del workspace actual". Los perfiles solo son visibles dentro del
   workspace (antes cualquier autenticado veía todos).
4. **Alta de usuarios**: el workspace llega en `raw_app_meta_data.workspace_id`
   (solo service_role lo escribe; el usuario no puede falsearlo). Sin workspace
   → sin acceso.
5. **`profiles.role` se mantiene** (lo leen las edge functions) y se sincroniza
   hacia `workspace_members.role`; el owner no puede degradarse.
6. **Keys** en Supabase Vault (`supabase_vault` 0.3.1, presente en prod):
   `workspace_secrets` guarda solo `secret_id` + pista; `ws_secret_set/get/delete`
   solo con grant a service_role. El navegador no puede leer `secret_id` ni valores.
7. **Monid**: `monid_usage` registra el costo real de cada run (campo `cost` de
   `GET /v1/runs/:id`); `monid_budget(ws)` = tope del workspace vs gastado en el
   mes calendario UTC. La edge function valida antes de cada run (puede pasarse
   como mucho por el costo de un run, porque el costo se conoce al terminar).
   `monid_cap_usd NULL` = sin tope (plataforma, o workspace con key propia).
8. **Edge functions** usan `_shared/workspace.ts` (resolveCaller, resolveKey,
   requirePlatformWorkspace). Un cliente nunca cae en nuestras keys de entorno,
   salvo Monid (decisión 3). Módulos con keys nuestras (find-leads,
   enrich-linkedin, meta-capi: Apify/Meta) quedan solo para el workspace de
   plataforma.
9. **Datos existentes** → workspace `ZerionStudio` (`is_platform = true`, id fijo
   `00000000-0000-4000-8000-000000000001`). El dueño (antes detectado por el
   marcador "117mgd" en el front) pasa a `owner` + `platform_admins` en la
   migración; el front ya no usa ese marcador.
10. **Fuera de alcance**: roadmap_* y prospectos (módulos internos con RLS
    `owner_id = auth.uid()`) no llevan workspace_id.

## Consecuencias
- Aislamiento probado con `scripts/test-rls.sh` (Postgres de Supabase local).
- El front debe desplegarse **después** de aplicar la migración (lee
  `platform_admins`/`workspace_members`).
- `lead_discoveries.place_id` pasa de único global a único por workspace;
  los upserts usan `onConflict: 'workspace_id,place_id'`.

## Límites de Monid por cliente (decisión del fundador, 2026-11-27)
- 100 leads por día (zona horaria del workspace) y 10 búsquedas por hora.
- Tope mensual de gasto: **$25 USD** por workspace (red de seguridad).
- Plataforma (ZerionStudio): sin límites.
- Costos observados en prod (1 corrida): Maps $0,003/lead; búsqueda completa
  $0,064/lead, de los cuales PDL es el 78%.

## Publicación de webs (decisión del fundador, 2026-11-27)
- **Netlify es el destino principal** (plan gratis permite uso comercial).
  Vercel queda como opción futura (su plan Hobby es solo no comercial, ToS §4;
  tiene API de compra de dominios: POST /v1/registrar/domains/{domain}/buy).

## Modelo comercial (decisión del fundador, 2026-11-27)
- Pago único de por vida, por metas: primeros 10 a $99 → $150 → $225 → $299 (se queda).
- Créditos incluidos: **400 leads/mes los primeros 3 meses, luego 250 leads/mes para siempre**.
  1 crédito = 1 lead normal; lead con análisis profundo (PDL) = 5 créditos.
- Más uso: (a) su propia key de Monid (sin límite, no gasta créditos) o
  (b) comprar paquetes de créditos.
- IA: el cliente trae su key de API (Anthropic/Claude, OpenAI/Codex o Google/Gemini).
- Reemplaza al tope mensual fijo de $25 como control principal; los límites de
  100 leads/día y 10 búsquedas/hora se mantienen como anti-abuso.
- Cobro de licencias: **Whop** (decisión 2026-11-27). Verificado en docs.whop.com:
  planes `one_time` con `stock` (cupos por nivel), `purchase_url` de checkout,
  webhooks Standard Webhooks (HMAC-SHA256 sobre `{webhook-id}.{webhook-timestamp}.{body}`,
  header `webhook-signature: v1,<base64>`, secret `ws_...`), eventos
  `payment.succeeded` / `membership.activated`, y entorno sandbox para pruebas.

## Arreglos de la auditoría (2026-12-02) — migración 20261202000000_audit_fixes.sql
- **Campañas automáticas solo en plataforma.** `run-campaign` usa nuestra key de
  Apify: la RLS impide que un cliente cree campañas y la función filtra todo
  (campañas, dedupe, feedback, asignación) al workspace de plataforma. Sin
  `CRON_SECRET` la función queda cerrada (antes quedaba abierta).
- **Jerarquía owner > admin > member** (`can_manage_profile` + `admin-users`):
  un admin no puede editar, desactivar, borrar ni cambiar la contraseña del
  owner ni de otro admin; solo el owner crea admins.
- **Rol desde `app_metadata`** en el alta (antes `user_metadata`, editable por
  quien se registra).
- **Límite de usuarios por workspace**: `max_members`, **3 por defecto** para
  clientes (provisional, a confirmar con el modelo comercial), sin límite en
  plataforma. Lo valida un trigger con bloqueo y `admin-users` antes de crear.
- **Presupuesto Monid con reserva atómica**: cada run reserva un techo estimado
  (`monid_reserve`, bloqueo de la fila del workspace) y al terminar se cierra
  con el costo real (`monid_settle`). Si la función muere, queda el estimado.
  Esta es la base sobre la que se debe construir el sistema de créditos.
- **Límites atómicos y búsquedas ligadas**: `monid_search_begin` valida y
  registra en una transacción. Todas las acciones pagadas gastan leads del día
  (las sueltas: 1 lead, sin contar como búsqueda por hora). `enrich-batch` y
  `finalize` solo operan sobre targets que el servidor descubrió en esa
  búsqueda (`searchId`), cada uno una vez, y `finalize` una vez por búsqueda.
- **Anti-SSRF**: las webs de terceros se descargan con `_shared/safeFetch.ts`.
