/**
 * 掼蛋 AI（ai.js）— 强化版
 *
 * - 规则：能压可不压（休闲），AI 会藏牌（不轻易出大牌/炸弹）。
 * - 手牌评估：计算「最少手数」（长牌型优先、避免拆散组合）。
 * - 残局（≤8 张）：穷举所有出牌序列，选最快出完的方案。
 * - 常规局：启发式（长牌型优先、最小压、队友放行、对手报牌时拦截）。
 */

import { enumerateMoves, enumerateBeats } from './moves.js';
import { identify } from './combos.js';
import { canBeat } from './beats.js';
import { isTeammate } from './table.js';

const LONG_TYPES = new Set(['straight', 'pairRun', 'tripleRun', 'flush']);
const BOMB_TYPES = new Set(['bomb', 'flush', 'superBomb']);

function isLong(combo) {
  return LONG_TYPES.has(combo.type) && combo.count >= 5;
}

function isBomb(combo) {
  return BOMB_TYPES.has(combo.type);
}

function keyOf(combo) {
  return combo.key + (combo.count - 1) * 0.1;
}

function smallestNonBomb(combos) {
  const nonBombs = combos.filter((combo) => !isBomb(combo));
  if (nonBombs.length === 0) return null;
  nonBombs.sort((a, b) => keyOf(a) - keyOf(b));
  return nonBombs[0];
}

function smallestBomb(combos) {
  const bombs = combos.filter((combo) => isBomb(combo));
  if (bombs.length === 0) return null;
  bombs.sort((a, b) => keyOf(a) - keyOf(b));
  return bombs[0];
}

/** 评估一手牌的「最少手数」（粗略：长牌型算 1 手，其余按张数估算） */
function estimateTurns(hand, levelRank) {
  const all = enumerateMoves(hand, levelRank);
  const longs = all.filter(isLong).sort((a, b) => b.count - a.count);
  let covered = new Set();
  let turns = 0;

  for (const combo of longs) {
    const ids = combo.cards.map((c) => c.id);
    if (ids.some((id) => covered.has(id))) continue;
    turns += 1;
    ids.forEach((id) => covered.add(id));
  }

  const remaining = hand.filter((card) => !covered.has(card.id));
  if (remaining.length > 0) {
    const rest = enumerateMoves(remaining, levelRank);
    const groups = rest.filter((combo) => combo.count >= 2).sort((a, b) => b.count - a.count);
    const restCovered = new Set();
    let restTurns = 0;
    for (const combo of groups) {
      const ids = combo.cards.map((c) => c.id);
      if (ids.some((id) => restCovered.has(id))) continue;
      restTurns += 1;
      ids.forEach((id) => restCovered.add(id));
    }
    const singles = remaining.filter((card) => !restCovered.has(card.id));
    restTurns += singles.length;
    turns += restTurns;
  }

  return turns;
}

/** 残局穷举：从手牌出发，DFS 找最快出完的出牌序列 */
function solveEndgame(hand, levelRank, current, depth = 0) {
  if (hand.length === 0) return { turns: 0, sequence: [] };
  if (depth > 8) return null;

  const all = current ? enumerateBeats(hand, current, levelRank) : enumerateMoves(hand, levelRank);
  // 优先尝试能一把出完的
  const fullHand = all.find((combo) => combo.count === hand.length);
  if (fullHand) {
    return { turns: 1, sequence: [fullHand] };
  }

  // 按「出完后剩余牌的最少手数」排序尝试
  const candidates = all
    .filter((combo) => !isBomb(combo) || hand.length <= 4)
    .map((combo) => {
      const remaining = hand.filter((card) => !combo.cards.some((c) => c.id === card.id));
      const restTurns = estimateTurns(remaining, levelRank);
      return { combo, remaining, restTurns };
    })
    .sort((a, b) => a.restTurns - b.restTurns || keyOf(a.combo) - keyOf(b.combo));

  let best = null;
  for (const { combo, remaining, restTurns } of candidates.slice(0, 6)) {
    const sub = solveEndgame(remaining, levelRank, null, depth + 1);
    if (!sub) continue;
    const total = 1 + sub.turns;
    if (!best || total < best.turns) {
      best = { turns: total, sequence: [combo, ...sub.sequence] };
    }
    if (best.turns <= 2) break;
  }

  // 也考虑「过」的情况（如果当前有牌可压但选择过，对手继续出）
  if (current && best === null) {
    return null; // 残局不能过
  }

  return best;
}

