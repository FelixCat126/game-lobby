/**
 * 多米诺纯 AI 决策。
 *
 * 只读取 AI 自己的牌、公开牌链/端点、手牌数量、底牌数量与公开过牌记录。
 * 不读取对手手牌或底牌牌面，所有评分均在副本/数值端点上完成。
 */

const normalizedLevel = (level) => [1, 2, 3].includes(Number(level)) ? Number(level) : 2;
const pipSum = (hand) => hand.reduce((sum, piece) => sum + piece.a + piece.b, 0);
const matches = (piece, value) => value >= 0 && (piece.a === value || piece.b === value);

function ownHand(state, player) {
  return state.hand || state.hands?.[player] || [];
}

function currentPlayer(state, player) {
  return Number.isInteger(player) ? player : Number.isInteger(state.current) ? state.current : 1;
}

/** 枚举每个合法 { piece, side }，同一张牌能接两端时两个选项都会保留。 */
export function enumerateDominoMoves(state, player) {
  const actor = currentPlayer(state, player);
  const hand = ownHand(state, actor);
  const leftEnd = Number.isInteger(state.leftEnd) ? state.leftEnd : -1;
  const rightEnd = Number.isInteger(state.rightEnd) ? state.rightEnd : -1;
  const moves = [];
  for (const piece of hand) {
    if (leftEnd === -1) {
      moves.push({ piece, side: 'left' });
      continue;
    }
    if (matches(piece, leftEnd)) moves.push({ piece, side: 'left' });
    if (matches(piece, rightEnd)) moves.push({ piece, side: 'right' });
  }
  return moves;
}

// 语义更明确的别名，便于测试和复用。
export const legalDominoMoves = enumerateDominoMoves;

/** 纯模拟一步，返回出牌后的端点与剩余手牌，不碰原状态。 */
export function simulateDominoMove(hand, move, leftEnd, rightEnd) {
  const { piece, side } = move;
  const identityIndex = hand.indexOf(move.piece);
  const index = identityIndex >= 0 ? identityIndex : hand.findIndex((candidate) => candidate.id === move.piece.id);
  const remaining = index < 0 ? [...hand] : hand.filter((_, i) => i !== index);
  if (leftEnd === -1) {
    return { hand: remaining, leftEnd: piece.a, rightEnd: piece.b };
  }
  if (side === 'left') {
    return {
      hand: remaining,
      leftEnd: piece.a === leftEnd ? piece.b : piece.a,
      rightEnd
    };
  }
  return {
    hand: remaining,
    leftEnd,
    rightEnd: piece.a === rightEnd ? piece.b : piece.a
  };
}

function immediatePieces(hand, leftEnd, rightEnd) {
  return hand.filter((piece) => matches(piece, leftEnd) || matches(piece, rightEnd));
}

function handMetrics(hand, leftEnd, rightEnd) {
  const followups = immediatePieces(hand, leftEnd, rightEnd);
  const leftSupport = hand.filter((piece) => matches(piece, leftEnd)).length;
  const rightSupport = hand.filter((piece) => matches(piece, rightEnd)).length;
  const numberCounts = Array(7).fill(0);
  let links = 0;
  let connected = 0;
  const suits = new Set();
  for (let i = 0; i < hand.length; i += 1) {
    const piece = hand[i];
    numberCounts[piece.a] += 1;
    if (piece.b !== piece.a) numberCounts[piece.b] += 1;
    suits.add(piece.a);
    suits.add(piece.b);
    let hasLink = false;
    for (let j = i + 1; j < hand.length; j += 1) {
      const other = hand[j];
      if (piece.a === other.a || piece.a === other.b || piece.b === other.a || piece.b === other.b) {
        links += 1;
        hasLink = true;
      }
    }
    if (hasLink) connected += 1;
  }
  return {
    followups: followups.length,
    leftSupport,
    rightSupport,
    links,
    connected,
    suits: suits.size,
    strongestSuit: Math.max(0, ...numberCounts),
    pips: pipSum(hand)
  };
}

function publicPasses(state) {
  return state.publicPasses || state.passHistory || state.passes || [];
}

function stockCount(state) {
  if (Number.isFinite(state.stockCount)) return state.stockCount;
  // 底牌数量公开，但这里绝不访问其中的牌。
  return Array.isArray(state.stock) ? state.stock.length : 0;
}

function opponentHandCount(state, player) {
  if (Array.isArray(state.handCounts)) {
    const total = state.handCounts.reduce((sum, count) => sum + count, 0);
    return total - (state.handCounts[player] || ownHand(state, player).length);
  }
  if (Array.isArray(state.hands)) {
    return state.hands.reduce((sum, hand, index) => index === player ? sum : sum + (hand?.length || 0), 0);
  }
  return Number(state.opponentHandCount) || 0;
}

