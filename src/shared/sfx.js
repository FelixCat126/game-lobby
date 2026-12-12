/**
 * 轻量音效（sfx.js）— WebAudio 实时合成，不依赖任何音频文件
 * - 浏览器只允许在用户手势里出声：AudioContext 在第一次播放时懒创建并恢复。
 * - 静音偏好在接入的游戏之间共享（lobby:sfx-muted），任一处关闭即全局生效。
 * - 所有音量都压得很低，只做反馈点缀；不支持 WebAudio 或被策略拦截时静默失败。
 */

const MUTE_KEY = 'lobby:sfx-muted';

let context = null;
let muted = loadMuted();
const listeners = new Set();

function loadMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function isMuted() {
  return muted;
}

export function setMuted(next) {
  muted = Boolean(next);
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    /* 忽略隐私模式 */
  }
  listeners.forEach((listener) => listener(muted));
}

export function toggleMuted() {
  setMuted(!muted);
  return muted;
}

/** 订阅静音状态变化，返回取消函数 */
export function onMuteChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getContext() {
  if (muted) {
    return null;
  }
  try {
    if (!context) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) {
        return null;
      }
      context = new Ctor();
    }
    if (context.state === 'suspended') {
      context.resume().catch(() => {});
    }
    return context;
  } catch {
    return null;
  }
}

function tone(ctx, { freq, end = freq, type = 'sine', delay = 0, duration = 0.12, gain = 0.08 }) {
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, end), start + duration);
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(gain, start + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(amp).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.03);
}

/* 每个配方返回若干音粒；value 用于随强度变调（连击数、冷热档位等） */
const RECIPES = {
  hit(value = 0) {
    const step = Math.min(value, 14);
    return [{ freq: 520 * 2 ** (step / 12), end: 520 * 2 ** (step / 12) * 1.5, type: 'triangle', duration: 0.07, gain: 0.07 }];
  },
  bullseye() {
    return [
      { freq: 880, type: 'sine', duration: 0.07, gain: 0.07 },
      { freq: 1320, type: 'sine', delay: 0.05, duration: 0.1, gain: 0.07 }
    ];
  },
  miss() {
    return [{ freq: 200, end: 120, type: 'triangle', duration: 0.11, gain: 0.06 }];
  },
  bomb() {
    return [
      { freq: 170, end: 42, type: 'sawtooth', duration: 0.3, gain: 0.09 },
      { freq: 90, end: 38, type: 'square', delay: 0.02, duration: 0.22, gain: 0.05 }
    ];
  },
  start() {
    return [{ freq: 440, end: 660, type: 'sine', duration: 0.14, gain: 0.06 }];
  },
  finish() {
    return [
      { freq: 660, type: 'sine', duration: 0.1, gain: 0.06 },
      { freq: 880, type: 'sine', delay: 0.1, duration: 0.16, gain: 0.06 }
    ];
  },
  record() {
    return [523, 659, 784, 1046].map((freq, index) => ({ freq, type: 'triangle', delay: index * 0.08, duration: 0.12, gain: 0.07 }));
  },
  tick() {
    return [{ freq: 1250, type: 'sine', duration: 0.03, gain: 0.035 }];
  },
  cold() {
    return [{ freq: 300, type: 'sine', duration: 0.1, gain: 0.06 }];
  },
  warm() {
    return [{ freq: 420, type: 'sine', duration: 0.1, gain: 0.06 }];
  },
  hot() {
    return [{ freq: 560, type: 'sine', duration: 0.1, gain: 0.065 }];
  },
  blazing() {
    return [
      { freq: 760, type: 'sine', duration: 0.07, gain: 0.065 },
      { freq: 960, type: 'sine', delay: 0.06, duration: 0.1, gain: 0.065 }
    ];
  },
  card() {
    return [{ freq: 2100, end: 1500, type: 'triangle', duration: 0.035, gain: 0.045 }];
  },
  flip() {
    return [{ freq: 1200, end: 2200, type: 'triangle', duration: 0.06, gain: 0.05 }];
  },
  chip() {
    return [
      { freq: 1800, type: 'square', duration: 0.022, gain: 0.028 },
      { freq: 2400, type: 'square', delay: 0.04, duration: 0.022, gain: 0.028 }
    ];
  },
  win() {
    return [523, 659, 784, 1046].map((freq, index) => ({ freq, type: 'triangle', delay: index * 0.085, duration: 0.14, gain: 0.065 }));
  },
  lose() {
    return [{ freq: 330, end: 196, type: 'triangle', duration: 0.26, gain: 0.06 }];
  },
  push() {
    return [{ freq: 440, type: 'sine', duration: 0.12, gain: 0.05 }];
  },
  deal() {
    return [0, 1, 2, 3, 4].map((index) => ({ freq: 1900 - index * 120, type: 'triangle', delay: index * 0.045, duration: 0.03, gain: 0.03 }));
  },
  pass() {
    return [{ freq: 260, end: 200, type: 'sine', duration: 0.09, gain: 0.04 }];
  },
  levelup() {
    return [392, 523, 659, 784].map((freq, index) => ({ freq, type: 'triangle', delay: index * 0.09, duration: 0.14, gain: 0.06 }));
  }
};

export function play(name, value) {
  const recipe = RECIPES[name];
  if (!recipe) {
    return;
  }
  const ctx = getContext();
  if (!ctx) {
    return;
  }
  try {
    for (const grain of recipe(value)) {
      tone(ctx, grain);
    }
  } catch {
    /* 音频设备异常时忽略 */
  }
}

/** 生成一枚跟随全局静音状态的 🔊/🔇 按钮 */
export function createMuteButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sfx-toggle';
  const sync = () => {
    button.textContent = muted ? '🔇' : '🔊';
    button.setAttribute('aria-pressed', String(muted));
    button.setAttribute('aria-label', muted ? '开启音效' : '关闭音效');
    button.title = muted ? '开启音效' : '关闭音效';
  };
  sync();
  button.addEventListener('click', () => {
    toggleMuted();
    // 开启时立刻给一声反馈，确认声音可用
    play('tick');
  });
  const unsubscribe = onMuteChange(sync);
  return { button, dispose: unsubscribe };
}
