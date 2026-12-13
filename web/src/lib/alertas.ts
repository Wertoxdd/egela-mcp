import { plantilla } from "./n8n.ts";

export const detectar = String.raw`const d=$input.first().json;
const memoria=$getWorkflowStaticData('node');
if(d.version!==1 || d.parcial!==false || !Array.isArray(d.eventos) || d.eventos.length>50)
  throw new Error('Agenda parcial o no válida. Se conserva la última revisión completa.');
const dia=s=>Date.parse(s.slice(0,10)+'T00:00:00Z')/86400000;
const hoy=dia(d.desde);
if(!Number.isFinite(hoy))throw new Error('Fecha de revisión no válida');
const actual={};
const avisos=[];
for(const e of d.eventos){
  const dias=dia(e.fecha)-hoy;
  if(!/^moodle-[1-9]\d*$/.test(e.id)||!Number.isInteger(dias)||dias<0||dias>14||!Number.isFinite(Date.parse(e.instante)))
    throw new Error('Actividad no válida');
  if(actual[e.id])continue;
  const previo=memoria.plazos?.[e.id];
  const hito=[0,1,3,7].includes(dias);
  let motivo='';
  if(previo && previo.instante!==e.instante)motivo='Cambio de fecha';
  else if(!previo && memoria.plazos)motivo='Nuevo en la agenda';
  else if(hito && previo?.dias!==dias)motivo='Recordatorio';
  actual[e.id]={instante:e.instante,dias};
  if(motivo)avisos.push({motivo,fecha:e.fecha,dias,antes:motivo==='Cambio de fecha'?previo.instante:null});
}
memoria.plazos=actual;
if(!avisos.length)return [];
const mensaje=['eGela · Hora de Madrid',...avisos.map(a=>a.motivo+' · '+a.fecha)].join('\n');
return [{json:{mensaje,avisos,total:avisos.length}}];`;

export function plantillaAlertas(base:string){
  const flujo=plantilla(false,base);
  const nombre="Detectar cambios";
  const origen=flujo.nodes[2].name;
  const nodes=flujo.nodes.map((n,i)=>i===3?{...n,name:nombre,parameters:{jsCode:detectar}}:n);
  return {...flujo,name:"eGela Connect · Avisos inteligentes",nodes,connections:{
    ...flujo.connections,[origen]:{main:[[{node:nombre,type:"main",index:0}]]}
  }};
}
