import {clave,leer,guardar,quitar,type Perfil,type Preferencias} from "../lib/perfiles.ts";
import type { montarPlan } from "./plan.ts";

export function montarPerfiles(plan:ReturnType<typeof montarPlan>,filtro:HTMLSelectElement,actualizar:()=>void){
  const el=(id:string)=>document.getElementById(id)!;
  const campo=(id:string)=>el(id) as HTMLInputElement|HTMLSelectElement;
  const selector=el("perfiles") as HTMLSelectElement;
  const estado=(s:string)=>{el("perfil-estado").textContent=s};
  let datos:Preferencias={activo:"",perfiles:[]};
  let original:string|null=null;
  try{
    original=localStorage.getItem(clave);
    datos=leer(original);
  }catch{estado("No se pudieron leer las preferencias. Puedes continuar en modo temporal.")}
  const actual=()=>datos.perfiles.find(p=>p.nombre===datos.activo);
  function escribir(nuevos:Preferencias){
    try{
      if(localStorage.getItem(clave)!==original){estado("Otra pestaña ha cambiado tus perfiles. Recarga antes de guardar.");return false}
      const contenido=nuevos.perfiles.length?JSON.stringify(nuevos):null;
      if(contenido)localStorage.setItem(clave,contenido);
      else localStorage.removeItem(clave);
      original=contenido;
      datos=nuevos;
      return true;
    }catch{estado("Este navegador no permite guardar los cambios. Revisa el almacenamiento.");return false}
  }
  function cabecera(){
    const p=actual();
    selector.replaceChildren(new Option("Sesión temporal",""));
    for(const x of datos.perfiles)selector.add(new Option(x.nombre,x.nombre));
    selector.value=datos.activo;
    campo("perfil-nombre").value=p?.nombre??"";
    campo("perfil-inicio").value=p?.inicio??"manual";
    campo("perfil-bloques").value=String(p?.bloques??2);
    campo("perfil-examen").value=String(p?.examen??4);
    (el("borrar-perfil") as HTMLButtonElement).disabled=!p;
    el("perfil-actual").textContent=p?.nombre??"Sesión temporal";
    const minutos=p?.horario.reduce((s,j)=>s+j.minutos,0)??0;
    el("perfil-resumen").textContent=p?[p.horario.filter(j=>j.minutos>0).length+" días",Math.floor(minutos/60)+" h "+minutos%60+" min disponibles"].join(" · "):"Sin preferencias guardadas para esta sesión";
  }
  function restaurar(){
    const p=actual();
    plan.preferencias(p);
    filtro.value=p?.filtro??"todo";
  }
  function aplicar(){
    cabecera();restaurar();actualizar();
  }
  selector.onchange=()=>{
    if(!escribir({...datos,activo:selector.value})){selector.value=datos.activo;return}
    aplicar();estado("Horario y filtro aplicados.");
  };
  el("guardar-perfil").onsubmit=e=>{
    e.preventDefault();
    const nombre=campo("perfil-nombre").value.trim();
    if(!nombre){estado("Escribe un nombre.");return}
    if(nombre!==datos.activo&&datos.perfiles.some(p=>p.nombre===nombre)){
      estado("Ese nombre ya existe. Elige otro o selecciona ese perfil.");return;
    }
    try{
      const p:Perfil={nombre,horario:plan.horario(),inicio:campo("perfil-inicio").value==="demo"?"demo":"manual",
        filtro:filtro.value,bloques:Number(campo("perfil-bloques").value),examen:Number(campo("perfil-examen").value)};
      if(!escribir(guardar(datos,p)))return;
      aplicar();estado("Perfil guardado en este navegador.");
    }catch(e){estado(e instanceof Error?e.message:"Revisa los valores.")}
  };
  el("borrar-perfil").onclick=()=>{
    if(!datos.activo||!confirm("¿Borrar el perfil «"+datos.activo+"» de este navegador?"))return;
    if(escribir(quitar(datos,datos.activo))){aplicar();estado("Perfil eliminado.")}
  };
  cabecera();
  return {restaurar,manual:actual()?.inicio==="manual"};
}
