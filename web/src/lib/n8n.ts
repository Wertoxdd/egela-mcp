import { fmtDateTime } from "./tools.ts";
import { redact } from "./redact.ts";
import { htmlToText, shorten } from "./text.ts";

type Evento = {id?: unknown; timesort?: unknown; name?:unknown; course?:{fullname?:unknown}};
const texto = (s:unknown) => shorten(redact(htmlToText(String(s??"").replace(/https?:\/\/\S+/gi,"[enlace]"))).replace(/\s+/g," ").trim(),120);

export function calendarioN8n(datos:Evento[], ahora:number) {
  const vistos=new Set<number>();
  let parcial=datos.length>=50;
  const eventos=[];
  for(const e of datos){
    const ts=Number(e?.timesort),id=Number(e?.id);
    if(!Number.isSafeInteger(ts)||!Number.isSafeInteger(id)||id<1){parcial=true;continue;}
    if(ts<ahora||ts>ahora+14*86400||vistos.has(id))continue;
    vistos.add(id);
    eventos.push({id:"moodle-"+id,fecha:fmtDateTime(ts),instante:new Date(ts*1000).toISOString(),
      titulo:texto(e.name)||"Actividad",asignatura:texto(e.course?.fullname)||"Sin asignatura"});
  }
  eventos.sort((a,b)=>a.instante.localeCompare(b.instante));
  return {version:1,zona:"Europe/Madrid",desde:fmtDateTime(ahora),dias:14,parcial,eventos:eventos.slice(0,50)};
}

export const resumen = `const d = $input.first().json;
if(d.version !== 1 || !Array.isArray(d.eventos) || typeof d.desde !== 'string') throw new Error('Respuesta de agenda no válida');
const dia = s => Date.parse(s.slice(0,10)+'T00:00:00Z') / 86400000;
const actividades = d.eventos.map(e => {
  const dias = dia(e.fecha) - dia(d.desde);
  const etiqueta = dias === 0 ? 'Hoy' : dias === 1 ? 'Mañana' : e.fecha.slice(8,10)+'/'+e.fecha.slice(5,7);
  return {...e,dias,linea:etiqueta+' '+e.fecha.slice(11,16)+' · '+e.asignatura+' · '+e.titulo};
});
const cerca = actividades.filter(e => e.dias <= 1);
const lineas = [d.demo ? 'DEMO · Agenda ficticia' : 'eGela · Próximos 14 días', 'Hora de Madrid'];
if(!actividades.length) lineas.push('Sin actividades pendientes en el calendario consultado.');
else lineas.push(...actividades.map(e=>e.linea));
if(d.parcial) lineas.push('Revisión parcial. Comprueba el calendario de eGela.');
return [{json:{resumen:lineas.join('\\n'),total:actividades.length,hoyYManana:cerca.length,parcial:d.parcial,actividades}}];`;

export function plantilla(demo:boolean,base:string) {
 const manual={id:"ccac52a9-4999-4666-ab6a-fdc4871301a0",name:"Probar ahora",type:"n8n-nodes-base.manualTrigger",typeVersion:1,position:[0,0],parameters:{}};
 const reloj={id:"4a825c1f-6d3c-4a2e-a873-bffbdf991836",name:"Cada día a las 08 h",type:"n8n-nodes-base.scheduleTrigger",typeVersion:1.2,position:[0,185],parameters:{rule:{interval:[{field:"days",daysInterval:1,triggerAtHour:8,triggerAtMinute:0}]}}};
 const datos={...calendarioN8n([
   {id:1,timesort:Date.parse("2027-03-01T14:00Z")/1000,name:"Guion de presentación",course:{fullname:"Seminario"}},
   {id:2,timesort:Date.parse("2027-03-02T09:30Z")/1000,name:"Comentario de texto",course:{fullname:"Taller"}},
   {id:3,timesort:Date.parse("2027-03-05T11:00Z")/1000,name:"Entrega en grupo",course:{fullname:"Proyecto"}}
 ],Date.parse("2027-03-01T07:00Z")/1000),demo:true};
 const origen=demo?{id:"817c8235-5520-4ee2-8e21-bdbb2b15f70b",name:"Ejemplo sin conexión",type:"n8n-nodes-base.code",typeVersion:2,position:[270,0],parameters:{jsCode:"return [{json:"+JSON.stringify(datos)+"}];"}}:
 {id:"fea4243b-7ecb-4ce0-89a8-74557dd702cf",name:"Leer calendario de eGela",type:"n8n-nodes-base.httpRequest",typeVersion:4.2,position:[270,80],parameters:{method:"GET",url:base+"/agenda-n8n",authentication:"genericCredentialType",genericAuthType:"httpHeaderAuth",options:{timeout:40000,redirect:{redirect:{followRedirects:false}}}}};
 const salida={id:"ed1da30c-24a4-4dcf-aa98-e7d7e75a5fbf",name:"Preparar resumen",type:"n8n-nodes-base.code",typeVersion:2,position:[540,demo?0:80],parameters:{jsCode:resumen}};
 const inicio=demo?[manual]:[manual,reloj];
 const conectar=(n:string)=>({main:[[{node:n,type:"main",index:0}]]});
 return {name:"eGela Connect · "+(demo?"Demostración sin conexión":"Agenda diaria"),active:false,nodes:[...inicio,origen,salida],
 connections:{...Object.fromEntries(inicio.map(n=>[n.name,conectar(origen.name)])),[origen.name]:conectar(salida.name)},
 settings:{executionOrder:"v1",timezone:"Europe/Madrid",saveDataSuccessExecution:"none",saveDataErrorExecution:"none",saveManualExecutions:false,saveExecutionProgress:false}};
}
