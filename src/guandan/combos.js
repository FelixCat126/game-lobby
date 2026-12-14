/**
 * 掼蛋牌型识别（combos.js）— 江苏规则
 *
 * identify(cards, levelRank) 返回：
 *   { type, key, count, cards, isBomb } 或 null
 *
 * type: single|pair|triple|triplePair|straight|pairRun|tripleRun|flush|bomb|superBomb
 * 约定：
 * - flush（同花顺）与 bomb（普通炸弹）层级比较在 beats.js 中处理，这里只识别。
 * - 逢人配（红桃级牌）可替代任意非王牌参与组合；识别函数接收 levelRank 判断万能牌。
 * - 万能牌不能单独充当王牌或炸弹成员；4 王为天王炸 superBomb。
 */

import { effectiveRank, isJoker, isWildcard } from './cards.js';

const TYPE_ORDER = {
  single: 0, pair: 1, triple: 2, triplePair: 3,
  straight: 4, pairRun: 5, tripleRun: 6, flush: 7,
  bomb: 8, superBomb: 9
};

/** 按点数分组：{ rank: [cards] }（rank 用 effectiveRank 计算后的原始 rank 值） */
function maxRunTop(naturals, wilds, unit, length) {
  // 连续牌型的 key = 可行窗口的最大顶（自上而下扫描，取玩家最有利解释）。
  // 级牌在连续牌型中按面值参与；王不参与（由调用方先行过滤）。
  const byRank = new Map();
  for (const card of naturals) {
    if (!byRank.has(card.rank)) byRank.set(card.rank, 0);
    byRank.set(card.rank, byRank.get(card.rank) + 1);
  }
  for (let top = 14; top >= length + 2; top -= 1) {
    let deficit = 0;
    let feasible = true;
    for (let r = top - length + 1; r <= top; r += 1) {
      const need = unit - (byRank.get(r) ?? 0);
      if (need > 0) deficit += need;
      if (deficit > wilds.length) { feasible = false; break; }
    }
    if (feasible) return top;
  }
  return null;
}

function groupByRank(cards) {
  const groups = new Map();
  for (const card of cards) {
    const key = card.rank;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(card);
  }
  return groups;
}

/**
 * 尝试用 wilds 填充一个连续牌型（顺子/连对/钢板/同花顺）。
 * naturals: 已选定的自然牌（按 rank 升序），unit: 每组张数（1/2/3），length: 期望组数
 * 返回可替换后的完整牌数组（含万能牌），不可行返回 null。
 */
function tryFillRun(naturals, wilds, unit, length, maxRank = 14) {
  const naturalCount = naturals.length;
  const wildCount = wilds.length;
  if ((naturalCount + wildCount) % unit !== 0) return null;

  const totalGroups = (naturalCount + wildCount) / unit;
  if (totalGroups !== length) return null;

  // 自然牌按 rank 分桶：每个 rank 最多 unit 张（否则无法成组）
  const byRank = new Map();
  for (const card of naturals) {
    if (card.rank >= 15 || card.rank > maxRank) return null; // 2 与王不可参与连续牌型
    if (!byRank.has(card.rank)) byRank.set(card.rank, []);
    if (byRank.get(card.rank).length >= unit) return null;
    byRank.get(card.rank).push(card);
  }

  const naturalRanks = [...byRank.keys()].sort((a, b) => a - b);
  const naturalMin = naturalRanks.length ? naturalRanks[0] : null;
  const naturalMax = naturalRanks.length ? naturalRanks[naturalRanks.length - 1] : null;

  // 枚举连续 length 组的起点
  const minRank = 3;
  const maxStart = maxRank - length + 1;
  const candidates = [];
  if (naturalMin === null) {
    for (let s = minRank; s <= maxStart; s += 1) candidates.push(s);
  } else {
    for (let s = Math.max(minRank, naturalMax - length + 1); s <= Math.min(naturalMin, maxStart); s += 1) {
      candidates.push(s);
    }
  }

  for (const start of candidates) {
    const windowRanks = [];
    for (let r = start; r < start + length; r += 1) windowRanks.push(r);
    // 自然 rank 都必须落在窗口内
    if (naturalMin !== null && (naturalMin < start || naturalMax > start + length - 1)) continue;

    const wildPool = [...wilds];
    const result = [];
    let feasible = true;
    for (const rank of windowRanks) {
      const naturalHere = byRank.get(rank) ?? [];
      const deficit = unit - naturalHere.length;
      if (deficit > wildPool.length) {
        feasible = false;
        break;
      }
      result.push(...naturalHere);
      for (let i = 0; i < deficit; i += 1) {
        result.push(wildPool.pop());
      }
    }
    if (feasible && wildPool.length === 0) {
      return result;
    }
  }

  return null;
}

