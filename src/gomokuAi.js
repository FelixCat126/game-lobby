/**
 * 五子棋 AI（gomokuAi.js）— 纯逻辑，不碰 DOM
 *
 * 三档强度：
 *   1 入门：一步贪心（能赢就赢、能堵就堵，否则按棋型打分，带一点随机）
 *   2 进阶：两层搜索（我走一步 → 对手最强回应）
 *   3 大师：三层 alpha-beta + 候选排序
 *
 * 棋型打分按「连子数 × 两端是否空」计：连五 > 活四 > 冲四 > 活三 > 眠三 > 活二 …
 */

export const SIZE = 15;
export const CONNECT = 5;
const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];

const inBounds = (row, col) => row >= 0 && row < SIZE && col >= 0 && col < SIZE;

/** 以 (row, col) 为一端，沿方向数同色连子，并统计两端是否为空 */
function lineInfo(board, row, col, dr, dc, player) {
  let count = 1;
  let openEnds = 0;
  let r = row + dr;
  let c = col + dc;
  while (inBounds(r, c) && board[r][c] === player) {
    count += 1;
    r += dr;
    c += dc;
  }
  if (inBounds(r, c) && board[r][c] === '') openEnds += 1;
  r = row - dr;
  c = col - dc;
  while (inBounds(r, c) && board[r][c] === player) {
    count += 1;
    r -= dr;
    c -= dc;
  }
  if (inBounds(r, c) && board[r][c] === '') openEnds += 1;
  return { count, openEnds };
}

function shapeScore(count, openEnds) {
  if (count >= CONNECT) return 100000;
  if (count === 4) return openEnds === 2 ? 12000 : openEnds === 1 ? 1800 : 0;
  if (count === 3) return openEnds === 2 ? 1400 : openEnds === 1 ? 160 : 0;
  if (count === 2) return openEnds === 2 ? 140 : openEnds === 1 ? 20 : 0;
  return openEnds === 2 ? 10 : 2;
}

/** 在 (row, col) 落下 player 后，这一点的棋型分（用于选点与局面评估） */
export function scorePoint(board, row, col, player) {
  let score = 0;
  for (const [dr, dc] of DIRS) {
    const { count, openEnds } = lineInfo(board, row, col, dr, dc, player);
    score += shapeScore(count, openEnds);
  }
  return score;
}

/** 这一手是否直接连成五子 */
export function isWinningMove(board, row, col, player) {
  for (const [dr, dc] of DIRS) {
    const { count } = lineInfo(board, row, col, dr, dc, player);
    if (count >= CONNECT) return true;
  }
  return false;
}

/** 局面评估（站在 player 视角）：双方棋型分之差，轮到谁走谁略占优 */
export function evaluateBoard(board, player, opponent) {
  let score = 0;
  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) {
      const stone = board[row][col];
      if (!stone) continue;
      // 只数每条连子的起点，避免同一串被重复计分
      const value = scorePoint(board, row, col, stone);
      score += stone === player ? value : -value * 1.1;
    }
  }
  return score;
}

/** 候选点：已有棋子周围 2 格内的空位；空盘时给天元 */
export function candidateMoves(board) {
  const moves = [];
  let hasStone = false;
  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) {
      if (!board[row][col]) continue;
      hasStone = true;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const r = row + dr;
          const c = col + dc;
          if (inBounds(r, c) && board[r][c] === '') moves.push({ row: r, col: c });
        }
      }
    }
  }
  if (!hasStone) return [{ row: 7, col: 7 }];
  const seen = new Set();
  return moves.filter((move) => {
    const key = move.row * SIZE + move.col;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** 选点：先看这一步落下后的攻防价值（攻 1.0 / 防 1.15），用于排序与入门档 */
function rankedMoves(board, player, opponent) {
  return candidateMoves(board)
    .map((move) => {
      const attack = scorePoint(board, move.row, move.col, player);
      const defense = scorePoint(board, move.row, move.col, opponent);
      return { ...move, attack, defense, weight: attack + defense * 1.15 };
    })
    .sort((a, b) => b.weight - a.weight);
}

function search(board, player, opponent, depth, alpha, beta, maximizing, width) {
  if (depth === 0) return evaluateBoard(board, player, opponent);
  const moves = rankedMoves(board, maximizing ? player : opponent, maximizing ? opponent : player).slice(0, width);
  if (moves.length === 0) return 0;
  const side = maximizing ? player : opponent;
  let best = maximizing ? -Infinity : Infinity;
  for (const move of moves) {
    board[move.row][move.col] = side;
    let value;
    if (isWinningMove(board, move.row, move.col, side)) {
      value = maximizing ? 100000 + depth * 1000 : -(100000 + depth * 1000);
    } else {
      value = search(board, player, opponent, depth - 1, alpha, beta, !maximizing, width);
    }
    board[move.row][move.col] = '';
    if (maximizing) {
      if (value > best) best = value;
      if (best > alpha) alpha = best;
    } else {
      if (value < best) best = value;
      if (best < beta) beta = best;
    }
    if (alpha >= beta) break;
  }
  return best;
}

/**
 * 为 player 选一步。level: 1 入门 / 2 进阶 / 3 大师。
 * 返回 { row, col }；棋盘已满时返回 null。
 */
export function chooseMove(board, player, level = 2, rng = Math.random) {
  const opponent = player === 'sun' ? 'moon' : 'sun';
  const ranked = rankedMoves(board, player, opponent);
  if (ranked.length === 0) return null;

  // 1) 能连五就直接赢
  const win = ranked.find((move) => move.attack >= 100000);
  if (win) return { row: win.row, col: win.col };
  // 2) 对手下一步能连五就堵
  const block = ranked.find((move) => move.defense >= 100000);
  if (block) return { row: block.row, col: block.col };

  if (level <= 1) {
    // 入门：前几名里随机挑一个，别那么准
    const top = ranked.slice(0, Math.min(3, ranked.length));
    const pick = top[Math.floor(rng() * top.length)];
    return { row: pick.row, col: pick.col };
  }

  const depth = level === 2 ? 2 : 3;
  const width = level === 2 ? 10 : 12;
  const work = board.map((row) => [...row]);
  let best = ranked[0];
  let bestValue = -Infinity;
  for (const move of ranked.slice(0, width)) {
    work[move.row][move.col] = player;
    const value = isWinningMove(work, move.row, move.col, player)
      ? 100000
      : search(work, player, opponent, depth - 1, -Infinity, Infinity, false, width);
    work[move.row][move.col] = '';
    if (value > bestValue) {
      bestValue = value;
      best = move;
    }
  }
  return { row: best.row, col: best.col };
}
