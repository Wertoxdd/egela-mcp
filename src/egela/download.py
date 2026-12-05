"""Guardado de archivos para /egela-download. Nunca sobrescribe."""

from __future__ import annotations

import datetime as dt
import hashlib
import os
import re
from pathlib import Path

_INVALID = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
_RESERVED = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}
MAX_NAME = 120


def safe_name(name: str, fallback: str = "sin nombre") -> str:
    """Nombre válido en Windows y sin posibilidad de salir de la carpeta."""
    name = _INVALID.sub("_", name).strip().rstrip(". ")
    if name in {"", ".", ".."}:
        name = fallback
    stem, dot, ext = name.rpartition(".")
    if not dot:
        stem, ext = name, ""
    if stem.upper() in _RESERVED:
        stem = f"_{stem}"
    if len(stem) > MAX_NAME:
        stem = stem[:MAX_NAME].rstrip(". ")
    return f"{stem}.{ext}" if ext else stem


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def save(base: Path, parts: list[str], filename: str, data: bytes, today: dt.date | None = None) -> tuple[Path, str]:
    """Guarda `data` en base/parts.../filename.

    Devuelve (ruta, estado) con estado "nuevo", "ya existía" o "guardado aparte".
    """
    base = base.resolve()
    folder = base.joinpath(*(safe_name(p) for p in parts))
    target = folder / safe_name(filename, "archivo")
    if base not in target.resolve().parents:
        raise ValueError("Ruta fuera de la carpeta de descargas.")
    folder.mkdir(parents=True, exist_ok=True)

    status = "nuevo"
    if target.exists():
        if _file_sha256(target) == _sha256(data):
            return target, "ya existía"
        stamp = (today or dt.date.today()).isoformat()
        stem, ext = target.stem, target.suffix
        candidate = folder / f"{stem} ({stamp}){ext}"
        n = 2
        while candidate.exists():
            if _file_sha256(candidate) == _sha256(data):
                return candidate, "ya existía"
            candidate = folder / f"{stem} ({stamp} {n}){ext}"
            n += 1
        target, status = candidate, "guardado aparte"

    # Escritura atómica: nunca queda un archivo a medias con el nombre final.
    tmp = target.with_name(target.name + ".part")
    tmp.write_bytes(data)
    os.replace(tmp, target)
    return target, status
