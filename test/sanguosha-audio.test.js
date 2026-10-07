// Playback/probing tests inject real controllable dependencies, never Node relative-URL fetch.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SOUND_MANIFEST,createAudio,AUDIO_BASE} from '../src/sanguosha/audio.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const keys=Object.keys(SOUND_MANIFEST);
const response=(ok=true,type='audio/mpeg')=>({ok,headers:{get:()=>type}});
const blockedError=()=>Object.assign(new Error('User gesture required'),{name:'NotAllowedError'});
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};}
function clock(){let id=0;const timers=new Map();return{setTimeout(fn){timers.set(++id,fn);return id;},clearTimeout(key){timers.delete(key);},advance(){const jobs=[...timers.values()];timers.clear();for(const fn of jobs)fn();},get count(){return timers.size;}};}
function media(){
 const env={instances:[],pending:[],mode:'ok'};
 env.Audio=class {
  constructor(){this.paused=true;this.ended=false;this.currentTime=0;this.volume=1;this.playCalls=0;this.pauseCalls=0;this.loads=0;this.sourceWrites=0;this.listeners=new Map();this.generation=0;this._src='';env.instances.push(this);}
  set src(url){this._src=url;this.sourceWrites++;this.generation++;}
  get src(){return this._src.startsWith('data:')?this._src:`https://game.example/${this._src}`;}
  addEventListener(type,fn){this.listeners.set(type,fn);}
  removeEventListener(type,fn){if(this.listeners.get(type)===fn)this.listeners.delete(type);}
  removeAttribute(name){if(name==='src')this._src='';}
  load(){this.loads++;}
  pause(){this.pauseCalls++;this.paused=true;this.generation++;}
  play(){
   this.playCalls++;this.ended=false;const generation=++this.generation;
   if(env.mode==='throw')throw blockedError();
   if(env.mode==='blocked')return Promise.reject(blockedError());
   if(env.mode==='unsupported')return Promise.reject(Object.assign(new Error('Unsupported source'),{name:'NotSupportedError'}));
   if(env.mode==='pending'){const work=deferred();env.pending.push({el:this,resolve:()=>{if(this.generation===generation)this.paused=false;work.resolve();},reject:work.reject});return work.promise;}
   this.paused=false;return env.mode==='sync'?undefined:Promise.resolve();
  }
  emit(type){if(type==='ended'){this.ended=true;this.paused=true;}this.listeners.get(type)?.();}
 };
 return env;
}
function fixture(options={}){
 const env=media(),timers=clock(),requests=[],changes=[];
 const fetch=options.fetch||((url,opts)=>{requests.push({url,opts});return Promise.resolve(response());});
 const audio=createAudio({base:'/audio/',Audio:env.Audio,fetch,setTimeout:timers.setTimeout,clearTimeout:timers.clearTimeout,onChange:s=>changes.push(s),...options});
 return{audio,env,timers,requests,changes};
}

test('14 sound slots preserve mp3/ogg compatibility and Chinese labels',()=>{
 assert.equal(keys.length,14);assert.equal(AUDIO_BASE,'./src/sanguosha/audio/');
 for(const [key,def]of Object.entries(SOUND_MANIFEST)){assert.ok(def.files.every(f=>/\.(mp3|ogg)$/.test(f)),key);assert.ok(def.label&&def.hint,key);}
 for(const key of ['slash','dodge','damage','heal','drink','trick','equip','judge','thunder','death','win','lose','click','turn'])assert.ok(SOUND_MANIFEST[key]);
});

test('probe starts all slots concurrently, successfully chooses files, and notifies ready state',async()=>{
 const requests=[];const {audio,changes,timers}=fixture({fetch:(url,opts)=>{const work=deferred();requests.push({url,opts,...work});return work.promise;}});
 const probe=audio.probe();assert.equal(requests.length,keys.length);assert.equal(audio.probing,true);assert.equal(audio.ready,false);
 for(const r of requests)r.resolve(response());assert.deepEqual(await probe,keys);
 assert.equal(audio.ready,true);assert.equal(audio.probing,false);assert.equal(audio.availableKeys().length,keys.length);assert.equal(audio.missingKeys().length,0);assert.equal(timers.count,0);
 assert.equal(changes[0].probing,true);assert.equal(changes.at(-1).ready,true);assert.ok(requests.every(r=>r.opts.method==='HEAD'));audio.destroy();
});

test('probe falls back to ogg and rejects a 200 HTML fallback page',async()=>{
 const {audio,env}=fixture({fetch:async url=>url.endsWith('slash.mp3')?response(true,'text/html'):url.endsWith('.ogg')?response(true,'audio/ogg'):response()});
 await audio.probe();assert.equal(audio.has('slash'),true);assert.equal(await audio.play('slash'),true);assert.ok(env.instances[0]._src.endsWith('slash.ogg'));audio.destroy();
});

