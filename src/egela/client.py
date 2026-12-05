"""Cliente de eGela: la única pieza que habla con la plataforma."""

from __future__ import annotations

import time
import unicodedata
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse

import requests

from . import config
from .auth import AuthError

# Errores de Moodle que significan "el token ya no vale".
_TOKEN_ERRORS = {"invalidtoken", "accessexception", "servicerequireslogin"}

CACHE_SECONDS = 300


class EgelaError(Exception):
    """Error devuelto por eGela o de red."""


def redact(text: str, token: str) -> str:
    """Quita el token de cualquier texto (mensajes de error, URLs)."""
    # Los tokens reales de Moodle tienen 32 caracteres; uno muy corto no se busca
    # para no destrozar el mensaje.
    return text.replace(token, "***") if token and len(token) >= 8 else text


def normalize(text: str) -> str:
    """Minúsculas y sin tildes, para buscar sin que importe cómo se escriba."""
    text = unicodedata.normalize("NFKD", text)
    return "".join(c for c in text if not unicodedata.combining(c)).casefold()


@dataclass
class FileRef:
    """Un archivo dentro de una asignatura."""

    id: str  # "<curso>:<cmid>:<n>"
    course_id: int
    course_name: str
    section: str
    module: str
    filename: str
    url: str
    size: int
    mimetype: str
    timemodified: int