/** 决定 AI 在当前局面下出什么。返回 { cards } 或 'pass'。 */
export function decide(table, seat, opponentsRemaining = [27, 27, 27]) {
  const levelRank = table.levelRank;
  const hand = table.hands[seat];
  const current = table.current;
  const lastPlay = table.lastPlay;

  const minOpponentRemaining = opponentsRemaining.length > 0
    ? Math.min(...opponentsRemaining.filter((count) => count > 0), 99)
    : 99;
  const opponentThreat = minOpponentRemaining <= 5;

  // 残局穷举（≤8 张）
  if (hand.length <= 8) {
    const solution = solveEndgame(hand, levelRank, current?.combo ?? null);
    if (solution && solution.sequence.length > 0) {
      return { cards: solution.sequence[0].cards };
    }
    // 穷举失败时退回启发式
  }

  // 首出
  if (!current) {
    const all = enumerateMoves(hand, levelRank);
    const longs = all.filter(isLong);
    if (longs.length > 0) {
      longs.sort((a, b) => b.count - a.count || keyOf(b) - keyOf(a));
      return { cards: longs[0].cards };
    }
    const smallest = smallestNonBomb(all);
    if (smallest) {
      return { cards: smallest.cards };
    }
    const bomb = smallestBomb(all);
    if (bomb) {
      return { cards: bomb.cards };
    }
    return 'pass';
  }

  // 队友压场：倾向过牌（除非对手报牌需拦截）
  if (isTeammate(lastPlay.seat, seat)) {
    const beats = enumerateBeats(hand, lastPlay.combo, levelRank);
    const smallest = smallestNonBomb(beats);
    if (opponentThreat && smallest) {
      return { cards: smallest.cards };
    }
    return 'pass';
  }

  // 对手压场：能压可不压，AI 选择性地压
  const beats = enumerateBeats(hand, lastPlay.combo, levelRank);
  if (beats.length === 0) {
    return 'pass';
  }

  const nonBombs = beats.filter((combo) => !isBomb(combo));
  const smallest = smallestNonBomb(beats);

  // 对手报牌（≤5 张）：优先用大牌拦截，保留炸弹
  if (opponentThreat) {
    if (nonBombs.length > 0) {
      nonBombs.sort((a, b) => keyOf(b) - keyOf(a));
      return { cards: nonBombs[0].cards };
    }
    const bomb = smallestBomb(beats);
    if (bomb) {
      return { cards: bomb.cards };
    }
    return 'pass';
  }

  // 常规：评估「压了之后手牌是否更优」，否则藏牌
  if (smallest) {
    const afterPlay = hand.filter((card) => !smallest.cards.some((c) => c.id === card.id));
    const turnsBefore = estimateTurns(hand, levelRank);
    const turnsAfter = estimateTurns(afterPlay, levelRank);
    // 压了之后手数不增加，或对手也快出完 → 压
    if (turnsAfter <= turnsBefore || minOpponentRemaining <= 8) {
      return { cards: smallest.cards };
    }
    // 藏牌：能压但不压
    return 'pass';
  }

  // 只有炸弹能压：不轻易炸，除非对手报牌或本轮不炸即失去出牌权
  const bomb = smallestBomb(beats);
  if (bomb && beats.every((combo) => isBomb(combo))) {
    const opponentsClose = opponentsRemaining.some((count) => count <= 8 && count > 0);
    if (opponentsClose) {
      return { cards: bomb.cards };
    }
  }

  return 'pass';
}
