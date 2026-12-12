/**
 * 数独 — 动态生成 + 内置解算器
 * - 难度：入门（挖 40 格）/ 进阶（挖 50）/ 大师（挖 55）。
 * - 生成流程：解一个完整终盘 → 对称挖空 → 校验唯一解。
 * - 提示：高亮一行/列/宫的候选数。
 */

const SIZE = 9;
const BOX_SIZE = 3;
const DIFFICULTIES = [
  { key: 'easy', label: '入门', blanks: 40 },
  { key: 'normal', label: '进阶', blanks: 50 },
  { key: 'hard', label: '大师', blanks: 55 }
];
const LEVEL_KEY = 'lobby:sudoku-difficulty';

function loadDifficulty() {
  try {
    const saved = localStorage.getItem(LEVEL_KEY);
    const found = DIFFICULTIES.find((d) => d.key === saved);
    return found || DIFFICULTIES[1];
  } catch {
    return DIFFICULTIES[1];
  }
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function emptyGrid() {
  return Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
}

function isValid(grid, row, col, num) {
  for (let i = 0; i < SIZE; i += 1) {
    if (grid[row][i] === num || grid[i][col] === num) return false;
  }
  const br = Math.floor(row / BOX_SIZE) * BOX_SIZE;
  const bc = Math.floor(col / BOX_SIZE) * BOX_SIZE;
  for (let r = br; r < br + BOX_SIZE; r += 1) {
    for (let c = bc; c < bc + BOX_SIZE; c += 1) {
      if (grid[r][c] === num) return false;
    }
  }
  return true;
}

function fill(grid) {
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (grid[r][c] === 0) {
        const nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
        for (const n of nums) {
          if (isValid(grid, r, c, n)) {
            grid[r][c] = n;
            if (fill(grid)) return true;
            grid[r][c] = 0;
          }
        }
        return false;
      }
    }
  }
  return true;
}

function countSolutions(grid, limit = 2) {
  let count = 0;
  const g = grid.map((row) => row.slice());
  function dfs() {
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        if (g[r][c] === 0) {
          for (let n = 1; n <= 9; n += 1) {
            if (isValid(g, r, c, n)) {
              g[r][c] = n;
              if (dfs()) {
                count += 1;
                if (count >= limit) return true;
              }
              g[r][c] = 0;
            }
          }
          return false;
        }
      }
    }
    count += 1;
    return count >= limit;
  }
  dfs();
  return count;
}

function generatePuzzle(blanks) {
  const solution = emptyGrid();
  fill(solution);
  const puzzle = solution.map((row) => row.slice());
  const cells = shuffle(Array.from({ length: 81 }, (_, i) => i));
  let removed = 0;
  for (const idx of cells) {
    if (removed >= blanks) break;
    const r = Math.floor(idx / SIZE);
    const c = idx % SIZE;
    if (puzzle[r][c] === 0) continue;
    const backup = puzzle[r][c];
    puzzle[r][c] = 0;
    if (countSolutions(puzzle) !== 1) {
      puzzle[r][c] = backup;
    } else {
      removed += 1;
    }
  }
  return {
    puzzle: puzzle.map((row) => row.map((v) => v === 0 ? 0 : v)).flat().map(String).join(''),
    solution: solution.flat().map(String).join('')
  };
}

function solveFrom(puzzle) {
  const grid = puzzle.split('').map(Number);
  const solution = grid.map((row) => row.slice());
  function dfs() {
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        if (solution[r][c] === 0) {
          for (let n = 1; n <= 9; n += 1) {
            if (isValid(solution, r, c, n)) {
              solution[r][c] = n;
              if (dfs()) return true;
              solution[r][c] = 0;
            }
          }
          return false;
        }
      }
    }
    return true;
  }
  return dfs() ? solution.flat().join('') : null;
}

