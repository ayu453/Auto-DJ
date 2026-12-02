import { AudioEngine } from './audio/AudioEngine.js';
import { Deck } from './audio/Deck.js';
import { Mixer } from './audio/Mixer.js';
import { AutoDJ } from './autodj/AutoDJ.js';
import { MusicLibrary } from './library/MusicLibrary.js';
import { storage } from './library/Storage.js';
import { renderWaveform, updateWaveform } from './components/Waveform.js';
import { updateDeckUI } from './components/DeckUI.js';
import { renderLibrary } from './components/LibraryUI.js';
import { mountProConsole } from './components/ProConsole.js';
import { mountStemConsole } from './components/StemConsole.js';
const $=(s,r=document)=>r.querySelector(s);
export function mountApp(root){
 root.innerHTML=`<main class="shell"><header class="topbar"><div class="brand"><div class="logo">A</div><div><h1>AUTO DJ</h1><small>AUTONOMOUS DJ ENGINE</small></div></div><div class="status"><i class="dot"></i><span id="systemStatus">SYSTEM READY</span></div></header>
 <section class="hero"><div><div class="eyebrow">AUTONOMOUS MIXING · LIVE REMIX PERFORMANCE</div><h2>Let the music flow.</h2><p>Load your tracks, press Start, and AUTO DJ handles the decks, tempo, remix layers and transitions.</p></div><div class="auto-state" id="autoState">● AUTO DJ STANDBY</div></section>
 <section class="decks">${['A','B'].map(id=>`<article class="panel deck" id="deck${id}"><div class="deck-head"><span class="deck-name">DECK ${id}</span><span class="deck-state" id="state${id}">EMPTY</span></div><div class="track-title" id="title${id}">No track loaded</div><div class="track-sub" id="artist${id}">Add music to your library</div><div class="wave" id="wave${id}"></div><div class="progress"><i id="progress${id}"></i></div><input class="seek-slider" id="seek${id}" type="range" min="0" max="0" step=".1" value="0" data-seek="${id}" disabled><div class="time-row"><span id="elapsed${id}">0:00</span><span id="duration${id}">0:00</span></div><div class="controls"><button class="btn iconbtn" data-action="cue" data-deck="${id}">↶</button><button class="btn iconbtn primary" data-action="play" data-deck="${id}">▶</button><button class="btn iconbtn" data-action="stop" data-deck="${id}">■</button></div><div class="knobs">${['LOW','MID','HIGH'].map((b,i)=>`<div class="control"><label>${b} EQ <span id="${b.toLowerCase()}Val${id}">0 dB</span></label><input type="range" min="-12" max="12" value="0" data-eq="${i}" data-deck="${id}"></div>`).join('')}</div></article>`).join('')}</section>
 <section class="panel mixer"><div><div class="mix-title">MASTER OUTPUT</div><div class="mix-control"><label>MASTER LEVEL <span id="masterVal">80%</span></label><input id="master" type="range" min="0" max="100" value="80"></div></div><div><div class="mix-title">CROSSFADER</div><div class="cross-wrap"><span>DECK A</span><input id="crossfader" type="range" min="0" max="100" value="50"><span>DECK B</span></div></div><div class="mix-actions"><button class="btn primary" id="startAuto">▶ START AUTO DJ</button><button class="btn" id="stopAuto">STOP AUTO</button></div></section>
 <section class="panel library"><div class="library-head"><div><h3>MUSIC LIBRARY <span id="trackCount" class="muted">(0 tracks)</span></h3><small class="muted">Stored locally in this browser</small></div><div class="library-actions"><input id="search" class="search" placeholder="Search tracks…"><label class="btn primary" for="filePicker">＋ ADD MUSIC</label><input id="filePicker" class="file-input" type="file" accept="audio/*" multiple><button class="btn" id="shuffle">SHUFFLE</button></div></div><div class="track-list" id="trackList"><div class="empty">Your library is empty. Add local audio files to get started.</div></div><div class="notice">Audio and analysis stay on this device. Transition loops use excerpts from the full mix; AI automatically prepares and mixes stems in the background.</div></section></main><div id="toast" hidden class="toast"></div>`;
 let engine,decks,mixer,autoDJ,proConsole,stemConsole,library=new MusicLibrary(),toastTimer;
 const setStatus=t=>$('#systemStatus',root).textContent=t;
 const toast=msg=>{const el=$('#toast',root);el.textContent=msg;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,3200);};
 const updateDeck=id=>updateDeckUI(id,decks[id],root);
 const refreshLibrary=()=>{renderLibrary($('#trackList',root),library.tracks,$('#search',root).value);$('#trackCount',root).textContent='('+library.tracks.length+' tracks)';};
 const loadTrack=async(id,track)=>{await mixer.resume();decks[id].load(track);renderWaveform($('#wave'+id,root));updateDeck(id);setStatus('TRACK LOADED');};
 const setAutoState=enabled=>{$('#autoState',root).textContent=enabled?'● AUTO DJ ACTIVE':'● AUTO DJ STANDBY';setStatus(enabled?'AUTOMIX RUNNING':'SYSTEM READY');};
 async function addFiles(files){let errors=0,done=0;await library.addFiles(files,r=>{if(r.error)errors++;else done++;setStatus('ANALYSING MUSIC '+(done+errors)+'/'+files.length);});refreshLibrary();setStatus('SYSTEM READY');toast(errors?done+' added · '+errors+' failed.':done+' tracks analysed and added.');}
 async function boot(){
  try{engine=new AudioEngine();await engine.initialize();decks={A:new Deck('A',engine),B:new Deck('B',engine)};mixer=new Mixer(engine,decks.A,decks.B);
   autoDJ=new AutoDJ({decks,mixer,getTracks:()=>library.tracks,onState:setAutoState,onActiveDeck:updateDeck,onAIStatus:message=>setStatus(message.toUpperCase()),onBrainUpdate:s=>{if(autoDJ?.enabled)setStatus('AUTO DJ · ENERGY '+s.targetEnergy+'% · '+s.transitions+' MIXES');}});
   proConsole=mountProConsole(root,{decks,engine,toast});
   stemConsole=mountStemConsole(root,{decks,toast,getAutoDJ:()=>autoDJ});
   autoDJ.onTransition=plan=>{setStatus('AI MIX · '+plan.style.replaceAll('-',' ').toUpperCase());root.dispatchEvent(new CustomEvent('autodj:transition',{detail:plan}));};
   await library.load();const setting=await storage.getSetting('shuffle');autoDJ.setShuffle(!!setting?.value);$('#shuffle',root).textContent=setting?.value?'SHUFFLE ON':'SHUFFLE';refreshLibrary();for(const id of ['A','B']){renderWaveform($('#wave'+id,root));updateDeck(id);}if(!engine.workletReady)toast('Browser time-stretch fallback active.');
  }catch(err){console.error(err);toast('Audio engine could not start.');setStatus('AUDIO UNAVAILABLE');return;}
  root.addEventListener('click',async e=>{const load=e.target.closest('[data-load]');if(load){const t=library.tracks.find(x=>x.id===load.dataset.id);if(t)await loadTrack(load.dataset.load,t);return;}const del=e.target.closest('[data-delete]');if(del){await library.remove(del.dataset.delete);refreshLibrary();return;}const a=e.target.closest('[data-action]');if(a){const d=decks[a.dataset.deck];await mixer.resume();if(a.dataset.action==='play'){if(d.playing)d.pause();else if(d.track)await d.play();else toast('Load a track first.');}else if(a.dataset.action==='stop')d.stop();else d.cue();updateDeck(a.dataset.deck);}});
  $('#filePicker',root).addEventListener('change',e=>{addFiles([...e.target.files]);e.target.value='';});$('#search',root).addEventListener('input',refreshLibrary);
  root.querySelectorAll('[data-seek]').forEach(x=>x.addEventListener('input',()=>{decks[x.dataset.seek].setCurrentTime(+x.value);updateDeck(x.dataset.seek);}));
  $('#crossfader',root).addEventListener('input',e=>mixer.setCrossfader(+e.target.value/100));$('#master',root).addEventListener('input',e=>{mixer.setMaster(+e.target.value/100);$('#masterVal',root).textContent=e.target.value+'%';});
  root.querySelectorAll('[data-eq]').forEach(x=>x.addEventListener('input',()=>{const id=x.dataset.deck,b=+x.dataset.eq,v=+x.value;decks[id].setEQ(b,v);$('#'+['lowVal','midVal','highVal'][b]+id,root).textContent=v+' dB';}));
  $('#startAuto',root).addEventListener('click',async()=>{try{await autoDJ.start();toast('AUTO DJ started.');}catch(e){toast(e.message);}});$('#stopAuto',root).addEventListener('click',()=>{autoDJ.stop();setAutoState(false);toast('AUTO DJ stopped.');});
  $('#shuffle',root).addEventListener('click',async()=>{const v=!autoDJ.selector.shuffle;autoDJ.setShuffle(v);await storage.putSetting('shuffle',v);$('#shuffle',root).textContent=v?'SHUFFLE ON':'SHUFFLE';});
  const frame=async()=>{if(!root.isConnected)return;for(const id of ['A','B']){updateDeck(id);updateWaveform($('#wave'+id,root),decks[id]);decks[id].syncStemPlayback();}await autoDJ.tick();requestAnimationFrame(frame);};requestAnimationFrame(frame);
  let recoveringAudio=false;
  const recoverAudio=async()=>{
   if(document.visibilityState==='hidden'||!autoDJ?.enabled||recoveringAudio)return;
   recoveringAudio=true;
   try{
    await engine.resume();
    const ids=autoDJ.transitions.running?['A','B']:[autoDJ.active];
    for(const id of ids){const deck=decks[id];if(deck?.track&&deck.audio.paused)await deck.play();}
    await autoDJ.tick();
   }catch(error){console.warn('Audio resume recovery deferred',error);setStatus('TAP START TO RESUME AUDIO');}
   finally{recoveringAudio=false;}
  };
  document.addEventListener('visibilitychange',recoverAudio);
  window.addEventListener('pageshow',recoverAudio);
  window.addEventListener('focus',recoverAudio);
  window.addEventListener('beforeunload',()=>{autoDJ.destroy();proConsole?.destroy();stemConsole?.destroy();decks.A.dispose();decks.B.dispose();engine.destroy();},{once:true});
 }
 boot();
}