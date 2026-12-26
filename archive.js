/* Mr Gos Apple: local IndexedDB archive and portable, uncompressed backup.
   No audio, photos, contacts or settings are uploaded to any server. */
(function(global){
'use strict';
const DB_NAME='mr-gos-apple-v1', MAGIC='MRGOSBK1', MAX_HEADER=64*1024*1024, MAX_FILE=2*1024*1024*1024;
const keys=new Set(['stanzaActivePlaylistV1','stanzaAudiobooksHiddenV1','stanzaAudiobooksV1','stanzaLanguage','stanzaMusicAllSettingsV1','stanzaMusicCategoryIconsV1','stanzaMusicDisplayOptionsV1','stanzaMusicPlaylistsV1','stanzaMusicaSosContactsV1','stanzaPhoto1','stanzaPhoto2','stanzaPhoto3','stanzaRadioCustom','stanzaSongCategoriesV1']);
const mime={mp3:'audio/mpeg',m4a:'audio/mp4',m4b:'audio/mp4',ogg:'audio/ogg',wav:'audio/wav',aac:'audio/aac',flac:'audio/flac'};
const request=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error('Archivio non leggibile.'));});
const complete=t=>new Promise((resolve,reject)=>{t.oncomplete=resolve;t.onabort=t.onerror=()=>reject(t.error||Error('Archivio non salvato.'));});
const kindOk=k=>k==='music'||k==='books';
function cleanName(kind,name){
 if(!kindOk(kind))throw Error('Raccolta non valida.');
 name=String(name).normalize('NFC').replace(/[<>:"|?*\/\\\x00-\x1f]/g,'_').trim().replace(/\.+$/,'');
 const ext=name.match(kind==='books'?/\.(mp3|m4a|m4b|ogg|wav|aac|flac)$/i:/\.(mp3|m4a|ogg|wav|aac|flac)$/i);
 if(!ext||name.startsWith('.')||name.length<=ext[0].length)throw Error('Formato audio non supportato.');
 return Array.from(name.slice(0,-ext[0].length)).slice(0,100).join('')+ext[0].toLowerCase();
}
function audioType(name){return mime[name.split('.').pop().toLowerCase()]||'application/octet-stream';}
function niceError(e){return e?.name==='QuotaExceededError'?'Spazio di archiviazione insufficiente. Libera spazio e riprova.':e?.message||String(e);}
async function sameBytes(a,b){
 if(a.size!==b.size)return false;
 const block=1024*1024;
 for(let i=0;i<a.size;i+=block){
  const [x,y]=await Promise.all([a.slice(i,i+block).arrayBuffer(),b.slice(i,i+block).arrayBuffer()]);
  const ax=new Uint8Array(x),ay=new Uint8Array(y);
  for(let j=0;j<ax.length;j++)if(ax[j]!==ay[j])return false;
 }
 return true;
}
function prefsFrom(records){return Object.fromEntries(records.filter(r=>keys.has(r.key)&&typeof r.value==='string').map(r=>[r.key,r.value]));}
function validatePrefs(p){
 if(!p||Object.getPrototypeOf(p)!==Object.prototype)throw Error('Impostazioni del backup non valide.');
 for(const [k,v] of Object.entries(p)){
  if(!keys.has(k)||typeof v!=='string'||v.length>MAX_HEADER)throw Error('Impostazione del backup non valida.');
  if(k.startsWith('stanzaPhoto')){if(!/^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(v))throw Error('Fotografia del backup non valida.');}
  else if(!['stanzaLanguage','stanzaActivePlaylistV1'].includes(k)){
   const data=JSON.parse(v);
   const arrayKeys=['stanzaAudiobooksHiddenV1','stanzaAudiobooksV1','stanzaMusicPlaylistsV1','stanzaMusicaSosContactsV1','stanzaRadioCustom'];
   if(arrayKeys.includes(k)?!Array.isArray(data):!data||typeof data!=='object'||Array.isArray(data))throw Error('Impostazione del backup non valida.');
   if(k==='stanzaMusicPlaylistsV1'&&data.some(p=>!p||typeof p.id!=='string'||typeof p.name!=='string'||!Array.isArray(p.items)||p.items.some(i=>!i||typeof i.filename!=='string'||typeof i.title!=='string')))throw Error('Playlist del backup non valida.');
  }
 }
 return p;
}
async function decodeBackup(file){
 if(!file||file.size<12)throw Error('Questo non è un backup Mr Gos.');
 const first=new Uint8Array(await file.slice(0,12).arrayBuffer());
 if(new TextDecoder().decode(first.slice(0,8))!==MAGIC)throw Error('Questo non è un backup Mr Gos.');
 const len=new DataView(first.buffer).getUint32(8,false);
 if(len<2||len>MAX_HEADER||12+len>file.size)throw Error('Backup incompleto o danneggiato.');
 const header=JSON.parse(await file.slice(12,12+len).text());
 if(header.format!==1||!Array.isArray(header.media)||header.media.length>100000)throw Error('Formato backup non supportato.');
 const prefs=validatePrefs(header.prefs),media=[],seen=new Set();let offset=12+len;
 for(const item of header.media){
  if(!item||!kindOk(item.kind)||typeof item.name!=='string'||cleanName(item.kind,item.name)!==item.name||!Number.isSafeInteger(item.size)||item.size<=0||item.size>MAX_FILE||offset+item.size>file.size)throw Error('File audio del backup non valido.');
  const id=item.kind+'\u0000'+item.name.toLocaleLowerCase();
  if(seen.has(id))throw Error('Il backup contiene file duplicati.');seen.add(id);
  media.push({kind:item.kind,name:item.name,blob:file.slice(offset,offset+item.size,audioType(item.name)),size:item.size});
  offset+=item.size;
 }
 if(offset!==file.size)throw Error('Dimensione del backup non corretta.');
 return {prefs,media};
}
class Archive{
 constructor(db){this.db=db;this.urls=new Map();this.serial=Promise.resolve();}
 static async open(){
  if(!global.indexedDB)throw Error('Il dispositivo non offre un archivio locale compatibile.');
  const r=indexedDB.open(DB_NAME,1);
  r.onupgradeneeded=()=>{const db=r.result;db.createObjectStore('prefs',{keyPath:'key'});const media=db.createObjectStore('media',{keyPath:['kind','name']});media.createIndex('kind','kind');db.createObjectStore('meta',{keyPath:'key'});};
  const db=await request(r);
  db.onversionchange=()=>db.close();
  return new Archive(db);
 }
 runWrite(fn){const job=this.serial.then(fn);this.serial=job.catch(()=>{});return job;}
 async records(store){const t=this.db.transaction(store,'readonly');return request(t.objectStore(store).getAll());}
 async prefs(){return prefsFrom(await this.records('prefs'));}
 async meta(){return Object.fromEntries((await this.records('meta')).map(r=>[r.key,r.value]));}
 writePrefs(changes,dirty=true){
  return this.runWrite(async()=>{const t=this.db.transaction(['prefs','meta'],'readwrite'),done=complete(t),s=t.objectStore('prefs');
   for(const [key,value] of Object.entries(changes)){if(!keys.has(key))continue;if(value===null)s.delete(key);else s.put({key,value:String(value)});}
   if(dirty)t.objectStore('meta').put({key:'changed',value:Date.now()});await done;});
 }
 recordBackup(when){return this.runWrite(async()=>{const t=this.db.transaction('meta','readwrite'),done=complete(t);t.objectStore('meta').put({key:'backedUp',value:when});await done;});}
 async media(kind){const t=this.db.transaction('media','readonly');return request(t.objectStore('media').index('kind').getAll(kind));}
 async list(kind){
  const rows=await this.media(kind),live=new Set(rows.map(r=>kind+'\u0000'+r.name));
  for(const [key,url] of this.urls){if(key.startsWith(kind+'\u0000')&&!live.has(key)){URL.revokeObjectURL(url);this.urls.delete(key);}}
  const files=rows.sort((a,b)=>a.name.localeCompare(b.name)).map(row=>{
   const id=kind+'\u0000'+row.name;let url=this.urls.get(id);
   if(!url){url=URL.createObjectURL(row.blob);this.urls.set(id,url);}return {name:row.name,url};
  });
  return {folder:'Archivio locale Mr Gos / '+(kind==='books'?'Audiolibri':'Brani'),files};
 }
 import(kind,file){
  return this.runWrite(async()=>{
   if(!file||!file.size||file.size>MAX_FILE)throw Error('File vuoto o troppo grande (massimo 2 GB).');
   const name=cleanName(kind,file.name),dot=name.lastIndexOf('.'),stem=name.slice(0,dot),ext=name.slice(dot);
   const rows=await this.media(kind),lookup=new Map(rows.map(r=>[r.name.toLocaleLowerCase(),r]));
   for(let i=1;i<100000;i++){
    const candidate=i===1?name:Array.from(stem).slice(0,Math.max(1,100-String(i).length-3)).join('')+' ('+i+')'+ext;
    const existing=lookup.get(candidate.toLocaleLowerCase());
    if(existing){if(await sameBytes(file,existing.blob))return {name:existing.name,duplicate:true};continue;}
    const t=this.db.transaction(['media','meta'],'readwrite'),done=complete(t);
    t.objectStore('media').add({kind,name:candidate,size:file.size,blob:file.slice(0,file.size,audioType(candidate))});
    t.objectStore('meta').put({key:'changed',value:Date.now()});await done;
    return {name:candidate,duplicate:false};
   }
   throw Error('Troppi file con lo stesso nome.');
  });
 }
 deleteMusic(name,settings){
  return this.runWrite(async()=>{
   const t=this.db.transaction(['media','prefs','meta'],'readwrite'),done=complete(t);
   t.objectStore('media').delete(['music',name]);
   for(const [key,value] of Object.entries(settings)){if(value===null)t.objectStore('prefs').delete(key);else t.objectStore('prefs').put({key,value});}
   t.objectStore('meta').put({key:'changed',value:Date.now()});await done;
   return {...await this.list('music'),settings};
  });
 }
 async backup(){
  await this.serial;
  const t=this.db.transaction(['prefs','media','meta'],'readonly');
  const [prefs,media,meta]=await Promise.all(['prefs','media','meta'].map(k=>request(t.objectStore(k).getAll())));
  const manifest={format:1,created:new Date().toISOString(),prefs:prefsFrom(prefs),media:media.map(r=>({kind:r.kind,name:r.name,size:r.blob.size}))};
  const json=new TextEncoder().encode(JSON.stringify(manifest));if(json.length>MAX_HEADER)throw Error('Impostazioni troppo grandi per il backup.');
  const head=new Uint8Array(12);head.set(new TextEncoder().encode(MAGIC));new DataView(head.buffer).setUint32(8,json.length,false);
  // Blob concatenation keeps media as binary; no Base64 conversion of large audio files.
  return {blob:new Blob([head,json,...media.map(r=>r.blob)],{type:'application/octet-stream'}),count:media.length,changed:meta.find(m=>m.key==='changed')?.value||0};
 }
 restore(decoded){
  return this.runWrite(async()=>{
   // A single transaction: quota errors abort, preserving the previous archive.
   const t=this.db.transaction(['prefs','media','meta'],'readwrite'),done=complete(t);
   for(const key of ['prefs','media','meta'])t.objectStore(key).clear();
   for(const [key,value] of Object.entries(decoded.prefs))t.objectStore('prefs').put({key,value});
   for(const entry of decoded.media)t.objectStore('media').put(entry);
   const now=Date.now();t.objectStore('meta').put({key:'changed',value:now});t.objectStore('meta').put({key:'backedUp',value:now});
   await done;for(const url of this.urls.values())URL.revokeObjectURL(url);this.urls.clear();
  });
 }
}
global.MrGosArchive={Archive,decodeBackup,niceError,cleanName};
})(globalThis);
