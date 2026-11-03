/**
 * 杀手数独（Killer Sudoku）
 * - 9×9 标准数独 + 杀手笼：笼内数字 1-9 不重复，且和 = 笼提示。
 * - 难度：入门（2 笼）/ 进阶（4 笼）/ 大师（6 笼）。
 * - 3 档难度共用数独解算器，先用 sudokuGame 的求解思路手写。
 */

const SIZE = 9;
const BOX = 3;
const DIFFICULTIES = [
  { key: 'easy', label: '入门', cageCount: 18, peekCount: 2 },
  { key: 'normal', label: '进阶', cageCount: 28, peekCount: 1 },
  { key: 'hard', label: '大师', cageCount: 38, peekCount: 0 }
];
const LEVEL_KEY = 'lobby:killer-difficulty';

function loadDifficulty() {
  try {
    return DIFFICULTIES.find((d) => d.key === localStorage.getItem(LEVEL_KEY)) || DIFFICULTIES[1];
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

function isValid(grid, row, col, num) {
  for (let i = 0; i < SIZE; i += 1) {
    if (grid[row][i] === num || grid[i][col] === num) return false;
  }
  const br = Math.floor(row / BOX) * BOX;
  const bc = Math.floor(col / BOX) * BOX;
  for (let r = br; r < br + BOX; r += 1) {
    for (let c = bc; c < bc + BOX; c += 1) {
      if (grid[r][c] === num) return false;
    }
  }
  return true;
}

function fillSudoku(grid) {
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (grid[r][c] === 0) {
        const nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
        for (const n of nums) {
          if (isValid(grid, r, c, n)) {
            grid[r][c] = n;
            if (fillSudoku(grid)) return true;
            grid[r][c] = 0;
          }
        }
        return false;
      }
    }
  }
  return true;
}

function generateCages(solution, count) {
  // 从 81 格中随机切分 cages：每个 cage 连通、≤4 格、笼内数字不重复、和 = 提示
  const cells = [];
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) cells.push({ r, c });
  }
  const visited = Array.from({ length: SIZE }, () => Array(SIZE).fill(false));
  const cages = [];
  shuffle(cells);
  for (const { r, c } of cells) {
    if (visited[r][c]) continue;
    const cage = [];
    const usedValues = new Set();
    const queue = [[r, c]];
    while (queue.length > 0 && cage.length < 4) {
      const [cr, cc] = queue.shift();
      // 出队时才标记 visited：入队未出队的格子不属于本笼，留给后续笼使用
      if (visited[cr][cc]) continue;
      if (usedValues.has(solution[cr][cc])) continue;
      visited[cr][cc] = true;
      cage.push([cr, cc]);
      usedValues.add(solution[cr][cc]);
      if (cage.length >= 4) break;
      const dirs = shuffle([[-1, 0], [1, 0], [0, -1], [0, 1]]);
      for (const [dr, dc] of dirs) {
        const nr = cr + dr;
        const nc = cc + dc;
        if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
        if (visited[nr][nc]) continue;
        queue.push([nr, nc]);
      }
    }
    const sum = cage.reduce((s, [cr, cc]) => s + solution[cr][cc], 0);
    cages.push({ cells: cage, sum });
    // 不再按 count 提前中断：必须覆盖全部格子，避免出现无笼孤儿格
  }
  return cages;
}

function buildCageMap(cages) {
  const map = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  cages.forEach((cage, i) => {
    cage.cells.forEach(([r, c]) => {
      map[r][c] = i;
    });
  });
  return map;
}

export function buildPuzzle(difficulty) {
  const solution = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  fillSudoku(solution);
  const cages = generateCages(solution, difficulty.cageCount);
  const cageMap = buildCageMap(cages);
  // 入门：显示几格（peekCount）作为提示
  const puzzle = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  if (difficulty.peekCount > 0) {
    for (let i = 0; i < difficulty.peekCount; i += 1) {
      const r = Math.floor(Math.random() * SIZE);
      const c = Math.floor(Math.random() * SIZE);
      puzzle[r][c] = solution[r][c];
    }
  }
  return { puzzle, solution, cages, cageMap };
}

