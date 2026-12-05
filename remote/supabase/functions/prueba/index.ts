// Edge Function `prueba`: prueba de viabilidad DESECHABLE (paso 1 del diseño).
// Comprueba desde los servidores de Supabase que:
//   1. eGela acepta las peticiones (no bloquea estas IPs);
//   2. el extractor cabe en el límite de CPU con un PDF real;
//   3. qué devuelve eGela como "username", para decidir EGELA_IDENTITY_CHECK.
//
// Protegida con la cabecera x-prueba-clave = secreto PRUEBA_CLAVE.
// BÓRRALA en cuanto termines:  supabase functions delete prueba && supabase secrets unset PRUEBA_CLAVE

import { env } from "../_shared/config.ts";
import { timingSafeEqual } from "../_shared/crypto.ts";
import { EgelaClient } from "../_shared/egela.ts";
import { extractRemote } from "../_shared/extract_client.ts";
import { safeMessage } from "../_shared/redact.ts";

const enc = new TextEncoder();

Deno.serve(async (req) => {
  const clave = req.headers.get("x-prueba-clave") ?? "";
  const esperada = Deno.env.get("PRUEBA_CLAVE") ?? "";
  if (esperada.length < 24 || !timingSafeEqual(enc.encode(clave), enc.encode(esperada))) {
    return new Response("No autorizado", { status: 401 });
  }
  if (req.method !== "POST") return new Response("Usa POST", { status: 405 });

  const { token, email } = await req.json().catch(() => ({}));
  const informe: Record<string, unknown> = {};
  const t0 = performance.now();
  const ms = () => Math.round(performance.now() - t0);

  try {
    const c = new EgelaClient(String(token ?? ""));
    const info = await c.siteInfo();
    informe["1_egela_responde"] = { ok: true, ms: ms(), sitio: info.sitename, moodle: info.release, siteurl: info.siteurl };

    const username = String(info.username ?? "");
    const local = String(email ?? "").toLowerCase().split("@")[0];
    informe["3_identidad"] = {
      username_devuelto_por_egela: username,
      coincide_con_tu_correo: email ? local === username.toLowerCase() : "no has enviado 'email'",
      recomendacion: email && local === username.toLowerCase()
        ? "Deja EGELA_IDENTITY_CHECK=estricto"
        : "No coinciden: revisa el formato antes de decidir (ver remote/README.md)",
    };

    const courses = await c.courses();
    informe.asignaturas = courses.length;
    let pdf = null;
    for (const course of courses) {
      pdf = (await c.files(course)).find((f) => f.filename.toLowerCase().endsWith(".pdf") && f.size < 20_000_000);
      if (pdf) break;
    }
    if (!pdf) {
      informe["2_extractor"] = "No he encontrado ningún PDF para probar.";
    } else {
      const data = await c.fetchFile(pdf.url, 20 * 1024 * 1024);
      const tDescarga = ms();
      const res = await extractRemote(data, pdf.filename, 1, 10);
      informe["2_extractor"] = {
        archivo: pdf.filename,
        tamano_kb: Math.round(data.length / 1024),
        descarga_ms: tDescarga,
        extraccion_ms: ms() - tDescarga,
        paginas_totales: res.total,
        error: res.error ?? null,
        caracteres_extraidos: res.pages.reduce((n, p) => n + p.text.length, 0),
        veredicto: res.error === "cpu" ? "NO cabe en la CPU" : res.error ? "Error" : "OK",
      };
    }
  } catch (err) {
    informe.error = safeMessage(err, String(token ?? ""));
    informe.ms = ms();
  }
  return new Response(JSON.stringify(informe, null, 2), {
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
});

// Evita que alguien despliegue esto sin el extractor configurado.
env("EXTRACTOR_URL");
