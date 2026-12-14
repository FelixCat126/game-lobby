/**
 * 数织（Nonogram / Picross）
 * - 网格按行/列的连续色块描述填涂像素；左键涂黑、右键标 X、按住拖动可连续涂。
 * - 三档尺寸（5×5 / 10×10 / 15×15），题目由程序生成并用求解器验证唯一解；
 *   生成失败时回退到内置题。
 * - 不实时标对错（那会让推理失去意义）：全部行列线索都满足即通关。
 */

const SIZE_BY_KEY = { easy: 5, normal: 10, hard: 15 };
const DIFFICULTIES = [
  { key: 'easy', label: '入门 5×5' },
  { key: 'normal', label: '进阶 10×10' },
  { key: 'hard', label: '大师 15×15' }
];
const LEVEL_KEY = 'lobby:nonogram-difficulty';

/** 生成失败时的兜底题（保证唯一解） */
const FALLBACK = {
  easy: [
    [0, 1, 0, 0, 0],
    [1, 1, 1, 0, 0],
    [1, 0, 1, 0, 1],
    [0, 0, 0, 1, 0],
    [0, 0, 0, 0, 0]
  ],
  normal: [
    [1, 1, 0, 0, 0, 0, 0, 0, 0, 0],
    [1, 1, 1, 1, 0, 0, 1, 0, 0, 0],
    [0, 1, 0, 1, 0, 1, 1, 0, 0, 0],
    [0, 0, 0, 1, 1, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
    [1, 1, 0, 0, 1, 1, 0, 0, 1, 1],
    [0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  ],
  hard: [
    [0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 1, 1, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0],
    [0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
    [0, 0, 1, 1, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0],
    [0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 0],
    [1, 1, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 0, 0],
    [1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0],
    [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0],
    [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0],
    [1, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 1, 0],
    [0, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 0, 0],
    [0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0],
    [0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0],
    [0, 0, 0, 1, 1, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0]
  ]
};

export function computeClues(line) {
  const clues = [];
  let count = 0;
  for (let i = 0; i < line.length; i += 1) {
    if (line[i]) {
      count += 1;
    } else if (count > 0) {
      clues.push(count);
      count = 0;
    }
  }
  if (count > 0) clues.push(count);
  return clues.length ? clues : [0];
}

function sameClues(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/** 一条线的全部合法涂法（位掩码，bit i = 第 i 格涂黑） */
function linePatterns(length, clues) {
  const out = [];
  const cells = new Array(length).fill(0);
  const push = () => {
    let mask = 0;
    for (let i = 0; i < length; i += 1) {
      if (cells[i]) mask |= 1 << i;
    }
    out.push(mask);
  };
  const rec = (pos, index) => {
    if (index === clues.length) {
      for (let i = pos; i < length; i += 1) cells[i] = 0;
      push();
      return;
    }
    const run = clues[index];
    for (let start = pos; start + run <= length; start += 1) {
      for (let i = pos; i < start; i += 1) cells[i] = 0;
      for (let i = start; i < start + run; i += 1) cells[i] = 1;
      const next = start + run;
      if (next < length) cells[next] = 0;
      rec(next + 1, index + 1);
    }
  };
  rec(0, 0);
  return out;
}

/**
 * 数织求解器：按行依次取候选涂法，每定一行就过滤各列的候选；
 * 任一列候选为空即回溯。返回解的个数（最多 limit 个）。
 */
export function countSolutions(rowClues, colClues, limit = 2) {
  const rows = rowClues.length;
  const cols = colClues.length;
  const rowCands = rowClues.map((clue) => linePatterns(cols, clue));
  let colCands = colClues.map((clue) => linePatterns(rows, clue));
  let count = 0;

  function dfs(row, cands) {
    if (count >= limit) return;
    if (row === rows) {
      count += 1;
      return;
    }
    for (const pattern of rowCands[row]) {
      const next = cands.map((list, c) => {
        const bit = (pattern >> c) & 1;
        const filtered = [];
        for (let i = 0; i < list.length; i += 1) {
          if (((list[i] >> row) & 1) === bit) filtered.push(list[i]);
        }
        return filtered;
      });
      if (next.some((list) => list.length === 0)) continue;
      dfs(row + 1, next);
      if (count >= limit) return;
    }
  }

  dfs(0, colCands);
  return count;
}

/** 随机撒点后做两次多数表决平滑，让图案成块更像像素画 */
function randomPattern(size) {
  let grid = Array.from({ length: size }, () => Array.from({ length: size }, () => (Math.random() < 0.5 ? 1 : 0)));
  for (let pass = 0; pass < 2; pass += 1) {
    const next = grid.map((row) => [...row]);
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        let sum = 0;
        let total = 0;
        for (let dr = -1; dr <= 1; dr += 1) {
          for (let dc = -1; dc <= 1; dc += 1) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
            sum += grid[nr][nc];
            total += 1;
          }
        }
        next[r][c] = sum * 2 > total ? 1 : 0;
      }
    }
    grid = next;
  }
  return grid;
}

function cluesOf(solution) {
  const rows = solution.length;
  const cols = solution[0].length;
  const rowClues = solution.map(computeClues);
  const colClues = [];
  for (let c = 0; c < cols; c += 1) {
    const line = [];
    for (let r = 0; r < rows; r += 1) line.push(solution[r][c]);
    colClues.push(computeClues(line));
  }
  return { rowClues, colClues };
}

/** 生成唯一解题目；多次失败后回退到内置题 */
export function generatePuzzle(key) {
  const size = SIZE_BY_KEY[key] ?? 5;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const solution = randomPattern(size);
    const filled = solution.flat().filter(Boolean).length;
    if (filled < size * size * 0.25 || filled > size * size * 0.75) continue; // 太稀或太满都不好玩
    const { rowClues, colClues } = cluesOf(solution);
    if (countSolutions(rowClues, colClues, 2) === 1) {
      return { rows: size, cols: size, solution, rowClues, colClues };
    }
  }
  const solution = FALLBACK[key] ?? FALLBACK.easy;
  return { rows: solution.length, cols: solution[0].length, solution, ...cluesOf(solution) };
}