/** 识别同花顺：5 张连续同花色（万能牌可补位，但其花色视为目标花色） */
function identifyFlush(naturals, wilds, levelRank) {
  if (naturals.length + wilds.length !== 5) return null;
  if (wilds.length > 0 && naturals.length === 0) return null;
  // 所有自然牌必须同花色
  const suit = naturals[0]?.suit;
  if (!naturals.every((card) => card.suit === suit)) return null;

  const filled = tryFillRun(naturals, wilds, 1, 5);
  if (!filled) return null;
  return { type: 'flush', key: maxRunTop(naturals, wilds, 1, 5), count: 5, cards: filled, isBomb: true };
}

/** 识别顺子：5 张连续（可含万能牌） */
function identifyStraight(naturals, wilds, levelRank) {
  if (naturals.length + wilds.length !== 5) return null;
  const filled = tryFillRun(naturals, wilds, 1, 5);
  if (!filled) return null;
  return { type: 'straight', key: maxRunTop(naturals, wilds, 1, 5), count: 5, cards: filled, isBomb: false };
}

/** 识别连对：≥3 组连续对子 */
function identifyPairRun(naturals, wilds, length, levelRank) {
  if (naturals.length + wilds.length !== length * 2) return null;

  // 自然牌每个 rank 最多 2 张（tryFillRun 内同样校验），rank ≥ 15 不参与连对
  const byRank = groupByRank(naturals);
  for (const [rank, cards] of byRank) {
    if (cards.length > 2 || rank >= 15) return null;
  }

  const filled = tryFillRun(naturals, wilds, 2, length);
  if (!filled) return null;
  return { type: 'pairRun', key: maxRunTop(naturals, wilds, 2, length), count: filled.length, cards: filled, isBomb: false };
}

/** 识别钢板：≥2 组连续三张 */
function identifyTripleRun(naturals, wilds, length, levelRank) {
  if (naturals.length + wilds.length !== length * 3) return null;

  const byRank = groupByRank(naturals);
  for (const [rank, cards] of byRank) {
    if (cards.length > 3 || rank >= 15) return null;
  }

  const filled = tryFillRun(naturals, wilds, 3, length);
  if (!filled) return null;
  return { type: 'tripleRun', key: maxRunTop(naturals, wilds, 3, length), count: filled.length, cards: filled, isBomb: false };
}

/**
 * 主识别入口。cards 为任意 1..27 张，levelRank 为当前级数（3..15）。
 */
