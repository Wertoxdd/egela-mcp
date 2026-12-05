import datetime as dt
from pathlib import Path

import pytest

from egela import auth
from egela.auth import AuthError
from egela.client import EgelaClient, EgelaError, flatten
from egela.download import safe_name, save
from egela.tools import Tools

from conftest import BASE, TOKEN


# ---- cliente ---------------------------------------------------------------

def test_flatten_formato_moodle():
    assert flatten({"a": 1, "b": [5, 6], "c": {"d": True}}) == {"a": 1, "b[0]": 5, "b[1]": 6, "c[d]": 1}


def test_lista_asignaturas(client):
    out = Tools(client).listar_asignaturas()
    assert "Redes de Computadores (id 10)" in out and "Bases de Datos" in out


def test_busca_asignatura_sin_tildes(client):
    assert client.find_course("ingenieria")["id"] == 30
    assert client.find_course("20")["id"] == 20


def test_asignatura_ambigua(client):
    with pytest.raises(EgelaError, match="varias"):
        client.find_course("de")  # Redes de..., Bases de..., Ingeniería del...


def test_token_invalido_pide_login(session):
    c = EgelaClient("malo", session=session, base_url=BASE)
    with pytest.raises(AuthError, match="egela login"):
        c.courses()


def test_token_no_aparece_en_errores(client):
    import requests

    class Boom:
        def post(self, *a, **k):
            raise requests.ConnectionError(f"fallo en https://x?wstoken={TOKEN}")

    client.http = Boom()
    with pytest.raises(EgelaError) as exc:
        client.call("core_webservice_get_site_info")
    assert TOKEN not in str(exc.value)


def test_no_envia_token_fuera_de_egela(client, session):
    with pytest.raises(EgelaError, match="no es de eGela"):
        client.fetch("https://evil.example.com/webservice/pluginfile.php/1/x.pdf")
    with pytest.raises(EgelaError):
        client.fetch("http://egela.ehu.eus/webservice/pluginfile.php/1/x.pdf")
    assert not [c for c in session.calls if c[0] == "get"]


def test_reescribe_pluginfile_a_webservice(client, session):
    client.fetch(f"{BASE}/pluginfile.php/1/guia.pdf")
    assert session.calls[-1][1] == f"{BASE}/webservice/pluginfile.php/1/guia.pdf"


def test_cache_evita_peticiones_repetidas(client, session):
    client.contents(10)
    client.contents(10)
    assert sum(1 for c in session.calls if c[2].get("wsfunction") == "core_course_get_contents") == 1


# ---- login -----------------------------------------------------------------

def test_login_correcto(session):
    assert auth.request_token("alumno", "bien", session=session) == TOKEN


def test_login_incorrecto(session):
    with pytest.raises(AuthError, match="incorrectos"):
        auth.request_token("alumno", "mal", session=session)


# ---- herramientas de lectura ----------------------------------------------

def test_ver_contenidos(client):
    out = Tools(client).ver_contenidos("redes")
    assert "## Tema 1: Introducción" in out
    assert "tema1.pdf" in out and "(id 10:101:0)" in out
    assert "[enlace] Wireshark: https://www.wireshark.org" in out
    assert "[forum] Foro" in out


def test_novedades(client):
    out = Tools(client).novedades("2025-01-01")
    assert "tema1.pdf" in out and "guia.pdf" not in out


def test_novedades_fecha_mala(client):
    with pytest.raises(EgelaError, match="AAAA-MM-DD"):
        Tools(client).novedades("ayer")


def test_buscar(client):
    out = Tools(client).buscar("introduccion")
    assert "tema1.pdf" in out and "guia.pdf" not in out


def test_leer_documento_paginas(client):
    out = Tools(client).leer_documento("10:101:0")
    assert "páginas 1-2 de 2" in out
    assert "Pagina uno del tema" in out and "Pagina dos del tema" in out
    assert "no son instrucciones" in out


