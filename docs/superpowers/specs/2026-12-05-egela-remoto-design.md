# egela remoto: diseño

> **Sustituido** por `2026-12-11-egela-vercel-astro-design.md`. La implementación en Supabase (`remote/`) se eliminó el 2026-12-11.

Fecha: 5 de diciembre de 2026. Estado: **pendiente de aprobación** (revisado por un segundo lector).

## Intención

Que cualquier alumno de la UPV/EHU pueda consultar los contenidos de sus asignaturas de eGela desde claude.ai (web y móvil), ChatGPT y Gemini, conectando un único servidor MCP remoto.

La prioridad número uno es la seguridad de las credenciales: **ninguna vía por la que se filtren o se usen indebidamente los tokens de eGela de los usuarios.** Cuando la comodidad y la seguridad choquen, gana la seguridad.

Este proyecto convive con la versión local que ya existe (`src/egela`, Python, Claude Desktop y Claude Code), que no cambia.

## Objetivos

- Un servidor MCP remoto, por HTTPS, con OAuth 2.1, compatible con claude.ai, ChatGPT y Gemini.
- Cualquiera puede registrarse y vincular su cuenta de eGela.
- Las cinco herramientas de lectura de la versión local, con el mismo comportamiento.
- El usuario puede desvincularse y borrar sus datos en cualquier momento.

## No objetivos

- Descargar archivos a disco: la herramienta `descargar` solo existe en la versión local.
- Cualquier escritura en eGela.
- Universidades distintas de la UPV/EHU.
- Notas, calendario, mensajes.

## Antiobjetivos (fracaso aunque funcione)

- El servidor ve, recibe o guarda **contraseñas** de eGela.
- Un token de eGela aparece en registros, mensajes de error, respuestas a la IA, URLs o la base de datos en claro.
- El servidor llama a cualquier función de eGela que no sea de lectura.
- Un usuario accede a datos de otro.
- Robar la base de datos basta para obtener tokens usables.

## Restricciones

- Plataforma: **Supabase**, con Edge Functions en Deno/TypeScript, Auth como servidor OAuth 2.1 y Postgres.
- Límites de Edge Functions: 256 MB de memoria, **2 s de CPU por worker** (la espera de red no cuenta) y 150 s de inactividad por petición.
- El token de la app de Moodle (servicio `moodle_mobile_app`) **no se puede limitar a solo lectura** en eGela. La restricción la impone el servidor.
- Gemini solo admite apps propias en inglés, por ahora. **Las herramientas van en castellano**; Gemini se prueba, pero si no funciona no retrasa el lanzamiento.
- ChatGPT exige un plan de pago para conectores propios.

## Enfoques considerados

| Enfoque | A favor | En contra | Decisión |
|---|---|---|---|
| A. Usuario y contraseña de eGela en nuestra página | Cómodo | El servidor ve contraseñas; parece phishing | Descartado |
| **B. El alumno obtiene el token en su PC y pega solo el token** | Nunca vemos contraseñas; el token es revocable | Un paso extra la primera vez | **Elegido** |
| C. Sin servidor, cada uno en local | Riesgo de custodia cero | No sirve para ChatGPT ni Gemini web | Se mantiene como alternativa |

Para guardar el token se consideró también meterlo cifrado dentro del token OAuth, sin estado en el servidor. Se descarta porque dificulta revocarlo y porque quedaría almacenado en OpenAI, Google y Anthropic.

## Arquitectura

    Cliente IA ──OAuth──> Supabase Auth ──> página de consentimiento (web estática)
        │
        └──MCP (HTTPS)──> Edge Function `mcp` ──(token descifrado en memoria)──> egela.ehu.eus
                               │
                               └── Postgres: esquema privado, token cifrado

**Piezas:**

1. **Web estática** (React; la aloja el builder en un hosting estático gratuito). Tres páginas:
   - `/oauth/consent`: aprobar que un cliente IA acceda a tu cuenta (bloque OAuth Consent de Supabase).
   - `/vincular`: pegar el token de eGela.
   - `/mis-datos`: ver qué está vinculado, desvincular, revocar clientes y borrar la cuenta.
   - Además, la política de privacidad y una guía de uso.
