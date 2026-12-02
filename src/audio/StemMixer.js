export const STEM_ROLES=['vocals','drums','bass','other'];
const clamp=(v,min=0,max=1)=>Math.max(min,Math.min(max,Number(v)||0));
const roleFor=name=>{const n=String(name).toLowerCase();return STEM_ROLES.find(role=>new RegExp('(^|[_ .-])'+role+'([_ .-]|$)').test(n))||'other';};
export class StemMixer {
 constructor(deck){this.deck=deck;this.context=deck.context;this.buffers=new Map();this.levels={vocals:1,drums:1,bass:1,other:1};this.sources=[];this.nodes=new Map();this.autoDuck=1;this.vocalSegments=[];this.vocalStep=.05;this.startOffset=0;this.startedAt=0;this.lastSyncAt=0;this.lastDeckTime=0;this.syncCount=0;}
 async load(files){const next=new Map();for(const file of files){const role=roleFor(file.name),bytes=await file.arrayBuffer(),buffer=await this.context.decodeAudioData(bytes);next.set(role,buffer);}if(!next.size)throw new Error('No usable stem audio files found.');return this.loadBuffers(next);}
 loadBuffers(next){for(const [role,buffer] of next){if(!STEM_ROLES.includes(role)||!buffer?.numberOfChannels)throw new Error('Invalid stem buffer: '+role);}this.stop();this.buffers=new Map(next);this.vocalSegments=this.buffers.has('vocals')?this.analyzeVocals(this.buffers.get('vocals')):[];if(this.deck.playing)this.start(this.deck.currentTime);return this.summary;}
 analyzeVocals(buffer){const left=buffer.getChannelData(0),right=buffer.numberOfChannels>1?buffer.getChannelData(1):left,hop=Math.max(256,Math.round(buffer.sampleRate*this.vocalStep)),rms=[];for(let start=0;start<left.length;start+=hop){let sum=0,count=0,end=Math.min(left.length,start+hop);for(let i=start;i<end;i+=2){const v=(left[i]+right[i])*.5;sum+=v*v;count++;}rms.push(Math.sqrt(sum/Math.max(1,count)));}const sorted=[...rms].sort((a,b)=>a-b),p90=sorted[Math.floor(sorted.length*.9)]||0,threshold=Math.max(.003,p90*.13);const active=rms.map((v,i)=>v>threshold&&v>p90*.035);for(let i=1;i<active.length-1;i++)if(!active[i]&&active[i-1]&&active[i+1])active[i]=true;const segments=[];let start=-1;for(let i=0;i<=active.length;i++){if(i<active.length&&active[i]&&start<0)start=i;if((i===active.length||!active[i])&&start>=0){const end=i;if(end-start>=3)segments.push({start:start*this.vocalStep,end:end*this.vocalStep});start=-1;}}return segments;}
 isVocalActive(time){let lo=0,hi=this.vocalSegments.length-1;while(lo<=hi){const mid=(lo+hi)>>1,s=this.vocalSegments[mid];if(time<s.start)hi=mid-1;else if(time>=s.end)lo=mid+1;else return true;}return false;}
 setAutoDuck(value){this.autoDuck=clamp(value);const node=this.nodes.get('vocals');if(node)node.gain.setTargetAtTime(this.levels.vocals*this.autoDuck,this.context.currentTime,.045);}
 start(offset=0){if(!this.buffers.size)return false;this.stop();this.startOffset=Math.max(0,offset);this.startedAt=this.context.currentTime;this.lastSyncAt=this.startedAt;this.lastDeckTime=this.startOffset;this.syncCount=0;this.deck.setMediaLevel(0,.025);for(const [role,buffer] of this.buffers){if(offset>=buffer.duration)continue;const source=this.context.createBufferSource(),gain=this.context.createGain();source.buffer=buffer;source.playbackRate.value=this.deck.timeStretch?1:(this.deck.rate||1);gain.gain.value=this.levels[role]*(role==='vocals'?this.autoDuck:1);source.connect(gain);gain.connect(this.deck.timeStretch||this.deck.effects.input);source.onended=()=>{try{source.disconnect();gain.disconnect();}catch{}};source.start(0,Math.max(0,offset));this.sources.push(source);this.nodes.set(role,gain);}return true;}
 stop(){for(const source of this.sources){try{source.stop();}catch{}try{source.disconnect();}catch{}}this.sources=[];for(const node of this.nodes.values()){try{node.disconnect();}catch{}}this.nodes.clear();}
 setRate(value){
  const rate=this.deck.timeStretch?1:Math.max(.94,Math.min(1.06,Number(value)||1));
  for(const source of this.sources)source.playbackRate.setTargetAtTime(rate,this.context.currentTime,.02);
  // Re-anchor the expected playback clock after tempo changes.
  this.startOffset=this.deck.currentTime;
  this.startedAt=this.context.currentTime;
  this.lastDeckTime=this.startOffset;
}
 syncToDeck(){
  if(!this.active||!this.deck.playing||!this.sources.length)return;
  const now=this.context.currentTime;
  if(now-this.lastSyncAt<.2)return;
  this.lastSyncAt=now;
  const deckTime=this.deck.currentTime;
  // With SoundTouch, all sources share one time-stretch node; restarting individual
  // stems would reset their phase independently and make alignment worse.
  if(this.deck.timeStretch){this.lastDeckTime=deckTime;return;}
  const expected=this.startOffset+(now-this.startedAt)*(this.deck.rate||1);
  const drift=deckTime-expected;
  if(Math.abs(drift)>.065){
   // Restart the full stem set together at the media element's authoritative clock.
   this.start(deckTime);
   return;
  }
  this.lastDeckTime=deckTime;
 }
 setLevel(role,value){if(!STEM_ROLES.includes(role))return;this.levels[role]=clamp(value);const node=this.nodes.get(role);if(node)node.gain.setTargetAtTime(this.levels[role]*(role==='vocals'?this.autoDuck:1),this.context.currentTime,.025);}
 clear(){this.stop();this.buffers.clear();this.vocalSegments=[];this.autoDuck=1;this.deck.setMediaLevel(1,.025);}
 get active(){return this.buffers.size>0;}
 get hasVocals(){return this.buffers.has('vocals')&&this.vocalSegments.length>0;}
 get summary(){return [...this.buffers.keys()];}
}