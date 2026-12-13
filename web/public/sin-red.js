const reloj=document.querySelector("output");
const iniciar=document.getElementById("iniciar");
const mensaje=document.querySelector('[role="status"]');
let fin=0,segundos=1500,timer;
function pintar(){
  if(fin)segundos=Math.max(0,Math.ceil((fin-Date.now())/1000));
  reloj.textContent=String(Math.floor(segundos/60)).padStart(2,"0")+":"+String(segundos%60).padStart(2,"0");
  if(!segundos){clearInterval(timer);fin=0;mensaje.textContent="Bloque completado. Descansa cinco minutos."}
  iniciar.textContent=fin?"Pausar":segundos===1500?"Empezar":segundos?"Continuar":"Otro bloque";
}
iniciar.onclick=()=>{
  if(fin){pintar();clearInterval(timer);fin=0}
  else{
    mensaje.textContent="";
    if(!segundos)segundos=1500;
    fin=Date.now()+segundos*1000;
    timer=setInterval(pintar,500);
  }
  pintar();
};
document.getElementById("reset").onclick=()=>{
  clearInterval(timer);fin=0;segundos=1500;mensaje.textContent="";pintar();
};
