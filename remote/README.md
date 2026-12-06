# egela-mcp remoto

Servidor MCP **remoto y multiusuario** para eGela. Cualquier alumno de la UPV/EHU lo conecta desde **claude.ai** (web, escritorio y móvil), **ChatGPT**, **Gemini** o **Claude Code**, sin instalar nada salvo para obtener su token una vez.

El diseño completo, con las amenazas consideradas, está en [`docs/superpowers/specs/2026-12-05-egela-remoto-design.md`](../docs/superpowers/specs/2026-12-05-egela-remoto-design.md).

## Cómo está montado

```
Cliente IA ──OAuth──> Supabase Auth ──> web estática (consentimiento)
    │
    └──MCP──> función `mcp` ──> eGela (solo 3 funciones de lectura)
                  │   └──bytes──> proyecto EXTRACTOR (sin secretos) ──> texto
                  └── Postgres: esquema `private`, token cifrado, RLS por usuario
```

| Carpeta | Qué es |
|---|---|
| `supabase/` | Proyecto principal: migración SQL, funciones `mcp`, `cuenta` y `prueba` |
| `extractor/` | Segundo proyecto Supabase: solo extrae texto de documentos |
| `web/` | Web estática: entrar, consentimiento, vincular, mis datos, privacidad |
| `tests/` | Tests en Deno y pruebas SQL de las políticas RLS |

## Barreras de seguridad

- **Nunca se ve una contraseña.** El alumno obtiene su token en su PC con `egela token` y solo pega el token.
- **Lista cerrada.** El servidor solo puede llamar a `core_webservice_get_site_info`, `core_enrol_get_users_courses` y `core_course_get_contents`. Cualquier otra función falla antes de salir.
- **El token solo viaja a `https://egela.ehu.eus`**, nunca siguiendo redirecciones, y nunca aparece en respuestas, URLs devueltas a la IA, errores ni registros.
- **Cifrado AES-256-GCM** con una clave por usuario derivada por HKDF y el `user_id` como dato asociado. La clave maestra está en un secreto, fuera de la base de datos.
- **Base de datos:** esquema `private` que la API no expone, rol propio `egela_app` (no el rol de servicio) y RLS forzado por usuario.
- **Credenciales separadas:** `mcp` solo acepta tokens de clientes OAuth (claim `client_id`); `cuenta` solo acepta sesiones de la web. Un token robado a un asistente no puede cambiar ni borrar nada.
- **Página de consentimiento** que solo aprueba clientes que vuelven a Claude, ChatGPT, Google o `localhost`. Bloquea clientes falsos registrados dinámicamente.
- **Extracción aislada** en otro proyecto, sin acceso a la clave, al token ni a la base de datos. Las peticiones van firmadas con HMAC y caducan a los 2 minutos.
- **Registro solo con correo de la UPV/EHU** (hook de Auth), **un id de Moodle por cuenta** y **comprobación de que el token es del mismo alumno**.
- **Caducidad absoluta de 30 días**, límites de peticiones y borrado automático si eGela rechaza el token.
- **Web con CSP estricta**, sin scripts en línea, sin `innerHTML` con datos externos, sin marcos y sin enviar el referrer.

---

## Despliegue asistido (este repo)

Este repo ya está preparado para el despliegue de Wertoxdd: proyecto `eGela MCP` (`zlseavlewrvfqamfjrpm`), extractor en un proyecto aparte, `eGela Extractor` (lo crea el script), y web en GitHub Pages.

1. Activa GitHub Pages: *Settings › Pages › Source: GitHub Actions*. El workflow `pages.yml` publica `remote/web` en `https://wertoxdd.github.io/egela-mcp/`.
2. Desde la carpeta del repo:

   ```powershell
   powershell -ExecutionPolicy Bypass -File remote\configurar.ps1
   ```

   El script genera los secretos en tu PC, crea el proyecto extractor y lo despliega, guarda los secretos, aplica la configuración de Auth y despliega las funciones. Al final te pide pegar una línea en el SQL Editor.
3. Sigue con la prueba de viabilidad (paso 8 de abajo) y el latido (paso 10).

