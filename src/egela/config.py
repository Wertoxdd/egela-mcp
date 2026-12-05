"""Configuración: URL de eGela y carpeta de descargas."""

from __future__ import annotations

import os
from pathlib import Path

BASE_URL = os.environ.get("EGELA_URL", "https://egela.ehu.eus").rstrip("/")

# Servicio de la app oficial de Moodle; es el que eGela tiene activado.
SERVICE = "moodle_mobile_app"

# Nombre con el que se guarda el token en el Administrador de credenciales.
KEYRING_SERVICE = "egela-mcp"


def download_dir() -> Path:
    """Carpeta donde /egela-download guarda los archivos.

    Se puede cambiar con la variable de entorno EGELA_DOWNLOAD_DIR.
    """
    custom = os.environ.get("EGELA_DOWNLOAD_DIR")
    if custom:
        return Path(custom).expanduser()
    return Path.home() / "Documents" / "eGela"
