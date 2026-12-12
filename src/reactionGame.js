/**
 * 反应挑战 — 20 秒限时点靶
 * - 连击每满 5 次升一档倍率（最高 ×5），正中靶心额外加分。
 * - 点空会断连击；「排雷」模式里红色炸弹靶不能碰，碰到扣分并断连击。
 * - 靶子随时间略微缩小，越到后面越考验准头。
 */
import { play as playSfx, createMuteButton } from './shared/sfx.js?v=eb2e254f6d21';

const ROUND_MS = 20000;
const TARGET_SIZE = 72;
const DECOY_SIZE = 60;
const EDGE_MARGIN = 18;
const TARGET_GAP = 14;
const BULLSEYE_RATIO = 0.34;
const BASE_POINTS = 10;
const BULLSEYE_BONUS = 5;
const COMBO_STEP = 5;
const MAX_MULTIPLIER = 5;
const BOMB_PENALTY = 15;
const RESHUFFLE_MS = 1600;
const MIN_SPAWN_DISTANCE = 56;
const MODE_KEY = 'lobby:reaction-mode';
const LEGACY_BEST_KEY = 'lobby:reaction-best';

export const MODES = [
  { key: 'classic', label: '经典' },
  { key: 'sweep', label: '排雷' }
];

const HELP_TEXT = {
  classic: '连续命中提升倍率（每 5 连击 +1 档，最高 ×5），命中金色靶心额外加 5 分；点空会清空连击。靶子会随时间慢慢缩小。',
  sweep: '只点金色靶，红色炸弹靶碰不得：扣 15 分并清空连击，炸弹每 1.6 秒换位。其余规则与经典模式相同。'
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/* ---------- 纯规则（test/reaction.test.js 覆盖） ---------- */

export function comboMultiplier(combo) {
  return Math.min(MAX_MULTIPLIER, 1 + Math.floor(Math.max(0, combo) / COMBO_STEP));
}

export function hitPoints(combo, bullseye) {
  return (BASE_POINTS + (bullseye ? BULLSEYE_BONUS : 0)) * comboMultiplier(combo);
}

/** 靶子缩放：开局 1.0，结束时 0.78 */
export function targetScale(progress) {
  return 1 - 0.22 * clamp(progress, 0, 1);
}

export function decoyCount(mode, progress) {
  if (mode !== 'sweep') {
    return 0;
  }
  return progress < 0.35 ? 1 : progress < 0.7 ? 2 : 3;
}

/** 指针落点距靶心不超过半径的 BULLSEYE_RATIO 即为正中靶心 */
export function isBullseye(offsetX, offsetY, radius) {
  return Math.hypot(offsetX, offsetY) <= radius * BULLSEYE_RATIO;
}

export function reactionGrade(ms) {
  if (ms <= 0) {
    return '—';
  }
  if (ms < 350) {
    return '闪电';
  }
  if (ms < 500) {
    return '敏捷';
  }
  if (ms < 700) {
    return '稳健';
  }
  return '从容';
}

/**
 * 在 width×height 的场地里给 count 个 size 大小的目标找不重叠的位置。
 * placed 为已占用的 {x, y, size}；放不下时返回已有的数量。
 */
export function pickPositions(width, height, size, count, placed = [], random = Math.random) {
  const maxX = Math.max(EDGE_MARGIN, width - size - EDGE_MARGIN);
  const maxY = Math.max(EDGE_MARGIN, height - size - EDGE_MARGIN);
  const result = [];
  const taken = [...placed];
  const clear = (x, y) => taken.every((item) => {
    const dx = x + size / 2 - (item.x + item.size / 2);
    const dy = y + size / 2 - (item.y + item.size / 2);
    return Math.hypot(dx, dy) >= (size + item.size) / 2 + TARGET_GAP;
  });
  for (let n = 0; n < count; n += 1) {
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const x = EDGE_MARGIN + random() * (maxX - EDGE_MARGIN);
      const y = EDGE_MARGIN + random() * (maxY - EDGE_MARGIN);
      if (clear(x, y)) {
        const spot = { x: Math.floor(x), y: Math.floor(y), size };
        result.push(spot);
        taken.push(spot);
        break;
      }
    }
  }
  return result;
}

/* ---------- 存档 ---------- */

function bestKey(mode) {
  return `lobby:reaction-best:${mode}`;
}

