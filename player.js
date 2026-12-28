(async function(){

'use strict';
const APP_VERSION='0.1.14';
// Read preferences before inserting any personalised UI.
const applePhone=/iPhone|iPod/i.test(navigator.userAgent)||(/MacIntel/i.test(navigator.platform)&&navigator.maxTouchPoints>1&&Math.min(screen.width,screen.height)<600);
document.documentElement.classList.toggle('apple-phone',applePhone);
const appleTouch=applePhone||/iPad/i.test(navigator.userAgent)||(/MacIntel/i.test(navigator.platform)&&navigator.maxTouchPoints>1);
document.documentElement.classList.toggle('apple-touch',appleTouch);
let archive=null,localSession=null,appPrefs=Object.create(null),unsaved=new Map(),storageFailure=false;
let backupDirty=false,backupLast=0,backupCount=0,offlineReady=false,persisted=false;
const offlineStatus=document.getElementById('offline-status');
function updateTopStatus(){
 const t=storageFailure?'Errore nel salvataggio: apri Impostazioni e prepara un backup.':!archive?'Archivio non disponibile. Apri da Safari con HTTPS.':!offlineReady?'Archivio locale pronto · verifica preparazione offline.':persisted?'Pronto offline · archivio persistente':'Pronto offline · conserva una copia di backup';
 offlineStatus.textContent=t;
 const reminder=document.getElementById('backup-reminder');
 reminder.hidden=!archive||!backupDirty;
}
try{
 if(!isSecureContext)throw Error('Apri Mr Gos da un indirizzo HTTPS.');
 archive=await MrGosArchive.Archive.open();Object.assign(appPrefs,await archive.prefs());
 const meta=await archive.meta();backupLast=Number(meta.backedUp)||0;
 backupDirty=Number(meta.changed||0)>backupLast||(Number(meta.changed||0)>0&&Date.now()-backupLast>7*86400000);
 localSession={version:APP_VERSION,token:'apple-local'};
}catch(error){console.warn(error);archive=null;offlineStatus.textContent=error.message;}
updateTopStatus();
let prefPending=Promise.resolve(),restoring=false;
function writePreference(key,value){
 if(!localSession||restoring)throw Error('Archivio locale non disponibile durante il ripristino.');
 if(value===null)delete appPrefs[key];else appPrefs[key]=value;
 unsaved.set(key,value);backupDirty=true;updateTopStatus();
 const changes={[key]:value};
 const job=archive.writePrefs(changes).then(()=>{if(unsaved.get(key)===value)unsaved.delete(key);if(!unsaved.size){storageFailure=false;updateTopStatus();}}).catch(err=>{storageFailure=true;updateTopStatus();console.warn(MrGosArchive.niceError(err));});
 prefPending=job;
}
async function flushPreferences(){
 await prefPending;
 if(unsaved.size){const changes=Object.fromEntries(unsaved);await archive.writePrefs(changes);for(const [k,v] of Object.entries(changes))if(unsaved.get(k)===v)unsaved.delete(k);storageFailure=unsaved.size>0;updateTopStatus();}
}
const deviceStorage={getItem(key){return Object.prototype.hasOwnProperty.call(appPrefs,key)?appPrefs[key]:null;},setItem(key,value){writePreference(key,String(value));},removeItem(key){writePreference(key,null);}};
const $=id=>document.getElementById(id);
const audio=$('audio'); audio.preload='metadata';
const presets=[]; // Nessuna stazione preimpostata: ogni utente sceglie le proprie.
let hls=null, activeRadioButton=null, activeRadioName='', songs=[], activeCategory='all', currentSong=-1, shuffle=false, playlists=[], activePlaylistId='p1', organizing=false, songsExpanded=true, playbackContext='songs', currentQueueIndex=-1;
let savedSongCategories={};
try{savedSongCategories=JSON.parse(deviceStorage.getItem('stanzaSongCategoriesV1')||'{}')||{};}catch(_){savedSongCategories={};}
const categoryMap={};
function statusRadio(name,msg,playing=false){$('current-name').textContent=name;$('radio-state').textContent=msg.toUpperCase();$('radio-display').classList.toggle('playing',playing);}
function clearStream(){if(hls){hls.destroy();hls=null;}audio.pause();audio.removeAttribute('src');audio.load();}
function markRadioButton(button){if(activeRadioButton){activeRadioButton.classList.remove('active');activeRadioButton.setAttribute('aria-pressed','false');}activeRadioButton=button||null;if(activeRadioButton){activeRadioButton.classList.add('active');activeRadioButton.setAttribute('aria-pressed','true');}}
function playStation(station,button){clearStream();markRadioButton(button);activeRadioName=station.name;currentSong=-1;$('song-now').textContent='LIVE RADIO · '+station.name;$('music-status').textContent='The selected station is using the audio player.';statusRadio(station.name,'Connecting…',false);const url=station.url.trim(),isHls=/\.m3u8(?:$|\?)/i.test(url);
function direct(){audio.src=url;audio.load();audio.play().then(()=>statusRadio(station.name,'LIVE · WEB RADIO',true)).catch(()=>statusRadio(station.name,'Could not start: check that this is a direct audio stream URL',false));}
if(isHls&&window.Hls&&Hls.isSupported()){hls=new Hls();hls.loadSource(url);hls.attachMedia(audio);hls.on(Hls.Events.MANIFEST_PARSED,()=>audio.play().then(()=>statusRadio(station.name,'LIVE · WEB RADIO',true)).catch(()=>statusRadio(station.name,'Press Play to listen',false)));hls.on(Hls.Events.ERROR,(_e,d)=>{if(d&&d.fatal)statusRadio(station.name,'Live stream unavailable: try the station direct audio URL',false);});}
else if(isHls&&!audio.canPlayType('application/vnd.apple.mpegurl'))statusRadio(station.name,'Stream HLS non supportato in questa prova; usa un indirizzo audio diretto',false);else direct();}
function radioLogoWords(){
 const words={
 it:{choose:'Scegli logo',change:'Cambia logo',remove:'Rimuovi stazione',loading:'Salvataggio logo…',saved:'Logo salvato sul dispositivo.',invalid:'Scegli un’immagine PNG, JPG o WebP (massimo 10 MB).',error:'Impossibile salvare il logo.',changed:'L’elenco delle stazioni è cambiato. Riprova.'},
 en:{choose:'Choose logo',change:'Change logo',remove:'Remove station',loading:'Saving logo…',saved:'Logo saved on this device.',invalid:'Choose a PNG, JPG or WebP image (up to 10 MB).',error:'Could not save the logo.',changed:'The station list changed. Try again.'},
 fr:{choose:'Choisir le logo',change:'Changer le logo',remove:'Supprimer la station',loading:'Enregistrement du logo…',saved:'Logo enregistré sur cet appareil.',invalid:'Choisissez une image PNG, JPG ou WebP (10 Mo maximum).',error:'Impossible d’enregistrer le logo.',changed:'La liste des stations a changé. Réessayez.'},
 de:{choose:'Logo auswählen',change:'Logo ändern',remove:'Sender entfernen',loading:'Logo wird gespeichert…',saved:'Logo auf diesem Gerät gespeichert.',invalid:'Wähle ein PNG-, JPG- oder WebP-Bild (maximal 10 MB).',error:'Logo konnte nicht gespeichert werden.',changed:'Die Senderliste wurde geändert. Versuche es erneut.'},
 es:{choose:'Elegir logo',change:'Cambiar logo',remove:'Eliminar emisora',loading:'Guardando logo…',saved:'Logo guardado en este dispositivo.',invalid:'Elige una imagen PNG, JPG o WebP (máximo 10 MB).',error:'No se pudo guardar el logo.',changed:'La lista de emisoras ha cambiado. Inténtalo de nuevo.'},
 zh:{choose:'选择台标',change:'更换台标',remove:'移除电台',loading:'正在保存台标…',saved:'台标已保存在此设备上。',invalid:'请选择 PNG、JPG 或 WebP 图片（最大 10 MB）。',error:'无法保存台标。',changed:'电台列表已更改，请重试。'}
 };return words[$('app-language')?.value]||words.it;
}
function isLocalRadioLogo(value){
 return typeof value==='string'&&value.length<=700000&&/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}
function radioLogoStatus(message){
 const el=$('radio-logo-status');if(el)el.textContent=message;
}
function prepareRadioLogo(file){
 return new Promise((resolve,reject)=>{
  if(!file||file.size<1||file.size>10*1024*1024||!(file.type?['image/png','image/jpeg','image/webp'].includes(file.type):/\.(png|jpe?g|webp)$/i.test(file.name))){reject(Error('invalid'));return;}
  const reader=new FileReader();reader.onerror=()=>reject(Error('read'));
  reader.onload=()=>{
   const img=new Image();img.onerror=()=>reject(Error('decode'));
   img.onload=()=>{
    try{
     if(!img.naturalWidth||!img.naturalHeight)throw Error('decode');
     const scale=Math.min(1,300/img.naturalWidth,300/img.naturalHeight);
     const canvas=document.createElement('canvas');
     canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
     canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
     const ctx=canvas.getContext('2d');if(!ctx)throw Error('canvas');
     ctx.drawImage(img,0,0,canvas.width,canvas.height);
     const value=canvas.toDataURL('image/png');if(!isLocalRadioLogo(value))throw Error('size');
     resolve(value);
    }catch(err){reject(err);}
   };
   img.src=reader.result;
  };reader.readAsDataURL(file);
 });
}
async function setRadioLogo(index,expected,file){
 if(!file)return false;
 radioLogoStatus(radioLogoWords().loading);
 try{
  const data=await prepareRadioLogo(file);
  const next=customStations();
  // Image decoding is asynchronous. Never apply a logo to a different station if the list changed.
  if(!next[index]||JSON.stringify(next)!==expected){radioLogoStatus(radioLogoWords().changed);return false;}
  next[index]={...next[index],logo:data};
  if(!saveCustom(next)){radioLogoStatus(radioLogoWords().error);return false;}
  renderCustom();radioLogoStatus(radioLogoWords().saved);return true;
 }catch(err){radioLogoStatus(err.message==='invalid'?radioLogoWords().invalid:radioLogoWords().error);return false;}
}
function makeStationButton(station){
 const b=document.createElement('button');b.type='button';b.className='station';
 b.setAttribute('aria-label','Ascolta '+station.name);b.setAttribute('aria-pressed','false');
 b.dataset.stationName=station.name;b.dataset.stationUrl=station.url;
 const img=document.createElement('img');img.alt='Logo '+station.name;
 img.src=isLocalRadioLogo(station.logo)?station.logo:'https://www.google.com/s2/favicons?domain='+encodeURIComponent(station.domain||'')+'&sz=128';
 img.onerror=()=>{img.style.display='none';};
 const label=document.createElement('span');label.textContent=station.short||station.name;
 b.append(img,label);b.addEventListener('click',()=>playStation(station,b));return b;
}
// Le stazioni personali vengono mostrate soltanto dopo essere state aggiunte nelle Impostazioni.
function customStations(){try{return JSON.parse(deviceStorage.getItem('stanzaRadioCustom')||'[]').filter(s=>s&&typeof s.name==='string'&&typeof s.url==='string');}catch(_){return [];}}
function saveCustom(list){try{deviceStorage.setItem('stanzaRadioCustom',JSON.stringify(list));return true;}catch(_){alert('Impossibile salvare le stazioni radio sul disco. Riprova.');return false;}}
function renderCustom(){const box=$('custom-stations');const previous=activeRadioButton?{name:activeRadioButton.dataset.stationName,url:activeRadioButton.dataset.stationUrl}:null;let selected=null;box.replaceChildren();const list=customStations();if(!list.length){const note=document.createElement('p');note.className='note';note.textContent=({it:'Non hai ancora aggiunto stazioni radio. Apri le Impostazioni per aggiungere le tue radio preferite.',en:'No radio stations yet. Open Settings to add your favourite stations.',fr:'Aucune station radio pour le moment. Ouvrez les paramètres pour ajouter vos stations préférées.',de:'Noch keine Radiosender. Öffne die Einstellungen und füge deine Lieblingssender hinzu.',es:'Aún no hay emisoras. Abre Ajustes para añadir tus emisoras favoritas.',zh:'尚未添加电台。请打开设置并添加喜欢的电台。'}[document.getElementById('app-language')?.value||'en']);box.appendChild(note);}else list.forEach(s=>{const b=makeStationButton(s);b.style.textAlign='center';box.appendChild(b);if(previous&&!selected&&s.name===previous.name&&s.url===previous.url)selected=b;});if(previous)markRadioButton(selected);renderStationSettings();}
function renderStationSettings(){const box=$('settings-stations');if(!box)return;box.replaceChildren();const list=customStations();if(!list.length){const note=document.createElement('p');note.className='note';note.textContent=({it:'Nessuna stazione aggiunta. Aggiungi la tua prima radio qui sotto.',en:'No stations added yet. Add your first radio below.',fr:'Aucune station ajoutée. Ajoutez votre première radio ci-dessous.',de:'Noch keine Sender hinzugefügt. Füge unten deinen ersten Sender hinzu.',es:'No hay emisoras añadidas. Añade tu primera emisora abajo.',zh:'尚未添加电台。请在下方添加第一个电台。'}[document.getElementById('app-language')?.value||'en']);box.appendChild(note);return;}const expected=JSON.stringify(list),w=radioLogoWords();
 list.forEach((s,i)=>{
  const row=document.createElement('div');row.className='settings-station-row';
  const info=document.createElement('div');info.className='station-settings-info';
  if(isLocalRadioLogo(s.logo)){const preview=document.createElement('img');preview.className='station-logo-preview';preview.src=s.logo;preview.alt='';info.appendChild(preview);}
  const name=document.createElement('span');name.textContent=s.name;info.appendChild(name);
  const actions=document.createElement('div');actions.className='station-settings-actions';
  const file=document.createElement('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';file.hidden=true;
  const choose=document.createElement('button');choose.type='button';choose.className='remove-button';
  choose.textContent=isLocalRadioLogo(s.logo)?w.change:w.choose;choose.setAttribute('aria-label',choose.textContent+' — '+s.name);
  choose.addEventListener('click',()=>file.click());
  file.addEventListener('change',async()=>{const f=file.files&&file.files[0];file.value='';if(!f)return;choose.disabled=true;try{await setRadioLogo(i,expected,f);}finally{choose.disabled=false;}});
  const del=document.createElement('button');del.type='button';del.className='remove-button';del.textContent=w.remove;
  del.addEventListener('click',()=>{const a=customStations();if(JSON.stringify(a)!==expected){radioLogoStatus(radioLogoWords().changed);renderCustom();return;}a.splice(i,1);if(saveCustom(a)){if(activeRadioName===s.name)stopRadio();renderCustom();radioLogoStatus('');}});
  actions.append(choose,del,file);row.append(info,actions);box.appendChild(row);
 });
}
$('add-station-form').addEventListener('submit',e=>{e.preventDefault();const name=$('station-name').value.trim(),url=$('station-url').value.trim();if(!name||!/^https?:\/\//i.test(url)){statusRadio('Invalid details','Enter a station name and an http/https URL');return;}const list=customStations();let domain='';try{domain=new URL(url).hostname;}catch(_){statusRadio('Invalid URL','Enter a valid stream URL.');return;}list.push({name,url,short:name,domain});if(saveCustom(list)){renderCustom();$('add-station-form').reset();statusRadio('Station added','Saved. Click its icon to test it.');}});
function stopRadio(){clearStream();markRadioButton(null);activeRadioName='';statusRadio('Choose a station','Radio stopped',false);$('song-now').textContent='Choose a song from the list';$('music-status').textContent='Radio stopped. You can choose an MP3 track.';}
$('stop-radio').addEventListener('click',stopRadio);$('volume').addEventListener('input',e=>{$('volume-label').textContent=e.target.value+'%';audio.volume=Number(e.target.value)/100;});audio.volume=.7;audio.addEventListener('playing',()=>{$('radio-display').classList.add('playing');if(activeRadioName)statusRadio(activeRadioName,'LIVE · WEB RADIO',true);});audio.addEventListener('pause',()=>{$('radio-display').classList.remove('playing');});audio.addEventListener('waiting',()=>{$('radio-display').classList.remove('playing');});audio.addEventListener('ended',()=>{$('radio-display').classList.remove('playing');});audio.addEventListener('error',()=>{ $('radio-display').classList.remove('playing');if(activeRadioName)statusRadio(activeRadioName,'Errore di riproduzione o collegamento non disponibile',false);});renderCustom();
function prettyName(filename){return filename.replace(/\.mp3$/i,'').replace(/^\d+\s*[-._]?\s*/,'').replace(/[_]+/g,' ').trim();}
function songCategories(song){const key=song.filename.toLocaleLowerCase('it');return Array.isArray(savedSongCategories[key])?savedSongCategories[key]:(categoryMap[key]||[]);}
function saveSongCategories(){try{deviceStorage.setItem('stanzaSongCategoriesV1',JSON.stringify(savedSongCategories));}catch(_){$('music-status').textContent='Non riesco a salvare le categorie sul disco.';}}

function musicDeleteWords(){
 const words={
 it:['Elimina brano','Eliminare definitivamente questo brano da Brani e da tutte le playlist? I file originali fuori dall’archivio Mr Gos non verranno toccati.','Brano eliminato dall’archivio e dalle playlist: ','Impossibile eliminare il brano: ','Attendi la fine dell’importazione.','Scegli un brano dalla lista'],
 en:['Delete song','Permanently delete this song from Brani and every playlist? Original files outside the Mr Gos archive will not be touched.','Song deleted from archive and playlists: ','Could not delete the song: ','Wait until importing finishes.','Choose a song from the list'],
 fr:['Supprimer le morceau','Supprimer définitivement ce morceau de Brani et de toutes les listes ? Les originaux hors de Mr Gos ne seront pas modifiés.','Morceau supprimé : ','Suppression impossible : ','Attendez la fin de l’importation.','Choisissez un morceau'],
 de:['Titel löschen','Diesen Titel dauerhaft aus Brani und allen Wiedergabelisten löschen? Originaldateien außerhalb von Mr Gos bleiben unberührt.','Titel gelöscht: ','Löschen fehlgeschlagen: ','Warte auf das Ende des Imports.','Wähle einen Titel'],
 es:['Eliminar canción','¿Eliminar definitivamente esta canción de Brani y de todas las listas? Los originales fuera de Mr Gos no se modificarán.','Canción eliminada: ','No se pudo eliminar: ','Espera a que termine la importación.','Elige una canción'],
 zh:['删除歌曲','永久删除 Brani 文件夹中的此歌曲并从所有播放列表移除？Mr Gos 档案之外的原始文件不受影响。','已删除歌曲：','删除失败：','请等待导入完成。','请选择歌曲']
 };
 return words[window.__stanzaLanguage]||words.en;
}
function makeDeleteButton(song){
 const b=document.createElement('button');b.type='button';b.className='song-delete';
 b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V3h8v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg>';
 b.dataset.songTitle=song.title;b.title=musicDeleteWords()[0];b.setAttribute('aria-label',b.title+': '+song.title);
 b.addEventListener('click',()=>deleteMusic(song));return b;
}
async function deleteMusic(song){
 const w=musicDeleteWords(),status=$('music-status');
 if(!localSession||!song.local||!song.filename.startsWith('local-folder-'))return;
 if(importing||libraryLoading||booksImporting||backupBusy||deleting){status.textContent=w[4];return;}
 if(!confirm(song.title+'\n\n'+w[1]))return;
 let result;deleting=true;
 try{
  await flushPreferences();
  const pk='stanzaMusicPlaylistsV1',ck='stanzaSongCategoriesV1',settings={};
  if(appPrefs[pk]){const lists=JSON.parse(appPrefs[pk]);for(const p of lists)p.items=p.items.filter(i=>i.filename!==song.filename);settings[pk]=JSON.stringify(lists);}
  if(appPrefs[ck]){const cats=JSON.parse(appPrefs[ck]);for(const k of Object.keys(cats))if(k.toLocaleLowerCase('it')===song.filename.toLocaleLowerCase('it'))delete cats[k];settings[ck]=JSON.stringify(cats);}
  result=await archive.deleteMusic(song.filename.slice('local-folder-'.length),settings);
  backupDirty=true;updateTopStatus();
 }catch(err){status.textContent=w[3]+err.message;alert(status.textContent);return;}finally{deleting=false;}
 const previous=songs[currentSong]?.filename;
 const deletedCurrent=previous===song.filename&&!activeRadioName&&(playbackContext==='songs'||playbackContext==='queue');
 if(deletedCurrent){clearStream();playbackContext='songs';currentQueueIndex=-1;$('song-now').textContent=w[5];}
 for(const [key,value] of Object.entries(result.settings)){if(value===null)delete appPrefs[key];else appPrefs[key]=value;}
 savedSongCategories=JSON.parse(deviceStorage.getItem('stanzaSongCategoriesV1')||'{}');
 songs=result.files.map(file=>({filename:'local-folder-'+file.name,title:prettyName(file.name.replace(/\.(mp3|m4a|ogg|wav|aac|flac)$/i,''))||file.name,url:file.url,local:true}));
 currentSong=previous?songs.findIndex(s=>s.filename===previous):-1;
 loadPlaylists();
 if(playbackContext==='queue'&&previous)currentQueueIndex=activePlaylist()?.items.findIndex(i=>i.filename===previous)??-1;
 renderSongs();renderPlaylists();
 $('local-folder-status').textContent='Archivio: '+result.folder+' · '+songs.length+' brani';
 status.textContent=w[2]+song.title;
}
function renderSongs(){const list=$('song-list');list.replaceChildren();list.classList.toggle('organizing',organizing);let categoryNames={international:'International',italian:'Italian',classic:'Classics 70s–90s'};try{const custom=JSON.parse(deviceStorage.getItem('stanzaMusicAllSettingsV1')||'null');if(custom&&typeof custom==='object'){for(const k of Object.keys(categoryNames)){if(typeof custom[k]==='string'&&custom[k].trim())categoryNames[k]=custom[k].trim();}}}catch(_){}const visible=songs.map((song,index)=>({song,index})).filter(({song})=>activeCategory==='all'||songCategories(song).includes(activeCategory));visible.forEach(({song,index},n)=>{const li=document.createElement('li');const b=document.createElement('button');b.type='button';b.className='song-button'+(playbackContext==='songs'&&index===currentSong?' active':'');const no=document.createElement('span');no.className='song-number';no.textContent=String(n+1).padStart(2,'0');const title=document.createElement('span');title.className='song-title';title.textContent=song.title;const play=document.createElement('span');play.className='play-symbol';play.textContent=playbackContext==='songs'&&index===currentSong?'♫':'▶';b.append(no,title,play);b.addEventListener('click',()=>playSong(index));const add=document.createElement('button');add.type='button';add.className='add-song';add.textContent='＋';add.title='Aggiungi alla playlist';add.setAttribute('aria-label','Aggiungi '+song.title+' alla playlist');add.addEventListener('click',()=>addQueue(song));li.append(b,add);if(song.local&&localSession)li.appendChild(makeDeleteButton(song));if(organizing){const tools=document.createElement('div');tools.className='song-categories';[['international',categoryNames.international],['italian',categoryNames.italian],['classic',categoryNames.classic]].forEach(([key,label])=>{const lab=document.createElement('label'),cb=document.createElement('input');cb.type='checkbox';cb.checked=songCategories(song).includes(key);cb.addEventListener('change',()=>{const name=song.filename.toLocaleLowerCase('it');const chosen=songCategories(song).slice();if(cb.checked&&!chosen.includes(key))chosen.push(key);if(!cb.checked){const at=chosen.indexOf(key);if(at>=0)chosen.splice(at,1);}savedSongCategories[name]=chosen;saveSongCategories();});lab.append(cb,document.createTextNode(label));tools.appendChild(lab);});li.appendChild(tools);}list.appendChild(li);});$('song-count').textContent=visible.length+(visible.length===1?' brano':' brani');if(!visible.length)$('music-status').textContent=activeCategory==='all'?'Nessun brano trovato.':'Nessun brano in questa categoria: premi «Organizza canzoni» e assegna i brani a questa categoria.';}
function playSong(index){if(index<0||index>=songs.length)return;playbackContext='songs';currentQueueIndex=-1;clearStream();markRadioButton(null);activeRadioName='';currentSong=index;const song=songs[index];$('song-now').textContent=song.title;$('music-status').textContent='Riproduzione: '+song.title;audio.src=song.url;audio.load();audio.play().catch(()=>{$('music-status').textContent='Premi Play nel lettore audio per ascoltare '+song.title+'.';});statusRadio('Modalità musica','Lettore MP3 selezionato',false);renderSongs();renderPlaylists();}
function playQueueItem(index){const p=activePlaylist();if(!p||index<0||index>=p.items.length)return;const item=p.items[index];const song=songs.find(s=>s.filename===item.filename);if(!song){$('music-status').textContent='Il brano «'+item.title+'» non è presente nell’archivio. Controlla la cartella Brani.';return;}playbackContext='queue';currentQueueIndex=index;currentSong=songs.indexOf(song);clearStream();markRadioButton(null);activeRadioName='';$('song-now').textContent=song.title;$('music-status').textContent='Playlist: '+song.title;audio.src=song.url;audio.load();audio.play().catch(()=>{$('music-status').textContent='Premi Play nel lettore audio per ascoltare '+song.title+'.';});statusRadio('Modalità musica','Playlist selezionata',false);renderSongs();renderPlaylists();}
// Tutti i brani usa la cartella Brani sul disco, non file temporanei.
const fileInput=$('local-music-files'), importButton=$('add-local-music');
let importing=false,libraryLoading=false,deleting=false,backupBusy=false;
async function localApi(path,options={}){
 if(!archive)throw Error('Archivio locale non disponibile.');
 if(path==='/api/music')return archive.list('music');
 if(path==='/api/books')return archive.list('books');
 if(path.startsWith('/api/import?')){
  const args=new URLSearchParams(path.split('?')[1]);
  try{const result=await archive.import(args.get('kind'),options.body);if(!result.duplicate){backupDirty=true;updateTopStatus();}return result;}
  catch(err){throw Error(MrGosArchive.niceError(err));}
 }
 throw Error('Richiesta non supportata.');
}
function showAllMusic(){
  activeCategory='all';songsExpanded=true;$('song-list').hidden=false;
  $('organize-help').hidden=!organizing;
  $('show-all-songs').setAttribute('aria-expanded','true');
  $('show-all-songs').classList.add('active');
  document.querySelectorAll('.music-category').forEach(b=>b.classList.remove('active'));
  syncMainUiWords();
}
async function loadSongs(){
  if(!localSession){
    $('local-folder-status').textContent='Apri il lettore da Safari tramite il suo indirizzo HTTPS.';
    $('music-status').textContent='Archivio locale non raggiungibile.';
    return;
  }
  libraryLoading=true;importButton.disabled=true;
  try{
    const previous=songs[currentSong]?.filename;
    const library=await localApi('/api/music');
    songs=library.files.map(file=>({filename:'local-folder-'+file.name,title:prettyName(file.name.replace(/\.(mp3|m4a|ogg|wav|aac|flac)$/i,''))||file.name,url:file.url,local:true}));
    currentSong=previous?songs.findIndex(song=>song.filename===previous):-1;
    showAllMusic();renderSongs();renderPlaylists();
    $('local-folder-status').textContent='Archivio: '+library.folder+' · '+songs.length+' brani';
    $('music-status').textContent=songs.length?'Scegli un brano o aggiungilo alla playlist.':'Archivio vuoto. Premi «Aggiungi musica» per iniziare.';
  }catch(err){
    $('music-status').textContent='Impossibile leggere l’archivio: '+err.message;
  }finally{libraryLoading=false;importButton.disabled=importing||!localSession;}
}
importButton.addEventListener('click',()=>{if(!importing&&!libraryLoading&&!booksImporting&&!backupBusy&&!deleting&&localSession)fileInput.click();});
fileInput.addEventListener('change',async e=>{
  const selected=Array.from(e.target.files||[]);e.target.value='';
  const files=selected.filter(file=>/\.(mp3|m4a|ogg|wav|aac|flac)$/i.test(file.name));
  if(!files.length){$('music-status').textContent='Nessun file audio supportato selezionato.';return;}
  if(importing||booksImporting||backupBusy||deleting||!localSession)return;
  importing=true;importButton.disabled=true;
  let added=0,duplicates=0,failed=[];
  try{
    for(let i=0;i<files.length;i++){
      const file=files[i];
      $('music-status').textContent='Copia in corso '+(i+1)+'/'+files.length+': '+file.name;
      try{
        const result=await localApi('/api/import?kind=music&name='+encodeURIComponent(file.name),{
          method:'POST',headers:{'Content-Type':'application/octet-stream','X-MrGos-Token':localSession.token},body:file
        });
        if(result.duplicate)duplicates++;else added++;
      }catch(err){failed.push(file.name+': '+err.message);}
    }
    await loadSongs();
    $('music-status').textContent='Aggiunti '+added+' brani · '+duplicates+' già presenti · '+(failed.length+selected.length-files.length)+' non importati.'+(failed.length?' '+failed.join(' | '):'');
  }finally{importing=false;importButton.disabled=!localSession;}
});
const mainUiWords={
 it:{show:'Tutti i brani',hide:'Nascondi tutti i brani',organize:'✎ Organizza canzoni',finish:'✓ Fine organizzazione'},
 en:{show:'All songs',hide:'Hide all songs',organize:'✎ Organize songs',finish:'✓ Finish organizing'},
 fr:{show:'Tous les morceaux',hide:'Masquer tous les morceaux',organize:'✎ Organiser les morceaux',finish:'✓ Terminer l’organisation'},
 de:{show:'Alle Titel',hide:'Alle Titel ausblenden',organize:'✎ Titel organisieren',finish:'✓ Organisation beenden'},
 es:{show:'Todas las canciones',hide:'Ocultar todas las canciones',organize:'✎ Organizar canciones',finish:'✓ Terminar organización'},
 zh:{show:'所有歌曲',hide:'隐藏所有歌曲',organize:'✎ 管理歌曲',finish:'✓ 完成整理'}
};
function syncMainUiWords(){const w=mainUiWords[window.__stanzaLanguage||'en']||mainUiWords.en;const all=document.getElementById('show-all-songs'),org=document.getElementById('organize-songs');if(all)all.textContent=songsExpanded?w.hide:w.show;if(org)org.textContent=organizing?w.finish:w.organize;}
document.querySelectorAll('.music-category').forEach(b=>b.addEventListener('click',()=>{activeCategory=b.dataset.category;songsExpanded=true;$('song-list').hidden=false;$('organize-help').hidden=!organizing;syncMainUiWords();$('show-all-songs').setAttribute('aria-expanded','true');document.querySelectorAll('.music-category').forEach(x=>x.classList.toggle('active',x===b));$('show-all-songs').classList.remove('active');renderSongs();}));$('show-all-songs').addEventListener('click',()=>{songsExpanded=!songsExpanded;$('song-list').hidden=!songsExpanded;$('organize-help').hidden=!organizing||!songsExpanded;syncMainUiWords();$('show-all-songs').setAttribute('aria-expanded',String(songsExpanded));$('show-all-songs').classList.toggle('active',songsExpanded);if(songsExpanded){activeCategory='all';document.querySelectorAll('.music-category').forEach(x=>x.classList.remove('active'));renderSongs();}});$('organize-songs').addEventListener('click',()=>{organizing=!organizing;$('organize-songs').classList.toggle('active',organizing);syncMainUiWords();$('organize-help').hidden=!organizing||!songsExpanded;$('song-list').hidden=!songsExpanded;renderSongs();});
function loadPlaylists(){try{playlists=JSON.parse(deviceStorage.getItem('stanzaMusicPlaylistsV1')||'[]');if(!Array.isArray(playlists))playlists=[];}catch(_){playlists=[];}if(!playlists.length)playlists=[{id:'p1',name:'La mia playlist',items:[]}];activePlaylistId=deviceStorage.getItem('stanzaActivePlaylistV1');if(!playlists.some(p=>p.id===activePlaylistId))activePlaylistId=playlists[0].id;renderPlaylists();}
function savePlaylists(){try{deviceStorage.setItem('stanzaMusicPlaylistsV1',JSON.stringify(playlists));deviceStorage.setItem('stanzaActivePlaylistV1',activePlaylistId);}catch(_){alert('Impossibile salvare la playlist sul disco. Riprova prima di chiudere il lettore.');}}
function activePlaylist(){return playlists.find(p=>p.id===activePlaylistId)||playlists[0];}
function renderPlaylists(){const sel=$('playlist-select');sel.replaceChildren();playlists.forEach(p=>{const o=document.createElement('option');o.value=p.id;o.textContent=p.name;sel.appendChild(o);});sel.value=activePlaylistId;const p=activePlaylist(),list=$('my-playlist');list.replaceChildren();(p?.items||[]).forEach((item,i)=>{const li=document.createElement('li');if(playbackContext==='queue'&&i===currentQueueIndex)li.classList.add('active');const play=document.createElement('button');play.type='button';play.className='queue-play';play.textContent=(i+1)+'. '+item.title;play.style.cssText='border:0;background:transparent;color:inherit;cursor:pointer;text-align:left;font:inherit';play.addEventListener('click',()=>playQueueItem(i));const rem=document.createElement('button');rem.type='button';rem.className='remove-button';rem.textContent='Rimuovi';rem.addEventListener('click',()=>{p.items.splice(i,1);savePlaylists();renderPlaylists();});li.append(play,rem);list.appendChild(li);});$('queue-count').textContent=(p?.items.length||0)+' brani';$('queue-empty').hidden=!!p?.items.length;}
function addQueue(song){const p=activePlaylist();if(!p.items.some(x=>x.filename===song.filename))p.items.push({filename:song.filename,title:song.title});savePlaylists();renderPlaylists();$('music-status').textContent='Aggiunto alla playlist: '+song.title;}
$('create-playlist').addEventListener('click',()=>{const name=$('playlist-name').value.trim();if(!name){$('music-status').textContent='Scrivi un nome per la playlist.';return;}const id='p'+Date.now();playlists.push({id,name:name.slice(0,60),items:[]});activePlaylistId=id;$('playlist-name').value='';savePlaylists();renderPlaylists();});$('playlist-select').addEventListener('change',e=>{activePlaylistId=e.target.value;savePlaylists();renderPlaylists();});$('delete-playlist').addEventListener('click',()=>{const p=activePlaylist();if(!p){$('music-status').textContent='No playlist selected.';return;}if(!confirm('Eliminare la playlist «'+p.name+'»? I file MP3 non verranno cancellati.'))return;if(playbackContext==='queue'){audio.pause();currentQueueIndex=-1;playbackContext='songs';}playlists=playlists.filter(x=>x.id!==activePlaylistId);if(!playlists.length)playlists=[{id:'p'+Date.now(),name:'La mia playlist',items:[]}];activePlaylistId=playlists[0].id;savePlaylists();renderPlaylists();$('music-status').textContent='Playlist deleted. Music files were not changed.';});
$('shuffle-songs').addEventListener('click',()=>{if(!songs.length){$('music-status').textContent='Wait for the song list to load.';return;}const pool=songs.map((s,i)=>({s,i})).filter(({s})=>activeCategory==='all'||songCategories(s).includes(activeCategory));if(!pool.length)return;const pick=pool[Math.floor(Math.random()*pool.length)];playSong(pick.i);$('shuffle-songs').classList.add('active');});audio.addEventListener('ended',()=>{if(activeRadioName)return;if(playbackContext==='queue'){const p=activePlaylist();if(p&&currentQueueIndex+1<p.items.length)playQueueItem(currentQueueIndex+1);else $('music-status').textContent='Playlist finished.';return;}if(currentSong>=0){const pool=songs.map((s,i)=>({s,i})).filter(({s})=>activeCategory==='all'||songCategories(s).includes(activeCategory));const at=pool.findIndex(x=>x.i===currentSong);if(at>=0&&at+1<pool.length)playSong(pool[at+1].i);}});

// A constrained layout preserves each photograph's shape without cropping.
function fitPhotoSizes(width,height,ratios,gap){
 const available=Math.max(0,height-gap*(ratios.length-1)),weights=[1.5,1,1];
 const caps=ratios.map(r=>Math.max(0,(width-4)/r+4));
 const heights=ratios.map(()=>0);let remaining=available,open=ratios.map((_,i)=>i);
 while(open.length){
  const total=open.reduce((n,i)=>n+weights[i],0);
  const capped=open.filter(i=>caps[i]<=remaining*weights[i]/total);
  if(!capped.length){for(const i of open)heights[i]=Math.max(0,remaining*weights[i]/total);break;}
  for(const i of capped){heights[i]=caps[i];remaining-=caps[i];}
  open=open.filter(i=>!capped.includes(i));
 }
 return heights.map((h,i)=>({height:h,width:Math.min(width,Math.max(4,(h-4)*ratios[i]+4))}));
}
let photoLayoutPending=false;
function schedulePhotoLayout(){
 if(photoLayoutPending)return;
 photoLayoutPending=true;
 requestAnimationFrame(()=>{photoLayoutPending=false;syncPhotoLayout();});
}
function syncPhotoLayout(){
 const column=document.querySelector('.photo-column'),right=document.querySelector('.right-column');
 if(!column||!right)return;
 const frames=Array.from(column.querySelectorAll('.photo-frame')),panels=right.querySelectorAll('.panel');
 if(applePhone||window.matchMedia('(max-width:720px)').matches||!panels.length){
  column.style.height='';for(const f of frames){f.style.width='';f.style.height='';f.classList.remove('compact');}return;
 }
 const width=column.clientWidth;
 const bottom=panels[panels.length-1].getBoundingClientRect().bottom;
 let height=bottom-column.getBoundingClientRect().top;
 const list=$('song-list'),help=$('organize-help');
 if(list&&!list.hidden)height-=list.getBoundingClientRect().height;
 if(help&&!help.hidden)height-=help.getBoundingClientRect().height;
 const gap=14;
 if(width<8||height<100)return;
 const ratios=frames.map((f,i)=>Number(f.dataset.photoRatio)||(i===0?3/4:16/9));
 const sizes=fitPhotoSizes(width,height,ratios,gap);
 column.style.height=height+'px';
 frames.forEach((f,i)=>{f.style.width=sizes[i].width+'px';f.style.height=sizes[i].height+'px';f.classList.toggle('compact',sizes[i].height<125||sizes[i].width<145);});
}
function setupPhoto(inputId,frameId,storageKey){
 const input=$(inputId),frame=$(frameId),img=frame.querySelector('img');
 const ratio=()=>{if(img.naturalWidth&&img.naturalHeight){const r=img.naturalWidth/img.naturalHeight;frame.dataset.photoRatio=String(r);frame.style.setProperty('--photo-ratio',r);}schedulePhotoLayout();};
 img.addEventListener('load',ratio);
 try{const saved=deviceStorage.getItem(storageKey);if(saved){img.src=saved;frame.classList.add('has-photo');if(img.complete)ratio();}}catch(_){}
 img.addEventListener('click',()=>{if(frame.classList.contains('has-photo'))input.click();});
 img.setAttribute('role','button');img.setAttribute('tabindex','0');img.setAttribute('title','Clicca sulla foto per cambiarla');img.setAttribute('aria-label','Clicca sulla foto per cambiarla');
 img.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&frame.classList.contains('has-photo')){e.preventDefault();input.click();}});
 input.addEventListener('change',()=>{
  const file=input.files&&input.files[0];input.value='';if(!file)return;
  if(file.type&&!file.type.startsWith('image/')){alert('Scegli un file immagine.');return;}
  const temp=URL.createObjectURL(file),picture=new Image();picture.onload=()=>{try{const max=1800,scale=Math.min(1,max/Math.max(picture.naturalWidth,picture.naturalHeight));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(picture.naturalWidth*scale));canvas.height=Math.max(1,Math.round(picture.naturalHeight*scale));canvas.getContext('2d').drawImage(picture,0,0,canvas.width,canvas.height);const data=canvas.toDataURL('image/jpeg',.9);deviceStorage.setItem(storageKey,data);img.src=data;frame.classList.add('has-photo');}catch(_){alert('Impossibile salvare la foto. Scegli un’immagine più piccola.');}finally{URL.revokeObjectURL(temp);}};picture.onerror=()=>{URL.revokeObjectURL(temp);alert('Formato immagine non leggibile.');};picture.src=temp;
 });
}
function startPhotoLayout(){
 window.addEventListener('resize',schedulePhotoLayout);
 if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(schedulePhotoLayout);observer.observe(document.querySelector('.right-column'));}
 schedulePhotoLayout();
}

// Audiobooks: direct audio files use the existing player; webpages open separately.
const audiobookKey='stanzaAudiobooksV1', hiddenBooksKey='stanzaAudiobooksHiddenV1';
let audiobooks=[],currentAudiobookIndex=-1,hiddenBooks=new Set(),booksImporting=false,booksLoading=false;
try{
  const storedBooks=JSON.parse(deviceStorage.getItem(audiobookKey)||'[]');
  if(Array.isArray(storedBooks))audiobooks=storedBooks.filter(b=>b&&!b.local&&typeof b.title==='string'&&typeof b.url==='string').map(b=>({...b,kind:b.kind==='page'?'page':'audio'}));
  const hidden=JSON.parse(deviceStorage.getItem(hiddenBooksKey)||'[]');
  if(Array.isArray(hidden))hiddenBooks=new Set(hidden.filter(x=>typeof x==='string'));
}catch(_){}
function bookStatus(text){$('audiobook-import-status').textContent=text;}
function bookMessages(){
 return ({
  it:{note:'I file locali sono copiati nella cartella Audiolibri e funzionano offline. I collegamenti Internet richiedono una connessione.',disabled:'Avvia il lettore locale per aggiungere audiolibri.',archive:'Audiolibri locali: ',importing:'Copia in corso',added:'Nuovi file: ',existing:' · Già presenti: ',restored:' · Ripristinati: ',failed:' · Non importati: ',unsupported:'Seleziona un file audio supportato.',error:'Impossibile leggere l’archivio: ',save:'Impossibile salvare gli audiolibri sul disco.',remove:'Rimuovere questo audiolibro dall’elenco? Il file rimarrà nella cartella Audiolibri; per ritrovarlo puoi selezionarlo di nuovo.',removed:'Rimosso dall’elenco. File conservato sul disco.'},
  en:{note:'Local files are copied to the Audiolibri folder and work offline. Internet links require a connection.',disabled:'Start the local player to add audiobooks.',archive:'Local audiobooks: ',importing:'Copying',added:'New files: ',existing:' · Already present: ',restored:' · Restored: ',failed:' · Not imported: ',unsupported:'Select a supported audio file.',error:'Could not read the archive: ',save:'Could not save audiobooks to disk.',remove:'Remove this audiobook from the list? The file will remain in the Audiolibri folder; select it again to restore it.',removed:'Removed from list. File kept on disk.'},
  fr:{note:'Les fichiers locaux sont copiés dans le dossier Audiolibri et fonctionnent hors ligne. Les liens Internet nécessitent une connexion.',disabled:'Démarrez le lecteur local.',archive:'Livres audio locaux : ',importing:'Copie en cours',added:'Nouveaux : ',existing:' · Déjà présents : ',restored:' · Restaurés : ',failed:' · Non importés : ',unsupported:'Sélectionnez un fichier audio pris en charge.',error:'Impossible de lire la bibliothèque : ',save:'Enregistrement impossible sur le disque.',remove:'Retirer ce livre de la liste ? Le fichier restera dans Audiolibri ; sélectionnez-le de nouveau pour le restaurer.',removed:'Retiré de la liste. Fichier conservé.'},
  de:{note:'Lokale Dateien werden in den Ordner Audiolibri kopiert und funktionieren offline. Internetlinks benötigen eine Verbindung.',disabled:'Starte den lokalen Player.',archive:'Lokale Hörbücher: ',importing:'Kopieren',added:'Neue Dateien: ',existing:' · Bereits vorhanden: ',restored:' · Wiederhergestellt: ',failed:' · Nicht importiert: ',unsupported:'Wähle eine unterstützte Audiodatei aus.',error:'Archiv kann nicht gelesen werden: ',save:'Hörbücher konnten nicht gespeichert werden.',remove:'Hörbuch aus der Liste entfernen? Die Datei bleibt im Ordner Audiolibri und kann erneut ausgewählt werden.',removed:'Aus der Liste entfernt. Datei gespeichert.'},
  es:{note:'Los archivos locales se copian a la carpeta Audiolibri y funcionan sin conexión. Los enlaces de Internet requieren conexión.',disabled:'Inicia el reproductor local.',archive:'Audiolibros locales: ',importing:'Copiando',added:'Archivos nuevos: ',existing:' · Ya presentes: ',restored:' · Restaurados: ',failed:' · No importados: ',unsupported:'Selecciona un archivo de audio compatible.',error:'No se pudo leer el archivo: ',save:'No se pudieron guardar los audiolibros.',remove:'¿Quitar este audiolibro de la lista? El archivo quedará en Audiolibri; selecciónalo de nuevo para restaurarlo.',removed:'Quitado de la lista. Archivo conservado.'},
  zh:{note:'本地文件会复制到 Audiolibri 文件夹，可离线播放。互联网链接需要联网。',disabled:'请启动本地播放器。',archive:'本地有声书：',importing:'正在复制',added:'新文件：',existing:' · 已存在：',restored:' · 已恢复：',failed:' · 未导入：',unsupported:'请选择受支持的音频文件。',error:'无法读取档案：',save:'无法保存到磁盘。',remove:'从列表中移除？文件仍保留在 Audiolibri 文件夹，可重新选择恢复。',removed:'已从列表移除，文件已保留。'}
 })[$('app-language')?.value||'it']||{};
}
function saveAudiobooks(){
 try{deviceStorage.setItem(audiobookKey,JSON.stringify(audiobooks.filter(b=>!b.local)));return true;}
 catch(_){bookStatus(bookMessages().save);return false;}
}
function updateHiddenBooks(next){
 try{deviceStorage.setItem(hiddenBooksKey,JSON.stringify([...next]));hiddenBooks=next;return true;}
 catch(_){bookStatus(bookMessages().save);return false;}
}
async function loadBooks(){
 const choose=$('audiobook-choose-file');
 if(!localSession){bookStatus(bookMessages().disabled);choose.disabled=true;return false;}
 if(booksLoading)return false;
 booksLoading=true;choose.disabled=true;
 try{
  const current=audiobooks[currentAudiobookIndex];
  const library=await localApi('/api/books');
  const files=library.files.filter(file=>!hiddenBooks.has(file.name));
  audiobooks=audiobooks.filter(b=>!b.local).concat(files.map(file=>({title:file.name.replace(/\.[^.]+$/,'')||file.name,url:file.url,kind:'audio',local:true,filename:file.name})));
  currentAudiobookIndex=current?audiobooks.findIndex(b=>b.url===current.url&&!!b.local===!!current.local):-1;
  renderAudiobooks();
  bookStatus(bookMessages().archive+files.length);
  return true;
 }catch(err){bookStatus(bookMessages().error+err.message);return false;}
 finally{booksLoading=false;choose.disabled=booksImporting||!localSession;}
}
function removeAudiobook(index){
 const book=audiobooks[index];if(!book)return;
 if(book.local){
  if(!confirm(bookMessages().remove))return;
  const next=new Set(hiddenBooks);next.add(book.filename);
  if(!updateHiddenBooks(next))return;
 }else{
  const prev=audiobooks.slice();audiobooks.splice(index,1);
  if(!saveAudiobooks()){audiobooks=prev;return;}
  audiobooks=prev;
 }
 if(index===currentAudiobookIndex){
  if(playbackContext==='audiobook'){audio.pause();audio.removeAttribute('src');audio.load();}
  currentAudiobookIndex=-1;
 }else if(index<currentAudiobookIndex)currentAudiobookIndex--;
 audiobooks.splice(index,1);renderAudiobooks();
 if(book.local)bookStatus(bookMessages().removed);
}
function audiobookWords(){const lang=$('app-language')?.value||'en';return ({it:{empty:'Nessun audiolibro aggiunto.',play:'▶ Ascolta',open:'↗ Apri sito',remove:'Rimuovi',playing:'Audiolibro',invalid:'Inserisci un indirizzo http/https valido.',choose:'＋ Scegli file audio dal dispositivo',added:'Audiolibro aggiunto: '},en:{empty:'No audiobooks added yet.',play:'▶ Play',open:'↗ Open site',remove:'Remove',playing:'Audiobook',invalid:'Enter a valid http/https URL.',choose:'＋ Choose audio files from this device',added:'Audiobook added: '},fr:{empty:'Aucun livre audio ajouté.',play:'▶ Écouter',open:'↗ Ouvrir le site',remove:'Supprimer',playing:'Livre audio',invalid:'Saisissez une adresse http/https valide.',choose:'＋ Choisir des fichiers audio sur cet appareil',added:'Livre audio ajouté : '},de:{empty:'Noch keine Hörbücher hinzugefügt.',play:'▶ Abspielen',open:'↗ Website öffnen',remove:'Entfernen',playing:'Hörbuch',invalid:'Gib eine gültige http/https-Adresse ein.',choose:'＋ Audiodateien auf diesem Gerät auswählen',added:'Hörbuch hinzugefügt: '},es:{empty:'Aún no hay audiolibros.',play:'▶ Reproducir',open:'↗ Abrir sitio',remove:'Eliminar',playing:'Audiolibro',invalid:'Introduce una URL http/https válida.',choose:'＋ Elegir archivos de audio de este dispositivo',added:'Audiolibro añadido: '},zh:{empty:'尚未添加有声书。',play:'▶ 播放',open:'↗ 打开网站',remove:'删除',playing:'有声书',invalid:'请输入有效的 http/https 地址。',choose:'＋ 选择此设备上的音频文件',added:'已添加有声书：'}})[lang]||({empty:'No audiobooks added yet.',play:'▶ Play',open:'↗ Open site',remove:'Remove',playing:'Audiobook',invalid:'Enter a valid http/https URL.',choose:'＋ Choose audio files from this device',added:'Audiobook added: '});}
function renderAudiobooks(){const list=$('audiobook-list');if(!list)return;list.replaceChildren();const w=audiobookWords();audiobooks.forEach((book,index)=>{const li=document.createElement('li');li.className=index===currentAudiobookIndex?'active':'';const name=document.createElement('span');name.className='audiobook-name';name.textContent=book.title+(book.local?' · '+({it:'file locale',en:'local file',fr:'fichier local',de:'lokale Datei',es:'archivo local',zh:'本地文件'}[$('app-language')?.value||'en']):'');const action=document.createElement('button');action.type='button';action.textContent=book.kind==='page'?w.open:w.play;action.addEventListener('click',()=>book.kind==='page'?openAudiobookPage(index):playAudiobook(index));const remove=document.createElement('button');remove.type='button';remove.textContent=w.remove;remove.addEventListener('click',()=>removeAudiobook(index));li.append(name,action,remove);list.appendChild(li);});if(!audiobooks.length){const li=document.createElement('li');li.textContent=w.empty;list.appendChild(li);}}
function safeAudiobookUrl(value){const u=new URL(value);if(!['http:','https:'].includes(u.protocol))throw new Error('scheme');return u.href;}
function openAudiobookPage(index){const book=audiobooks[index];if(!book)return;let win=null;try{win=window.open(book.url,'_blank');if(win)win.opener=null;}catch(_){}if(!win)$('music-status').textContent='The browser blocked the new tab. Use the site link again to open it.';else $('music-status').textContent='Opened audiobook website: '+book.title;}
function playAudiobook(index){if(index<0||index>=audiobooks.length)return;const book=audiobooks[index];if(book.kind==='page'){openAudiobookPage(index);return;}if(!book.local){try{book.url=safeAudiobookUrl(book.url);}catch(_){$('music-status').textContent=audiobookWords().invalid;return;}}clearStream();markRadioButton(null);activeRadioName='';playbackContext='audiobook';currentAudiobookIndex=index;currentSong=-1;currentQueueIndex=-1;$('song-now').textContent=audiobookWords().playing+' · '+book.title;$('music-status').textContent=audiobookWords().playing+': '+book.title;audio.src=book.url;audio.load();audio.play().catch(()=>{$('music-status').textContent='Could not start this audio. The link may not be a direct playable audio file; try opening the original website.';});statusRadio(book.title,'AUDIOBOOK SELECTED',false);renderAudiobooks();renderSongs();renderPlaylists();}
function bookUiWords(){
 return ({
 it:{file:'＋ Aggiungi audiolibro',link:'＋ Aggiungi link Internet',save:'Salva link',cancel:'Annulla',title:'Titolo dell’audiolibro',type:'Tipo di collegamento',audio:'Link diretto al file audio',page:'Pagina web (apri il sito)',address:'Indirizzo Internet',help:'Scegli un file audio diretto per ascoltarlo qui, oppure una pagina web da aprire nel browser.'},
 en:{file:'＋ Add audiobook',link:'＋ Add Internet link',save:'Save link',cancel:'Cancel',title:'Audiobook title',type:'Link type',audio:'Direct audio file link',page:'Webpage (open website)',address:'Internet address',help:'Choose a direct audio file to listen here, or a webpage to open in your browser.'},
 fr:{file:'＋ Ajouter un livre audio',link:'＋ Ajouter un lien Internet',save:'Enregistrer le lien',cancel:'Annuler',title:'Titre du livre audio',type:'Type de lien',audio:'Lien direct vers le fichier audio',page:'Page Web (ouvrir le site)',address:'Adresse Internet',help:'Choisissez un fichier audio direct à écouter ici ou une page Web à ouvrir dans le navigateur.'},
 de:{file:'＋ Hörbuch hinzufügen',link:'＋ Internetlink hinzufügen',save:'Link speichern',cancel:'Abbrechen',title:'Hörbuchtitel',type:'Linktyp',audio:'Direkter Audiodatei-Link',page:'Webseite (Website öffnen)',address:'Internetadresse',help:'Wähle eine direkte Audiodatei zum Anhören oder eine Webseite zum Öffnen im Browser.'},
 es:{file:'＋ Añadir audiolibro',link:'＋ Añadir enlace de Internet',save:'Guardar enlace',cancel:'Cancelar',title:'Título del audiolibro',type:'Tipo de enlace',audio:'Enlace directo al archivo de audio',page:'Página web (abrir sitio)',address:'Dirección de Internet',help:'Elige un archivo de audio directo para escucharlo aquí o una página web para abrirla en el navegador.'},
 zh:{file:'＋ 添加有声书',link:'＋ 添加互联网链接',save:'保存链接',cancel:'取消',title:'有声书标题',type:'链接类型',audio:'音频文件直接链接',page:'网页（打开网站）',address:'互联网地址',help:'选择可直接播放的音频文件，或选择在浏览器中打开的网页。'}
 })[$('app-language')?.value||'it']||{};
}
function syncBookUi(){
 const w=bookUiWords();
 $('audiobook-choose-file').textContent=w.file;
 $('audiobook-choose-file').setAttribute('aria-label',w.file);
 $('audiobook-add-link').textContent=w.link;
 $('audiobook-add').textContent=w.save;$('audiobook-cancel').textContent=w.cancel;
 $('audiobook-title').placeholder=w.title;$('audiobook-title').setAttribute('aria-label',w.title);
 const kind=$('audiobook-kind');kind.setAttribute('aria-label',w.type);
 kind.options[0].textContent=w.audio;kind.options[1].textContent=w.page;
 $('audiobook-audio-url').setAttribute('aria-label',w.address);
 $('audiobook-audio-url').placeholder='https://…';
 $('audiobook-panel-help').textContent=w.help;
 $('audiobook-storage-note').textContent=bookMessages().note;
}
function toggleBookLink(open,reset=false){
 const form=$('audiobook-form'),button=$('audiobook-add-link');
 if(reset)form.reset();
 form.hidden=!open;button.setAttribute('aria-expanded',String(open));
 if(open)$('audiobook-title').focus();
 else button.focus();
}
$('audiobook-add-link').addEventListener('click',()=>toggleBookLink($('audiobook-form').hidden));
$('audiobook-cancel').addEventListener('click',()=>toggleBookLink(false,true));
$('audiobook-form').addEventListener('submit',e=>{
 e.preventDefault();
 const title=$('audiobook-title').value.trim(),url=$('audiobook-audio-url').value.trim(),kind=$('audiobook-kind').value;
 if(!title||!url)return;
 try{
  const valid=safeAudiobookUrl(url);
  audiobooks.push({title,url:valid,kind});
  if(!saveAudiobooks()){audiobooks.pop();return;}
  toggleBookLink(false,true);renderAudiobooks();bookStatus(audiobookWords().added+title);
 }catch(_){bookStatus(audiobookWords().invalid);}
});
$('audiobook-choose-file').addEventListener('click',()=>{
 if(localSession&&!booksImporting&&!booksLoading&&!importing&&!backupBusy&&!deleting)$('audiobook-local-files').click();
});
$('audiobook-local-files').addEventListener('change',async e=>{
 const selected=Array.from(e.target.files||[]);e.target.value='';
 const files=selected.filter(file=>/\.(mp3|m4a|m4b|ogg|wav|aac|flac)$/i.test(file.name));
 if(!files.length){bookStatus(bookMessages().unsupported);return;}
 if(!localSession||booksImporting||booksLoading||importing||backupBusy||deleting)return;
 booksImporting=true;const choose=$('audiobook-choose-file');choose.disabled=true;
 let added=0,duplicates=0,restored=0,failed=[];
 try{
  for(let i=0;i<files.length;i++){
   const file=files[i];bookStatus(bookMessages().importing+' '+(i+1)+'/'+files.length+': '+file.name);
   try{
    const result=await localApi('/api/import?kind=books&name='+encodeURIComponent(file.name),{
     method:'POST',headers:{'Content-Type':'application/octet-stream','X-MrGos-Token':localSession.token},body:file
    });
    if(hiddenBooks.has(result.name)){
     const next=new Set(hiddenBooks);next.delete(result.name);
     if(!updateHiddenBooks(next))throw Error(bookMessages().save);
     restored++;
    }else if(result.duplicate)duplicates++;else added++;
   }catch(err){failed.push(file.name+': '+err.message);}
  }
  if(await loadBooks()){
   const w=bookMessages();bookStatus(w.added+added+w.existing+duplicates+w.restored+restored+w.failed+(failed.length+selected.length-files.length)+(failed.length?' '+failed.join(' | '):''));
  }
 }finally{booksImporting=false;choose.disabled=!localSession||booksLoading;}
});
$('audiobook-prev').addEventListener('click',()=>{if(audiobooks.length){let i=currentAudiobookIndex>0?currentAudiobookIndex-1:audiobooks.length-1;if(audiobooks[i].kind==='page')openAudiobookPage(i);else playAudiobook(i);}});$('audiobook-next').addEventListener('click',()=>{if(audiobooks.length){let i=currentAudiobookIndex>=0&&currentAudiobookIndex<audiobooks.length-1?currentAudiobookIndex+1:0;if(audiobooks[i].kind==='page')openAudiobookPage(i);else playAudiobook(i);}});
$('audiobooks-link').addEventListener('click',()=>{const panel=$('audiobook-panel');panel.hidden=!panel.hidden;if(!panel.hidden){if(!booksImporting&&!booksLoading)loadBooks();renderAudiobooks();panel.scrollIntoView({behavior:'smooth',block:'nearest'});}});
$('app-language')?.addEventListener('change',renderAudiobooks);renderAudiobooks();
try{const savedExtra=JSON.parse(deviceStorage.getItem('stanzaMusicDisplayOptionsV1')||'null');if(savedExtra&&savedExtra.url)$('audiobook-website').href=savedExtra.url;}catch(_){}
renderAudiobooks();
setupPhoto('photo1','frame1','stanzaPhoto1');setupPhoto('photo2','frame2','stanzaPhoto2');setupPhoto('photo3','frame3','stanzaPhoto3');startPhotoLayout();loadPlaylists();loadSongs();loadBooks();

(function setupSettings(){
  const page=document.getElementById('settings-page'),toggle=document.getElementById('settings-toggle');
  const key='stanzaMusicAllSettingsV1';
  const defaults={title:'La stanza della musica',subtitle:'Siediti, scegli, ascolta 🎵',radioHeading:'LIVE RADIO',radioDisplay:'INTERNET TUNER',musicHeading:'MUSIC PLAYER',nowPlaying:'NOW PLAYING',songLibrary:'SONG LIBRARY',playlistHeading:'MY PLAYLIST',international:'International',italian:'Italian',classic:'Classics 70s–90s',stop:'Stop',addStation:'Add my station',photoPrompt:'Your photograph',photoChoose:'Choose image',createPlaylist:'＋ Create playlist',deletePlaylist:'Delete playlist'};
  const fields=Array.from(document.querySelectorAll('[data-setting]'));
  function readForm(){const out={};fields.forEach(f=>out[f.dataset.setting]=f.value.trim()||defaults[f.dataset.setting]);return out;}
  function apply(v){
    const title=document.getElementById('page-title'),subtitle=document.getElementById('page-subtitle');title.textContent=v.title;subtitle.textContent=v.subtitle;document.title=v.title;
    const textTargets={radioHeading:document.querySelector('.right-column .panel h2'),radioDisplay:document.querySelector('#radio-display small'),musicHeading:document.querySelectorAll('.right-column .panel h2')[1],nowPlaying:document.querySelector('.now-label'),songLibrary:document.querySelector('#song-list').previousElementSibling.querySelector('strong'),playlistHeading:document.querySelector('#my-playlist').parentElement.querySelectorAll('.playlist-heading strong')[0],stop:document.getElementById('stop-radio'),createPlaylist:document.getElementById('create-playlist'),deletePlaylist:document.getElementById('delete-playlist')};
    Object.entries(textTargets).forEach(([k,el])=>{if(el)el.textContent=v[k];});
    document.querySelector('[data-category="international"] p').textContent=v.international;document.querySelector('[data-category="italian"] p').textContent=v.italian;document.querySelector('[data-category="classic"] p').textContent=v.classic;
    document.querySelectorAll('.photo-prompt strong').forEach(el=>el.textContent=v.photoPrompt);document.querySelectorAll('.photo-action label').forEach(el=>el.textContent=v.photoChoose);
    fields.forEach(f=>{if(v[f.dataset.setting]!==undefined)f.value=v[f.dataset.setting];});
  }
  try{const saved=JSON.parse(deviceStorage.getItem(key)||'null');if(saved&&typeof saved==='object')apply({...defaults,...saved});else apply(defaults);}catch(_){apply(defaults);}
  toggle.addEventListener('click',()=>{page.hidden=!page.hidden;toggle.setAttribute('aria-expanded',String(!page.hidden));if(!page.hidden)page.scrollIntoView({behavior:'smooth',block:'start'});});
  document.getElementById('settings-close').addEventListener('click',()=>{page.hidden=true;toggle.setAttribute('aria-expanded','false');toggle.focus();});
  document.getElementById('settings-text-form').addEventListener('submit',e=>{e.preventDefault();const values=readForm();apply(values);try{deviceStorage.setItem(key,JSON.stringify(values));renderSongs();alert('Settings saved on this device.');}catch(_){renderSongs();alert('Text changed, but could not be saved on disk.');}});
  document.getElementById('settings-reset').addEventListener('click',()=>{apply(defaults);try{deviceStorage.removeItem(key);}catch(_){};renderSongs();});

  const extraKey='stanzaMusicDisplayOptionsV1';
  const languageSelect=document.getElementById('app-language');
  const audioUrl=document.getElementById('audiobooks-url');
  const colorInputs=[document.getElementById('eq-color-1'),document.getElementById('eq-color-2'),document.getElementById('eq-color-3')];
  const translations={
    it:{international:'Nome della prima categoria musicale',italian:'Nome della seconda categoria musicale',classic:'Nome della terza categoria musicale',settings:'Impostazioni',description:'Personalizza il lettore. Le modifiche vengono salvate sul disco di questo dispositivo.',text:'Personalizza le scritte',radios:'Le tue stazioni radio',radioDesc:'Nella schermata principale compaiono solo le stazioni aggiunte qui. Puoi aggiungere o rimuovere radio da questa sezione.',save:'Salva lingua, audiolibri e colori',close:'Chiudi impostazioni',radio:'RADIO IN DIRETTA',tuner:'SINTONIZZATORE INTERNET',music:'LETTORE MUSICALE',now:'IN RIPRODUZIONE',library:'RACCOLTA BRANI',playlist:'LA MIA PLAYLIST',stop:'Stop',volume:'Volume',choose:'Scegli una stazione',ready:'PRONTO',all:'Nascondi tutti i brani',organize:'✎ Organizza brani',shuffle:'🔀 Casuale',audiobooks:'Audiolibri',photo:'La tua fotografia',photoChoose:'Scegli immagine',addPlaylist:'＋ Crea playlist',deletePlaylist:'Elimina playlist'},
    en:{international:'First music category name',italian:'Second music category name',classic:'Third music category name',settings:'Settings',description:'Personalize the player. Changes are saved on this device’s disk.',text:'Customize text',radios:'Your radio stations',radioDesc:'Only stations added here appear on the main screen. Add or remove radio stations in this section.',save:'Save language, audiobooks and colors',close:'Close settings',radio:'LIVE RADIO',tuner:'INTERNET TUNER',music:'MUSIC PLAYER',now:'NOW PLAYING',library:'SONG LIBRARY',playlist:'MY PLAYLIST',stop:'Stop',volume:'Volume',choose:'Choose a station',ready:'READY TO PLAY',all:'Hide all songs',organize:'✎ Organize songs',shuffle:'🔀 Shuffle',audiobooks:'Audiobooks',photo:'Your photograph',photoChoose:'Choose image',addPlaylist:'＋ Create playlist',deletePlaylist:'Delete playlist'},
    fr:{international:'Nom de la première catégorie musicale',italian:'Nom de la deuxième catégorie musicale',classic:'Nom de la troisième catégorie musicale',settings:'Paramètres',description:'Personnalisez le lecteur. Les changements sont enregistrés sur le disque de cet appareil.',text:'Personnaliser les textes',radios:'Vos stations radio',radioDesc:'Seules les stations ajoutées ici apparaissent sur la page principale.',save:'Enregistrer langue, livres audio et couleurs',close:'Fermer les paramètres',radio:'RADIO EN DIRECT',tuner:'RADIO INTERNET',music:'LECTEUR MUSICAL',now:'EN COURS DE LECTURE',library:'BIBLIOTHÈQUE MUSICALE',playlist:'MA LISTE DE LECTURE',stop:'Arrêter',volume:'Volume',choose:'Choisir une station',ready:'PRÊT',all:'Masquer tous les titres',organize:'✎ Organiser les titres',shuffle:'🔀 Aléatoire',audiobooks:'Livres audio',photo:'Votre photo',photoChoose:'Choisir une image',addPlaylist:'＋ Créer une liste',deletePlaylist:'Supprimer la liste'},
    de:{international:'Name der ersten Musikkategorie',italian:'Name der zweiten Musikkategorie',classic:'Name der dritten Musikkategorie',settings:'Einstellungen',description:'Passe den Player an. Änderungen werden auf dem Datenträger dieses Geräts gespeichert.',text:'Texte anpassen',radios:'Deine Radiosender',radioDesc:'Auf der Hauptseite erscheinen nur hier hinzugefügte Sender.',save:'Sprache, Hörbücher und Farben speichern',close:'Einstellungen schließen',radio:'LIVE-RADIO',tuner:'INTERNETRADIO',music:'MUSIKPLAYER',now:'LÄUFT GERADE',library:'MUSIKBIBLIOTHEK',playlist:'MEINE PLAYLIST',stop:'Stopp',volume:'Lautstärke',choose:'Sender auswählen',ready:'BEREIT',all:'Alle Titel ausblenden',organize:'✎ Titel organisieren',shuffle:'🔀 Zufall',audiobooks:'Hörbücher',photo:'Dein Foto',photoChoose:'Bild auswählen',addPlaylist:'＋ Playlist erstellen',deletePlaylist:'Playlist löschen'},
    es:{international:'Nombre de la primera categoría musical',italian:'Nombre de la segunda categoría musical',classic:'Nombre de la tercera categoría musical',settings:'Ajustes',description:'Personaliza el reproductor. Los cambios se guardan en el disco de este dispositivo.',text:'Personalizar textos',radios:'Tus emisoras de radio',radioDesc:'En la pantalla principal solo aparecen las emisoras añadidas aquí.',save:'Guardar idioma, audiolibros y colores',close:'Cerrar ajustes',radio:'RADIO EN DIRECTO',tuner:'RADIO POR INTERNET',music:'REPRODUCTOR MUSICAL',now:'REPRODUCIENDO',library:'BIBLIOTECA MUSICAL',playlist:'MI LISTA',stop:'Detener',volume:'Volumen',choose:'Elige una emisora',ready:'LISTO',all:'Ocultar todas las canciones',organize:'✎ Organizar canciones',shuffle:'🔀 Aleatorio',audiobooks:'Audiolibros',photo:'Tu fotografía',photoChoose:'Elegir imagen',addPlaylist:'＋ Crear lista',deletePlaylist:'Eliminar lista'},
    zh:{international:'第一音乐分类名称',italian:'第二音乐分类名称',classic:'第三音乐分类名称',settings:'设置',description:'自定义播放器。更改会保存在此设备的磁盘上。',text:'自定义文字',radios:'你的电台',radioDesc:'主页面只显示在此添加的电台。',save:'保存语言、有声书和颜色',close:'关闭设置',radio:'网络直播电台',tuner:'网络调谐器',music:'音乐播放器',now:'正在播放',library:'歌曲库',playlist:'我的播放列表',stop:'停止',volume:'音量',choose:'选择电台',ready:'准备播放',all:'隐藏所有歌曲',organize:'✎ 管理歌曲',shuffle:'🔀 随机播放',audiobooks:'有声书',photo:'你的照片',photoChoose:'选择图片',addPlaylist:'＋ 创建播放列表',deletePlaylist:'删除播放列表'}
  };
  function applyLanguage(lang){const t=translations[lang]||translations.it;window.__stanzaLanguage=lang;document.documentElement.lang=lang==='zh'?'zh-CN':lang;
    const set=(sel,val)=>{const el=document.querySelector(sel);if(el&&val)el.textContent=val;};
    set('#settings-heading',t.settings);set('#settings-description',t.description);set('#text-customization-heading',t.text);set('#radio-settings-heading',t.radios);set('#radio-settings-description',t.radioDesc);set('#save-extra-settings',t.save);set('#settings-close',t.close);set('.right-column .panel h2',t.radio);set('#radio-display small',t.tuner);set('.right-column .panel:nth-of-type(2) h2',t.music);set('.now-label',t.now);set('#stop-radio',t.stop);set('.controls label',t.volume);set('#current-name',t.choose);set('#radio-state',t.ready);syncMainUiWords();set('#shuffle-songs',t.shuffle);set('#audiobooks-link span',t.audiobooks);set('#audiobooks-link',null);
    const bookWords={it:{heading:'Raccolta audiolibri',help:'Aggiungi un titolo e un link diretto a un file audio (per esempio MP3). Poi selezionalo per ascoltarlo con il lettore qui sopra.',title:'Titolo dell’audiolibro',url:'Link diretto al file audio (https://…)',add:'＋ Aggiungi audiolibro',prev:'⏮ Audiolibro precedente',next:'Audiolibro successivo ⏭',website:'Apri il sito degli audiolibri ↗',note:'L’elenco viene salvato sul disco di questo dispositivo. Il link deve puntare direttamente a un file audio riproducibile; le normali pagine web non sono comandabili da questo lettore.'},en:{heading:'Audiobook library',help:'Add a title and a direct audio-file link (for example, an MP3). Then select it to listen with the player above.',title:'Audiobook title',url:'Direct audio URL (https://…)',add:'＋ Add audiobook',prev:'⏮ Previous audiobook',next:'Next audiobook ⏭',website:'Open audiobook website ↗',note:'Your list is saved on this device’s disk. The link must point directly to playable audio; ordinary webpages cannot be controlled by this player.'},fr:{heading:'Bibliothèque de livres audio',help:'Ajoutez un titre et un lien direct vers un fichier audio (par exemple MP3), puis sélectionnez-le pour l’écouter avec le lecteur ci-dessus.',title:'Titre du livre audio',url:'Lien direct du fichier audio (https://…)',add:'＋ Ajouter un livre audio',prev:'⏮ Livre audio précédent',next:'Livre audio suivant ⏭',website:'Ouvrir le site de livres audio ↗',note:'La liste est enregistrée sur le disque de cet appareil. Le lien doit pointer directement vers un fichier audio lisible ; les pages web ordinaires ne peuvent pas être contrôlées par ce lecteur.'},de:{heading:'Hörbuchbibliothek',help:'Titel und direkten Link zu einer Audiodatei (z. B. MP3) hinzufügen. Dann auswählen und mit dem Player oben anhören.',title:'Hörbuchtitel',url:'Direkter Audio-Link (https://…)',add:'＋ Hörbuch hinzufügen',prev:'⏮ Vorheriges Hörbuch',next:'Nächstes Hörbuch ⏭',website:'Hörbuch-Website öffnen ↗',note:'Die Liste wird auf dem Datenträger dieses Geräts gespeichert. Der Link muss direkt auf eine abspielbare Audiodatei zeigen; normale Webseiten lassen sich mit diesem Player nicht steuern.'},es:{heading:'Biblioteca de audiolibros',help:'Añade un título y un enlace directo a un archivo de audio (por ejemplo, MP3). Después selecciónalo para escucharlo con el reproductor de arriba.',title:'Título del audiolibro',url:'URL directa del archivo de audio (https://…)',add:'＋ Añadir audiolibro',prev:'⏮ Audiolibro anterior',next:'Audiolibro siguiente ⏭',website:'Abrir sitio de audiolibros ↗',note:'La lista se guarda en el disco de este dispositivo. El enlace debe apuntar directamente a un archivo de audio reproducible; este reproductor no puede controlar páginas web normales.'},zh:{heading:'有声书库',help:'添加标题和音频文件的直接链接（例如 MP3），然后选择它并使用上方播放器收听。',title:'有声书标题',url:'音频文件直接网址（https://…）',add:'＋ 添加有声书',prev:'⏮ 上一本有声书',next:'下一本有声书 ⏭',website:'打开有声书网站 ↗',note:'列表保存在此设备的磁盘上。链接必须直接指向可播放的音频文件；普通网页无法由此播放器控制。'}}[lang]||null;
    if(bookWords){const setText=(id,val)=>{const el=document.getElementById(id);if(el)el.textContent=val;};setText('audiobook-panel-heading',bookWords.heading);setText('audiobook-panel-help',bookWords.help);setText('audiobook-add',bookWords.add);setText('audiobook-prev',bookWords.prev);setText('audiobook-next',bookWords.next);setText('audiobook-website',bookWords.website);setText('audiobook-storage-note',bookMessages().note);const ti=document.getElementById('audiobook-title'),ui=document.getElementById('audiobook-audio-url');if(ti)ti.placeholder=bookWords.title;if(ui)ui.placeholder=bookWords.url;}
    syncBookUi();
    document.querySelectorAll('.photo-prompt strong').forEach(el=>el.textContent=t.photo);document.querySelectorAll('.photo-action label').forEach(el=>el.textContent=t.photoChoose);
    const categoryLabels={international:t.international,italian:t.italian,classic:t.classic};Object.entries(categoryLabels).forEach(([k,v])=>{const el=document.querySelector('[data-category="'+k+'"] p');if(el)el.textContent=v;});
    const headings=document.querySelectorAll('.playlist-heading strong');if(headings[0])headings[0].textContent=t.library;if(headings[1])headings[1].textContent=t.playlist;
    const create=document.getElementById('create-playlist'),del=document.getElementById('delete-playlist');if(create)create.textContent=t.addPlaylist;if(del)del.textContent=t.deletePlaylist;
    applyFullLanguage(lang);
    document.querySelectorAll('.song-delete').forEach(b=>{b.title=musicDeleteWords()[0];b.setAttribute('aria-label',b.title+': '+b.dataset.songTitle);});
    renderStationSettings();radioLogoStatus('');
  }
  function applyFullLanguage(lang){
    const L={
      it:{lang:'Scegli la lingua',audioUrl:'Indirizzo Audiolibri',eq1:'Colore equalizzatore — sinistra',eq2:'Colore equalizzatore — centro',eq3:'Colore equalizzatore — destra',icons:'Personalizza le tre icone musicali',iconsDesc:'Scegli un’immagine dal tuo dispositivo per ciascuna categoria. Le immagini restano salvate sul disco di questo dispositivo.',resetIcons:'Ripristina icone originali',textTitle:'Personalizza le scritte',pageTitle:'Titolo della pagina',subtitle:'Sottotitolo',radioHeading:'Titolo sezione radio',radioDisplay:'Etichetta radio',musicHeading:'Titolo sezione musica',nowPlaying:'Etichetta brano in riproduzione',songLibrary:'Titolo raccolta brani',playlistHeading:'Titolo playlist',international:'Nome della prima categoria musicale',italian:'Nome della seconda categoria musicale',classic:'Nome della terza categoria musicale',stop:'Pulsante stop radio',addStation:'Pulsante aggiungi stazione',photoPrompt:'Testo fotografia',photoChoose:'Pulsante scegli fotografia',createPlaylist:'Pulsante crea playlist',deletePlaylist:'Pulsante elimina playlist',saveText:'Salva testi',resetText:'Ripristina testi',stationHelp:'Usa l’indirizzo diretto del flusso audio, non il normale indirizzo del sito della radio. È necessaria una connessione Internet.',stationName:'Nome della stazione radio',streamUrl:'Indirizzo diretto dello streaming (https://…)',radioNote:'Le radio richiedono una connessione Internet. I normali link alle pagine web potrebbero non funzionare.',photoSmall:'Questa cornice è personalizzabile',addMusic:"＋ Aggiungi musica",musicHelp:"Seleziona i file audio: vengono copiati nell’archivio musicale del computer.",chooseSong:'Scegli un brano dalla lista',loading:'Caricamento…',organizeHelp:'Scegli le categorie per ogni brano. Le selezioni vengono salvate sul disco e usate per le tre icone di categoria.',playlistName:'Nome della playlist',choosePlaylist:'Scegli una playlist',queueEmpty:'Aggiungi brani usando il pulsante ＋ accanto a ogni traccia.',localSaved:'Playlist e fotografie vengono salvate sul disco di questo dispositivo.',footer:'Anteprima locale · separata dal sito online attuale',sosTitle:'SOS — Chiedi aiuto',sosIntro:'Inserisci e salva i tuoi contatti personali. Per ogni contatto puoi chiamare oppure preparare un SMS con la tua posizione.',contact:'Contatto',contactName:'nome',phone:'Numero di telefono',call:'📞 Chiama',sendLocation:'📍 Invia posizione',saveContacts:'💾 Salva contatti',call112:'📞 Chiama 112',close:'Chiudi',sosNote:'I contatti vengono salvati solo sul disco sul dispositivo. La posizione richiede il consenso e può funzionare solo tramite HTTPS. Il messaggio si apre già preparato: controllalo e premi Invia. Il sito non invia SMS automaticamente e non sostituisce i servizi di emergenza.',remove:'Rimuovi',noStations:'Non hai ancora aggiunto stazioni radio. Apri le Impostazioni per aggiungere le tue radio preferite.',noStationsSettings:'Nessuna stazione aggiunta. Aggiungi la tua prima radio qui sotto.',audioFallback:'Il browser non supporta la riproduzione audio.'},
      en:{lang:'Choose language',audioUrl:'Audiobooks address',eq1:'Equalizer color — left',eq2:'Equalizer color — center',eq3:'Equalizer color — right',icons:'Customize the three music icons',iconsDesc:'Choose an image from your device for each category. Images are saved on this device’s disk.',resetIcons:'Restore original icons',textTitle:'Customize text',pageTitle:'Page title',subtitle:'Subtitle',radioHeading:'Radio section title',radioDisplay:'Radio display label',musicHeading:'Music section title',nowPlaying:'Now playing label',songLibrary:'Song library title',playlistHeading:'Playlist title',international:'First music category name',italian:'Second music category name',classic:'Third music category name',stop:'Stop radio button',addStation:'Add station button',photoPrompt:'Photo prompt',photoChoose:'Choose photo button',createPlaylist:'Create playlist button',deletePlaylist:'Delete playlist button',saveText:'Save text settings',resetText:'Reset text',stationHelp:'Use the direct audio-stream address, not the radio station’s ordinary website link. Internet connection required.',stationName:'Radio station name',streamUrl:'Direct stream URL (https://…)',radioNote:'Radio stations require an Internet connection. Ordinary webpage links may not work.',photoSmall:'This frame is customizable',addMusic:"＋ Add music",musicHelp:"Select audio files: they are copied to your computer’s music archive.",chooseSong:'Choose a song from the list',loading:'Loading…',organizeHelp:'Choose categories for each song. Your selections are saved on disk and used for the three category icons.',playlistName:'Playlist name',choosePlaylist:'Choose a playlist',queueEmpty:'Add songs using the ＋ button beside each track.',localSaved:'Playlist, categorie e impostazioni vengono salvate in Mr Gos/dati.json sul computer.',footer:'Local preview version · separate from the current online site',sosTitle:'SOS — Ask for help',sosIntro:'Enter and save your personal contacts. For each contact, you can call or prepare an SMS with your location.',contact:'Contact',contactName:'name',phone:'Phone number',call:'📞 Call',sendLocation:'📍 Send location',saveContacts:'💾 Save contacts',call112:'📞 Call 112',close:'Close',sosNote:'Contacts are saved only on this device’s disk. Location requires permission and may work only over HTTPS. The message is prepared for you: check it and press Send. This site does not send SMS automatically and does not replace emergency services.',remove:'Remove',noStations:'No radio stations yet. Open Settings to add your favourite stations.',noStationsSettings:'No stations added yet. Add your first radio below.',audioFallback:'Your browser does not support audio playback.'},
      fr:{lang:'Choisir la langue',audioUrl:'Adresse des livres audio',eq1:'Couleur de l’égaliseur — gauche',eq2:'Couleur de l’égaliseur — centre',eq3:'Couleur de l’égaliseur — droite',icons:'Personnaliser les trois icônes musicales',iconsDesc:'Choisissez une image de votre appareil pour chaque catégorie. Les images sont enregistrées sur le disque de cet appareil.',resetIcons:'Restaurer les icônes originales',textTitle:'Personnaliser les textes',pageTitle:'Titre de la page',subtitle:'Sous-titre',radioHeading:'Titre de la section radio',radioDisplay:'Libellé radio',musicHeading:'Titre de la section musique',nowPlaying:'Libellé du morceau en cours',songLibrary:'Titre de la bibliothèque musicale',playlistHeading:'Titre de la liste de lecture',international:'Nom de la première catégorie musicale',italian:'Nom de la deuxième catégorie musicale',classic:'Nom de la troisième catégorie musicale',stop:'Bouton arrêter la radio',addStation:'Bouton ajouter une station',photoPrompt:'Texte de la photo',photoChoose:'Bouton choisir une photo',createPlaylist:'Bouton créer une liste',deletePlaylist:'Bouton supprimer une liste',saveText:'Enregistrer les textes',resetText:'Réinitialiser les textes',stationHelp:'Utilisez l’adresse directe du flux audio, et non le lien ordinaire du site de la radio. Connexion Internet requise.',stationName:'Nom de la station radio',streamUrl:'Adresse directe du flux (https://…)',radioNote:'Les stations radio nécessitent une connexion Internet. Les liens ordinaires vers des pages web peuvent ne pas fonctionner.',photoSmall:'Ce cadre est personnalisable',addMusic:"＋ Ajouter de la musique",musicHelp:"Sélectionnez les fichiers audio : ils sont copiés dans la bibliothèque de votre ordinateur.",chooseSong:'Choisissez un morceau dans la liste',loading:'Chargement…',organizeHelp:'Choisissez les catégories de chaque morceau. Vos choix sont enregistrés sur le disque et utilisés pour les trois icônes.',playlistName:'Nom de la liste de lecture',choosePlaylist:'Choisir une liste de lecture',queueEmpty:'Ajoutez des morceaux avec le bouton ＋ à côté de chaque piste.',localSaved:'Les listes de lecture et les photos sont enregistrées sur le disque de cet appareil.',footer:'Version d’aperçu locale · séparée du site en ligne actuel',sosTitle:'SOS — Demander de l’aide',sosIntro:'Saisissez et enregistrez vos contacts personnels. Pour chaque contact, vous pouvez appeler ou préparer un SMS avec votre position.',contact:'Contact',contactName:'nom',phone:'Numéro de téléphone',call:'📞 Appeler',sendLocation:'📍 Envoyer la position',saveContacts:'💾 Enregistrer les contacts',call112:'📞 Appeler le 112',close:'Fermer',sosNote:'Les contacts sont enregistrés uniquement sur le disque de cet appareil. La localisation nécessite votre autorisation et peut fonctionner uniquement via HTTPS. Le message est préparé : vérifiez-le et appuyez sur Envoyer. Le site n’envoie pas de SMS automatiquement et ne remplace pas les services d’urgence.',remove:'Supprimer',noStations:'Aucune station radio pour le moment. Ouvrez les paramètres pour ajouter vos stations préférées.',noStationsSettings:'Aucune station ajoutée. Ajoutez votre première radio ci-dessous.',audioFallback:'Votre navigateur ne prend pas en charge la lecture audio.'},
      de:{lang:'Sprache wählen',audioUrl:'Hörbuch-Adresse',eq1:'Equalizer-Farbe — links',eq2:'Equalizer-Farbe — Mitte',eq3:'Equalizer-Farbe — rechts',icons:'Die drei Musiksymbole anpassen',iconsDesc:'Wähle für jede Kategorie ein Bild von deinem Gerät. Die Bilder werden auf dem Datenträger dieses Geräts gespeichert.',resetIcons:'Originalsymbole wiederherstellen',textTitle:'Texte anpassen',pageTitle:'Seitentitel',subtitle:'Untertitel',radioHeading:'Titel des Radiobereichs',radioDisplay:'Radioanzeige',musicHeading:'Titel des Musikbereichs',nowPlaying:'Anzeige für aktuellen Titel',songLibrary:'Titel der Musiksammlung',playlistHeading:'Playlist-Titel',international:'Name der ersten Musikkategorie',italian:'Name der zweiten Musikkategorie',classic:'Name der dritten Musikkategorie',stop:'Radio-Stopp-Schaltfläche',addStation:'Sender hinzufügen',photoPrompt:'Fototext',photoChoose:'Foto auswählen',createPlaylist:'Playlist erstellen',deletePlaylist:'Playlist löschen',saveText:'Texte speichern',resetText:'Texte zurücksetzen',stationHelp:'Verwende die direkte Audio-Stream-Adresse, nicht den normalen Webseitenlink des Radiosenders. Internetverbindung erforderlich.',stationName:'Name des Radiosenders',streamUrl:'Direkte Stream-Adresse (https://…)',radioNote:'Radiosender benötigen eine Internetverbindung. Normale Webseitenlinks funktionieren möglicherweise nicht.',photoSmall:'Dieser Rahmen ist anpassbar',addMusic:"＋ Musik hinzufügen",musicHelp:"Wähle Audiodateien: Sie werden in das Musikarchiv deines Computers kopiert.",chooseSong:'Wähle einen Titel aus der Liste',loading:'Wird geladen…',organizeHelp:'Wähle Kategorien für jeden Titel. Deine Auswahl wird auf dem Datenträger gespeichert und für die drei Kategoriesymbole verwendet.',playlistName:'Playlist-Name',choosePlaylist:'Playlist auswählen',queueEmpty:'Füge Titel mit der ＋-Schaltfläche neben jedem Titel hinzu.',localSaved:'Playlists und Fotos werden auf dem Datenträger dieses Geräts gespeichert.',footer:'Lokale Vorschau · getrennt von der aktuellen Online-Seite',sosTitle:'SOS — Hilfe anfordern',sosIntro:'Gib deine persönlichen Kontakte ein und speichere sie. Du kannst jeden Kontakt anrufen oder eine SMS mit deinem Standort vorbereiten.',contact:'Kontakt',contactName:'Name',phone:'Telefonnummer',call:'📞 Anrufen',sendLocation:'📍 Standort senden',saveContacts:'💾 Kontakte speichern',call112:'📞 112 anrufen',close:'Schließen',sosNote:'Kontakte werden nur auf dem Datenträger dieses Geräts gespeichert. Für den Standort ist deine Zustimmung erforderlich; er funktioniert möglicherweise nur über HTTPS. Die Nachricht wird vorbereitet: Prüfe sie und tippe auf Senden. Diese Seite sendet keine SMS automatisch und ersetzt keine Notfalldienste.',remove:'Entfernen',noStations:'Noch keine Radiosender. Öffne die Einstellungen und füge deine Lieblingssender hinzu.',noStationsSettings:'Noch keine Sender hinzugefügt. Füge unten deinen ersten Sender hinzu.',audioFallback:'Dein Browser unterstützt keine Audiowiedergabe.'},
      es:{lang:'Elegir idioma',audioUrl:'Dirección de audiolibros',eq1:'Color del ecualizador — izquierda',eq2:'Color del ecualizador — centro',eq3:'Color del ecualizador — derecha',icons:'Personalizar los tres iconos musicales',iconsDesc:'Elige una imagen de tu dispositivo para cada categoría. Las imágenes se guardan en el disco de este dispositivo.',resetIcons:'Restaurar iconos originales',textTitle:'Personalizar textos',pageTitle:'Título de la página',subtitle:'Subtítulo',radioHeading:'Título de la sección de radio',radioDisplay:'Etiqueta de radio',musicHeading:'Título de la sección de música',nowPlaying:'Etiqueta de reproducción actual',songLibrary:'Título de la biblioteca musical',playlistHeading:'Título de la lista',international:'Nombre de la primera categoría musical',italian:'Nombre de la segunda categoría musical',classic:'Nombre de la tercera categoría musical',stop:'Botón detener radio',addStation:'Botón añadir emisora',photoPrompt:'Texto de fotografía',photoChoose:'Botón elegir foto',createPlaylist:'Botón crear lista',deletePlaylist:'Botón eliminar lista',saveText:'Guardar textos',resetText:'Restablecer textos',stationHelp:'Usa la dirección directa del flujo de audio, no el enlace normal de la web de la emisora. Se necesita conexión a Internet.',stationName:'Nombre de la emisora',streamUrl:'Dirección directa del flujo (https://…)',radioNote:'Las emisoras necesitan conexión a Internet. Los enlaces normales a páginas web pueden no funcionar.',photoSmall:'Este marco se puede personalizar',addMusic:"＋ Añadir música",musicHelp:"Selecciona los archivos de audio: se copian al archivo musical del ordenador.",chooseSong:'Elige una canción de la lista',loading:'Cargando…',organizeHelp:'Elige categorías para cada canción. Las selecciones se guardan en el disco y se usan para los tres iconos de categoría.',playlistName:'Nombre de la lista',choosePlaylist:'Elegir una lista',queueEmpty:'Añade canciones con el botón ＋ junto a cada pista.',localSaved:'Las listas y las fotos se guardan en el disco de este dispositivo.',footer:'Versión de vista previa local · separada del sitio en línea actual',sosTitle:'SOS — Pedir ayuda',sosIntro:'Introduce y guarda tus contactos personales. Puedes llamar a cada contacto o preparar un SMS con tu ubicación.',contact:'Contacto',contactName:'nombre',phone:'Número de teléfono',call:'📞 Llamar',sendLocation:'📍 Enviar ubicación',saveContacts:'💾 Guardar contactos',call112:'📞 Llamar al 112',close:'Cerrar',sosNote:'Los contactos se guardan solo en el disco de este dispositivo. La ubicación requiere permiso y puede funcionar solo mediante HTTPS. El mensaje queda preparado: revísalo y pulsa Enviar. El sitio no envía SMS automáticamente ni sustituye a los servicios de emergencia.',remove:'Eliminar',noStations:'Aún no hay emisoras. Abre Ajustes para añadir tus emisoras favoritas.',noStationsSettings:'No hay emisoras añadidas. Añade tu primera emisora abajo.',audioFallback:'Tu navegador no admite la reproducción de audio.'},
      zh:{lang:'选择语言',audioUrl:'有声书网址',eq1:'均衡器颜色 — 左侧',eq2:'均衡器颜色 — 中间',eq3:'均衡器颜色 — 右侧',icons:'自定义三个音乐图标',iconsDesc:'为每个类别从设备中选择一张图片。图片会保存在此设备的磁盘上。',resetIcons:'恢复原始图标',textTitle:'自定义文字',pageTitle:'页面标题',subtitle:'副标题',radioHeading:'电台区域标题',radioDisplay:'电台显示标签',musicHeading:'音乐区域标题',nowPlaying:'当前播放标签',songLibrary:'歌曲库标题',playlistHeading:'播放列表标题',international:'第一音乐分类名称',italian:'第二音乐分类名称',classic:'第三音乐分类名称',stop:'停止电台按钮',addStation:'添加电台按钮',photoPrompt:'照片提示文字',photoChoose:'选择照片按钮',createPlaylist:'创建播放列表按钮',deletePlaylist:'删除播放列表按钮',saveText:'保存文字设置',resetText:'重置文字',stationHelp:'请使用音频流的直接地址，而不是电台普通网页链接。需要连接互联网。',stationName:'电台名称',streamUrl:'音频流直接地址（https://…）',radioNote:'电台需要互联网连接。普通网页链接可能无法播放。',photoSmall:'此相框可自定义',addMusic:"＋ 添加音乐",musicHelp:"选择音频文件：它们会复制到电脑的音乐文件夹。",chooseSong:'从列表中选择歌曲',loading:'正在加载…',organizeHelp:'为每首歌曲选择类别。选择会保存在磁盘上，并用于三个类别图标。',playlistName:'播放列表名称',choosePlaylist:'选择播放列表',queueEmpty:'点击每首曲目旁边的＋按钮添加歌曲。',localSaved:'播放列表和照片保存在此设备的磁盘上。',footer:'本地预览版本 · 与当前在线网站分开',sosTitle:'SOS — 请求帮助',sosIntro:'输入并保存个人联系人。你可以拨打联系人电话，或准备一条包含当前位置的短信。',contact:'联系人',contactName:'姓名',phone:'电话号码',call:'📞 呼叫',sendLocation:'📍 发送位置',saveContacts:'💾 保存联系人',call112:'📞 拨打112',close:'关闭',sosNote:'联系人仅保存在此设备的磁盘上。获取位置需要授权，并且可能仅在 HTTPS 下运行。短信会预先填写，请检查后点击发送。本网站不会自动发送短信，也不能替代紧急救援服务。',remove:'删除',noStations:'尚未添加电台。请打开设置并添加喜欢的电台。',noStationsSettings:'尚未添加电台。请在下方添加第一个电台。',audioFallback:'你的浏览器不支持音频播放。'}
    };
    const t=L[lang]||L.it;
    const direct=(sel,val)=>{const el=document.querySelector(sel);if(el&&val)el.textContent=val;};
    const label=(sel,val)=>{const el=document.querySelector(sel);if(!el||!val)return;const node=Array.from(el.childNodes).find(n=>n.nodeType===3&&n.textContent.trim());if(node)node.textContent=' '+val;};
    const labels=[['#language-label',t.lang],['#audiobooks-url-label',t.audioUrl],['.settings-extra label:nth-child(3)',t.eq1],['.settings-extra label:nth-child(4)',t.eq2],['.settings-extra label:nth-child(5)',t.eq3],['.category-icon-settings label:nth-child(1)',({it:'Immagine della prima categoria',en:'Image for the first category',fr:'Image de la première catégorie',de:'Bild für die erste Kategorie',es:'Imagen de la primera categoría',zh:'第一类别的图片'}[lang])],['#settings-text-form label:nth-child(1)',t.pageTitle],['#settings-text-form label:nth-child(2)',t.subtitle],['#settings-text-form label:nth-child(3)',t.radioHeading],['#settings-text-form label:nth-child(4)',t.radioDisplay],['#settings-text-form label:nth-child(5)',t.musicHeading],['#settings-text-form label:nth-child(6)',t.nowPlaying],['#settings-text-form label:nth-child(7)',t.songLibrary],['#settings-text-form label:nth-child(8)',t.playlistHeading],['#settings-text-form label:nth-child(9)',t.international],['#settings-text-form label:nth-child(10)',t.italian],['#settings-text-form label:nth-child(11)',t.classic],['#settings-text-form label:nth-child(12)',t.stop],['#settings-text-form label:nth-child(13)',t.addStation],['#settings-text-form label:nth-child(14)',t.photoPrompt],['#settings-text-form label:nth-child(15)',t.photoChoose],['#settings-text-form label:nth-child(16)',t.createPlaylist],['#settings-text-form label:nth-child(17)',t.deletePlaylist]];
    labels.forEach(([sel,v])=>label(sel,v));
    label('.category-icon-settings label:nth-child(2)',({it:'Immagine della seconda categoria',en:'Image for the second category',fr:'Image de la deuxième catégorie',de:'Bild für die zweite Kategorie',es:'Imagen de la segunda categoría',zh:'第二类别的图片'}[lang]));label('.category-icon-settings label:nth-child(3)',({it:'Immagine della terza categoria',en:'Image for the third category',fr:'Image de la troisième catégorie',de:'Bild für die dritte Kategorie',es:'Imagen de la tercera categoría',zh:'第三类别的图片'}[lang]));direct('#category-icons-heading',t.icons);direct('#category-icons-description',t.iconsDesc);direct('#reset-category-icons',t.resetIcons);
    const fileWords={it:{browse:'Sfoglia',none:'Nessun file selezionato',chosen:'File selezionato'},en:{browse:'Browse',none:'No file selected',chosen:'File selected'},fr:{browse:'Parcourir',none:'Aucun fichier sélectionné',chosen:'Fichier sélectionné'},de:{browse:'Durchsuchen',none:'Keine Datei ausgewählt',chosen:'Datei ausgewählt'},es:{browse:'Examinar',none:'Ningún archivo seleccionado',chosen:'Archivo seleccionado'},zh:{browse:'浏览',none:'未选择文件',chosen:'已选择文件'}}[lang]||{browse:'Browse',none:'No file selected',chosen:'File selected'};
    const iconLabels={it:['Immagine della prima categoria','Immagine della seconda categoria','Immagine della terza categoria'],en:['Image for the first category','Image for the second category','Image for the third category'],fr:['Image de la première catégorie','Image de la deuxième catégorie','Image de la troisième catégorie'],de:['Bild für die erste Kategorie','Bild für die zweite Kategorie','Bild für die dritte Kategorie'],es:['Imagen de la primera categoría','Imagen de la segunda categoría','Imagen de la tercera categoría'],zh:['第一类别的图片','第二类别的图片','第三类别的图片']}[lang]||['Image for the first category','Image for the second category','Image for the third category'];
    ['icon-international','icon-italian','icon-classic'].forEach((id,i)=>{const labelEl=document.getElementById(id+'-label');if(labelEl)labelEl.textContent=iconLabels[i];const input=document.getElementById(id+'-file');const status=document.getElementById(id+'-file-name');const btn=document.querySelector('[data-file-target="'+id+'-file"]');if(btn)btn.textContent=fileWords.browse;if(status){status.textContent=input&&input.files&&input.files[0]?input.files[0].name:fileWords.none;status.dataset.none=fileWords.none;status.dataset.chosen=fileWords.chosen;}});
direct('#settings-text-form button[type="submit"]',t.saveText);direct('#settings-reset',t.resetText);
    direct('#add-station-form button',translations[lang]?.addStation||({it:'Aggiungi la mia stazione',en:'Add my station',fr:'Ajouter ma station',de:'Meinen Sender hinzufügen',es:'Añadir mi emisora',zh:'添加我的电台'}[lang]));
    direct('#add-station-form + .note',t.stationHelp);direct('.right-column .panel .note',t.radioNote);direct('#song-now',t.chooseSong);direct('#add-local-music',t.addMusic);direct('#music-import-help',t.musicHelp);direct('#organize-help',t.organizeHelp);direct('#queue-empty',t.queueEmpty);direct('#playlist-name',null);direct('#playlist-name',null);
    const pname=document.getElementById('playlist-name');if(pname)pname.placeholder=t.playlistName;const psel=document.getElementById('playlist-select');if(psel)psel.setAttribute('aria-label',t.choosePlaylist);
    document.querySelectorAll('.photo-prompt small').forEach(el=>el.textContent=t.photoSmall);
    document.querySelectorAll('.sos-contact').forEach((row,i)=>{const labs=row.querySelectorAll('label');if(labs[0])labs[0].textContent=t.contact+' '+(i+1)+' — '+t.contactName;if(labs[1])labs[1].textContent=t.phone;const call=row.querySelector('.sos-call'),loc=row.querySelector('.sos-location');if(call)call.textContent=t.call;if(loc)loc.textContent=t.sendLocation;const name=row.querySelector('.sos-name');if(name)name.placeholder=({it:['Es. Paola','Es. Alessandro','Es. Edoardo'],en:['e.g. Paola','e.g. Alex','e.g. Edward'],fr:['ex. Paola','ex. Alex','ex. Édouard'],de:['z. B. Paola','z. B. Alex','z. B. Eduard'],es:['p. ej. Paola','p. ej. Alex','p. ej. Eduardo'],zh:['例如：Paola','例如：Alex','例如：Edoardo']}[lang]||['Es. Paola','Es. Alessandro','Es. Edoardo'])[i];const ph=row.querySelector('.sos-phone');if(ph)ph.placeholder=lang==='zh'?'电话号码':({it:'+39…',en:'+country code…',fr:'+indicatif…',de:'+Ländervorwahl…',es:'+prefijo…'}[lang]||'+39…');});
    direct('#sos-title',t.sosTitle);direct('.sos-intro',t.sosIntro);direct('#sos-save',t.saveContacts);direct('#sos-112',t.call112);direct('#sos-close',t.close);direct('.sos-note',t.sosNote);direct('.footer',t.footer);
    const audioEl=document.querySelector('audio');if(audioEl&&audioEl.childNodes.length)audioEl.childNodes[0].textContent=t.audioFallback;
    const addMusic=document.getElementById('add-local-music');if(addMusic)addMusic.setAttribute('aria-label',t.addMusic);
    document.querySelectorAll('#settings-stations .remove-button').forEach(b=>b.textContent=t.remove);
  }
  function saveExtras(){const lang=languageSelect.value;const url=audioUrl.value.trim();if(url){try{const u=new URL(url);if(!['http:','https:'].includes(u.protocol))throw new Error();document.getElementById('audiobook-website').href=u.href;}catch(_){alert('Inserisci un indirizzo valido che inizi con https:// o http://');return;}}document.documentElement.style.setProperty('--eq1',colorInputs[0].value);document.documentElement.style.setProperty('--eq2',colorInputs[1].value);document.documentElement.style.setProperty('--eq3',colorInputs[2].value);applyLanguage(lang);try{deviceStorage.setItem(extraKey,JSON.stringify({lang,url:audioUrl.value.trim(),colors:colorInputs.map(x=>x.value)}));alert((translations[lang]||translations.it).save);}catch(_){alert('Le modifiche sono applicate ma non possono essere salvate sul disco.');}}
  document.getElementById('save-extra-settings').addEventListener('click',saveExtras);
  languageSelect.addEventListener('change',()=>applyLanguage(languageSelect.value));
  try{const saved=JSON.parse(deviceStorage.getItem(extraKey)||'null');if(saved){if(saved.lang)languageSelect.value=saved.lang;if(saved.url){audioUrl.value=saved.url;document.getElementById('audiobook-website').href=saved.url;}if(Array.isArray(saved.colors)){saved.colors.slice(0,3).forEach((c,i)=>{if(/^#[0-9a-f]{6}$/i.test(c)){colorInputs[i].value=c;document.documentElement.style.setProperty('--eq'+(i+1),c);}});}}applyLanguage(languageSelect.value||'en');}catch(_){applyLanguage('en');}

  const iconKey='stanzaMusicCategoryIconsV1';
  const iconDefs=[
    {key:'international',file:'icon-international-file',preview:'icon-international-preview',target:'[data-category="international"] img'},
    {key:'italian',file:'icon-italian-file',preview:'icon-italian-preview',target:'[data-category="italian"] img'},
    {key:'classic',file:'icon-classic-file',preview:'icon-classic-preview',target:'[data-category="classic"] img'}
  ];
  const originalIcons={};iconDefs.forEach(d=>{const im=document.querySelector(d.target);if(im)originalIcons[d.key]=im.getAttribute('src');});
  function resizeImage(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>{const img=new Image();img.onerror=reject;img.onload=()=>{const canvas=document.createElement('canvas');canvas.width=300;canvas.height=300;const ctx=canvas.getContext('2d');const scale=Math.min(300/img.width,300/img.height);const w=Math.round(img.width*scale),h=Math.round(img.height*scale);ctx.clearRect(0,0,300,300);ctx.drawImage(img,(300-w)/2,(300-h)/2,w,h);resolve(canvas.toDataURL('image/jpeg',0.82));};img.src=reader.result;};reader.readAsDataURL(file);});}
  function applyIcons(values){iconDefs.forEach(d=>{const image=document.querySelector(d.target),preview=document.getElementById(d.preview);if(values&&values[d.key]){if(image)image.src=values[d.key];if(preview){preview.src=values[d.key];preview.hidden=false;}}else{if(image&&originalIcons[d.key])image.src=originalIcons[d.key];if(preview){preview.removeAttribute('src');preview.hidden=true;}}});}
  let savedIcons={};try{savedIcons=JSON.parse(deviceStorage.getItem(iconKey)||'{}')||{};}catch(_){}applyIcons(savedIcons);
  document.querySelectorAll('.custom-file-pick').forEach(btn=>btn.addEventListener('click',()=>{const input=document.getElementById(btn.dataset.fileTarget);if(input)input.click();}));
  iconDefs.forEach(d=>document.getElementById(d.file).addEventListener('change',async e=>{const nameEl=document.getElementById(d.file+'-name');if(nameEl)nameEl.textContent=e.target.files&&e.target.files[0]?e.target.files[0].name:(nameEl.dataset.none||'No file selected');const file=e.target.files&&e.target.files[0];if(!file)return;if(!file.type.startsWith('image/')){alert('Scegli un file immagine.');return;}try{const data=await resizeImage(file);const next={...savedIcons,[d.key]:data};try{deviceStorage.setItem(iconKey,JSON.stringify(next));savedIcons=next;applyIcons(savedIcons);}catch(_){alert('Immagine troppo grande per la memoria del browser. Prova con un’immagine più piccola.');}}catch(_){alert('Non riesco a leggere questa immagine. Prova un altro file.');}e.target.value='';}));
  document.getElementById('reset-category-icons').addEventListener('click',()=>{savedIcons={};try{deviceStorage.removeItem(iconKey);}catch(_){}applyIcons(savedIcons);iconDefs.forEach(d=>{const input=document.getElementById(d.file);if(input)input.value='';const status=document.getElementById(d.file+'-name');if(status)status.textContent=status.dataset.none||'No file selected';});});
})();;



(function(){
  const modal=document.getElementById('sos-modal');
  const closeBtn=document.getElementById('sos-close');
  const saveBtn=document.getElementById('sos-save');
  const storageKey='stanzaMusicaSosContactsV1';
  const rows=Array.from(document.querySelectorAll('.sos-contact'));
  function phoneFor(row){return row.querySelector('.sos-phone').value.trim();}
  function loadContacts(){
    try {
      const saved=JSON.parse(deviceStorage.getItem(storageKey)||'[]');
      rows.forEach((row,i)=>{if(saved[i]){row.querySelector('.sos-name').value=saved[i].name||'';row.querySelector('.sos-phone').value=saved[i].phone||'';}});
    } catch(e) { /* se lo spazio locale non è disponibile, i campi restano utilizzabili */ }
  }
  async function saveContacts(showMessage){
    const contacts=rows.map(row=>({name:row.querySelector('.sos-name').value.trim(),phone:phoneFor(row)}));
    try { deviceStorage.setItem(storageKey,JSON.stringify(contacts)); if(showMessage){await flushPreferences();alert('Contatti salvati su questo dispositivo.');} }
    catch(e) { if(showMessage) alert('Non è stato possibile salvare i contatti sul disco. Puoi comunque usarli finché la pagina resta aperta.'); }
  }
  function validPhone(phone){return phone && /^[+0-9() .-]{5,25}$/.test(phone);}
  function smsUrl(phone,message){return 'sms:'+phone.replace(/[^+0-9]/g,'')+'&body='+encodeURIComponent(message);}
  function sendLocation(row){
    const phone=phoneFor(row);
    if(!validPhone(phone)){alert('Inserisci prima un numero di telefono valido per questo contatto.');return;}
    if(!navigator.geolocation){alert('Questo dispositivo/browser non permette di rilevare la posizione.');return;}
    saveContacts(false);
    if(!window.isSecureContext){alert('Per rilevare la posizione, apri la pagina del sito tramite HTTPS.');return;}
    const button=row.querySelector('.sos-location');
    const original=button.textContent;
    const isPhone=applePhone;
    // Apriamo la scheda dal gesto dell'utente: così Firefox è meno propenso a bloccarla.
    let mapWindow=null;
    if(!isPhone){try{mapWindow=window.open('about:blank','_blank');}catch(e){mapWindow=null;}}
    button.disabled=true; button.textContent='Rilevo la posizione…';
    navigator.geolocation.getCurrentPosition(function(pos){
      button.disabled=false;button.textContent=original;
      const lat=pos.coords.latitude.toFixed(6),lon=pos.coords.longitude.toFixed(6);
      const link='https://maps.google.com/?q='+lat+','+lon;
      const name=row.querySelector('.sos-name').value.trim();
      const message='Ho bisogno di aiuto. La mia posizione: '+link+(name?' — messaggio per '+name:'');
      if(isPhone){
        window.location.href=smsUrl(phone,message);
      }else if(mapWindow&&!mapWindow.closed){
        mapWindow.location.href=link;
        alert('Posizione rilevata. Ho aperto Google Maps in una nuova scheda. Per inviare un SMS con questa posizione, usa il telefono.');
      }else{
        alert('Posizione rilevata. Copia questo collegamento e aprilo nel browser:\n'+link+'\nPer inviare un SMS con questa posizione, usa il telefono.');
      }
    },function(err){
      button.disabled=false;button.textContent=original;
      if(mapWindow&&!mapWindow.closed)mapWindow.close();
      let msg='Non riesco a ottenere la posizione.';
      if(err.code===1)msg='Hai negato il permesso di usare la posizione. Abilitalo nelle impostazioni del browser.';
      else if(err.code===2)msg='La posizione non è disponibile in questo momento.';
      else if(err.code===3)msg='La richiesta della posizione è scaduta. Riprova.';
      alert(msg+' Puoi comunque usare il pulsante Chiama.');
    },{enableHighAccuracy:true,timeout:15000,maximumAge:10000});
  }
  // Il pulsante SOS si trova più avanti nella pagina: usiamo un listener delegato.
  document.addEventListener('click',function(e){
    const trigger=e.target.closest('#sos-open');
    if(trigger&&applePhone){modal.hidden=false;}
  });
  closeBtn.addEventListener('click',function(){modal.hidden=true;});
  modal.addEventListener('click',function(e){if(e.target===modal)modal.hidden=true;});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!modal.hidden)modal.hidden=true;});
  saveBtn.addEventListener('click',function(){saveContacts(true);});
  rows.forEach(function(row){
    row.querySelector('.sos-call').addEventListener('click',function(){
      const phone=phoneFor(row);
      if(!validPhone(phone)){alert('Inserisci prima un numero di telefono valido per questo contatto.');return;}
      saveContacts(false); window.location.href='tel:'+phone.replace(/[^+0-9]/g,'');
    });
    row.querySelector('.sos-location').addEventListener('click',function(){sendLocation(row);});
  });
  document.getElementById('sos-112').addEventListener('click',function(){window.location.href='tel:112';});
  loadContacts();
})();

// Device archive and backup controls. Preparing and saving are deliberately separate
// taps: iPadOS requires a real user gesture to open a save/share action.
const backupStatus=$('backup-status'),backupReady=$('backup-ready'),saveBackup=$('save-backup');
let prepared=null,backupUrl=null;
function lockBackup(value){backupBusy=value;$('prepare-backup').disabled=value||!archive;$('restore-backup').disabled=value||!archive;}
function clearPrepared(){if(backupUrl)URL.revokeObjectURL(backupUrl);backupUrl=null;prepared=null;backupReady.hidden=true;$('backup-confirm').disabled=true;saveBackup.removeAttribute('href');}
function bytesLabel(n){return n>=1024*1024*1024?(n/(1024*1024*1024)).toFixed(2)+' GB':(n/(1024*1024)).toFixed(1)+' MB';}
async function storageInfo(requestPersistence=false){
 if(!archive)return;
 try{
  if(navigator.storage?.persisted)persisted=await navigator.storage.persisted();
  if(requestPersistence&&!persisted&&navigator.storage?.persist)persisted=await navigator.storage.persist();
  const stat=await navigator.storage?.estimate?.();
  $('archive-storage-status').textContent=(persisted?'Archivio persistente autorizzato.':'Conservazione non garantita da Apple: mantieni una copia esterna.')+(stat?.quota&&Number.isFinite(stat.usage)?' Spazio utilizzato dall’app: '+bytesLabel(stat.usage)+' / '+bytesLabel(stat.quota)+' stimati.':'');
 }catch(_){$('archive-storage-status').textContent='Non è possibile verificare la persistenza: conserva una copia esterna.';}
 updateTopStatus();
}
$('backup-reminder').addEventListener('click',()=>{$('settings-page').hidden=false;$('settings-toggle').setAttribute('aria-expanded','true');$('backup-panel').scrollIntoView({block:'start',behavior:'smooth'});});
$('prepare-backup').addEventListener('click',async()=>{
 if(!archive||backupBusy||importing||booksImporting||deleting){backupStatus.textContent='Attendi la fine dell’operazione in corso.';return;}
 lockBackup(true);clearPrepared();backupStatus.textContent='Preparazione della copia di sicurezza…';
 try{
  await flushPreferences();const preparedAt=Date.now();const data=await archive.backup();
  prepared={...data,preparedAt};backupUrl=URL.createObjectURL(data.blob);
  saveBackup.href=backupUrl;saveBackup.download='Mr-Gos-backup-'+new Date().toISOString().slice(0,10)+'.mrgos-backup';
  backupReady.hidden=false;backupStatus.textContent='Backup pronto: '+data.count+' file audio, '+bytesLabel(data.blob.size)+'. Premi «Salva file di backup» e conserva il file nell’app File o sul computer.';
 }catch(err){backupStatus.textContent='Backup non riuscito: '+MrGosArchive.niceError(err);}
 finally{lockBackup(false);}
});
saveBackup.addEventListener('click',e=>{
 if(!prepared){e.preventDefault();return;}
 $('backup-confirm').disabled=false;
 backupStatus.textContent='Controlla che il file sia stato salvato in File/Download. Solo dopo premi «Ho salvato il file».';
});
$('backup-confirm').addEventListener('click',async()=>{
 if(!prepared)return;
 try{await archive.recordBackup(prepared.preparedAt);const m=await archive.meta();backupLast=prepared.preparedAt;backupDirty=Number(m.changed||0)>backupLast;updateTopStatus();backupStatus.textContent=backupDirty?'Backup salvato. Sono presenti modifiche successive alla copia.':'Backup confermato. La copia rimane nel file che hai salvato.';$('backup-confirm').disabled=true;}
 catch(err){backupStatus.textContent='Non riesco a registrare la conferma: '+MrGosArchive.niceError(err);}
});
$('restore-backup').addEventListener('click',()=>{if(!backupBusy&&!importing&&!booksImporting&&!deleting&&archive)$('restore-file').click();});
$('restore-file').addEventListener('change',async e=>{
 const file=e.target.files?.[0];e.target.value='';if(!file||!archive||backupBusy||importing||booksImporting||deleting)return;
 lockBackup(true);backupStatus.textContent='Controllo del file di backup…';
 try{
  const decoded=await MrGosArchive.decodeBackup(file);
  if(!confirm('Il backup contiene '+decoded.media.length+' file audio. Sostituire completamente la musica, gli audiolibri e le impostazioni presenti su questo dispositivo? Si consiglia di salvare prima un backup dei dati attuali.')){backupStatus.textContent='Ripristino annullato. I dati attuali sono intatti.';return;}
  restoring=true;await flushPreferences();clearStream();
  backupStatus.textContent='Ripristino in corso. Non chiudere Mr Gos…';
  await archive.restore(decoded);backupStatus.textContent='Ripristino completato. Riavvio il lettore…';location.reload();
 }catch(err){backupStatus.textContent='Ripristino non riuscito: '+MrGosArchive.niceError(err);}
 finally{restoring=false;lockBackup(false);}
});
lockBackup(false);if(archive)storageInfo(false);
const appleUi={
 it:['Backup e ripristino','Salva una copia di musica, audiolibri, playlist, radio, foto, contatti SOS e impostazioni. Conserva il file nell’app File o sul computer. Nessun dato personale viene caricato in rete.','Prepara backup completo','Ripristina da backup','Salva file di backup','Ho salvato il file','Backup da fare','↻ Aggiorna programma','Volume: usa i tasti del dispositivo'],
 en:['Backup and restore','Save a copy of music, audiobooks, playlists, radio, photos, SOS contacts and settings. Keep the file in Files or on your computer. No personal data is uploaded.','Prepare complete backup','Restore from backup','Save backup file','I saved the file','Backup needed','↻ Update program','Volume: use the device buttons'],
 fr:['Sauvegarde et restauration','Sauvegardez musique, livres audio, listes, radios, photos, contacts SOS et réglages. Conservez le fichier dans Fichiers ou sur votre ordinateur. Aucune donnée personnelle n’est envoyée.','Préparer la sauvegarde','Restaurer la sauvegarde','Enregistrer la sauvegarde','Fichier enregistré','Sauvegarde conseillée','↻ Mettre à jour','Volume : boutons de l’appareil'],
 de:['Sichern und wiederherstellen','Sichere Musik, Hörbücher, Playlists, Radio, Fotos, SOS-Kontakte und Einstellungen. Bewahre die Datei in Dateien oder auf dem Computer auf. Persönliche Daten werden nicht hochgeladen.','Sicherung vorbereiten','Sicherung wiederherstellen','Sicherungsdatei speichern','Datei gespeichert','Sicherung empfohlen','↻ Programm aktualisieren','Lautstärke: Gerätetasten verwenden'],
 es:['Copia de seguridad y restauración','Guarda música, audiolibros, listas, radios, fotos, contactos SOS y ajustes. Conserva el archivo en Archivos o en tu ordenador. No se envían datos personales.','Preparar copia completa','Restaurar copia','Guardar copia','He guardado el archivo','Copia recomendada','↻ Actualizar programa','Volumen: usa los botones del dispositivo'],
 zh:['备份和恢复','保存音乐、有声书、播放列表、电台、照片、SOS 联系人和设置。请将备份保存在文件 App 或电脑中。个人数据不会上传。','准备完整备份','从备份恢复','保存备份文件','我已保存文件','建议备份','↻ 更新程序','音量：使用设备按键']
};
function applyAppleWords(){const w=appleUi[$('app-language').value]||appleUi.it;['backup-heading','backup-description','prepare-backup','restore-backup','save-backup','backup-confirm','backup-reminder','pwa-update-button','apple-volume-note'].forEach((id,i)=>{$(id).textContent=w[i];});}
$('app-language').addEventListener('change',applyAppleWords);applyAppleWords();

document.addEventListener('click',()=>{if(archive&&!persisted)storageInfo(true);},{once:true});

// Stable Apple web app: upgrades are downloaded from the common repository.
// The original scope, icon, IndexedDB and archive schema stay unchanged.
const status=$('pwa-update-status'),button=$('pwa-update-button');
status.textContent='Versione '+APP_VERSION+' · Apple';
let registration=null;
const swUrl=new URL('./service-worker.js',location.href);
const updateText={
 it:['Controllo aggiornamenti…','Il lettore è aggiornato','Nessun aggiornamento Apple pubblicato.','Disponibile la versione','Installarla adesso? I dati personali restano sul dispositivo.','Scaricamento e verifica…','Aggiornamento installato. Riavvio del lettore…','Attendi la fine dell’operazione in corso.','Aggiornamento pronto. Riapri Mr Gos quando hai terminato.','Controllo o installazione non riusciti:','Aggiornamento del servizio offline disponibile. Installarlo ora?'],
 en:['Checking for updates…','The player is up to date','No Apple update has been published.','Version available:','Install now? Personal data stays on this device.','Downloading and verifying…','Update installed. Reloading…','Finish the current operation first.','Update ready. Reopen Mr Gos when finished.','Update failed:','Offline service update available. Install now?'],
 fr:['Recherche de mises à jour…','Le lecteur est à jour','Aucune mise à jour Apple publiée.','Version disponible :','Installer maintenant ? Les données restent sur cet appareil.','Téléchargement et vérification…','Mise à jour installée. Redémarrage…','Terminez l’opération en cours.','Mise à jour prête. Rouvrez Mr Gos.','Échec de la mise à jour :','Mettre à jour le service hors ligne ?'],
 de:['Suche nach Updates…','Der Player ist aktuell','Kein Apple-Update veröffentlicht.','Verfügbare Version:','Jetzt installieren? Persönliche Daten bleiben auf dem Gerät.','Download und Überprüfung…','Update installiert. Neustart…','Beende zuerst den laufenden Vorgang.','Update bereit. Öffne Mr Gos erneut.','Update fehlgeschlagen:','Offline-Dienst aktualisieren?'],
 es:['Buscando actualizaciones…','El reproductor está actualizado','No hay actualización Apple publicada.','Versión disponible:','¿Instalar ahora? Los datos permanecen en este dispositivo.','Descargando y verificando…','Actualización instalada. Reiniciando…','Termina la operación actual.','Actualización lista. Abre Mr Gos otra vez.','Error de actualización:','¿Actualizar el servicio sin conexión?'],
 zh:['正在检查更新…','播放器已是最新版本','尚未发布 Apple 更新。','可用版本：','立即安装？个人数据保留在设备上。','正在下载和验证…','更新已安装。正在重新启动…','请先完成当前操作。','更新已就绪。完成操作后重新打开 Mr Gos。','更新失败：','更新离线服务？']
};
const uw=()=>updateText[$('app-language')?.value]||updateText.it;
const updateBusy=()=>backupBusy||importing||booksImporting||deleting||restoring;
function controlled(){return navigator.serviceWorker?.controller?.scriptURL===swUrl.href;}
async function bootOffline(){
 if(!('serviceWorker' in navigator)||!isSecureContext){status.textContent='Apri da Safari tramite HTTPS.';return;}
 try{
  registration=await navigator.serviceWorker.register('./service-worker.js',{scope:'./',updateViaCache:'none'});
  function check(){offlineReady=controlled()&&!!registration.active;updateTopStatus();if(registration.waiting)status.textContent='Aggiornamento del servizio disponibile · '+APP_VERSION;}
  navigator.serviceWorker.addEventListener('controllerchange',check);
  registration.addEventListener('updatefound',()=>registration.installing?.addEventListener('statechange',check));
  check();navigator.serviceWorker.ready.then(check);
 }catch(err){status.textContent='Preparazione offline non riuscita: '+err.message;}
}
function messageWorker(type,data={},timeout=30000){
 return new Promise((resolve,reject)=>{
  const worker=navigator.serviceWorker.controller;
  if(!worker||!controlled()){reject(Error('Servizio offline non ancora pronto. Riapri Mr Gos.'));return;}
  const channel=new MessageChannel();
  const close=()=>{clearTimeout(timer);channel.port1.close();};
  const timer=setTimeout(()=>{close();reject(Error('Risposta non ricevuta. Riprova.'));},timeout);
  channel.port1.onmessage=e=>{close();if(e.data?.ok)resolve(e.data);else reject(Error(e.data?.error||'Risposta non valida.'));};
  channel.port1.onmessageerror=()=>{close();reject(Error('Risposta non leggibile.'));};
  try{worker.postMessage({type,...data},[channel.port2]);}catch(err){close();reject(err);}
 });
}
async function reloadSafely(t){
 if(updateBusy()){status.textContent=t[8];return;}
 await flushPreferences();
 if(updateBusy()||storageFailure||unsaved.size){status.textContent=t[8];return;}
 status.textContent=t[6];location.reload();
}
button.addEventListener('click',async()=>{
 const t=uw();
 if(updateBusy()){status.textContent=t[7];return;}
 button.disabled=true;status.textContent=t[0];
 try{
  if(!registration||!controlled())throw Error('Servizio offline non ancora disponibile. Riapri Mr Gos.');
  await flushPreferences();
  if(storageFailure||unsaved.size)throw Error('Salva le modifiche prima di aggiornare.');
  // A new engine can still be published at the original address if needed.
  // Normal release updates are entirely in the central repository.
  if(registration.waiting){
   if(!confirm(t[10]))return;
   if(updateBusy()){status.textContent=t[7];return;}
   const old=registration.waiting;
   status.textContent=t[5];
   const activated=new Promise(resolve=>{
    const timer=setTimeout(()=>resolve(false),15000);
    navigator.serviceWorker.addEventListener('controllerchange',()=>{clearTimeout(timer);resolve(true);},{once:true});
   });
   old.postMessage({type:'SKIP_WAITING'});
   if(await activated)await reloadSafely(t);else status.textContent=t[8];
   return;
  }
  const offer=await messageWorker('CHECK_RELEASE');
  if(offer.current!==APP_VERSION){await reloadSafely(t);return;}
  if(!offer.registered){status.textContent=t[2];return;}
  if(!offer.available){status.textContent=t[1]+' ('+APP_VERSION+').';return;}
  const notice=t[3]+' '+offer.version;
  status.textContent=notice;
  if(!confirm(notice+'\n\n'+offer.notes+'\n\n'+t[4]))return;
  if(updateBusy()){status.textContent=t[7];return;}
  audio.pause();
  status.textContent=t[5];
  await messageWorker('APPLY_RELEASE',{version:offer.version},120000);
  await reloadSafely(t);
 }catch(err){status.textContent=t[9]+' '+err.message;}
 finally{button.disabled=false;}
});
bootOffline();
})().catch(err=>{console.error(err);const p=document.getElementById('offline-status');if(p)p.textContent='Impossibile avviare Mr Gos: '+err.message;});
