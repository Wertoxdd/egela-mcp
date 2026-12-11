// eGela simulado para los tests: registra cada petición para poder comprobar
// qué funciones se llaman y a qué hosts se envía el token.

export const TOKEN = "0123456789abcdef0123456789abcdef";
export const BASE = "https://egela.ehu.eus";

export interface Call {
  url: string;
  method: string;
  body: string;
}

const COURSES = [
  { id: 10, fullname: "Redes de Computadores", shortname: "RC" },
  { id: 20, fullname: "Bases de Datos", shortname: "BD" },
  { id: 40, fullname: "Programación Básica 2024", shortname: "PB", enddate: 1_700_000_000 },
];

function contents(courseId: number) {
  if (courseId !== 10) return [{ section: 0, name: "General", modules: [] }];
  return [
    {
      section: 0,
      name: "General",
      modules: [{
        id: 100,
        name: "Guía",
        modname: "resource",
        contents: [{
          type: "file",
          filename: "guia.pdf",
          fileurl: `${BASE}/webservice/pluginfile.php/1/guia.pdf`,
          filesize: 1000,
          timemodified: 1_700_000_000,
        }],
      }],
    },
    {
      section: 1,
      name: "Tema 1: Introducción",
      summary: "<p>Lectura <b>obligatoria</b>.</p><script>alert(1)</script>",
      modules: [
        { id: 104, name: "aviso", modname: "label", description: "<p>Examen el <i>15 de enero</i>.</p>" },
        {
          id: 101,
          name: "Apuntes T1",
          modname: "resource",
          contents: [{
            type: "file",
            filename: "tema1.pdf",
            fileurl: `${BASE}/webservice/pluginfile.php/2/tema1.pdf`,
            filesize: 2000,
            timemodified: 1_780_000_000,
          }],
        },
        { id: 102, name: "Wireshark", modname: "url", contents: [{ type: "url", fileurl: "https://www.wireshark.org" }] },
        {
          id: 103,
          name: "Interno",
          modname: "url",
          contents: [{ type: "url", fileurl: `${BASE}/webservice/pluginfile.php/9/x.pdf?token=${TOKEN}` }],
        },
      ],
    },
  ];
}

export function fakeEgela(opts: { username?: string; siteurl?: string; tokenValid?: boolean; redirectFiles?: boolean; disabled?: string[]; now?: number } = {}) {
  const now = opts.now ?? 1_780_000_000;
  const calls: Call[] = [];
  const impl: typeof fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    const body = init?.body ? String(init.body) : "";
    calls.push({ url, method: init?.method ?? "GET", body });
    const u = new URL(url);
    if (u.hostname !== "egela.ehu.eus") return new Response("host desconocido", { status: 404 });

    if (u.pathname === "/webservice/rest/server.php") {
      const p = new URLSearchParams(body);
      if (opts.tokenValid === false || p.get("wstoken") !== TOKEN) {
        return Response.json({ exception: "x", errorcode: "invalidtoken", message: "Token no válido" });
      }
      const fn = p.get("wsfunction") ?? "";
      if (opts.disabled?.includes(fn)) {
        return Response.json({ exception: "x", errorcode: "accessexception", message: "Excepción al control de acceso" });
      }
      switch (fn) {
        case "core_calendar_get_action_events_by_timesort": {
          const events = Array.from({ length: 10 }, (_, i) => ({
            id: 900 + i,
            name: `Entrega de la práctica ${10 - i} vence`,
            modulename: "assign",
            timesort: now + (10 - i) * 86_400,
            course: { id: i % 2 ? 10 : 20, fullname: i % 2 ? "Redes de Computadores" : "Bases de Datos" },
            action: { name: "Agregar entrega", actionable: true },
            url: `${BASE}/mod/assign/view.php?id=${i}`,
          }));
          return Response.json({ events });
        }
        case "gradereport_overview_get_course_grades":
          return Response.json({ grades: [{ courseid: 10, grade: "7,50", rawgrade: "7.5" }, { courseid: 20, grade: "-", rawgrade: null }] });
        case "gradereport_user_get_grade_items":
          return Response.json({
            usergrades: [{
              gradeitems: [
                { itemname: "Práctica 1", itemtype: "mod", gradeformatted: "8,00", grademax: 10, percentageformatted: "80,00 %" },
                { itemname: "Examen parcial", itemtype: "mod", gradeformatted: "-", grademax: 10 },
                { itemname: null, itemtype: "course", gradeformatted: "7,50", grademax: 10 },
              ],
            }],
          });
        case "mod_forum_get_forums_by_courses":
          return Response.json([{ id: 500, course: 10, type: "news", name: "Avisos" }, { id: 501, course: 10, type: "general", name: "Dudas" }]);
        case "mod_forum_get_forum_discussions":
          return Response.json({
            discussions: Array.from({ length: Number(p.get("perpage") ?? 5) }, (_, i) => ({
              id: 700 + i,
              name: `Aviso ${i + 1}`,
              subject: `Aviso ${i + 1}`,
              message: "<p>" + "Texto largo del aviso con detalles de la clase. ".repeat(20) + "</p><script>x</script>",
              created: now - i * 86_400,
              timemodified: now - i * 86_400,
              userfullname: "Profesora Pérez",
            })),
          });
        case "core_webservice_get_site_info":
          return Response.json({
            userid: 7,
            username: opts.username ?? "alumno001",
            fullname: "Alumno Prueba",
            sitename: "eGela",
            siteurl: opts.siteurl ?? BASE,
          });
        case "core_enrol_get_users_courses":
          return Response.json(COURSES);
        case "core_course_get_contents":
          return Response.json(contents(Number(p.get("courseid"))));
      }
      return Response.json({ exception: "x", errorcode: "invalidfunction", message: "no" });
    }
    if (u.pathname.startsWith("/webservice/pluginfile.php/")) {
      if (opts.redirectFiles) return new Response(null, { status: 302, headers: { location: "https://evil.example/" } });
      if (u.searchParams.get("token") !== TOKEN) {
        return new Response(JSON.stringify({ error: "x", errorcode: "invalidtoken" }));
      }
      return new Response(new TextEncoder().encode(`%PDF-falso ${u.pathname}`));
    }
    return new Response("no", { status: 404 });
  };
  return { impl, calls };
}
