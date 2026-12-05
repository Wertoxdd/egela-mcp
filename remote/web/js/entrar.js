"use strict";
const DOMINIOS = ["ehu.eus", "ikasle.ehu.eus"];

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("email").value.trim().toLowerCase();
  if (!DOMINIOS.includes(email.split("@")[1] ?? "")) {
    show("estado", "Usa tu correo de la UPV/EHU (@ikasle.ehu.eus o @ehu.eus).", "error");
    return;
  }
  $("enviar").disabled = true;
  const next = safeNext(new URLSearchParams(location.search).get("next"));
  const { error } = await sb.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: new URL(next, location.href).toString(), shouldCreateUser: true },
  });
  $("enviar").disabled = false;
  if (error) show("estado", error.message, "error");
  else show("estado", "Te hemos enviado un enlace. Ábrelo en este mismo navegador.", "info");
});

// Si ya hay sesión (vuelta desde el enlace), continúa.
sb.auth.getSession().then(({ data }) => {
  if (data.session) location.replace(safeNext(new URLSearchParams(location.search).get("next")));
});
