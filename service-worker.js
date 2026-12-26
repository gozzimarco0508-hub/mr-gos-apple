// Release 0.1.13 — separate cache per deployment path. Never caches private data.
const VERSION='0.1.13';
const PREFIX='mr-gos-apple:'+self.registration.scope+':';
const CACHE=PREFIX+VERSION;
const INDEX=new URL('index.html',self.registration.scope).href;
const ASSETS=['index.html','player.js','archive.js','manifest.json','icons/icon-180.png','icons/icon-192.png','icons/icon-512.png','riquadro-1.jpg','riquadro-2.jpg','riquadro-3.jpg'].map(path=>new URL(path,self.registration.scope).href);
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll(ASSETS.map(url=>new Request(url,{cache:'reload'})));
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener('message',event=>{if(event.data?.type==='SKIP_WAITING')self.skipWaiting();});
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const url=new URL(event.request.url),scope=new URL(self.registration.scope);
 if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
 if(event.request.mode==='navigate'&&(url.pathname===scope.pathname||url.pathname===new URL(INDEX).pathname)){
  event.respondWith(caches.open(CACHE).then(async c=>await c.match(INDEX)||fetch(event.request)));return;
 }
 if(!ASSETS.includes(url.href))return;
 event.respondWith(caches.open(CACHE).then(async c=>await c.match(url.href)||fetch(event.request)));
});
