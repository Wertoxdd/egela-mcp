# eGela MCP en Astro + Vercel — diseño

Fecha: 2026-12-11. Sustituye a la parte remota de `2026-12-05-egela-remoto-design.md` (Supabase). La versión local en Python (`src/egela`) no cambia.

## Por qué

- La instalación actual es un lío para los compañeros: URL en Claude → correo → confirmar → PowerShell → pegar token → volver. Además el correo de Supabase sin SMTP propio solo envía unos pocos mensajes por hora.
- Hay demasiadas piezas: dos proyectos de Supabase, GitHub Pages, Supabase Auth, extractor aparte y un "latido" para que no se pausen. Límite de 2 s de CPU en las funciones.
- El usuario quiere el stack de midudev: **Astro (+ Tailwind) desplegado en Vercel**.

## Objetivos

1. Conectar en **2 pasos**: pegar la URL en Claude y entrar con usuario y contraseña de eGela.
2. **Una sola pieza**: un proyecto Astro con la web y el endpoint MCP, en Vercel, con Neon (Postgres) como base de datos.
3. Más información de eGela: entregas pendientes, notas y avisos.
4. Respuestas más útiles: buscar dentro de un documento y leer PDF largos por partes.
5. Mantener la **optimización de código y de tokens** (respuestas compactas, caché, descripciones cortas) y medirla en los tests.
6. Robustez: errores que dicen al alumno qué hacer y revisión de seguridad independiente al final.

## No objetivos

- Gemini (no permite conectores propios en la UE) y cobrar.
- Cambiar la versión local en Python.
- Escribir en eGela: el conector sigue siendo **solo lectura**.

## Anti-objetivos (sería un fracaso aunque funcione)

- Que nuestro servidor vea, reciba o guarde la contraseña de eGela, aunque sea de pasada.
- Que un token de eGela salga del servidor hacia la IA, los logs o el navegador de otra persona.
- Que la web parezca una copia de la EHU (logo, colores, dominio): se vería como phishing.
- Que el conector gaste más tokens de chat que ahora.

## Restricciones

- Vercel Hobby: solo uso no comercial; un cron diario como máximo. Si algún día se cobra, hay que pasar a Pro.
- Región de las funciones: `fra1` (Frankfurt), cerca de eGela y dentro de la UE.
- **Verificado el 2026-12-11:** `https://egela.ehu.eus/login/token.php` responde con CORS abierto: una página de otro origen puede leer la respuesta (prueba con usuario inventado → `invalidlogin`).
- eGela: Moodle 4.5, servicio `moodle_mobile_app`; el `username` que devuelve `site_info` es numérico (no coincide con el correo), así que la identidad es el `userid` de Moodle.

## Enfoques considerados

| Enfoque | A favor | En contra | Decisión |
|---|---|---|---|
| **Astro + Vercel + Neon** | Stack de midudev; web y MCP en un proyecto; despliegue al hacer push; no se pausa; sin límite de 2 s; reutiliza el TypeScript actual | Hobby no comercial; el servidor OAuth lo hacemos nosotros | **Elegido por el usuario** |
| Python FastMCP en Oracle Cloud | Un solo lenguaje con la versión local; sin límites | Mantener un servidor propio | Descartado |
| Cloudflare Workers | Librería OAuth oficial | 10 ms de CPU gratis: no da para PDF | Descartado |
| Seguir en Supabase simplificado | Cambio pequeño | No arregla pausas ni límites | Descartado |

Base de datos: **Neon** (elegido por el usuario) por la integración de Vercel; se duerme sin uso y despierta sola. Supabase y Turso descartados.

Acceso: **usuario y contraseña de eGela introducidos en nuestra página, enviados por el navegador directamente a eGela** (elegido por el usuario), con el comando de PowerShell como alternativa.

## Arquitectura

```
Claude/ChatGPT ──OAuth 2.1──▶ Vercel (Astro, Node, fra1)
                               ├─ páginas: /, /autorizar, /mis-datos, /privacidad
                               ├─ /.well-known/oauth-protected-resource
                               ├─ /.well-known/oauth-authorization-server
                               ├─ /oauth/register  /oauth/token  /oauth/revoke
                               ├─ /api/autorizar   (recibe token de eGela, emite código)
                               ├─ /api/cuenta      (mis datos: renovar, desvincular, borrar)
                               ├─ /mcp             (servidor MCP, stateless)
                               └─ /api/cron/limpieza (Vercel Cron, diario)
                                       │
                                       ├──▶ Neon Postgres (tokens cifrados, OAuth)
                                       └──▶ egela.ehu.eus (solo funciones de lectura)

Navegador del alumno ──usuario+contraseña──▶ egela.ehu.eus/login/token.php  (nunca a Vercel)
```

### Flujo de conexión

