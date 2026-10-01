/**
 * 猜数字 — 带区间可视化
 * - 中央区间条随每次猜测收缩，直观展示剩余可能范围。
 * - 历史记录带 ↑/↓ 方向，记录最少尝试次数。
 */

const BEST_KEY = 'lobby:guess-best';

function randomTarget() {
  return Math.floor(Math.random() * 100) + 1;
}

function loadBest() {
  try {
    const saved = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(saved) && saved > 0 ? saved : 0;
  } catch {
    return 0;
  }
}

export function createGuessNumberGame(root) {
  root.innerHTML = `
    <section class="panel guess-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">剩余范围</span>
          <strong data-role="range">1-100</strong>
        </div>
        <div class="stat-card">
          <span class="label">尝试</span>
          <strong data-role="tries">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">最少纪录</span>
          <strong data-role="best">${loadBest()}</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="guess-stage">
        <div class="guess-rangebar-wrap">
          <div class="guess-scale">
            <span>1</span><span>25</span><span>50</span><span>75</span><span>100</span>
          </div>
          <div class="guess-rangebar" data-role="rangebar">
            <div class="guess-zone" data-role="zone"></div>
            <div class="guess-marks" data-role="marks"></div>
          </div>
        </div>

        <p class="guess-message" data-role="message">猜一个 1 到 100 之间的数字。</p>

        <div class="guess-controls">
          <input class="guess-input" data-role="input" type="number" min="1" max="100" placeholder="输入数字" />
          <button data-action="submit" type="button">确认</button>
          <button data-action="reset" type="button">换一题</button>
        </div>

        <div class="guess-history" data-role="history"></div>
      </div>
    </section>
  `;

  const rangeEl = root.querySelector('[data-role="range"]');
  const triesEl = root.querySelector('[data-role="tries"]');
  const bestEl = root.querySelector('[data-role="best"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const zoneEl = root.querySelector('[data-role="zone"]');
  const marksEl = root.querySelector('[data-role="marks"]');
  const input = root.querySelector('[data-role="input"]');
  const message = root.querySelector('[data-role="message"]');
  const history = root.querySelector('[data-role="history"]');
  const submitButton = root.querySelector('[data-action="submit"]');
  const resetButton = root.querySelector('[data-action="reset"]');

  let target = randomTarget();
  let tries = 0;
  let done = false;
  let low = 1;
  let high = 100;
  let logs = []; // { value, dir: 'low'|'high'|'hit' }
  let best = loadBest();

  function render() {
    rangeEl.textContent = done ? `${target}` : `${low}-${high}`;
    triesEl.textContent = String(tries);
    bestEl.textContent = String(best);

    const left = ((low - 1) / 100) * 100;
    const width = ((high - low + 1) / 100) * 100;
    zoneEl.style.left = `${left}%`;
    zoneEl.style.width = `${width}%`;
    zoneEl.classList.toggle('hit', done);

    marksEl.innerHTML = logs.map((item) => `
      <span class="guess-mark ${item.dir}" style="left:${((item.value - 0.5) / 100) * 100}%" title="${item.value}"></span>
    `).join('');

    history.innerHTML = logs.slice(0, 12).map((item) => `
      <span class="guess-log ${item.dir}">${item.value}${item.dir === 'low' ? ' ↑' : item.dir === 'high' ? ' ↓' : ' ✓'}</span>
    `).join('');

    if (done) {
      statusEl.textContent = '猜中了';
      document.body.dataset.status = 'gameover';
    } else {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }
  }

  function submitGuess() {
    if (done) {
      return;
    }
    const value = Number(input.value);
    if (!Number.isInteger(value) || value < 1 || value > 100) {
      message.textContent = '请输入 1 到 100 之间的整数。';
      return;
    }

    tries += 1;
    if (value === target) {
      done = true;
      logs.unshift({ value, dir: 'hit' });
      message.textContent = `恭喜，答案就是 ${target}！用了 ${tries} 次。`;
      if (best === 0 || tries < best) {
        best = tries;
        try {
          localStorage.setItem(BEST_KEY, String(best));
        } catch {
          /* 忽略隐私模式 */
        }
      }
    } else if (value < target) {
      low = Math.max(low, value + 1);
      logs.unshift({ value, dir: 'low' });
      message.textContent = `再大一点，范围 ${low}-${high}。`;
    } else {
      high = Math.min(high, value - 1);
      logs.unshift({ value, dir: 'high' });
      message.textContent = `再小一点，范围 ${low}-${high}。`;
    }
    input.value = '';
    render();
  }

  function resetGame() {
    target = randomTarget();
    tries = 0;
    done = false;
    low = 1;
    high = 100;
    logs = [];
    input.value = '';
    message.textContent = '猜一个 1 到 100 之间的数字。';
    render();
  }

  function onSubmit() {
    submitGuess();
  }

  function onKeyDown(event) {
    if (event.key === 'Enter') {
      submitGuess();
    }
  }

  function onReset() {
    resetGame();
  }

  input?.addEventListener('keydown', onKeyDown);
  submitButton?.addEventListener('click', onSubmit);
  resetButton?.addEventListener('click', onReset);
  render();

  return {
    destroy() {
      input?.removeEventListener('keydown', onKeyDown);
      submitButton?.removeEventListener('click', onSubmit);
      resetButton?.removeEventListener('click', onReset);
      root.innerHTML = '';
    },
    resize() {}
  };
}
