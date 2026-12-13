import {test,expect} from "vitest";
import {seleccionar,mensaje,ejemplo} from "../src/lib/avisos.ts";

test("hitos ordenados y sin duplicados",()=>{
 const d={...ejemplo,eventos:[...ejemplo.eventos,...ejemplo.eventos].reverse()};
 expect(seleccionar(d,"hitos").map(e=>e.dias)).toEqual([0,1,3,7]);
 expect(seleccionar(d,"semana")).toHaveLength(5);
 expect(seleccionar({...d,eventos:[]},"todo")).toEqual([]);
});
test("el domingo de cambio de hora cuenta como un día natural",()=>{
 const d={...ejemplo,desde:"2027-03-27 23:00",eventos:[{...ejemplo.eventos[0],fecha:"2027-03-28 03:00"}]};
 expect(seleccionar(d,"hitos")[0].dias).toBe(1);
});
test("sin nombres por defecto, sin identificadores y con aviso de lista parcial",()=>{
 const eventos=seleccionar(ejemplo,"todo");
 const corto=mensaje(eventos,false,true,true);
 expect(corto).toContain("[Ejemplo]");
 expect(corto).toContain("parcial");
 expect(corto).not.toMatch(/Seminario|guion|demo-0/);
 expect(mensaje(eventos,true,false,false)).toContain("Seminario — Entregar el guion");
 expect(mensaje([],true,false,false)).toBe("");
});
