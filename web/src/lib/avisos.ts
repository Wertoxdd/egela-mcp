import type { calendarioN8n } from "./n8n.ts";
export type Agenda = ReturnType<typeof calendarioN8n>;
export type Filtro = "hitos" | "semana" | "todo";
const dia=(s:string)=>Date.parse(s.slice(0,10)+"T00:00:00Z")/86400000;

export function seleccionar(datos:Agenda,filtro:Filtro){
  const vistos=new Set<string>();
  return datos.eventos.map(e=>({...e,dias:dia(e.fecha)-dia(datos.desde)})).filter(e=>{
    if(vistos.has(e.id)||!(e.dias>=0 && e.dias<=14))return false;
    vistos.add(e.id);
    return filtro==="todo" || (filtro==="semana"?e.dias<=7:[0,1,3,7].includes(e.dias));
  }).sort((a,b)=>a.fecha.localeCompare(b.fecha));
}

export function mensaje(lista:ReturnType<typeof seleccionar>,detalles:boolean,parcial:boolean,demo:boolean){
  if(!lista.length)return "";
  const lineas=[(demo?"[Ejemplo] ":"")+"Agenda de eGela · Hora de Madrid"];
  for(const e of lista){
    const fecha=e.fecha.slice(8,10)+"/"+e.fecha.slice(5,7)+" "+(e.fecha.slice(11,16)||"sin hora");
    const cuando=e.dias===0?"Hoy":e.dias===1?"Mañana":"En "+e.dias+" días";
    lineas.push(cuando+" ("+fecha+")"+(detalles?" · "+e.asignatura+" — "+e.titulo:""));
  }
  if(parcial)lineas.push("Agenda parcial. Comprueba eGela.");
  return lineas.join("\n");
}

export const ejemplo:Agenda={
  version:1,zona:"Europe/Madrid",dias:14,parcial:false,desde:"2027-03-01 08:00",
  eventos:[
    ["01","14","Seminario","Entregar el guion"],
    ["02","09","Taller","Subir el boceto"],
    ["04","11","Proyecto","Presentar el informe"],
    ["06","10","Laboratorio","Enviar resultados"],
    ["08","16","Taller","Entregar el portfolio"]
  ].map(([d,h,asignatura,titulo],i)=>({id:"demo-"+i,asignatura,titulo,
    fecha:"2027-03-"+d+" "+String(Number(h)+1).padStart(2,"0")+":00",
    instante:"2027-03-"+d+"T"+h+":00:00.000Z"}))
};
