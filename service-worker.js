// Mr Gos Apple: stable update engine, bootstrap release 0.1.14.
// Stores only public application-shell files. Never touches IndexedDB or users' media.
const BOOT_VERSION='0.1.14';
const SCOPE=self.registration.scope;
const PREFIX='mr-gos-apple:'+SCOPE+':';
const BOOT_ASSETS={"index.html":{"size":45275,"sha256":"a7ec34d22d934b0a6814f9b16199a09dea6d2165db7fe7fa5797ad3b2c97d762"},"player.js":{"size":120781,"sha256":"d75fdbc08f885661c410203838906a55a316a4fef62079ef9737806c635e023e"},"archive.js":{"size":10312,"sha256":"c54588c7b3fc0a7953105699a9129d2f29a6ba9dc24259619c676be5763b83e9"},"manifest.json":{"size":758,"sha256":"62e6cf33a52a0e25725d2564c740a0b703c20657a8d631ad78922f41e1e23dfe"},"version.json":{"size":110,"sha256":"70b87d3d872c9be54e6a1abcdde8634e38718bd5d0b5eec0fa369b776667c803"},"icons/icon-180.png":{"size":12002,"sha256":"7e64b28ba0083dc00a12736c9891c4816b9efccd2f58527184cbacde0e3cb576"},"icons/icon-192.png":{"size":1728,"sha256":"1f181cfb91f37ed5fc13a0e0aeaf27f7067abb56a0023c87d61fdd6a9800836f"},"icons/icon-512.png":{"size":5132,"sha256":"e2132a8a6d17bd714890a11241f678354fa949fac39ab81a9a9ae3f9146a114b"},"riquadro-1.jpg":{"size":49312,"sha256":"26e7d53b5be6ffc3eb44808d0e1419c13a7810f8baa0a2b4bfe046ab68b8aaa0"},"riquadro-2.jpg":{"size":53274,"sha256":"2398cea0f9072d91d3eec340ce91d46ce535dacd0048f4c6c35a86d52120236b"},"riquadro-3.jpg":{"size":80631,"sha256":"65e3d96ed5c9687e4d097ec46731e52bcbb84fc8a7242e20a0e34de7c1108b87"}};
const BOOT_CACHE=PREFIX+'bootstrap:'+BOOT_VERSION+':116252a6a69af0c3';
const STATE_CACHE=PREFIX+'release-state-v1';
const META=new URL('__mr-gos-active-release__',SCOPE).href;
const CENTRAL=new URL('../mr-gos-updates/',SCOPE).href;
const INDEX=new URL('index.html',SCOPE).href;
const EDITION='apple-pwa';
const MAX_INDEX=64*1024,MAX_PACKAGE=15*1024*1024,MAX_ASSET=4*1024*1024;
const ASSET_MIME={
 'index.html':'text/html; charset=utf-8','player.js':'application/javascript; charset=utf-8',
 'archive.js':'application/javascript; charset=utf-8','manifest.json':'application/manifest+json',
 'version.json':'application/json; charset=utf-8','icons/icon-180.png':'image/png',
 'icons/icon-192.png':'image/png','icons/icon-512.png':'image/png',
 'riquadro-1.jpg':'image/jpeg','riquadro-2.jpg':'image/jpeg','riquadro-3.jpg':'image/jpeg'
};
const NAMES=Object.keys(ASSET_MIME);
const verPattern=/^(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})$/;
const shaPattern=/^[0-9a-f]{64}$/;
function compare(a,b){
 if(!verPattern.test(a)||!verPattern.test(b))throw Error('Versione non valida.');
 const x=a.split('.').map(Number),y=b.split('.').map(Number);
 for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]-y[i];return 0;
}
const fileFor=v=>'mr-gos-music-player-apple-'+v+'.json';
const pathFor=n=>new URL(n,SCOPE).href;
const shellResponse=(n,bytes)=>new Response(bytes,{headers:{'Content-Type':ASSET_MIME[n],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
async function digest(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');}
const parse=bytes=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
async function getBytes(url,max,expected){
 const response=await fetch(url,{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
 if(!response.ok)throw Error('HTTP '+response.status);
 const length=response.headers.get('Content-Length');if(length!==null&&Number(length)>max)throw Error('Pacchetto troppo grande.');
 let bytes;
 if(response.body?.getReader){
  const reader=response.body.getReader(),chunks=[];let total=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>max||(expected!==undefined&&total>expected))throw Error('Pacchetto troppo grande.');chunks.push(value);}}
  catch(err){try{await reader.cancel();}catch(_){}throw err;}
  bytes=new Uint8Array(total);let off=0;for(const c of chunks){bytes.set(c,off);off+=c.byteLength;}
 }else bytes=new Uint8Array(await response.arrayBuffer());
 if(!bytes.length||bytes.length>max||(expected!==undefined&&bytes.length!==expected))throw Error('Download incompleto.');
 return bytes;
}
function boot(){return {version:BOOT_VERSION,cache:BOOT_CACHE};}
function validCache(record){
 return record&&typeof record.version==='string'&&verPattern.test(record.version)&&typeof record.cache==='string'&&
  (record.cache===BOOT_CACHE&&record.version===BOOT_VERSION||record.cache.startsWith(PREFIX+'shell:'+record.version+':')&&shaPattern.test(record.cache.slice(-64)));
}
async function activeRelease(){
 try{
  const c=await caches.open(STATE_CACHE),r=await c.match(META);if(r){
   const record=await r.json();
   if(validCache(record)){
    const shell=await caches.open(record.cache);
    const cached=new Set((await shell.keys()).map(r=>r.url));
    if(NAMES.every(n=>cached.has(pathFor(n))))return record;
   }
  }
 }catch(_){}
 return boot();
}
async function checkRelease(){
 const current=await activeRelease();
 const url=CENTRAL+'updates.json?check='+Date.now();
 const doc=parse(await getBytes(url,MAX_INDEX));
 if(doc.schema!==1||!doc.platforms||typeof doc.platforms!=='object')throw Error('Indice degli aggiornamenti non valido.');
 const a=doc.platforms[EDITION];
 if(!a)return {registered:false,available:false,current:current.version};
 if(typeof a.version!=='string'||!verPattern.test(a.version)||a.file!==fileFor(a.version)||!shaPattern.test(a.sha256)||!Number.isSafeInteger(a.size)||a.size<1||a.size>MAX_PACKAGE||typeof a.notes!=='string'||a.notes.length>4000)throw Error('Dati del pacchetto non validi.');
 return {registered:true,current:current.version,available:compare(a.version,current.version)>0,version:a.version,file:a.file,sha256:a.sha256,size:a.size,notes:a.notes};
}
function unpack(pack,version){
 if(pack.schema!==1||pack.version!==version||!pack.assets||typeof pack.assets!=='object'||Array.isArray(pack.assets))throw Error('Pacchetto Apple non valido.');
 const names=Object.keys(pack.assets);
 if(names.length!==NAMES.length||names.some(n=>!NAMES.includes(n)))throw Error('File del programma non riconosciuto.');
 const out=new Map();
 for(const n of NAMES){
  const s=pack.assets[n];
  if(typeof s!=='string'||s.length>Math.ceil(MAX_ASSET/3)*4||s.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))throw Error('File del programma non valido.');
  const raw=atob(s);
  if(!raw.length||raw.length>MAX_ASSET)throw Error('Dimensione del file non valida.');
  const bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  out.set(n,bytes);
 }
 if(parse(out.get('version.json')).version!==version)throw Error('Versione interna non corrispondente.');
 const html=new TextDecoder().decode(out.get('index.html'));
 if(!html.includes('src="./player.js?v='+version+'"')||!html.includes('src="./archive.js?v='+version+'"'))throw Error('File di avvio non corrispondenti.');
 return out;
}
let installingRelease=false;
async function applyRelease(requested){
 if(installingRelease)throw Error('Un aggiornamento è già in corso.');
 installingRelease=true;let candidate=null,committed=false;
 try{
  const active=await activeRelease();
  if(requested===active.version)return {version:active.version};
  const offer=await checkRelease();
  if(!offer.available||offer.version!==requested)throw Error('Ricontrolla gli aggiornamenti prima di installare.');
  const bytes=await getBytes(CENTRAL+offer.file+'?check='+Date.now(),MAX_PACKAGE,offer.size);
  if(await digest(bytes)!==offer.sha256)throw Error('Verifica SHA-256 non riuscita. Il lettore precedente resta disponibile.');
  const assets=unpack(parse(bytes),offer.version);
  candidate=PREFIX+'shell:'+offer.version+':'+offer.sha256;
  await caches.delete(candidate);
  const c=await caches.open(candidate);
  for(const [name,data] of assets)await c.put(pathFor(name),shellResponse(name,data));
  // One atomic pointer write AFTER all verified assets have been stored.
  const state=await caches.open(STATE_CACHE);
  const next={cache:candidate,version:offer.version};
  await state.put(META,new Response(JSON.stringify(next),{headers:{'Content-Type':'application/json'}}));
  committed=true;
  return {version:offer.version};
 }finally{
  if(candidate&&!committed)try{await caches.delete(candidate);}catch(_){}
  installingRelease=false;
 }
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 // Only an intact seed is permitted to replace the earlier service worker.
 const verified=await Promise.all(NAMES.map(async n=>{
  const expected=BOOT_ASSETS[n],bytes=await getBytes(pathFor(n)+'?seed='+expected.sha256,MAX_ASSET,expected.size);
  if(await digest(bytes)!==expected.sha256)throw Error('File iniziale non ancora pubblicato: '+n);
  return [n,bytes];
 }));
 const c=await caches.open(BOOT_CACHE);
 for(const [n,bytes] of verified)await c.put(pathFor(n),shellResponse(n,bytes));
})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{
 const type=event.data?.type,source=event.source;
 if(!source?.url||!source.url.startsWith(SCOPE))return;
 if(type==='SKIP_WAITING'){event.waitUntil(self.skipWaiting());return;}
 const port=event.ports?.[0];if(!port||!['CHECK_RELEASE','APPLY_RELEASE','CURRENT_RELEASE'].includes(type))return;
 event.waitUntil((async()=>{
  try{
   const result=type==='CURRENT_RELEASE'?{version:(await activeRelease()).version}:type==='CHECK_RELEASE'?await checkRelease():await applyRelease(event.data.version);
   port.postMessage({ok:true,...result});
  }catch(err){port.postMessage({ok:false,error:err?.message||String(err)});}
 })());
});
async function lookup(name,version){
 const active=await activeRelease();
 if(!version||version===active.version){
  const r=await (await caches.open(active.cache)).match(pathFor(name));if(r)return r;
 }
 if(version){
  // Versioned entry scripts cannot mix with scripts from a release in another tab.
  if(!verPattern.test(version))return new Response('Versione non valida',{status:400});
  const candidates=(await caches.keys()).filter(k=>k===BOOT_CACHE&&version===BOOT_VERSION||k.startsWith(PREFIX+'shell:'+version+':'));
  for(const key of candidates){const r=await (await caches.open(key)).match(pathFor(name));if(r)return r;}
  if(version!==BOOT_VERSION)return new Response('Versione non disponibile',{status:503});
 }
 // If the OS evicts the cache, use the intact online bootstrap; the player
 // will offer the central release again. Do not clear the user's database.
 const fallback=await (await caches.open(BOOT_CACHE)).match(pathFor(name));
 return fallback||fetch(pathFor(name),{cache:'no-store',credentials:'omit',redirect:'error'});
}
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const url=new URL(event.request.url),scope=new URL(SCOPE);
 if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
 let name=url.pathname.slice(scope.pathname.length);
 if(event.request.mode==='navigate'&&(name===''||name==='index.html')){
  event.respondWith(lookup('index.html'));return;
 }
 if(!NAMES.includes(name))return;
 // The old 0.1.13 button checks this online during migration.
 if(name==='version.json'&&url.searchParams.has('check'))return;
 const version=url.searchParams.get('v');
 if(url.search&&(!version||[...url.searchParams.keys()].some(k=>k!=='v')))return;
 event.respondWith(lookup(name,version));
});
