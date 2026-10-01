/**
 * 迷宫脱出
 * - 三档难度：入门（13×13 全亮）/ 进阶（19×19 迷雾）/ 大师（25×25 浓雾 + 环路）。
 * - 迷雾模式：只看清玩家周围一格，已走过区域保持微亮；非完美迷宫含环路。
 */

const MOVES = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1]
};

const DIFFICULTIES = [
  { key: 'easy', label: '入门', size: 13, fog: 0, loops: 0 },
  { key: 'normal', label: '进阶', size: 19, fog: 1, loops: 6 },
  { key: 'hard', label: '大师', size: 25, fog: 1, loops: 18 }
];

const LEVEL_KEY = 'lobby:maze-difficulty';

function loadDifficulty() {
  try {
    const saved = localStorage.getItem(LEVEL_KEY);
    const found = DIFFICULTIES.find((d) => d.key === saved);
    return found || DIFFICULTIES[1];
  } catch {
    return DIFFICULTIES[1];
  }
}

function saveDifficulty(key) {
  try {
    localStorage.setItem(LEVEL_KEY, key);
  } catch {
    /* 忽略 */
  }
}

function createGrid(size) {
  return Array.from({ length: size }, () => Array(size).fill(1));
}

function shuffle(items) {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function carveMaze(size, extraLoops) {
  const grid = createGrid(size);

  function carve(row, col) {
    grid[row][col] = 0;
    const dirs = shuffle([[0, 2], [0, -2], [2, 0], [-2, 0]]);
    for (const [dy, dx] of dirs) {
      const nextRow = row + dy;
      const nextCol = col + dx;
      if (nextRow <= 0 || nextRow >= size - 1 || nextCol <= 0 || nextCol >= size - 1) {
        continue;
      }
      if (grid[nextRow][nextCol] === 0) {
        continue;
      }
      grid[row + dy / 2][col + dx / 2] = 0;
      carve(nextRow, nextCol);
    }
  }

  carve(1, 1);
  grid[1][1] = 0;
  grid[size - 2][size - 2] = 0;

  // 随机多打通几面墙 → 产生环路，路径选择变多
  let knocked = 0;
  let guard = 0;
  while (knocked < extraLoops && guard < extraLoops * 40) {
    guard += 1;
    const row = 1 + Math.floor(Math.random() * (size - 2));
    const col = 1 + Math.floor(Math.random() * (size - 2));
    if (grid[row][col] !== 1) {
      continue;
    }
    const horizontalOpen = grid[row][col - 1] === 0 && grid[row][col + 1] === 0;
    const verticalOpen = grid[row - 1][col] === 0 && grid[row + 1][col] === 0;
    if (horizontalOpen !== verticalOpen) {
      grid[row][col] = 0;
      knocked += 1;
    }
  }

  return grid;
}

function countPathCells(grid, size) {
  let count = 0;
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (grid[row][col] === 0) count += 1;
    }
  }
  return count;
}