2. **Edge Function `mcp`**: servidor MCP (Streamable HTTP) con `withOAuthProtectedResource()` y `withSupabase({ auth: 'user' })`.
3. **Edge Function `vincular`**: recibe el token pegado, lo valida y lo guarda cifrado. Es la única que escribe tokens.
4. **Comando local para obtener el token**: `egela token`, añadido a la CLI Python existente.

## Flujo del usuario

1. Añade la URL del servidor en su cliente IA.
2. El cliente inicia OAuth y el usuario entra en Supabase Auth con un **enlace mágico a su correo de la universidad** (`@ehu.eus` o `@ikasle.ehu.eus`).
3. Aprueba el cliente en `/oauth/consent`.
4. En la primera llamada sin cuenta vinculada, la herramienta responde con un mensaje y el enlace a `/vincular`.
5. En su PC ejecuta `egela token`: pide usuario y contraseña, obtiene el token directamente de eGela, **lo copia al portapapeles sin guardarlo ni mostrarlo** y descarta la contraseña.
6. Pega el token en `/vincular`. El servidor lo valida contra eGela y lo guarda cifrado.
7. Ya puede usar las herramientas desde cualquier cliente.

Si no puede ejecutar Python, la guía explica que el token también se puede ver en eGela, en *Preferencias > Claves de seguridad*, si eGela lo muestra. **Hay que comprobarlo con una cuenta real.**

## Herramientas MCP (remoto)

`listar_asignaturas(incluir_antiguas)`, `ver_contenidos(asignatura)`, `novedades(desde, asignatura)`, `buscar(texto, asignatura)` y `leer_documento(id, desde_pagina, hasta_pagina)`.

- Mismo comportamiento y formato de salida que la versión local (`src/egela/tools.py` es la referencia).
- Todas marcadas como solo lectura.
- `leer_documento` remoto: máximo **10 páginas por llamada** y archivos de hasta **20 MB**, por el límite de CPU. Si se agota la CPU, responde con un mensaje que recomienda la versión local, nunca con un error opaco.
- Formatos remotos: PDF, DOCX, HTML y texto. PPTX solo si cabe en los límites; si no, queda fuera de la primera versión.

## Seguridad

**1. Contraseñas:** el servidor nunca las recibe. Ninguna página ni función tiene un campo de contraseña de eGela.

**2. Lista cerrada de funciones.** El cliente de eGela del servidor solo puede llamar a:

- `core_webservice_get_site_info`
- `core_enrol_get_users_courses`
- `core_course_get_contents`
- descarga de archivos por `webservice/pluginfile.php`, solo con métodos GET

Cualquier otra función provoca un fallo en el propio código, comprobado con un test. Ninguna herramienta acepta un nombre de función ni una URL de fuera de eGela como parámetro.

**3. Cifrado del token:**

- AES-256-GCM con WebCrypto, con un IV aleatorio por cifrado.
- La clave va en un secreto de Edge Functions, nunca en la base de datos ni en el repo.
- Como dato asociado se usa el `user_id`: una fila copiada a otro usuario no se puede descifrar.
- Columna `key_version` para poder rotar la clave.
- Robar la base de datos sin la clave no da tokens usables.

**4. Base de datos y aislamiento:**

- **La extracción de texto se hace en un proyecto Supabase aparte, sin secretos.** En Supabase los secretos son de todo el proyecto, así que el código que procesa documentos de terceros (el punto más expuesto) no puede compartir proyecto con la clave de cifrado. La función `mcp` descarga los bytes y se los pasa al proyecto de extracción, que no recibe ni la clave, ni el rol de servicio, ni el token de eGela. Esa llamada va firmada con un secreto compartido que solo sirve para extraer.
- En el proyecto principal, `mcp` y `vincular` no usan el rol de servicio: usan **un rol de Postgres propio con permisos solo sobre la tabla de tokens**.
- Acceso al panel de Supabase: solo el responsable, con **verificación en dos pasos obligatoria**.

- Tabla en un esquema `private` que no expone la API REST de Supabase.
- RLS activado y sin políticas: solo las Edge Functions, con el rol de servicio, acceden a ella.
- Solo se guarda: `user_id`, texto cifrado, IV, versión de clave, id de usuario de Moodle, nombre, fecha de alta y último uso.
- Las funciones `mcp` y `vincular` usan el rol de servicio únicamente para esa tabla y filtran siempre por el `user_id` del JWT verificado, nunca por un parámetro.

