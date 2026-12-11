// Acceso con eGela desde el navegador. La contraseña solo se envía a egela.ehu.eus.

const EGELA_TOKEN_URL = "https://egela.ehu.eus/login/token.php";

function setup(root: HTMLElement) {
  const estado = root.querySelector<HTMLElement>("[data-estado]")!;
  const formLogin = root.querySelector<HTMLFormElement>("[data-form-login]")!;
  const formToken = root.querySelector<HTMLFormElement>("[data-form-token]")!;
  const endpoint = root.dataset.endpoint!;
  const transaction = root.dataset.transaction || undefined;

  const mostrar = (texto: string, tipo: "error" | "info" = "error") => {
    estado.textContent = texto;
    estado.className = tipo === "error" ? "aviso error" : "aviso";
    estado.hidden = false;
  };
  const ocupado = (form: HTMLFormElement, si: boolean) => {
    const b = form.querySelector("button[type=submit]") as HTMLButtonElement;
    b.disabled = si;
    b.setAttribute("aria-busy", String(si));
  };

  async function enviarToken(token: string) {
    const r = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token, transaction }),
      credentials: "same-origin",
    });
    const data = await r.json().catch(() => ({}));
    if (r.ok && data.redirect) {
      mostrar("Conectado. Volviendo…", "info");
      location.assign(data.redirect);
      return;
    }
    throw new Error(data.error || "No se ha podido completar la conexión. Inténtalo de nuevo.");
  }

  formLogin.addEventListener("submit", async (e) => {
    e.preventDefault();
    const usuario = root.querySelector<HTMLInputElement>("#usuario")!.value.trim();
    const claveInput = root.querySelector<HTMLInputElement>("#clave")!;
    const clave = claveInput.value;
    estado.hidden = true;
    ocupado(formLogin, true);
    try {
      let data: { token?: string; errorcode?: string; error?: string };
      try {
        const r = await fetch(EGELA_TOKEN_URL, {
          method: "POST",
          body: new URLSearchParams({ username: usuario, password: clave, service: "moodle_mobile_app" }),
          credentials: "omit",
          referrerPolicy: "no-referrer",
        });
        data = await r.json();
      } catch {
        throw new Error("No se puede contactar con eGela ahora mismo. Prueba en unos minutos o usa la opción del token.");
      } finally {
        claveInput.value = "";
      }
      if (!data.token) {
        if (data.errorcode === "invalidlogin") throw new Error("Usuario o contraseña de eGela incorrectos.");
        throw new Error(`eGela no ha dado acceso: ${data.error ?? data.errorcode ?? "error desconocido"}.`);
      }
      await enviarToken(data.token);
    } catch (err) {
      mostrar((err as Error).message);
      ocupado(formLogin, false);
    }
  });

  formToken.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = formToken.querySelector<HTMLInputElement>("#token")!;
    const token = input.value.trim();
    input.value = "";
    ocupado(formToken, true);
    try {
      await enviarToken(token);
    } catch (err) {
      mostrar((err as Error).message);
      ocupado(formToken, false);
    }
  });

  // Los botones empiezan desactivados: sin este script el formulario no se puede enviar.
  root.querySelectorAll<HTMLButtonElement>("button[type=submit]").forEach((b) => (b.disabled = false));

  root.querySelectorAll<HTMLButtonElement>("[data-copiar]").forEach((b) =>
    b.addEventListener("click", async () => {
      const txt = document.getElementById(b.dataset.copiar!)?.textContent ?? "";
      await navigator.clipboard.writeText(txt);
      b.textContent = "Copiado";
      setTimeout(() => (b.textContent = "Copiar comando"), 2000);
    })
  );
}

document.querySelectorAll<HTMLElement>(".entrar-egela").forEach(setup);
