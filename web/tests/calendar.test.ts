import {test,expect} from "vitest";
import {runInNewContext} from "node:vm";
import {preparar,comparar,plantillaCalendar} from "../src/lib/calendar.ts";

const calendario="test@group.calendar.google.com";
const evento={id:"moodle-12",instante:"2027-03-28T15:00:00.000Z",titulo:"Debate",asignatura:"Taller"};
function run(code:string,ctx:object){
  return runInNewContext("(function(){"+code+"})()",ctx,{timeout:2000});
}
function prepararLista(escribir=false,parcial=false,id=calendario,eventos=[evento,evento]){
  return run(preparar,{$:()=>({first:()=>({json:{calendario:id,escribir}})}),
    $input:{first:()=>({json:{version:1,parcial,eventos}})}});
}
function plan(json:object,statusCode:number,body={}){
  return run(comparar,{$:()=>({item:{json}}),$json:{statusCode,body}}).json;
}
test("flujo inactivo, sin claves y con escritura deshabilitada",()=>{
  const f=plantillaCalendar("https://example.org");
  expect(f.active).toBe(false);
  expect(JSON.stringify(f.nodes)).not.toContain("Bearer");
  expect(f.nodes[2].parameters).toMatchObject({assignments:{assignments:[{value:""},{value:false}]}});
  for (const [i,n] of f.nodes.slice(0,-2).entries()){
    expect(f.connections[n.name].main[0][0].node).toBe(f.nodes[Math.max(2,i+1)].name);
  }
  expect(f.connections["¿Aplicar cambios?"].main[1][0].node).toBe("Sin escritura");
});
test("no procesa agendas incompletas ni calendario principal",()=>{
  expect(()=>prepararLista(true,true)).toThrow();
  expect(()=>prepararLista(true,false,"primary")).toThrow();
  expect(prepararLista(true,false,calendario,[])).toHaveLength(0);
  expect(()=>prepararLista(true,false,calendario,[{...evento,id:"../"}])).toThrow();
});
test("simula, crea una vez y actualiza la fecha sin sobrescribir notas",()=>{
  const lista=prepararLista();
  expect(lista).toHaveLength(1);
  expect(plan(lista[0].json,404)).toMatchObject({accion:"Crear",aplicar:false});
  const e=prepararLista(true)[0].json;
  const alta=plan(e,404);
  expect(alta).toMatchObject({aplicar:true,metodo:"POST",cuerpo:{id:"egela12"}});
  const b={...alta.cuerpo,etag:"v1",description:"Privado",start:{dateTime:"2027-03-28T17:00:00+02:00"}};
  expect(plan(e,200,b)).toMatchObject({accion:"Sin cambios",aplicar:false});
  const cambio=plan(e,200,{...b,start:{dateTime:"2027-03-27T15:00Z"}});
  expect(cambio).toMatchObject({metodo:"PATCH",etag:"v1",aplicar:true});
  expect(Object.keys(cambio.cuerpo)).toEqual(["start","end"]);
});
test("protege eventos ajenos, eliminados, compartidos y errores de Google",()=>{
  const e=prepararLista(true)[0].json;
  for(const s of [401,403,429,500])expect(()=>plan(e,s)).toThrow();
  expect(plan(e,410).aplicar).toBe(false);
  const b={...plan(e,404).cuerpo,summary:"Otro",etag:"v2"};
  for(const extra of [{extendedProperties:{}},{attendees:[{}]},{status:"cancelled"},{recurrence:["RRULE"]}]){
    expect(plan(e,200,{...b,...extra}).aplicar).toBe(false);
  }
});