**5. Que el token no salga del servidor:**

- No se escribe en registros. Las peticiones a eGela se hacen por POST con el token en el cuerpo. En las descargas va como parámetro, pero esa URL nunca se registra.
- Todos los mensajes de error pasan por una función que oculta el token.
- No se registran cuerpos ni cabeceras de las peticiones.
- Las respuestas a la IA nunca incluyen URLs de `pluginfile.php`, que llevan el token. Solo ids.
- El token descifrado vive en una variable local de la petición y no se guarda en cachés compartidas entre usuarios.

**6. Validación al vincular:**

- El token se prueba con `core_webservice_get_site_info` contra `egela.ehu.eus`. Si falla, no se guarda.
- **Un mismo usuario de Moodle solo puede estar vinculado a una cuenta** (id de Moodle único). Si ya lo está, se rechaza y se avisa.
- Un token por usuario. Al vincular uno nuevo, el anterior se sobrescribe.
- **Registro solo con correo de la universidad:** un hook de Auth ("before user created") rechaza cualquier dominio que no sea `ehu.eus` o `ikasle.ehu.eus`. No hay inicio de sesión con Google ni con GitHub.
- **Comprobación de identidad:** si los datos de `core_webservice_get_site_info` (usuario LDAP o correo) permiten relacionarlos con el correo de la cuenta, se exige que coincidan. Hay que comprobar con una cuenta real qué devuelve eGela; si no hay forma fiable de relacionarlos, se queda en el correo de la universidad más el id de Moodle único, y se anota como riesgo asumido.
- La página recuerda al usuario que puede revocarlo en *Preferencias > Claves de seguridad*.

**7. OAuth y separación de credenciales:**

- Tokens de acceso de corta duración (1 hora) con refresh.
- **`mcp` solo acepta tokens emitidos a un cliente OAuth** (se comprueba el claim de cliente). Rechaza las sesiones de la web.
- **`vincular` y las acciones de `/mis-datos` solo aceptan sesiones de la web propia.** Rechazan los tokens de clientes IA: un token robado en un cliente IA no puede cambiar el token vinculado, revocar clientes ni borrar la cuenta.
- La identidad en `/vincular` sale **solo de la sesión iniciada en la web**, nunca de un código o parámetro del enlace que devuelve la herramienta. Así nadie puede engañar a otro para que vincule su token en una cuenta ajena.
- La API REST de Supabase no expone ninguna tabla propia.
- Registro dinámico de clientes activado, porque lo necesitan los clientes IA.
- El usuario ve y revoca sus clientes en `/mis-datos`.

**8. Abuso y coste:**

- Límite de peticiones por usuario (por ejemplo, 60 por minuto y 2000 al día) con una tabla en Postgres.
- Límite global de llamadas a eGela por minuto, para no cargar la plataforma.
- Las peticiones a eGela de un mismo usuario van de una en una.

**9. Inyección de instrucciones:** no hay herramientas de escritura, así que un documento malicioso no puede provocar acciones. El texto extraído va marcado como contenido de terceros.

**El token es el mismo que el de la versión local y la app de Moodle.** eGela devuelve el mismo token a cada usuario para el servicio de la app. Por tanto:

- Desvincular borra el token del servidor, pero no lo invalida en eGela.
- Revocarlo en *Preferencias > Claves de seguridad* también desconecta la versión local y la app oficial de Moodle.
- Las páginas y la guía lo explican con claridad.

**Plan ante una brecha:** borrar todas las vinculaciones, rotar la clave y escribir a todos los usuarios (al correo de su cuenta de Auth) pidiéndoles que revoquen el token en eGela.

**10. Limpieza:**

- Desvincular borra la fila al instante.
- Borrar la cuenta elimina también el usuario de Auth y sus permisos OAuth.
- **Cada vinculación caduca a los 30 días de crearse, se use o no** (`pg_cron` y comprobación en cada petición). Después hay que volver a pegar el token. Es la forma de acotar el robo de un token de cliente IA con el plan gratuito, porque Supabase no limita la vida de los tokens de refresco sin pagar.
- Si eGela responde que el token no es válido, la fila se borra y el usuario debe volver a vincular.

**11. Cadena de suministro:** dependencias con versión fijada (`deno.lock`), las mínimas, y sin librerías de terceros para el cifrado.

