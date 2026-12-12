/**
 * 中国象棋 — 人机对战
 * - 完整规则：蹩马腿、塞象眼、炮翻山、兵过河横走、九宫限制、白脸将（双王照面）判定。
 * - AI：alpha-beta 剪枝（入门=贪心吃子，进阶=看 3 步），走子/还原 + 定向将军检测保证速度。
 * - 操作：点选棋子（自动显示合法落点）→ 点落点走子；支持悔棋（一次撤销一对着法）。
 */

const COLS = 9;
const ROWS = 10;

const RED = 'red';
const BLACK = 'black';

const PIECE_CHARS = {
  red: { K: '帥', A: '仕', B: '相', N: '馬', R: '車', C: '炮', P: '兵' },
  black: { K: '將', A: '士', B: '象', N: '馬', R: '車', C: '砲', P: '卒' }
};

const VALUES = { K: 10000, R: 90, C: 45, N: 40, B: 20, A: 20, P: 10 };

const other = (side) => (side === RED ? BLACK : RED);

function inBoard(x, y) {
  return x >= 0 && x < COLS && y >= 0 && y < ROWS;
}

function inPalace(x, y, side) {
  if (x < 3 || x > 5) return false;
  return side === RED ? y >= 7 : y <= 2;
}

function ownSide(y, side) {
  return side === RED ? y >= 5 : y <= 4;
}

function createBoard() {
  const board = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  const backRank = ['R', 'N', 'B', 'A', 'K', 'A', 'B', 'N', 'R'];
  backRank.forEach((t, x) => {
    board[0][x] = { t, s: BLACK };
    board[9][x] = { t, s: RED };
  });
  board[2][1] = { t: 'C', s: BLACK };
  board[2][7] = { t: 'C', s: BLACK };
  board[7][1] = { t: 'C', s: RED };
  board[7][7] = { t: 'C', s: RED };
  [0, 2, 4, 6, 8].forEach((x) => {
    board[3][x] = { t: 'P', s: BLACK };
    board[6][x] = { t: 'P', s: RED };
  });
  return board;
}

function findKing(board, side) {
  const range = side === RED ? [7, 8, 9] : [0, 1, 2];
  for (const y of range) {
    for (let x = 3; x <= 5; x += 1) {
      const p = board[y][x];
      if (p && p.s === side && p.t === 'K') return { x, y };
    }
  }
  return null;
}

