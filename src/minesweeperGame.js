import { onLongPress } from './touchUtils.js';

// 手机小屏使用更小的雷区，保证可玩性
let ROWS = 20;
let COLS = 20;
let MINE_COUNT = 72;

function applyBoardSpec() {
  if (typeof window !== 'undefined' && window.innerWidth < 640) {
    ROWS = 12;
    COLS = 12;
    MINE_COUNT = 26;
  } else {
    ROWS = 20;
    COLS = 20;
    MINE_COUNT = 72;
  }
}

function keyFor(row, col) {
  return `${row},${col}`;
}

function createBoard() {
  const board = [];

  for (let row = 0; row < ROWS; row += 1) {
    const line = [];
    for (let col = 0; col < COLS; col += 1) {
      line.push({
        mine: false,
        revealed: false,
        flagged: false,
        adjacent: 0
      });
    }
    board.push(line);
  }

  return board;
}

function placeMines(board, safeRow, safeCol) {
  // 首点及其 8 邻域保持无雷
  const forbidden = new Set();
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const row = safeRow + dy;
      const col = safeCol + dx;
      if (row >= 0 && row < ROWS && col >= 0 && col < COLS) forbidden.add(`${row},${col}`);
    }
  }

  let placed = 0;
  let guard = 0;
  while (placed < MINE_COUNT && guard < 10000) {
    guard += 1;
    const row = Math.floor(Math.random() * ROWS);
    const col = Math.floor(Math.random() * COLS);
    if (board[row][col].mine || forbidden.has(`${row},${col}`)) {
      continue;
    }
    board[row][col].mine = true;
    placed += 1;
  }

  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      if (board[row][col].mine) {
        continue;
      }

      let adjacent = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dy === 0 && dx === 0) {
            continue;
          }
          const nextRow = row + dy;
          const nextCol = col + dx;
          if (nextRow < 0 || nextRow >= ROWS || nextCol < 0 || nextCol >= COLS) {
            continue;
          }
          if (board[nextRow][nextCol].mine) {
            adjacent += 1;
          }
        }
      }
      board[row][col].adjacent = adjacent;
    }
  }

  return board;
}

