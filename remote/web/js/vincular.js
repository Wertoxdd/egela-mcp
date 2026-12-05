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
    $("guardar").disabled = true;
    try {
      const r = await api("/vincular", "POST", { token });
      show("estado", `Listo${r.nombre ? `, ${r.nombre}` : ""}. Ya puedes usar eGela desde tu asistente. Vuelve a vincular dentro de 30 días.`, "info");
    } catch (err) {
      show("estado", err.message, "error");
    } finally {
      $("guardar").disabled = false;
    }
  });
})();
