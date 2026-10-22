/**
 * 滑动数字拼图（15-puzzle）
 * - 4×4 棋盘，1..15 数字 + 空格，目标按序排列。
 * - 洗牌时做合法反向移动，避免"奇偶不可解"陷阱。
 * - 步数计时 + 错位提示（小红点标偏离正确位置的格）。
 */

const SIZE = 4;
const TILES = SIZE * SIZE - 1; // 15
const GOAL = (() => {
  const g = [];
  let n = 1;
  for (let r = 0; r < SIZE; r += 1) {
    const row = [];
    for (let c = 0; c < SIZE; c += 1) {
      row.push(r === SIZE - 1 && c === SIZE - 1 ? 0 : n);
      if (!(r === SIZE - 1 && c === SIZE - 1)) n += 1;
    }
    g.push(row);
  }
  return g;
})();

function createBoard() {
  return GOAL.map((row) => row.slice());
}

function find(board, value) {
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[r][c] === value) return { r, c };
    }
  }
  return null;
}

function shuffle() {
  const b = createBoard();
  let blank = { r: SIZE - 1, c: SIZE - 1 };
  let last = null;
  for (let i = 0; i < 250; i += 1) {
    const moves = [];
    if (blank.r > 0) moves.push({ dr: -1, dc: 0 });
    if (blank.r < SIZE - 1) moves.push({ dr: 1, dc: 0 });
    if (blank.c > 0) moves.push({ dr: 0, dc: -1 });
    if (blank.c < SIZE - 1) moves.push({ dr: 0, dc: 1 });
    // 排除"立即回头"的走法（过滤而非重试；角落时同号走法会令重试永不停止）
    let candidates = moves;
    if (last) {
      const filtered = moves.filter((m) => m.dr + m.dc + (last.dr + last.dc) !== 0);
      if (filtered.length) candidates = filtered;
    }
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    const nextR = blank.r + pick.dr;
    const nextC = blank.c + pick.dc;
    b[blank.r][blank.c] = b[nextR][nextC];
    b[nextR][nextC] = 0;
    last = pick;
    blank = { r: nextR, c: nextC };
  }
  return b;
}

function canMove(board, r, c) {
  const blank = find(board, 0);
  if (!blank) return false;
  if (Math.abs(blank.r - r) + Math.abs(blank.c - c) !== 1) return false;
  return true;
}

function moveTile(board, r, c) {
  if (!canMove(board, r, c)) return false;
  const blank = find(board, 0);
  board[blank.r][blank.c] = board[r][c];
  board[r][c] = 0;
  return true;
}

function isSolved(board) {
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[r][c] !== GOAL[r][c]) return false;
    }
  }
  return true;
}

function misplacedCount(board) {
  let n = 0;
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const v = board[r][c];
      if (v !== 0 && v !== GOAL[r][c]) n += 1;
    }
  }
  return n;
}

export function createPuzzle15Game(root) {
  root.innerHTML = `
    <section class="panel p15-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">步数</span>
          <strong data-role="moves">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">错位</span>
          <strong data-role="misplaced">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">用时</span>
          <strong data-role="time">00:00</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="new" type="button">打乱重来</button>
        <button data-action="restart" type="button">回到初始</button>
      </div>

      <div class="p15-board" data-role="board"></div>

      <p class="help" data-role="message">点选与空格相邻的方块即可滑入空格，红点表示未归位。全部归位即通关。</p>
    </section>
  `;

  const movesEl = root.querySelector('[data-role="moves"]');
  const misplacedEl = root.querySelector('[data-role="misplaced"]');
  const timeEl = root.querySelector('[data-role="time"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const boardEl = root.querySelector('[data-role="board"]');
  const messageEl = root.querySelector('[data-role="message"]');

  let board = createBoard();
  let initialBoard = createBoard();
  let moves = 0;
  let startTime = 0;
  let timerId = 0;
  let solved = false;

  function formatTime(ms) {
    const total = Math.floor(ms / 1000);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  function render() {
    const cells = [];
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const v = board[r][c];
        if (v === 0) {
          cells.push('<div class="p15-cell blank"></div>');
        } else {
          const goalPos = find(GOAL, v);
          const isCorrect = goalPos && goalPos.r === r && goalPos.c === c;
          cells.push(`<button type="button" class="p15-cell tile ${isCorrect ? 'correct' : 'misplaced'}" data-r="${r}" data-c="${c}">${v}</button>`);
        }
      }
    }
    boardEl.innerHTML = cells.join('');
    movesEl.textContent = String(moves);
    misplacedEl.textContent = String(misplacedCount(board));
    if (timerId) timeEl.textContent = formatTime(performance.now() - startTime);
    if (solved) {
      statusEl.textContent = '通关！';
      document.body.dataset.status = 'gameover';
    } else {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }
  }

  function onCellClick(event) {
    if (solved) return;
    const cell = event.target.closest('.p15-cell.tile');
    if (!(cell instanceof HTMLElement)) return;
    const r = Number(cell.dataset.r);
    const c = Number(cell.dataset.c);
    if (moveTile(board, r, c)) {
      moves += 1;
      if (isSolved(board)) {
        solved = true;
        if (timerId) clearInterval(timerId);
        messageEl.textContent = `🎉 通关！用 ${moves} 步`;
      }
      render();
    }
  }

  function newGame() {
    board = shuffle();
    initialBoard = board.map((row) => row.slice());
    moves = 0;
    solved = false;
    startTime = performance.now();
    if (timerId) clearInterval(timerId);
    timerId = window.setInterval(render, 1000);
    messageEl.textContent = '已打乱，开动！';
    render();
  }

  function restartGame() {
    board = initialBoard.map((row) => row.slice());
    moves = 0;
    solved = false;
    startTime = performance.now();
    messageEl.textContent = '已重置到打乱后状态';
    render();
  }

  boardEl.addEventListener('click', onCellClick);
  root.querySelector('[data-action="new"]').addEventListener('click', newGame);
  root.querySelector('[data-action="restart"]').addEventListener('click', restartGame);

  newGame();

  return {
    destroy() {
      if (timerId) clearInterval(timerId);
      boardEl.removeEventListener('click', onCellClick);
      root.querySelector('[data-action="new"]')?.removeEventListener('click', newGame);
      root.querySelector('[data-action="restart"]')?.removeEventListener('click', restartGame);
      root.innerHTML = '';
    },
    resize() {}
  };
}
