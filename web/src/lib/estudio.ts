export interface Objetivo {
  tarea: string;
  fecha: string;
  minutos: number;
  dificultad: number;
}
export function planificar(hoy: string, objetivos: Objetivo[], capacidad: number) {
  const pendientes = objetivos.map((o) => ({ ...o, falta: o.minutos }));
  const bloques: { dia: string; tarea: string; minutos: number }[] = [];
  for (let i = 0; i < 120; i++) {
    const dia = new Date(Date.parse(hoy) + i * 86400000).toISOString().slice(0, 10);
    let libre = capacidad;
    // Primero el vencimiento más cercano, después la tarea de mayor dificultad.
    const activos = pendientes
      .filter((o) => o.fecha > dia && o.falta > 0)
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || b.dificultad - a.dificultad);
    if (!activos.length) break;
    for (const o of activos) {
      if (!libre) break;
      const minutos = Math.min(libre, o.falta);
      bloques.push({ dia, tarea: o.tarea, minutos });
      o.falta -= minutos;
      libre -= minutos;
    }
  }
  return {
    bloques,
    horizonteDias: 120,
    sinTiempo: pendientes.filter((o) => o.falta).map(({ tarea, falta }) => ({ tarea, falta })),
  };
}

export function calcular(componentes: { peso: number; nota?: number }[], objetivo: number) {
  const total = componentes.reduce((s, c) => s + c.peso, 0);
  if (Math.abs(total - 100) > 0.00001) throw new Error("Los pesos deben sumar 100 %.");
  const ganados = componentes.reduce((s, c) => s + (c.peso * (c.nota ?? 0)) / 100, 0);
  const pendiente = componentes.reduce((s, c) => s + (c.nota === undefined ? c.peso : 0), 0);
  const necesaria = pendiente
    ? Math.max(0, Math.ceil(((objetivo - ganados) * 10000) / pendiente - 1e-8) / 100)
    : null;
  return {
    puntos: +ganados.toFixed(4),
    porcentajePendiente: +pendiente.toFixed(4),
    mediaNecesaria: necesaria,
    estado:
      ganados + 1e-8 >= objetivo
        ? "objetivo cubierto"
        : necesaria === null || necesaria > 10
          ? "no alcanzable"
          : "alcanzable",
    aviso: "Estimación sobre 10. Comprueba los mínimos de cada prueba y las reglas de evaluación.",
  };
}
