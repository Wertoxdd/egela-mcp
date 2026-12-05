"use strict";
const DOMINIOS = ["ehu.eus", "ikasle.ehu.eus"];
const next = safeNext(new URLSearchParams(location.search).get("next"));

function enviado(mostrar) {
  $("form").hidden = mostrar;
  $("enviado").hidden = !mostrar;
  $("nota-dominios").hidden = mostrar;
}

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const correo = $("email").value.trim().toLowerCase();
  if (!DOMINIOS.includes(correo.split("@")[1] ?? "")) {
    show("estado", "Usa tu correo de la UPV/EHU (@ikasle.ehu.eus o @ehu.eus).", "error");
    return;
  }
  busy($("enviar"), true);
  const { error } = await sb.auth.signInWithOtp({
    email: correo,
    options: { emailRedirectTo: new URL(next, location.href).toString(), shouldCreateUser: true },
  });
  busy($("enviar"), false);
  if (error) {
    const msg = /rate|seconds|limit/i.test(error.message)
      ? "Se han enviado demasiados correos en poco tiempo. Espera unos minutos y vuelve a intentarlo."
      : error.message;
    show("estado", msg, "error");
    return;
  }
  show("estado", "");
  $("correo-enviado").textContent = correo;
  enviado(true);
});

$("otro-correo").addEventListener("click", () => {
  enviado(false);
  $("email").focus();
});

// Al volver desde el enlace del correo ya hay sesión: continúa.
sb.auth.getSession().then(({ data }) => {
  if (data.session) location.replace(next);
});