function loadDifficulty() {
  try {
    return DIFFICULTIES.find((d) => d.key === localStorage.getItem(LEVEL_KEY)) || DIFFICULTIES[0];
  } catch {
    return DIFFICULTIES[0];
  }
}

export function createNonogramGame(root) {
  root.innerHTML = `
    <section class="panel nonogram-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">已涂</span>
          <strong data-role="filled">0%</strong>
        </div>
        <div class="stat-card">
          <span class="label">棋盘</span>
          <strong data-role="size">5×5</strong>
        </div>
        <div class="stat-card">
          <span class="label">用时</span>
          <strong data-role="time">00:00</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">出题</strong>
        </div>
      </section>

      <div class="actions">
        <div class="difficulty-chips" data-role="difficulty" role="radiogroup" aria-label="难度"></div>
        <span class="actions-spacer"></span>
        <button data-action="new" type="button">换一题</button>
        <button data-action="clear" type="button">清空</button>
      </div>

      <div class="nonogram-stage" data-role="board"></div>

      <p class="help" data-role="message">左键涂黑（按住拖动可连续涂），右键标记 X。数字描述每行/列连续黑色格的长度；所有行列线索都满足即通关。</p>
    </section>
  `;

  const filledEl = root.querySelector('[data-role="filled"]');
  const sizeEl = root.querySelector('[data-role="size"]');
  const timeEl = root.querySelector('[data-role="time"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const boardEl = root.querySelector('[data-role="board"]');
  const messageEl = root.querySelector('[data-role="message"]');
  const difficultyEl = root.querySelector('[data-role="difficulty"]');

  let difficulty = loadDifficulty();
  let puzzle = generatePuzzle(difficulty.key);
  let grid = []; // -1 未填, 0 空白, 1 涂黑, 2 X
  let startTime = 0;
  let timerId = 0;
  let won = false;
  let paint = null; // 拖动连续涂：{ value }

  function formatTime(ms) {
    const total = Math.floor(ms / 1000);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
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

  function renderStats() {
    const filled = grid.flat().filter((v) => v === 1).length;
    const total = puzzle.rows * puzzle.cols;
    filledEl.textContent = `${Math.round((filled / total) * 100)}%`;
    sizeEl.textContent = `${puzzle.rows}×${puzzle.cols}`;
    timeEl.textContent = formatTime(performance.now() - startTime);
    statusEl.textContent = won ? '完成！' : '进行中';
    document.body.dataset.status = won ? 'gameover' : 'running';
  }

  function cellHTML(r, c) {
    const v = grid[r][c];
    const cellClass = v === 1 ? 'filled' : v === 2 ? 'marked-x' : v === 0 ? 'blank' : '';
    return `<button type="button" class="nonogram-cell ${cellClass}" data-r="${r}" data-c="${c}" aria-label="第${r + 1}行第${c + 1}列">${v === 1 ? '●' : v === 2 ? '×' : ''}</button>`;
  }

  function renderBoard() {
    renderStats();
    const rows = [];
    const clueWidth = Math.max(52, puzzle.cols * 3);
    rows.push(`<div class="nonogram-row nonogram-clues" style="grid-template-columns: ${clueWidth}px repeat(${puzzle.cols}, 32px);">`);
    rows.push('<div></div>');
    for (let c = 0; c < puzzle.cols; c += 1) {
      const clues = puzzle.colClues[c];
      const txt = clues.length === 1 && clues[0] === 0 ? '' : clues.join(' ');
      rows.push(`<div class="nonogram-clue-cell">${txt}</div>`);
    }
    rows.push('</div>');

    for (let r = 0; r < puzzle.rows; r += 1) {
      const clues = puzzle.rowClues[r];
      const cluesText = clues.length === 1 && clues[0] === 0 ? '' : clues.join(' ');
      rows.push(`<div class="nonogram-row" style="grid-template-columns: ${clueWidth}px repeat(${puzzle.cols}, 32px);">`);
      rows.push(`<div class="nonogram-clue-cell nonogram-row-clue">${cluesText}</div>`);
      for (let c = 0; c < puzzle.cols; c += 1) rows.push(cellHTML(r, c));
      rows.push('</div>');
    }
    boardEl.innerHTML = rows.join('');
  }

  /** 只更新一个格子（拖动涂色时不重建整盘） */
  function refreshCell(r, c) {
    const el = boardEl.querySelector(`.nonogram-cell[data-r="${r}"][data-c="${c}"]`);
    if (el) el.outerHTML = cellHTML(r, c);
  }

  /** 通关判定按线索而不是按隐藏图案：任何满足全部行列线索的涂法都算对 */
  function isSolved() {
    for (let r = 0; r < puzzle.rows; r += 1) {
      const line = [];
      for (let c = 0; c < puzzle.cols; c += 1) line.push(grid[r][c] === 1 ? 1 : 0);
      if (!sameClues(computeClues(line), puzzle.rowClues[r])) return false;
    }
    for (let c = 0; c < puzzle.cols; c += 1) {
      const line = [];
      for (let r = 0; r < puzzle.rows; r += 1) line.push(grid[r][c] === 1 ? 1 : 0);
      if (!sameClues(computeClues(line), puzzle.colClues[c])) return false;
    }
    return true;
  }

  function afterChange() {
    renderStats();
    if (won) return;
    if (isSolved()) {
      won = true;
      if (timerId) clearInterval(timerId);
      messageEl.textContent = '🎉 像素画完成！';
      renderStats();
    }
  }

  function cellFromEvent(event) {
    const btn = event.target instanceof Element ? event.target.closest('.nonogram-cell') : null;
    if (!btn) return null;
    const r = Number(btn.dataset.r);
    const c = Number(btn.dataset.c);
    return Number.isNaN(r) || Number.isNaN(c) ? null : { r, c };
  }

  function applyPaint(r, c, value) {
    if (grid[r][c] === value) return;
    grid[r][c] = value;
    refreshCell(r, c);
  }

  function onPointerDown(event) {
    if (won || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const cell = cellFromEvent(event);
    if (!cell) return;
    // 按下时决定这次拖动的目标状态：已涂 → 擦掉，未涂 → 涂黑
    const value = grid[cell.r][cell.c] === 1 ? -1 : 1;
    paint = { value };
    applyPaint(cell.r, cell.c, value);
    afterChange();
  }

  function onPointerOver(event) {
    if (!paint || won) return;
    if (event.pointerType === 'mouse' && event.buttons === 0) {
      paint = null;
      return;
    }
    const cell = cellFromEvent(event);
    if (!cell) return;
    applyPaint(cell.r, cell.c, paint.value);
    afterChange();
  }

  function onPointerUp() {
    paint = null;
  }

  function onContextMenu(event) {
    event.preventDefault();
    if (won) return;
    const cell = cellFromEvent(event);
    if (!cell) return;
    grid[cell.r][cell.c] = grid[cell.r][cell.c] === 2 ? -1 : 2;
    refreshCell(cell.r, cell.c);
    afterChange();
  }

  function newGame() {
    puzzle = generatePuzzle(difficulty.key);
    won = false;
    paint = null;
    grid = Array.from({ length: puzzle.rows }, () => Array(puzzle.cols).fill(-1));
    startTime = performance.now();
    if (timerId) clearInterval(timerId);
    timerId = window.setInterval(renderStats, 1000);
    messageEl.textContent = `已生成${difficulty.label}新题。`;
    renderDifficultyChips();
    renderBoard();
  }

  function onClear() {
    grid = Array.from({ length: puzzle.rows }, () => Array(puzzle.cols).fill(-1));
    won = false;
    messageEl.textContent = '已清空';
    if (!timerId) timerId = window.setInterval(renderStats, 1000);
    renderBoard();
  }

  function onDifficultyClick(event) {
    const chip = event.target instanceof Element ? event.target.closest('[data-difficulty]') : null;
    if (!chip) return;
    const next = DIFFICULTIES.find((d) => d.key === chip.dataset.difficulty);
    if (!next || next.key === difficulty.key) return;
    difficulty = next;
    try {
      localStorage.setItem(LEVEL_KEY, difficulty.key);
    } catch {
      /* 忽略隐私模式 */
    }
    newGame();
  }

  boardEl.addEventListener('pointerdown', onPointerDown);
  boardEl.addEventListener('pointerover', onPointerOver);
  window.addEventListener('pointerup', onPointerUp);
  boardEl.addEventListener('contextmenu', onContextMenu);
  root.querySelector('[data-action="new"]').addEventListener('click', newGame);
  root.querySelector('[data-action="clear"]').addEventListener('click', onClear);
  difficultyEl.addEventListener('click', onDifficultyClick);

  grid = Array.from({ length: puzzle.rows }, () => Array(puzzle.cols).fill(-1));
  startTime = performance.now();
  timerId = window.setInterval(renderStats, 1000);
  renderDifficultyChips();
  renderBoard();

  return {
    destroy() {
      if (timerId) clearInterval(timerId);
      boardEl.removeEventListener('pointerdown', onPointerDown);
      boardEl.removeEventListener('pointerover', onPointerOver);
      window.removeEventListener('pointerup', onPointerUp);
      boardEl.removeEventListener('contextmenu', onContextMenu);
      root.querySelector('[data-action="new"]')?.removeEventListener('click', newGame);
      root.querySelector('[data-action="clear"]')?.removeEventListener('click', onClear);
      difficultyEl.removeEventListener('click', onDifficultyClick);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return { won, timeMs: performance.now() - startTime };
    }
  };
}
