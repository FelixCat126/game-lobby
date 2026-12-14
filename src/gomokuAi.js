/** 五子棋 AI：棋型评估 + 强制威胁（VCF）+ 有预算的迭代加深搜索 */

export const SIZE = 15;
export const CONNECT = 5;
const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
const inBounds = (row, col) => row >= 0 && row < SIZE && col >= 0 && col < SIZE;

export const AI_DIAGNOSTICS = { nodes: 0, completedDepth: 0, elapsedMs: 0, timedOut: false, vcf: false };

function lineInfo(board, row, col, dr, dc, player) {
  let count = 1;
  let openEnds = 0;
  let r = row + dr;
  let c = col + dc;
  while (inBounds(r, c) && board[r][c] === player) { count += 1; r += dr; c += dc; }
  if (inBounds(r, c) && board[r][c] === '') openEnds += 1;
  r = row - dr;
  c = col - dc;
  while (inBounds(r, c) && board[r][c] === player) { count += 1; r -= dr; c -= dc; }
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

export function scorePoint(board, row, col, player) {
  let score = 0;
  for (const [dr, dc] of DIRS) {
    const { count, openEnds } = lineInfo(board, row, col, dr, dc, player);
    score += shapeScore(count, openEnds);
  }
  return score;
}

export function isWinningMove(board, row, col, player) {
  return DIRS.some(([dr, dc]) => lineInfo(board, row, col, dr, dc, player).count >= CONNECT);
}

/** 每条连子只从起点计一次，避免同一串按棋子数量重复加权 */
export function evaluateBoard(board, player, opponent) {
  let score = 0;
  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) {
      const stone = board[row][col];
      if (!stone) continue;
      let value = 0;
      for (const [dr, dc] of DIRS) {
        const pr = row - dr;
        const pc = col - dc;
        if (inBounds(pr, pc) && board[pr][pc] === stone) continue;
        const { count, openEnds } = lineInfo(board, row, col, dr, dc, stone);
        value += shapeScore(count, openEnds);
      }
      score += stone === player ? value : -value * 1.08;
    }
  }
  return score;
}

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

function rankedMoves(board, player, opponent) {
  return candidateMoves(board).map((move) => {
    const attack = scorePoint(board, move.row, move.col, player);
    const defense = scorePoint(board, move.row, move.col, opponent);
    return { ...move, attack, defense, weight: attack + defense * 1.15 };
  }).sort((a, b) => b.weight - a.weight);
}

/** 含跳四：任一五格窗口已有 4 子 1 空，就形成下一手连五威胁 */
function hasFourThreat(line, player, opponent) {
  for (let start = 0; start + CONNECT <= line.length; start += 1) {
    let own = 0;
    let empty = 0;
    let blocked = false;
    for (let i = start; i < start + CONNECT; i += 1) {
      if (line[i] === player) own += 1;
      else if (line[i] === '') empty += 1;
      else blocked = true;
    }
    if (!blocked && own === 4 && empty === 1) return true;
  }
  return false;
}

export function analyzeThreats(board, row, col, player) {
  const opponent = player === 'sun' ? 'moon' : 'sun';
  const original = board[row][col];
  board[row][col] = player;
  let fours = 0;
  let openThrees = 0;
  for (const [dr, dc] of DIRS) {
    const line = [];
    for (let step = -4; step <= 4; step += 1) {
      const r = row + dr * step;
      const c = col + dc * step;
      line.push(inBounds(r, c) ? board[r][c] : opponent);
    }
    if (hasFourThreat(line, player, opponent)) fours += 1;
    const info = lineInfo(board, row, col, dr, dc, player);
    if (info.count === 3 && info.openEnds === 2) openThrees += 1;
  }
  board[row][col] = original;
  return { fours, openThrees, doubleThreat: fours >= 2 || openThrees >= 2 || (fours > 0 && openThrees > 0) };
}

function immediateWins(board, player, limit = 4) {
  const wins = [];
  for (const move of candidateMoves(board)) {
    board[move.row][move.col] = player;
    const won = isWinningMove(board, move.row, move.col, player);
    board[move.row][move.col] = '';
    if (won) {
      wins.push(move);
      if (wins.length >= limit) break;
    }
  }
  return wins;
}

