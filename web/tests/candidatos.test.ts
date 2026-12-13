import {test,expect} from "vitest";
import {detectar,explorar,type Revision} from "../src/lib/plazos.ts";
import {candidatos,instanteMadrid} from "../src/lib/candidatos.ts";
import {seleccionar,ejemplo,mensaje} from "../src/lib/avisos.ts";
import {exportar} from "../src/lib/ical.ts";
import type { EgelaClient } from "../src/lib/egela.ts";
import {POST} from "../src/pages/revisar-plazos.ts";

test("Madrid respeta el horario de verano y evita horas ambiguas",()=>{
 expect(instanteMadrid("2027-01-03","15:00")).toBe("2027-01-03T14:00:00.000Z");
 expect(instanteMadrid("2027-07-03","15:00")).toBe("2027-07-03T13:00:00.000Z");
 expect(instanteMadrid("2027-03-28","02:30")).toBe("");
 expect(instanteMadrid("2027-10-31","02:30")).toBe("");
 expect(instanteMadrid("2027-01-03","")).toBe("");
});
test("hora explícita en texto de examen",()=>{
 expect(detectar("Examen el 4 de marzo a las 9h30. Presentación 06/03 a las 12 h.","2027-03-01","2027-03-15").map(h=>h.time)).toEqual(["09:30","12:00"]);
});
test("el archivo elegido devuelve su página sin consultar el foro ni compartir citas",async()=>{
 const curso={id:1,fullname:"Seminario"};
 const revision:Revision={resultados:[],documento:"1:2:0"};
 const cliente={files:async()=>[1,2].map(n=>({id:"1:"+n+":0",courseId:1,filename:"Guía.pdf",module:"Guía",size:128,url:String(n)})),
   fetchFile:async(url:string)=>new Uint8Array([Number(url)])} as unknown as EgelaClient;
 let n=0;
 await explorar(cliente,[curso],async data=>{
   n+=data[0];
   return {total:2,pages:[{n:2,text:"La entrega del informe será el 5 de marzo. Examen cancelado el 8 de marzo."}]};
 },async()=>true,"2027-03-01","2027-03-15","08:00","08:00",revision);
 expect(n).toBe(2);
 const lista=candidatos(revision.resultados);
 expect(lista).toHaveLength(1);
 expect(lista[0]).toMatchObject({inferido:true,fecha:"2027-03-05",instante:""});
 expect(lista[0].fuente).toContain("p. 2");
 expect(lista[0].cita).toContain("informe");
 const seleccion=seleccionar({...ejemplo,eventos:lista},"todo");
 expect(mensaje(seleccion,true,false,false)).toContain("sin hora");
 const ics=exportar(seleccion,true,false);
 expect(ics).toContain("DTSTART;VALUE=DATE:20270305");
 expect(ics).not.toMatch(/informe|Guía|T000000Z\r\nDTEND/);
});
test("la búsqueda no admite peticiones externas",async()=>{
 const request=new Request("https://egela-mcp.vercel.app/revisar-plazos",{method:"POST"});
 expect((await POST({request} as Parameters<typeof POST>[0])).status).toBe(403);
});
