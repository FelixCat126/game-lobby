/**
 * 中国象棋共享规则与大师 AI 搜索。
 * 搜索始终在原棋盘的浅拷贝上进行；棋子对象只移动引用，不会被修改。
 */

export const COLS = 9;
export const ROWS = 10;

export const RED = 'red';
export const BLACK = 'black';

export const PIECE_CHARS = {
  red: { K: '帥', A: '仕', B: '相', N: '馬', R: '車', C: '炮', P: '兵' },
  black: { K: '將', A: '士', B: '象', N: '馬', R: '車', C: '砲', P: '卒' }
};

export const VALUES = { K: 10000, R: 90, C: 45, N: 40, B: 20, A: 20, P: 10 };

export const DEFAULT_SEARCH_OPTIONS = Object.freeze({
  timeBudgetMs: 280,
  maxNodes: 160000,
  maxDepth: 8,
  quiescenceDepth: 4
});

export const MATE_SCORE = 100000;
const MATE_THRESHOLD = MATE_SCORE - 1000;
const TT_EXACT = 0;
const TT_LOWER = 1;
const TT_UPPER = 2;
const ABORT_SEARCH = Symbol('abort-xiangqi-search');

export const other = (side) => (side === RED ? BLACK : RED);

export function inBoard(x, y) {
  return x >= 0 && x < COLS && y >= 0 && y < ROWS;
}

export function inPalace(x, y, side) {
  if (x < 3 || x > 5) return false;
  return side === RED ? y >= 7 : y <= 2;
}

export function ownSide(y, side) {
  return side === RED ? y >= 5 : y <= 4;
}

export function createBoard() {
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

export function findKing(board, side) {
  const range = side === RED ? [7, 8, 9] : [0, 1, 2];
  for (const y of range) {
    for (let x = 3; x <= 5; x += 1) {
      const p = board[y][x];
      if (p && p.s === side && p.t === 'K') return { x, y };
    }
  }
  return null;
}

/** 某格棋子能到达的格子（伪合法，不含送将过滤）。 */
export function pseudoMovesFrom(board, x, y) {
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
      if (board[y + dy / 2][x + dx / 2]) return;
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
      if (board[y + ly][x + lx]) return;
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

/** side 的王是否被攻击（含双王对脸）。 */
export function isInCheck(board, side) {
  const king = findKing(board, side);
  if (!king) return true;
  const enemy = other(side);
  const { x, y } = king;

  const pawnFrontY = side === RED ? y - 1 : y + 1;
  const pawnSideOk = side === RED
    ? (px, py) => py >= 5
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

  for (const [dx, dy] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) {
    const hx = x + dx;
    const hy = y + dy;
    if (!inBoard(hx, hy)) continue;
    const p = board[hy][hx];
    if (!p || p.s !== enemy || p.t !== 'N') continue;
    const lx = hx + (Math.abs(dx) === 2 ? -Math.sign(dx) : 0);
    const ly = hy + (Math.abs(dy) === 2 ? -Math.sign(dy) : 0);
    if (!board[ly][lx]) return true;
  }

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
          if (p.s === enemy && p.t === 'K' && dy !== 0) return true;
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

/** 在原棋盘上走子 / 还原。 */
export function makeMoveOn(board, move) {
  const captured = board[move.ty][move.tx];
  board[move.ty][move.tx] = board[move.fy][move.fx];
  board[move.fy][move.fx] = null;
  return captured;
}

export function unmakeMoveOn(board, move, captured) {
  board[move.fy][move.fx] = board[move.ty][move.tx];
  board[move.ty][move.tx] = captured || null;
}

export function legalMoves(board, side) {
  const result = [];
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      const p = board[y][x];
      if (!p || p.s !== side) continue;
      const pseudo = pseudoMovesFrom(board, x, y);
      for (const move of pseudo) {
        const captured = makeMoveOn(board, move);
        if (!isInCheck(board, side)) result.push(move);
        unmakeMoveOn(board, move, captured);
      }
    }
  }
  return result;
}

/** 保留原有子力与过河兵评估，黑方视角。 */
export function evaluateBoard(board) {
  let score = 0;
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      const p = board[y][x];
      if (!p) continue;
      let value = VALUES[p.t];
      if (p.t === 'P' && !ownSide(y, p.s)) value += 10;
      if (p.t === 'P' && x === 4) value += 2;
      score += p.s === BLACK ? value : -value;
    }
  }
  return score;
}

export function boardKey(board, side) {
  let key = side === BLACK ? 'b' : 'r';
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      const p = board[y][x];
      key += p ? (p.s === BLACK ? p.t.toLowerCase() : p.t) : '.';
    }
  }
  return key;
}

const moveKey = (move) => (move.fy * COLS + move.fx) * (COLS * ROWS) + move.ty * COLS + move.tx;
const sameMove = (a, b) => a != null && b != null && moveKey(a) === moveKey(b);