/** 某格棋子能到达的格子（伪合法，不含送将过滤） */
function pseudoMovesFrom(board, x, y) {
  const piece = board[y][x];
  if (!piece) return [];
  const { t, s } = piece;
  const moves = [];
  const push = (tx, ty) => {
    if (!inBoard(tx, ty)) return;
    const target = board[ty][tx];
    if (target && target.s === s) return;
    moves.push({ fx: x, fy: y, tx, ty });
  };

  if (t === 'K') {
    [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(([dx, dy]) => {
      if (inPalace(x + dx, y + dy, s)) push(x + dx, y + dy);
    });
  } else if (t === 'A') {
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([dx, dy]) => {
      if (inPalace(x + dx, y + dy, s)) push(x + dx, y + dy);
    });
  } else if (t === 'B') {
    [[2, 2], [2, -2], [-2, 2], [-2, -2]].forEach(([dx, dy]) => {
      const tx = x + dx;
      const ty = y + dy;
      if (!inBoard(tx, ty) || !ownSide(ty, s)) return;
      if (board[y + dy / 2][x + dx / 2]) return; // 塞象眼
      push(tx, ty);
    });
  } else if (t === 'N') {
    const legs = [
      { dx: 2, dy: 1, lx: 1, ly: 0 },
      { dx: 2, dy: -1, lx: 1, ly: 0 },
      { dx: -2, dy: 1, lx: -1, ly: 0 },
      { dx: -2, dy: -1, lx: -1, ly: 0 },
      { dx: 1, dy: 2, lx: 0, ly: 1 },
      { dx: -1, dy: 2, lx: 0, ly: 1 },
      { dx: 1, dy: -2, lx: 0, ly: -1 },
      { dx: -1, dy: -2, lx: 0, ly: -1 }
    ];
    legs.forEach(({ dx, dy, lx, ly }) => {
      if (!inBoard(x + lx, y + ly)) return;
      if (board[y + ly][x + lx]) return; // 蹩马腿
      push(x + dx, y + dy);
    });
  } else if (t === 'R') {
    [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(([dx, dy]) => {
      let tx = x + dx;
      let ty = y + dy;
      while (inBoard(tx, ty)) {
        const target = board[ty][tx];
        if (!target) {
          moves.push({ fx: x, fy: y, tx, ty });
        } else {
          if (target.s !== s) moves.push({ fx: x, fy: y, tx, ty });
          break;
        }
        tx += dx;
        ty += dy;
      }
    });
  } else if (t === 'C') {
    [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(([dx, dy]) => {
      let tx = x + dx;
      let ty = y + dy;
      let jumped = false;
      while (inBoard(tx, ty)) {
        const target = board[ty][tx];
        if (!jumped) {
          if (!target) moves.push({ fx: x, fy: y, tx, ty });
          else jumped = true;
        } else if (target) {
          if (target.s !== s) moves.push({ fx: x, fy: y, tx, ty });
          break;
        }
        tx += dx;
        ty += dy;
      }
    });
  } else if (t === 'P') {
    const forward = s === RED ? -1 : 1;
    push(x, y + forward);
    if (!ownSide(y, s)) {
      push(x + 1, y);
      push(x - 1, y);
    }
  }

  return moves;
}

/** side 的王是否被攻击（含双王对脸）。定向扫描，无数组分配。 */
function isInCheck(board, side) {
  const king = findKing(board, side);
  if (!king) return true;
  const enemy = other(side);
  const { x, y } = king;

  // 敌方兵/卒
  const pawnFrontY = side === RED ? y - 1 : y + 1; // 敌兵推进方向朝我方王
  const pawnSideOk = side === RED
    ? (px, py) => py >= 5 // 黑卒过河（在我方半场）才能横击
    : (px, py) => py <= 4;
  if (inBoard(x, pawnFrontY)) {
    const p = board[pawnFrontY][x];
    if (p && p.s === enemy && p.t === 'P') return true;
  }
  for (const dx of [-1, 1]) {
    if (!inBoard(x + dx, y)) continue;
    const p = board[y][x + dx];
    if (p && p.s === enemy && p.t === 'P' && pawnSideOk(x + dx, y)) return true;
  }

  // 敌方马（蹩马腿检查）
  for (const [dx, dy] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) {
    const hx = x + dx;
    const hy = y + dy;
    if (!inBoard(hx, hy)) continue;
    const p = board[hy][hx];
    if (!p || p.s !== enemy || p.t !== 'N') continue;
    // 马腿在马与王之间靠马一侧
    const lx = hx + (Math.abs(dx) === 2 ? -Math.sign(dx) : 0);
    const ly = hy + (Math.abs(dy) === 2 ? -Math.sign(dy) : 0);
    if (!board[ly][lx]) return true;
  }

  // 滑行线：车（第一子）、炮（隔一子）、敌王照面（纵向第一子）
  for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    let tx = x + dx;
    let ty = y + dy;
    let met = 0;
    while (inBoard(tx, ty)) {
      const p = board[ty][tx];
      if (p) {
        met += 1;
        if (met === 1) {
          if (p.s === enemy && p.t === 'R') return true;
          if (p.s === enemy && p.t === 'K' && dy !== 0) return true; // 白脸将
        } else {
          if (p.s === enemy && p.t === 'C') return true;
          break;
        }
      }
      tx += dx;
      ty += dy;
    }
  }

  return false;
}

/** 在原棋盘上走子 / 还原（避免克隆） */
function makeMoveOn(board, move) {
  const captured = board[move.ty][move.tx];
  board[move.ty][move.tx] = board[move.fy][move.fx];
  board[move.fy][move.fx] = null;
  return captured;
}

function unmakeMoveOn(board, move, captured) {
  board[move.fy][move.fx] = board[move.ty][move.tx];
  board[move.ty][move.tx] = captured || null;
}

function legalMoves(board, side) {
  const result = [];
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      const p = board[y][x];
      if (!p || p.s !== side) continue;
      const pseudo = pseudoMovesFrom(board, x, y);
      for (const move of pseudo) {
        const captured = makeMoveOn(board, move);
        if (!isInCheck(board, side)) {
          result.push(move);
        }
        unmakeMoveOn(board, move, captured);
      }
    }
  }
  return result;
}

