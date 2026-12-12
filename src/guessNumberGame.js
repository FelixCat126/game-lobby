/**
 * 猜数字 — 带区间可视化
 * - 中央区间条随每次猜测收缩，直观展示剩余可能范围。
 * - 四档数字范围、冷热提示、「限次挑战」模式；教练逐步点评每次猜测排除了多少可能性。
 * - 历史记录带 ↑/↓ 方向与冷热标记，按范围分别记录最少尝试次数。
 */
import {
  RANGES,
  MODES,
  HEAT_LEVELS,
  GRADES,
  randomTarget,
  optimalGuessCount,
  attemptBudget,
  scaleTicks,
  applyGuess,
  heatFor,
  coachReport,
  stepAdvice
} from './guessEngine.js?v=004b64f3157d';
import { play as playSfx, createMuteButton } from './shared/sfx.js?v=eb2e254f6d21';

const RANGE_KEY = 'lobby:guess-range';
const MODE_KEY = 'lobby:guess-mode';
const LEGACY_BEST_KEY = 'lobby:guess-best';

function bestKey(max, mode) {
  return `lobby:guess-best:${max}:${mode}`;
}

function loadBest(max, mode) {
  try {
    const saved = Number(localStorage.getItem(bestKey(max, mode)));
    if (Number.isFinite(saved) && saved > 0) {
      return saved;
    }
    // 旧版只有 1-100 一档纪录，归入经典模式
    if (max === 100 && mode === 'classic') {
      const legacy = Number(localStorage.getItem(LEGACY_BEST_KEY));
      return Number.isFinite(legacy) && legacy > 0 ? legacy : 0;
    }
    return 0;
  } catch {
    return 0;
  }
}

function saveBest(max, mode, value) {
  try {
    localStorage.setItem(bestKey(max, mode), String(value));
  } catch {
    /* 忽略隐私模式 */
  }
}