La web en GitHub Pages no admite cabeceras propias: la CSP va en una etiqueta `meta` y la protección contra marcos se hace con `js/marco.js`.

## Correo propio (para muchos usuarios)

El correo por defecto de Supabase envía muy pocos correos por hora y no permite cambiar la plantilla. Con un SMTP propio entra cualquier alumno y el correo trae un código de 6 dígitos.

Opción gratuita y sencilla: **una cuenta de Gmail dedicada** (por ejemplo, `egelamcp@gmail.com`; unos 500 correos al día).

1. Crea la cuenta, activa la **verificación en dos pasos** y genera una **contraseña de aplicación** en *Cuenta de Google › Seguridad › Contraseñas de aplicaciones*.
2. En Supabase (proyecto eGela MCP): *Authentication › Emails › SMTP Settings › Enable custom SMTP*:
   - Sender email: la cuenta de Gmail. Sender name: `egela-mcp`.
   - Host: `smtp.gmail.com`. Port: `465`. Username: la cuenta de Gmail. Password: la contraseña de aplicación.
   La contraseña se escribe solo en el panel de Supabase: no la pongas en el repo ni en ningún chat.
3. Desde `remote`: `npx --yes supabase@latest config push --project-ref zlseavlewrvfqamfjrpm`. Activa la plantilla con código y sube el límite a 100 correos por hora.

La página de entrar acepta el código y el enlace, así que funciona antes y después de este cambio.

## Despliegue paso a paso (genérico)

Necesitas: una cuenta de **Supabase**, una de **Netlify** (o Cloudflare Pages), **Node.js** (para `npx supabase`) y Python con la versión local de `egela` instalada.

> Los comandos son para PowerShell en Windows. Donde pone `TU-...`, pon tu valor.

### 0. Protege tu cuenta de Supabase

Activa la **verificación en dos pasos** en tu cuenta de Supabase. Quien entre en tu panel tendría la clave y la base de datos.

### 1. Crea los dos proyectos (región UE)

