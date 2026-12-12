// Portada: escena, demo del chat, guía por asistente y botones de copiar.

import { animarPortada } from "./animaciones.ts";
import { dibujarCampus } from "./escena.ts";
import { iniciarGuia } from "./guia.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const reducido = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const MCP = $("direccion")?.dataset.mcp ?? "https://egela-mcp.vercel.app/mcp";

function aparecer(el: HTMLElement) {
  if (!reducido()) el.animate([{ opacity: 0.35, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "ease-out" });
}
function marcar(botones: HTMLButtonElement[], i: number) {
  botones.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
}

// ---- demo ----------------------------------------------------------------

interface Ejemplo {
  pregunta: string;
  respuesta: string;
  items: [icono: string, titulo: string, detalle: string, etiqueta: string][];
}

const EJEMPLOS: Ejemplo[] = [
  {
    pregunta: "¿Qué entregas tengo esta semana?",
    respuesta: "Hay dos entregas. La primera es en grupo.",
    items: [
      ["1", "Guion de la presentación", "Una entrega por equipo", "Martes"],
      ["2", "Comentario de texto", "Sube tu análisis en PDF", "Viernes"],
    ],
  },
  {
    pregunta: "¿Dónde explican cómo citar fuentes en un trabajo?",
    respuesta: "La guía de trabajos incluye dos ejemplos útiles.",
    items: [
      ["Aa", "Citas en el texto", "Cómo indicar la autoría y el año", "Pág. 3"],
      ["≡", "Bibliografía", "Cómo citar un libro o un artículo", "Pág. 6"],
    ],
  },
  {
    pregunta: "¿Qué actividades se han corregido ya?",
    respuesta: "Ya puedes consultar dos resultados.",
    items: [
      ["✓", "Exposición en grupo", "Con comentarios del profesorado", "Apto"],
      ["✓", "Cuestionario de repaso", "Nueve respuestas correctas", "9 / 10"],
    ],
  },
  {
    pregunta: "¿Hay avisos nuevos sobre las clases?",
    respuesta: "Hay dos novedades para la próxima sesión.",
    items: [
      ["!", "Cambio de aula", "El seminario pasa al salón de actos", "Hoy"],
      ["+", "Lectura previa", "Lee la introducción antes del debate", "Ayer"],
    ],
  },
];

function iniciarDemo() {
  const temas = [...document.querySelectorAll<HTMLButtonElement>(".temas button")];
  const pintar = (i: number) => {
    marcar(temas, i);
    const e = EJEMPLOS[i];
    $("pregunta").textContent = e.pregunta;
    $("respuesta").textContent = e.respuesta;
    const lista = $("items");
    lista.replaceChildren(
      ...e.items.map(([icono, titulo, detalle, etiqueta]) => {
        const li = document.createElement("li");
        const ico = document.createElement("span");
        ico.className = "icono";
        ico.textContent = icono;
        const txt = document.createElement("div");
        txt.textContent = titulo;
        const small = document.createElement("small");
        small.textContent = detalle;
        txt.append(small);
        const et = document.createElement("strong");
        et.textContent = etiqueta;
        li.append(ico, txt, et);
        return li;
      })
    );
    aparecer($("conversacion"));
  };
  temas.forEach((b, i) => b.addEventListener("click", () => pintar(i)));
  $("probar")?.addEventListener("click", () => {
    const i = (temas.findIndex((b) => b.getAttribute("aria-pressed") === "true") + 1) % temas.length;
    pintar(i);
    $("demo").scrollIntoView({ block: "center", behavior: reducido() ? "auto" : "smooth" });
    temas[i].focus({ preventScroll: true });
  });
  pintar(0);
}

// ---- asistentes -------------------------------------------------------------

interface Cliente {
  titulo: string;
  paso1: string;
  copiar: string;
  paso2: string;
  metodo: string;
  enlace?: [texto: string, url: string];
  extra?: string;
}

const CLIENTES: Cliente[] = [
  {
    titulo: "Conectar con Claude",
    paso1: "Copia la dirección",
    copiar: MCP,
    paso2: "Añade un conector personalizado",
    metodo: "En Claude, ve a Configuración › Conectores › Añadir conector personalizado, pega la dirección y pulsa Añadir. Funciona también con la cuenta gratuita.",
    enlace: ["Abrir conectores de Claude ↗", "https://claude.ai/settings/connectors"],
  },
  {
    titulo: "Conectar con ChatGPT",
    paso1: "Copia la dirección",
    copiar: MCP,
    paso2: "Añade un servidor MCP",
    metodo: "En ChatGPT, abre Complementos › Añadir › Añadir servidor MCP personalizado, pega la dirección y elige OAuth. Hace falta un plan de pago.",
    enlace: ["Abrir ChatGPT ↗", "https://chatgpt.com/"],
  },
  {
    titulo: "Claude Code o Codex",
    paso1: "Copia el comando de Claude Code",
    copiar: `claude mcp add --transport http egela ${MCP}`,
    paso2: "Ejecuta y autoriza",
    metodo: "En Claude Code, ejecuta el comando y escribe /mcp para iniciar sesión. En Codex, usa estos dos:",
    extra: `codex mcp add egela --url ${MCP}\ncodex mcp login egela`,
  },
];

function iniciarClientes() {
  const botones = [...document.querySelectorAll<HTMLButtonElement>(".clientes button")];
  botones.forEach((b, i) =>
    b.addEventListener("click", () => {
      marcar(botones, i);
      const c = CLIENTES[i];
      $("cliente").textContent = c.titulo;
      $("paso1").textContent = c.paso1;
      $("direccion").textContent = c.copiar;
      $("paso2").textContent = c.paso2;
      $("metodo").textContent = c.metodo;
      const enlace = $<HTMLAnchorElement>("abrir");
      enlace.hidden = !c.enlace;
      if (c.enlace) {
        enlace.textContent = c.enlace[0];
        enlace.href = c.enlace[1];
      }
      const extra = $("extra");
      extra.hidden = !c.extra;
      $("comando-extra").textContent = c.extra ?? "";
      aparecer($("guia-pasos"));
    })
  );
}

// ---- copiar ----------------------------------------------------------------

function iniciarCopiar() {
  let t = 0;
  const estado = $("estado");
  document.querySelectorAll<HTMLButtonElement>("[data-copiar]").forEach((b) =>
    b.addEventListener("click", async () => {
      const texto = $(b.dataset.copiar!).textContent?.trim() ?? "";
      try {
        await navigator.clipboard.writeText(texto);
        estado.textContent = "Copiado.";
      } catch {
        const rango = document.createRange();
        rango.selectNodeContents($(b.dataset.copiar!));
        getSelection()?.removeAllRanges();
        getSelection()?.addRange(rango);
        estado.textContent = "Texto seleccionado: cópialo con el menú de tu dispositivo.";
      }
      clearTimeout(t);
      t = window.setTimeout(() => (estado.textContent = ""), 2500);
    })
  );
}

dibujarCampus($<HTMLCanvasElement>("campus"));
iniciarDemo();
iniciarClientes();
iniciarCopiar();
iniciarGuia();
animarPortada();
