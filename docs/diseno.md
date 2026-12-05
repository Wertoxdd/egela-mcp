# egela: diseño

Fecha: 5 de diciembre de 2026. Estado: **pendiente de tu aprobación**.

## Objetivo

Preguntarle a Claude por los contenidos de cada asignatura de eGela sin entrar a mano, y descargar archivos **solo cuando lo pidas** con `/egela-download`.

## Alcance

**Entra:**

- Listar tus asignaturas, sus secciones, archivos y enlaces.
- Un servidor MCP para que Claude consulte y lea esos contenidos.
- Descarga a demanda con `/egela-download`.

**No entra:**

- Sincronización o descarga automática.
- Escribir en eGela (entregas, foros, mensajes, cuestionarios).
- Notas, calendario y avisos.
- Varios usuarios, alojamiento en internet y uso desde el móvil.
- OCR de documentos escaneados.

**Sería un fracaso si:** descargara algo sin que lo pidas, guardara tu contraseña, filtrara el token, o pisara un archivo tuyo.

## Enfoques considerados

| Enfoque | A favor | En contra | Decisión |
|---|---|---|---|
| Usar un MCP de Moodle ya hecho | Rápido | Tu token en código ajeno, menos control | Descartado |
| Propio en Python sobre la API | Control total, a tu medida | Más trabajo | **Elegido por ti** |
| Leer las páginas web (scraping) | No depende de la API | Frágil | Descartado |

## Lo comprobado y lo pendiente

**Comprobado:** la configuración pública de eGela tiene activados los servicios web y el servicio móvil, con inicio de sesión desde la propia app.

**Pendiente:** que tu cuenta obtenga un token y que las funciones necesarias respondan. Es lo primero que se prueba; si falla, se para y se revisa el diseño.

## Piezas

Propuesta mía: Python, en Windows.

**1. Cliente de eGela** (única pieza que habla con la plataforma)

- Token: `login/token.php`, servicio `moodle_mobile_app`.
- Usuario: `core_webservice_get_site_info`.
- Asignaturas: `core_enrol_get_users_courses`.
- Contenidos: `core_course_get_contents`.
- Archivos: la URL que devuelve Moodle, autenticada con el token.

**2. Inicio de sesión**

- `egela login`, en la terminal: pide usuario y contraseña, obtiene el token y descarta la contraseña.

**3. Servidor MCP** (local, por stdio, para Claude Desktop)

- `listar_asignaturas`
- `ver_contenidos(asignatura)`
- `novedades(desde)`
- `buscar(texto)`: por nombre de sección y de archivo.
- `leer_documento(id, paginas)`: texto de PDF, DOCX, PPTX y texto plano, por tramos. **Lo lee en memoria; no guarda nada en disco.**
- `descargar(ids o asignatura)`: única herramienta que guarda archivos.

**4. Comando `/egela-download`**

Una skill de Claude llamada `egela-download`, que usa la herramienta `descargar`.

- Admite un archivo, una sección o una asignatura.
- Si no queda claro qué quieres, pregunta antes de bajar nada.

La skill y la descripción de la herramienta indican que solo se use cuando lo pidas. Es una instrucción, no un bloqueo técnico: deja `descargar` con aprobación manual en Claude Desktop.

## Descargas

    eGela/
      Redes/
        01 - Tema 1/
          apuntes.pdf

- La carpeta de destino se elige en la configuración.
- Nunca se sobrescribe: si el nombre ya existe con otro contenido, se guarda al lado con la fecha.
- Si el contenido es idéntico, no se duplica.
- Los nombres se limpian para que Windows los admita y no salgan de la carpeta.

## Seguridad

- La contraseña no se guarda ni se escribe en registros.
- El token va al Administrador de credenciales de Windows (`keyring`).
- El token solo se envía a `egela.ehu.eus` por HTTPS y se oculta en los errores.
- El texto de los documentos se trata como datos, no como instrucciones.
- Lo que Claude lea se envía a Claude: es material de tus profesores, tenlo presente.
- El repositorio no incluye token ni apuntes.

## Errores

- Token caducado o revocado: mensaje claro pidiendo `egela login`.
- Un archivo que falla no detiene el resto; se resume al final.
- Una descarga a medias no deja un archivo incompleto.
- PDF sin texto: se indica, sin inventar contenido.
- Peticiones de una en una, para no cargar la plataforma.

## Orden de construcción

1. Obtener el token y listar asignaturas con tu cuenta.
2. Servidor MCP y lectura de documentos.
3. Descarga y skill `egela-download`.

## Pruebas

Tests con respuestas de Moodle inventadas para lectura, descarga, nombres de archivo y errores, incluido que leer no escribe en disco. La prueba contra eGela real la ejecutas tú en tu PC.

## Decisiones que he tomado yo

- `/egela-download` se implementa como skill.
- Solo para ti y en tu PC.
- Windows y Claude Desktop.
- Solo lectura sobre eGela.

## Queda a criterio de quien lo programe

Librerías concretas de extracción de texto y estructura interna del código.