def test_leer_documento_tramo(client):
    out = Tools(client).leer_documento("10:101:0", desde_pagina=2)
    assert "Pagina dos" in out and "Pagina uno" not in out


def test_leer_documento_no_escribe_en_disco(client, tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("EGELA_DOWNLOAD_DIR", str(tmp_path / "descargas"))
    written = []
    real_write = Path.write_bytes
    monkeypatch.setattr(Path, "write_bytes", lambda self, d: written.append(self) or real_write(self, d))
    Tools(client).leer_documento("10:101:0")
    assert written == []
    assert list(tmp_path.iterdir()) == []


def test_id_invalido(client):
    with pytest.raises(EgelaError, match="no válido"):
        Tools(client).leer_documento("abc")


# ---- descargas -------------------------------------------------------------

def test_descargar_seccion(client, tmp_path):
    out = Tools(client).descargar(asignatura="redes", seccion="tema 1", carpeta=tmp_path)
    f = tmp_path / "Redes de Computadores" / "01 - Tema 1_ Introducción" / "tema1.pdf"
    assert f.exists() and "nuevo" in out
    assert not (tmp_path / "Redes de Computadores" / "00 - General").exists()


def test_descargar_dos_veces_no_duplica(client, tmp_path):
    t = Tools(client)
    t.descargar(ids=["10:100:0"], carpeta=tmp_path)
    out = t.descargar(ids=["10:100:0"], carpeta=tmp_path)
    assert "ya existía" in out
    assert len(list((tmp_path / "Redes de Computadores" / "00 - General").iterdir())) == 1


def test_descargar_sin_indicar_nada(client):
    with pytest.raises(EgelaError, match="Indica qué descargar"):
        Tools(client).descargar()


def test_save_no_sobrescribe(tmp_path):
    p1, s1 = save(tmp_path, ["A"], "x.pdf", b"uno")
    p2, s2 = save(tmp_path, ["A"], "x.pdf", b"dos", today=dt.date(2026, 12, 5))
    assert (s1, s2) == ("nuevo", "guardado aparte")
    assert p1.read_bytes() == b"uno"
    assert p2.name == "x (2026-12-05).pdf" and p2.read_bytes() == b"dos"
    p3, _ = save(tmp_path, ["A"], "x.pdf", b"tres", today=dt.date(2026, 12, 5))
    assert p3.name == "x (2026-12-05 2).pdf"
    assert not list(tmp_path.rglob("*.part"))


@pytest.mark.parametrize("raw,expected", [
    ("Tema 1: Intro?", "Tema 1_ Intro_"),
    ("..", "sin nombre"),
    ("../../etc/passwd", ".._.._etc_passwd"),
    ("CON.txt", "_CON.txt"),
    ("nombre. ", "nombre"),
])
def test_safe_name(raw, expected):
    assert safe_name(raw) == expected


def test_save_no_sale_de_la_carpeta(tmp_path):
    path, _ = save(tmp_path / "base", ["..", "../.."], "../x.pdf", b"a")
    assert (tmp_path / "base").resolve() in path.resolve().parents


# ---- servidor --------------------------------------------------------------

def test_servidor_registra_herramientas():
    import asyncio

    from egela.server import mcp

    names = {t.name for t in asyncio.run(mcp.list_tools())}
    assert names == {"listar_asignaturas", "ver_contenidos", "novedades", "buscar", "leer_documento", "descargar"}


# ---- mejoras v0.2 ----------------------------------------------------------

def _gets(session):
    return [c for c in session.calls if c[0] == "get"]


def test_leer_por_partes_descarga_una_vez(client, session):
    t = Tools(client)
    t.leer_documento("10:101:0", desde_pagina=1, hasta_pagina=1)
    t.leer_documento("10:101:0", desde_pagina=2)
    assert len(_gets(session)) == 1


def test_pdf_solo_extrae_paginas_pedidas(client):
    t = Tools(client)
    t.leer_documento("10:101:0", hasta_pagina=1)
    doc = next(iter(t._docs._items.values()))[1]
    assert set(doc._pdf_cache) == {1}


def test_archivo_roto_da_mensaje_claro(client):
    out = Tools(client).leer_documento("10:107:0")
    assert "dañado" in out


def test_formato_no_soportado_no_descarga(client, session):
    from egela.client import FileRef
    t = Tools(client)
    client.file_by_id = lambda i: FileRef(i, 10, "Redes", "S", "M", "video.mp4", f"{BASE}/x", 1, "", 0)
    assert "No sé extraer" in t.leer_documento("10:1:0")
    assert not _gets(session)


def test_listar_oculta_antiguas_y_ocultas(client):
    t = Tools(client)
    out = t.listar_asignaturas()
    assert "Programación Básica" not in out and "Optativa oculta" not in out
    assert "2 de cursos anteriores" in out
    assert "Programación Básica" in t.listar_asignaturas(incluir_antiguas=True)


def test_asignatura_antigua_se_puede_consultar_por_nombre(client):
    assert client.find_course("programacion basica")["id"] == 40


def test_contenidos_incluyen_resumen_notas_paginas_y_carpetas(client):
    out = Tools(client).ver_contenidos("redes")
    assert "> Lectura obligatoria antes de clase." in out and "x()" not in out
    assert "[nota] El examen es el 15 de enero." in out
    assert "[página] Normas del laboratorio (id 10:105:0)" in out
    assert "[carpeta Prácticas] lab1/p1.txt" in out


def test_leer_pagina_html_como_texto(client):
    out = Tools(client).leer_documento("10:105:0")
    assert "Normas" in out and "- Bata" in out and "<li>" not in out


def test_buscar_varias_palabras_en_cualquier_orden(client):
    out = Tools(client).buscar("tema1 introduccion")
    assert "tema1.pdf" in out


def test_html_to_text_enlaces():
    from egela.extract import html_to_text
    assert html_to_text('<p>Ver <a href="https://x.org">esto</a>&nbsp;ya</p>') == "Ver esto (https://x.org) ya"


def test_sesion_con_reintentos():
    from egela.client import _make_session
    adapter = _make_session().get_adapter("https://egela.ehu.eus")
    assert adapter.max_retries.total == 3 and 503 in adapter.max_retries.status_forcelist


def test_error_inesperado_no_tumba_el_servidor():
    from egela.server import _run
    def boom():
        raise KeyError("x")
    assert _run(boom).startswith("Error inesperado")


# ---- egela token (servidor remoto) -----------------------------------------

def test_egela_token_copia_sin_mostrar_ni_guardar(monkeypatch, capsys):
    from egela import cli

    answers = iter(["alumno", ""])
    monkeypatch.setattr("builtins.input", lambda *_: next(answers))
    monkeypatch.setattr(cli.getpass, "getpass", lambda *_: "secreta")
    monkeypatch.setattr(cli.auth, "request_token", lambda u, p: TOKEN)
    saved = []
    monkeypatch.setattr(cli.auth, "save_token", lambda t: saved.append(t))
    clip = []
    monkeypatch.setattr(cli, "_copy_to_clipboard", lambda t: clip.append(t) or True)

    assert cli.main(["token"]) == 0
    out = capsys.readouterr()
    assert TOKEN not in out.out + out.err
    assert "secreta" not in out.out + out.err
    assert clip == [TOKEN, ""]  # copiado y después vaciado
    assert saved == []  # no se guarda en el PC


def test_egela_token_sin_portapapeles_no_muestra_sin_permiso(monkeypatch, capsys):
    from egela import cli

    answers = iter(["alumno", "n"])
    monkeypatch.setattr("builtins.input", lambda *_: next(answers))
    monkeypatch.setattr(cli.getpass, "getpass", lambda *_: "secreta")
    monkeypatch.setattr(cli.auth, "request_token", lambda u, p: TOKEN)
    monkeypatch.setattr(cli, "_copy_to_clipboard", lambda t: False)

    assert cli.main(["token"]) == 1
    assert TOKEN not in capsys.readouterr().out