function evaluateBoard(board) {
  let score = 0;
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      const p = board[y][x];
      if (!p) continue;
      let value = VALUES[p.t];
      if (p.t === 'P' && !ownSide(y, p.s)) value += 10; // 过河兵
      if (p.t === 'P' && x === 4) value += 2;
      score += p.s === BLACK ? value : -value;
    }
  }
  return score; // 黑方视角
}

function orderMoves(board, moves) {
  return moves
    .map((move) => {
      const target = board[move.ty][move.tx];
      return { move, score: target ? VALUES[target.t] : 0 };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.move);
}

function search(board, depth, alpha, beta, sideToMove) {
  if (depth === 0) {
    return evaluateBoard(board);
  }

  const moves = orderMoves(board, legalMoves(board, sideToMove));
  if (moves.length === 0) {
    return sideToMove === BLACK ? -99999 + depth : 99999 - depth;
  }

  if (sideToMove === BLACK) {
    let best = -Infinity;
    for (const move of moves) {
      const captured = makeMoveOn(board, move);
      const score = search(board, depth - 1, alpha, beta, RED);
      unmakeMoveOn(board, move, captured);
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (beta <= alpha) break;
    }
    return best;
  }

  let best = Infinity;
  for (const move of moves) {
    const captured = makeMoveOn(board, move);
    const score = search(board, depth - 1, alpha, beta, BLACK);
    unmakeMoveOn(board, move, captured);
    if (score < best) best = score;
    if (score < beta) beta = score;
    if (beta <= alpha) break;
  }
  return best;
}

function chooseAiMove(board, difficulty) {
  const moves = orderMoves(board, legalMoves(board, BLACK));
  if (moves.length === 0) return null;

  if (difficulty === 'easy') {
    const scored = moves.map((move) => {
      const target = board[move.ty][move.tx];
      const captured = makeMoveOn(board, move);
      const unsafe = isInCheck(board, BLACK);
      unmakeMoveOn(board, move, captured);
      return { move, score: (target ? VALUES[target.t] : 0) - (unsafe ? 30 : 0) + Math.random() * 8 };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0].move;
  }

  const depth = difficulty === 'hard' ? 3 : 2;
  const candidates = difficulty === 'hard' ? moves.slice(0, 18) : moves;
  let bestScore = -Infinity;
  let bestMoves = [];
  for (const move of candidates) {
    const captured = makeMoveOn(board, move);
    const score = search(board, depth, -Infinity, Infinity, RED);
    unmakeMoveOn(board, move, captured);
    if (score > bestScore + 0.001) {
      bestScore = score;
      bestMoves = [move];
    } else if (Math.abs(score - bestScore) < 0.001) {
      bestMoves.push(move);
    }
  }
  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

export function createXiangqiGame(root) {
  root.innerHTML = `
    <section class="panel xiangqi-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">回合</span>
          <strong data-role="turn">红方</strong>
        </div>
        <div class="stat-card">
          <span class="label">吃子</span>
          <strong data-role="capture">—</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <div class="difficulty-chips" data-role="difficulty" role="radiogroup" aria-label="AI 棋力">
          <button type="button" role="radio" aria-checked="false" class="difficulty-chip" data-ai="easy">入门 AI</button>
          <button type="button" role="radio" aria-checked="true" class="difficulty-chip active" data-ai="normal">进阶 AI</button>
          <button type="button" role="radio" aria-checked="false" class="difficulty-chip" data-ai="hard">大师 AI</button>
        </div>
        <span class="actions-spacer"></span>
        <button data-action="undo" type="button">悔棋</button>
        <button data-action="restart" type="button">重新开局</button>
      </div>

      <div class="board-area xiangqi-area">
        <div class="xiangqi-board" data-role="board"></div>
      </div>

      <p class="help">红方先行：点选己方棋子（绿点为合法落位，红圈为可吃子），再点目标位置走子。将死或困毙对方即获胜。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const turnEl = root.querySelector('[data-role="turn"]');
  const captureEl = root.querySelector('[data-role="capture"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const difficultyEl = root.querySelector('[data-role="difficulty"]');
  const undoButton = root.querySelector('[data-action="undo"]');
  const restartButton = root.querySelector('[data-action="restart"]');

  let board = createBoard();
  let turn = RED;
  let selected = null;
  let legalForSelected = [];
  let history = [];
  let gameOver = false;
  let aiThinking = false;
  let difficulty = (() => {
    try {
      const saved = localStorage.getItem('lobby:xiangqi-level');
      return ['easy', 'normal', 'hard'].includes(saved) ? saved : 'normal';
    } catch {
      return 'normal';
    }
  })();
  let aiTimerId = 0;
  let lastMove = null;

  function capturedSummary() {
    const captured = history.map((entry) => entry.captured).filter(Boolean);
    if (captured.length === 0) return '—';
    return captured.map((p) => PIECE_CHARS[p.s][p.t]).join(' ');
  }

  function render() {
    boardEl.style.setProperty('--xq-cols', String(COLS));

    const cells = [];
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        const piece = board[y][x];
        const isMoveTarget = legalForSelected.some((m) => m.tx === x && m.ty === y);
        const isCapture = isMoveTarget && Boolean(piece);
        const isSelected = selected && selected.x === x && selected.y === y;
        const isLast = lastMove
          && ((lastMove.fx === x && lastMove.fy === y) || (lastMove.tx === x && lastMove.ty === y));
        const river = y === 4 || y === 5;
        cells.push(`
          <button
            type="button"
            class="xq-cell ${river ? 'river-band' : ''} ${isSelected ? 'selected' : ''} ${isLast ? 'last-move' : ''}"
            data-x="${x}" data-y="${y}"
            aria-label="第${y + 1}行第${x + 1}列${piece ? ' ' + PIECE_CHARS[piece.s][piece.t] : ''}"
          >
            ${piece ? `<span class="xq-piece ${piece.s} ${piece.t === 'K' ? 'king' : ''}">${PIECE_CHARS[piece.s][piece.t]}</span>` : ''}
            ${isMoveTarget ? `<span class="xq-dot ${isCapture ? 'capture' : ''}"></span>` : ''}
          </button>
        `);
      }
    }
    boardEl.innerHTML = cells.join('');

    turnEl.textContent = gameOver ? '对局结束' : turn === RED ? '红方（你）' : '黑方（AI）';
    captureEl.textContent = capturedSummary();
    const check = !gameOver && isInCheck(board, turn);
    if (gameOver) {
      statusEl.textContent = lastMove?.winner === RED ? '红方胜' : '黑方胜';
      document.body.dataset.status = 'gameover';
    } else if (check) {
      statusEl.textContent = turn === RED ? '红方被将军！' : '黑方被将军';
      document.body.dataset.status = 'running';
    } else {
      statusEl.textContent = aiThinking ? 'AI 思考中…' : '进行中';
      document.body.dataset.status = 'running';
    }
    statusEl.classList.toggle('flash', check && !gameOver);
    undoButton.disabled = history.length === 0 || aiThinking;
  }

  function checkGameEnd() {
    if (legalMoves(board, turn).length === 0) {
      gameOver = true;
      lastMove = { ...(lastMove || {}), winner: turn === RED ? BLACK : RED };
      render();
      return true;
    }
    return false;
  }

  function makeMove(move) {
    const captured = board[move.ty][move.tx];
    history.push({ move, captured });
    makeMoveOn(board, move);
    lastMove = move;
    selected = null;
    legalForSelected = [];
    turn = other(turn);
    render();

    if (captured && captured.t === 'K') {
      gameOver = true;
      lastMove = { ...move, winner: other(captured.s) };
      render();
      return true;
    }
    if (checkGameEnd()) return true;
    return false;
  }

  function scheduleAi() {
    if (gameOver || turn !== BLACK) return;
    aiThinking = true;
    render();
    aiTimerId = window.setTimeout(() => {
      aiTimerId = 0;
      aiThinking = false;
      if (gameOver || turn !== BLACK) {
        render();
        return;
      }
      const move = chooseAiMove(board, difficulty);
      if (!move) {
        gameOver = true;
        lastMove = { ...(lastMove || {}), winner: RED };
        render();
        return;
      }
      makeMove(move);
    }, 260);
  }

  function onBoardClick(event) {
    if (gameOver || aiThinking || turn !== RED) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    const cell = target?.closest('.xq-cell');
    if (!(cell instanceof HTMLElement)) return;
    const x = Number(cell.dataset.x);
    const y = Number(cell.dataset.y);

    const chosen = legalForSelected.find((m) => m.tx === x && m.ty === y);
    if (chosen) {
      makeMove(chosen);
      if (!gameOver) scheduleAi();
      return;
    }

    const piece = board[y][x];
    if (piece && piece.s === RED) {
      if (selected && selected.x === x && selected.y === y) {
        selected = null;
        legalForSelected = [];
      } else {
        selected = { x, y };
        legalForSelected = legalMoves(board, RED).filter((m) => m.fx === x && m.fy === y);
      }
      render();
      return;
    }

    if (selected) {
      selected = null;
      legalForSelected = [];
      render();
    }
  }

  function syncDifficultyChips() {
    difficultyEl.querySelectorAll('.difficulty-chip').forEach((el) => {
      if (!(el instanceof HTMLElement)) return;
      const active = el.dataset.ai === difficulty;
      el.classList.toggle('active', active);
      el.setAttribute('aria-checked', String(active));
    });
  }

  function onDifficultyClick(event) {
    const chip = event.target.closest('[data-ai]');
    if (!(chip instanceof HTMLElement)) return;
    const next = chip.dataset.ai;
    if (next === difficulty) return;
    difficulty = next;
    try {
      localStorage.setItem('lobby:xiangqi-level', difficulty);
    } catch {
      /* 忽略 */
    }
    syncDifficultyChips();
  }

  function undo() {
    if (aiThinking || history.length === 0) return;
    const steps = turn === RED ? 2 : 1;
    for (let i = 0; i < steps && history.length > 0; i += 1) {
      const entry = history.pop();
      unmakeMoveOn(board, entry.move, entry.captured);
    }
    turn = RED;
    gameOver = false;
    lastMove = history.length ? history[history.length - 1].move : null;
    selected = null;
    legalForSelected = [];
    render();
  }

  function restart() {
    if (aiTimerId) {
      clearTimeout(aiTimerId);
      aiTimerId = 0;
    }
    board = createBoard();
    turn = RED;
    selected = null;
    legalForSelected = [];
    history = [];
    gameOver = false;
    aiThinking = false;
    lastMove = null;
    render();
  }

  function onUndo() {
    undo();
  }

  function onRestart() {
    restart();
  }

  boardEl.addEventListener('click', onBoardClick);
  difficultyEl.addEventListener('click', onDifficultyClick);
  undoButton.addEventListener('click', onUndo);
  restartButton.addEventListener('click', onRestart);

  syncDifficultyChips();
  render();

  return {
    destroy() {
      if (aiTimerId) clearTimeout(aiTimerId);
      boardEl.removeEventListener('click', onBoardClick);
      difficultyEl.removeEventListener('click', onDifficultyClick);
      undoButton.removeEventListener('click', onUndo);
      restartButton.removeEventListener('click', onRestart);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return { won: gameOver && lastMove?.winner === RED, difficulty };
    }
  };
}