function loadBest(mode) {
  try {
    const saved = Number(localStorage.getItem(bestKey(mode)));
    if (Number.isFinite(saved) && saved > 0) {
      return saved;
    }
    // 旧版只记命中次数：按每次命中的基础分折算成经典模式的起点纪录
    if (mode === 'classic') {
      const legacy = Number(localStorage.getItem(LEGACY_BEST_KEY));
      return Number.isFinite(legacy) && legacy > 0 ? legacy * BASE_POINTS : 0;
    }
    return 0;
  } catch {
    return 0;
  }
}

function saveBest(mode, value) {
  try {
    localStorage.setItem(bestKey(mode), String(value));
  } catch {
    /* 忽略隐私模式 */
  }
}

function loadMode() {
  try {
    const saved = localStorage.getItem(MODE_KEY);
    return MODES.some((item) => item.key === saved) ? saved : 'classic';
  } catch {
    return 'classic';
  }
}

export function createReactionGame(root) {
  root.innerHTML = `
    <section class="panel reaction-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">得分</span>
          <strong data-role="score">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">剩余</span>
          <strong data-role="time">20.0s</strong>
        </div>
        <div class="stat-card">
          <span class="label">最高纪录</span>
          <strong data-role="best">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">待开始</strong>
        </div>
      </section>

      <div class="actions">
        <div class="difficulty-chips" data-role="modes" role="radiogroup" aria-label="模式"></div>
        <button data-action="start" type="button">开始挑战</button>
        <button data-action="reset" type="button">重置</button>
        <span data-role="sound"></span>
      </div>

      <div class="reaction-stage" data-role="stage">
        <div class="reaction-timer" aria-hidden="true"><i data-role="timer-fill"></i></div>
        <div class="reaction-combo" data-role="combo" hidden></div>
        <div class="reaction-target-glow" aria-hidden="true"></div>
        <div class="reaction-targets" data-role="targets"></div>
        <div class="reaction-fx" data-role="fx" aria-hidden="true"></div>
        <div class="reaction-overlay" data-role="overlay"></div>
      </div>

      <p class="help" data-role="help"></p>
    </section>
  `;

  const scoreEl = root.querySelector('[data-role="score"]');
  const timeEl = root.querySelector('[data-role="time"]');
  const bestEl = root.querySelector('[data-role="best"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const stage = root.querySelector('[data-role="stage"]');
  const targetsEl = root.querySelector('[data-role="targets"]');
  const fxEl = root.querySelector('[data-role="fx"]');
  const overlay = root.querySelector('[data-role="overlay"]');
  const comboEl = root.querySelector('[data-role="combo"]');
  const timerFill = root.querySelector('[data-role="timer-fill"]');
  const helpEl = root.querySelector('[data-role="help"]');
  const modesEl = root.querySelector('[data-role="modes"]');
  const startButton = root.querySelector('[data-action="start"]');
  const resetButton = root.querySelector('[data-action="reset"]');
  const soundSlot = root.querySelector('[data-role="sound"]');

  let mode = loadMode();
  let score = 0;
  let hits = 0;
  let combo = 0;
  let maxCombo = 0;
  let bullseyes = 0;
  let bombs = 0;
  let misses = 0;
  let reactions = [];
  let status = 'idle';
  let startTime = 0;
  let spawnedAt = 0;
  let lastShuffleAt = 0;
  let lastTickSecond = -1;
  let rafId = 0;
  let best = loadBest(mode);
  let targetCenter = null;
  const timers = new Set();

  function later(fn, ms) {
    const id = window.setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
  }

  function progressOf(now) {
    return clamp((now - startTime) / ROUND_MS, 0, 1);
  }

  function setStatus(nextStatus) {
    status = nextStatus;

    if (status === 'running') {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    } else if (status === 'finished') {
      statusEl.textContent = '已结束';
      document.body.dataset.status = 'gameover';
    } else {
      statusEl.textContent = '待开始';
      document.body.dataset.status = 'paused';
    }
  }

  function updateTime(remainingMs) {
    timeEl.textContent = `${Math.max(0, remainingMs / 1000).toFixed(1)}s`;
    if (timerFill) {
      const ratio = clamp(remainingMs / ROUND_MS, 0, 1);
      timerFill.style.transform = `scaleX(${ratio})`;
      timerFill.classList.toggle('urgent', remainingMs <= 5000 && remainingMs > 0);
    }
  }

  function renderScore() {
    scoreEl.textContent = String(score);
    bestEl.textContent = String(best);
  }

  function renderCombo() {
    if (combo <= 0) {
      comboEl.hidden = true;
      return;
    }
    comboEl.hidden = false;
    comboEl.textContent = `${combo} 连击 · ×${comboMultiplier(combo)}`;
    comboEl.classList.toggle('max', comboMultiplier(combo) >= MAX_MULTIPLIER);
    comboEl.classList.remove('bump');
    // 重新触发入场动画
    void comboEl.offsetWidth;
    comboEl.classList.add('bump');
  }

  function renderOverlay(title, lines, foot) {
    overlay.replaceChildren();
    const icon = document.createElement('span');
    icon.className = 'reaction-overlay-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = status === 'finished' && score >= best && score > 0 ? '🏆' : '🎯';
    const heading = document.createElement('strong');
    heading.textContent = title;
    overlay.append(icon, heading);
    for (const line of lines) {
      const detail = document.createElement('span');
      detail.textContent = line;
      overlay.append(detail);
    }
    if (foot) {
      const hint = document.createElement('span');
      hint.className = 'reaction-overlay-foot';
      hint.textContent = foot;
      overlay.append(hint);
    }
    overlay.classList.remove('hidden');
  }

  function showIdleOverlay() {
    renderOverlay(
      '反应挑战',
      [`20 秒内尽量多得分。当前模式：${MODES.find((item) => item.key === mode).label}，最高纪录 ${best} 分。`],
      '点击“开始挑战”开始'
    );
  }

  function clearTargets() {
    targetsEl.replaceChildren();
    targetCenter = null;
  }

  function makeTarget() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'reaction-target';
    button.textContent = '点';
    button.setAttribute('aria-label', '目标，点它');
    return button;
  }

  function makeDecoy() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'reaction-decoy';
    button.textContent = '✕';
    button.setAttribute('aria-label', '炸弹，别点');
    return button;
  }

  function place(button, spot) {
    button.style.left = `${spot.x}px`;
    button.style.top = `${spot.y}px`;
    button.style.setProperty('--size', `${spot.size}px`);
  }

  /** 重新布置靶子与炸弹；炸弹数量随进度增加 */
  function respawn(now = performance.now()) {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (width <= 0 || height <= 0) {
      return;
    }
    const size = Math.round(TARGET_SIZE * targetScale(progressOf(now)));
    const decoys = decoyCount(mode, progressOf(now));
    const avoid = targetCenter ? [{ x: targetCenter.x - size / 2, y: targetCenter.y - size / 2, size }] : [];

    // 靶子尽量离上一位置远一点，避免原地连点
    let target = null;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const [spot] = pickPositions(width, height, size, 1, avoid.slice(0, attempt < 4 ? avoid.length : 0));
      if (!spot) {
        break;
      }
      target = spot;
      const farEnough = !targetCenter || Math.hypot(spot.x + size / 2 - targetCenter.x, spot.y + size / 2 - targetCenter.y) >= MIN_SPAWN_DISTANCE;
      if (farEnough) {
        break;
      }
    }
    if (!target) {
      return;
    }

    const decoySpots = decoys ? pickPositions(width, height, DECOY_SIZE, decoys, [target]) : [];
    clearTargets();
    const targetButton = makeTarget();
    place(targetButton, target);
    targetsEl.append(targetButton);
    for (const spot of decoySpots) {
      const decoy = makeDecoy();
      place(decoy, spot);
      targetsEl.append(decoy);
    }
    targetCenter = { x: target.x + size / 2, y: target.y + size / 2, size };
    spawnedAt = now;
    lastShuffleAt = now;
  }

  /** 只重排炸弹，靶子不动 */
  function reshuffleDecoys(now) {
    const decoys = [...targetsEl.querySelectorAll('.reaction-decoy')];
    if (!decoys.length || !targetCenter) {
      return;
    }
    const spots = pickPositions(stage.clientWidth, stage.clientHeight, DECOY_SIZE, decoys.length, [
      { x: targetCenter.x - targetCenter.size / 2, y: targetCenter.y - targetCenter.size / 2, size: targetCenter.size }
    ]);
    decoys.forEach((decoy, index) => {
      if (spots[index]) {
        place(decoy, spots[index]);
      }
    });
    lastShuffleAt = now;
  }

  function stagePoint(event) {
    const rect = stage.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function spawnFloat(text, x, y, kind) {
    const float = document.createElement('span');
    float.className = `reaction-float ${kind}`;
    float.textContent = text;
    float.style.left = `${x}px`;
    float.style.top = `${y}px`;
    fxEl.appendChild(float);
    later(() => float.remove(), 640);
  }

  function spawnSparks(x, y, kind) {
    for (let index = 0; index < 6; index += 1) {
      const spark = document.createElement('i');
      spark.className = `reaction-spark ${kind}`;
      spark.style.left = `${x}px`;
      spark.style.top = `${y}px`;
      const angle = ((index * 60 + Math.random() * 24) * Math.PI) / 180;
      spark.style.setProperty('--dx', `${Math.round(Math.cos(angle) * 44)}px`);
      spark.style.setProperty('--dy', `${Math.round(Math.sin(angle) * 44)}px`);
      fxEl.appendChild(spark);
      later(() => spark.remove(), 460);
    }
  }

  function breakCombo() {
    combo = 0;
    renderCombo();
  }

  function handleHit(event) {
    const now = performance.now();
    const size = targetCenter ? targetCenter.size : TARGET_SIZE;
    let bullseye = false;
    let x = targetCenter ? targetCenter.x : 0;
    let y = targetCenter ? targetCenter.y : 0;
    if (event && targetCenter) {
      const point = stagePoint(event);
      bullseye = isBullseye(point.x - targetCenter.x, point.y - targetCenter.y, size / 2);
    }

    combo += 1;
    hits += 1;
    maxCombo = Math.max(maxCombo, combo);
    reactions.push(now - spawnedAt);
    if (bullseye) {
      bullseyes += 1;
    }
    const points = hitPoints(combo, bullseye);
    score += points;

    const multiplier = comboMultiplier(combo);
    spawnFloat(`+${points}${multiplier > 1 ? ` ×${multiplier}` : ''}${bullseye ? ' 靶心' : ''}`, x, y - size / 2 - 4, bullseye ? 'bullseye' : 'hit');
    spawnSparks(x, y, bullseye ? 'bullseye' : 'hit');
    playSfx(bullseye ? 'bullseye' : 'hit', combo);

    if (score > best) {
      best = score;
      saveBest(mode, best);
    }
    renderScore();
    renderCombo();
    respawn(now);
  }

  function handleMiss(event) {
    misses += 1;
    breakCombo();
    const point = stagePoint(event);
    spawnFloat('落空', point.x, point.y, 'miss');
    playSfx('miss');
  }

  function handleBomb(decoy, event) {
    bombs += 1;
    breakCombo();
    score = Math.max(0, score - BOMB_PENALTY);
    renderScore();
    const point = stagePoint(event);
    spawnFloat(`−${BOMB_PENALTY}`, point.x, point.y - DECOY_SIZE / 2, 'bomb');
    spawnSparks(point.x, point.y, 'bomb');
    playSfx('bomb');
    stage.classList.remove('shake');
    void stage.offsetWidth;
    stage.classList.add('shake');
    later(() => stage.classList.remove('shake'), 340);
    decoy.classList.add('boom');
    later(() => {
      if (status === 'running') {
        reshuffleDecoys(performance.now());
      }
    }, 120);
  }

  function finishGame() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }

    setStatus('finished');
    updateTime(0);
    clearTargets();
    comboEl.hidden = true;

    const isRecord = score > 0 && score >= best;
    const avg = reactions.length ? Math.round(reactions.reduce((sum, ms) => sum + ms, 0) / reactions.length) : 0;
    const fastest = reactions.length ? Math.round(Math.min(...reactions)) : 0;
    const lines = [
      `本轮 ${score} 分 · 命中 ${hits} 次 · 最大连击 ${maxCombo}`
    ];
    if (hits > 0) {
      lines.push(`靶心 ${bullseyes} 次 · 平均反应 ${avg} ms（${reactionGrade(avg)}）· 最快 ${fastest} ms`);
    }
    if (mode === 'sweep' || misses > 0) {
      lines.push(`${mode === 'sweep' ? `误触炸弹 ${bombs} 次 · ` : ''}落空 ${misses} 次`);
    }
    lines.push(isRecord ? `🎉 刷新${mode === 'sweep' ? '排雷' : '经典'}模式纪录！` : `距纪录还差 ${Math.max(0, best - score)} 分`);
    renderOverlay('挑战结束', lines, '点击“开始挑战”再来一局');
    playSfx(isRecord ? 'record' : 'finish');
  }

  function frame(now) {
    const elapsed = now - startTime;
    const remaining = ROUND_MS - elapsed;

    if (remaining <= 0) {
      finishGame();
      return;
    }

    updateTime(remaining);
    if (remaining <= 5000) {
      const second = Math.ceil(remaining / 1000);
      if (second !== lastTickSecond) {
        lastTickSecond = second;
        playSfx('tick');
      }
    }
    if (mode === 'sweep' && now - lastShuffleAt >= RESHUFFLE_MS) {
      reshuffleDecoys(now);
    }

    rafId = requestAnimationFrame(frame);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function startGame() {
    stopLoop();
    score = 0;
    hits = 0;
    combo = 0;
    maxCombo = 0;
    bullseyes = 0;
    bombs = 0;
    misses = 0;
    reactions = [];
    startTime = performance.now();
    lastTickSecond = -1;
    setStatus('running');
    updateTime(ROUND_MS);
    renderScore();
    overlay.classList.add('hidden');
    stage.classList.remove('shake');
    respawn(startTime);
    if (!targetCenter) {
      // 场地尚未布局完成时下一帧重试
      rafId = requestAnimationFrame(() => {
        respawn();
        rafId = requestAnimationFrame(frame);
      });
      renderCombo();
      playSfx('start');
      return;
    }
    renderCombo();
    playSfx('start');

    stopLoop();
    rafId = requestAnimationFrame(frame);
  }

  function resetGame() {
    stopLoop();
    score = 0;
    hits = 0;
    combo = 0;
    maxCombo = 0;
    bullseyes = 0;
    bombs = 0;
    misses = 0;
    reactions = [];
    updateTime(ROUND_MS);
    setStatus('idle');
    renderScore();
    clearTargets();
    comboEl.hidden = true;
    stage.classList.remove('shake');
    showIdleOverlay();
  }

  function renderModes() {
    modesEl.replaceChildren();
    for (const item of MODES) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `difficulty-chip ${item.key === mode ? 'active' : ''}`;
      chip.setAttribute('role', 'radio');
      chip.setAttribute('aria-checked', String(item.key === mode));
      chip.textContent = item.label;
      chip.addEventListener('click', () => selectMode(item.key));
      modesEl.append(chip);
    }
    helpEl.textContent = HELP_TEXT[mode];
  }

  function selectMode(nextMode) {
    if (!MODES.some((item) => item.key === nextMode)) {
      return;
    }
    mode = nextMode;
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      /* 忽略隐私模式 */
    }
    best = loadBest(mode);
    renderModes();
    resetGame();
  }

  function onStagePointerDown(event) {
    if (status !== 'running' || (event.button !== undefined && event.button !== 0)) {
      return;
    }
    const element = event.target instanceof Element ? event.target.closest('.reaction-target, .reaction-decoy') : null;
    if (!element) {
      handleMiss(event);
    } else if (element.classList.contains('reaction-target')) {
      handleHit(event);
    } else {
      handleBomb(element, event);
    }
  }

  // 键盘触发（Enter/空格）的 click 没有 pointerdown，detail 为 0
  function onStageClick(event) {
    if (status !== 'running' || event.detail !== 0) {
      return;
    }
    const element = event.target instanceof Element ? event.target.closest('.reaction-target') : null;
    if (element) {
      handleHit(null);
    }
  }

  function onStart() {
    startGame();
  }

  function onReset() {
    resetGame();
  }

  stage?.addEventListener('pointerdown', onStagePointerDown);
  stage?.addEventListener('click', onStageClick);
  startButton?.addEventListener('click', onStart);
  resetButton?.addEventListener('click', onReset);

  const mute = createMuteButton();
  soundSlot?.append(mute.button);

  renderModes();
  resetGame();

  return {
    destroy() {
      stopLoop();
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
      mute.dispose();
      stage?.removeEventListener('pointerdown', onStagePointerDown);
      stage?.removeEventListener('click', onStageClick);
      startButton?.removeEventListener('click', onStart);
      resetButton?.removeEventListener('click', onReset);
      root.innerHTML = '';
    },
    resize() {
      if (status === 'running') {
        respawn();
      }
    },
    getResultStats() {
      const avg = reactions.length ? Math.round(reactions.reduce((sum, ms) => sum + ms, 0) / reactions.length) : 0;
      return {
        won: score > 0,
        score,
        hits,
        maxCombo,
        bullseyes,
        bombs,
        misses,
        avgReaction: avg,
        mode
      };
    }
  };
}