class EgelaClient:
    def __init__(self, token: str, session: requests.Session | None = None, base_url: str | None = None):
        self.token = token
        self.base_url = (base_url or config.BASE_URL).rstrip("/")
        self.http = session or _make_session()
        self._host = urlparse(self.base_url).hostname
        self._cache: dict[Any, tuple[float, Any]] = {}
        self._userid: int | None = None

    # ---- llamadas a la API -------------------------------------------------

    def call(self, wsfunction: str, **params: Any) -> Any:
        data = {"wstoken": self.token, "wsfunction": wsfunction, "moodlewsrestformat": "json"}
        data.update(flatten(params))
        try:
            resp = self.http.post(f"{self.base_url}/webservice/rest/server.php", data=data, timeout=60)
            resp.raise_for_status()
            result = resp.json()
        except requests.RequestException as exc:
            raise EgelaError(redact(f"Error de conexión con eGela: {exc}", self.token)) from None
        except ValueError:
            raise EgelaError("eGela ha devuelto una respuesta que no es JSON.") from None
        if isinstance(result, dict) and "exception" in result:
            code = result.get("errorcode", "")
            msg = redact(result.get("message", code), self.token)
            if code in _TOKEN_ERRORS:
                raise AuthError(f"El token no es válido o ha caducado ({msg}). Ejecuta `egela login`.")
            raise EgelaError(f"eGela: {msg} ({code})")
        return result

    def _cached(self, key: Any, fn):
        hit = self._cache.get(key)
        if hit and time.monotonic() - hit[0] < CACHE_SECONDS:
            return hit[1]
        value = fn()
        self._cache[key] = (time.monotonic(), value)
        return value

    # ---- datos -------------------------------------------------------------

    def site_info(self) -> dict:
        info = self._cached("site", lambda: self.call("core_webservice_get_site_info"))
        self._userid = info["userid"]
        return info

    def courses(self) -> list[dict]:
        if self._userid is None:
            self.site_info()
        return self._cached(
            "courses", lambda: self.call("core_enrol_get_users_courses", userid=self._userid)
        )

    def contents(self, course_id: int) -> list[dict]:
        return self._cached(("contents", course_id), lambda: self.call("core_course_get_contents", courseid=course_id))

    def find_course(self, query: str | int) -> dict:
        """Encuentra una asignatura por id o por parte del nombre."""
        courses = self.courses()
        q = str(query).strip()
        if q.isdigit():
            for c in courses:
                if c["id"] == int(q):
                    return c
        nq = normalize(q)
        matches = [c for c in courses if nq in normalize(c.get("fullname", "")) or nq in normalize(c.get("shortname", ""))]
        if len(matches) == 1:
            return matches[0]
        if not matches:
            raise EgelaError(f"No encuentro ninguna asignatura que coincida con «{q}».")
        names = ", ".join(f"{c['fullname']} (id {c['id']})" for c in matches)
        raise EgelaError(f"«{q}» coincide con varias asignaturas: {names}. Concreta más o usa el id.")

    def files(self, course: dict) -> list[FileRef]:
        """Todos los archivos de una asignatura, con su id estable."""
        out: list[FileRef] = []
        for section in self.contents(course["id"]):
            sname = section.get("name") or f"Sección {section.get('section', '')}"
            for mod in section.get("modules", []):
                for n, item in enumerate(mod.get("contents", []) or []):
                    if item.get("type") != "file":
                        continue
                    out.append(
                        FileRef(
                            id=f"{course['id']}:{mod['id']}:{n}",
                            course_id=course["id"],
                            course_name=course.get("fullname", ""),
                            section=sname,
                            module=mod.get("name", ""),
                            filename=item.get("filename", "archivo"),
                            url=item.get("fileurl", ""),
                            size=item.get("filesize", 0) or 0,
                            mimetype=item.get("mimetype", "") or "",
                            timemodified=item.get("timemodified", 0) or 0,
                        )
                    )
        return out

    def file_by_id(self, file_id: str) -> FileRef:
        try:
            course_id = int(file_id.split(":")[0])
        except (ValueError, IndexError):
            raise EgelaError(f"Id de documento no válido: «{file_id}». Tiene la forma curso:módulo:n.") from None
        course = self.find_course(course_id)
        for f in self.files(course):
            if f.id == file_id:
                return f
        raise EgelaError(f"No encuentro el documento {file_id}. Puede que lo hayan quitado de eGela.")

    # ---- archivos ----------------------------------------------------------

    def fetch(self, url: str, max_bytes: int = 200 * 1024 * 1024) -> bytes:
        """Descarga un archivo de eGela a memoria. Nunca escribe en disco."""
        parsed = urlparse(url)
        if parsed.scheme != "https" or parsed.hostname != self._host:
            # El token solo se manda a eGela.
            raise EgelaError("La URL del archivo no es de eGela; no se envía el token.")
        if "/webservice/pluginfile.php" not in parsed.path:
            url = url.replace("/pluginfile.php", "/webservice/pluginfile.php", 1)
        try:
            resp = self.http.get(url, params={"token": self.token}, timeout=120, stream=True)
            resp.raise_for_status()
            chunks, total = [], 0
            for chunk in resp.iter_content(64 * 1024):
                total += len(chunk)
                if total > max_bytes:
                    raise EgelaError("El archivo es demasiado grande.")
                chunks.append(chunk)
        except requests.RequestException as exc:
            raise EgelaError(redact(f"No se pudo descargar el archivo: {exc}", self.token)) from None
        data = b"".join(chunks)
        # Si el token no vale, Moodle devuelve un JSON de error en lugar del archivo.
        if data[:1] == b"{" and b'"errorcode"' in data[:500]:
            raise EgelaError("eGela ha rechazado la descarga (¿token caducado?). Ejecuta `egela login`.")
        return data


def _make_session() -> requests.Session:
    """Sesión HTTP que reutiliza la conexión y reintenta fallos pasajeros."""
    from requests.adapters import HTTPAdapter
    from urllib3.util.retry import Retry

    retry = Retry(
        total=3,
        backoff_factor=0.5,  # 0,5 s, 1 s, 2 s
        status_forcelist=(429, 502, 503, 504),
        allowed_methods=frozenset({"GET", "POST"}),  # todas las llamadas usadas son de lectura
        respect_retry_after_header=True,
    )
    session = requests.Session()
    session.mount("https://", HTTPAdapter(max_retries=retry))
    session.headers["User-Agent"] = "egela-mcp/0.2"
    return session


def flatten(params: dict[str, Any], prefix: str = "") -> dict[str, Any]:
    """Convierte listas y diccionarios al formato de Moodle: a[0][b]=1."""
    out: dict[str, Any] = {}
    for key, value in params.items():
        name = f"{prefix}[{key}]" if prefix else str(key)
        if isinstance(value, dict):
            out.update(flatten(value, name))
        elif isinstance(value, (list, tuple)):
            out.update(flatten({i: v for i, v in enumerate(value)}, name))
        elif isinstance(value, bool):
            out[name] = int(value)
        else:
            out[name] = value
    return out
