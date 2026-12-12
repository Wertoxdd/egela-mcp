// Painted in logical pixels, scaled with nearest-neighbour sampling.
export function valley(canvas:HTMLCanvasElement){
 const ctx=canvas.getContext("2d");
 if(!ctx)return;
 let seed=41;
 const rand=(max:number)=>Math.floor(((seed=seed*16807%2147483647)/2147483647)*max);
 function rect(x:number,y:number,w:number,h:number,c:string){
   ctx!.fillStyle=c;
   ctx!.fillRect(Math.floor(x),Math.floor(y),w,h);
 }
 const sky=["#151735","#242657","#323574","#47448b","#62539e","#865fa8","#b66da7","#e6809c","#ff9986","#ffb47c","#ffcb87"];
 for(let y=0;y<216;y++)rect(0,y,480,1,sky[Math.min(10,Math.floor(y/14))]);
 for(let i=0;i<160;i++){
   const x=rand(480),y=rand(86);
   rect(x,y,1,1,"#fff4db");
   if(i%11===0){rect(x-2,y,5,1,"#ffddbe");rect(x,y-2,1,5,"#fff0c1")}
 }
 for(const r of [45,35,27,24]){
   for(let y=-r;y<=r;y++){
    const dx=Math.round(Math.sqrt(r*r-y*y));
    rect(307-dx,111+y,dx*2,1,r===24?"#fff1b1":"#ffdc8928");
   }
 }
 for(let i=0;i<37;i++){
   const x=rand(490)-25,y=55+rand(81),l=9+rand(45);
   rect(x,y,l,1,"#ffd89999");
   for(let j=0;j<6;j++)rect(x+rand(l),y-rand(6),rand(22)+4,2,y<85?"#be80b9":"#ffb081");
 }
 function pine(x:number,y:number,h:number,c:string){
   rect(x-1,y-h,2,h,c);
   for(let t=0;t<h-3;t+=2){
    const l=Math.floor((t%9+t*.46)*h/108)+1;
    rect(x-l,y-h+t,l*2+1,2,c);
   }
 }
 for(let i=0;i<3;i++){
  const color=["#a05989","#5c407e","#342f64"][i];
  let noise=0;
  for(let x=0;x<480;x++){
   noise=noise*.91+rand(3)-1;
   const y=Math.floor(119+17*i+noise+10*Math.sin(x/16+i)+9*Math.sin(x/30-2*i)+7*Math.cos(x/9));
   rect(x,y,1,180-y,color);
   if(i===2&&rand(3)===0)pine(x,y,4+rand(11),color);
  }
 }
 rect(0,164,480,52,"#615593");
 for(let i=0;i<700;i++){
   const y=164+rand(52),x=rand(480);
   rect(x,y,2+rand(11),1,Math.abs(x-307)<rand(34)?"#ffb183":rand(2)?"#464685":"#9674af");
 }
 // A compressed view of San Mamés from across the Nervión.
 for(let x=180;x<480;x+=8){
   const h=7+rand(17);
   rect(x,161-h,8,h,"#493667");
   for(let j=157;j>162-h;j-=4)rect(x+rand(6),j,2,1,"#e79172");
 }
 // Stadium roof and layered red facade.
 for(let i=-45;i<=45;i++){
   const rim=Math.round(6*(i/45)**2),x=263+i;
   rect(x,120+rim,1,29-rim,"#813455");
   rect(x,117+rim,1,4,"#ffe0bb");
   rect(x,121+rim,1,2,"#f38166");
   for(let j=0;j<5;j++)rect(x,124+rim+4*j,1,3,(i+j*2)%5===0?"#ffe8c7":"#d55159");
 }
 rect(218,147,98,6,"#392953");
 rect(218,151,98,1,"#f9a668");
 // Quay, pillars and elevated glass building.
 rect(176,156,304,8,"#242245");rect(181,156,299,1,"#e08079");
 for(let x=195;x<480;x+=11){
   rect(x,152,1,4,"#1b213e");rect(x,151,2,1,"#ffd880");
   rect(x,165,1,rand(6)+1,"#e48b87");
 }
 for(let x=311;x<470;x+=18){
   rect(x,123,6,33,"#392740");rect(x,123,2,33,"#cd7760");
 }
 rect(300,106,170,28,"#282041");rect(300,105,170,2,"#ffcf97");
 for(let x=302;x<466;x+=5){
   for(let y=108;y<132;y+=6){
     rect(x,y,4,5,rand(6)===0?"#ffce87":y<118?"#9981ab":"#4f5481");
     if((x+y)%11<4)rect(x,y,1,5,"#f4af99");
   }
 }
 // Golden perforated cladding of Edificio II, with its shaded east wall.
 for(let i=0;i<80;i++){
   const y=65+Math.round(i<57?(57-i)*.18:(i-57)*.5);
   const x=379+i;
   rect(x,y,1,139-y,i<57?"#e59a50":"#9d4f42");
   rect(x,y,1,2,i<57?"#ffe69a":"#d9885c");
   rect(x,137,1,3,"#39213b");
   if(i%3===0)rect(x,y+3,1,134-y,i<57?"#fabb66":"#bc6445");
   for(let j=y+4;j<136;j+=3)if(i%2)rect(x,j,1,1,i<57?"#b96945":"#823745");
 }
 for(let y=106;y<133;y+=8){
   for(let x=382;x<456;x+=5){
     rect(x,y,4,5,"#573647");
     rect(x,y+1,3,4,rand(3)?"#ffcb71":"#915155");
   }
 }
 // Hand-lettered campus sign.
 rect(383,82,49,17,"#322240");
 const letters=[[5,5,5,5,7],[7,5,7,4,4],[5,5,5,5,2],[1,1,2,4,4],[7,4,6,4,7],[5,5,7,5,5],[5,5,5,5,7]];
 letters.forEach((rows,i)=>rows.forEach((row,j)=>{
   for(let k=0;k<3;k++)if(row&(4>>k))rect(387+i*6+k,86+j*2,1,2,"#fff1c1");
 }));
 for(const x of [215,233,293,366,378,468]){
   rect(x,139,2,17,"#332442");
   for(let j=0;j<13;j++)rect(x+rand(11)-9,131+rand(12),8,6,j<9?"#203050":"#395061");
 }
 for(let i=0;i<94;i++){
   const x=375+rand(85);
   rect(x,164+rand(23),rand(5)+1,1,rand(2)?"#db8070":"#ffc37f");
 }
 for(let x=0;x<480;x+=4){
   const y=202-Math.floor(20*Math.cos(x/38))+rand(3);
   rect(x,y,4,40,"#10152d");if(rand(3)===0)pine(x,y+7,15+rand(41),"#10152d");
 }
 for(const x of [6,29,60,457,473])pine(x,207,65+rand(32),"#10152d");
 for(let x=0;x<480;x+=2){
   const y=200+Math.round(Math.sin(x*.025)*8)+rand(3);
   rect(x,y,2,32,"#101329");rect(x,y,2,2,"#468080");rect(x,y+2,2,rand(6),"#244457");
   if(rand(6)===0){rect(x,y-4,1,5,"#538678");rect(x-1,y-5,3,2,rand(2)?"#ffc776":"#fa849c")}
 }
}