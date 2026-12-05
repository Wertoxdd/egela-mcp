"""Extracción de texto en memoria (PDF, DOCX, PPTX, HTML y texto plano).

Un documento se ve como una lista de "páginas": páginas del PDF,
diapositivas del PPTX o tramos de texto para el resto.
Los PDF se extraen bajo demanda: solo las páginas que se piden.
"""

from __future__ import annotations

import io
import re
from html.parser import HTMLParser

CHUNK_CHARS = 4000

TEXT_EXTENSIONS = {".txt", ".md", ".csv", ".py", ".java", ".c", ".h", ".cpp", ".sql", ".json", ".xml", ".asm"}
HTML_EXTENSIONS = {".html", ".htm"}


class UnsupportedFormat(Exception):
    pass


class BrokenDocument(Exception):
    pass


# ---- HTML -----------------------------------------------------------------

_BLOCK = {"p", "div", "br", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "table", "ul", "ol", "section"}


class _TextParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style"}:
            self._skip += 1
        elif tag == "li":
            self.parts.append("\n- ")
        elif tag in _BLOCK:
            self.parts.append("\n")
        elif tag == "a":
            href = dict(attrs).get("href")
            if href and href.startswith("http"):
                self._href = href

    def handle_endtag(self, tag):
        if tag in {"script", "style"}:
            self._skip = max(0, self._skip - 1)
        elif tag == "a" and getattr(self, "_href", None):
            self.parts.append(f" ({self._href})")
            self._href = None
        elif tag in _BLOCK:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self._skip:
            self.parts.append(data)


def html_to_text(html: str) -> str:
    """Texto legible a partir de HTML, conservando saltos de línea y enlaces."""
    if not html:
        return ""
    parser = _TextParser()
    parser.feed(html)
    text = "".join(parser.parts).replace("\xa0", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


# ---- documentos -----------------------------------------------------------


def _chunks(text: str) -> list[str]:
    text = text.strip()
    if not text:
        return []
    return [text[i : i + CHUNK_CHARS] for i in range(0, len(text), CHUNK_CHARS)]


class Document:
    """Documento extraído en memoria, con acceso por página."""

    def __init__(self, pages: list[str] | None = None, pdf=None):
        self._pages = pages
        self._pdf = pdf
        self._pdf_cache: dict[int, str] = {}

    @property
    def count(self) -> int:
        return len(self._pdf.pages) if self._pdf is not None else len(self._pages)

    def page(self, n: int) -> str:
        """Página n (empezando en 1)."""
        if self._pdf is None:
            return self._pages[n - 1]
        if n not in self._pdf_cache:
            try:
                self._pdf_cache[n] = (self._pdf.pages[n - 1].extract_text() or "").strip()
            except Exception:
                self._pdf_cache[n] = ""
        return self._pdf_cache[n]


def _ext(filename: str) -> str:
    name = filename.lower()
    return name[name.rfind(".") :] if "." in name else ""


def is_supported(filename: str) -> bool:
    return _ext(filename) in {".pdf", ".docx", ".pptx", *TEXT_EXTENSIONS, *HTML_EXTENSIONS}


def open_document(data: bytes, filename: str) -> Document:
    ext = _ext(filename)
    if not is_supported(filename):
        raise UnsupportedFormat(f"No sé extraer texto de archivos «{ext or filename}».")
    try:
        if ext == ".pdf":
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(data))
            if reader.is_encrypted:
                try:
                    reader.decrypt("")  # muchos PDF solo tienen restricción de permisos
                except Exception:
                    raise BrokenDocument("El PDF está protegido con contraseña.") from None
            return Document(pdf=reader)

        if ext == ".docx":
            import docx

            doc = docx.Document(io.BytesIO(data))
            parts = [p.text for p in doc.paragraphs]
            for table in doc.tables:
                for row in table.rows:
                    parts.append(" | ".join(cell.text for cell in row.cells))
            return Document(_chunks("\n".join(parts)))

        if ext == ".pptx":
            from pptx import Presentation

            prs = Presentation(io.BytesIO(data))
            slides = []
            for slide in prs.slides:
                texts = [shape.text_frame.text for shape in slide.shapes if shape.has_text_frame]
                if slide.has_notes_slide and slide.notes_slide.notes_text_frame is not None:
                    notes = slide.notes_slide.notes_text_frame.text.strip()
                    if notes:
                        texts.append(f"[Notas] {notes}")
                slides.append("\n".join(t for t in texts if t.strip()))
            return Document(slides)

        text = data.decode("utf-8", errors="replace")
        if ext in HTML_EXTENSIONS:
            text = html_to_text(text)
        return Document(_chunks(text))
    except (UnsupportedFormat, BrokenDocument):
        raise
    except Exception as exc:
        raise BrokenDocument(f"No se pudo abrir «{filename}»: parece dañado ({type(exc).__name__}).") from None
