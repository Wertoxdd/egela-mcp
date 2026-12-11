# eGela MCP en Astro + Vercel — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sustituir la parte remota en Supabase por un único proyecto Astro en Vercel (`egela-mcp.vercel.app`) con OAuth propio, alta con el usuario de eGela, Neon como base de datos y tres herramientas nuevas.

**Architecture:** Astro en modo servidor (`@astrojs/vercel`, Node, región `fra1`). `src/lib` contiene la lógica pura y testeable (cliente de eGela, extracción, herramientas, cifrado, OAuth, BD); `src/pages` solo adapta peticiones HTTP a esa lógica. La BD se usa con `pg` (driver TCP estándar: funciona con Neon y con el Postgres local de los tests).

**Tech Stack:** Astro 5, Tailwind 4 (`@tailwindcss/vite`), `@modelcontextprotocol/sdk@1.32.2`, `zod@3.25.76`, `pg`, `unpdf@2.2.1`, `fflate@0.8.2`, Vitest, Node 22.

**Spec:** `docs/superpowers/specs/2026-12-11-egela-vercel-astro-design.md`

## Global Constraints

- Dominio: `https://egela-mcp.vercel.app` (variable `PUBLIC_BASE_URL`, por defecto ese valor).
- Región `fra1`; `maxDuration` 60 s.
- La contraseña de eGela nunca llega al servidor: ningún endpoint acepta un campo `password`.
- `ALLOWED_FUNCTIONS` congelado; solo funciones de lectura.
- Hosts de `redirect_uri` permitidos: claude.ai, claude.com, chatgpt.com, chat.openai.com, gemini.google.com, localhost, 127.0.0.1 (http solo para localhost/127.0.0.1).
- Access token 1 h; refresh rotatorio; código 60 s un solo uso; transacción de autorización 10 min; sesión web 1 h; vinculación 30 días absolutos.
- Límites: `/mcp` 60/min por usuario; `/api/autorizar`, `/oauth/token` 10/min por IP; `/oauth/register` 20/h por IP.
- Tests de presupuesto: `entregas_pendientes` ≤ 1.500 caracteres con 10 tareas, `notas` ≤ 1.200, `avisos` ≤ 2.000; definiciones de herramientas ≤ referencia actual × 1,3.
- Textos en castellano, sin emojis, sin marca de la EHU.

## Review Focus

1. `redirect_uri` con el host permitido pero ruta o puerto distinto del registrado → se rechaza sin redirigir. Test en Task 4.
2. Refresh token reutilizado tras rotar → se revoca toda la familia. Test en Task 4.
3. Token de eGela que funciona pero cuyo `userid` ya está vinculado a otro usuario interno → imposible por diseño (identidad = userid); test de que dos altas con el mismo userid actualizan la misma fila. Task 3.
4. Respuesta de eGela con `exception` en una herramienta nueva (función no habilitada) → mensaje claro, no error 500. Task 2.
5. PDF de más de 10 páginas sin rango → índice, no texto completo; `buscar` sin coincidencias → mensaje corto. Task 2.

---

### Task 0: Medir la referencia de tokens del sistema actual

**Files:** Create: `web/tests/budget.baseline.json`

- [ ] Ejecutar un script Deno sobre `remote/` que registre las herramientas en un `McpServer` falso y mida `JSON.stringify(tools/list)` y la salida de cada herramienta con `remote/tests/fake_egela.ts`. Guardar `{definitions: <n>, outputs: {<tool>: <n>}}`.
- [ ] Commit.

### Task 1: Proyecto Astro y librería portada

**Files:** Create `web/package.json`, `web/astro.config.mjs`, `web/vercel.json`, `web/tsconfig.json`, `web/src/lib/{config,crypto,redact,text,egela,extract}.ts`, `web/tests/{egela,extract,crypto}.test.ts`, `web/tests/fake_egela.ts`.

**Interfaces — Produces:**
- `crypto.ts`: `parseKeyring(raw: string, current: number): Keyring`, `keyringFromEnv()`, `sealToken`, `openToken`, `hmacSha256(secret: string, data: Uint8Array)`, `sha256Hex(data: Uint8Array | string)`, `randomToken(bytes = 32): string` (base64url), `timingSafeEqual`.
- `egela.ts`: `EgelaClient` (igual que ahora + métodos `actionEvents(desde: number, hasta: number)`, `courseGrades()`, `gradeItems(courseId: number)`, `newsDiscussions(courseIds: number[], limite: number)`), `ALLOWED_FUNCTIONS` ampliado con `core_calendar_get_action_events_by_timesort`, `gradereport_overview_get_course_grades`, `gradereport_user_get_grade_items`, `mod_forum_get_forums_by_courses`, `mod_forum_get_forum_discussions`; `loginToken` no existe en el servidor.
- `extract.ts`: `extract(data: Uint8Array, filename: string, from: number, to: number): Promise<{total: number; pages: {n: number; text: string}[]; outline?: string[]; error?: string}>` en proceso (sin HMAC ni extractor remoto).

- [ ] Portar los tests existentes de `remote/tests` (Deno) a Vitest; deben fallar.
- [ ] Portar el código (quitar `npm:` y `Deno.env` → `process.env`).
- [ ] `npx vitest run` → PASS. Commit.

### Task 2: Herramientas (nuevas y mejoradas) con presupuesto

**Files:** Create `web/src/lib/tools.ts`, `web/src/lib/mcp.ts`, `web/tests/tools.test.ts`, `web/tests/budget.test.ts`.