export function identify(cards, levelRank) {
  if (!cards || cards.length === 0) return null;
  const count = cards.length;

  // 分离万能牌（逢人配，仅红桃级牌）
  const wilds = cards.filter((card) => isWildcard(card, levelRank));
  const naturals = cards.filter((card) => !isWildcard(card, levelRank));

  // 1) 天王炸：4 王（大小王各 2），不能用万能牌充当
  if (count === 4) {
    const jokers = cards.filter((card) => isJoker(card));
    const small = jokers.filter((card) => card.rank === 16).length;
    const big = jokers.filter((card) => card.rank === 17).length;
    if (jokers.length === 4 && small === 2 && big === 2) {
      return { type: 'superBomb', key: 18, count: 4, cards: [...cards], isBomb: true };
    }
  }

  // 2) 炸弹：N 张同点（N>=4）。逢人配不可充当炸弹成员（江苏规则），
  //    所以带万能牌的四张以上同点不是炸弹。
  if (count >= 4 && wilds.length === 0) {
    const byRank = groupByRank(naturals);
    for (const [rank, group] of byRank) {
      if (group.length === count) {
        return { type: 'bomb', key: count, count, cards: [...cards], rank: effectiveRank({ rank, suit: 'S' }, levelRank), isBomb: true };
      }
    }
  }

  // 3) 单张 / 对子 / 三张
  if (count === 1) {
    return { type: 'single', key: effectiveRank(cards[0], levelRank), count: 1, cards: [...cards], isBomb: false };
  }
  if (count === 2) {
    if (naturals.length === 2 && naturals[0].rank === naturals[1].rank) {
      return { type: 'pair', key: effectiveRank(naturals[0], levelRank), count: 2, cards: [...cards], isBomb: false };
    }
    if (naturals.length === 1 && wilds.length === 1) {
      // 逢人配不可充当王：王 + 万能不是对王
      if (isJoker(naturals[0])) return null;
      return { type: 'pair', key: effectiveRank(naturals[0], levelRank), count: 2, cards: [...cards], isBomb: false };
    }
    if (naturals.length === 0 && wilds.length === 2) {
      // 两张红桃级牌本身就是一对级牌
      return { type: 'pair', key: 15.5, count: 2, cards: [...cards], isBomb: false };
    }
    return null;
  }
  if (count === 3) {
    if (naturals.length >= 1 && naturals.every((card) => card.rank === naturals[0].rank)) {
      // 逢人配不可充当王：万能参与的三张里不能有王
      if (wilds.length > 0 && naturals.some((card) => isJoker(card))) return null;
      return { type: 'triple', key: effectiveRank(naturals[0], levelRank), count: 3, cards: [...cards], isBomb: false };
    }
    return null;
  }

  // 4) 三带二
  if (count === 5) {
    const byRank = groupByRank(naturals);
    if (byRank.size === 2 && wilds.length === 0) {
      const counts = [...byRank.values()].map((g) => g.length).sort((a, b) => b - a);
      if (counts[0] === 3 && counts[1] === 2) {
        const tripleRank = [...byRank.entries()].find(([, g]) => g.length === 3)[0];
        return { type: 'triplePair', key: effectiveRank({ rank: tripleRank, suit: 'S' }, levelRank), count: 5, cards: [...cards], isBomb: false };
      }
    }
    // 万能牌补三带二：枚举（三张点数 t 用 nt 张自然 + wt 张万能，对子点数 p 用 np + wp），
    // wt+wp 必须恰好吃掉所有万能牌；万能参与的点数不能是王。同分取 key 更大的解释。
    if (wilds.length > 0) {
      // 两张万能牌本身就是一对级牌之外，也可共同充当一对任意非王点数：[3,3,3,万,万]
      if (wilds.length === 2 && naturals.length === 3
        && naturals.every((card) => card.rank === naturals[0].rank) && !isJoker(naturals[0])) {
        return {
          type: 'triplePair',
          key: effectiveRank(naturals[0], levelRank),
          count: 5,
          cards: [...cards],
          isBomb: false
        };
      }
      const groups = groupByRank(naturals);
      const entries = [...groups.entries()];
      const rankValue = (rank) => effectiveRank({ rank, suit: 'S' }, levelRank);
      const isJokerRank = (rank) => rank >= 16;
      const ways = [];
      for (const [tripleRank, tripleGroup] of entries) {
        for (const [pairRank, pairGroup] of entries) {
          if (tripleRank === pairRank) continue;
          const wildForTriple = 3 - tripleGroup.length;
          const wildForPair = 2 - pairGroup.length;
          if (wildForTriple < 0 || wildForPair < 0) continue;
          if (wildForTriple + wildForPair !== wilds.length) continue;
          if (wildForTriple > 0 && isJokerRank(tripleRank)) continue;
          if (wildForPair > 0 && isJokerRank(pairRank)) continue;
          ways.push({ tripleRank, pairRank, key: rankValue(tripleRank) });
        }
      }
      if (ways.length) {
        ways.sort((a, b) => b.key - a.key);
        const best = ways[0];
        const tripleCards = groups.get(best.tripleRank).slice(0, 3);
        const pairCards = groups.get(best.pairRank).slice(0, 2);
        const wildNeeded = 5 - tripleCards.length - pairCards.length;
        return {
          type: 'triplePair',
          key: best.key,
          count: 5,
          cards: [...tripleCards, ...pairCards, ...wilds.slice(0, wildNeeded)],
          isBomb: false
        };
      }
    }
  }

  // 5) 顺子与同花顺（5 连）：先同花顺后普通顺子
  if (count === 5) {
    const flush = identifyFlush(naturals, wilds, levelRank);
    if (flush) return flush;
    const straight = identifyStraight(naturals, wilds, levelRank);
    if (straight) return straight;
  }

  // 6) 连对（≥3 组连续对子，长度 3/4/5/6...）
  if (count % 2 === 0 && count >= 6) {
    const length = count / 2;
    const pairRun = identifyPairRun(naturals, wilds, length, levelRank);
    if (pairRun) return pairRun;
  }

  // 7) 钢板（≥2 组连续三张，长度 2/3/4...）
  if (count % 3 === 0 && count >= 6) {
    const length = count / 3;
    const tripleRun = identifyTripleRun(naturals, wilds, length, levelRank);
    if (tripleRun) return tripleRun;
  }

  return null;
}

export function typeOrder(type) {
  return TYPE_ORDER[type] ?? -1;
}