test('missing files and sounds requested before readiness are skipped without delayed replay',async()=>{
 const {audio,env}=fixture({fetch:async()=>response(false)});
 assert.equal(await audio.play('slash'),false);await audio.probe();assert.equal(audio.availableKeys().length,0);assert.equal(audio.missingKeys().length,keys.length);assert.equal(audio.ready,false);assert.equal(await audio.play('unknown'),false);assert.equal(env.instances.length,0);audio.destroy();
});

test('new probe cancels the previous batch even when fetch ignores AbortSignal; stale results cannot win',async()=>{
 const requests=[];const {audio,timers}=fixture({fetch:(url,opts)=>{const work=deferred();requests.push({url,opts,...work});return work.promise;}});
 const first=audio.probe(),old=requests.slice();const second=audio.probe();assert.ok(old.every(r=>r.opts.signal.aborted));assert.deepEqual(await first,[]);
 const newer=requests.slice(keys.length);for(const r of newer)r.resolve(response(false));await tick();const ogg=requests.slice(keys.length*2);assert.equal(ogg.length,keys.length);for(const r of ogg)r.resolve(response(true,'audio/ogg'));await second;
 for(const r of old)r.resolve(response());await tick();assert.equal(audio.availableKeys().length,keys.length);assert.equal(audio.probing,false);assert.equal(timers.count,0);audio.destroy();
});

test('hanging HEAD requests time out and finish both supported file formats',async()=>{
 const requests=[];const {audio,timers}=fixture({timeoutMs:50,fetch:(url,opts)=>{requests.push({url,opts});return new Promise(()=>{});}});
 const probe=audio.probe();timers.advance();await tick();assert.equal(requests.length,keys.length*2);timers.advance();await probe;
 assert.equal(audio.ready,false);assert.equal(audio.probing,false);assert.equal(audio.availableKeys().length,0);assert.ok(requests.every(r=>r.opts.signal.aborted));assert.equal(timers.count,0);audio.destroy();
});

test('successful playback restarts a reusable channel without reloading relative source URLs',async()=>{
 const {audio,env}=fixture();await audio.probe();assert.equal(await audio.play('slash'),true);const voice=env.instances[0];assert.equal(voice.volume,.8);assert.equal(voice.paused,false);
 voice.currentTime=.4;voice.emit('ended');assert.equal(await audio.play('slash'),true);assert.equal(env.instances.length,1);assert.equal(voice.currentTime,0);assert.equal(voice.playCalls,2);assert.equal(voice.sourceWrites,1);audio.destroy();
});

test('pending short sounds reserve distinct channels; overlap is capped and never queued',async()=>{
 const {audio,env}=fixture({maxVoices:2});await audio.probe();env.mode='pending';const first=audio.play('click'),second=audio.play('slash');assert.equal(env.instances.length,2);assert.ok(env.instances.every(el=>el.paused));
 assert.equal(await audio.play('heal'),false);env.pending[0].resolve();env.pending[1].resolve();assert.equal(await first,true);assert.equal(await second,true);assert.equal(env.instances.length,2);assert.equal(await audio.play('heal'),false);
 env.mode='ok';env.instances[0].emit('ended');assert.equal(await audio.play('heal'),true);assert.equal(env.instances.length,2);assert.ok(env.instances[0]._src.endsWith('heal.mp3'));audio.destroy();
});

test('muting immediately stops active channels, cancels pending playback, and skips new sounds',async()=>{
 const {audio,env,timers}=fixture();await audio.probe();await audio.play('slash');env.mode='pending';const pending=audio.play('damage');audio.setMuted(true);
 assert.equal(audio.muted,true);assert.ok(env.instances.every(el=>el.paused));assert.equal(await pending,false);assert.equal(await audio.play('heal'),false);assert.equal(timers.count,0);
 env.pending[0].resolve();await tick();assert.ok(env.instances.every(el=>el.paused));audio.setMuted(false);env.mode='ok';assert.equal(await audio.play('heal'),true);audio.destroy();
});

test('stopAll preserves discovered sources so restarting a game can play new effects',async()=>{
 const {audio,env}=fixture();await audio.probe();await audio.play('death');audio.stopAll();assert.ok(env.instances.every(el=>el.paused));assert.equal(audio.ready,true);assert.equal(audio.has('death'),true);assert.equal(await audio.play('turn'),true);audio.destroy();
});

test('autoplay rejection sets blocked state; a later user gesture unlocks finite silent channels',async()=>{
 const {audio,env,changes}=fixture({maxVoices:3});await audio.probe();env.mode='blocked';assert.equal(await audio.play('turn'),false);assert.equal(audio.blocked,true);assert.equal(audio.unlocked,false);assert.ok(changes.some(s=>s.blocked));
 env.mode='ok';const promise=audio.unlock();assert.equal(env.instances.length,3);assert.ok(env.instances.every(el=>el.volume===0));assert.equal(await promise,true);assert.equal(audio.blocked,false);assert.equal(audio.unlocked,true);assert.ok(env.instances.every(el=>el.paused));
 assert.equal(await audio.play('slash'),true);assert.equal(env.instances.length,3);assert.equal(env.instances[0].volume,.8);audio.destroy();
});

