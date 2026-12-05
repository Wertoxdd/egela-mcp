"use strict";
// Página de consentimiento OAuth. Solo se aprueban clientes que redirigen a dominios conocidos.

(async () => {
  const authId = new URLSearchParams(location.search).get("authorization_id");
  if (!authId || !/^[A-Za-z0-9_\-]{8,200}$/.test(authId)) {
    show("estado", "Falta o no es válido el identificador de autorización. Vuelve a conectar desde tu asistente.", "error");
    return;
  }
  const session = await requireSession();

  const { data, error } = await sb.auth.oauth.getAuthorizationDetails(authId);
  if (error || !data) {
    show("estado", "No se ha podido cargar la solicitud. Puede que haya caducado: vuelve a conectar desde tu asistente.", "error");
    return;
  }

  // Ya autorizado antes: Supabase devuelve directamente la redirección.
  if (!data.authorization_id && data.redirect_url) {
    if (hostAllowed(data.redirect_url)) location.replace(data.redirect_url);
    else show("estado", "Destino de redirección no permitido.", "error");
    return;
  }

  const redirect = data.redirect_uri || data.redirect_url || "";
  const nombre = data.client?.client_name || data.client?.name || "Aplicación sin nombre";
  $("cliente").textContent = nombre;
  $("destino").textContent = (() => {
    try {
      return new URL(redirect).host;
    } catch {
      return "(desconocido)";
    }
  })();
  $("cuenta").textContent = session.user.email;
  $("detalle").hidden = false;

  if (!hostAllowed(redirect)) {
    $("aprobar").disabled = true;
    show(
      "estado",
      "Bloqueado: esta aplicación no redirige a Claude, ChatGPT, Gemini ni a tu propio ordenador. " +
        "Podría ser un intento de suplantación. Si crees que es legítima, no la autorices y avisa al responsable del servicio.",
      "error",
    );
  }

  async function decidir(aprobar) {
    busy(aprobar ? $("aprobar") : $("denegar"), true);
    $("aprobar").disabled = $("denegar").disabled = true;
    const res = aprobar
      ? await sb.auth.oauth.approveAuthorization(authId)
      : await sb.auth.oauth.denyAuthorization(authId);
    const url = res.data?.redirect_url || res.data?.redirect_to;
    if (res.error || !url) {
      show("estado", "No se ha podido completar la autorización. Vuelve a conectar desde tu asistente.", "error");
      busy($("aprobar"), false);
      busy($("denegar"), false);
      if (!hostAllowed(redirect)) $("aprobar").disabled = true;
      return;
    }
    if (!hostAllowed(url)) {
      show("estado", "Destino de redirección no permitido.", "error");
      return;
    }
    location.replace(url);
  }

  $("aprobar").addEventListener("click", () => decidir(true));
  $("denegar").addEventListener("click", () => decidir(false));
})();
