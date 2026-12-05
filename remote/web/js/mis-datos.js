"use strict";

function fecha(iso) {
  return iso ? new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" }) : "";
}

async function cargar() {
  try {
    const s = await api("");
    $("cuenta").textContent = s.email;
    $("vinculo").textContent = s.vinculado
      ? `eGela vinculado${s.nombre ? ` (${s.nombre})` : ""}. Caduca el ${fecha(s.caduca)}.`
      : "eGela no está vinculado.";
    $("desvincular").disabled = !s.vinculado;
  } catch (err) {
    show("estado", err.message, "error");
  }
}

(async () => {
  await requireSession();
  await cargar();

  $("desvincular").addEventListener("click", async () => {
    try {
      await api("/vinculo", "DELETE");
      show("estado", "Token borrado del servidor.", "info");
      await cargar();
    } catch (err) {
      show("estado", err.message, "error");
    }
  });

  $("sesiones").addEventListener("click", async () => {
    const { error } = await sb.auth.signOut({ scope: "global" });
    if (error) show("estado", error.message, "error");
    else location.replace("index.html");
  });

  $("confirmar").addEventListener("input", (e) => {
    $("borrar").disabled = e.target.value !== "BORRAR";
  });

  $("borrar").addEventListener("click", async () => {
    $("borrar").disabled = true;
    try {
      await api("", "DELETE");
      await sb.auth.signOut({ scope: "local" });
      location.replace("index.html");
    } catch (err) {
      show("estado", err.message, "error");
    }
  });
})();
