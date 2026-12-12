// El dibujo de Bilbao ya está pintado. Solo animamos los detalles sobre una copia.
export function animarPortada() {
  const lienzo = document.querySelector<HTMLCanvasElement>("#campus");
  const ctx = lienzo?.getContext("2d");
  if (!lienzo || !ctx) return;
  const fondo = document.createElement("canvas");
  fondo.width = lienzo.width;
  fondo.height = lienzo.height;
  fondo.getContext("2d")!.drawImage(lienzo, 0, 0);
  const reducir = matchMedia("(prefers-reduced-motion: reduce)");
  const boton = document.createElement("button");
  boton.type = "button";
  boton.id = "pausa-paisaje";
  boton.className = "boton-cuenta";
  Object.assign(boton.style, { position: "absolute", right: "16px", bottom: "14px", zIndex: "2", padding: "8px 10px", fontSize: "12px", cursor: "pointer" });
  lienzo.after(boton);
  let pausa = false, visible = false, tiempo = 0, previo = 0, cuadro = 0;
  const px = (x: number, y: number, color: string, w = 1, h = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.floor(x), Math.floor(y), w, h);
  };
  // Las estrellas brillan en sus posiciones originales.
  const estrellas: [number, number][] = [];
  const cielo = ctx.getImageData(0, 0, 480, 80).data;
  for (let i = 0; i < cielo.length; i += 4) {
    if (cielo[i] === 255 && cielo[i + 1] === 244 && cielo[i + 2] === 219)
      estrellas.push([(i / 4) % 480, Math.floor(i / 1920)]);
  }
  function pintar(t: number) {
    ctx!.drawImage(fondo, 0, 0);
    estrellas.forEach(([x, y], i) => {
      const luz = Math.sin(t * 2.2 + i * 7.3);
      if (luz < -0.2) px(x, y, "#24245999");
      if (luz > 0.94 && i % 4 === 0) {
        px(x - 1, y, "#ffe7b0", 3);
        px(x, y - 1, "#fffadb", 1, 3);
      }
    });
    const fase = (t + 0.35) % 13;
    if (fase < 1.65) {
      for (let i = 0; i < 15; i++) {
        const x = 432 - fase * 82 + i * 2;
        px(x, 6 + (432 - x) * 0.43, i === 0 ? "#ffffff" : i < 5 ? "#ffedba" : "#ffdfa968", 2);
      }
    }
    // Gaviotas en formación sobre el estadio.
    for (let i = 0; i < 5; i++) {
      const x = 520 - ((t * 13 + 115) % 620) + i * 10;
      const y = 67 + Math.sin(t + i * 0.4) * 2 + [0, -5, 5, -9, 10][i];
      const ala = Math.round(Math.sin(5 * t + i));
      px(x, y, "#302044", 2);
      px(x - 2, y + ala, "#302044", 2);
      px(x + 2, y + ala, "#302044", 2);
    }
    for (let i = 0; i < 44; i++) {
      const brillo = Math.sin(t * 3 + i * 13);
      const x = 230 + i * 37 % 214 + 3 * Math.sin(t + i);
      const y = 165 + i * 17 % 15;
      if (brillo > 0) px(x, y, x > 375 || Math.abs(x - 307) < 22 ? "#ffe39d" : "#c397cb", 1 + Math.round(brillo * 4));
    }
    // Barco con estela y luz de cabina.
    const x = 453 - ((t * 9 + 64) % 320);
    const y = 172 + Math.round(Math.sin(t * 2));
    if (x > 153 && x < 419) {
      ctx!.globalAlpha = Math.min(1, (x - 153) / 18, (419 - x) / 16);
      px(x + 17, y + 3, "#dbc7ee", 6 + Math.round(3 * Math.sin(t * 4)));
      px(x + 26, y + 4, "#ae91cf", 3);
      px(x + 5, y - 4, "#fff0c8", 11, 5);
      px(x + 4, y - 5, "#432447", 13);
      px(x + 10, y - 8, "#432447", 1, 3);
      px(x + 10, y - 8, "#ff815e", 4);
      for (let j = 0; j < 3; j++) px(x + 6 + 3 * j, y - 3, "#704679", 2, 2);
      px(x, y, "#ff966b", 20);
      px(x + 1, y + 1, "#282040", 18, 2);
      px(x + 3, y + 3, "#282040", 14);
      ctx!.globalAlpha = 1;
    }
    for (let i = 0; i < 13; i++) {
      const x = 241 + i * 19 + 4 * Math.cos(t + i);
      const y = 193 + 5 * Math.sin(t * 0.8 + i * 7);
      if (Math.sin(t * 2 + i) > 0.2) {
        px(x - 1, y - 1, "#ffdd641f", 3, 3);
        px(x, y, "#fff1a1");
      }
    }
  }
  function avanzar(ahora: number) {
    if (!previo || ahora - previo >= 48) {
      if (previo) tiempo += Math.min(100, ahora - previo) / 1000;
      previo = ahora;
      pintar(tiempo);
    }
    cuadro = requestAnimationFrame(avanzar);
  }
  function actualizar() {
    cancelAnimationFrame(cuadro);
    previo = 0;
    boton.hidden = reducir.matches;
    boton.textContent = pausa ? "▶ Animar paisaje" : "Ⅱ Pausar paisaje";
    if (reducir.matches) ctx!.drawImage(fondo, 0, 0);
    else if (!pausa && visible && !document.hidden) cuadro = requestAnimationFrame(avanzar);
  }
  boton.onclick = () => { pausa = !pausa; actualizar(); };
  new IntersectionObserver(([entrada]) => { visible = entrada.isIntersecting; actualizar(); }).observe(lienzo);
  document.addEventListener("visibilitychange", actualizar);
  reducir.addEventListener("change", actualizar);
  actualizar();

  const robot = document.querySelector<HTMLElement>("#robot");
  const consejo = document.querySelector<HTMLElement>("#bocadillo");
  if (!robot || !consejo) return;
  new MutationObserver(() => {
    if (reducir.matches || consejo.hidden) return;
    robot.animate({ rotate: ["0deg", "-10deg", "8deg", "0deg"], scale: [1, 1.1, 1.04, 1] }, { duration: 450, easing: "ease-out" });
    consejo.animate({ opacity: [0, 1], translate: ["0 8px", "0 0"] }, { duration: 190 });
  }).observe(consejo, { attributes: true, attributeFilter: ["hidden"] });
  const lista = document.querySelector("#items");
  if (lista) new MutationObserver(() => {
    if (reducir.matches) return;
    Array.from(lista.children).forEach((fila, i) => fila.animate(
      { opacity: [0, 1], translate: ["-12px 0", "0 0"] },
      { duration: 240, delay: 85 * i, easing: "ease-out", fill: "backwards" }
    ));
  }).observe(lista, { childList: true });
}