export function createMinesweeperGame(root) {
  root.innerHTML = `
    <section class="panel minesweeper-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">地雷</span>
          <strong data-role="mines">${MINE_COUNT}</strong>
        </div>
        <div class="stat-card">
          <span class="label">旗帜</span>
          <strong data-role="flags">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="flag-mode" type="button" aria-pressed="false">🚩 插旗模式：关</button>
        <button data-action="reset" type="button">新局</button>
      </div>

      <div class="minesweeper-wrap">
        <div class="minesweeper-board" data-role="board"></div>
      </div>

      <p class="help">左键翻开，右键插旗；手机端长按格子或开启「插旗模式」后点击标记。翻开所有非雷格即可获胜。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const minesEl = root.querySelector('[data-role="mines"]');
  const flagsEl = root.querySelector('[data-role="flags"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const resetButton = root.querySelector('[data-action="reset"]');
  const flagModeButton = root.querySelector('[data-action="flag-mode"]');

  applyBoardSpec();
  let board = createBoard();
  let status = 'running';
  let minesPlaced = false;
  let flagMode = false;

  function countFlags() {
    return board.flat().filter((cell) => cell.flagged).length;
  }

  function countHiddenSafe() {
    return board.flat().filter((cell) => !cell.mine && !cell.revealed).length;
  }

  function syncStatus() {
    const flags = countFlags();
    minesEl.textContent = String(MINE_COUNT);
    flagsEl.textContent = String(flags);

    if (status === 'gameover') {
      statusEl.textContent = '踩雷';
      document.body.dataset.status = 'gameover';
    } else if (status === 'won') {
      statusEl.textContent = '已完成';
      document.body.dataset.status = 'gameover';
    } else {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }
  }

  function revealZeros(startRow, startCol) {
    const queue = [[startRow, startCol]];
    const visited = new Set();

    while (queue.length > 0) {
      const [row, col] = queue.shift();
      const key = keyFor(row, col);
      if (visited.has(key)) {
        continue;
      }
      visited.add(key);

      const cell = board[row][col];
      if (cell.flagged) {
        continue;
      }

      cell.revealed = true;
      if (cell.adjacent !== 0) {
        continue;
      }

      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nextRow = row + dy;
          const nextCol = col + dx;
          if (nextRow < 0 || nextRow >= ROWS || nextCol < 0 || nextCol >= COLS) {
            continue;
          }
          const nextCell = board[nextRow][nextCol];
          if (!nextCell.revealed && !nextCell.mine) {
            queue.push([nextRow, nextCol]);
          }
        }
      }
    }
  }

  function revealMinefield() {
    board.flat().forEach((cell) => {
      if (cell.mine) {
        cell.revealed = true;
      }
    });
  }

  function renderBoard() {
    if (!boardEl) {
      return;
    }

    boardEl.style.setProperty('--mine-cols', String(COLS));
    boardEl.innerHTML = '';
    const fragment = document.createDocumentFragment();

    for (let row = 0; row < ROWS; row += 1) {
      for (let col = 0; col < COLS; col += 1) {
        const cell = board[row][col];
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'mine-cell';
        button.dataset.row = String(row);
        button.dataset.col = String(col);

        if (cell.revealed) {
          button.classList.add('revealed');
          if (cell.mine) {
            button.classList.add('mine');
            button.textContent = '*';
          } else if (cell.adjacent > 0) {
            button.textContent = String(cell.adjacent);
            button.dataset.value = String(cell.adjacent);
          }
        } else if (cell.flagged) {
          button.classList.add('flagged');
          button.textContent = '!';
        }

        fragment.appendChild(button);
      }
    }

    boardEl.appendChild(fragment);
    syncStatus();
  }

  function resetGame() {
    board = createBoard();
    status = 'running';
    minesPlaced = false;
    renderBoard();
  }

  function tryWin() {
    if (status === 'running' && countHiddenSafe() === 0) {
      status = 'won';
      renderBoard();
    }
  }

  function openCell(row, col) {
    if (status !== 'running') {
      return;
    }

    const cell = board[row][col];
    if (cell.flagged || cell.revealed) {
      return;
    }

    if (!minesPlaced) {
      placeMines(board, row, col);
      minesPlaced = true;
    }

    if (cell.mine) {
      cell.revealed = true;
      status = 'gameover';
      revealMinefield();
      renderBoard();
      return;
    }

    if (cell.adjacent === 0) {
      revealZeros(row, col);
    } else {
      cell.revealed = true;
    }

    renderBoard();
    tryWin();
  }

  function toggleFlag(row, col) {
    if (status !== 'running') {
      return;
    }

    const cell = board[row][col];
    if (cell.revealed) {
      return;
    }

    cell.flagged = !cell.flagged;
    renderBoard();
  }

  function onBoardClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    const cell = target.closest('.mine-cell');
    if (!(cell instanceof HTMLButtonElement)) {
      return;
    }
    const row = Number(cell.dataset.row);
    const col = Number(cell.dataset.col);
    if (Number.isNaN(row) || Number.isNaN(col)) {
      return;
    }
    if (flagMode) {
      toggleFlag(row, col);
    } else {
      openCell(row, col);
    }
  }

  function onBoardContextMenu(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    const cell = target.closest('.mine-cell');
    if (!(cell instanceof HTMLButtonElement)) {
      return;
    }
    event.preventDefault();
    const row = Number(cell.dataset.row);
    const col = Number(cell.dataset.col);
    if (Number.isNaN(row) || Number.isNaN(col)) {
      return;
    }
    toggleFlag(row, col);
  }

  function onReset() {
    resetGame();
  }

  function onFlagMode() {
    flagMode = !flagMode;
    flagModeButton.textContent = flagMode ? '🚩 插旗模式：开' : '🚩 插旗模式：关';
    flagModeButton.setAttribute('aria-pressed', String(flagMode));
    flagModeButton.classList.toggle('active-toggle', flagMode);
  }

  function matchesMineCell(event, target) {
    return Boolean(target.closest('.mine-cell'));
  }

  function onLongPressFlag(event, target) {
    const cell = target.closest('.mine-cell');
    if (!(cell instanceof HTMLButtonElement)) {
      return;
    }
    const row = Number(cell.dataset.row);
    const col = Number(cell.dataset.col);
    if (!Number.isNaN(row) && !Number.isNaN(col)) {
      toggleFlag(row, col);
    }
  }

  boardEl?.addEventListener('click', onBoardClick);
  boardEl?.addEventListener('contextmenu', onBoardContextMenu);
  onLongPress(boardEl, matchesMineCell, onLongPressFlag);
  resetButton?.addEventListener('click', onReset);
  flagModeButton?.addEventListener('click', onFlagMode);

  renderBoard();

  return {
    destroy() {
      boardEl?.removeEventListener('click', onBoardClick);
      boardEl?.removeEventListener('contextmenu', onBoardContextMenu);
      resetButton?.removeEventListener('click', onReset);
      flagModeButton?.removeEventListener('click', onFlagMode);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return { won: status === 'won' };
    }
  };
}
