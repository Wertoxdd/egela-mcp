"""Línea de comandos: egela login | logout | estado | cursos | serve."""

from __future__ import annotations

import argparse
import getpass
import sys

from . import auth, config
from .client import EgelaClient, EgelaError


def cmd_login(_: argparse.Namespace) -> int:
    print(f"Inicio de sesión en {config.BASE_URL} (tu usuario LDAP de la UPV/EHU).")
    print("La contraseña no se guarda: solo se usa para obtener el token.")
    username = input("Usuario: ").strip()
    password = getpass.getpass("Contraseña: ")
    try:
        token = auth.request_token(username, password)
    except Exception as exc:
        print(f"No se pudo iniciar sesión: {exc}", file=sys.stderr)
        return 1
    finally:
        password = ""  # noqa: F841
    info = EgelaClient(token).site_info()
    auth.save_token(token)
    print(f"Sesión iniciada como {info.get('fullname')}. Token guardado en el Administrador de credenciales.")
    return 0


def _copy_to_clipboard(text: str) -> bool:
    """Copia al portapapeles sin mostrar el texto. Devuelve False si no hay forma."""
    import shutil
    import subprocess

    candidates = []
    if sys.platform == "win32":
        candidates.append(["clip"])
    elif sys.platform == "darwin":
        candidates.append(["pbcopy"])
    else:
        candidates += [["wl-copy"], ["xclip", "-selection", "clipboard"], ["xsel", "--clipboard", "--input"]]
    for cmd in candidates:
        if shutil.which(cmd[0]):
            try:
                # clip de Windows espera UTF-16; el token es ASCII, así que vale en cualquier caso.
                subprocess.run(cmd, input=text.encode("utf-8"), check=True, timeout=10)
                return True
            except (subprocess.SubprocessError, OSError):
                continue
    return False


def cmd_token(_: argparse.Namespace) -> int:
    """Obtiene un token para el servidor remoto y lo copia al portapapeles. No lo guarda ni lo muestra."""
    print(f"Obtener token de {config.BASE_URL} para el servidor remoto de egela-mcp.")
    print("Tu contraseña solo se envía a eGela, desde este ordenador. No se guarda en ningún sitio.")
    username = input("Usuario: ").strip()
    password = getpass.getpass("Contraseña: ")
    try:
        token = auth.request_token(username, password)
    except Exception as exc:
        print(f"No se pudo obtener el token: {exc}", file=sys.stderr)
        return 1
    finally:
        password = ""  # noqa: F841
    if not _copy_to_clipboard(token):
        print("No he encontrado cómo usar el portapapeles en este sistema.", file=sys.stderr)
        if input("¿Mostrar el token en pantalla para copiarlo a mano? [s/N] ").strip().lower() != "s":
            return 1
        print(f"\n{token}\n")
        input("Cuando lo hayas pegado, pulsa Enter para continuar.")
        return 0
    print("Token copiado al portapapeles. Pégalo en la página «Vincular» del servicio.")
    input("Cuando lo hayas pegado, pulsa Enter y vaciaré el portapapeles.")
    _copy_to_clipboard("")
    print("Portapapeles vaciado.")
    return 0


def cmd_logout(_: argparse.Namespace) -> int:
    print("Token borrado." if auth.delete_token() else "No había ningún token guardado.")
    print("Para revocarlo también en eGela: Preferencias > Claves de seguridad.")
    return 0


def cmd_estado(_: argparse.Namespace) -> int:
    try:
        info = EgelaClient(auth.load_token()).site_info()
    except (auth.AuthError, EgelaError) as exc:
        print(exc, file=sys.stderr)
        return 1
    print(f"Conectado como {info.get('fullname')} en {info.get('sitename')} (Moodle {info.get('release', '?')}).")
    print(f"Carpeta de descargas: {config.download_dir()}")
    return 0


def cmd_cursos(_: argparse.Namespace) -> int:
    from .tools import Tools

    try:
        print(Tools(EgelaClient(auth.load_token())).listar_asignaturas())
    except (auth.AuthError, EgelaError) as exc:
        print(exc, file=sys.stderr)
        return 1
    return 0


def cmd_serve(_: argparse.Namespace) -> int:
    from .server import main

    main()
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="egela", description="Conector de solo lectura para eGela.")
    sub = parser.add_subparsers(dest="cmd", required=True)
    for name, fn, help_ in [
        ("login", cmd_login, "inicia sesión y guarda el token"),
        ("logout", cmd_logout, "borra el token guardado"),
        ("estado", cmd_estado, "comprueba la conexión"),
        ("cursos", cmd_cursos, "lista tus asignaturas"),
        ("serve", cmd_serve, "arranca el servidor MCP (lo usa Claude Desktop)"),
        ("token", cmd_token, "obtiene un token para el servidor remoto y lo copia al portapapeles"),
    ]:
        sub.add_parser(name, help=help_).set_defaults(func=fn)
    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