function scoreToTT(score, ply) {
  if (score > MATE_THRESHOLD) return score + ply;
  if (score < -MATE_THRESHOLD) return score - ply;
  return score;
}

function scoreFromTT(score, ply) {
  if (score > MATE_THRESHOLD) return score - ply;
  if (score < -MATE_THRESHOLD) return score + ply;
  return score;
}

function orderMoves(board, moves, context, ply, ttMove) {
  const pvMove = context.pv[ply];
  const killers = context.killers[ply] || [];
  const sideOffset = context.sideAtPly[ply] === RED ? 8100 : 0;
  return moves.map((move, index) => {
    let score = 0;
    if (sameMove(move, ttMove)) score += 1000000000000;
    if (sameMove(move, pvMove)) score += 100000000000;
    const target = board[move.ty][move.tx];
    const attacker = board[move.fy][move.fx];
    if (target) {
      score += 100000000 + VALUES[target.t] * 1000 - VALUES[attacker.t];
    } else if (sameMove(move, killers[0])) {
      score += 20000000;
    } else if (sameMove(move, killers[1])) {
      score += 10000000;
    } else {
      score += Math.min(1000000, context.history[sideOffset + moveKey(move)]);
    }
    return { move, index, score };
  }).sort((a, b) => b.score - a.score || a.index - b.index).map((entry) => entry.move);
}

function recordCutoff(context, board, move, side, depth, ply) {
  if (board[move.ty][move.tx]) return;
  const killers = context.killers[ply] || [];
  if (!sameMove(move, killers[0])) {
    context.killers[ply] = [move, killers[0] || null];
  }
  const index = (side === RED ? 8100 : 0) + moveKey(move);
  context.history[index] = Math.min(1000000, context.history[index] + depth * depth);
}

function enterNode(context) {
  if (context.nodes >= context.maxNodes || context.now() >= context.deadline) {
    context.aborted = true;
    throw ABORT_SEARCH;
  }
  context.nodes += 1;
}

/**
 * 有上限的吃子静态搜索。被将军时不站立裁断，且扩展所有合法应将；
 * 无合法步按象棋规则同时覆盖将死与困毙。
 */
