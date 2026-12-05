"use strict";

(async () => {
  const session = await requireSession();
  $("cuenta").textContent = session.user.email;

  $("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $("token");
    const token = input.value.trim();
    input.value = ""; // no se queda en la página pase lo que pase
    if (!/^[A-Za-z0-9]{16,128}$/.test(token)) {
      show("estado", "Eso no parece un token de eGela (32 letras y números).", "error");
      return;
    }
    busy($("guardar"), true);
    try {
      const r = await api("/vincular", "POST", { token });
      show("estado", `Cuenta vinculada${r.nombre ? ` (${r.nombre})` : ""}. Ya puedes preguntar a tu asistente. Caduca dentro de 30 días.`, "info");
    } catch (err) {
      show("estado", err.message, "error");
    } finally {
      busy($("guardar"), false);
    }
  });
})();

// Botones "Copiar comando"
document.querySelectorAll("[data-copiar]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const texto = document.getElementById(btn.dataset.copiar).textContent;
    try {
      await navigator.clipboard.writeText(texto);
      const original = btn.textContent;
      btn.textContent = "Copiado";
      setTimeout(() => (btn.textContent = original), 2000);
    } catch {
      show("estado", "No se ha podido copiar. Selecciona el comando y cópialo con Ctrl+C.", "error");
    }
  });
});
