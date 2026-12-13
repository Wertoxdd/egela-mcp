import {test,expect} from "vitest";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {guardar,leer,quitar,aplicar,semana,type Perfil} from "../src/lib/perfiles.ts";
import {diasDesde} from "../src/lib/plan.ts";

const jornadas=diasDesde("2027-03-01").map((dia,i)=>({dia,hora:"10:00",minutos:i===0?120:0}));
const p:Perfil={nombre:"Clases",horario:semana(jornadas),filtro:"todo",inicio:"manual",bloques:2,examen:4};
test("recupera por día de semana incluso tras un cambio de hora",()=>{
 const estado=leer(JSON.stringify(guardar(leer(null),p)));
 const dias=aplicar(diasDesde("2027-03-28"),estado.perfiles[0].horario);
 expect(dias[0].minutos).toBe(0);
 expect(dias[1]).toEqual({dia:"2027-03-29",minutos:120,hora:"10:00"});
});
test("actualizar, cambiar y eliminar no deja el perfil anterior seleccionado",()=>{
 const a=guardar(guardar(leer(null),p),{...p,bloques:5});
 expect(a.perfiles).toHaveLength(1);
 expect(a.perfiles[0].bloques).toBe(5);
 const b=guardar(a,{...p,nombre:"Finales"});
 expect(quitar(b,"Finales")).toEqual({...a,activo:""});
 expect(quitar(a,p.nombre)).toEqual(leer(null));
});
test("solo guarda ajustes explícitos y rechaza valores dañados",()=>{
 const extra={...p,notas:"privado",token:"secreto",horario:p.horario.map(j=>({...j,datos:"privado"}))};
 expect(guardar(leer(null),extra).perfiles[0]).toEqual(p);
 expect(()=>leer("{")).toThrow();
 expect(()=>guardar(leer(null),{...p,horario:[]})).toThrow();
 expect(()=>guardar(leer(null),{...p,examen:100})).toThrow();
 expect(()=>guardar(leer(null),{...p,horario:p.horario.map(j=>({...j,hora:"24:15"}))})).toThrow();
});
test("los iconos de instalación tienen las dimensiones declaradas",()=>{
 const manifest=JSON.parse(readFileSync("public/manifest.webmanifest","utf8"));
 expect(manifest.start_url).toBe("/avisos");
 for(const icon of manifest.icons){
   const b=readFileSync("public"+icon.src);
   expect(b.readUInt32BE(16)+"x"+b.readUInt32BE(20)).toBe(icon.sizes);
 }
});
test("el modo sin conexión excluye las rutas privadas y solo guarda el temporizador",async()=>{
 const handlers:Record<string,(e:unknown)=>void>={};
 let urls:string[]=[];
 const origin="https://example.org";
 const cache={addAll:(a:string[])=>{urls=a},match:(s:string)=>s};
 runInNewContext(readFileSync("public/campus-sw.js","utf8"),{
   URL,self:{location:{origin},addEventListener:(k:string,h:typeof handlers[string])=>{handlers[k]=h}},
   caches:{open:async()=>cache},fetch:async()=>{throw Error("offline")}
 });
 let trabajo:Promise<unknown>|undefined;
 handlers.install({waitUntil:(v:Promise<unknown>)=>{trabajo=v}});
 await trabajo;
 expect(urls).toEqual(["/sin-red.html","/sin-red.js"]);
 const respuesta=(path:string,method="GET")=>{
   let salida:unknown;
   handlers.fetch({request:{url:origin+path,mode:"navigate",method},respondWith:(s:unknown)=>{salida=s}});
   return salida;
 };
 for(const ruta of ["/mis-datos","/mcp","/agenda-n8n","/oauth/authorize","/revisar-plazos"])
   expect(respuesta(ruta)).toBeUndefined();
 expect(respuesta("/avisos","POST")).toBeUndefined();
 expect(await respuesta("/avisos")).toBe("/sin-red.html");
});
