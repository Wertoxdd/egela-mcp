// Configuración de la web. Sustituye TU-PROYECTO y TU-CLAVE-PUBLICABLE (ver remote/README.md).
// La clave publicable es pública por diseño: no da acceso a los tokens (esquema privado + RLS).
window.EGELA = Object.freeze({
  supabaseUrl: "https://TU-PROYECTO.supabase.co",
  publishableKey: "TU-CLAVE-PUBLICABLE",

  // Dominios a los que puede redirigir un cliente OAuth para poder aprobarlo.
  // Con el registro dinámico, cualquiera podría registrar un cliente falso llamado "ChatGPT":
  // solo se permiten los dominios de clientes conocidos.
  allowedRedirectHosts: [
    "claude.ai",
    "claude.com",
    "chatgpt.com",
    "chat.openai.com",
    "gemini.google.com",
    "google.com",
    "localhost", // Claude Code y otros clientes locales
    "127.0.0.1",
  ],
});
