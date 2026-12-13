import type { Jornada } from "./plan.ts";
export const clave="egela-connect.perfiles.v1";
export const duraciones=[0,30,60,90,120,150,180,240,300,360];
export type Franja=Omit<Jornada,"dia">;
export type Perfil={nombre:string;horario:Franja[];filtro:string;inicio:"manual"|"demo";bloques:number;examen:number};
export type Preferencias={activo:string;perfiles:Perfil[]};
const indice=(dia:string)=>new Date(dia+"T12:00Z").getUTCDay();

export function semana(jornadas:Jornada[]){
  const dias:Franja[]=[];
  for(const j of jornadas)dias[indice(j.dia)]={hora:j.hora,minutos:j.minutos};
  if(dias.length!==7||Object.keys(dias).length!==7)throw Error("Faltan días");
  return dias;
}
export function aplicar(dias:string[],horario:Franja[]){
  return dias.map(dia=>({dia,...horario[indice(dia)]}));
}
function validar(p:Perfil):Perfil{
  const nombre=p.nombre.trim();
  if(!nombre||nombre.length>32||!["manual","demo"].includes(p.inicio)||
    !["hitos","semana","todo"].includes(p.filtro)||
    ![p.bloques,p.examen].every(n=>Number.isInteger(n)&&n>=1&&n<=12)||
    !Array.isArray(p.horario)||p.horario.length!==7)throw Error("Perfil no válido");
  const horario=p.horario.map(({hora,minutos})=>{
    if(typeof hora!=="string"||!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)||!duraciones.includes(minutos))
      throw Error("Revisa el horario");
    return {hora,minutos};
  });
  return {nombre,horario,filtro:p.filtro,inicio:p.inicio,bloques:p.bloques,examen:p.examen};
}
export function leer(raw:string|null):Preferencias{
  if(!raw)return {activo:"",perfiles:[]};
  const data=JSON.parse(raw);
  if(!Array.isArray(data.perfiles)||data.perfiles.length>8)throw Error("Datos dañados");
  const perfiles:Perfil[]=data.perfiles.map(validar);
  return {activo:perfiles.some(p=>p.nombre===data.activo)?data.activo:"",perfiles};
}
export function guardar(datos:Preferencias,p:Perfil):Preferencias{
  const limpio=validar(p);
  const perfiles=datos.perfiles.filter(x=>x.nombre!==limpio.nombre);
  if(perfiles.length>=8)throw Error("Ya tienes ocho perfiles. Borra uno para crear otro.");
  return {activo:limpio.nombre,perfiles:[...perfiles,limpio]};
}
export function quitar(datos:Preferencias,nombre:string):Preferencias{
  return {activo:datos.activo===nombre?"":datos.activo,perfiles:datos.perfiles.filter(x=>x.nombre!==nombre)};
}
