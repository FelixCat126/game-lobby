/**
 * 记忆翻牌（Memory）— 升级版
 * - 6×6 / 5×4 / 4×4 三档网格（共 36 / 20 / 16 张）。
 * - 主题可选：emoji / 字母 / 数字。
 * - 步数 / 用时 / 命中率，排行榜用 localStorage。
 */

const BEST_KEY = 'lobby:memory-best';

const DIFFICULTIES = [
  { key: 'easy', label: '入门 4×4', rows: 4, cols: 4 },
  { key: 'normal', label: '进阶 5×4', rows: 4, cols: 5 },
  { key: 'hard', label: '大师 6×6', rows: 6, cols: 6 }
];

const EMOJI_POOL = ['🐶', '🐱', '🦊', '🐻', '🐼', '🐯', '🦁', '🐮', '🐷', '🦒', '🐰', '🐻‍❄️', '🐢', '🐬', '🦋', '🦜', '🦄', '🐲', '🦖', '🐙'];
const NUMBER_POOL = '0123456789ABCDEF'.split('');
const LETTER_POOL = 'ABCDEFGHJKLMNPQRSTUVWXYZ'.split('');

const LEVEL_KEY = 'lobby:memory-difficulty';
const THEME_KEY = 'lobby:memory-theme';

function loadBest(difficulty, theme) {
  try {
    const all = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
    return all[`${difficulty}-${theme}`] || null;
  } catch {
    return null;
  }
}

function saveBest(difficulty, theme, stats) {
  try {
    const all = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
    all[`${difficulty}-${theme}`] = stats;
    localStorage.setItem(BEST_KEY, JSON.stringify(all));
  } catch {
    /* 忽略 */
  }
}

function loadDifficulty() {
  try {
    const saved = localStorage.getItem(LEVEL_KEY);
    return DIFFICULTIES.find((d) => d.key === saved) || DIFFICULTIES[0];
  } catch {
    return DIFFICULTIES[0];
  }
}

function loadTheme() {
  try {
    return localStorage.getItem(THEME_KEY) || 'emoji';
  } catch {
    return 'emoji';
  }
}

