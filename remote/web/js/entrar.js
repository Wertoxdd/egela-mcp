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
  $("codigo").focus();
});

// Código de 6 dígitos (si el correo lo trae): al escribir el sexto se comprueba solo.
$("codigo").addEventListener("input", async (e) => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6);
  if (e.target.value.length !== 6) return;
  e.target.disabled = true;
  const { error } = await sb.auth.verifyOtp({ email: $("correo-enviado").textContent, token: e.target.value, type: "email" });
  e.target.disabled = false;
  if (error) {
    e.target.value = "";
    show("estado", "El código no es correcto o ha caducado. Revísalo o pide otro correo.", "error");
    e.target.focus();
    return;
  }
  location.replace(next);
});
$("form-codigo").addEventListener("submit", (e) => e.preventDefault());

$("otro-correo").addEventListener("click", () => {
  enviado(false);
  $("email").focus();
});

// Al volver desde el enlace del correo ya hay sesión: continúa.
sb.auth.getSession().then(({ data }) => {
  if (data.session) location.replace(next);
});