**Interfaces — Produces:** `Tools` con los métodos actuales más `entregasPendientes(dias = 14)`, `notas(asignatura?: string)`, `avisos(asignatura?: string, limite = 5)`, `leerDocumento(id, desde?, hasta?, buscar?)`. `createMcpHandler(d: McpDeps): (req: Request) => Promise<Response>` con `McpDeps = { verify(req): Promise<{userId: string}>; allow(userId): Promise<boolean>; loadToken(userId): Promise<{token: string; expiresAt: Date} | null>; deleteLink(userId): Promise<void>; fetchImpl?; baseUrl: string }`.

- [ ] Tests: `entregasPendientes` con 10 eventos ≤ 1.500 caracteres y orden por fecha; `notas()` una línea por asignatura ≤ 1.200; `avisos()` con 5 avisos ≤ 2.000 y texto recortado a ~300; `leerDocumento` de un PDF de 12 páginas sin rango devuelve "Índice"; con `buscar` devuelve solo páginas con coincidencia; con función no habilitada (`exception`/`accessexception` de función) → texto "eGela no permite ... a este conector"; `budget.test.ts` compara con `budget.baseline.json` × 1,3.
- [ ] Implementar. Descripciones ≤ 2 frases.
- [ ] `npx vitest run` → PASS. Commit.

### Task 3: Base de datos (pg + RLS)

**Files:** Create `web/db/migrations/001_inicial.sql`, `web/scripts/migrate.mjs`, `web/src/lib/db.ts`, `web/tests/db.test.ts`, `web/tests/pg.ts` (arranca Postgres 16 desechable).

**Interfaces — Produces (`db.ts`):** `createDb(url: string): Db` con `upsertLink(moodleUserid: number, sealed: Sealed, days = 30): Promise<string /*userId*/>`, `loadLink(userId)`, `deleteLink(userId)`, `deleteUser(userId)`, `linkInfo(userId)`, `rateHit(key: string, limit: number, windowSec: number): Promise<boolean>`, `clients.create/get`, `codes.create/consume`, `tokens.issue/verifyAccess/rotateRefresh/revokeFamily/revokeUser`, `cleanup()`. Operaciones por usuario dentro de `BEGIN; SET LOCAL ROLE egela_app; SELECT set_config('app.user_id',$1,true); …; COMMIT`.

- [ ] Tests: RLS impide leer la fila de otro usuario con el rol `egela_app`; dos `upsertLink` con el mismo userid → misma fila; `codes.consume` dos veces → la segunda null; `cleanup` borra caducados.
- [ ] Implementar migración (tablas del spec, `users.id uuid`, `users.moodle_userid bigint unique`) y `db.ts`.
- [ ] PASS. Commit.

### Task 4: Servidor OAuth

**Files:** Create `web/src/lib/oauth.ts`, `web/tests/oauth.test.ts`.

**Interfaces — Produces:** `registerClient(body): {client_id, …}`, `beginAuthorization(params): Promise<{transaction: string} | {error: string}>`, `completeAuthorization(transaction, cookie, egelaToken): Promise<{redirect: string}>`, `exchangeToken(form: URLSearchParams): Promise<TokenResponse | OAuthError>`, `metadata(baseUrl)`, `verifyBearer(req): Promise<{userId}>`.

- [ ] Tests: PKCE incorrecto → `invalid_grant`; `redirect_uri` distinta de la registrada → error sin redirección (Review 1); refresh reutilizado → familia revocada (Review 2); access caducado → 401; transacción firmada manipulada → rechazo; cookie de transacción distinta → rechazo.
- [ ] Implementar. PASS. Commit.

### Task 5: Rutas y páginas Astro

**Files:** Create `web/src/middleware.ts` (CSP y cabeceras), `web/src/pages/{index,autorizar,mis-datos,privacidad}.astro`, `web/src/pages/mcp.ts`, `web/src/pages/.well-known/oauth-protected-resource.ts`, `web/src/pages/.well-known/oauth-protected-resource/mcp.ts`, `web/src/pages/.well-known/oauth-authorization-server.ts`, `web/src/pages/oauth/{register,token,revoke}.ts`, `web/src/pages/api/{autorizar,entrar,cuenta}.ts`, `web/src/pages/api/cron/limpieza.ts`, `web/src/scripts/entrar-egela.ts`, `web/src/styles/global.css`, `web/public/fuentes/*`.

- [ ] `astro build` sin errores; prueba de humo con `astro preview` + eGela falso: registro → autorizar → token → `tools/list` → `listar_asignaturas`.
- [ ] Commit.

### Task 6: CI, README y despliegue

- [ ] `.github/workflows/ci.yml`: job `web` (npm ci, vitest, astro build). Quitar `latido.yml` solo tras el despliegue correcto.
- [ ] README: nueva URL y pasos para Claude y ChatGPT.
- [ ] Despliegue: cuenta Vercel del usuario, importar repo, raíz `web`, Neon desde Marketplace, variables `EGELA_ENC_KEYS`, `EGELA_ENC_CURRENT`, `TRANSACTION_SECRET`, `CRON_SECRET`; `node scripts/migrate.mjs`.
- [ ] Prueba real: primero el login real de eGela en `/autorizar` (spec, paso 0), luego conectar Claude.

### Task 7: Revisión de seguridad independiente

- [ ] Agente nuevo revisa `web/` contra los anti-objetivos del spec; corregir lo confirmado; commit.
