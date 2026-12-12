// Cliente de eGela del servidor remoto.
//
// Reglas de seguridad (ver docs/superpowers/specs/2026-12-05-egela-remoto-design.md):
// * Solo puede llamar a las funciones de LECTURA de ALLOWED_FUNCTIONS.
// * El token solo se envía a https://egela.ehu.eus y nunca se siguen redirecciones.
// * Ningún error incluye el token.

import { EGELA_HOST, EGELA_URL } from "./config.ts";
import { redact } from "./redact.ts";

// Array congelado: no se puede ampliar ni modificar en tiempo de ejecución.
export const ALLOWED_FUNCTIONS: readonly string[] = Object.freeze([
  "core_webservice_get_site_info",
  "core_enrol_get_users_courses",
  "core_course_get_contents",
  "core_calendar_get_action_events_by_timesort",
  "gradereport_overview_get_course_grades",
  "gradereport_user_get_grade_items",
  "mod_forum_get_forums_by_courses",
  "mod_forum_get_forum_discussions",
]);

/** Errores de Moodle que indican que el servicio no permite esa función a este conector. */
const DISABLED_ERRORS = new Set(["accessexception", "webservicefunctionnotavailable", "invalidfunction", "nopermissions", "requireloginerror"]);

const TOKEN_ERRORS = new Set(["invalidtoken", "servicerequireslogin"]);

export class EgelaError extends Error {}
export class EgelaAuthError extends EgelaError {}
/** eGela no permite a este conector usar una función concreta (no es culpa del token). */
export class EgelaDisabledError extends EgelaError {}

export type Fetch = typeof fetch;

export interface Course {
  id: number;
  fullname: string;
  shortname?: string;
  enddate?: number;
  hidden?: boolean | number;
}

export interface FileRef {
  id: string; // "<curso>:<cmid>:<n>"
  courseId: number;
  courseName: string;
  section: string;
  module: string;
  filename: string;
  url: string; // nunca se devuelve a la IA
  size: number;
  timemodified: number;
}

// deno-lint-ignore no-explicit-any
type Json = any;

export function flatten(params: Record<string, unknown>, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    const name = prefix ? `${prefix}[${k}]` : k;
    if (v === undefined || v === null) continue;
    if (Array.isArray(v)) Object.assign(out, flatten(Object.fromEntries(v.map((x, i) => [i, x])), name));
    else if (typeof v === "object") Object.assign(out, flatten(v as Record<string, unknown>, name));
    else if (typeof v === "boolean") out[name] = v ? "1" : "0";
    else out[name] = String(v);
  }
  return out;
}

