// 音效系统：素材探测、有限播放池和页面生命周期。缺失/被浏览器拦截时不阻断对局。

export const SOUND_MANIFEST = {
  click:   { files: ['click.mp3', 'click.ogg'],   label: '界面点击', hint: '短促确认音' },
  turn:    { files: ['turn.mp3', 'turn.ogg'],     label: '轮到你行动', hint: '提示性铃声' },
  slash:   { files: ['slash.mp3', 'slash.ogg'],   label: '杀', hint: '挥砍/出刀' },
  dodge:   { files: ['dodge.mp3', 'dodge.ogg'],   label: '闪', hint: '轻快闪避音' },
  damage:  { files: ['damage.mp3', 'damage.ogg'], label: '受到伤害', hint: '受击闷响' },
  heal:    { files: ['heal.mp3', 'heal.ogg'],     label: '回复体力', hint: '柔和回复音' },
  drink:   { files: ['drink.mp3', 'drink.ogg'],   label: '酒', hint: '饮酒提示' },
  trick:   { files: ['trick.mp3', 'trick.ogg'],   label: '锦囊使用', hint: '法术/锦囊音' },
  equip:   { files: ['equip.mp3', 'equip.ogg'],   label: '装备', hint: '金属装备音' },
  judge:   { files: ['judge.mp3', 'judge.ogg'],   label: '判定翻牌', hint: '翻牌/揭晓音' },
  thunder: { files: ['thunder.mp3', 'thunder.ogg'], label: '闪电命中', hint: '雷声炸响' },
  death:   { files: ['death.mp3', 'death.ogg'],   label: '阵亡', hint: '低沉终结音' },
  win:     { files: ['win.mp3', 'win.ogg'],       label: '胜利', hint: '胜利旋律' },
  lose:    { files: ['lose.mp3', 'lose.ogg'],     label: '失败', hint: '失败旋律' }
};

export const AUDIO_BASE = './src/sanguosha/audio/';

// 10ms PCM 静音，首次用户手势中预热声道；不依赖素材探测已结束。
const SILENT_AUDIO = 'data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const clampVolume = value => Number.isFinite(Number(value)) ? Math.max(0, Math.min(1, Number(value))) : 0.8;

