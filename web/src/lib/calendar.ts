import { plantilla } from "./n8n.ts";

// Código que ejecutan los nodos de n8n, sin dependencias externas.
export const preparar = String.raw`const d = $input.first().json;
const {calendario, escribir} = $('Destino').first().json;
if (!/^[a-zA-Z0-9_-]+@group\.calendar\.google\.com$/.test(calendario))
  throw new Error('En Destino indica el ID de un calendario secundario de Google exclusivo para esta cuenta.');
if (d.version !== 1 || d.parcial !== false || !Array.isArray(d.eventos) || d.eventos.length > 50)
  throw new Error('Agenda incompleta. Revisa eGela antes de continuar.');
const vistos = new Set();
const salida = [];
for (const e of d.eventos) {
  const ms = Date.parse(e.instante);
  if (!/^moodle-[1-9]\d*$/.test(e.id) || !Number.isFinite(ms) || new Date(ms).toISOString() !== e.instante ||
      typeof e.titulo !== 'string' || typeof e.asignatura !== 'string') throw new Error('Actividad no válida');
  if (vistos.has(e.id)) continue;
  vistos.add(e.id);
  const id = 'egela' + e.id.slice(7);
  const fecha = t => ({dateTime:new Date(t).toISOString(), timeZone:'Europe/Madrid'});
  const campos = {summary:e.asignatura+' · '+e.titulo, start:fecha(ms), end:fecha(ms+60000)};
  salida.push({json:{id, calendario, escribir:escribir === true, campos}, pairedItem:{item:0}});
}
return salida;`;

export const comparar = `const e = $('Preparar actividades').item.json;
const {statusCode, body:b} = $json;
const {id, calendario, campos} = e;
const resultado = {id, calendario, titulo:campos.summary, fecha:campos.start.dateTime, aplicar:false};
if (statusCode === 404) {
  return {json:{...resultado, accion:'Crear', aplicar:e.escribir, metodo:'POST',
    cuerpo:{id, ...campos, transparency:'transparent', extendedProperties:{private:{egelaConnect:id}}}}};
}
if (statusCode === 410) return {json:{...resultado, accion:'Omitir evento eliminado'}};
if (statusCode !== 200 || b?.id !== id) throw new Error('Comprueba el calendario y los permisos de Google. HTTP '+statusCode);
if (b.extendedProperties?.private?.egelaConnect !== id || b.status === 'cancelled' || b.attendees?.length ||
    b.attendeesOmitted || b.recurrence || b.recurringEventId || !b.etag)
  return {json:{...resultado, accion:'Omitir evento protegido'}};
const cuerpo = {};
if (b.summary !== campos.summary) cuerpo.summary = campos.summary;
if (['start','end'].some(k => Date.parse(b[k]?.dateTime) !== Date.parse(campos[k].dateTime))) {
  cuerpo.start = campos.start;
  cuerpo.end = campos.end;
}
if (!Object.keys(cuerpo).length) return {json:{...resultado, accion:'Sin cambios'}};
return {json:{...resultado, accion:'Actualizar', aplicar:e.escribir, metodo:'PATCH', etag:b.etag, cuerpo}};`;

export function plantillaCalendar(base:string) {
  const {nodes:[manual,reloj,origen],settings}=plantilla(false,base);
  const uid=(i:number)=>"cb70d824-fb41-4a80-9862-"+String(i).padStart(12,"0");
  const nodo=(i:number,name:string,type:string,typeVersion:number,parameters:object,y=80)=>({
    id:uid(i),name,type:"n8n-nodes-base."+type,typeVersion,parameters,position:[240*i,y]
  });
  const destino=nodo(1,"Destino","set",3.4,{assignments:{assignments:[
    {id:uid(10),name:"calendario",type:"string",value:""},
    {id:uid(11),name:"escribir",type:"boolean",value:false}
  ]},options:{}});
  const google={authentication:"predefinedCredentialType",nodeCredentialType:"googleCalendarOAuth2Api"};
  const url="=https://www.googleapis.com/calendar/v3/calendars/{{ encodeURIComponent($json.calendario) }}/events";
  const options={timeout:30000,redirect:{redirect:{followRedirects:false}}};
  const pasos=[destino,{...origen,position:[480,80]},
    nodo(3,"Preparar actividades","code",2,{jsCode:preparar}),
    nodo(4,"Consultar Google","httpRequest",4.2,{...google,method:"GET",url:url+"/{{ $json.id }}",
      options:{...options,response:{response:{fullResponse:true,neverError:true,responseFormat:"json"}}}}),
    nodo(5,"Comparar","code",2,{mode:"runOnceForEachItem",jsCode:comparar}),
    nodo(6,"¿Aplicar cambios?","if",2.2,{conditions:{
      options:{caseSensitive:true,leftValue:"",typeValidation:"strict",version:2},
      conditions:[{id:uid(12),leftValue:"={{ $json.aplicar }}",rightValue:"",operator:{type:"boolean",operation:"true",singleValue:true}}],
      combinator:"and"},options:{}})
  ];
  const aplicar=nodo(7,"Guardar en Google","httpRequest",4.2,{...google,method:"={{ $json.metodo }}",
    url:url+"{{ $json.metodo === 'PATCH' ? '/' + $json.id : '' }}",
    sendHeaders:true,specifyHeaders:"json",jsonHeaders:"={{ JSON.stringify($json.metodo === 'PATCH' ? {'If-Match': $json.etag} : {}) }}",
    sendBody:true,contentType:"json",specifyBody:"json",jsonBody:"={{ JSON.stringify($json.cuerpo) }}",options},-20);
  const omitir=nodo(8,"Sin escritura","noOp",1,{},210);
  omitir.position[0]=aplicar.position[0];
  const hacia=(node:string)=>[{node,type:"main",index:0}];
  const connections=Object.fromEntries([manual,reloj,...pasos].map((n,i)=>[n.name,{
    main:i===pasos.length+1?[hacia(aplicar.name),hacia(omitir.name)]:[hacia(pasos[Math.max(0,i-1)].name)]
  }]));
  return {name:"eGela Connect · Google Calendar",active:false,settings,nodes:[manual,reloj,...pasos,aplicar,omitir],connections};
}
