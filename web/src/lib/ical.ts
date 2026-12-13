import type { seleccionar } from "./avisos.ts";

const utc=(ms:number)=>new Date(ms).toISOString().replace(/[-:]/g,"").split(".")[0]+"Z";
const escapar=(texto:string)=>texto.replace(/\\/g,"\\\\").replace(/\r\n?|\n/g,"\\n").replace(/[,;]/g,"\\$&");
function plegar(linea:string){
  const encoder=new TextEncoder();
  let bytes=0, salida="";
  for(const caracter of linea){
    const longitud=encoder.encode(caracter).length;
    if(bytes+longitud>75){salida+="\r\n ";bytes=1}
    salida+=caracter;
    bytes+=longitud;
  }
  return salida;
}
export function exportar(lista:ReturnType<typeof seleccionar>,detalles:boolean,demo:boolean,ahora=Date.now()){
  const lineas=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//eGela Connect//Agenda//ES","CALSCALE:GREGORIAN"];
  for(const e of lista){
    if(!/^(?:demo|moodle)-\d+$/.test(e.id))throw new Error("Identificador no válido");
    const inicio=Date.parse(e.instante);
    const titulo=(demo?"[Ejemplo] ":"")+(detalles?e.asignatura+" — "+e.titulo:"Plazo de eGela");
    lineas.push("BEGIN:VEVENT","UID:"+e.id+"@egela-mcp.vercel.app","DTSTAMP:"+utc(ahora),
      "DTSTART:"+utc(inicio),"DTEND:"+utc(inicio+60000),"SUMMARY:"+escapar(titulo),
      "CLASS:PRIVATE","TRANSP:TRANSPARENT","END:VEVENT");
  }
  return [...lineas,"END:VCALENDAR"].map(plegar).join("\r\n")+"\r\n";
}