function pickPool(theme, count) {
  const all = theme === 'emoji' ? EMOJI_POOL
    : theme === 'number' ? NUMBER_POOL
    : LETTER_POOL;
  const pool = [];
  for (let i = 0; i < count; i += 1) {
    pool.push(all[i % all.length]);
  }
  return pool;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function newGame(difficulty, theme) {
  const total = difficulty.rows * difficulty.cols;
  const halfCount = total / 2;
  const symbols = pickPool(theme, halfCount);
  const cards = shuffle([...symbols, ...symbols]).map((symbol, i) => ({
    id: i,
    symbol,
    matched: false,
    revealed: false
  }));
  return { cards, difficulty, theme, moves: 0, matches: 0, startTime: 0 };
}

export function createMemoryGame(root) {
  root.innerHTML = `
    <section class="panel memory-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">步数</span>
          <strong data-role="moves">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">已配对</span>
          <strong data-role="matches">0/8</strong>
        </div>
        <div class="stat-card">
          <span class="label">用时</span>
          <strong data-role="time">00:00</strong>
        </div>
        <div class="stat-card">
          <span class="label">最佳</span>
          <strong data-role="best">—</strong>
        </div>
      </section>

      <div class="actions">
        <div class="difficulty-chips" data-role="difficulty" role="radiogroup" aria-label="难度"></div>
        <span class="actions-spacer"></span>
        <div class="difficulty-chips" data-role="theme" role="radiogroup" aria-label="主题">
          <button type="button" role="radio" aria-checked="true" class="difficulty-chip active" data-theme="emoji">Emoji</button>
          <button type="button" role="radio" aria-checked="false" class="difficulty-chip" data-theme="number">数字</button>
          <button type="button" role="radio" aria-checked="false" class="difficulty-chip" data-theme="letter">字母</button>
        </div>
      </div>

      <div class="actions">
        <button data-action="restart" type="button">重新开始</button>
      </div>

      <div class="memory-board" data-role="board"></div>

      <p class="help" data-role="message">点击两张相同图案的卡牌即可配对。点错会保持翻开 800ms 后翻回。</p>
    </section>
  `;

  const movesEl = root.querySelector('[data-role="moves"]');
  const matchesEl = root.querySelector('[data-role="matches"]');
  const timeEl = root.querySelector('[data-role="time"]');
  const bestEl = root.querySelector('[data-role="best"]');
  const boardEl = root.querySelector('[data-role="board"]');
  const messageEl = root.querySelector('[data-role="message"]');
  const difficultyEl = root.querySelector('[data-role="difficulty"]');
  const themeEl = root.querySelector('[data-role="theme"]');

  let difficulty = loadDifficulty();
  let theme = loadTheme();
  let state = newGame(difficulty, theme);
  let flipped = [];
  let lock = false;
  let timerId = 0;

  function formatTime(ms) {
    const total = Math.floor(ms / 1000);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  function updateBest() {
    const best = loadBest(difficulty.key, theme);
    if (best) {
      bestEl.textContent = `${best.moves}步 / ${formatTime(best.timeMs)}`;
    } else {
      bestEl.textContent = '—';
    }
  }

  function render() {
    movesEl.textContent = String(state.moves);
    matchesEl.textContent = `${state.matches}/${state.cards.length / 2}`;
    if (timerId) timeEl.textContent = formatTime(performance.now() - state.startTime);
    updateBest();
    boardEl.style.setProperty('--mem-cols', String(difficulty.cols));
    boardEl.innerHTML = state.cards.map((card) => {
      const classes = ['memory-card'];
      if (card.revealed) classes.push('revealed');
      if (card.matched) classes.push('matched');
      return `<button type="button" class="${classes.join(' ')}" data-card-id="${card.id}" aria-label="卡牌">${card.revealed || card.matched ? card.symbol : ''}</button>`;
    }).join('');
  }

  function onCardClick(event) {
    const btn = event.target.closest('.memory-card');
    if (!(btn instanceof HTMLElement)) return;
    if (lock) return;
    const id = Number(btn.dataset.cardId);
    const card = state.cards.find((c) => c.id === id);
    if (!card || card.matched || card.revealed) return;
    card.revealed = true;
    flipped.push(id);
    if (flipped.length === 2) {
      lock = true;
      state.moves += 1;
      const [aId, bId] = flipped;
      const a = state.cards.find((c) => c.id === aId);
      const b = state.cards.find((c) => c.id === bId);
      if (a.symbol === b.symbol) {
        a.matched = true;
        b.matched = true;
        state.matches += 1;
        flipped = [];
        lock = false;
        render();
        if (state.matches === state.cards.length / 2) {
          if (timerId) clearInterval(timerId);
          const timeMs = performance.now() - state.startTime;
          const best = loadBest(difficulty.key, theme);
          if (!best || state.moves < best.moves) {
            saveBest(difficulty.key, theme, { moves: state.moves, timeMs });
            messageEl.textContent = `🎉 通关！${state.moves} 步，刷新纪录`;
          } else {
            messageEl.textContent = `🎉 通关！${state.moves} 步`;
          }
          document.body.dataset.status = 'gameover';
          render();
        }
      } else {
        window.setTimeout(() => {
          a.revealed = false;
          b.revealed = false;
          flipped = [];
          lock = false;
          render();
        }, 800);
      }
    } else {
      render();
    }
  }

  function restart() {
    state = newGame(difficulty, theme);
    flipped = [];
    lock = false;
    state.startTime = performance.now();
    if (timerId) clearInterval(timerId);
    timerId = window.setInterval(render, 1000);
    document.body.dataset.status = 'running';
    messageEl.textContent = '已重置，开动！';
    render();
  }

  function renderDifficultyChips() {
    difficultyEl.innerHTML = DIFFICULTIES.map((d) => `
      <button
        type="button"
        role="radio"
        aria-checked="${d.key === difficulty.key}"
        class="difficulty-chip ${d.key === difficulty.key ? 'active' : ''}"
        data-difficulty="${d.key}"
      >${d.label}</button>
    `).join('');
  }

  function onDifficultyClick(event) {
    const chip = event.target.closest('[data-difficulty]');
    if (!(chip instanceof HTMLElement)) return;
    const next = DIFFICULTIES.find((d) => d.key === chip.dataset.difficulty);
    if (!next || next.key === difficulty.key) return;
    difficulty = next;
    try {
      localStorage.setItem(LEVEL_KEY, difficulty.key);
    } catch {
      /* 忽略 */
    }
    renderDifficultyChips();
    restart();
  }

  function onThemeClick(event) {
    const chip = event.target.closest('[data-theme]');
    if (!(chip instanceof HTMLElement)) return;
    const next = chip.dataset.theme;
    if (next === theme) return;
    theme = next;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* 忽略 */
    }
    themeEl.querySelectorAll('.difficulty-chip').forEach((el) => {
      if (el instanceof HTMLElement) {
        const active = el.dataset.theme === theme;
        el.classList.toggle('active', active);
        el.setAttribute('aria-checked', String(active));
      }
    });
    restart();
  }

  boardEl.addEventListener('click', onCardClick);
  root.querySelector('[data-action="restart"]').addEventListener('click', restart);
  difficultyEl.addEventListener('click', onDifficultyClick);
  themeEl.addEventListener('click', onThemeClick);

  renderDifficultyChips();
  state.startTime = performance.now();
  timerId = window.setInterval(render, 1000);
  render();

  return {
    destroy() {
      if (timerId) clearInterval(timerId);
      boardEl.removeEventListener('click', onCardClick);
      root.querySelector('[data-action="restart"]')?.removeEventListener('click', restart);
      difficultyEl.removeEventListener('click', onDifficultyClick);
      themeEl.removeEventListener('click', onThemeClick);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      const totalPairs = state.cards.length / 2;
      return { perfect: totalPairs > 0 && state.matches === totalPairs && state.moves === totalPairs };
    }
  };
}
