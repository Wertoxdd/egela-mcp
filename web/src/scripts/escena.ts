// La escena de San Mamés y el sirimiri usan dos lienzos de 480 × 216.
export { valley as dibujarCampus } from "./valley.ts";

const W = 480;
const H = 216;

function rng(seed: number) {
  let s = seed;
  return (n: number) => Math.floor(((s = (s * 16807) % 2147483647) / 2147483647) * n);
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