function quiescence(board, side, alpha, beta, ply, remaining, context) {
  enterNode(context);
  context.sideAtPly[ply] = side;
  const inCheck = isInCheck(board, side);
  const moves = legalMoves(board, side);
  if (moves.length === 0) return -MATE_SCORE + ply;

  const standPat = side === BLACK ? evaluateBoard(board) : -evaluateBoard(board);
  if (remaining <= 0) return standPat;

  let best = inCheck ? -Infinity : standPat;
  if (!inCheck) {
    if (best >= beta) return best;
    if (best > alpha) alpha = best;
  }

  const candidates = inCheck ? moves : moves.filter((move) => board[move.ty][move.tx]);
  if (candidates.length === 0) return best;
  const ordered = orderMoves(board, candidates, context, ply, null);
  for (const move of ordered) {
    const captured = makeMoveOn(board, move);
    let score;
    try {
      score = -quiescence(board, other(side), -beta, -alpha, ply + 1, remaining - 1, context);
    } finally {
      unmakeMoveOn(board, move, captured);
    }
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

function negamax(board, side, depth, alpha, beta, ply, context) {
  enterNode(context);
  context.sideAtPly[ply] = side;
  if (depth <= 0) {
    return quiescence(board, side, alpha, beta, ply, context.quiescenceDepth, context);
  }

  const key = boardKey(board, side);
  const originalAlpha = alpha;
  const originalBeta = beta;
  const entry = context.tt.get(key);
  if (entry && entry.depth >= depth) {
    const score = scoreFromTT(entry.score, ply);
    if (entry.flag === TT_EXACT) return score;
    if (entry.flag === TT_LOWER && score > alpha) alpha = score;
    if (entry.flag === TT_UPPER && score < beta) beta = score;
    if (alpha >= beta) return score;
  }

  const moves = legalMoves(board, side);
  if (moves.length === 0) return -MATE_SCORE + ply;
  const ordered = orderMoves(board, moves, context, ply, entry?.bestMove);
  let best = -Infinity;
  let bestMove = null;

  for (const move of ordered) {
    const captured = makeMoveOn(board, move);
    let score;
    try {
      score = -negamax(board, other(side), depth - 1, -beta, -alpha, ply + 1, context);
    } finally {
      unmakeMoveOn(board, move, captured);
    }
    if (score > best) {
      best = score;
      bestMove = move;
    }
    if (score > alpha) alpha = score;
    if (alpha >= beta) {
      recordCutoff(context, board, move, side, depth, ply);
      break;
    }
  }

  const flag = best <= originalAlpha ? TT_UPPER : best >= originalBeta ? TT_LOWER : TT_EXACT;
  context.tt.set(key, {
    depth,
    score: scoreToTT(best, ply),
    flag,
    bestMove
  });
  return best;
}

function extractPv(board, side, tt, maxDepth) {
  const pv = [];
  const played = [];
  try {
    for (let ply = 0; ply < maxDepth; ply += 1) {
      const entry = tt.get(boardKey(board, side));
      if (!entry?.bestMove) break;
      const move = legalMoves(board, side).find((candidate) => sameMove(candidate, entry.bestMove));
      if (!move) break;
      pv.push(move);
      const captured = makeMoveOn(board, move);
      played.push({ move, captured });
      side = other(side);
    }
  } finally {
    for (let i = played.length - 1; i >= 0; i -= 1) {
      unmakeMoveOn(board, played[i].move, played[i].captured);
    }
  }
  return pv;
}

function searchRoot(board, rootSide, depth, rootMoves, context) {
  enterNode(context);
  context.sideAtPly[0] = rootSide;
  const rootKey = boardKey(board, rootSide);
  const rootEntry = context.tt.get(rootKey);
  const ordered = orderMoves(board, rootMoves, context, 0, rootEntry?.bestMove);
  let alpha = -Infinity;
  let bestScore = -Infinity;
  let bestMove = null;

  for (const move of ordered) {
    const captured = makeMoveOn(board, move);
    let score;
    try {
      // alpha 沿根节点逐手继承，递归窗口也完整取负传递。
      score = -negamax(board, other(rootSide), depth - 1, -Infinity, -alpha, 1, context);
    } finally {
      unmakeMoveOn(board, move, captured);
    }
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
    if (score > alpha) alpha = score;
  }

  context.tt.set(rootKey, {
    depth,
    score: scoreToTT(bestScore, 0),
    flag: TT_EXACT,
    bestMove
  });
  return { bestScore, bestMove };
}

const defaultNow = () => {
  if (typeof globalThis.performance?.now === 'function') return globalThis.performance.now();
  return Date.now();
};

function positiveInteger(value, fallback, maximum) {
  return Number.isFinite(value) && value > 0
    ? Math.min(maximum, Math.floor(value))
    : fallback;
}

/**
 * 大师 anytime 迭代加深 negamax / alpha-beta。
 * 只有完整搜完的深度才更新返回值；超时与节点中断会沿 finally 完整还原。
 * options.now 可注入确定性时钟，maxDepth=1 配合静态搜索便于战术测试。
 */
export function search(inputBoard, options = {}) {
  const board = inputBoard.map((row) => row.slice());
  const rootSide = options.side === RED ? RED : BLACK;
  const now = typeof options.now === 'function' ? options.now : defaultNow;
  const started = now();
  const requestedTime = Number(options.timeBudgetMs);
  const timeBudgetMs = Number.isFinite(requestedTime) && requestedTime >= 0
    ? requestedTime
    : DEFAULT_SEARCH_OPTIONS.timeBudgetMs;
  const context = {
    now,
    deadline: timeBudgetMs === 0 ? Infinity : started + timeBudgetMs,
    maxNodes: positiveInteger(Number(options.maxNodes), DEFAULT_SEARCH_OPTIONS.maxNodes, 10000000),
    quiescenceDepth: Number.isFinite(options.quiescenceDepth) && options.quiescenceDepth >= 0
      ? Math.min(8, Math.floor(options.quiescenceDepth))
      : DEFAULT_SEARCH_OPTIONS.quiescenceDepth,
    nodes: 0,
    aborted: false,
    tt: new Map(),
    pv: [],
    killers: [],
    history: new Int32Array(16200),
    sideAtPly: []
  };
  const maxDepth = positiveInteger(Number(options.maxDepth), DEFAULT_SEARCH_OPTIONS.maxDepth, 12);
  const rootMoves = legalMoves(board, rootSide);
  let bestMove = rootMoves[0] || null;
  let bestScore = null;
  let completedDepth = 0;
  let pv = [];

  for (let depth = 1; depth <= maxDepth; depth += 1) {
    if (rootMoves.length === 0 || context.nodes >= context.maxNodes || now() >= context.deadline) {
      if (rootMoves.length > 0) context.aborted = true;
      break;
    }
    context.pv = pv;
    try {
      const iteration = searchRoot(board, rootSide, depth, rootMoves, context);
      bestMove = iteration.bestMove || bestMove;
      bestScore = iteration.bestScore;
      completedDepth = depth;
      pv = extractPv(board, rootSide, context.tt, depth);
    } catch (error) {
      if (error !== ABORT_SEARCH) throw error;
      break;
    }
  }

  return {
    move: bestMove,
    score: bestScore,
    depth: completedDepth,
    completedDepth,
    nodes: context.nodes,
    aborted: context.aborted,
    elapsedMs: Math.max(0, now() - started),
    pv
  };
}

export function chooseMasterMove(board, options = {}) {
  return search(board, options).move;
}
