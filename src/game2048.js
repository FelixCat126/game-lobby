import { onSwipe } from './touchUtils.js';

const SIZE = 4;
const BEST_KEY = 'lobby:2048-best';

function loadBest() {
  try {
    const saved = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(saved) && saved > 0 ? saved : 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    localStorage.setItem(BEST_KEY, String(value));
  } catch {
    /* 忽略隐私模式 */
  }
}

function createGrid() {
  const grid = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  addRandomTile(grid);
  addRandomTile(grid);
  return grid;
}

function cloneGrid(grid) {
  return grid.map((row) => [...row]);
}

function emptyCells(grid) {
  const cells = [];
  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) {
      if (grid[row][col] === 0) {
        cells.push({ row, col });
      }
    }
  }
  return cells;
}

function addRandomTile(grid) {
  const cells = emptyCells(grid);
  if (cells.length === 0) {
    return false;
  }
  const pick = cells[Math.floor(Math.random() * cells.length)];
  grid[pick.row][pick.col] = Math.random() < 0.9 ? 2 : 4;
  return true;
}

function collapseLine(line) {
  const compact = line.filter(Boolean);
  let score = 0;
  for (let i = 0; i < compact.length - 1; i += 1) {
    if (compact[i] === compact[i + 1]) {
      compact[i] *= 2;
      score += compact[i];
      compact.splice(i + 1, 1);
    }
  }
  while (compact.length < SIZE) {
    compact.push(0);
  }
  return { line: compact, score };
}

function gridsEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function moveGrid(grid, direction) {
  const next = cloneGrid(grid);
  let gained = 0;

  if (direction === 'left' || direction === 'right') {
    for (let row = 0; row < SIZE; row += 1) {
      const line = direction === 'left' ? [...next[row]] : [...next[row]].reverse();
      const collapsed = collapseLine(line);
      gained += collapsed.score;
      next[row] = direction === 'left' ? collapsed.line : collapsed.line.reverse();
    }
  } else {
    for (let col = 0; col < SIZE; col += 1) {
      const line = [];
      for (let row = 0; row < SIZE; row += 1) {
        line.push(next[row][col]);
      }
      const working = direction === 'up' ? line : line.reverse();
      const collapsed = collapseLine(working);
      gained += collapsed.score;
      const output = direction === 'up' ? collapsed.line : collapsed.line.reverse();
      for (let row = 0; row < SIZE; row += 1) {
        next[row][col] = output[row];
      }
    }
  }

  return { grid: next, gained, changed: !gridsEqual(grid, next) };
}

function canMove(grid) {
  if (emptyCells(grid).length > 0) {
    return true;
  }
  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) {
      const value = grid[row][col];
      if (row + 1 < SIZE && grid[row + 1][col] === value) {
        return true;
      }
      if (col + 1 < SIZE && grid[row][col + 1] === value) {
        return true;
      }
    }
  }
  return false;
}

export function create2048Game(root) {
  root.innerHTML = `
    <section class="panel game-2048">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">分数</span>
          <strong data-role="score">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">最高分</span>
          <strong data-role="best">${loadBest()}</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="reset" type="button">重新开始</button>
      </div>

      <div class="merge-board" data-role="board"></div>
      <div class="controls" data-role="controls">
        <span class="empty">.</span>
        <button type="button" data-dir="up">上</button>
        <span class="empty">.</span>
        <button type="button" data-dir="left">左</button>
        <button type="button" data-dir="down">下</button>
        <button type="button" data-dir="right">右</button>
      </div>

      <p class="help">方向键、按钮或直接在棋盘上滑动来移动数字，相同数字相撞会合并。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const scoreEl = root.querySelector('[data-role="score"]');
  const bestEl = root.querySelector('[data-role="best"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const controls = root.querySelector('[data-role="controls"]');
  const resetButton = root.querySelector('[data-action="reset"]');

  let grid = createGrid();
  let score = 0;
  let best = loadBest();

  function render() {
    boardEl.innerHTML = '';
    const fragment = document.createDocumentFragment();
    let maxTile = 2;

    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        const tile = document.createElement('div');
        tile.className = 'merge-tile';
        const value = grid[row][col];
        if (value > 0) {
          tile.textContent = String(value);
          tile.dataset.value = String(value);
          maxTile = Math.max(maxTile, value);
        } else {
          tile.classList.add('empty-tile');
        }
        fragment.appendChild(tile);
      }
    }

    boardEl.appendChild(fragment);
    scoreEl.textContent = String(score);
    bestEl.textContent = String(Math.max(best, score));

    if (canMove(grid)) {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    } else {
      statusEl.textContent = '已结束';
      document.body.dataset.status = 'gameover';
    }
  }

  function handleMove(direction) {
    if (!canMove(grid)) {
      return;
    }
    const moved = moveGrid(grid, direction);
    if (!moved.changed) {
      return;
    }
    grid = moved.grid;
    score += moved.gained;
    if (score > best) {
      best = score;
      saveBest(best);
    }
    addRandomTile(grid);
    render();
  }

  function onKeyDown(event) {
    const map = {
      ArrowUp: 'up',
      ArrowDown: 'down',
      ArrowLeft: 'left',
      ArrowRight: 'right'
    };
    const dir = map[event.key];
    if (!dir) {
      return;
    }
    event.preventDefault();
    handleMove(dir);
  }

  const detachSwipe = onSwipe(boardEl, handleMove);

  function onControlsClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLButtonElement)) {
      return;
    }
    const dir = target.dataset.dir;
    if (dir) {
      handleMove(dir);
    }
  }

  function onReset() {
    grid = createGrid();
    score = 0;
    render();
  }

  document.addEventListener('keydown', onKeyDown);
  controls?.addEventListener('click', onControlsClick);
  resetButton?.addEventListener('click', onReset);

  render();

  return {
    destroy() {
      detachSwipe();
      document.removeEventListener('keydown', onKeyDown);
      controls?.removeEventListener('click', onControlsClick);
      resetButton?.removeEventListener('click', onReset);
      root.innerHTML = '';
    },
    resize() {}
  };
}