En [supabase.com/dashboard](https://supabase.com/dashboard):

- `egela-mcp`: el principal.
- `egela-extractor`: el extractor. **No lo conectes a nada más.**

Apunta el *project ref* de cada uno: es la parte `xxxx` de `https://xxxx.supabase.co`.

En el principal, comprueba en *Settings › JWT Keys* que se usan **claves de firma asimétricas** (ECC o RSA). Si sigue con el secreto compartido antiguo (HS256), migra a las nuevas: el servidor rechaza HS256 a propósito.

### 2. Despliega el extractor

```powershell
cd remote\extractor
npx supabase login
npx supabase link --project-ref TU-REF-EXTRACTOR
python -c "import secrets; print(secrets.token_urlsafe(48))"   # copia el resultado: EXTRACTOR_SECRET
npx supabase secrets set EXTRACTOR_SECRET=EL-SECRETO-GENERADO
npx supabase db push        # solo crea la función latido() (ver paso 10)
npx supabase functions deploy extract
```

Su dirección es `https://TU-REF-EXTRACTOR.supabase.co/functions/v1/extract`.

### 3. Base de datos del proyecto principal

```powershell
cd ..\          # carpeta remote
npx supabase link --project-ref TU-REF-PRINCIPAL
npx supabase db push
```

Pon una contraseña larga al rol `egela_app` desde el *SQL Editor* del panel:

```sql
alter role egela_app with password 'UNA-CONTRASEÑA-LARGA-Y-ALEATORIA';
```

Para generarla: `python -c "import secrets; print(secrets.token_urlsafe(32))"`.

Copia la cadena de conexión de *Connect › Transaction pooler* (puerto **6543**) y cambia el usuario por `egela_app.TU-REF-PRINCIPAL`:

```
postgresql://egela_app.TU-REF-PRINCIPAL:LA-CONTRASEÑA@aws-0-eu-XXXX.pooler.supabase.com:6543/postgres
```

### 4. Secretos del proyecto principal

Genera la clave de cifrado (guárdala también en un gestor de contraseñas: si la pierdes, todos tendrán que volver a vincular):

```powershell
python -c "import base64, os; print(base64.b64encode(os.urandom(32)).decode())"
```

```powershell
npx supabase secrets set `
  EGELA_DB_URL="postgresql://egela_app.TU-REF-PRINCIPAL:LA-CONTRASEÑA@...:6543/postgres" `
  EGELA_ENC_KEYS='{"1":"LA-CLAVE-BASE64"}' `
  EGELA_ENC_CURRENT=1 `
  EXTRACTOR_URL=https://TU-REF-EXTRACTOR.supabase.co/functions/v1/extract `
  EXTRACTOR_SECRET=EL-MISMO-SECRETO-DEL-PASO-2 `
  WEB_URL=https://TU-WEB.netlify.app `
  EGELA_IDENTITY_CHECK=estricto
```

### 5. Web estática

1. En `web/config.js` cambia `TU-PROYECTO` y `TU-CLAVE-PUBLICABLE`. La clave publicable está en *Settings › API Keys*; es pública por diseño.
2. En `web/_headers` cambia `TU-PROYECTO` en `connect-src`.
3. En `web/index.html` no hace falta tocar nada: la dirección del servidor sale de `config.js`.
4. En `web/privacidad.html` cambia `CORREO-DE-CONTACTO`.
5. Publica la carpeta `remote/web` en Netlify: *Add new site › Deploy manually* y arrastra la carpeta, o conecta el repo con *Base directory* `remote/web` y sin comando de build. Funciona aunque el repo sea privado.
6. Apunta la dirección final (por ejemplo, `https://egela-mcp.netlify.app`).

### 6. Configuración de Auth

En `supabase/config.toml` cambia `TU-WEB.netlify.app` por tu dirección y aplica:

```powershell
npx supabase config push
```

Comprueba en el panel:

- *Authentication › OAuth Server*: activado, con el registro dinámico activado y la ruta `/consentimiento.html`.
- *Authentication › Hooks*: "Before User Created" apunta a `public.hook_restrict_signup`.
- *Authentication › Sign In / Providers*: solo Email.
- *Authentication › URL Configuration*: Site URL = tu web.

Si `config push` no aplica algo, configúralo a mano en esas mismas pantallas.

### 7. Despliega las funciones

```powershell
npx supabase functions deploy mcp
npx supabase functions deploy cuenta
npx supabase functions deploy prueba
```

### 8. Prueba de viabilidad (obligatoria antes de seguir)

Comprueba desde los servidores de Supabase que eGela responde, que el extractor cabe en la CPU y qué devuelve eGela como usuario.

```powershell
$clave = python -c "import secrets; print(secrets.token_urlsafe(32))"
npx supabase secrets set PRUEBA_CLAVE=$clave
egela token        # copia tu token al portapapeles
$token = Get-Clipboard
Invoke-RestMethod -Method Post `
  -Uri https://TU-REF-PRINCIPAL.supabase.co/functions/v1/prueba `
  -Headers @{ "x-prueba-clave" = $clave } `
  -ContentType "application/json" `
  -Body (@{ token = $token; email = "TU-USUARIO@ikasle.ehu.eus" } | ConvertTo-Json) | ConvertTo-Json -Depth 5
Remove-Variable token; Set-Clipboard -Value " "
```

Cómo leer el resultado:

| Apartado | Si sale bien | Si sale mal |
|---|---|---|
| `1_egela_responde` | `ok: true` | eGela bloquea las IPs de Supabase: el servidor remoto no es viable así |
| `2_extractor.veredicto` | `OK` | `NO cabe en la CPU`: baja `MAX_PAGES` del extractor y `MAX_PAGES_PER_READ` (por ejemplo, a 5) |
| `3_identidad.coincide_con_tu_correo` | `true`: deja `EGELA_IDENTITY_CHECK=estricto` | `false`: mira qué formato tiene `username_devuelto_por_egela`. Si no hay forma de relacionarlo con el correo, pon `desactivado` y anótalo como riesgo asumido |

**Después, borra la función de prueba:**

```powershell
npx supabase functions delete prueba
npx supabase secrets unset PRUEBA_CLAVE
```

### 9. Conecta tu asistente

Dirección del servidor: `https://TU-REF-PRINCIPAL.supabase.co/functions/v1/mcp`

- **Claude:** *Configuración › Conectores › Añadir conector personalizado*.
- **ChatGPT:** *Configuración › Apps/Conectores* (requiere plan de pago).
- **Gemini:** *Configuración › Apps conectadas › app propia* (por ahora solo en inglés: si no funciona, no bloquea el resto).
- **Claude Code:** `claude mcp add --transport http egela https://TU-REF-PRINCIPAL.supabase.co/functions/v1/mcp`

Flujo: entrar con el correo de la EHU, autorizar, pedir "lista mis asignaturas", seguir el enlace para vincular y pegar el token de `egela token`.

### 10. Latido para que no se pausen

En el plan gratuito, Supabase pausa los proyectos con poca actividad de base de datos durante 7 días. El extractor se pausaría aunque se use, porque sus funciones no tocan la base de datos, y el principal se pausaría en vacaciones.

El workflow `.github/workflows/latido.yml` llama cada 3 días a `latido()` en los dos proyectos. Esa función solo devuelve `1`: no lee ni escribe ninguna tabla.

1. En este repo ya no hace falta: el workflow lleva las URL y claves publicables de los dos proyectos. Para otro despliegue, en GitHub: *Settings › Secrets and variables › Actions › New repository secret*, crea estos cuatro:

   | Secreto | Valor |
   |---|---|
   | `SUPABASE_PRINCIPAL_URL` | `https://TU-REF-PRINCIPAL.supabase.co` |
   | `SUPABASE_PRINCIPAL_KEY` | clave publicable del principal |
   | `SUPABASE_EXTRACTOR_URL` | `https://TU-REF-EXTRACTOR.supabase.co` |
   | `SUPABASE_EXTRACTOR_KEY` | clave publicable del extractor |

   Son claves publicables, públicas por diseño. **Nunca pongas aquí la clave secreta ni un token personal de Supabase.**

2. En *Actions › Latido de Supabase › Run workflow*, lánzalo a mano una vez. Los dos proyectos deben salir como `OK`.

Si un día falla, GitHub te avisa por correo. Normalmente significa que un proyecto se ha pausado: restáuralo en el panel con *Restore project*. Supabase no publica qué cuenta exactamente como actividad suficiente, así que el latido reduce mucho el riesgo, pero no lo elimina. La única garantía es el plan de pago.

### 11. Antes de abrirlo a más gente

- [ ] La prueba de viabilidad ha salido bien y la función `prueba` está borrada.
- [ ] Busca un trozo de tu token en *Logs* de las funciones: no debe aparecer.
- [ ] Prueba a conectar un cliente con un destino raro: la página de consentimiento debe bloquearlo.
- [ ] Prueba a vincular el token de un compañero desde tu cuenta, con su permiso: debe rechazarse.
- [ ] Revisión de seguridad independiente del código y la configuración.

---

## Mantenimiento

**Rotar la clave de cifrado.** Añade una versión nueva y pásala a actual:

```powershell
npx supabase secrets set EGELA_ENC_KEYS='{"1":"CLAVE-ANTIGUA","2":"CLAVE-NUEVA"}' EGELA_ENC_CURRENT=2
```

Las vinculaciones nuevas usan la 2. Como todas caducan a los 30 días, pasado ese plazo puedes quitar la 1.

**Ante una brecha:**

1. En el *SQL Editor*: `delete from private.egela_links;`
2. Rota la clave (quita la antigua al momento).
3. Escribe a los usuarios (`select email from auth.users;`) pidiéndoles que revoquen su token en eGela: *Preferencias › Claves de seguridad*.

**Si un proyecto se pausa:** entra en el panel, ábrelo y pulsa *Restore project*. Vuelve con los datos, las funciones y los secretos tal como estaban. La caducidad de 30 días se comprueba en cada petición, así que ningún token caducado se usa aunque la limpieza diaria no haya corrido durante la pausa.

**Si la universidad pide cerrarlo:** borra las funciones y `delete from private.egela_links; delete from auth.users;`.

## Tests

```powershell
cd remote
deno task test       # 49 tests: cifrado, lista cerrada, OAuth, MCP, cuenta, extractor
deno task check      # tipos de las cuatro funciones
bash tests/sql/run.sh   # opcional, con PostgreSQL local: barreras RLS
```