/**
 * 从公开过牌推断某玩家当时缺少的端点数字。
 * 若过牌后底牌被摸走，旧推断不再当作确定信息。
 */
export function inferMissingDominoNumbers(state, player) {
  const missing = new Set();
  const currentStock = stockCount(state);
  for (const pass of publicPasses(state)) {
    if (pass.player !== player) continue;
    if (Number.isFinite(pass.stockCount) && pass.stockCount > currentStock) continue;
    if (Number.isInteger(pass.leftEnd) && pass.leftEnd >= 0) missing.add(pass.leftEnd);
    if (Number.isInteger(pass.rightEnd) && pass.rightEnd >= 0) missing.add(pass.rightEnd);
  }
  return missing;
}

function opponentIndexes(state, player) {
  const count = state.handCounts?.length || state.hands?.length || 2;
  return Array.from({ length: count }, (_, index) => index).filter((index) => index !== player);
}

function baseMoveScore(hand, move, leftEnd, rightEnd) {
  const result = simulateDominoMove(hand, move, leftEnd, rightEnd);
  const metrics = handMetrics(result.hand, result.leftEnd, result.rightEnd);
  const playedPips = move.piece.a + move.piece.b;
  const isDouble = move.piece.a === move.piece.b;
  let score = playedPips * 12
    + (isDouble ? 24 : 0)
    + metrics.followups * 48
    + (metrics.leftSupport > 0 ? 14 : 0)
    + (metrics.rightSupport > 0 ? 14 : 0)
    + (metrics.leftSupport > 0 && metrics.rightSupport > 0 ? 18 : 0)
    + metrics.links * 3
    + metrics.connected * 3
    + metrics.suits * 2
    + metrics.strongestSuit * 2;
  if (result.hand.length === 0) score += 100000;
  else if (result.hand.length === 1) score += 50;
  return { score, result, metrics, playedPips, isDouble };
}

/**
 * 三档 AI：1 高点贪心；2 连通性/双牌卸载；3 再加入公开缺门与锁局判断。
 * 返回完整 { piece, side }，没有合法牌时返回 null。
 */
export function chooseDominoMove(state, player = state.current ?? 1, level = 2, rng = Math.random) {
  const actor = currentPlayer(state, player);
  const strength = normalizedLevel(level);
  const hand = ownHand(state, actor);
  const moves = enumerateDominoMoves(state, actor);
  if (moves.length === 0) return null;
  const leftEnd = Number.isInteger(state.leftEnd) ? state.leftEnd : -1;
  const rightEnd = Number.isInteger(state.rightEnd) ? state.rightEnd : -1;

  if (strength === 1) {
    const ranked = moves.map((move, index) => {
      const result = simulateDominoMove(hand, move, leftEnd, rightEnd);
      const followups = immediatePieces(result.hand, result.leftEnd, result.rightEnd).length;
      return {
        move,
        index,
        score: (move.piece.a + move.piece.b) * 100 + followups * 4 + rng() * 0.001 + (result.hand.length === 0 ? 100000 : 0)
      };
    }).sort((a, b) => b.score - a.score || a.index - b.index);
    return { ...ranked[0].move };
  }

  const opponents = opponentIndexes(state, actor);
  // 只把对手的公开过牌用于缺门推断。
  const opponentVoids = opponents.map((opponent) => inferMissingDominoNumbers(state, opponent));
  const knownVoid = (value) => opponentVoids.some((voids) => voids.has(value));
  const opponentsLeft = opponentHandCount(state, actor);
  const stock = stockCount(state);
  const ranked = moves.map((move, index) => {
    const evaluated = baseMoveScore(hand, move, leftEnd, rightEnd);
    let { score } = evaluated;
    const { result, metrics, playedPips } = evaluated;

    if (strength === 3) {
      const leftBlocked = knownVoid(result.leftEnd);
      const rightBlocked = knownVoid(result.rightEnd);
      const blockedEnds = Number(leftBlocked) + Number(rightBlocked);
      score += blockedEnds * 115;
      if (blockedEnds === 2) score += result.leftEnd === result.rightEnd ? 250 : 220;
      if (opponentsLeft <= 2 && blockedEnds > 0) score += 90 * blockedEnds;

      // 底牌已空、已经有人过牌或双方都可能被堵时，剩余手牌低点更重要。
      const nearLock = stock === 0 && (state.passCount > 0 || metrics.followups === 0 || blockedEnds === 2);
      if (nearLock) {
        score += playedPips * 9 - metrics.pips * 3;
        if (blockedEnds === 2 && metrics.followups === 0) score += 320;
        if (blockedEnds > 0 && metrics.pips <= Math.max(6, opponentsLeft * 4)) score += 70;
      }
    }

    return { move, index, score };
  }).sort((a, b) => b.score - a.score || a.index - b.index);
  return { ...ranked[0].move };
}
