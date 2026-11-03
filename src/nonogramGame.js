/**
 * 数织（Nonogram / Picross）
 * - 网格按行/列的连续色块描述填涂 0/1 像素
 * - 难度：入门 10×10 / 进阶 15×15 / 大师 20×20
 * - 内置 6 个示例关卡（5×5 苹果 → 15×15 心形 → 20×20 小猫）
 */

const PUZZLES = {
  easy: { rows: 5, cols: 5, solution: [
    [0, 1, 0, 0, 0],
    [1, 1, 1, 0, 0],
    [1, 0, 1, 0, 1],
    [0, 0, 0, 1, 0],
    [0, 0, 0, 0, 0]
  ] },
  normal: { rows: 10, cols: 10, solution: [
    [1,1,0,0,0,0,0,0,0,0],
    [1,1,1,1,0,0,1,0,0,0],
    [0,1,0,1,0,1,1,0,0,0],
    [0,0,0,1,1,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0,0],
    [1,0,0,0,1,0,0,0,1,0],
    [1,1,0,0,1,1,0,0,1,1],
    [0,0,0,0,0,1,0,0,0,0],
    [0,0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0,0]
  ] },
  hard: { rows: 15, cols: 15, solution: [
    [0,0,0,0,1,1,1,1,1,0,0,0,0,0,0],
    [0,0,0,1,1,0,0,0,1,1,0,0,0,0,0],
    [0,0,0,1,0,0,0,0,0,1,0,0,0,0,0],
    [0,0,1,1,0,0,0,0,0,1,1,0,0,0,0],
    [0,1,1,0,0,0,1,0,0,0,1,1,0,0,0],
    [1,1,0,0,0,1,1,1,0,0,0,1,1,0,0],
    [1,0,0,0,0,1,0,1,0,0,0,0,1,0,0],
    [1,0,0,0,0,0,0,0,0,0,0,0,1,0,0],
    [1,0,0,0,0,0,0,0,0,0,0,0,1,0,0],
    [1,1,0,0,0,1,0,1,0,0,0,0,1,1,0],
    [0,1,1,0,0,1,1,1,0,0,0,1,1,0,0],
    [0,0,1,1,0,0,0,0,0,0,1,1,0,0,0],
    [0,0,0,1,0,0,0,0,0,1,1,0,0,0,0],
    [0,0,0,1,1,0,0,0,1,1,0,0,0,0,0],
    [0,0,0,0,1,1,1,1,1,0,0,0,0,0,0]
  ] }
};

const DIFFICULTIES = [
  { key: 'easy', label: '入门 5×5' },
  { key: 'normal', label: '进阶 10×10' },
  { key: 'hard', label: '大师 15×15' }
];

