# egela-mcp

Conector MCP **de solo lectura** para [eGela](https://egela.ehu.eus), el Moodle de la UPV/EHU.

Hay dos versiones:

| Versión | Para | Dónde |
|---|---|---|
| **Local** (esta página) | Claude Desktop y Claude Code, en tu PC. Incluye `/egela-download` | `src/egela` |
| **Remota** | claude.ai (web y móvil), ChatGPT y Claude Code, para cualquier alumno | [`web/`](web/README.md) · **https://egela-mcp.vercel.app** |

**Para usar la versión remota** no hace falta instalar nada: copia `https://egela-mcp.vercel.app/mcp`, pégala en tu asistente como conector personalizado y entra con tu usuario de eGela. Instrucciones en [egela-mcp.vercel.app](https://egela-mcp.vercel.app).

La versión local permite que Claude Desktop consulte y lea los contenidos de tus asignaturas. Solo descarga archivos cuando lo pides con `/egela-download`.

## Qué hace

| Herramienta | Qué hace |
|---|---|
| `listar_asignaturas` | Tus asignaturas del curso actual (o todas, con `incluir_antiguas`) |
| `ver_contenidos` | Secciones, descripciones, notas del profesorado, archivos, carpetas y enlaces |
| `novedades` | Archivos nuevos o modificados desde una fecha |
| `buscar` | Archivos por nombre o sección (todas las palabras, en cualquier orden) |
| `leer_documento` | Texto de PDF, DOCX, PPTX (con notas), páginas de Moodle y texto plano, **en memoria** |
| `descargar` | Guarda archivos en tu carpeta; solo con `/egela-download` |

No entrega tareas, no escribe en foros y no envía mensajes.

## Instalación (Windows)

Necesitas Python 3.10 o superior.

```powershell
git clone https://github.com/Wertoxdd/egela-mcp.git
cd egela-mcp
python -m venv .venv
.venv\Scripts\activate
pip install -e .
```

## Iniciar sesión

```powershell
egela login
egela estado
```

Te pide tu usuario LDAP y tu contraseña.

- La contraseña **no se guarda**: solo sirve para obtener un token.
- El token se guarda en el **Administrador de credenciales de Windows**.
- `egela logout` lo borra del PC. Para revocarlo en eGela: *Preferencias > Claves de seguridad*.

### Token para la versión remota

```powershell
egela token
```

Obtiene un token y lo **copia al portapapeles** sin mostrarlo ni guardarlo, para pegarlo en la opción «Prefiero no escribir mi contraseña aquí» de la versión remota. Al pulsar Enter, vacía el portapapeles.

## Conectarlo a Claude Desktop

Edita `%APPDATA%\Claude\claude_desktop_config.json` y añade, con la ruta de tu carpeta:

```json
{
  "mcpServers": {
    "egela": {
      "command": "C:\\ruta\\a\\egela-mcp\\.venv\\Scripts\\egela.exe",
      "args": ["serve"],
      "env": {
        "EGELA_DOWNLOAD_DIR": "C:\\Users\\TU_USUARIO\\Documents\\eGela"
      }
    }
  }
}
```

Reinicia Claude Desktop.

**Recomendado:** en la configuración del conector, deja la herramienta `descargar` en **pedir aprobación**. Así nada se descarga sin que lo confirmes.

## `/egela-download`

La carpeta `skills/egela-download` contiene la skill. Comprímela en un ZIP y súbela en Claude Desktop, en *Configuración > Capacidades > Skills*.

Ejemplos:

- `/egela-download los apuntes del tema 3 de Redes`
- `/egela-download toda la asignatura de Bases de Datos`

Los archivos se guardan en `eGela/<Asignatura>/<NN - Sección>/`. Nunca se sobrescribe nada: si ya existe un archivo distinto con el mismo nombre, la copia nueva se guarda al lado con la fecha.

## Ejemplos de preguntas

- "¿Qué han subido esta semana en eGela?"
- "Enséñame los contenidos de Estructuras de Datos."
- "Resúmeme el PDF del tema 2 de Redes."

## Rendimiento

- Un documento leído por partes se descarga una sola vez y se guarda en memoria mientras Claude Desktop está abierto.
- De los PDF solo se extraen las páginas que se piden.
- Los fallos pasajeros de red o de eGela se reintentan solos.

## Limitaciones

- Los PDF escaneados no tienen texto extraíble (no hay OCR).
- `leer_documento` no abre archivos de más de 60 MB; para esos, `/egela-download`.
- `buscar` busca por nombres, no dentro de los documentos.
- Lo que Claude lee se envía a Claude: es material de tus profesores, tenlo en cuenta.

## Desarrollo

```powershell
pip install -e ".[dev]"
pytest
```
