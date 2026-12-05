// Configuración de la web (valores públicos del proyecto egela-mcp).
// La clave publicable es pública por diseño: no da acceso a los tokens (esquema privado + RLS).
window.EGELA = Object.freeze({
  supabaseUrl: "https://zlseavlewrvfqamfjrpm.supabase.co",
  publishableKey: "sb_publishable_u_T37NK3A8lXRZy9Zk7-Vw_LPOuUH7B",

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