/** 连续冲四/双威胁搜索；返回先手序列，找不到返回 null。deadlineMs 可选统一时限 */
export function findVCF(board, player, maxDepth = 8, nodeBudget = 5000, deadlineMs = Infinity) {
  const work = board.map((row) => [...row]);
  const opponent = player === 'sun' ? 'moon' : 'sun';
  let nodes = 0;

  function dfs(side, depth) {
    nodes += 1;
    if (nodes > nodeBudget || depth <= 0) return null;
    if (performance.now() >= deadlineMs) return null;
    const wins = immediateWins(work, side, 1);
    if (wins.length) return [wins[0]];
    const otherSide = side === 'sun' ? 'moon' : 'sun';
    const forcing = rankedMoves(work, side, otherSide).map((move) => {
      const threat = analyzeThreats(work, move.row, move.col, side);
      return { ...move, threat };
    }).filter((move) => move.threat.fours > 0 || move.threat.doubleThreat)
      .sort((a, b) => (b.threat.fours - a.threat.fours) || (b.weight - a.weight)).slice(0, 12);

    for (const move of forcing) {
      work[move.row][move.col] = side;
      if (isWinningMove(work, move.row, move.col, side)) {
        work[move.row][move.col] = '';
        return [{ row: move.row, col: move.col }];
      }
      // 对手若已有直接胜，当前强制手不成立
      if (immediateWins(work, otherSide, 1).length) {
        work[move.row][move.col] = '';
        continue;
      }
      const replies = immediateWins(work, side, 3);
      if (replies.length >= 2) {
        work[move.row][move.col] = '';
        return [{ row: move.row, col: move.col }]; // 双杀，对手只能挡一个
      }
      if (replies.length === 0 && !move.threat.doubleThreat) {
        work[move.row][move.col] = '';
        continue;
      }
      const blocks = replies.length === 1 ? replies : candidateMoves(work).filter((candidate) => {
        const threat = analyzeThreats(work, candidate.row, candidate.col, otherSide);
        return threat.fours > 0 || threat.doubleThreat;
      }).slice(0, 3);
      for (const block of blocks) {
        if (work[block.row][block.col] !== '') continue;
        work[block.row][block.col] = otherSide;
        const sub = dfs(side, depth - 2);
        work[block.row][block.col] = '';
        if (sub) {
          work[move.row][move.col] = '';
          return [{ row: move.row, col: move.col }, { row: block.row, col: block.col }, ...sub];
        }
      }
      work[move.row][move.col] = '';
    }
    return null;
  }

  return dfs(player, maxDepth);
}

function boardKey(board, side, depth) {
  return `${depth}:${side}:` + board.map((row) => row.map((cell) => cell || '.').join('')).join('/');
}

// 置换表三态：alpha-beta 截断产生的只是上下界，不能当精确值复用（与象棋搜索同一方案）
const TT_EXACT = 0;
const TT_LOWER = 1;
const TT_UPPER = 2;

function searchHard(board, player, opponent, depth, alpha, beta, maximizing, width, context) {
  if (context.nodes >= context.maxNodes || performance.now() >= context.deadline) throw context.timeout;
  context.nodes += 1;
  const side = maximizing ? player : opponent;
  const key = boardKey(board, side, depth);
  const cached = context.tt.get(key);
  if (cached) {
    if (cached.flag === TT_EXACT) return cached.score;
    if (cached.flag === TT_LOWER && cached.score > alpha) alpha = cached.score;
    else if (cached.flag === TT_UPPER && cached.score < beta) beta = cached.score;
    if (alpha >= beta) return cached.score;
  }
  if (depth === 0) return evaluateBoard(board, player, opponent);
  const moves = rankedMoves(board, side, maximizing ? opponent : player).slice(0, width);
  if (!moves.length) return 0;
  const originalAlpha = alpha;
  let best = maximizing ? -Infinity : Infinity;
  for (const move of moves) {
    board[move.row][move.col] = side;
    let value;
    try {
      const won = isWinningMove(board, move.row, move.col, side);
      value = won ? (maximizing ? 100000 + depth * 1000 : -(100000 + depth * 1000))
        : searchHard(board, player, opponent, depth - 1, alpha, beta, !maximizing, width, context);
    } finally {
      board[move.row][move.col] = ''; // 超时抛回也必须逐层还原
    }
    if (maximizing) { best = Math.max(best, value); alpha = Math.max(alpha, best); }
    else { best = Math.min(best, value); beta = Math.min(beta, best); }
    if (alpha >= beta) break;
  }
  const flag = best <= originalAlpha ? TT_UPPER : best >= beta ? TT_LOWER : TT_EXACT;
  context.tt.set(key, { score: best, flag });
  return best;
}