function loadRange() {
  try {
    const saved = Number(localStorage.getItem(RANGE_KEY));
    return RANGES.find((item) => item.max === saved) || RANGES[1];
  } catch {
    return RANGES[1];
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

export function createGuessNumberGame(root) {
  root.innerHTML = `
    <section class="panel guess-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">剩余范围</span>
          <strong data-role="range">1-100</strong>
          <small data-role="range-count">100 个可能</small>
        </div>
        <div class="stat-card">
          <span class="label" data-role="tries-label">尝试</span>
          <strong data-role="tries">0</strong>
          <small data-role="tries-hint"></small>
        </div>
        <div class="stat-card">
          <span class="label">最少纪录</span>
          <strong data-role="best">—</strong>
          <small data-role="best-hint"></small>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions guess-actions">
        <div class="difficulty-chips" data-role="ranges" role="radiogroup" aria-label="数字范围"></div>
        <div class="difficulty-chips" data-role="modes" role="radiogroup" aria-label="模式"></div>
        <button data-action="reset" type="button">换一题</button>
        <span data-role="sound"></span>
      </div>

      <div class="guess-stage">
        <div class="guess-rangebar-wrap">
          <div class="guess-scale" data-role="scale"></div>
          <div class="guess-rangebar" data-role="rangebar">
            <div class="guess-zone" data-role="zone"></div>
            <div class="guess-marks" data-role="marks"></div>
          </div>
        </div>

        <p class="guess-message" data-role="message" aria-live="polite">猜一个 1 到 100 之间的数字。</p>
        <p class="guess-coach" data-role="coach" aria-live="polite"></p>

        <div class="guess-controls">
          <input class="guess-input" data-role="input" type="number" inputmode="numeric" min="1" max="100" step="1" placeholder="输入数字" autocomplete="off" aria-label="输入你猜的数字" />
          <button data-action="submit" type="button">确认</button>
        </div>

        <div class="guess-history" data-role="history" aria-label="猜测记录"></div>
      </div>

      <p class="help" data-role="help"></p>
    </section>
  `;

  const rangeEl = root.querySelector('[data-role="range"]');
  const rangeCountEl = root.querySelector('[data-role="range-count"]');
  const triesLabelEl = root.querySelector('[data-role="tries-label"]');
  const triesEl = root.querySelector('[data-role="tries"]');
  const triesHintEl = root.querySelector('[data-role="tries-hint"]');
  const bestEl = root.querySelector('[data-role="best"]');
  const bestHintEl = root.querySelector('[data-role="best-hint"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const zoneEl = root.querySelector('[data-role="zone"]');
  const marksEl = root.querySelector('[data-role="marks"]');
  const scaleEl = root.querySelector('[data-role="scale"]');
  const rangesEl = root.querySelector('[data-role="ranges"]');
  const modesEl = root.querySelector('[data-role="modes"]');
  const input = root.querySelector('[data-role="input"]');
  const message = root.querySelector('[data-role="message"]');
  const coach = root.querySelector('[data-role="coach"]');
  const history = root.querySelector('[data-role="history"]');
  const helpEl = root.querySelector('[data-role="help"]');
  const submitButton = root.querySelector('[data-action="submit"]');
  const resetButton = root.querySelector('[data-action="reset"]');
  const soundSlot = root.querySelector('[data-role="sound"]');

  let range = loadRange();
  let mode = loadMode();
  let max = range.max;
  let target = randomTarget(max);
  let tries = 0;
  let done = false;
  let won = false;
  let low = 1;
  let high = max;
  let logs = []; // { value, dir, heat, inside }，最新的在前
  let steps = []; // { before, after, inside }，按时间顺序
  let best = loadBest(max, mode);

  const percent = (value) => `${((value - 0.5) / max) * 100}%`;

  function renderChips(container, items, current, onPick, attr) {
    container.replaceChildren();
    for (const item of items) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `difficulty-chip ${item.key === current ? 'active' : ''}`;
      chip.setAttribute('role', 'radio');
      chip.setAttribute('aria-checked', String(item.key === current));
      chip.textContent = item.label;
      chip.addEventListener('click', () => onPick(item));
      container.append(chip);
    }
    container.dataset[attr] = current;
  }

  function renderControls() {
    renderChips(rangesEl, RANGES, range.key, (item) => selectRange(item), 'range');
    renderChips(modesEl, MODES, mode, (item) => selectMode(item.key), 'mode');
    helpEl.textContent = mode === 'limited'
      ? `限次挑战：${attemptBudget(max)} 次内必须猜中（二分法 ${optimalGuessCount(max)} 次可保证命中）。${HEAT_LEVELS.hot.icon} 表示离答案很近。`
      : `根据“再大/再小”的提示缩小范围。二分法最多 ${optimalGuessCount(max)} 次可保证命中；${HEAT_LEVELS.hot.icon} 表示离答案很近。`;
  }

  function render() {
    const budget = attemptBudget(max);
    rangeEl.textContent = done ? `${target}` : `${low}-${high}`;
    rangeCountEl.textContent = done ? (won ? '就是它' : '正确答案') : `${high - low + 1} 个可能`;
    triesLabelEl.textContent = mode === 'limited' ? '机会' : '尝试';
    triesEl.textContent = mode === 'limited' ? `${tries}/${budget}` : String(tries);
    triesEl.classList.toggle('urgent', mode === 'limited' && !done && budget - tries <= 2);
    triesHintEl.textContent = `理论保证 ${optimalGuessCount(max)} 次`;
    bestEl.textContent = best > 0 ? String(best) : '—';
    bestHintEl.textContent = `${mode === 'limited' ? '限次' : '经典'} · 1-${max}`;
    input.max = String(max);
    input.placeholder = `1-${max}`;

    const left = ((low - 1) / max) * 100;
    const width = ((high - low + 1) / max) * 100;
    zoneEl.style.left = `${left}%`;
    zoneEl.style.width = `${width}%`;
    zoneEl.classList.toggle('hit', done && won);
    zoneEl.classList.toggle('fail', done && !won);

    scaleEl.innerHTML = scaleTicks(max).map((tick) => `<span>${tick}</span>`).join('');
    marksEl.innerHTML = logs.map((item) => `
      <span class="guess-mark ${item.dir}${item.heat === 'hot' || item.heat === 'blazing' ? ' hot' : ''}" style="left:${percent(item.value)}" title="${item.value}${item.dir === 'low' ? ' 偏小' : item.dir === 'high' ? ' 偏大' : ' 猜中'}"></span>
    `).join('');

    history.innerHTML = logs.slice(0, 14).map((item) => {
      const heat = HEAT_LEVELS[item.heat];
      const arrow = item.dir === 'low' ? ' ↑' : item.dir === 'high' ? ' ↓' : ' ✓';
      const detail = item.dir === 'hit' ? heat.text : item.inside ? heat.text : '范围外';
      return `<span class="guess-log ${item.dir} heat-${item.heat}" title="${heat.icon} ${heat.text}"><b>${item.value}</b>${arrow}<i>${heat.icon} ${detail}</i></span>`;
    }).join('');

    if (done) {
      statusEl.textContent = won ? '猜中了' : '没猜中';
      document.body.dataset.status = 'gameover';
      submitButton.textContent = '再来一局';
    } else {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
      submitButton.textContent = '确认';
    }
  }

  function submitGuess() {
    if (done) {
      resetGame();
      return;
    }
    const value = Number(input.value);
    if (!Number.isInteger(value) || value < 1 || value > max) {
      message.textContent = `请输入 1 到 ${max} 之间的整数。`;
      coach.textContent = '';
      return;
    }

    const before = high - low + 1;
    const inside = value >= low && value <= high;
    const next = applyGuess({ low, high, target }, value);
    const heat = heatFor(value, target, max);
    tries += 1;
    low = next.low;
    high = next.high;
    const after = next.dir === 'hit' ? 1 : high - low + 1;
    const step = { before, after, inside };
    steps.push(step);
    logs.unshift({ value, dir: next.dir, heat, inside });
    input.value = '';

    if (next.dir === 'hit') {
      done = true;
      won = true;
      message.textContent = `恭喜，答案就是 ${target}！用了 ${tries} 次。`;
      if (best === 0 || tries < best) {
        best = tries;
        saveBest(max, mode, best);
        playSfx('record');
      } else {
        playSfx('win');
      }
    } else {
      const heatInfo = HEAT_LEVELS[heat];
      const direction = next.dir === 'low' ? '再大一点' : '再小一点';
      if (!inside) {
        message.textContent = `${value} 已经在范围外了，白费一次。当前范围 ${low}-${high}。`;
        playSfx('miss');
      } else {
        message.textContent = `${direction} ${heatInfo.icon} ${heatInfo.text}，范围 ${low}-${high}。`;
        playSfx(heat);
      }
      if (mode === 'limited' && tries >= attemptBudget(max)) {
        done = true;
        won = false;
        message.textContent = `机会用完了，答案是 ${target}。最接近的一次离它 ${Math.min(...logs.map((item) => Math.abs(item.value - target)))}。`;
        playSfx('lose');
      }
    }

    render();

    if (done) {
      const report = coachReport(tries, max, steps);
      const grade = GRADES[report.grade];
      const percentText = Math.round(report.efficiency * 100);
      coach.textContent = won
        ? `${grade.icon} ${grade.text}：${tries} 次猜中，二分法 ${report.bound} 次可保证命中；平均每步排除 ${percentText}% 的可能性。`
        : `平均每步排除 ${percentText}% 的可能性。每次都猜剩余区间的正中间，${report.bound} 次内必然命中。`;
      submitButton.focus();
    } else {
      coach.textContent = stepAdvice(step);
      input.focus();
    }
  }

  function resetGame() {
    target = randomTarget(max);
    tries = 0;
    done = false;
    won = false;
    low = 1;
    high = max;
    logs = [];
    steps = [];
    input.value = '';
    message.textContent = mode === 'limited'
      ? `猜一个 1 到 ${max} 之间的数字，${attemptBudget(max)} 次机会。`
      : `猜一个 1 到 ${max} 之间的数字。`;
    coach.textContent = '';
    render();
    input.focus();
  }

  function selectRange(nextRange) {
    range = nextRange;
    max = range.max;
    best = loadBest(max, mode);
    try {
      localStorage.setItem(RANGE_KEY, String(max));
    } catch {
      /* 忽略隐私模式 */
    }
    renderControls();
    resetGame();
  }

  function selectMode(nextMode) {
    if (!MODES.some((item) => item.key === nextMode)) {
      return;
    }
    mode = nextMode;
    best = loadBest(max, mode);
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      /* 忽略隐私模式 */
    }
    renderControls();
    resetGame();
  }

  function onSubmit() {
    submitGuess();
  }

  function onKeyDown(event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      submitGuess();
    }
  }

  function onReset() {
    resetGame();
  }

  input?.addEventListener('keydown', onKeyDown);
  submitButton?.addEventListener('click', onSubmit);
  resetButton?.addEventListener('click', onReset);

  const mute = createMuteButton();
  soundSlot?.append(mute.button);

  renderControls();
  render();
  message.textContent = mode === 'limited'
    ? `猜一个 1 到 ${max} 之间的数字，${attemptBudget(max)} 次机会。`
    : `猜一个 1 到 ${max} 之间的数字。`;

  return {
    destroy() {
      input?.removeEventListener('keydown', onKeyDown);
      submitButton?.removeEventListener('click', onSubmit);
      resetButton?.removeEventListener('click', onReset);
      mute.dispose();
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      const report = coachReport(tries, max, steps);
      return {
        won,
        tries,
        max,
        mode,
        perfect: won && tries <= optimalGuessCount(max),
        efficiency: won ? report.efficiency : null
      };
    }
  };
}