1. El alumno pega `https://<dominio>/mcp` en Claude. Claude descubre los metadatos, se registra (registro dinámico) y abre `/autorizar?client_id&redirect_uri&state&code_challenge…`.
2. El servidor (Astro SSR) valida `client_id`, que `redirect_uri` coincida exactamente con la registrada y que su host esté en la lista permitida (claude.ai, claude.com, chatgpt.com, chat.openai.com, gemini.google.com, localhost, 127.0.0.1), PKCE `S256` y `response_type=code`. Si algo falla, muestra el error y **no redirige**.
3. La página muestra: "Entra con tu usuario de eGela" (usuario LDAP + contraseña), una explicación corta de que la contraseña va directa a eGela con enlace al código, y un desplegable "Prefiero no escribir mi contraseña aquí" con el comando de PowerShell y un campo para pegar el token.
4. El JS del navegador hace `POST https://egela.ehu.eus/login/token.php` con `service=moodle_mobile_app`. El campo de contraseña se vacía en cuanto sale la petición. Se descarta `privatetoken`.
5. El navegador envía a `/api/autorizar` (mismo origen) solo `{token, transacción}`. La transacción es un identificador firmado (HMAC, 10 min) emitido en el paso 2 que lleva los parámetros OAuth validados y va ligado a una cookie `HttpOnly; Secure; SameSite=Lax` (anti-CSRF).
6. El servidor llama a `core_webservice_get_site_info` con el token, obtiene `userid`, cifra el token y lo guarda (alta o actualización), emite un código de un solo uso (60 s) y redirige a `redirect_uri?code&state`.
7. Claude canjea el código en `/oauth/token` (verifica PKCE) y recibe un access token opaco (1 h) y un refresh token rotatorio. Los dos caducan como mucho cuando caduca la vinculación (30 días).

Mismo flujo para `/mis-datos`: al entrar con eGela se crea una sesión web (cookie `HttpOnly`, 1 h) en vez de un código OAuth.

### Identidad y caducidad

- `users.moodle_userid` es la identidad. No hay correo ni contraseña propia.
- Caducidad absoluta de la vinculación: 30 días desde que se vinculó (igual que ahora). Renovar = volver a entrar con eGela.
- Aviso de caducidad en las respuestas de las herramientas cuando quedan ≤5 días (ya existe: `avisoCaducidad`).

### Datos (Neon)

Tablas mínimas: `users` (moodle_userid PK, creado), `egela_links` (user, ciphertext, iv, key_version, expires_at), `oauth_clients`, `oauth_codes`, `oauth_tokens`, `rate_limits`.

- Tokens de eGela: AES-256-GCM con clave derivada por usuario (HKDF) y `user_id` como AAD; `key_version` para rotar. Se reutiliza `crypto.ts`.
- Códigos y tokens OAuth: aleatorios de 32 bytes; en la BD solo su SHA-256.
- Todas las consultas filtran por el `user_id` del token verificado. Se mantiene RLS forzado como segunda barrera (decisión del constructor): la migración crea el rol `egela_app` sin permisos de propietario, y cada operación abre una transacción explícita que hace `SET LOCAL ROLE egela_app` y `set_config('app.user_id', …, true)`. Así basta con la `DATABASE_URL` que pone la integración de Neon, sin variables extra para el usuario. Se usa el driver de Neon en modo transacción (WebSocket/Pool), no consultas HTTP sueltas.
- Limpieza diaria (Vercel Cron, protegido con `CRON_SECRET`): borra vinculaciones, códigos y tokens caducados.

### Servidor MCP

- Ruta `/mcp` con el SDK oficial `@modelcontextprotocol/sdk` y `WebStandardStreamableHTTPServerTransport` en modo stateless (como ahora).
- Sin token o con token inválido: `401` con `WWW-Authenticate` apuntando a los metadatos (RFC 9728).
- Se portan de Deno a Node: `egela.ts`, `text.ts`, `tools.ts`, `redact.ts`, `crypto.ts` y la extracción (unpdf, fflate). El extractor deja de ser un proyecto aparte.

### Herramientas

Se mantienen `listar_asignaturas`, `ver_contenidos`, `novedades`, `buscar` y `leer_documento`. Nuevas:

| Herramienta | Funciones de Moodle | Salida por defecto |
|---|---|---|
| `entregas_pendientes(dias=14)` | `core_calendar_get_action_events_by_timesort` | Una línea por tarea: asignatura · título · fecha límite · si está entregada |
| `notas(asignatura?)` | `gradereport_overview_get_course_grades`; con asignatura, `gradereport_user_get_grade_items` | Una línea por asignatura; con asignatura, una por actividad calificada |
| `avisos(asignatura?, limite=5)` | `mod_forum_get_forums_by_courses`, `mod_forum_get_forum_discussions` (foro de avisos) | Título, fecha y las primeras ~300 letras de cada aviso |

