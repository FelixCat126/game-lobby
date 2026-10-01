const SIZE = 8;
const DIRECTIONS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1]
];

function createBoard() {
  const board = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  board[3][3] = 'white';
  board[3][4] = 'black';
  board[4][3] = 'black';
  board[4][4] = 'white';
  return board;
}

function inBounds(row, col) {
  return row >= 0 && row < SIZE && col >= 0 && col < SIZE;
}

function opponent(player) {
  return player === 'black' ? 'white' : 'black';
}

function getFlips(board, row, col, player) {
  if (!inBounds(row, col) || board[row][col]) {
    return [];
  }

  const flips = [];
  for (const [dy, dx] of DIRECTIONS) {
    const line = [];
    let nextRow = row + dy;
    let nextCol = col + dx;

    while (inBounds(nextRow, nextCol) && board[nextRow][nextCol] === opponent(player)) {
      line.push([nextRow, nextCol]);
      nextRow += dy;
      nextCol += dx;
    }

    if (line.length > 0 && inBounds(nextRow, nextCol) && board[nextRow][nextCol] === player) {
      flips.push(...line);
    }
  }

  return flips;
}

function getValidMoves(board, player) {
  const moves = [];
  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) {
      const flips = getFlips(board, row, col, player);
      if (flips.length > 0) {
        moves.push({ row, col, flips });
      }
    }
  }
  return moves;
}

function countPieces(board) {
  let black = 0;
  let white = 0;
  for (const row of board) {
    for (const cell of row) {
      if (cell === 'black') black += 1;
      if (cell === 'white') white += 1;
    }
  }
  return { black, white };
}

export function createReversiGame(root) {
  root.innerHTML = `
    <section class="panel reversi-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">黑子</span>
          <strong data-role="black-count">2</strong>
        </div>
        <div class="stat-card">
          <span class="label">白子</span>
          <strong data-role="white-count">2</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">黑方回合</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="reset" type="button">重新开局</button>
      </div>

      <div class="reversi-board" data-role="board"></div>

      <p class="help">本地双人对战。落子后会自动翻转被夹住的对方棋子；无合法步时会自动跳过。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const blackCountEl = root.querySelector('[data-role="black-count"]');
  const whiteCountEl = root.querySelector('[data-role="white-count"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const resetButton = root.querySelector('[data-action="reset"]');

  let board = createBoard();
  let current = 'black';
  let validMoves = getValidMoves(board, current);
  let ended = false;

  function refreshTurn() {
    validMoves = getValidMoves(board, current);
    const otherMoves = getValidMoves(board, opponent(current));

    if (validMoves.length === 0 && otherMoves.length === 0) {
      ended = true;
      const { black, white } = countPieces(board);
      if (black > white) {
        statusEl.textContent = '黑方获胜';
      } else if (white > black) {
        statusEl.textContent = '白方获胜';
      } else {
        statusEl.textContent = '平局';
      }
      document.body.dataset.status = 'gameover';
      return;
    }

    if (validMoves.length === 0) {
      current = opponent(current);
      validMoves = getValidMoves(board, current);
      statusEl.textContent = current === 'black' ? '黑方回合（白方无步）' : '白方回合（黑方无步）';
    } else {
      statusEl.textContent = current === 'black' ? '黑方回合' : '白方回合';
    }
    document.body.dataset.status = 'running';
  }

  function render() {
    const counts = countPieces(board);
    blackCountEl.textContent = String(counts.black);
    whiteCountEl.textContent = String(counts.white);

    const moveMap = new Set(validMoves.map((move) => `${move.row},${move.col}`));
    boardEl.innerHTML = board.map((row, rowIndex) => row.map((cell, colIndex) => `
      <button class="reversi-cell ${moveMap.has(`${rowIndex},${colIndex}`) ? 'hint' : ''}" type="button" data-row="${rowIndex}" data-col="${colIndex}">
        ${cell ? `<span class="reversi-piece ${cell}"></span>` : ''}
      </button>
    `).join('')).join('');
  }

  function resetGame() {
    board = createBoard();
    current = 'black';
    ended = false;
    refreshTurn();
    render();
  }

  function play(row, col) {
    if (ended) {
      return;
    }
    const flips = getFlips(board, row, col, current);
    if (flips.length === 0) {
      return;
    }
    board[row][col] = current;
    flips.forEach(([flipRow, flipCol]) => {
      board[flipRow][flipCol] = current;
    });
    current = opponent(current);
    refreshTurn();
    render();
  }

  function onBoardClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    const cell = target.closest('.reversi-cell');
    if (!(cell instanceof HTMLButtonElement)) {
      return;
    }
    const row = Number(cell.dataset.row);
    const col = Number(cell.dataset.col);
    if (!Number.isNaN(row) && !Number.isNaN(col)) {
      play(row, col);
    }
  }

  function onReset() {
    resetGame();
  }

  boardEl?.addEventListener('click', onBoardClick);
  resetButton?.addEventListener('click', onReset);
  resetGame();

  return {
    destroy() {
      boardEl?.removeEventListener('click', onBoardClick);
      resetButton?.removeEventListener('click', onReset);
      root.innerHTML = '';
    },
    resize() {}
  };
}
