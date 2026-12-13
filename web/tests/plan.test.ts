import {test,expect} from "vitest";
import {organizar,aUTC,diasDesde,madrid} from "../src/lib/plan.ts";
import {calendarioEstudio} from "../src/lib/ical.ts";

const hoy=aUTC("2027-03-01 09:00");
const dias=diasDesde("2027-03-01").map(dia=>({dia,hora:"10:00",minutos:60}));
const tarea={nombre:"Seminario",id:"a",fecha:"2027-03-04",bloques:3};

test("reparte el esfuerzo antes de una fecha sin hora y respeta los días libres",()=>{
 const r=organizar([tarea,tarea],dias,hoy);
 expect(r.sesiones.map(s=>s.dia)).toEqual(["2027-03-01","2027-03-02","2027-03-03"]);
 expect(r.pendientes).toEqual([]);
 const libre=organizar([tarea],dias.slice(1).map(d=>({...d,minutos:30})),hoy);
 expect(libre.pendientes[0].faltan).toBe(1);
});
test("prioriza el examen, deja descansos y avisa cuando falta tiempo",()=>{
 const urgente={...tarea,fecha:"2027-03-01 10:30",id:"b",bloques:2};
 const r=organizar([tarea,urgente],dias,hoy);
 expect(r.sesiones[0].tarea.id).toBe("b");
 expect(r.sesiones[1].inicio-r.sesiones[0].fin).toBe(300000);
 expect(r.pendientes).toEqual([{tarea:urgente,faltan:1}]);
});
test("no incluye sesiones pasadas, ni omitidas, ni fuera de la franja",()=>{
 expect(organizar([tarea],dias.slice(0,1),aUTC("2027-03-01 10:15")).sesiones.map(s=>s.hora)).toEqual(["10:30"]);
 expect(organizar([{...tarea,bloques:0}],dias,hoy).sesiones).toHaveLength(0);
 expect(organizar([tarea],[{...dias[0],hora:"23:50"}],hoy).sesiones).toHaveLength(0);
 expect(organizar([tarea],[{...dias[0],minutos:0}],hoy).sesiones).toHaveLength(0);
});
test("una fecha adelantada elimina huecos posteriores",()=>{
 const r=organizar([{...tarea,fecha:"2027-03-01 10:24"}],dias,hoy);
 expect(r.sesiones).toHaveLength(0);
 expect(r.pendientes[0].faltan).toBe(3);
});
test("la semana de Madrid conserva la hora local en verano e invierno",()=>{
 expect(diasDesde("2026-12-30")[2]).toBe("2027-01-01");
 expect(madrid(aUTC("2027-03-28 10:00"))).toBe("2027-03-28 10:00");
 expect(aUTC("2027-03-28 10:00")-aUTC("2027-03-27 10:00")).toBe(23*3600000);
 expect(aUTC("2027-10-31 02:30")).toBeNaN();
});
test("el archivo reserva 25 minutos y oculta los nombres por defecto",()=>{
 const {sesiones}=organizar([tarea],dias,hoy);
 const ics=calendarioEstudio(sesiones,false,false);
 expect(ics).toContain("DTSTART:20270301T090000Z\r\nDTEND:20270301T092500Z");
 expect(ics).not.toContain("Seminario");
 expect(ics).toContain("TRANSP:OPAQUE");
 expect(calendarioEstudio(sesiones,true,true)).toContain("[Ejemplo] Estudio · Seminario");
});
