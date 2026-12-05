import io
import json

import pytest

from egela.client import EgelaClient

TOKEN = "tok_secreto_123"
BASE = "https://egela.ehu.eus"

COURSES = [
    {"id": 10, "fullname": "Redes de Computadores", "shortname": "RC"},
    {"id": 20, "fullname": "Bases de Datos", "shortname": "BD"},
    {"id": 30, "fullname": "Ingeniería del Software", "shortname": "IS"},
    {"id": 40, "fullname": "Programación Básica 2024", "shortname": "PB", "enddate": 1_700_000_000},
    {"id": 50, "fullname": "Optativa oculta", "shortname": "OO", "hidden": 1},
]


def make_pdf(texts):
    from pypdf import PdfWriter
    from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

    writer = PdfWriter()
    for text in texts:
        page = writer.add_blank_page(612, 792)
        font = DictionaryObject({
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        })
        page[NameObject("/Resources")] = DictionaryObject({
            NameObject("/Font"): DictionaryObject({NameObject("/F1"): writer._add_object(font)})
        })
        stream = DecodedStreamObject()
        stream.set_data(f"BT /F1 12 Tf 72 700 Td ({text}) Tj ET".encode())
        page[NameObject("/Contents")] = writer._add_object(stream)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def contents_for(course_id):
    if course_id != 10:
        return [{"section": 0, "name": "General", "modules": []}]
    return [
        {"section": 0, "name": "General", "modules": [
            {"id": 100, "name": "Guía docente", "modname": "resource", "contents": [
                {"type": "file", "filename": "guia.pdf", "fileurl": f"{BASE}/webservice/pluginfile.php/1/guia.pdf",
                 "filesize": 1000, "timemodified": 1_700_000_000, "mimetype": "application/pdf"}]},
        ]},
        {"section": 1, "name": "Tema 1: Introducción",
         "summary": "<p>Lectura <b>obligatoria</b> antes de clase.</p><script>x()</script>", "modules": [
            {"id": 104, "name": "aviso", "modname": "label", "description": "<p>El examen es el <i>15 de enero</i>.</p>"},
            {"id": 105, "name": "Normas del laboratorio", "modname": "page", "contents": [
                {"type": "file", "filename": "index.html", "fileurl": f"{BASE}/webservice/pluginfile.php/3/index.html",
                 "filesize": 100, "timemodified": 1_780_000_000}]},
            {"id": 106, "name": "Prácticas", "modname": "folder", "contents": [
                {"type": "file", "filename": "p1.txt", "filepath": "/lab1/", "fileurl": f"{BASE}/webservice/pluginfile.php/4/p1.txt",
                 "filesize": 10, "timemodified": 1_780_000_000}]},
            {"id": 107, "name": "Roto", "modname": "resource", "contents": [
                {"type": "file", "filename": "roto.pdf", "fileurl": f"{BASE}/webservice/pluginfile.php/5/roto.pdf",
                 "filesize": 10, "timemodified": 1_780_000_000}]},
            {"id": 101, "name": "Apuntes T1", "modname": "resource", "contents": [
                {"type": "file", "filename": "tema1.pdf", "fileurl": f"{BASE}/webservice/pluginfile.php/2/tema1.pdf",
                 "filesize": 2000, "timemodified": 1_780_000_000, "mimetype": "application/pdf"}]},
            {"id": 102, "name": "Wireshark", "modname": "url", "contents": [
                {"type": "url", "filename": "Wireshark", "fileurl": "https://www.wireshark.org"}]},
            {"id": 103, "name": "Foro", "modname": "forum", "contents": []},
        ]},
    ]


FILES = {
    "/webservice/pluginfile.php/1/guia.pdf": None,  # se rellena en la fixture
    "/webservice/pluginfile.php/2/tema1.pdf": None,
}


class FakeResponse:
    def __init__(self, payload=None, content=b"", status=200):
        self._payload, self.content, self.status_code = payload, content, status

    def raise_for_status(self):
        if self.status_code >= 400:
            import requests
            raise requests.HTTPError(f"{self.status_code}")

    def json(self):
        return self._payload

    def iter_content(self, size):
        for i in range(0, len(self.content), size):
            yield self.content[i:i + size]


class FakeSession:
    def __init__(self, files):
        self.files = files
        self.calls = []

    def post(self, url, data=None, timeout=None):
        self.calls.append(("post", url, dict(data or {})))
        if url.endswith("/login/token.php"):
            if data["password"] == "bien":
                return FakeResponse({"token": TOKEN})
            return FakeResponse({"error": "Usuario o contraseña incorrectos", "errorcode": "invalidlogin"})
        if data.get("wstoken") != TOKEN:
            return FakeResponse({"exception": "x", "errorcode": "invalidtoken", "message": "Token no válido"})
        fn = data["wsfunction"]
        if fn == "core_webservice_get_site_info":
            return FakeResponse({"userid": 7, "fullname": "Alumno Prueba", "sitename": "eGela"})
        if fn == "core_enrol_get_users_courses":
            return FakeResponse(COURSES)
        if fn == "core_course_get_contents":
            return FakeResponse(contents_for(int(data["courseid"])))
        return FakeResponse({"exception": "x", "errorcode": "invalidfunction", "message": "no"})

    def get(self, url, params=None, timeout=None, stream=False):
        self.calls.append(("get", url, dict(params or {})))
        from urllib.parse import urlparse
        path = urlparse(url).path
        if params.get("token") != TOKEN:
            return FakeResponse(content=json.dumps({"error": "x", "errorcode": "invalidtoken"}).encode())
        if path in self.files:
            return FakeResponse(content=self.files[path])
        return FakeResponse(status=404)


@pytest.fixture
def session():
    files = {
        "/webservice/pluginfile.php/1/guia.pdf": make_pdf(["Guia docente de Redes"]),
        "/webservice/pluginfile.php/2/tema1.pdf": make_pdf(["Pagina uno del tema", "Pagina dos del tema"]),
        "/webservice/pluginfile.php/3/index.html": "<h1>Normas</h1><ul><li>Bata</li><li>Gafas</li></ul>".encode(),
        "/webservice/pluginfile.php/4/p1.txt": b"enunciado practica 1",
        "/webservice/pluginfile.php/5/roto.pdf": b"%PDF-1.4 esto no es un pdf",
    }
    return FakeSession(files)


@pytest.fixture
def client(session):
    return EgelaClient(TOKEN, session=session, base_url=BASE)
