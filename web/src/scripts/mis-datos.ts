const estado = document.querySelector<HTMLElement>("[data-estado]")!;

document.querySelectorAll<HTMLElement>("[data-accion]").forEach((el) =>
  el.addEventListener("click", async (e) => {
    e.preventDefault();
    const accion = el.dataset.accion!;
    const confirmacion = (document.getElementById("confirmar") as HTMLInputElement | null)?.value ?? "";
    if (accion === "borrar" && confirmacion.trim() !== "BORRAR") {
      estado.textContent = "Escribe BORRAR para confirmar.";
      estado.className = "aviso error";
      estado.hidden = false;
      return;
    }
    const r = await fetch("/api/cuenta", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ accion, confirmacion }),
      credentials: "same-origin",
    });
    const data = await r.json().catch(() => ({}));
    if (r.ok) {
      location.assign(accion === "desvincular" ? "/mis-datos" : "/");
      return;
    }
    estado.textContent = data.error ?? "No se ha podido hacer. Inténtalo de nuevo.";
    estado.className = "aviso error";
    estado.hidden = false;
  })
);
