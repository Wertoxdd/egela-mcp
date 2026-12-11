# egela-mcp · versión remota (Astro + Vercel)

Un solo proyecto Astro con la web y el servidor MCP, desplegado en Vercel (`fra1`) con Neon (Postgres).

- `src/lib/`: lógica (cliente de eGela, extracción, herramientas, cifrado, OAuth, base de datos).
- `src/pages/`: rutas. `/mcp` es el servidor MCP; `/autorizar` la pantalla de acceso con eGela.
- `db/migrations/`: esquema. `npm run migrate` las aplica con `DATABASE_URL`.

Diseño: [`docs/superpowers/specs/2026-12-11-egela-vercel-astro-design.md`](../docs/superpowers/specs/2026-12-11-egela-vercel-astro-design.md).

## Seguridad en una línea por punto

- La contraseña de eGela va del navegador a `egela.ehu.eus`; ningún endpoint de este servidor la acepta.
- El token de eGela se guarda cifrado (AES-256-GCM, clave por usuario, `user_id` como AAD) y caduca a los 30 días.
- Tokens OAuth, códigos y sesiones: solo su SHA-256 en la base de datos. Refresh rotatorio con detección de reutilización.
- RLS forzada en `users` y `egela_links` con el rol `egela_app`.
- Solo funciones de lectura de Moodle (`ALLOWED_FUNCTIONS`, congelado).

## Variables de entorno (Vercel)

| Variable | Qué es |
|---|---|
| `DATABASE_URL` | La pone la integración de Neon |
| `EGELA_ENC_KEY` | 32 bytes en base64 (clave versión 1) |
| `EGELA_ENC_KEYS` + `EGELA_ENC_CURRENT` | Solo para rotar: `{"1":"…","2":"…"}` y la versión actual |
| `TRANSACTION_SECRET` | 32 bytes aleatorios en hex |
| `CRON_SECRET` | Aleatorio; Vercel lo manda al cron de limpieza |
| `PUBLIC_BASE_URL` | Opcional; por defecto `https://egela-mcp.vercel.app` |

## Desarrollo

```bash
npm ci
npx vitest run      # necesita PostgreSQL instalado para los tests de base de datos
npx astro check
npx astro build
```
