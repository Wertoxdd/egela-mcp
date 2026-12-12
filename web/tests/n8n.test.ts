import {test,expect} from "vitest";
import {runInNewContext} from "node:vm";
import {calendarioN8n,plantilla,resumen} from "../src/lib/n8n.ts";
import {GET,POST} from "../src/pages/agenda-n8n.ts";
function run(code:string,input?:unknown){
 return runInNewContext("(function(){"+code+"})()",{$input:{first:()=>({json:input})}},{timeout:2000})[0].json;
}
const base="https://egela-mcp.vercel.app";
test("la demo funciona sin red ni credenciales y los flujos no se publican al importar",()=>{
 const demo=plantilla(true,base);
 expect(demo.nodes.some(n=>n.type.endsWith("httpRequest"))).toBe(false);
 const code=demo.nodes.filter(n=>n.type.endsWith(".code")).map(n=>(n.parameters as {jsCode:string}).jsCode);
 const salida=run(code[1],run(code[0]));
 expect(salida.total).toBe(3);expect(salida.hoyYManana).toBe(2);expect(salida.resumen).toContain("DEMO");
 for(const flow of [demo,plantilla(false,base)]){
   expect(flow.active).toBe(false);
   expect(flow.settings.timezone).toBe("Europe/Madrid");
   expect(JSON.stringify(flow)).not.toMatch(/Bearer |agenda_|credentials|webhook|password/i);
   for(const conn of Object.values(flow.connections))expect(flow.nodes.map(n=>n.name)).toContain(conn.main[0][0].node);
 }
});
test("limita datos, normaliza la hora local y no duplica eventos",()=>{
 const now=Date.parse("2027-03-27T22:30Z")/1000;
 const e={id:1,timesort:now+8*3600,name:"<b>Ensayo</b>",course:{fullname:"Taller"},token:"privado",url:"oculto"};
 const d=calendarioN8n([e,e,{...e,id:2,timesort:now-1},{...e,id:3,timesort:now+15*86400}],now);
 expect(d.eventos).toHaveLength(1);
 expect(d.eventos[0].fecha).toBe("2027-03-28 08:30");
 expect(JSON.stringify(d)).not.toMatch(/privado|oculto|<b>/);
 expect(run(resumen,d).resumen).toContain("Mañana 08:30");
 expect(run(resumen,calendarioN8n([],now)).total).toBe(0);
 expect(calendarioN8n(Array(50).fill(e),now).parcial).toBe(true);
 expect(()=>run(resumen,{error:"fallo"})).toThrow();
});
test("la ruta privada exige credencial, las plantillas son públicas y el POST exige origen propio",async()=>{
 const url=new URL(base+"/agenda-n8n");
 const ctx={url,request:new Request(url)} as Parameters<typeof GET>[0];
 expect((await GET(ctx)).status).toBe(401);
 expect((await POST(ctx)).status).toBe(403);
 url.searchParams.set("plantilla","agenda");
 const resp=await GET(ctx);
 expect(resp.headers.get("content-disposition")).toContain("egela-agenda.json");
 const json=await resp.json();
 expect(json.nodes.find((n:{type:string})=>n.type.endsWith("httpRequest")).parameters.genericAuthType).toBe("httpHeaderAuth");
});