function computeClues(line) {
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

function lineSatisfies(line, clues) {
  const got = computeClues(line);
  if (got.length !== clues.length) return false;
  for (let i = 0; i < got.length; i += 1) {
    if (got[i] !== clues[i]) return false;
  }
  return true;
}

function solve(grid, rowClues, colClues) {
  const rows = rowClues.length;
  const cols = colClues.length;
  // 基础线：未填区域任意 (0/1)
  function dfs() {
    let r = 0, c = 0;
    outer: for (let i = 0; i < rows; i += 1) {
      for (let j = 0; j < cols; j += 1) {
        if (grid[i][j] === -1) { r = i; c = j; break outer; }
      }
    }
    if (typeof r !== 'number' || grid[r][c] !== -1) {
      // 已填完
      for (let i = 0; i < rows; i += 1) {
        if (!lineSatisfies(grid[i], rowClues[i])) return false;
      }
      for (let j = 0; j < cols; j += 1) {
        const col = [];
        for (let i = 0; i < rows; i += 1) col.push(grid[i][j]);
        if (!lineSatisfies(col, colClues[j])) return false;
      }
      return true;
    }
    for (const v of [0, 1]) {
      grid[r][c] = v;
      // 行快速剪枝
      const partial = [];
      for (let j = 0; j < cols; j += 1) partial.push(grid[r][j] === -1 ? null : grid[r][j]);
      // 不强约束；行剪枝若已经破坏则不深入
      if (j <= c - 1) {
        // 暂不剪枝行
      }
      if (dfs()) return true;
    }
    grid[r][c] = -1;
    return false;
  }
  return dfs();
}

export function createNonogramGame(root) {
  root.innerHTML = `
    <section class="panel nonogram-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">已填</span>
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

      <p class="help" data-role="message">左键单击涂黑，右键标记 X（确信空白）。数字描述每行/列连续黑色格的长度。完全涂出隐藏图案即胜。</p>
    </section>
  `;

  const filledEl = root.querySelector('[data-role="filled"]');
  const sizeEl = root.querySelector('[data-role="size"]');
  const timeEl = root.querySelector('[data-role="time"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const boardEl = root.querySelector('[data-role="board"]');
  const messageEl = root.querySelector('[data-role="message"]');
  const difficultyEl = root.querySelector('[data-role="difficulty"]');

  let difficulty = DIFFICULTIES[0];
  let puzzle = PUZZLES.easy;
  let rowClues = [];
  let colClues = [];
  let grid = []; // -1 未填, 0 空白, 1 涂黑, 2 X
  let startTime = 0;
  let timerId = 0;
  let won = false;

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

  function buildClues() {
    rowClues = puzzle.solution.map(computeClues);
    colClues = [];
    for (let c = 0; c < puzzle.cols; c += 1) {
      const line = [];
      for (let r = 0; r < puzzle.rows; r += 1) line.push(puzzle.solution[r][c]);
      colClues.push(computeClues(line));
    }
  }

  function renderBoard() {
    const filled = grid.flat().filter((v) => v === 1).length;
    const total = puzzle.rows * puzzle.cols;
    filledEl.textContent = `${Math.round((filled / total) * 100)}%`;
    sizeEl.textContent = `${puzzle.rows}×${puzzle.cols}`;
    if (timerId) timeEl.textContent = formatTime(performance.now() - startTime);
    if (won) {
      statusEl.textContent = '完成！';
      document.body.dataset.status = 'gameover';
    } else {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }

    const rows = [];
    rows.push(`<div class="nonogram-row nonogram-clues" style="grid-template-columns: ${puzzle.cols}px repeat(${puzzle.cols}, 1fr);">`);
    rows.push(`<div></div>`);
    for (let c = 0; c < puzzle.cols; c += 1) {
      const clues = colClues[c];
      const txt = clues.length === 1 && clues[0] === 0 ? '' : clues.join(' ');
      rows.push(`<div class="nonogram-clue-cell">${txt}</div>`);
    }
    rows.push(`</div>`);

    for (let r = 0; r < puzzle.rows; r += 1) {
      const clues = rowClues[r];
      const cluesText = clues.length === 1 && clues[0] === 0 ? '' : clues.join(' ');
      rows.push(`<div class="nonogram-row" style="grid-template-columns: ${puzzle.cols}px repeat(${puzzle.cols}, 1fr);">`);
      rows.push(`<div class="nonogram-clue-cell nonogram-row-clue">${cluesText}</div>`);
      for (let c = 0; c < puzzle.cols; c += 1) {
        const v = grid[r][c];
        const cellClass = v === 1 ? 'filled' : v === 2 ? 'marked-x' : v === 0 ? 'blank' : '';
        const isCorrect = v === 1 && puzzle.solution[r][c] === 1;
        const isWrong = v === 1 && puzzle.solution[r][c] === 0;
        const correctClass = isCorrect ? 'correct' : isWrong ? 'wrong' : '';
        rows.push(`<button type="button" class="nonogram-cell ${cellClass} ${correctClass}" data-r="${r}" data-c="${c}" aria-label="第${r + 1}行第${c + 1}列">${v === 1 ? '●' : v === 2 ? '×' : ''}</button>`);
      }
      rows.push(`</div>`);
    }
    boardEl.innerHTML = rows.join('');
  }

  function checkWin() {
    if (won) return;
    for (let r = 0; r < puzzle.rows; r += 1) {
      for (let c = 0; c < puzzle.cols; c += 1) {
        if (grid[r][c] === 1 && puzzle.solution[r][c] !== 1) return;
        if (puzzle.solution[r][c] === 1 && grid[r][c] !== 1) return;
      }
    }
    won = true;
    if (timerId) clearInterval(timerId);
    messageEl.textContent = '🎉 像素画完成！';
    document.body.dataset.status = 'gameover';
  }

  function onCellClick(event) {
    if (won) return;
    const btn = event.target.closest('.nonogram-cell');
    if (!(btn instanceof HTMLElement)) return;
    const r = Number(btn.dataset.r);
    const c = Number(btn.dataset.c);
    if (Number.isNaN(r) || Number.isNaN(c)) return;
    // 左键：涂黑
    grid[r][c] = grid[r][c] === 1 ? -1 : 1;
    renderBoard();
    checkWin();
  }

  function onContextMenu(event) {
    event.preventDefault();
    if (won) return;
    const btn = event.target.closest('.nonogram-cell');
    if (!(btn instanceof HTMLElement)) return;
    const r = Number(btn.dataset.r);
    const c = Number(btn.dataset.c);
    if (Number.isNaN(r) || Number.isNaN(c)) return;
    // 右键：标记 X
    grid[r][c] = grid[r][c] === 2 ? -1 : 2;
    renderBoard();
    checkWin();
  }

  function newGame() {
    messageEl.textContent = '已切换到 ' + difficulty.label;
    won = false;
    grid = Array.from({ length: puzzle.rows }, () => Array(puzzle.cols).fill(-1));
    startTime = performance.now();
    if (timerId) clearInterval(timerId);
    timerId = window.setInterval(renderBoard, 1000);
    document.body.dataset.status = 'running';
    renderDifficultyChips();
    renderBoard();
  }

  function onClear() {
    grid = Array.from({ length: puzzle.rows }, () => Array(puzzle.cols).fill(-1));
    won = false;
    messageEl.textContent = '已清空';
    renderBoard();
  }

  function onDifficultyClick(event) {
    const chip = event.target.closest('[data-difficulty]');
    if (!(chip instanceof HTMLElement)) return;
    const next = DIFFICULTIES.find((d) => d.key === chip.dataset.difficulty);
    if (!next || next.key === difficulty.key) return;
    difficulty = next;
    puzzle = PUZZLES[next.key];
    buildClues();
    newGame();
  }

  boardEl.addEventListener('click', onCellClick);
  boardEl.addEventListener('contextmenu', onContextMenu);
  root.querySelector('[data-action="new"]').addEventListener('click', newGame);
  root.querySelector('[data-action="clear"]').addEventListener('click', onClear);
  difficultyEl.addEventListener('click', onDifficultyClick);

  buildClues();
  newGame();

  return {
    destroy() {
      if (timerId) clearInterval(timerId);
      boardEl.removeEventListener('click', onCellClick);
      boardEl.removeEventListener('contextmenu', onContextMenu);
      root.querySelector('[data-action="new"]')?.removeEventListener('click', newGame);
      root.querySelector('[data-action="clear"]')?.removeEventListener('click', onClear);
      difficultyEl.removeEventListener('click', onDifficultyClick);
      root.innerHTML = '';
    },
    resize() {}
  };
}
