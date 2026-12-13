import { createHash } from "node:crypto";
import { fmtDateTime } from "./tools.ts";
import type { Coincidencia } from "./plazos.ts";

// Si la hora local se repite o no existe por el cambio horario, se pide revisarla.
export function instanteMadrid(date:string,time:string){
  if(!time)return "";
  const pared=Date.parse(date+"T"+time+":00Z");
  const opciones=[1,2].map(h=>pared-h*3600000)
    .filter(t=>Number.isFinite(t)&&fmtDateTime(t/1000)===date+" "+time);
  return opciones.length===1?new Date(opciones[0]).toISOString():"";
}

export function candidatos(hits:Coincidencia[]){
  return hits.map(h=>{
    const instante=instanteMadrid(h.date,h.time);
    const id="pdf-"+createHash("sha256").update(JSON.stringify([h.curso,h.fuente,h.kind,h.date,h.time,h.excerpt])).digest("hex").slice(0,20);
    return {id,asignatura:h.asignatura,titulo:h.kind,fecha:h.date+(instante?" "+h.time:""),instante,
      fuente:h.fuente,cita:h.excerpt,inferido:h.inferred,horaAmbigua:!!h.time&&!instante};
  }).sort((a,b)=>a.fecha.localeCompare(b.fecha)).slice(0,12);
}