export function chooseMove(board, player, level = 2, rng = Math.random) {
  const opponent = player === 'sun' ? 'moon' : 'sun';
  const ranked = rankedMoves(board, player, opponent);
  if (!ranked.length) return null;
  const win = ranked.find((move) => move.attack >= 100000);
  if (win) return { row: win.row, col: win.col };
  const block = ranked.find((move) => move.defense >= 100000);
  if (block) return { row: block.row, col: block.col };
  if (level <= 1) {
    const top = ranked.slice(0, Math.min(3, ranked.length));
    const pick = top[Math.floor(rng() * top.length)];
    return { row: pick.row, col: pick.col };
  }

  const started = performance.now();
  Object.assign(AI_DIAGNOSTICS, { nodes: 0, completedDepth: 0, elapsedMs: 0, timedOut: false, vcf: false });
  if (level === 3) {
    // VCF 与主搜索共用统一时限：先手留 2/3 预算，防守只留 1/3
    const totalDeadline = started + 280;
    const ownVcf = findVCF(board, player, 8, 3500, started + 190);
    if (ownVcf?.length) {
      AI_DIAGNOSTICS.vcf = true;
      AI_DIAGNOSTICS.elapsedMs = performance.now() - started;
      return ownVcf[0];
    }
    const enemyVcf = findVCF(board, opponent, 6, 1800, totalDeadline);
    if (enemyVcf?.length && board[enemyVcf[0].row][enemyVcf[0].col] === '') {
      AI_DIAGNOSTICS.vcf = true;
      AI_DIAGNOSTICS.elapsedMs = performance.now() - started;
      return enemyVcf[0];
    }
  }

  const work = board.map((row) => [...row]);
  if (level === 2) {
    let best = ranked[0];
    let bestValue = -Infinity;
    for (const move of ranked.slice(0, 10)) {
      work[move.row][move.col] = player;
      const value = isWinningMove(work, move.row, move.col, player) ? 100000
        : searchHard(work, player, opponent, 1, -Infinity, Infinity, false, 10, {
          nodes: 0, maxNodes: 100000, deadline: Infinity, tt: new Map(), timeout: {}
        });
      work[move.row][move.col] = '';
      if (value > bestValue) { bestValue = value; best = move; }
    }
    AI_DIAGNOSTICS.elapsedMs = performance.now() - started;
    return { row: best.row, col: best.col };
  }

  const context = { nodes: 0, maxNodes: 90000, deadline: started + 280, tt: new Map(), timeout: {} };
  let best = ranked[0];
  for (let depth = 3; depth <= 5; depth += 1) {
    let iterationBest = best;
    let iterationValue = -Infinity;
    let complete = true;
    try {
      const ordered = [best, ...ranked.filter((move) => move !== best)];
      for (const move of ordered.slice(0, 12)) {
        work[move.row][move.col] = player;
        let value;
        try {
          value = searchHard(work, player, opponent, depth - 1, -Infinity, Infinity, false, depth >= 5 ? 9 : 11, context);
        } finally {
          work[move.row][move.col] = '';
        }
        if (value > iterationValue) { iterationValue = value; iterationBest = move; }
      }
    } catch (error) {
      if (error !== context.timeout) throw error;
      complete = false;
    }
    // 清理超时分支可能留在工作盘上的棋子
    for (const move of ranked) work[move.row][move.col] = board[move.row][move.col];
    if (!complete) { AI_DIAGNOSTICS.timedOut = true; break; }
    best = iterationBest;
    AI_DIAGNOSTICS.completedDepth = depth;
  }
  AI_DIAGNOSTICS.nodes = context.nodes;
  AI_DIAGNOSTICS.elapsedMs = performance.now() - started;
  return { row: best.row, col: best.col };
}
