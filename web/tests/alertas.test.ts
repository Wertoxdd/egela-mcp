import {test,expect} from "vitest";
import {runInNewContext} from "node:vm";
import {detectar,plantillaAlertas} from "../src/lib/alertas.ts";
import {seleccionar,ejemplo} from "../src/lib/avisos.ts";
import {exportar} from "../src/lib/ical.ts";

const agenda={...ejemplo,eventos:ejemplo.eventos.map((e,i)=>({...e,id:"moodle-"+(i+1)}))};
function revisar(memoria:object,d=agenda){
 return runInNewContext("(function(){"+detectar+"})()",{
   $input:{first:()=>({json:d})},$getWorkflowStaticData:()=>memoria
 },{timeout:1000})[0]?.json;
}
test("resumen único, sin datos de asignaturas ni repeticiones",()=>{
 const m={};
 const a=revisar(m);
 expect(a.total).toBe(4);
 expect(JSON.stringify(a)).not.toMatch(/Seminario|guion|moodle/);
 expect(revisar(m)).toBeUndefined();
 expect(()=>revisar(m,{...agenda,parcial:true})).toThrow();
 expect(revisar(m)).toBeUndefined();
 const eventos=[{...agenda.eventos[0],fecha:"2027-03-01 19:00",instante:"2027-03-01T18:00:00.000Z"},
   {...agenda.eventos[1],id:"moodle-9"}];
 const cambio=revisar(m,{...agenda,eventos});
 expect(cambio.avisos.map((a:{motivo:string})=>a.motivo)).toEqual(["Cambio de fecha","Nuevo en la agenda"]);
 expect(revisar(m,{...agenda,eventos})).toBeUndefined();
 expect(revisar(m,{...agenda,eventos:[]})).toBeUndefined();
});
test("el plazo de mañana vuelve a aparecer el día de entrega",()=>{
 const m={};
 const d={...agenda,eventos:[agenda.eventos[1]]};
 revisar(m,d);
 expect(revisar(m,{...d,desde:"2027-03-02 08:00"}).avisos[0].dias).toBe(0);
});
test("el flujo no envía mensajes y está apagado",()=>{
 const f=plantillaAlertas("https://example.org");
 expect(f.active).toBe(false);
 expect(f.nodes).toHaveLength(4);
 expect(f.connections[f.nodes[2].name].main[0][0].node).toBe(f.nodes[3].name);
});
test("ICS privado, fechas UTC, texto escapado y líneas de 75 bytes",()=>{
 const lista=seleccionar(agenda,"todo").slice(0,1);
 lista[0].titulo="Á".repeat(90)+"\r\nBEGIN:VALARM,;";
 const corto=exportar(lista,false,false);
 expect(corto).toContain("DTSTART:20270301T140000Z\r\nDTEND:20270301T140100Z");
 expect(corto).not.toContain("Seminario");
 const completo=exportar(lista,true,false);
 expect(completo).not.toContain("\r\nBEGIN:VALARM");
 expect(completo.replace(/\r\n /g,"")).toContain("\\nBEGIN:VALARM\\,\\;");
 expect(completo.split("\r\n").every(l=>Buffer.byteLength(l)<=75)).toBe(true);
 expect(completo.endsWith("END:VCALENDAR\r\n")).toBe(true);
});