// fetch/Audio/时钟可注入，测试直接覆盖成功与失败路径，无需浏览器或真实网络。
export function createAudio({
  base = AUDIO_BASE, volume = 0.8, maxVoices = 4, timeoutMs = 3000, onChange,
  fetch: fetcher = globalThis.fetch, Audio: AudioCtor = globalThis.Audio,
  setTimeout: setTimer = globalThis.setTimeout, clearTimeout: clearTimer = globalThis.clearTimeout
} = {}) {
  const available = new Map(), voices = [];
  const limit = Math.max(1, Math.min(8, Math.floor(Number(maxVoices)) || 4));
  const timeout = Math.max(50, Math.min(15000, Number(timeoutMs) || 3000));
  let level = clampVolume(volume), muted = false, blocked = false, unlocked = false;
  let destroyed = false, supported = typeof AudioCtor === 'function', probing = false;
  let activeProbe = null, unlockPromise = null, epoch = 0;
  const ready = () => !destroyed && supported && available.size > 0;
  const notify = () => {
    try { onChange?.({ready:ready(),probing,blocked,unlocked,muted,supported,destroyed,volume:level,availableCount:available.size}); } catch { /* UI 回调不影响音效 */ }
  };
  const pause = voice => {
    try { voice.el.pause(); } catch {}
    try { voice.el.currentTime = 0; } catch {}
  };

  function cancelProbe() {
    if (!activeProbe) return;
    activeProbe.cancelled = true;
    for (const cancel of [...activeProbe.cancel]) cancel();
    activeProbe = null;
  }
  function head(url, batch) {
    if (batch.cancelled || typeof fetcher !== 'function') return Promise.resolve(null);
    return new Promise(resolve => {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      let done = false, timer;
      const finish = (response, abort = false) => {
        if (done) return;
        done = true; clearTimer(timer); batch.cancel.delete(cancel);
        if (abort) { try { controller?.abort(); } catch {} }
        resolve(response);
      };
      const cancel = () => finish(null, true);
      batch.cancel.add(cancel); timer = setTimer(cancel, timeout);
      try { Promise.resolve(fetcher(url, {method:'HEAD',signal:controller?.signal})).then(r=>finish(r),()=>finish(null)); }
      catch { finish(null); }
    });
  }
  async function probe() {
    if (destroyed) return [];
    cancelProbe();
    const batch = {cancelled:false,cancel:new Set()}; activeProbe = batch; probing = true; notify();
    const found = await Promise.all(Object.entries(SOUND_MANIFEST).map(async ([key, def]) => {
      for (const file of def.files) {
        if (batch.cancelled) break;
        const url = base + file, response = await head(url, batch);
        const type = response?.headers?.get?.('content-type') || '';
        // SPA/登录页的 200 HTML 不能当作音频；服务器未声明类型时仍兼容。
        if (response?.ok && !/text\/html|application\/json/i.test(type)) return [key,url];
      }
      return null;
    }));
    if (destroyed || batch.cancelled || activeProbe !== batch) return [];
    available.clear(); for (const entry of found) if (entry) available.set(...entry);
    activeProbe = null; probing = false; notify(); return [...available.keys()];
  }

  function createVoice() {
    if (destroyed || !supported || voices.length >= limit) return null;
    try {
      const el = new AudioCtor(); el.preload = 'auto';
      const voice = {el,busy:false,pending:false,priming:false,version:0,key:null,url:null,cancel:null};
      voice.ended = () => { if (!voice.priming) voice.busy = false; };
      voice.error = () => {
        voice.cancel?.(); voice.busy = false; pause(voice);
        if (!destroyed && voice.key) { available.delete(voice.key); notify(); }
      };
      el.addEventListener?.('ended',voice.ended); el.addEventListener?.('error',voice.error);
      voices.push(voice); return voice;
    } catch { supported = false; notify(); return null; }
  }
  function start(voice, url, key, silent = false) {
    const version = ++voice.version;
    voice.busy = !silent; voice.pending = true; voice.priming = silent; voice.key = key;
    return new Promise(resolve => {
      let done = false, timer;
      const finish = (ok, error) => {
        if (done) return;
        done = true; clearTimer(timer); if (voice.cancel === cancel) voice.cancel = null;
        const current = !destroyed && voice.version === version;
        if (current) {
          voice.pending = false; voice.priming = false;
          if (silent || !ok) { voice.busy = false; pause(voice); try { voice.el.volume = level; } catch {} }
          if (error?.name === 'NotAllowedError') { blocked = true; unlocked = false; notify(); }
          else if (!ok && error?.name === 'NotSupportedError' && key) { available.delete(key); notify(); }
          else if (ok && !silent) { blocked = false; unlocked = true; notify(); }
        }
        resolve(ok && current);
      };
      const cancel = () => finish(false); voice.cancel = cancel;
      timer = setTimer(()=>finish(false),timeout);
      try {
        // HTMLAudio.src 返回绝对地址；用请求地址记账，避免相对 URL 每次重播都重新加载。
        if (voice.url !== url) { voice.el.src = url; voice.url = url; }
        voice.el.volume = silent ? 0 : level;
        try { voice.el.currentTime = 0; } catch {}
        Promise.resolve(voice.el.play()).then(()=>finish(true),error=>finish(false,error));
      } catch (error) { finish(false,error); }
    });
  }
  function play(key) {
    if (destroyed || muted || !supported || !available.has(key)) return Promise.resolve(false);
    // pending 的 play() 可能仍显示 paused；在 Promise 完成前不能复用，以免短音被覆盖。
    const voice = voices.find(v=>!v.pending && !v.priming && (!v.busy || v.el.paused || v.el.ended)) || createVoice();
    if (!voice) return Promise.resolve(false); // 超过有限声道时跳过，不积累过时音效。
    return start(voice, available.get(key), key);
  }
  function stopAll() {
    epoch++;
    for (const voice of voices) {
      voice.cancel?.(); voice.version++; voice.busy = false; voice.pending = false; voice.priming = false; pause(voice);
    }
  }
  function unlock() {
    if (destroyed || !supported) return Promise.resolve(false);
    if (unlocked && !blocked) return Promise.resolve(true);
    if (unlockPromise) return unlockPromise;
    while (voices.length < limit && supported) if (!createVoice()) break;
    const currentEpoch = epoch;
    // 在调用栈中立即调用 play，保留用户手势授权；不抢占正在播放的声音。
    const work = voices.filter(v=>!v.busy && !v.pending).map(v=>start(v,SILENT_AUDIO,null,true));
    const promise = Promise.all(work).then(results=>{
      const ok = !destroyed && epoch === currentEpoch && results.length > 0 && results.every(Boolean);
      if (ok) { unlocked = true; blocked = false; notify(); }
      return ok;
    }).finally(()=>{if(unlockPromise===promise)unlockPromise=null;});
    unlockPromise = promise; return promise;
  }
  function destroy() {
    if (destroyed) return;
    destroyed = true; cancelProbe(); probing = false; stopAll(); available.clear();
    for (const voice of voices) {
      voice.el.removeEventListener?.('ended',voice.ended); voice.el.removeEventListener?.('error',voice.error);
      try { if (voice.el.removeAttribute) voice.el.removeAttribute('src'); else voice.el.src = ''; voice.el.load?.(); } catch {}
    }
    voices.length = 0; notify();
  }
  return {
    probe, play, unlock, stopAll, destroy,
    setMuted(value) { if(destroyed)return; muted=!!value; if(muted)stopAll(); notify(); },
    setVolume(value) { if(destroyed)return; level=clampVolume(value); for(const v of voices)if(!v.priming){try{v.el.volume=level;}catch{}} notify(); },
    get muted() { return muted; }, get volume() { return level; }, get ready() { return ready(); },
    get probing() { return probing; }, get blocked() { return blocked; }, get unlocked() { return unlocked; },
    get supported() { return supported; }, get destroyed() { return destroyed; },
    has(key) { return !destroyed && available.has(key); },
    availableKeys() { return [...available.keys()]; },
    missingKeys() { return Object.keys(SOUND_MANIFEST).filter(k=>!available.has(k)); }
  };
}
