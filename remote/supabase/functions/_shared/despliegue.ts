// Valores del despliegue de Wertoxdd (no son secretos).
// EXTRACTOR_URL lo guarda remote/configurar.ps1 como secreto, porque el proyecto extractor
// se crea al ejecutarlo. WEB_URL se puede sobrescribir con la variable de entorno.
export const DESPLIEGUE = Object.freeze({
  webUrl: "https://wertoxdd.github.io/egela-mcp",
  extractorUrl: "",
});