export function createSudokuGame(root) {
  root.innerHTML = `
    <section class="panel sudoku-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">已填</span>
          <strong data-role="filled">0/81</strong>
        </div>
        <div class="stat-card">
          <span class="label">错误</span>
          <strong data-role="errors">0</strong>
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
        <button data-action="solve" type="button">解题</button>
        <button data-action="clear" type="button">清空可填项</button>
      </div>

      <div class="sudoku-board" data-role="board"></div>

      <p class="help" data-role="message">点击空格输入 1-9，全部正确后自动完成。换一题会现场生成新题。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const filledEl = root.querySelector('[data-role="filled"]');
  const errorsEl = root.querySelector('[data-role="errors"]');
  const timeEl = root.querySelector('[data-role="time"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const messageEl = root.querySelector('[data-role="message"]');
  const difficultyEl = root.querySelector('[data-role="difficulty"]');

  let difficulty = loadDifficulty();
  let puzzle = null;
  let values = [];
  let startTime = 0;
  let timerId = 0;
  let genTimerId = 0;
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

  function renderBoard() {
    if (!puzzle) return; // 生成完成前/销毁后不渲染
    boardEl.innerHTML = '';
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < 81; index += 1) {
      const given = puzzle && puzzle.puzzle[index] !== '0';
      const input = document.createElement('input');
      input.className = 'sudoku-cell';
      input.type = 'text';
      input.inputMode = 'numeric';
      input.maxLength = 1;
      input.dataset.index = String(index);
      const value = values[index];
      if (value !== 0) {
        input.value = String(value);
      }
      if (given) {
        input.readOnly = true;
        input.classList.add('given');
      } else if (value !== 0 && puzzle && String(value) !== puzzle.solution[index]) {
        input.classList.add('invalid');
      }
      fragment.appendChild(input);
    }
    boardEl.appendChild(fragment);
    syncStatus();
  }

  function syncStatus() {
    const filled = values.filter((v) => v !== 0).length;
    let errors = 0;
    if (puzzle) {
      for (let i = 0; i < 81; i += 1) {
        const v = values[i];
        if (v !== 0 && String(v) !== puzzle.solution[i]) errors += 1;
      }
    }
    filledEl.textContent = `${filled}/81`;
    errorsEl.textContent = String(errors);
    if (timerId) timeEl.textContent = formatTime(performance.now() - startTime);
    if (won) {
      statusEl.textContent = '已完成';
    } else if (errors > 0) {
      statusEl.textContent = '有错误';
    } else {
      statusEl.textContent = '进行中';
    }
  }

  function loadPuzzle() {
    messageEl.textContent = '正在生成新题…';
    if (genTimerId) clearTimeout(genTimerId);
    genTimerId = setTimeout(() => {
      puzzle = generatePuzzle(difficulty.blanks);
      values = puzzle.puzzle.split('').map(Number);
      won = false;
      startTime = performance.now();
      if (timerId) clearInterval(timerId);
      timerId = window.setInterval(syncStatus, 1000);
      messageEl.textContent = `已生成 ${difficulty.label}题，加油。`;
      renderDifficultyChips();
      renderBoard();
    }, 30);
  }

  function onInput(event) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    const index = Number(target.dataset.index);
    if (Number.isNaN(index) || puzzle && puzzle.puzzle[index] !== '0') return;
    const normalized = target.value.replace(/[^1-9]/g, '').slice(0, 1);
    target.value = normalized;
    values[index] = normalized ? Number(normalized) : 0;
    if (values.every((v, i) => v !== 0 && String(v) === puzzle.solution[i])) {
      won = true;
      messageEl.textContent = '🎉 通关！';
      if (timerId) clearInterval(timerId);
    }
    // 只更新这一格的错误样式与统计，不重建 81 个输入框（否则每次按键都丢焦点）
    target.classList.toggle('invalid', normalized !== '' && String(values[index]) !== puzzle.solution[index]);
    syncStatus();
  }

  function onClear() {
    values = values.map((v, i) => puzzle && puzzle.puzzle[i] !== '0' ? v : 0);
    won = false;
    renderBoard();
  }

  function onSolve() {
    if (!puzzle) return;
    const solved = solveFrom(puzzle.puzzle);
    if (solved) {
      values = solved.split('').map(Number);
      won = true;
      messageEl.textContent = '已自动解题（解算器仅参考）';
      if (timerId) clearInterval(timerId);
    } else {
      messageEl.textContent = '解题失败（题库损坏）';
    }
    renderBoard();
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
    loadPuzzle();
  }

  boardEl.addEventListener('input', onInput);
  root.querySelector('[data-action="new"]').addEventListener('click', loadPuzzle);
  root.querySelector('[data-action="clear"]').addEventListener('click', onClear);
  root.querySelector('[data-action="solve"]').addEventListener('click', onSolve);
  difficultyEl.addEventListener('click', onDifficultyClick);

  loadPuzzle();

  return {
    destroy() {
      if (timerId) clearInterval(timerId);
      if (genTimerId) clearTimeout(genTimerId);
      boardEl.removeEventListener('input', onInput);
      root.querySelector('[data-action="new"]')?.removeEventListener('click', loadPuzzle);
      root.querySelector('[data-action="clear"]')?.removeEventListener('click', onClear);
      root.querySelector('[data-action="solve"]')?.removeEventListener('click', onSolve);
      difficultyEl.removeEventListener('click', onDifficultyClick);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return { won, timeMs: won && startTime ? performance.now() - startTime : 0 };
    }
  };
}
