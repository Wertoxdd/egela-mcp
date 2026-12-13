import type { APIRoute } from "astro";
import { COOKIE_SESSION, ipAllowed, json, loadEgelaToken, oauthDeps, sameOrigin } from "../lib/server.ts";
import { EgelaAuthError, EgelaClient } from "../lib/egela.ts";
import { fmtDateTime } from "../lib/tools.ts";
import { extract } from "../lib/extract.ts";
import { explorar, rank, type Revision } from "../lib/plazos.ts";
import { candidatos } from "../lib/candidatos.ts";
import { redact } from "../lib/redact.ts";

export const POST:APIRoute=async({request,cookies})=>{
  if(!sameOrigin(request)||!request.headers.get("content-type")?.startsWith("application/json"))
    return json({error:"Origen no permitido."},403);
  const acceso=()=>json({error:"Renueva tu conexión en Mis datos."},401);
  const sesion=cookies.get(COOKIE_SESSION)?.value;
  if(!sesion)return acceso();
  const body=await request.json().catch(()=>null);
  const invalido=()=>json({error:"Elige una asignatura o un documento disponible."},400);
  if(!body||!["cursos","archivos","revisar"].includes(body.accion)||
     typeof body.curso!=="string"||!/^(\d{1,12})?$/.test(body.curso)||
     typeof body.archivo!=="string"||!/^(\d+:\d+:\d+)?$/.test(body.archivo)||
     (body.archivo&&!body.curso))return invalido();
  const pausa=()=>json({error:"Espera un minuto antes de volver a consultar."},429);
  if(!await ipAllowed(request,"plazos-ip",90,60))return pausa();
  const db=oauthDeps().db;
  const usuario=await db.verifySession(sesion);
  if(!usuario)return acceso();
  if(!await db.rateHit("plazos-web:"+usuario,12,60))return pausa();
  const link=await loadEgelaToken(usuario);
  if(!link)return acceso();
  const fin=Date.now()+38000;
  const cliente=new EgelaClient(link.token,fetch,AbortSignal.timeout(38000));
  try{
    const ahora=Math.floor(Date.now()/1000);
    const cursos=(await cliente.courses()).filter(c=>!c.hidden&&(!c.enddate||c.enddate+60*86400>=ahora));
    if(body.accion==="cursos")return json({cursos:cursos.map(c=>({id:String(c.id),nombre:redact(c.fullname)}))});
    const elegidos=cursos.filter(c=>!body.curso||String(c.id)===body.curso);
    if(!elegidos.length)return invalido();
    if(body.accion==="archivos"||body.archivo){
      if(!body.curso)return invalido();
      const lista=(await cliente.files(elegidos[0])).filter(f=>/\.(pdf|docx|txt|html?)$/i.test(f.filename))
        .sort((a,b)=>rank(b)-rank(a)||b.timemodified-a.timemodified);
      if(body.accion==="archivos")return json({archivos:lista.map(f=>({id:f.id,nombre:redact(f.filename+" · "+f.section),grande:f.size>4194304}))});
      if(!lista.some(f=>f.id===body.archivo&&f.size<=4194304))return invalido();
    }
    const desde=fmtDateTime(ahora),hasta=fmtDateTime(ahora+14*86400);
    const revision:Revision={resultados:[],documento:body.archivo};
    await explorar(cliente,elegidos,
      (data,name,a,b)=>extract(data,name,a,b,Math.max(1,Math.min(12000,fin-Date.now()))),
      ()=>db.rateHit("plazos-doc:"+usuario,12,60),
      desde.slice(0,10),hasta.slice(0,10),desde.slice(11),hasta.slice(11),revision);
    return json({cobertura:revision.cobertura,resultados:candidatos(revision.resultados)});
  }catch(e){
    if(e instanceof EgelaAuthError)return acceso();
    return json({error:"No se pudo completar la revisión. Prueba con un solo documento."},502);
  }
};
