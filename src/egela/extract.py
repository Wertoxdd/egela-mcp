"""Extracción de texto en memoria (PDF, DOCX, PPTX y texto plano).

Devuelve el documento como una lista de "páginas": páginas del PDF,
diapositivas del PPTX o tramos de texto para el resto.
"""

from __future__ import annotations

import io

CHUNK_CHARS = 4000

TEXT_EXTENSIONS = {".txt", ".md", ".csv", ".py", ".java", ".c", ".h", ".cpp", ".sql", ".json", ".xml", ".html", ".asm"}


class UnsupportedFormat(Exception):
    pass


def _chunks(text: str) -> list[str]:
    text = text.strip()
    if not text:
        return []
    return [text[i : i + CHUNK_CHARS] for i in range(0, len(text), CHUNK_CHARS)]


def extract_pages(data: bytes, filename: str) -> list[str]:
    name = filename.lower()
    ext = name[name.rfind(".") :] if "." in name else ""

    if ext == ".pdf":
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(data))
        return [(page.extract_text() or "").strip() for page in reader.pages]

    if ext == ".docx":
        import docx

        doc = docx.Document(io.BytesIO(data))
        parts = [p.text for p in doc.paragraphs]
        for table in doc.tables:
            for row in table.rows:
                parts.append(" | ".join(cell.text for cell in row.cells))
        return _chunks("\n".join(parts))

    if ext == ".pptx":
        from pptx import Presentation

        prs = Presentation(io.BytesIO(data))
        slides = []
        for slide in prs.slides:
            texts = [shape.text_frame.text for shape in slide.shapes if shape.has_text_frame]
            slides.append("\n".join(t for t in texts if t.strip()))
        return slides

    if ext in TEXT_EXTENSIONS:
        return _chunks(data.decode("utf-8", errors="replace"))

    raise UnsupportedFormat(f"No sé extraer texto de archivos «{ext or filename}».")
