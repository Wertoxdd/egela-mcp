import { diasDesde,madrid,organizar,type Jornada,type Tarea } from "../lib/plan.ts";
import { calendarioEstudio } from "../lib/ical.ts";
import type { seleccionar } from "../lib/avisos.ts";

const el=(id:string)=>document.getElementById(id)!;
const boton=(id:string)=>el(id) as HTMLButtonElement;
const crear=<K extends keyof HTMLElementTagNameMap>(tag:K,texto="",clase="")=>{
  const n=document.createElement(tag); n.textContent=texto; n.className=clase; return n;
};
const corto=(dia:string)=>new Intl.DateTimeFormat("es-ES",{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"}).format(Date.parse(dia+"T00:00Z"));
const formato=(n:number)=>n<60?n+" min":Math.floor(n/60)+" h"+(n%60?" "+n%60+" min":"");
function menu(valores:number[],actual:number,etiqueta:string,unidad:string,aplicar:(n:number)=>void){
  const n=crear("select");
  n.setAttribute("aria-label",etiqueta);
  for(const v of valores)n.add(new Option(v?String(v)+unidad:"Libre",String(v)));
  n.value=String(actual);
  n.onchange=()=>aplicar(Number(n.value));
  return n;
}

import { aplicar, duraciones, semana, type Perfil } from "../lib/perfiles.ts";
export function montarPlan(){
  let bloques=2,examen=4;
  let jornadas:Jornada[]=[], seleccion:Tarea[]=[], manuales:Tarea[]=[];
  let demo=true, referencia=0, serie=0;
  let plan:ReturnType<typeof organizar>={sesiones:[],pendientes:[]};
  const esfuerzo=new Map<string,number>();
  const form=el("manual") as HTMLFormElement;
  const campo=(nombre:string)=>form.elements.namedItem(nombre) as HTMLInputElement;
  const titulos=el("titulos-plan") as HTMLInputElement;
  const tareas=()=>[...seleccion,...manuales];
  const ahora=()=>demo?referencia:Date.now();
  function horarios(){
    const zona=el("horarios");
    zona.replaceChildren();
    for(const j of jornadas){
      const linea=crear("div","","horario");
      const inicio=crear("input");
      inicio.type="time"; inicio.value=j.hora;
      inicio.setAttribute("aria-label","Inicio · "+corto(j.dia));
      inicio.onchange=()=>{j.hora=inicio.value;calcular()};
      const minutos=menu(duraciones,j.minutos,"Disponibilidad · "+corto(j.dia)," min",v=>{j.minutos=v;calcular()});
      linea.append(crear("span",corto(j.dia)),inicio,minutos);
      zona.append(linea);
    }
  }
  function filas(){
    const zona=el("esfuerzo");
    zona.replaceChildren();
    if(!tareas().length)zona.textContent="Selecciona plazos arriba o añade una actividad.";
    for(const t of tareas()){
      const linea=crear("div","","tarea");
      const opciones=menu(Array.from({length:13},(_,i)=>i),t.bloques,"Bloques · "+t.nombre," × 25 min",v=>{
        t.bloques=v;esfuerzo.set(t.id,v);calcular();
      });
      opciones.options[0].text="Omitir";
      linea.append(crear("span",t.nombre+" · "+t.fecha.slice(8,10)+"/"+t.fecha.slice(5,7)+" "+(t.fecha.slice(11)||"sin hora")),opciones);
      if(t.id.startsWith("local-")){
        const quitar=crear("button","Quitar","secundario");
        quitar.onclick=()=>{manuales=manuales.filter(m=>m.id!==t.id);filas()};
        linea.append(quitar);
      }
      zona.append(linea);
    }
    calcular();
  }
  function calcular(){
    plan=organizar(tareas(),jornadas,ahora());
    const total=tareas().reduce((s,t)=>s+t.bloques,0);
    el("balance").textContent=plan.sesiones.length+" de "+total+" bloques · "+formato(plan.sesiones.length*25)+" de estudio";
    const carga=el("carga"),faltan=el("faltan"),lista=el("sesiones");
    carga.replaceChildren();faltan.replaceChildren();lista.replaceChildren();
    for(const d of jornadas){
      const turnos=plan.sesiones.filter(s=>s.dia===d.dia);
      const columna=crear("div",corto(d.dia).slice(0,3));
      const barra=crear("meter");
      barra.max=Math.max(1,d.minutos/30);barra.value=turnos.length;
      barra.setAttribute("aria-label",corto(d.dia)+" · "+turnos.length+" bloques");
      columna.append(barra,crear("span",turnos.length*25+"′"));carga.append(columna);
      if(!turnos.length)continue;
      lista.append(crear("h3",corto(d.dia)+" · "+formato(turnos.length*25)));
      for(const s of turnos){
        const linea=crear("div","","turno");
        const foco=crear("button","Estudiar","secundario");
        foco.onclick=()=>{
          if((restante<1500||fin)&&!confirm("¿Reiniciar el bloque actual y cambiar de actividad?"))return;
          reiniciar();el("objetivo").textContent=s.tarea.nombre;
          boton("tiempo").focus();
        };
        linea.append(crear("strong",s.hora+" – "+madrid(s.fin).slice(11)),crear("span",s.tarea.nombre),foco);
        lista.append(linea);
      }
    }
    for(const p of plan.pendientes)faltan.append(crear("p",p.tarea.nombre+" · Sin hueco para "+formato(p.faltan*25)+" antes del plazo. Amplía la disponibilidad o revisa los bloques."));
    boton("exportar-plan").disabled=!plan.sesiones.length;
  }
  form.onsubmit=e=>{
    e.preventDefault();
    const nombre=campo("nombre").value.trim();
    if(!nombre)return;
    const fecha=campo("fecha").value+(campo("hora").value?" "+campo("hora").value:"");
    manuales.push({nombre,fecha,id:"local-"+(++serie),bloques});
    form.reset();filas();
  };
  boton("ajustar").onclick=calcular;
  boton("exportar-plan").onclick=()=>{
    calcular();
    if(!plan.sesiones.length)return;
    const texto=calendarioEstudio(plan.sesiones,titulos.checked,demo);
    const url=URL.createObjectURL(new Blob([texto],{type:"text/calendar;charset=utf-8"}));
    const a=crear("a");a.href=url;a.download=demo?"ejemplo-estudio.ics":"plan-estudio.ics";
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
  let restante=1500,fin=0,intervalo=0;
  function reloj(){
    if(fin)restante=Math.max(0,Math.ceil((fin-Date.now())/1000));
    el("reloj").textContent=String(Math.floor(restante/60)).padStart(2,"0")+":"+String(restante%60).padStart(2,"0");
    if(!restante){
      clearInterval(intervalo);fin=0;
      el("fin-foco").textContent="Bloque completado. Descansa 5 minutos y ajusta los bloques restantes.";
    }
    boton("tiempo").textContent=fin?"Pausar":restante===1500?"Empezar":restante?"Continuar":"Otro bloque";
  }
  function reiniciar(){
    clearInterval(intervalo);fin=0;restante=1500;el("fin-foco").textContent="";reloj();
  }
  boton("reiniciar-foco").onclick=reiniciar;
  boton("tiempo").onclick=()=>{
    if(fin){reloj();clearInterval(intervalo);fin=0}
    else{if(!restante)reiniciar();fin=Date.now()+restante*1000;intervalo=window.setInterval(reloj,500)}
    reloj();
  };
  return {
    horario:()=>semana(jornadas),
    preferencias(p?:Perfil){
      bloques=p?.bloques??2;
      examen=p?.examen??4;
      jornadas=p?aplicar(jornadas.map(j=>j.dia),p.horario):jornadas.map(({dia})=>({dia,hora:demo?"10:00":"17:00",minutos:90}));
      horarios();
    },
    iniciar(esDemo:boolean,parcial:boolean){
      demo=esDemo;referencia=Date.parse("2027-03-01T07:00:00Z");
      manuales=[];esfuerzo.clear();form.reset();titulos.checked=false;reiniciar();
      el("objetivo").textContent="Elige una sesión o empieza un bloque libre.";
      el("plan-origen").textContent=(demo?"Ejemplo ficticio · 1 de marzo de 2027. Para planificar esta semana usa Agenda manual o consulta eGela.":"Tu semana · Se recalcula al cambiar la selección o el horario.")+(parcial?" Agenda parcial. Revisa eGela.":"");
      const dias=diasDesde(madrid(ahora()));
      campo("fecha").min=dias[0];
      jornadas=dias.map(dia=>({dia,hora:demo?"10:00":"17:00",minutos:90}));
      horarios();
    },
    actualizar(eventos:ReturnType<typeof seleccionar>){
      seleccion=eventos.map(e=>({id:e.id,fecha:e.fecha,nombre:e.asignatura+" · "+e.titulo,
        bloques:esfuerzo.get(e.id)??(/examen|azterketa/i.test(e.titulo)?examen:bloques)}));
      filas();
    }
  };
}