test('first user gesture can unlock before file discovery without waiting for pending fetch',async()=>{
 const {audio,env}=fixture({maxVoices:2});const promise=audio.unlock();assert.equal(env.instances.length,2);assert.ok(env.instances.every(el=>el._src.startsWith('data:audio/wav;')));assert.equal(await promise,true);
 assert.equal(await audio.play('click'),false);await audio.probe();assert.equal(await audio.play('click'),true);audio.destroy();
});

test('repeated gestures share one pending unlock; stopping cancels it and prevents late blocked state',async()=>{
 const {audio,env}=fixture({maxVoices:2});env.mode='pending';const a=audio.unlock(),b=audio.unlock();assert.equal(a,b);assert.equal(env.pending.length,2);audio.stopAll();assert.equal(await a,false);assert.equal(audio.unlocked,false);
 for(const p of env.pending)p.reject(blockedError());await tick();assert.equal(audio.blocked,false);env.mode='ok';assert.equal(await audio.unlock(),true);audio.destroy();
});

test('pending media play times out and releases its channel instead of filling the pool permanently',async()=>{
 const {audio,env,timers}=fixture({maxVoices:1,timeoutMs:50});await audio.probe();env.mode='pending';const work=audio.play('slash');timers.advance();assert.equal(await work,false);assert.equal(env.instances[0].paused,true);env.mode='ok';assert.equal(await audio.play('damage'),true);assert.equal(env.instances.length,1);audio.destroy();
});

test('Audio missing or throwing constructors remain safe despite a successful probe',async()=>{
 const noAudio=fixture({Audio:undefined});await noAudio.audio.probe();assert.equal(noAudio.audio.ready,false);assert.equal(noAudio.audio.supported,false);assert.equal(await noAudio.audio.play('slash'),false);assert.equal(await noAudio.audio.unlock(),false);noAudio.audio.destroy();
 const broken=fixture({Audio:class{constructor(){throw Error('Audio unavailable');}}});await broken.audio.probe();assert.equal(await broken.audio.play('slash'),false);assert.equal(broken.audio.supported,false);assert.equal(broken.audio.ready,false);broken.audio.destroy();
});

test('synchronous legacy play and synchronous autoplay errors are both handled',async()=>{
 const {audio,env}=fixture();await audio.probe();env.mode='sync';assert.equal(await audio.play('click'),true);audio.stopAll();env.mode='throw';assert.equal(await audio.play('click'),false);assert.equal(audio.blocked,true);audio.destroy();
});

test('volume stays valid and updates existing channels',async()=>{
 const {audio,env}=fixture({volume:4});await audio.probe();await audio.play('click');assert.equal(audio.volume,1);assert.equal(env.instances[0].volume,1);audio.setVolume(-1);assert.equal(audio.volume,0);assert.equal(env.instances[0].volume,0);audio.setVolume('invalid');assert.equal(audio.volume,.8);audio.destroy();
});

test('media decoding errors release a channel and stop advertising its source as playable',async()=>{
 const {audio,env}=fixture();await audio.probe();await audio.play('slash');env.instances[0].emit('error');assert.equal(audio.has('slash'),false);assert.equal(env.instances[0].paused,true);assert.equal(await audio.play('slash'),false);assert.equal(await audio.play('damage'),true);audio.destroy();
});

test('NotSupportedError removes only the failing sound, while autoplay refusal keeps the source',async()=>{
 const {audio,env}=fixture();await audio.probe();env.mode='unsupported';assert.equal(await audio.play('slash'),false);assert.equal(audio.has('slash'),false);assert.equal(audio.has('heal'),true);assert.equal(audio.blocked,false);
 env.mode='blocked';assert.equal(await audio.play('heal'),false);assert.equal(audio.has('heal'),true);assert.equal(audio.blocked,true);audio.destroy();
});

test('destroy aborts pending discovery/playback, frees sources/listeners, and remains idempotent',async()=>{
 const requests=[];const pending=fixture({fetch:(url,opts)=>{requests.push({url,opts});return new Promise(()=>{});}});const probe=pending.audio.probe();pending.audio.destroy();assert.deepEqual(await probe,[]);assert.ok(requests.every(r=>r.opts.signal.aborted));assert.equal(pending.timers.count,0);assert.equal(pending.audio.probing,false);
 const {audio,env,timers}=fixture();await audio.probe();env.mode='pending';const sound=audio.play('death');audio.destroy();assert.equal(await sound,false);assert.equal(audio.destroyed,true);assert.equal(audio.ready,false);assert.deepEqual(audio.availableKeys(),[]);assert.equal(timers.count,0);assert.ok(env.instances.every(el=>el.paused&&el._src===''&&el.listeners.size===0&&el.loads===1));
 audio.destroy();for(const p of env.pending)p.reject(blockedError());await tick();assert.equal(audio.blocked,false);assert.equal(await audio.play('win'),false);assert.equal(await audio.unlock(),false);assert.deepEqual(await audio.probe(),[]);
});
