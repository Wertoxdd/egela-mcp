"use strict";

function fecha(iso) {
  return iso ? new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" }) : "";
}

async function cargar() {
  try {
    const s = await api("");
    $("cuenta").textContent = s.email;
    const dias = s.caduca ? Math.ceil((new Date(s.caduca) - Date.now()) / 86400000) : 0;
    $("vinculo").textContent = s.vinculado
      ? `Vinculada${s.nombre ? ` como ${s.nombre}` : ""}. Caduca el ${fecha(s.caduca)} (${dias <= 1 ? "en menos de un día" : `dentro de ${dias} días`}).`
      : "Sin vincular.";
    $("vinculo").classList.toggle("activo", s.vinculado);
    $("renovar").hidden = s.vinculado && dias > 5;
    $("renovar").textContent = s.vinculado ? "Renovar ahora" : "Vincular mi cuenta";
    $("desvincular").disabled = !s.vinculado;
  } catch (err) {
    show("estado", err.message, "error");
  }
}

(async () => {
  await requireSession();
  await cargar();

  $("desvincular").addEventListener("click", async () => {
    busy($("desvincular"), true);
    try {
      await api("/vinculo", "DELETE");
      show("estado", "Cuenta desvinculada. Tu token se ha borrado del servidor.", "info");
    } catch (err) {
      show("estado", err.message, "error");
    }
    busy($("desvincular"), false);
    await cargar();
  });

  $("sesiones").addEventListener("click", async () => {
    busy($("sesiones"), true);
    const { error } = await sb.auth.signOut({ scope: "global" });
    busy($("sesiones"), false);
    if (error) show("estado", error.message, "error");
    else location.replace("index.html");
  });

  $("confirmar").addEventListener("input", (e) => {
    $("borrar").disabled = e.target.value !== "BORRAR";
  });

  $("borrar").addEventListener("click", async () => {
    busy($("borrar"), true);
    try {
      await api("", "DELETE");
      await sb.auth.signOut({ scope: "local" });
      location.replace("index.html");
    } catch (err) {
      show("estado", err.message, "error");
      busy($("borrar"), false);
    }
  });
})();
