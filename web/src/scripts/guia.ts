// El robot guía: acompaña el scroll, da un consejo por sección, se puede arrastrar y ocultar.

import { sirimiri } from "./escena.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const reducido = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const SECCIONES = ["principal", "demo", "asistentes", "faq"];
const CONSEJOS: [string, string][] = [
  ["Kaixo! Estás en la Escuela de Ingeniería de Bilbao en píxeles. ¿Miramos las entregas de esta semana? Puedes arrastrarme.", "Ver la demo"],
  ["Toca Entregas, Apuntes, Notas o Avisos. Los datos son inventados, pero la pregunta te vale tal cual.", "Cómo conectarlo"],
  ["Elige tu asistente y sigue los tres pasos. En el último entras con tu usuario de eGela, y la contraseña va directa a eGela.", "Tengo dudas"],
  ["Casi todo está aquí. Y en Mis datos puedes desconectarlo cuando quieras.", "Volver arriba"],
];

export function iniciarGuia(): void {
  const guia = $("guia");
  const robot = $<HTMLButtonElement>("robot");
  const bocadillo = $("bocadillo");
  const saludo = $<HTMLButtonElement>("saludo");
  const despertar = $<HTMLButtonElement>("despertar");
  const consejo = $("consejo");
  const siguiente = $<HTMLButtonElement>("siguiente");
  const lluvia = $<HTMLButtonElement>("lluvia");
  if (!guia || !robot) return;

  let seccion = -1;
  let x = 0, y = 0, lado = 0;
  let movido = false; // la persona lo ha arrastrado: deja de seguir el scroll
  let arrastre: { x: number; y: number; left: number; top: number } | undefined;
  let arrastrando = false;
  let pararLluvia: (() => void) | null = null;

  const limitar = (v: number, max: number) => Math.max(12, Math.min(v, max - 12));

  function pintar() {
    guia.style.width = guia.style.height = `${lado}px`;
    guia.style.transform = `translate(${x}px, ${y}px)`;
    if (bocadillo.hidden) return;
    const bw = bocadillo.offsetWidth, bh = bocadillo.offsetHeight;
    const arriba = y >= bh + 34 ? y - bh - 24 : y + lado + 14;
    bocadillo.style.left = `${limitar(x + lado / 2 - bw / 2, innerWidth - bw) - x}px`;
    bocadillo.style.top = `${limitar(arriba, innerHeight - bh) - y}px`;
  }

  function colocar() {
    if (arrastre || guia.hidden) return;
    let actual = 0;
    SECCIONES.forEach((id, i) => {
      if ($(id).getBoundingClientRect().top <= innerHeight * 0.38) actual = i;
    });
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) actual = 3;
    if (actual !== seccion) {
      seccion = actual;
      movido = false;
      consejo.textContent = CONSEJOS[actual][0];
      siguiente.textContent = CONSEJOS[actual][1];
      lluvia.hidden = actual !== 0 || reducido();
      if (!reducido()) guia.animate([{ translate: "0 0" }, { translate: "0 -8px" }, { translate: "0 0" }], 320);
    }
    const casa = $("casa-robot").getBoundingClientRect();
    const enPortada = actual === 0 && casa.top > 200 && casa.top < innerHeight + 50 && innerHeight > 360;
    if (!movido) {
      lado = enPortada ? (innerWidth > 850 ? 132 : 88) : 56;
      x = enPortada ? limitar(casa.left - lado / 2, innerWidth - lado - 64) : innerWidth - lado - 18;
      y = enPortada ? Math.min(casa.top - lado / 2, innerHeight - lado - 20) : innerHeight - lado - 20;
    }
    saludo.hidden = !enPortada || movido || !bocadillo.hidden;
    pintar();
  }

  function abrir(si: boolean) {
    bocadillo.hidden = !si;
    robot.setAttribute("aria-expanded", String(si));
    colocar();
    if (!si) robot.focus({ preventScroll: true });
  }

  guia.hidden = false;
  colocar();
  addEventListener("scroll", colocar, { passive: true });
  addEventListener("resize", () => {
    movido = false;
    colocar();
  });
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !bocadillo.hidden) abrir(false);
  });

  robot.addEventListener("click", (e) => {
    if (arrastrando && e.detail) return; // fue un arrastre, no un clic
    abrir(Boolean(bocadillo.hidden));
  });
  saludo.addEventListener("click", () => {
    abrir(true);
    siguiente.focus({ preventScroll: true });
  });
  $("cerrar").addEventListener("click", () => abrir(false));
  $("ocultar").addEventListener("click", () => {
    abrir(false);
    guia.hidden = true;
    despertar.hidden = false;
    despertar.focus({ preventScroll: true });
  });
  despertar.addEventListener("click", () => {
    despertar.hidden = true;
    guia.hidden = false;
    movido = false;
    abrir(false);
  });
  siguiente.addEventListener("click", () => {
    const destino = $(SECCIONES[(seccion + 1) % SECCIONES.length]);
    movido = false;
    abrir(false);
    destino.tabIndex = -1;
    destino.focus({ preventScroll: true });
    destino.scrollIntoView({ block: "start", behavior: reducido() ? "auto" : "smooth" });
  });
  lluvia.addEventListener("click", () => {
    if (pararLluvia) {
      pararLluvia();
      pararLluvia = null;
      lluvia.textContent = "Que llueva, que es Bilbao";
    } else {
      pararLluvia = sirimiri($<HTMLCanvasElement>("lluvia-capa"));
      lluvia.textContent = "Que pare";
    }
  });

  // Arrastrar.
  robot.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    arrastrando = false;
    const b = guia.getBoundingClientRect();
    arrastre = { x: e.clientX, y: e.clientY, left: b.left, top: b.top };
    robot.setPointerCapture(e.pointerId);
  });
  robot.addEventListener("pointermove", (e) => {
    if (!arrastre || !e.isPrimary) return;
    const dx = e.clientX - arrastre.x, dy = e.clientY - arrastre.y;
    if (!arrastrando && Math.hypot(dx, dy) < 6) return;
    movido = arrastrando = true;
    saludo.hidden = true;
    guia.classList.add("agarrado");
    x = limitar(arrastre.left + dx, innerWidth - lado);
    y = limitar(arrastre.top + dy, innerHeight - lado);
    pintar();
  });
  robot.addEventListener("lostpointercapture", () => {
    arrastre = undefined;
    guia.classList.remove("agarrado");
    colocar();
  });

  // Si eliges asistente o ejemplo con el bocadillo abierto, el robot lo comenta.
  document.querySelectorAll<HTMLButtonElement>(".clientes button, .temas button").forEach((b) =>
    b.addEventListener("click", () => {
      if (bocadillo.hidden) return;
      consejo.textContent = b.closest(".clientes")
        ? `${$("paso2").textContent}: ${$("metodo").textContent}`
        : "Copia la pregunta y pégala en tu chat cuando tengas eGela conectado.";
      pintar();
    })
  );
}
