const nombre="egela-temporizador-v1";
const archivos=["/sin-red.html","/sin-red.js"];
self.addEventListener("install",event=>{
  event.waitUntil(caches.open(nombre).then(cache=>cache.addAll(archivos)));
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()){
      if(key.startsWith("egela-temporizador-")&&key!==nombre)await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("fetch",event=>{
  const req=event.request;
  const url=new URL(req.url);
  if(req.method!=="GET"||url.origin!==self.location.origin)return;
  if(req.mode==="navigate"&&url.pathname==="/avisos"){
    event.respondWith(fetch(req).catch(async()=>{
      const cache=await caches.open(nombre);
      return (await cache.match(archivos[0]))||Response.error();
    }));
  }else if(url.pathname===archivos[1]&&!url.search){
    event.respondWith(caches.open(nombre).then(async cache=>(await cache.match(archivos[1]))||fetch(req)));
  }
});
