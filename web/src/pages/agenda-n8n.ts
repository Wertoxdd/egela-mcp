import type { APIRoute } from "astro";
import { COOKIE_SESSION, ipAllowed, json, loadEgelaToken, oauthDeps, sameOrigin } from "../lib/server.ts";
import { baseUrl } from "../lib/config.ts";
import { EgelaAuthError, EgelaClient } from "../lib/egela.ts";
import { calendarioN8n, plantilla } from "../lib/n8n.ts";
import { plantillaAlertas } from "../lib/alertas.ts";
import { plantillaCalendar } from "../lib/calendar.ts";

export const GET: APIRoute = async ({request,url})=>{
 const modelo=url.searchParams.get("plantilla");
 if(modelo==="alertas")return json(plantillaAlertas(baseUrl()),200,{"content-disposition":'attachment; filename="egela-avisos.json"'});
 if(modelo==="calendar")return json(plantillaCalendar(baseUrl()),200,{"content-disposition":'attachment; filename="egela-google-calendar.json"'});
 if(modelo==="demo"||modelo==="agenda"){
   return json(plantilla(modelo==="demo",baseUrl()),200,{"content-disposition":'attachment; filename="egela-'+modelo+'.json"'});
 }
 const error=()=>json({error:"Clave no válida o conexión caducada. Revisa eGela Connect."},401);
 const key=/^Bearer (agenda_[A-Za-z0-9_-]{43})$/.exec(request.headers.get("authorization")??"")?.[1];
 if(!key)return error();
 if(!await ipAllowed(request,"agenda-ip",120,60))return json({error:"Demasiadas consultas"},429);
 const db=oauthDeps().db;
 const user=await db.verifyAgendaKey(key);
 if(!user)return error();
 return consultar(user);
};

async function consultar(user:string){
 const db=oauthDeps().db;
 const error=()=>json({error:"Renueva tu conexión en Mis datos."},401);
 if(!await db.rateHit("agenda:"+user,6,60))return json({error:"Espera un minuto."},429);
 const link=await loadEgelaToken(user);
 if(!link)return error();
 const now=Math.floor(Date.now()/1000);
 try {
   const events=await new EgelaClient(link.token).actionEvents(now,now+14*86400);
   return json(calendarioN8n(events,now));
 }catch(e){
   if(e instanceof EgelaAuthError)return error();
   return json({error:"No se ha podido consultar el calendario."},502);
 }
};

export const POST:APIRoute=async({request,cookies})=>{
 if(!sameOrigin(request)||!request.headers.get("content-type")?.startsWith("application/json"))return json({error:"Origen no permitido."},403);
 const db=oauthDeps().db;
 const session=cookies.get(COOKIE_SESSION)?.value;
 const user=session?await db.verifySession(session):null;
 if(!user)return json({error:"Vuelve a entrar en Mis datos."},401);
 const body=await request.json().catch(()=>null);
 if(body?.accion==="consultar")return consultar(user);
 if(body?.accion==="revocar"){
   await db.setAgendaKey(user,null);
   return json({ok:true});
 }
 if(body?.accion!=="crear")return json({error:"Acción no válida."},400);
 if(!await db.rateHit("agenda-alta:"+user,5,3600))return json({error:"Se alcanzó el límite de renovaciones por hora."},429);
 const link=await db.loadLink(user);
 if(!link)return json({error:"Renueva tu conexión en Mis datos."},401);
 const key=await db.setAgendaKey(user,link.expiresAt);
 return json({key,vence:link.expiresAt});
};
