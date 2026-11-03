/**
 * 西洋跳棋（Checkers / Draughts）
 * - 8×8 国际跳棋：深色格有效，12+12 棋子。
 * - 普通棋子沿对角线向前 1 格斜走；吃子时跳过 1 格；**强制连吃**（必须吃时不允许跳过）。
 * - 到底线升王（"王"棋子可前后斜走任意格）。
 * - AI：贪心 + 优先多吃子。
 */

const SIZE = 8;
const PLAYER = { BLACK: 0, WHITE: 1 };

const PIECE = {
  MAN: 0,
  KING: 1
};

function createBoard() {
  const board = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  for (let y = 0; y < 3; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      if ((x + y) % 2 === 1) {
        board[y][x] = { side: PLAYER.WHITE, kind: PIECE.MAN, id: `b-${y}-${x}` };
      }
    }
  }
  for (let y = 5; y < 8; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      if ((x + y) % 2 === 1) {
        board[y][x] = { side: PLAYER.BLACK, kind: PIECE.MAN, id: `w-${y}-${x}` };
      }
    }
  }
  return board;
}

function inside(x, y) {
  return x >= 0 && x < SIZE && y >= 0 && y < SIZE;
}

function dark(x, y) {
  return inside(x, y) && (x + y) % 2 === 1;
}

function slideDeltas(side) {
  // 普通向前 1 格斜走；国王 4 方向
  if (side === undefined) {
    return [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  }
  if (side === PLAYER.WHITE) return [[-1, -1], [-1, 1]]; // 白子（屏幕下端）向上
  return [[1, -1], [1, 1]]; // 黑子（屏幕上端）向下
}

/** 单步（不走子）走法：普通 / 国王 */
function listStepMoves(board, x, y) {
  const piece = board[y][x];
  if (!piece) return [];
  const deltas = piece.kind === PIECE.KING
    ? [[-1, -1], [-1, 1], [1, -1], [1, 1]]
    : slideDeltas(piece.side);
  const out = [];
  for (const [dx, dy] of deltas) {
    if (dark(x + dx, y + dy) && !board[y + dy][x + dx]) {
      out.push({ from: { x, y }, to: { x: x + dx, y: y + dy } });
    }
  }
  return out;
}

/** 单步吃子走法（跳过 1 格） */
function listJumpMoves(board, x, y) {
  const piece = board[y][x];
  if (!piece) return [];
  const deltas = piece.kind === PIECE.KING
    ? [[-1, -1], [-1, 1], [1, -1], [1, 1]]
    : slideDeltas(piece.side);
  const out = [];
  for (const [dx, dy] of deltas) {
    const mx = x + dx;
    const my = y + dy;
    const lx = x + dx * 2;
    const ly = y + dy * 2;
    if (!dark(lx, ly)) continue;
    const mid = board[my][mx];
    if (mid && mid.side !== piece.side && !board[ly][lx]) {
      out.push({ from: { x, y }, to: { x: lx, y: ly }, capture: { x: mx, y: my } });
    }
  }
  return out;
}

function applyMove(board, move) {
  const next = board.map((row) => row.slice());
  const piece = next[move.from.y][move.from.x];
  next[move.to.y][move.to.x] = piece;
  next[move.from.y][move.from.x] = null;
  if (move.capture) {
    next[move.capture.y][move.capture.x] = null;
  }
  // 升王
  if (piece.kind === PIECE.MAN) {
    if ((piece.side === PLAYER.WHITE && move.to.y === 0) ||
        (piece.side === PLAYER.BLACK && move.to.y === SIZE - 1)) {
      next[move.to.y][move.to.x] = { ...piece, kind: PIECE.KING };
    }
  }
  return next;
}

function listAllMoves(board, side) {
  const jumps = [];
  const steps = [];
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const p = board[y][x];
      if (!p || p.side !== side) continue;
      jumps.push(...listJumpMoves(board, x, y));
      steps.push(...listStepMoves(board, x, y));
    }
  }
  return jumps.length > 0 ? jumps : steps;
}