export function normalize(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

export class EgelaClient {
  #token: string;
  #fetch: Fetch;
  #cache = new Map<string, Promise<Json>>();
  #userid?: number;

  constructor(token: string, fetchImpl: Fetch = fetch, readonly deadline?: AbortSignal) {
    if (!/^[A-Za-z0-9]{16,128}$/.test(token)) throw new EgelaError("El token de eGela no tiene un formato válido.");
    this.#token = token;
    this.#fetch = fetchImpl;
  }

  conLimite(ms: number) {
    return new EgelaClient(this.#token, this.#fetch, AbortSignal.timeout(ms));
  }

  async call(wsfunction: string, params: Record<string, unknown> = {}): Promise<Json> {
    if (!ALLOWED_FUNCTIONS.includes(wsfunction)) {
      // Barrera dura: nada fuera de la lista se envía jamás a eGela.
      throw new EgelaError(`Función de eGela no permitida: ${wsfunction}`);
    }
    const body = new URLSearchParams({
      wstoken: this.#token,
      wsfunction,
      moodlewsrestformat: "json",
      ...flatten(params),
    });
    let resp: Response;
    try {
      resp = await this.#fetch(`${EGELA_URL}/webservice/rest/server.php`, {
        method: "POST",
        body,
        redirect: "manual",
        headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "egela-mcp/1.0" },
        signal: this.deadline ?? AbortSignal.timeout(30_000),
      });
    } catch (err) {
      throw new EgelaError(redact(`No se pudo conectar con eGela: ${(err as Error).message}`, this.#token));
    }
    if (resp.status >= 300) {
      await resp.body?.cancel();
      throw new EgelaError(`eGela ha respondido con el estado ${resp.status}.`);
    }
    let data: Json;
    try {
      data = await resp.json();
    } catch {
      throw new EgelaError("eGela ha devuelto una respuesta que no es JSON.");
    }
    if (data && typeof data === "object" && !Array.isArray(data) && "exception" in data) {
      const code = String(data.errorcode ?? "");
      const msg = redact(String(data.message ?? code), this.#token);
      if (TOKEN_ERRORS.has(code)) throw new EgelaAuthError(`El token de eGela no es válido o ha caducado (${msg}).`);
      if (DISABLED_ERRORS.has(code) && wsfunction !== "core_webservice_get_site_info") {
        throw new EgelaDisabledError(`eGela no permite esta consulta a las apps externas (${code}).`);
      }
      if (code === "accessexception") throw new EgelaAuthError(`El token de eGela no es válido o ha caducado (${msg}).`);
      throw new EgelaError(`eGela: ${msg} (${code})`);
    }
    return data;
  }

  #cached(key: string, fn: () => Promise<Json>): Promise<Json> {
    let p = this.#cache.get(key);
    if (!p) {
      p = fn();
      this.#cache.set(key, p);
      p.catch(() => this.#cache.delete(key));
    }
    return p;
  }

  async siteInfo(): Promise<Json> {
    const info = await this.#cached("site", () => this.call("core_webservice_get_site_info"));
    this.#userid = Number(info.userid);
    return info;
  }

  async courses(): Promise<Course[]> {
    if (this.#userid === undefined) await this.siteInfo();
    return this.#cached("courses", () => this.call("core_enrol_get_users_courses", { userid: this.#userid }));
  }

  contents(courseId: number): Promise<Json[]> {
    return this.#cached(`contents:${courseId}`, () => this.call("core_course_get_contents", { courseid: courseId }));
  }

  /** Eventos con acción pendiente (entregas, cuestionarios...) entre dos instantes Unix. */
  async actionEvents(desde: number, hasta: number): Promise<Json[]> {
    const r = await this.#cached(`events:${desde}:${hasta}`, () =>
      this.call("core_calendar_get_action_events_by_timesort", { timesortfrom: desde, timesortto: hasta, limitnum: 50 })
    );
    return r?.events ?? [];
  }

  async courseGrades(): Promise<Json[]> {
    if (this.#userid === undefined) await this.siteInfo();
    const r = await this.#cached("grades", () => this.call("gradereport_overview_get_course_grades", { userid: this.#userid }));
    return r?.grades ?? [];
  }

  async gradeItems(courseId: number): Promise<Json[]> {
    if (this.#userid === undefined) await this.siteInfo();
    const r = await this.#cached(`gradeitems:${courseId}`, () =>
      this.call("gradereport_user_get_grade_items", { courseid: courseId, userid: this.#userid })
    );
    return r?.usergrades?.[0]?.gradeitems ?? [];
  }

  /** Últimos debates de los foros de avisos (type "news") de los cursos dados. */
  async newsDiscussions(courseIds: number[], limite: number): Promise<Json[]> {
    if (!courseIds.length) return [];
    const forums: Json[] = await this.#cached(`forums:${courseIds.join(",")}`, () =>
      this.call("mod_forum_get_forums_by_courses", { courseids: courseIds })
    );
    const news = (forums ?? []).filter((f: Json) => f.type === "news");
    const out: Json[] = [];
    for (const f of news) {
      const r = await this.#cached(`disc:${f.id}:${limite}`, () =>
        this.call("mod_forum_get_forum_discussions", { forumid: f.id, sortorder: 1, page: 0, perpage: limite })
      );
      for (const d of r?.discussions ?? []) out.push({ ...d, courseId: Number(f.course) });
    }
    return out;
  }

  async findCourse(query: string | number): Promise<Course> {
    const courses = await this.courses();
    const q = String(query).trim();
    if (/^\d+$/.test(q)) {
      const byId = courses.find((c) => c.id === Number(q));
      if (byId) return byId;
    }
    const nq = normalize(q);
    const matches = courses.filter((c) =>
      normalize(c.fullname ?? "").includes(nq) || normalize(c.shortname ?? "").includes(nq)
    );
    if (matches.length === 1) return matches[0];
    if (!matches.length) throw new EgelaError(`No encuentro ninguna asignatura que coincida con «${q}».`);
    const names = matches.map((c) => `${c.fullname} (id ${c.id})`).join(", ");
    throw new EgelaError(`«${q}» coincide con varias asignaturas: ${names}. Concreta más o usa el id.`);
  }

  async files(course: Course): Promise<FileRef[]> {
    const out: FileRef[] = [];
    for (const section of await this.contents(course.id)) {
      const sname = section.name || `Sección ${section.section ?? ""}`;
      for (const mod of section.modules ?? []) {
        (mod.contents ?? []).forEach((item: Json, n: number) => {
          if (item.type !== "file") return;
          out.push({
            id: `${course.id}:${mod.id}:${n}`,
            courseId: course.id,
            courseName: course.fullname ?? "",
            section: sname,
            module: mod.name ?? "",
            filename: item.filename ?? "archivo",
            url: item.fileurl ?? "",
            size: Number(item.filesize ?? 0),
            timemodified: Number(item.timemodified ?? 0),
          });
        });
      }
    }
    return out;
  }

  async fileById(fileId: string): Promise<FileRef> {
    const m = /^(\d+):(\d+):(\d+)$/.exec(fileId.trim());
    if (!m) throw new EgelaError(`Id de documento no válido: «${fileId}». Tiene la forma curso:módulo:n.`);
    const course = await this.findCourse(m[1]);
    const f = (await this.files(course)).find((x) => x.id === fileId.trim());
    if (!f) throw new EgelaError(`No encuentro el documento ${fileId}. Puede que lo hayan quitado de eGela.`);
    return f;
  }

  /** Descarga un archivo de eGela a memoria. Nunca sigue redirecciones ni sale de eGela. */
  async fetchFile(url: string, maxBytes: number): Promise<Uint8Array> {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new EgelaError("URL de archivo no válida.");
    }
    if (parsed.protocol !== "https:" || parsed.hostname !== EGELA_HOST || parsed.port !== "") {
      throw new EgelaError("La URL del archivo no es de eGela; no se envía el token.");
    }
    if (!parsed.pathname.includes("/webservice/pluginfile.php")) {
      if (!parsed.pathname.startsWith("/pluginfile.php")) throw new EgelaError("Ruta de archivo no permitida.");
      parsed.pathname = parsed.pathname.replace("/pluginfile.php", "/webservice/pluginfile.php");
    }
    parsed.searchParams.delete("token");
    parsed.searchParams.set("token", this.#token);

    let resp: Response;
    try {
      resp = await this.#fetch(parsed.toString(), {
        method: "GET",
        redirect: "manual",
        headers: { "user-agent": "egela-mcp/1.0" },
        signal: this.deadline ?? AbortSignal.timeout(60_000),
      });
    } catch (err) {
      throw new EgelaError(redact(`No se pudo descargar el archivo: ${(err as Error).message}`, this.#token));
    }
    if (resp.status >= 300) {
      await resp.body?.cancel();
      throw new EgelaError(`eGela ha respondido con el estado ${resp.status} al descargar.`);
    }
    const declared = Number(resp.headers.get("content-length") ?? 0);
    if (declared > maxBytes) {
      await resp.body?.cancel();
      throw new EgelaError("El archivo es demasiado grande para leerlo aquí.");
    }
    const reader = resp.body!.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxBytes) {
        await reader.cancel();
        throw new EgelaError("El archivo es demasiado grande para leerlo aquí.");
      }
      chunks.push(value);
    }
    const data = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) {
      data.set(c, off);
      off += c.length;
    }
    if (data[0] === 0x7b /* { */) {
      const head = new TextDecoder().decode(data.slice(0, 500));
      if (head.includes('"errorcode"')) {
        if (/invalidtoken|accessexception/.test(head)) throw new EgelaAuthError("eGela ha rechazado el token.");
        throw new EgelaError("eGela ha rechazado la descarga.");
      }
    }
    return data;
  }
}
