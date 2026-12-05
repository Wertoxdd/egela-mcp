"use strict";

const FORMATO_TOKEN = /^[A-Za-z0-9]{16,128}$/;
let enviando = false;

async function vincular() {
  const input = $("token");
  const token = input.value.trim();
  if (enviando) return;
  if (!FORMATO_TOKEN.test(token)) {
    input.value = "";
    show("estado", "Eso no parece un token de eGela. Copia otra vez el resultado del comando (32 letras y números).", "error");
    return;
  }
  enviando = true;
  input.value = ""; // el token no se queda en la página pase lo que pase
  busy($("guardar"), true);
  show("estado", "Comprobando con eGela…", "info");
  try {
    const r = await api("/vincular", "POST", { token });
    $("pasos-vincular").hidden = true;
    if (r.nombre) $("listo-texto").textContent = `Hola, ${r.nombre}. Ya puedes volver a tu asistente. Prueba a pedirle:`;
    $("listo").hidden = false;
    $("listo").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) {
    show("estado", err.message, "error");
  } finally {
    busy($("guardar"), false);
    enviando = false;
  }
}

(async () => {
  const session = await requireSession();
  $("cuenta").textContent = session.user.email;

  $("form").addEventListener("submit", (e) => {
    e.preventDefault();
    vincular();
  });

  // Al pegar un token con el formato correcto, se vincula solo.
  $("token").addEventListener("paste", () => {
    setTimeout(() => {
      if (FORMATO_TOKEN.test($("token").value.trim())) vincular();
    }, 0);
  });
})();

// Botones "Copiar comando"
document.querySelectorAll("[data-copiar]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const texto = document.getElementById(btn.dataset.copiar).textContent;
    try {
      await navigator.clipboard.writeText(texto);
      const original = btn.textContent;
      btn.textContent = `Copiado: pégalo en ${btn.dataset.copiar === "cmd-mac" ? "Terminal" : "PowerShell"}`;
      setTimeout(() => (btn.textContent = original), 2500);
    } catch {
      show("estado", "No se ha podido copiar. Selecciona el comando y cópialo con Ctrl+C.", "error");
    }
  });
});