function countPieces(board, side) {
  let n = 0;
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const p = board[y][x];
      if (p && p.side === side) n += 1;
    }
  }
  return n;
}

function isGameOver(board) {
  return countPieces(board, PLAYER.BLACK) === 0 || countPieces(board, PLAYER.WHITE) === 0
    || listAllMoves(board, PLAYER.BLACK).length === 0 && listAllMoves(board, PLAYER.WHITE).length === 0;
}

function winner(board) {
  const b = countPieces(board, PLAYER.BLACK);
  const w = countPieces(board, PLAYER.WHITE);
  if (b === 0 && w === 0) return -1;
  if (b === 0) return PLAYER.WHITE;
  if (w === 0) return PLAYER.BLACK;
  return -1;
}

function aiMove(board, side) {
  const all = listAllMoves(board, side);
  if (all.length === 0) return null;
  // 贪心：按吃子数排序
  all.sort((a, b) => {
    const sa = a.capture ? 1 : 0;
    const sb = b.capture ? 1 : 0;
    return sb - sa;
  });
  return all[0];
}

export function createCheckersGame(root) {
  root.innerHTML = `
    <section class="panel checkers-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">黑方（你）</span>
          <strong data-role="black">12</strong>
        </div>
        <div class="stat-card">
          <span class="label">白方（AI）</span>
          <strong data-role="white">12</strong>
        </div>
        <div class="stat-card">
          <span class="label">回合</span>
          <strong data-role="turn">黑方</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="restart" type="button">重新开局</button>
      </div>

      <div class="ck-board" data-role="board"></div>

      <p class="help">吃子时必须连吃（直到不能再吃为止）。棋子到底线变王（可前后斜走）。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const blackEl = root.querySelector('[data-role="black"]');
  const whiteEl = root.querySelector('[data-role="white"]');
  const turnEl = root.querySelector('[data-role="turn"]');
  const statusEl = root.querySelector('[data-role="status"]');

  let board = createBoard();
  let turn = PLAYER.BLACK;
  let selected = null;
  let legalMoves = [];
  let gameOver = false;

  function render() {
    blackEl.textContent = String(countPieces(board, PLAYER.BLACK));
    whiteEl.textContent = String(countPieces(board, PLAYER.WHITE));
    turnEl.textContent = turn === PLAYER.BLACK ? '黑方' : '白方';
    statusEl.textContent = gameOver ? '终局' : (turn === PLAYER.BLACK ? '你的回合' : 'AI 回合');

    const cells = [];
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const isDark = dark(x, y);
        const piece = board[y][x];
        const isSelected = selected && selected.x === x && selected.y === y;
        const isMoveTarget = legalMoves.some((m) => m.to.x === x && m.to.y === y);
        const isCaptureTarget = legalMoves.some((m) => m.to.x === x && m.to.y === y && m.capture);
        const classes = ['ck-cell'];
        if (isDark) classes.push('dark');
        else classes.push('light');
        if (isSelected) classes.push('selected');
        if (isCaptureTarget) classes.push('capture-target');
        else if (isMoveTarget) classes.push('move-target');
        cells.push(`
          <button
            type="button"
            class="${classes.join(' ')}"
            data-x="${x}" data-y="${y}"
            ${piece ? '' : 'disabled'}
            aria-label="第${y + 1}行第${x + 1}列${piece ? ' ' + (piece.kind === PIECE.KING ? '王' : '兵') : ''}"}
          >
            ${piece ? `
              <span class="ck-piece ${piece.side === PLAYER.BLACK ? 'black' : 'white'} ${piece.kind === PIECE.KING ? 'king' : ''}" data-piece-id="${piece.id}">
                ${piece.kind === PIECE.KING ? '王' : ''}
              </span>
            ` : ''}
          </button>
        `);
      }
    }
    boardEl.innerHTML = cells.join('');
  }

  function onBoardClick(event) {
    if (gameOver || turn !== PLAYER.BLACK) return;
    const cell = event.target.closest('.ck-cell');
    if (!(cell instanceof HTMLElement)) return;
    const x = Number(cell.dataset.x);
    const y = Number(cell.dataset.y);
    if (Number.isNaN(x) || Number.isNaN(y)) return;

    // 点选棋子
    const piece = board[y][x];
    if (piece && piece.side === PLAYER.BLACK) {
      if (selected && legalMoves.length > 0) {
        // 强制连吃中：只允许走当前 legalMoves 目标
        return;
      }
      const moves = listAllMoves(board, PLAYER.BLACK).filter((m) => m.from.x === x && m.from.y === y);
      if (moves.length > 0) {
        selected = { x, y };
        legalMoves = moves;
        render();
        return;
      }
    }

    // 点目标
    if (selected) {
      const move = legalMoves.find((m) => m.to.x === x && m.to.y === y);
      if (move) {
        doMove(move);
        return;
      }
    }
    selected = null;
    legalMoves = [];
    render();
  }

  function doMove(move) {
    const captures = move.capture ? [move.capture] : [];
    board = applyMove(board, move);
    // 强制连吃：刚跳过的棋子若还能吃则继续
    if (move.capture) {
      const x = move.to.x;
      const y = move.to.y;
      const moreJumps = listJumpMoves(board, x, y);
      if (moreJumps.length > 0) {
        selected = { x, y };
        legalMoves = moreJumps;
        render();
        if (turn === PLAYER.BLACK) {
          messageEl.textContent = '继续吃子！';
        } else {
          // AI 连吃未完：继续调度，否则轮次卡死
          window.setTimeout(() => {
            const jump = listJumpMoves(board, move.to.x, move.to.y)[0];
            if (jump && turn === PLAYER.WHITE) doMove(jump);
          }, 600);
        }
        return;
      }
    }
    void captures;
    nextTurn();
  }

  function nextTurn() {
    selected = null;
    legalMoves = [];
    turn = turn === PLAYER.BLACK ? PLAYER.WHITE : PLAYER.BLACK;
    if (isGameOver(board)) {
      gameOver = true;
      const w = winner(board);
      if (w === PLAYER.BLACK) {
        statusEl.textContent = '黑方胜';
        statusEl.textContent = '黑方胜！';
      } else if (w === PLAYER.WHITE) {
        statusEl.textContent = '白方胜！';
      } else {
        statusEl.textContent = '和棋';
      }
      document.body.dataset.status = 'gameover';
      render();
      return;
    }
    render();
    if (turn === PLAYER.WHITE) {
      aiTimerId = window.setTimeout(() => {
        aiTimerId = 0;
        const move = aiMove(board, PLAYER.WHITE);
        if (move) doMove(move);
      }, 600);
    }
  }

  function onRestart() {
    if (aiTimerId) clearTimeout(aiTimerId);
    aiTimerId = 0;
    board = createBoard();
    turn = PLAYER.BLACK;
    selected = null;
    legalMoves = [];
    gameOver = false;
    document.body.dataset.status = 'running';
    render();
  }

  // 补充缺失变量（移上来修个小遗漏）
  let aiTimerId = 0;
  let messageEl = null;
  messageEl = root.querySelector('.help');
  if (!messageEl) {
    messageEl = document.createElement('p');
    root.appendChild(messageEl);
  }

  boardEl.addEventListener('click', onBoardClick);
  root.querySelector('[data-action="restart"]').addEventListener('click', onRestart);
  render();

  return {
    destroy() {
      boardEl.removeEventListener('click', onBoardClick);
      root.querySelector('[data-action="restart"]')?.removeEventListener('click', onRestart);
      if (aiTimerId) clearTimeout(aiTimerId);
      root.innerHTML = '';
    },
    resize() {}
  };
}
