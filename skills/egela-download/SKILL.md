---
name: egela-download
description: Descarga archivos de eGela (UPV/EHU) a la carpeta local del usuario. Úsala solo cuando el usuario pida expresamente descargar, por ejemplo con /egela-download; leer o resumir un documento no es una descarga.
---

# /egela-download

Descarga archivos de eGela con la herramienta `descargar` del conector `egela`.

## Cuándo

- Solo si el usuario pide descargar de forma explícita.
- Si pide leer, resumir o consultar un documento, usa `leer_documento`, que no guarda nada.

## Pasos

1. Averigua qué quiere descargar: un archivo, una sección o una asignatura entera.
2. Si no está claro, pregunta antes de descargar nada.
3. Si hace falta, localiza los archivos con `listar_asignaturas`, `ver_contenidos` o `buscar`.
4. Para muchos archivos (más de 20) o una asignatura entera, di cuántos son y confirma antes.
5. Llama a `descargar`:
   - archivos concretos: `ids` con los ids de `ver_contenidos`;
   - sección: `asignatura` y `seccion`;
   - asignatura entera: solo `asignatura`.
6. Resume qué se ha guardado, dónde y qué ha fallado.

## Notas

- La herramienta nunca sobrescribe. Si ya existe un archivo distinto con ese nombre, guarda la copia al lado con la fecha.
- Si devuelve un error de token, pide al usuario que ejecute `egela login` en una terminal.
