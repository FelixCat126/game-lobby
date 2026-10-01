/**
 * 掼蛋 AI（ai.js）— 启发式
 *
 * - 跟牌：从能压的牌里选 key 最小的；对手报牌（≤5 张）时升级强度；队友压场倾向过。
 * - 首出：优先出长牌型（顺子/连对/钢板），其次单张；残局（≤6 张）切换冲刺模式。
 * - 炸弹：仅当（对手报牌 / 不炸即失去出牌权 / 队友头游在望）时使用。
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

/** 从 combos 中选「最小 key」的非炸弹牌 */
function smallestNonBomb(combos) {
  const nonBombs = combos.filter((combo) => !isBomb(combo));
  if (nonBombs.length === 0) return null;
  nonBombs.sort((a, b) => keyOf(a) - keyOf(b));
  return nonBombs[0];
}

/** 从 combos 中选最小炸弹 */
function smallestBomb(combos) {
  const bombs = combos.filter((combo) => isBomb(combo));
  if (bombs.length === 0) return null;
  bombs.sort((a, b) => keyOf(a) - keyOf(b));
  return bombs[0];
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

  // 残局冲刺：只剩 ≤6 张时尽量一把出完
  if (hand.length <= 6) {
    const all = enumerateMoves(hand, levelRank);
    const fullHand = all.find((combo) => combo.count === hand.length);
    if (fullHand) {
      if (!current || canBeat(fullHand, lastPlay.combo, levelRank)) {
        return { cards: fullHand.cards };
      }
    }
  }

  // 首出
  if (!current) {
    const all = enumerateMoves(hand, levelRank);
    // 优先长牌型
    const longs = all.filter(isLong);
    if (longs.length > 0) {
      longs.sort((a, b) => b.count - a.count || keyOf(b) - keyOf(a));
      return { cards: longs[0].cards };
    }
    // 其次最小单张/对子/三张
    const smallest = smallestNonBomb(all);
    if (smallest) {
      return { cards: smallest.cards };
    }
    // 只有炸弹可出：出最小炸弹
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

  // 对手压场：能压必须压
  const beats = enumerateBeats(hand, lastPlay.combo, levelRank);
  if (beats.length === 0) {
    return 'pass';
  }

  const nonBombs = beats.filter((combo) => !isBomb(combo));
  const smallest = smallestNonBomb(beats);

  // 对手报牌（≤5 张）：优先用大牌拦截，保留炸弹；若只有炸弹则必炸
  if (opponentThreat) {
    if (nonBombs.length > 0) {
      // 选能压的非炸弹里 key 最大的（大牌拦截）
      nonBombs.sort((a, b) => keyOf(b) - keyOf(a));
      return { cards: nonBombs[0].cards };
    }
    // 只有炸弹：必炸
    const bomb = smallestBomb(beats);
    if (bomb) {
      return { cards: bomb.cards };
    }
    return 'pass';
  }

  // 常规：最小非炸弹压
  if (smallest) {
    return { cards: smallest.cards };
  }

  // 只有炸弹能压：本轮不炸即失去出牌权才炸
  const bomb = smallestBomb(beats);
  if (bomb && beats.every((combo) => isBomb(combo))) {
    return { cards: bomb.cards };
  }

  return 'pass';
}
