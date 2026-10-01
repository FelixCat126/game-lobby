const SIZE = 13;
const MOVES = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1]
};

function createGrid() {
  return Array.from({ length: SIZE }, () => Array(SIZE).fill(1));
}

function shuffle(items) {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function carveMaze() {
  const grid = createGrid();

  function carve(row, col) {
    grid[row][col] = 0;
    const dirs = shuffle([[0, 2], [0, -2], [2, 0], [-2, 0]]);
    for (const [dy, dx] of dirs) {
      const nextRow = row + dy;
      const nextCol = col + dx;
      if (nextRow <= 0 || nextRow >= SIZE - 1 || nextCol <= 0 || nextCol >= SIZE - 1) {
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
  grid[SIZE - 2][SIZE - 2] = 0;

  return grid;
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
          <span class="label">位置</span>
          <strong data-role="position">1,1</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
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

      <p class="help">方向键或下方按钮移动，从左上角走到右下角出口。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const stepsEl = root.querySelector('[data-role="steps"]');
  const positionEl = root.querySelector('[data-role="position"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const resetButton = root.querySelector('[data-action="reset"]');
  const controlsEl = root.querySelector('.maze-controls');

  let grid = carveMaze();
  let player = { row: 1, col: 1 };
  let steps = 0;
  let ended = false;

  function render() {
    stepsEl.textContent = String(steps);
    positionEl.textContent = `${player.row},${player.col}`;
    statusEl.textContent = ended ? '已逃出' : '进行中';
    document.body.dataset.status = ended ? 'gameover' : 'running';

    boardEl.innerHTML = grid.map((row, rowIndex) => row.map((cell, colIndex) => {
      const classes = ['maze-cell'];
      if (cell === 1) classes.push('wall');
      if (rowIndex === SIZE - 2 && colIndex === SIZE - 2) classes.push('exit');
      if (player.row === rowIndex && player.col === colIndex) classes.push('player');
      return `<div class="${classes.join(' ')}"></div>`;
    }).join('')).join('');
  }

  function resetGame() {
    grid = carveMaze();
    player = { row: 1, col: 1 };
    steps = 0;
    ended = false;
    render();
  }

  function move(direction) {
    if (ended || !MOVES[direction]) {
      return;
    }
    const [dy, dx] = MOVES[direction];
    const nextRow = player.row + dy;
    const nextCol = player.col + dx;
    if (nextRow < 0 || nextRow >= SIZE || nextCol < 0 || nextCol >= SIZE) {
      return;
    }
    if (grid[nextRow][nextCol] === 1) {
      return;
    }
    player = { row: nextRow, col: nextCol };
    steps += 1;
    if (player.row === SIZE - 2 && player.col === SIZE - 2) {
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

  function onReset() {
    resetGame();
  }

  window.addEventListener('keydown', onKeydown);
  controlsEl?.addEventListener('click', onControlClick);
  resetButton?.addEventListener('click', onReset);
  resetGame();

  return {
    destroy() {
      window.removeEventListener('keydown', onKeydown);
      controlsEl?.removeEventListener('click', onControlClick);
      resetButton?.removeEventListener('click', onReset);
      root.innerHTML = '';
    },
    resize() {}
  };
}