export function createMazeGame(root) {
  root.innerHTML = `
    <section class="panel maze-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">步数</span>
          <strong data-role="steps">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">已探索</span>
          <strong data-role="explored">0%</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <div class="difficulty-chips" data-role="difficulty" role="radiogroup" aria-label="难度"></div>
        <span class="actions-spacer"></span>
        <button data-action="reset" type="button">重建迷宫</button>
      </div>

      <div class="maze-board" data-role="board"></div>

      <div class="controls maze-controls">
        <span></span>
        <button data-move="up" type="button">上</button>
        <span></span>
        <button data-move="left" type="button">左</button>
        <button data-move="down" type="button">下</button>
        <button data-move="right" type="button">右</button>
      </div>

      <p class="help" data-role="help">方向键或下方按钮移动，从左上角走到右下角出口。进阶起进入迷雾：只能看清周围一格，需凭记忆探索。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const stepsEl = root.querySelector('[data-role="steps"]');
  const exploredEl = root.querySelector('[data-role="explored"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const difficultyEl = root.querySelector('[data-role="difficulty"]');
  const resetButton = root.querySelector('[data-action="reset"]');
  const controlsEl = root.querySelector('.maze-controls');

  let difficulty = loadDifficulty();
  let size = difficulty.size;
  let fog = difficulty.fog;
  let grid = null;
  let player = { row: 1, col: 1 };
  let steps = 0;
  let ended = false;
  let exploredCells = new Set();
  let totalPathCells = 0;

  function markExplored() {
    if (fog === 0) {
      return;
    }
    for (let dy = -fog; dy <= fog; dy += 1) {
      for (let dx = -fog; dx <= fog; dx += 1) {
        const row = player.row + dy;
        const col = player.col + dx;
        if (row < 0 || row >= size || col < 0 || col >= size) continue;
        exploredCells.add(`${row},${col}`);
      }
    }
  }

  function render() {
    stepsEl.textContent = String(steps);
    const exploredPercent = totalPathCells === 0
      ? 100
      : Math.min(100, Math.round((exploredCells.size / totalPathCells) * 100));
    exploredEl.textContent = fog === 0 ? '全亮' : `${exploredPercent}%`;
    statusEl.textContent = ended ? '已逃出' : '进行中';
    document.body.dataset.status = ended ? 'gameover' : 'running';

    boardEl.style.setProperty('--maze-size', String(size));

    boardEl.innerHTML = grid.map((row, rowIndex) => row.map((cell, colIndex) => {
      const classes = ['maze-cell'];
      const isPlayer = player.row === rowIndex && player.col === colIndex;
      const isExit = rowIndex === size - 2 && colIndex === size - 2;
      const distance = Math.abs(player.row - rowIndex) + Math.abs(player.col - colIndex);
      const key = `${rowIndex},${colIndex}`;
      const explored = fog === 0 || exploredCells.has(key);
      const inView = fog === 0 || distance <= fog;

      if (!explored) {
        classes.push('fog-hidden');
        if (isExit) classes.push('exit-beacon');
        return `<div class="${classes.join(' ')}"></div>`;
      }

      if (cell === 1) classes.push('wall');
      if (!inView) classes.push('fog-dim');
      if (isExit) classes.push('exit');
      if (isPlayer) classes.push('player');
      return `<div class="${classes.join(' ')}"></div>`;
    }).join('')).join('');
  }

  function resetGame() {
    size = difficulty.size;
    fog = difficulty.fog;
    grid = carveMaze(size, difficulty.loops);
    player = { row: 1, col: 1 };
    steps = 0;
    ended = false;
    exploredCells = new Set();
    markExplored();
    totalPathCells = fog === 0 ? size * size : countPathCells(grid, size);
    render();
    updateDifficultyChips();
  }

  function updateDifficultyChips() {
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

  function move(direction) {
    if (ended || !MOVES[direction]) {
      return;
    }
    const [dy, dx] = MOVES[direction];
    const nextRow = player.row + dy;
    const nextCol = player.col + dx;
    if (nextRow < 0 || nextRow >= size || nextCol < 0 || nextCol >= size) {
      return;
    }
    if (grid[nextRow][nextCol] === 1) {
      return;
    }
    player = { row: nextRow, col: nextCol };
    steps += 1;
    markExplored();
    if (player.row === size - 2 && player.col === size - 2) {
      ended = true;
    }
    render();
  }

  function onKeydown(event) {
    const keyMap = {
      ArrowUp: 'up',
      ArrowDown: 'down',
      ArrowLeft: 'left',
      ArrowRight: 'right',
      w: 'up',
      s: 'down',
      a: 'left',
      d: 'right'
    };
    const direction = keyMap[event.key];
    if (!direction) {
      return;
    }
    event.preventDefault();
    move(direction);
  }

  function onControlClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    const button = target.closest('[data-move]');
    if (!(button instanceof HTMLButtonElement)) {
      return;
    }
    const direction = button.dataset.move;
    if (direction) {
      move(direction);
    }
  }

  function onDifficultyClick(event) {
    const chip = event.target.closest('[data-difficulty]');
    if (!(chip instanceof HTMLElement)) {
      return;
    }
    const next = DIFFICULTIES.find((d) => d.key === chip.dataset.difficulty);
    if (!next || next.key === difficulty.key) {
      return;
    }
    difficulty = next;
    saveDifficulty(next.key);
    resetGame();
  }

  function onReset() {
    resetGame();
  }

  window.addEventListener('keydown', onKeydown);
  controlsEl?.addEventListener('click', onControlClick);
  resetButton?.addEventListener('click', onReset);
  difficultyEl?.addEventListener('click', onDifficultyClick);
  resetGame();

  return {
    destroy() {
      window.removeEventListener('keydown', onKeydown);
      controlsEl?.removeEventListener('click', onControlClick);
      resetButton?.removeEventListener('click', onReset);
      difficultyEl?.removeEventListener('click', onDifficultyClick);
      root.innerHTML = '';
    },
    resize() {}
  };
}
