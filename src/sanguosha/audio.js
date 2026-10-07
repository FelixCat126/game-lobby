// 音效系统：清单 + 运行时探测 + 缺失静默兜底。
// 素材由用户自行获取授权后按 SOUND_MANIFEST 的文件名放入 src/sanguosha/audio/ 即可生效。
// 未放置的文件自动跳过（探测失败 → 该键不播放），不报错不阻断。

export const SOUND_MANIFEST = {
  click:   { files: ['click.mp3', 'click.ogg'],   label: '界面点击', hint: '短促确认音' },
  turn:    { files: ['turn.mp3', 'turn.ogg'],     label: '轮到你行动', hint: '提示性铃声' },
  slash:   { files: ['slash.mp3', 'slash.ogg'],   label: '杀', hint: '挥砍/出刀' },
  dodge:   { files: ['dodge.mp3', 'dodge.ogg'],   label: '闪', hint: '轻快闪避音' },
  damage:  { files: ['damage.mp3', 'damage.ogg'], label: '受到伤害', hint: '受击闷响' },
  heal:    { files: ['heal.mp3', 'heal.ogg'],     label: '回复体力', hint: '柔和回复音' },
  trick:   { files: ['trick.mp3', 'trick.ogg'],   label: '锦囊使用', hint: '法术/锦囊音' },
  equip:   { files: ['equip.mp3', 'equip.ogg'],   label: '装备', hint: '金属装备音' },
  judge:   { files: ['judge.mp3', 'judge.ogg'],   label: '判定翻牌', hint: '翻牌/揭晓音' },
  thunder: { files: ['thunder.mp3', 'thunder.ogg'], label: '闪电命中', hint: '雷声炸响' },
  death:   { files: ['death.mp3', 'death.ogg'],   label: '阵亡', hint: '低沉终结音' },
  win:     { files: ['win.mp3', 'win.ogg'],       label: '胜利', hint: '胜利旋律' },
  lose:    { files: ['lose.mp3', 'lose.ogg'],     label: '失败', hint: '失败旋律' }
};

export const AUDIO_BASE = './src/sanguosha/audio/';

// 创建播放器。无 Audio 环境（Node 测试）返回安全的空操作实现。
export function createAudio({ base = AUDIO_BASE, volume = 0.8 } = {}) {
  const available = new Map(); // key -> url（探测成功才登记）
  let muted = false;
  const pool = new Map(); // key -> HTMLAudioElement[]

  async function probe() {
    if (typeof fetch !== 'function') return;
    for (const [key, def] of Object.entries(SOUND_MANIFEST)) {
      for (const f of def.files) {
        try {
          const r = await fetch(base + f, { method: 'HEAD' });
          if (r.ok) { available.set(key, base + f); break; }
        } catch { /* 网络失败按缺失处理 */ }
      }
    }
  }

  function play(key) {
    if (muted || !available.has(key) || typeof Audio === 'undefined') return;
    const url = available.get(key);
    let list = pool.get(key);
    if (!list) { list = []; pool.set(key, list); }
    // 复用空闲实例，叠放时新建
    let el = list.find((a) => a.paused || a.ended);
    if (!el) { el = new Audio(url); el.volume = volume; list.push(el); }
    else el.currentTime = 0;
    el.play().catch(() => {}); // 自动播放限制等：静默
  }

  return {
    probe,
    play,
    setMuted(v) { muted = !!v; },
    get muted() { return muted; },
    has(key) { return available.has(key); },
    availableKeys() { return [...available.keys()]; },
    missingKeys() { return Object.keys(SOUND_MANIFEST).filter((k) => !available.has(k)); }
  };
}
