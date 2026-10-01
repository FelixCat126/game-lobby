const ROWS = 10;
const COLS = 12;
const ICONS = ['✦', '✿', '❖', '☘', '☀', '☾', '✺', '⬢', '⟡', '✧', '❂', '✢', '⬡', '✤', '✪', '❁', '❈', '✬', '✸', '❋', '✣', '❀', '✷', '❆', '⬣', '✶', '✲', '❇', '✱', '✹'];

function shuffle(items) {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function createGrid() {
  const total = ROWS * COLS;
  const pairs = [];
  for (let i = 0; i < total / 2; i += 1) {
    const icon = ICONS[i % ICONS.length];
    pairs.push(icon, icon);
  }
  const shuffled = shuffle(pairs);
  const grid = [];
  for (let row = 0; row < ROWS; row += 1) {
    grid.push(shuffled.slice(row * COLS, (row + 1) * COLS));
  }
  return grid;
}

function canConnect(grid, first, second) {
  const rows = ROWS + 2;
  const cols = COLS + 2;
  const board = Array.from({ length: rows }, () => Array(cols).fill(''));

  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      board[row + 1][col + 1] = grid[row][col];
    }
  }

  const start = { row: first.row + 1, col: first.col + 1 };
  const target = { row: second.row + 1, col: second.col + 1 };
  board[start.row][start.col] = '';
  board[target.row][target.col] = '';

  const directions = [
    { row: -1, col: 0 },
    { row: 1, col: 0 },
    { row: 0, col: -1 },
    { row: 0, col: 1 }
  ];
  const visited = new Map();
  const queue = [{ ...start, dir: -1, turns: 0 }];

  while (queue.length > 0) {
    const current = queue.shift();
    if (current.row === target.row && current.col === target.col) {
      return true;
    }

    for (let dir = 0; dir < directions.length; dir += 1) {
      const nextTurns = current.dir === -1 || current.dir === dir ? current.turns : current.turns + 1;
      if (nextTurns > 2) {
        continue;
      }

      let nextRow = current.row + directions[dir].row;
      let nextCol = current.col + directions[dir].col;

      while (nextRow >= 0 && nextRow < rows && nextCol >= 0 && nextCol < cols) {
        if (board[nextRow][nextCol] !== '' && !(nextRow === target.row && nextCol === target.col)) {
          break;
        }

        const visitKey = `${nextRow},${nextCol},${dir}`;
        const bestTurns = visited.get(visitKey);
        if (bestTurns === undefined || nextTurns < bestTurns) {
          visited.set(visitKey, nextTurns);
          queue.push({ row: nextRow, col: nextCol, dir, turns: nextTurns });
        }

        if (nextRow === target.row && nextCol === target.col) {
          break;
        }

        nextRow += directions[dir].row;
        nextCol += directions[dir].col;
      }
    }
  }

  return false;
}

export function createLinkGame(root) {
  root.innerHTML = `
    <section class="panel link-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">剩余</span>
          <strong data-role="remaining">120</strong>
        </div>
        <div class="stat-card">
          <span class="label">连击</span>
          <strong data-role="matches">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="reset" type="button">重排棋盘</button>
      </div>

      <div class="link-board" data-role="board"></div>

      <p class="help">选择两个相同图块，若路径在两次转折内连通，就能消除。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const remainingEl = root.querySelector('[data-role="remaining"]');
  const matchesEl = root.querySelector('[data-role="matches"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const resetButton = root.querySelector('[data-action="reset"]');

  let grid = createGrid();
  let selected = null;
  let matches = 0;

  function remainingCount() {
    return grid.flat().filter(Boolean).length;
  }

  function syncStatus() {
    const remaining = remainingCount();
    remainingEl.textContent = String(remaining);
    matchesEl.textContent = String(matches);

    if (remaining === 0) {
      statusEl.textContent = '已完成';
      document.body.dataset.status = 'gameover';
    } else {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }
  }

  function renderBoard() {
    if (!boardEl) {
      return;
    }

    boardEl.innerHTML = '';
    const fragment = document.createDocumentFragment();

    for (let row = 0; row < ROWS; row += 1) {
      for (let col = 0; col < COLS; col += 1) {
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = 'link-tile';
        tile.dataset.row = String(row);
        tile.dataset.col = String(col);
        const value = grid[row][col];

        if (!value) {
          tile.classList.add('cleared');
        } else {
          tile.textContent = value;
        }

        if (selected && selected.row === row && selected.col === col) {
          tile.classList.add('selected');
        }

        fragment.appendChild(tile);
      }
    }

    boardEl.appendChild(fragment);
    syncStatus();
  }

  function resetGame() {
    grid = createGrid();
    selected = null;
    matches = 0;
    renderBoard();
  }

  function clearSelection() {
    selected = null;
    renderBoard();
  }

  function selectTile(row, col) {
    if (!grid[row][col] || remainingCount() === 0) {
      return;
    }

    if (!selected) {
      selected = { row, col };
      renderBoard();
      return;
    }

    if (selected.row === row && selected.col === col) {
      clearSelection();
      return;
    }

    if (grid[selected.row][selected.col] !== grid[row][col]) {
      selected = { row, col };
      renderBoard();
      return;
    }

    if (canConnect(grid, selected, { row, col })) {
      grid[selected.row][selected.col] = '';
      grid[row][col] = '';
      selected = null;
      matches += 1;
    } else {
      selected = { row, col };
    }

    renderBoard();
  }

  function onBoardClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    const tile = target.closest('.link-tile');
    if (!(tile instanceof HTMLButtonElement)) {
      return;
    }
    const row = Number(tile.dataset.row);
    const col = Number(tile.dataset.col);
    if (Number.isNaN(row) || Number.isNaN(col)) {
      return;
    }
    selectTile(row, col);
  }

  function onReset() {
    resetGame();
  }

  boardEl?.addEventListener('click', onBoardClick);
  resetButton?.addEventListener('click', onReset);

  renderBoard();

  return {
    destroy() {
      boardEl?.removeEventListener('click', onBoardClick);
      resetButton?.removeEventListener('click', onReset);
      root.innerHTML = '';
    },
    resize() {}
  };
}
