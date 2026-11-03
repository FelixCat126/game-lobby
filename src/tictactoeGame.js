const SIZE = 15;
const CONNECT = 5;

const PLAYERS = {
  sun: { symbol: '●', label: '黑子' },
  moon: { symbol: '○', label: '白子' }
};

function emptyBoard() {
  return Array.from({ length: SIZE }, () => Array(SIZE).fill(''));
}

function winnerOf(board) {
  const dirs = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1]
  ];

  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) {
      const current = board[row][col];
      if (!current) {
        continue;
      }

      for (const [dr, dc] of dirs) {
        let ok = true;
        for (let step = 1; step < CONNECT; step += 1) {
          const nextRow = row + (dr * step);
          const nextCol = col + (dc * step);
          if (
            nextRow < 0
            || nextRow >= SIZE
            || nextCol < 0
            || nextCol >= SIZE
            || board[nextRow][nextCol] !== current
          ) {
            ok = false;
            break;
          }
        }

        if (ok) {
          return current;
        }
      }
    }
  }

  return null;
}

export function createTicTacToeGame(root) {
  root.innerHTML = `
    <section class="panel tictactoe-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">当前</span>
          <strong data-role="turn">${PLAYERS.sun.label}</strong>
        </div>
        <div class="stat-card">
          <span class="label">步数</span>
          <strong data-role="moves">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="reset" type="button">再来一局</button>
      </div>

      <div class="gomoku-wrap">
        <div class="ttt-board ttt-board-gomoku" data-role="board"></div>
      </div>
      <p class="help">标准五子棋棋盘，黑白双方轮流落子，先连成 5 子的一方获胜。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const turnEl = root.querySelector('[data-role="turn"]');
  const movesEl = root.querySelector('[data-role="moves"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const resetButton = root.querySelector('[data-action="reset"]');

  let board = emptyBoard();
  let lastWinner = '';
  let turn = 'sun';
  let moves = 0;
  let lastMove = null;

  function render() {
    boardEl.innerHTML = '';
    const fragment = document.createDocumentFragment();
    const winner = winnerOf(board);

    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'ttt-cell ttt-gomoku-cell';
        cell.dataset.row = String(row);
        cell.dataset.col = String(col);
        if (row === 3 || row === 7 || row === 11) {
          if (col === 3 || col === 7 || col === 11) {
            cell.classList.add('star-point');
          }
        }
        if (board[row][col]) {
          cell.textContent = PLAYERS[board[row][col]].symbol;
          cell.dataset.player = board[row][col];
        }
        if (lastMove && lastMove.row === row && lastMove.col === col) {
          cell.classList.add('last');
        }
        fragment.appendChild(cell);
      }
    }

    boardEl.appendChild(fragment);
    movesEl.textContent = String(moves);
    turnEl.textContent = PLAYERS[turn].label;

    if (winner) {
      lastWinner = winner;
      statusEl.textContent = `${PLAYERS[winner].label}获胜`;
      document.body.dataset.status = 'gameover';
    } else if (moves === SIZE * SIZE) {
      statusEl.textContent = '平局';
      document.body.dataset.status = 'paused';
    } else {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }
  }

  function play(row, col) {
    if (board[row][col] || winnerOf(board) || moves === SIZE * SIZE) {
      return;
    }

    board[row][col] = turn;
    lastMove = { row, col };
    moves += 1;
    if (!winnerOf(board)) {
      turn = turn === 'sun' ? 'moon' : 'sun';
    }
    render();
  }

  function onBoardClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLButtonElement)) {
      return;
    }
    const row = Number(target.dataset.row);
    const col = Number(target.dataset.col);
    if (!Number.isNaN(row) && !Number.isNaN(col)) {
      play(row, col);
    }
  }

  function onReset() {
    board = emptyBoard();
    turn = 'sun';
    moves = 0;
    lastMove = null;
    render();
  }

  boardEl?.addEventListener('click', onBoardClick);
  resetButton?.addEventListener('click', onReset);
  render();

  return {
    destroy() {
      boardEl?.removeEventListener('click', onBoardClick);
      resetButton?.removeEventListener('click', onReset);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return { won: Boolean(lastWinner) };
    }
  };
}
