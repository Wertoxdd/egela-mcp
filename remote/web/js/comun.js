// Código común de la web. Sin innerHTML con datos externos: todo se escribe con textContent.
"use strict";

const CFG = window.EGELA;
const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.publishableKey, {
  auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
const FUNCTIONS = `${CFG.supabaseUrl}/functions/v1`;

function $(id) {
  return document.getElementById(id);
}

function show(id, text, kind = "info") {
  const el = $(id);
  el.hidden = true;
  void el.offsetWidth; // reinicia la animación de entrada si el aviso cambia
  el.textContent = text;
  el.className = `aviso ${kind}`;
  el.setAttribute("role", kind === "error" ? "alert" : "status");
  el.hidden = !text;
}

/** Marca un botón como ocupado mientras dura una acción. */
function busy(btn, on) {
  btn.disabled = on;
  btn.setAttribute("aria-busy", on ? "true" : "false");
}

/** Solo rutas relativas de esta web (evita redirecciones abiertas). */
function safeNext(raw, fallback = "mis-datos.html") {
  if (!raw) return fallback;
  return /^[a-z-]+\.html(\?[A-Za-z0-9_=&%.\-]*)?$/.test(raw) ? raw : fallback;
}

/** Exige sesión de la web; si no hay, manda a entrar.html y vuelve después. */
async function requireSession() {
  const { data } = await sb.auth.getSession();
  if (data.session) return data.session;
  const here = location.pathname.split("/").pop() + location.search;
  location.replace(`entrar.html?next=${encodeURIComponent(safeNext(here))}`);
  return new Promise(() => {}); // detiene la página mientras redirige
}

async function api(path, method = "GET", body) {
  const { data } = await sb.auth.getSession();
  const resp = await fetch(`${FUNCTIONS}/cuenta${path}`, {
    method,
    headers: {
      authorization: `Bearer ${data.session?.access_token ?? ""}`,
      apikey: CFG.publishableKey,
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  let json = {};
  try {
    json = await resp.json();
  } catch { /* sin cuerpo */ }
  if (!resp.ok) throw new Error(json.error || `Error ${resp.status}`);
  return json;
}

function hostAllowed(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    const local = host === "localhost" || host === "127.0.0.1";
    if (!local && u.protocol !== "https:") return false;
    return CFG.allowedRedirectHosts.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

async function salir() {
  await sb.auth.signOut({ scope: "local" });
  location.replace("index.html");
}

document.addEventListener("click", (e) => {
  if (e.target instanceof HTMLElement && e.target.dataset.accion === "salir") salir();
});
