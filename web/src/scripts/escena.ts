// Escena pixel art del campus de Leioa al atardecer (480 × 216, se escala con image-rendering: pixelated).
// Se dibuja una vez. El sirimiri es opcional y va en una segunda capa.

const W = 480;
const H = 216;

type Ctx = CanvasRenderingContext2D;

function rng(seed: number) {
  let s = seed;
  return (n: number) => Math.floor(((s = (s * 16807) % 2147483647) / 2147483647) * n);
}

export function dibujarCampus(canvas: HTMLCanvasElement): void {
  const c = canvas.getContext("2d");
  if (!c) return;
  const r = rng(41);
  const px = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(Math.floor(x), Math.floor(y), w, h);
  };

  // Cielo: bandas de violeta a naranja.
  const cielo = ["#151735", "#1f2250", "#2c2f6b", "#3f3f85", "#59509b", "#7a5aa6", "#a564a6", "#d4769d", "#f2898f", "#ffa483", "#ffbf86"];
  for (let y = 0; y < H; y++) px(0, y, W, 1, cielo[Math.min(10, Math.floor(y / 12))]);

  // Estrellas arriba.
  for (let i = 0; i < 120; i++) {
    const x = r(W), y = r(60);
    px(x, y, 1, 1, "#fff4db");
    if (i % 13 === 0) {
      px(x - 2, y, 5, 1, "#ffe3c4");
      px(x, y - 2, 1, 5, "#fff0c9");
    }
  }

  // Sol bajo, medio tapado por nubes (Bizkaia).
  for (const rad of [40, 31, 24, 19]) {
    for (let t = -rad; t <= rad; t++) {
      const w = Math.round(Math.sqrt(rad * rad - t * t));
      px(330 - w, 112 + t, w * 2, 1, rad === 19 ? "#fff1b1" : "#ffdc8922");
    }
  }

  // Nubes en capas.
  const nube = (x: number, y: number, w: number, color: string, luz: string) => {
    for (let i = 0; i < w; i += 2) {
      const h = 3 + Math.round(3 * Math.sin((i / w) * Math.PI)) + r(2);
      px(x + i, y - h, 2, h, color);
      px(x + i, y - h, 2, 1, luz);
    }
  };
  for (let i = 0; i < 9; i++) nube(r(W) - 20, 50 + r(40), 30 + r(50), "#9d6aa8", "#e59aa6");
  for (let i = 0; i < 6; i++) nube(r(W) - 20, 92 + r(16), 40 + r(40), "#c97a98", "#ffb48f");

  // Montes: tres capas, la última ya verde.
  const capas: [number, string][] = [
    [118, "#7d5590"],
    [134, "#4c4278"],
    [148, "#2c3a5c"],
  ];
  capas.forEach(([base, color], k) => {
    let ruido = 0;
    for (let x = 0; x < W; x++) {
      ruido = ruido * 0.9 + r(3) - 1;
      const y = Math.floor(base + ruido + 8 * Math.sin(x / (22 + k * 6) + k) + 5 * Math.cos(x / 9 + k));
      px(x, y, 1, H - y, color);
    }
  });

  // Hierba del campus.
  px(0, 166, W, 50, "#24413f");
  for (let i = 0; i < 500; i++) px(r(W), 166 + r(50), 2 + r(6), 1, r(2) ? "#2f5249" : "#1c3536");

  // Edificio: bloque con ventanas en rejilla.
  const ventanas = (x: number, y: number, w: number, h: number, pasoX: number, pasoY: number, encendida: number) => {
    for (let vx = x + 3; vx < x + w - 3; vx += pasoX) {
      for (let vy = y + 4; vy < y + h - 3; vy += pasoY) {
        px(vx, vy, 2, 3, r(10) < encendida ? "#ffd98c" : "#3b3460");
      }
    }
  };
  const bloque = (x: number, y: number, w: number, h: number, fachada: string, sombra: string, techo: string) => {
    px(x, y, w, h, fachada);
    px(x + w - 4, y, 4, h, sombra);
    px(x - 1, y - 2, w + 2, 2, techo);
  };

  // Biblioteca: el bloque grande con rejilla regular.
  bloque(318, 118, 54, 48, "#4a3d6d", "#2c2650", "#1b1838");
  ventanas(318, 118, 54, 48, 5, 7, 7);
  px(336, 152, 14, 14, "#2a2148");
  px(338, 154, 10, 12, "#ffcf7c");

  // Aulario: largo y bajo, con banda de ventanas.
  bloque(376, 138, 96, 28, "#40375f", "#272247", "#1b1838");
  for (let x = 380; x < 466; x += 4) px(x, 146, 3, 4, r(10) < 6 ? "#ffd98c" : "#3b3460");
  for (let x = 380; x < 466; x += 4) px(x, 155, 3, 4, r(10) < 4 ? "#ffd98c" : "#3b3460");

  // Facultad alta detrás, con antena.
  bloque(286, 104, 26, 62, "#3a3260", "#241f45", "#1b1838");
  ventanas(286, 104, 26, 62, 5, 8, 5);
  px(298, 92, 1, 12, "#1b1838");
  px(297, 92, 3, 1, "#ff7f66");

  // Marquesina del metro: cubierta curva de cristal con nervios.
  const mx = 236, my = 166, mw = 34, mh = 16;
  for (let i = 0; i <= mw; i++) {
    const h = Math.round(mh * Math.sqrt(1 - Math.pow(1 - i / mw, 2)));
    px(mx + i, my - h, 1, h, "#9fd8ff3a");
    px(mx + i, my - h, 1, 1, "#d8f2ff");
    if (i % 4 === 0) px(mx + i, my - h, 1, h, "#bfe6ffaa");
  }
  px(mx + mw - 2, my - 14, 2, 14, "#2a2a52");
  px(mx + 6, my - 4, mw - 10, 3, "#ffe6a6");

  // Camino y farolas.
  for (let x = 228; x < W; x++) px(x, 170 + Math.round(Math.sin(x / 40) * 2), 1, 4, "#5b5480");
  for (const fx of [262, 300, 360, 420, 468]) {
    px(fx, 154, 1, 15, "#1b1838");
    px(fx - 1, 153, 3, 2, "#ffe7a0");
    px(fx - 4, 158, 9, 1, "#ffe7a018");
  }

  // Alumnos de camino a clase.
  const persona = (x: number, color: string) => {
    px(x, 164, 2, 2, "#f3c6a5");
    px(x, 166, 2, 4, color);
    px(x, 170, 1, 2, "#1b1838");
    px(x + 1, 170, 1, 2, "#1b1838");
  };
  persona(276, "#ffb06b");
  persona(281, "#6fc9b4");
  persona(344, "#e982a4");
  persona(402, "#a99bff");

  // Árboles.
  const arbol = (x: number, base: number, alto: number, color: string, luz: string) => {
    px(x, base - 4, 2, 4, "#231b33");
    for (let i = 0; i < alto; i += 2) {
      const w = Math.max(2, Math.floor(alto / 2 - Math.abs(i - alto / 2) / 1.3));
      px(x + 1 - w, base - 4 - alto + i, w * 2, 2, color);
      px(x + 1 - w, base - 4 - alto + i, Math.ceil(w / 2), 2, luz);
    }
  };
  for (const x of [222, 230, 278, 314, 374, 474]) arbol(x, 168, 12 + r(10), "#1f3a3a", "#3d6155");
  for (const x of [8, 26, 52, 452]) arbol(x, 214, 40 + r(20), "#101a2c", "#18283a");

  // Primer plano: hierba y flores.
  for (let x = 0; x < W; x += 2) {
    const y = 198 + Math.round(Math.sin(x * 0.03) * 7) + r(3);
    px(x, y, 2, H - y, "#101329");
    px(x, y, 2, 2, "#3f7a72");
    px(x, y + 2, 2, r(5), "#244457");
    if (r(7) === 0) {
      px(x, y - 4, 1, 5, "#4f8476");
      px(x - 1, y - 5, 3, 2, r(2) ? "#ffc776" : "#fa849c");
    }
  }
}

/** Sirimiri: lluvia fina en una capa aparte. Devuelve una función para pararlo. */
export function sirimiri(canvas: HTMLCanvasElement): () => void {
  const c = canvas.getContext("2d");
  if (!c) return () => {};
  const r = rng(7);
  const gotas = Array.from({ length: 220 }, () => ({ x: r(W), y: r(H), v: 1.5 + r(3) / 2, l: 3 + r(4) }));
  let id = 0;
  const paso = () => {
    c.clearRect(0, 0, W, H);
    c.fillStyle = "#dfe6ffb8";
    for (const g of gotas) {
      g.y += g.v;
      g.x -= g.v * 0.35;
      if (g.y > H) {
        g.y = -4;
        g.x = r(W + 40);
      }
      c.fillRect(Math.floor(g.x), Math.floor(g.y), 1, g.l);
    }
    id = requestAnimationFrame(paso);
  };
  id = requestAnimationFrame(paso);
  return () => {
    cancelAnimationFrame(id);
    c.clearRect(0, 0, W, H);
  };
}
