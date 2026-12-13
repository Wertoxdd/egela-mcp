export interface Tarea {id:string; nombre:string; fecha:string; bloques:number}
export interface Jornada {dia:string; hora:string; minutos:number}
export interface Sesion {tarea:Tarea; dia:string; hora:string; inicio:number; fin:number}
const formato=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Madrid",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
export const madrid=(ms:number)=>formato.format(ms);
export function diasDesde(dia:string){
  const fecha=Date.parse(dia.slice(0,10)+"T00:00:00Z");
  return Array.from({length:7},(_,i)=>new Date(fecha+i*86400000).toISOString().slice(0,10));
}
export function aUTC(fecha:string){
  const local=Date.parse(fecha.replace(" ","T")+":00Z");
  const opciones=[1,2].map(n=>local-n*3600000).filter(x=>Number.isFinite(x)&&madrid(x)===fecha);
  return opciones.length===1?opciones[0]:NaN;
}
export function organizar(tareas:Tarea[],dias:Jornada[],ahora:number){
  const huecos=new Map<string,number[]>();
  const sesiones:Sesion[]=[];
  const pendientes:{tarea:Tarea;faltan:number}[]=[];
  for(const d of dias){
    const inicio=aUTC(d.dia+" "+d.hora);
    if(!Number.isFinite(inicio)||huecos.has(d.dia))continue;
    const turnos=[];
    for(let i=0;i+25<=Math.min(d.minutos,360);i+=30){
      const t=inicio+i*60000;
      if(t>=ahora&&madrid(t+25*60000).startsWith(d.dia))turnos.push(t);
    }
    huecos.set(d.dia,turnos);
  }
  // Las tareas más urgentes eligen primero. Con igual carga se prefiere el día más cercano.
  const carga=new Map<string,number>();
  const vistas=new Set<string>();
  for(const tarea of [...tareas].sort((a,b)=>a.fecha.localeCompare(b.fecha))){
    if(vistas.has(tarea.id))continue;
    vistas.add(tarea.id);
    const fecha=tarea.fecha;
    const limite=aUTC(fecha.length===10?fecha+" 00:00":fecha);
    let faltan=tarea.bloques;
    const propias=new Map<string,number>();
    while(faltan>0){
      const opciones=[...huecos].filter(([,h])=>h.length&&h[0]+25*60000<=limite);
      if(!opciones.length)break;
      const peso=(dia:string)=>(propias.get(dia)??0)*20+(carga.get(dia)??0);
      opciones.sort(([a],[b])=>peso(a)-peso(b)||a.localeCompare(b));
      const [dia,h]=opciones[0];
      const inicio=h.shift()!;
      sesiones.push({tarea,dia,hora:madrid(inicio).slice(11),inicio,fin:inicio+25*60000});
      carga.set(dia,(carga.get(dia)??0)+1);
      propias.set(dia,(propias.get(dia)??0)+1);
      faltan--;
    }
    if(faltan>0)pendientes.push({tarea,faltan});
  }
  sesiones.sort((a,b)=>a.inicio-b.inicio);
  return {sesiones,pendientes};
}