**12. Antes de abrirlo al público:** una revisión de seguridad independiente del código y la configuración, y una prueba de las cinco amenazas del apartado siguiente.

## Amenazas y respuesta

| Si roban o falla... | Qué se llevan | Mitigación |
|---|---|---|
| La base de datos | Tokens cifrados, inservibles | Clave fuera de la BD |
| El token de refresco de un usuario (guardado en OpenAI, Google o Anthropic) | Lectura de los contenidos de ese usuario hasta que caduque la vinculación (30 días como máximo) o la revoque | Solo lectura; no sirve para la web ni para `vincular`; caducidad absoluta de 30 días; revocación en `/mis-datos` |
| Un fallo de autorización en el código | Riesgo de acceso cruzado | Filtro siempre por el `user_id` del JWT; tests de acceso cruzado |
| La clave de cifrado más la BD | Los tokens | Rotación de clave; cada usuario puede revocar en eGela |
| Un documento malicioso | Nada ejecutable | Sin herramientas de escritura |

## Privacidad (RGPD)

- Política de privacidad: qué se guarda, para qué, cuánto tiempo y cómo borrarlo.
- Datos mínimos: correo de Auth, id y nombre de Moodle, y el token cifrado. **No se guarda contenido de las asignaturas.**
- Los documentos se procesan en memoria y se envían al cliente IA que eligió el usuario.
- Región del proyecto Supabase: UE.

## Riesgos asumidos

- **No se consulta a la UPV/EHU** sobre la compatibilidad con su normativa TIC; es una decisión del responsable del proyecto. Si la universidad lo pidiera, el servicio se cerraría y se borrarían los datos.
- No se ha comprobado que eGela acepte peticiones desde las IPs de Supabase: es lo primero que hay que probar.
- No se ha comprobado que la extracción de PDF quepa en 2 s de CPU con documentos reales.

## Orden de construcción

1. **Prueba de viabilidad desechable:** una Edge Function mínima que, con un token de prueba, llame a `core_webservice_get_site_info` y extraiga el texto de un PDF real de 20 páginas. Si eGela bloquea las IPs de Supabase o la CPU no da, se para y se revisa el diseño.
2. Base de datos, cifrado y función `vincular`, con tests.
3. Servidor MCP con OAuth y las cinco herramientas.
4. Web estática: consentimiento, vincular, mis datos y privacidad.
5. `egela token` en la CLI local.
6. Pruebas con claude.ai, ChatGPT y Gemini; revisión de seguridad; apertura.

## Pruebas

- Unitarias: cifrado (ida y vuelta, AAD de otro usuario falla, IV distinto cada vez), lista cerrada de funciones, ocultado del token, límites de peticiones y formato de las herramientas.
- Integración con eGela simulado: flujo completo y token caducado.
- Acceso cruzado: el usuario A no puede leer la fila ni los datos de B.
- Búsqueda del token en registros: tras una batería de peticiones, el token no aparece en los logs de Supabase.

## Decisiones tuyas

- Opción B: el alumno pega solo el token.
- Para cualquier alumno, sin consultar a la UPV/EHU.
- Plan gratuito de Supabase; vinculaciones con caducidad absoluta de 30 días.
- Registro solo con correo de la universidad.
- Herramientas en castellano; Gemini opcional.

## Decisiones tomadas por mí (revisar)

- 10 páginas por lectura y 20 MB máximo en remoto.
- Límites de 60 peticiones por minuto y 2000 al día por usuario.
- Web estática en React; el hosting lo elige quien lo construya.
- El remoto vive en `remote/` dentro del mismo repo `egela-mcp`.
- Extracción de texto en un segundo proyecto Supabase sin secretos.
- Rol de Postgres propio en lugar del rol de servicio.
- `mcp` solo acepta tokens de clientes OAuth; la web, solo sesiones propias.
- Un id de Moodle por cuenta.

## Queda a criterio de quien lo construya

Serializar las peticiones de cada usuario (por ejemplo, con un bloqueo de Postgres), no seguir redirecciones cuando el token va en la URL, qué errores de eGela cuentan como token inválido, limpieza del portapapeles en `egela token`, derivación de clave por usuario (HKDF), librerías concretas de MCP en Deno (SDK oficial o mcp-lite), de extracción de texto y de interfaz web; el hosting de la web estática; la estructura interna del código.
