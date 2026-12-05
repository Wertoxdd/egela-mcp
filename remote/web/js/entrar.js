"use strict";
const DOMINIOS = ["ehu.eus", "ikasle.ehu.eus"];
const next = safeNext(new URLSearchParams(location.search).get("next"));
let correo = "";

function pasoCodigo(mostrar) {
  $("form").hidden = mostrar;
  $("form-codigo").hidden = !mostrar;
  $("nota-dominios").hidden = mostrar;
  if (mostrar) $("codigo").focus();
}

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  correo = $("email").value.trim().toLowerCase();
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
    const msg = /rate|seconds/i.test(error.message)
      ? "Has pedido muchos códigos seguidos. Espera un minuto y vuelve a intentarlo."
      : error.message;
    show("estado", msg, "error");
    return;
  }
  show("estado", `Código enviado a ${correo}.`, "info");
  pasoCodigo(true);
});

// Al escribir el sexto dígito se envía solo.
$("codigo").addEventListener("input", (e) => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6);
  if (e.target.value.length === 6) $("form-codigo").requestSubmit();
});

$("form-codigo").addEventListener("submit", async (e) => {
  e.preventDefault();
  const codigo = $("codigo").value.trim();
  if (!/^\d{6}$/.test(codigo)) return;
  busy($("verificar"), true);
  const { error } = await sb.auth.verifyOtp({ email: correo, token: codigo, type: "email" });
  busy($("verificar"), false);
  if (error) {
    $("codigo").value = "";
    show("estado", "El código no es correcto o ha caducado. Revísalo o pide otro.", "error");
    return;
  }
  location.replace(next);
});

$("otro-correo").addEventListener("click", () => {
  show("estado", "");
  pasoCodigo(false);
  $("email").focus();
});

// Si ya hay sesión (por ejemplo, al volver desde el enlace del correo), continúa.
sb.auth.getSession().then(({ data }) => {
  if (data.session) location.replace(next);
});
