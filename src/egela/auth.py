"""Inicio de sesión y guardado del token.

La contraseña solo se usa para pedir el token y nunca se guarda.
El token se guarda en el Administrador de credenciales de Windows (keyring).
"""

from __future__ import annotations

import os

import requests

from . import config


class AuthError(Exception):
    """No hay token válido o eGela rechazó el inicio de sesión."""


def request_token(username: str, password: str, session: requests.Session | None = None) -> str:
    """Pide un token a eGela con usuario y contraseña (LDAP)."""
    http = session or requests.Session()
    resp = http.post(
        f"{config.BASE_URL}/login/token.php",
        data={"username": username, "password": password, "service": config.SERVICE},
        timeout=30,
    )
    resp.raise_for_status()
    data = resp.json()
    token = data.get("token")
    if not token:
        # Moodle devuelve {"error": "...", "errorcode": "..."}; nunca incluye la contraseña.
        raise AuthError(data.get("error") or "eGela no ha devuelto ningún token.")
    return token


def save_token(token: str) -> None:
    import keyring

    keyring.set_password(config.KEYRING_SERVICE, "token", token)


def load_token() -> str:
    """Devuelve el token: primero EGELA_TOKEN, después el Administrador de credenciales."""
    env = os.environ.get("EGELA_TOKEN")
    if env:
        return env
    try:
        import keyring

        token = keyring.get_password(config.KEYRING_SERVICE, "token")
    except Exception as exc:  # backend de keyring no disponible
        raise AuthError(f"No se pudo leer el token guardado: {exc}") from exc
    if not token:
        raise AuthError("No hay sesión iniciada. Ejecuta `egela login` en una terminal.")
    return token


def delete_token() -> bool:
    import keyring
    from keyring.errors import PasswordDeleteError

    try:
        keyring.delete_password(config.KEYRING_SERVICE, "token")
        return True
    except PasswordDeleteError:
        return False
