type Instalable=Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};
const instalar=document.getElementById("instalar-app") as HTMLButtonElement;
const estado=document.getElementById("instalar-estado")!;
let pendiente:Instalable|undefined;
function instalada(){
  instalar.hidden=true;
  estado.textContent="eGela Connect ya está instalada.";
}
if(matchMedia("(display-mode: standalone)").matches)instalada();
window.addEventListener("appinstalled",instalada);
window.addEventListener("beforeinstallprompt",e=>{
  e.preventDefault();
  pendiente=e as Instalable;
  instalar.hidden=false;
});
instalar.onclick=async()=>{
  if(!pendiente)return;
  const evento=pendiente;
  pendiente=undefined;
  instalar.hidden=true;
  try{
    await evento.prompt();
    if((await evento.userChoice).outcome==="accepted")estado.textContent="Instalación solicitada.";
  }catch{estado.textContent="Usa el menú de tu navegador para añadir la app a la pantalla de inicio."}
};
if("serviceWorker" in navigator && import.meta.env.PROD){
  navigator.serviceWorker.register("/campus-sw.js",{scope:"/avisos"}).catch(()=>{
    estado.textContent+=" El temporizador sin conexión no está disponible en este navegador.";
  });
}
export {};