export function createKillerSudokuGame(root) {
  root.innerHTML = `
    <section class="panel killer-sudoku-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">已填</span>
          <strong data-role="filled">0/81</strong>
        </div>
        <div class="stat-card">
          <span class="label">笼数</span>
          <strong data-role="cages">28</strong>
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
        <button data-action="clear" type="button">清空</button>
      </div>

      <div class="sudoku-board" data-role="board"></div>

      <p class="help" data-role="message">每个虚线笼内数字 1-9 不重复，且和 = 笼顶角的小数字。点击格子输入 1-9。</p>
    </section>
  `;

  const filledEl = root.querySelector('[data-role="filled"]');
  const cagesEl = root.querySelector('[data-role="cages"]');
  const timeEl = root.querySelector('[data-role="time"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const boardEl = root.querySelector('[data-role="board"]');
  const messageEl = root.querySelector('[data-role="message"]');
  const difficultyEl = root.querySelector('[data-role="difficulty"]');

  let difficulty = loadDifficulty();
  let puzzle = { puzzle: [], solution: [], cages: [], cageMap: [] };
  let values = [];
  let startTime = 0;
  let timerId = 0;
  let genTimerId = 0;
  let won = false;

  function formatTime(ms) {
    const total = Math.floor(ms / 1000);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  function isCageBorder(map, r, c, dr, dc) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) return true;
    return map[nr][nc] !== map[r][c];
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
    const filled = values.filter((v) => v !== 0).length;
    filledEl.textContent = `${filled}/81`;
    cagesEl.textContent = String(puzzle.cages.length);
    if (timerId) timeEl.textContent = formatTime(performance.now() - startTime);

    if (won) {
      statusEl.textContent = '完成！';
      document.body.dataset.status = 'gameover';
    } else {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }

    if (!puzzle) return; // 生成完成前/销毁后不渲染
    const cells = [];
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const v = values[r][c];
        const given = puzzle.puzzle[r][c] !== 0;
        const value = v;
        const cage = puzzle.cages[puzzle.cageMap[r][c]];
        const isCageStart = cage ? cage.cells.findIndex(([cr, cc]) => cr === r && cc === c) : -1;
        const showCageSum = isCageStart === 0;
        const isRowGroup = (c + 1) % 3 === 0 && c !== SIZE - 1;
        const isColGroup = (r + 1) % 3 === 0 && r !== SIZE - 1;
        cells.push(`
          <div class="killer-cell" data-r="${r}" data-c="${c}">
            ${showCageSum && cage ? `<span class="killer-cage-sum">${cage.sum}</span>` : ''}
            <input
              type="text"
              inputmode="numeric"
              maxlength="1"
              autocomplete="off"
              class="killer-input ${given ? 'given' : ''} ${isRowGroup ? 'row-group' : ''} ${isColGroup ? 'col-group' : ''}"
              data-r="${r}" data-c="${c}"
              value="${value !== 0 ? value : ''}"
              ${given ? 'readonly' : ''}
              aria-label="第${r + 1}行第${c + 1}列${given ? ' 已知' : ''}"
            />
          </div>
        `);
      }
    }
    boardEl.innerHTML = cells.join('');
  }

  function checkWin() {
    if (won) return true;
    // 规则校验：行列宫各含 1-9 且每笼和等于提示（生成器不保证唯一解，按规则判胜）
    const seen = () => new Set();
    for (let r = 0; r < SIZE; r += 1) {
      const row = seen();
      const col = seen();
      for (let c = 0; c < SIZE; c += 1) {
        const rv = values[r][c];
        const cv = values[c][r];
        if (rv < 1 || rv > 9 || row.has(rv)) return false;
        if (cv < 1 || cv > 9 || col.has(cv)) return false;
        row.add(rv);
        col.add(cv);
      }
    }
    for (let br = 0; br < SIZE; br += 3) {
      for (let bc = 0; bc < SIZE; bc += 3) {
        const box = seen();
        for (let r = br; r < br + 3; r += 1) {
          for (let c = bc; c < bc + 3; c += 1) {
            const v = values[r][c];
            if (v < 1 || v > 9 || box.has(v)) return false;
            box.add(v);
          }
        }
      }
    }
    for (const cage of puzzle.cages) {
      const sum = cage.cells.reduce((total, [r, c]) => total + values[r][c], 0);
      if (sum !== cage.sum) return false;
    }
    return true;
  }

  function onInput(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.classList.contains('killer-input')) return;
    if (target.readOnly) return;
    const r = Number(target.dataset.r);
    const c = Number(target.dataset.c);
    const normalized = target.value.replace(/[^1-9]/g, '').slice(0, 1);
    target.value = normalized;
    values[r][c] = normalized ? Number(normalized) : 0;
    if (checkWin()) {
      won = true;
      if (timerId) clearInterval(timerId);
      messageEl.textContent = '🎉 通关！';
    }
    renderBoard();
  }

  function newGame() {
    messageEl.textContent = '正在生成新题…';
    if (genTimerId) clearTimeout(genTimerId);
    genTimerId = setTimeout(() => {
      puzzle = buildPuzzle(difficulty);
      values = puzzle.puzzle.map((row) => row.slice());
      won = false;
      startTime = performance.now();
      if (timerId) clearInterval(timerId);
      timerId = window.setInterval(renderBoard, 1000);
      document.body.dataset.status = 'running';
      messageEl.textContent = `已生成${difficulty.label}题，加油。`;
      renderDifficultyChips();
      renderBoard();
    }, 30);
  }

  function onSolve() {
    values = puzzle.solution.map((row) => row.slice());
    won = true;
    if (timerId) clearInterval(timerId);
    messageEl.textContent = '已自动解题（仅参考）';
    renderBoard();
  }

  function onClear() {
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        if (puzzle.puzzle[r][c] === 0) values[r][c] = 0;
      }
    }
    won = false;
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
    newGame();
  }

  boardEl.addEventListener('input', onInput);
  root.querySelector('[data-action="new"]').addEventListener('click', newGame);
  root.querySelector('[data-action="solve"]').addEventListener('click', onSolve);
  root.querySelector('[data-action="clear"]').addEventListener('click', onClear);
  difficultyEl.addEventListener('click', onDifficultyClick);

  newGame();

  return {
    destroy() {
      if (timerId) clearInterval(timerId);
      if (genTimerId) clearTimeout(genTimerId);
      boardEl.removeEventListener('input', onInput);
      root.querySelector('[data-action="new"]')?.removeEventListener('click', newGame);
      root.querySelector('[data-action="solve"]')?.removeEventListener('click', onSolve);
      root.querySelector('[data-action="clear"]')?.removeEventListener('click', onClear);
      difficultyEl.removeEventListener('click', onDifficultyClick);
      root.innerHTML = '';
    },
    resize() {}
  };
}