Cambios en `leer_documento`: parámetro `buscar` (devuelve solo los fragmentos que coinciden y su página) y `paginas` (rango). Si un PDF tiene más de 10 páginas y no se pide rango, devuelve el índice (marcadores, o la primera línea de cada página) en vez del texto.

`ALLOWED_FUNCTIONS` se amplía exactamente con esas funciones y sigue congelado. Antes de implementar cada herramienta hay que comprobar con un token real que eGela la tiene habilitada en `moodle_mobile_app`; si no, la herramienta se omite y se anota.

### Optimización de tokens y de código

- Descripciones de herramientas de 1–2 frases.
- Salidas en texto plano, sin URLs de `pluginfile`, sin JSON anidado.
- Caché por usuario en memoria de la instancia (5 min para cursos y contenidos; LRU de documentos extraídos de hasta 100 MB).
- **Tests de presupuesto (decisión del constructor):** antes de portar nada se mide el sistema actual (tamaño total de las definiciones de herramientas y de cada salida con datos de ejemplo). Dos topes: (a) cada salida no puede superar su medida actual, o un tope fijo en las herramientas nuevas (`entregas_pendientes` ≤ 1.500 caracteres con 10 tareas, `notas` ≤ 1.200, `avisos` ≤ 2.000); (b) las definiciones de todas las herramientas juntas no pueden superar la referencia actual en más de un 30 %. Si se pasan, el test falla.
- Astro manda 0 KB de JS salvo en `/autorizar` y `/mis-datos`.

### Web

- Astro + Tailwind, con el estilo minimalista actual (sin marca de la EHU). Fuente Atkinson Hyperlegible Next autoalojada.
- CSP por cabecera (`vercel.json` o middleware): `connect-src 'self' https://egela.ehu.eus`; `frame-ancestors 'none'`; sin scripts de terceros.
- Páginas: inicio (qué es + URL para copiar + pasos para Claude y ChatGPT), autorizar, mis datos (días restantes, renovar, desvincular, cerrar sesiones, borrar todo) y privacidad.

### Errores (lo que ve el alumno)

- Contraseña incorrecta: "Usuario o contraseña de eGela incorrectos." (`invalidlogin`).
- eGela caído o sin red: "No se puede contactar con eGela ahora mismo. Prueba en unos minutos."
- Vinculación caducada (dentro del chat): "Tu conexión con eGela ha caducado. Entra de nuevo en <url>/mis-datos." Sin repetir todo el alta.
- Límite de uso: mensaje con cuánto esperar.

### Límites de uso

- `/mcp`: 60 peticiones por minuto por usuario.
- `/api/autorizar` y `/oauth/token`: 10 por minuto por IP.
- `/oauth/register`: 20 por hora por IP.

## Lo que decidió el usuario

- Stack: Astro (framework de midudev), en Vercel.
- Base de datos: Neon.
- Acceso: usuario y contraseña de eGela en nuestra página, con el navegador hablando directamente con eGela; PowerShell como alternativa.
- Mantener la optimización de código y de tokens.
- Prioridad: los compañeros, con la instalación lo más cómoda posible.

## Lo que queda a criterio de quien lo construya

- Estructura de carpetas del proyecto Astro (propuesta: `web/` en la raíz del repo, sustituyendo a `remote/`).
- Elegir entre implementar el servidor OAuth a mano (PKCE, registro dinámico, rotación de refresh) o con una librería mantenida, siempre que cumpla lo de arriba y tenga tests.
- Formato exacto de las líneas de salida, dentro de los topes de tamaño.

## Migración y despliegue

0. **Primera tarea, antes de construir nada más:** prototipo de `/autorizar` en local con el que el usuario entra con su cuenta real de eGela, para confirmar que la respuesta correcta de `token.php` también se puede leer desde otra web (la prueba del 2026-12-11 solo cubrió `invalidlogin`). Si falla, el comando de PowerShell pasa a ser el camino principal y se replantea `/autorizar` con el usuario.
1. Crear el proyecto Astro, portar el código y pasar tests (Vitest) y CI.
2. El usuario crea la cuenta de Vercel con GitHub, importa el repo y añade Neon desde el Marketplace. Variables: `ENCRYPTION_KEY` (32 bytes, generada en su PC), `TRANSACTION_SECRET`, `CRON_SECRET`; `DATABASE_URL` la pone la integración.
3. Migraciones SQL en Neon.
4. Probar de punta a punta con la cuenta del usuario y después con un compañero.
5. Revisión de seguridad independiente hecha por un agente que no haya escrito el código; corregir lo que encuentre.
6. Actualizar el README con la nueva URL. Borrar los dos proyectos de Supabase y el workflow `latido.yml` solo cuando todo funcione (los vinculados actuales tendrán que reconectar una vez).
