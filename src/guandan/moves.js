/**
 * 掼蛋合法出牌枚举（moves.js）
 *
 * - enumerateMoves(hand, levelRank)：生成手牌全部可出的牌型（去重）。
 * - enumerateBeats(hand, currentCombo, levelRank)：手牌中能压住 currentCombo 的出牌。
 * 定向枚举（按点数分组 + 滑动窗口），27 张手牌单次 < 1ms。
 */

import { identify } from './combos.js';
import { canBeat } from './beats.js';
import { isWildcard, effectiveRank, isJoker } from './cards.js';

function groupByRank(cards) {
  const groups = new Map();
  for (const card of cards) {
    if (!groups.has(card.rank)) groups.set(card.rank, []);
    groups.get(card.rank).push(card);
  }
  return [...groups.entries()].sort((a, b) => a[0] - b[0]);
}

/** 从一组同点牌里取 n 张（优先不含万能牌，用于组合牌型；万能单独补） */
function take(group, n) {
  return group.slice(0, n);
}

/** 组合枚举主体：把同一组（点数 + 可选万能）按牌型长度枚举 */
function* enumerateGroups(cards, wilds, levelRank) {
  const groups = groupByRank(cards.filter((card) => !isWildcard(card, levelRank)));

  // 单张：所有牌（含万能单出）
  for (const card of cards) {
    yield [card];
  }

  // 天王炸：四王（两小两大）
  const jokers = cards.filter((card) => isJoker(card));
  if (jokers.length === 4) {
    yield jokers;
  }

  // 对子 / 三张：自然牌 + 万能补齐
  for (const [rank, group] of groups) {
    for (const size of [2, 3]) {
      const maxNatural = Math.min(size, group.length);
      for (let naturalCount = Math.max(0, size - wilds.length); naturalCount <= maxNatural; naturalCount += 1) {
        const deficit = size - naturalCount;
        if (deficit > wilds.length) continue;
        yield [...take(group, naturalCount), ...wilds.slice(0, deficit)];
      }
    }
    // 炸弹（≥4 张）：逢人配不可充当炸弹成员，只能用自然牌
    for (let size = 4; size <= 8; size += 1) {
      if (group.length >= size) yield take(group, size);
    }
  }

  // 万能补对子：万能牌 + 任意单张
  if (wilds.length > 0) {
    for (const card of cards.filter((c) => !isWildcard(c, levelRank))) {
      yield [card, wilds[0]];
    }
  }

  // 三带二
  for (const [tripleRank, tripleGroup] of groups) {
    for (const [pairRank, pairGroup] of groups) {
      if (pairRank === tripleRank) continue;
      const tripleSize = Math.min(3, tripleGroup.length + wilds.length);
      const pairSize = Math.min(2, pairGroup.length + wilds.length);
      if (tripleSize === 3 && pairSize === 2) {
        const ways = [
          { triple: take(tripleGroup, 3), pair: take(pairGroup, 2), wild: [] },
        ];
        if (tripleGroup.length < 3 && wilds.length >= 3 - tripleGroup.length) {
          ways.push({ triple: take(tripleGroup, tripleGroup.length), pair: take(pairGroup, 2), wild: wilds.slice(0, 3 - tripleGroup.length) });
        }
        if (pairGroup.length < 2 && wilds.length >= 2 - pairGroup.length) {
          ways.push({ triple: take(tripleGroup, 3), pair: take(pairGroup, pairGroup.length), wild: wilds.slice(0, 2 - pairGroup.length) });
        }
        for (const way of ways) {
          const total = way.triple.length + way.pair.length + way.wild.length;
          if (total === 5 && way.triple.length + way.wild.length >= 3) {
            yield [...way.triple, ...way.pair, ...way.wild];
          }
        }
      }
    }
  }
}

/** 枚举连续牌型：顺子/连对/钢板/同花顺（含万能填充） */
function* enumerateRuns(cards, wilds, levelRank) {
  const naturals = cards.filter((card) => !isWildcard(card, levelRank) && card.rank < 15);
  const byRank = groupByRank(naturals);
  const wildCount = wilds.length;
  const maxRank = 14;

  // 顺子：5 连。对每个起点，枚举自然牌的任意子集 + 万能补齐（万能可顶替任意 rank，含已有点）
  for (let start = 3; start <= maxRank - 4; start += 1) {
    const windowRanks = [];
    for (let r = start; r < start + 5; r += 1) windowRanks.push(r);

    // 窗口内必须至少有 5-wildCount 个不同 rank 存在自然牌，否则跳过
    const presentRanks = windowRanks.filter((r) => byRank.some(([rank]) => rank === r));
    if (presentRanks.length < 5 - wildCount) continue;

    const naturalPool = [];
    for (const r of windowRanks) {
      const group = byRank.find(([rank]) => rank === r);
      if (group) naturalPool.push(...group[1]);
    }
    if (naturalPool.length === 0) continue;

    // 自然牌子集 0..5 张，万能补齐。去重集合避免 identify 重复计算同一组牌。
    const n = naturalPool.length;
    const emitted = new Set();
    for (let mask = 0; mask < (1 << n); mask += 1) {
      const naturalCards = [];
      for (let i = 0; i < n; i += 1) {
        if (mask & (1 << i)) naturalCards.push(naturalPool[i]);
      }
      if (naturalCards.length > 5) continue;
      const deficit = 5 - naturalCards.length;
      if (deficit > wildCount) continue;
      const cards = deficit === 0
        ? naturalCards
        : [...naturalCards, ...wilds.slice(0, deficit)];
      const key = cards.map((card) => card.id).sort((a, b) => a - b).join(',');
      if (emitted.has(key)) continue;
      emitted.add(key);
      yield cards;
    }
  }

  // 同花顺：5 连同花色
  const bySuit = new Map();
  for (const card of naturals) {
    if (!bySuit.has(card.suit)) bySuit.set(card.suit, []);
    bySuit.get(card.suit).push(card);
  }
  for (const [suit, suitCards] of bySuit) {
    const suitByRank = new Map();
    for (const card of suitCards) {
      if (!suitByRank.has(card.rank)) suitByRank.set(card.rank, []);
      suitByRank.get(card.rank).push(card);
    }
    for (let start = 3; start <= maxRank - 4; start += 1) {
      const windowRanks = [];
      for (let r = start; r < start + 5; r += 1) windowRanks.push(r);
      const missing = windowRanks.filter((r) => !suitByRank.has(r));
      if (missing.length > wildCount) continue;

      const options = windowRanks.map((r) => suitByRank.get(r) ?? []);
      const wildNeeded = missing.length;
      const wildPool = wilds.slice(0, wildNeeded);

      const combinations = [[]];
      for (const group of options) {
        const next = [];
        if (group.length === 0) {
          for (const combo of combinations) next.push(combo);
        } else {
          for (const card of group) {
            for (const combo of combinations) {
              next.push([...combo, card]);
            }
          }
        }
        combinations.length = 0;
        combinations.push(...next);
      }

      for (const combo of combinations) {
        if (combo.length + wildNeeded !== 5) continue;
        yield [...combo, ...wildPool];
      }
    }
  }

  // 连对：≥3 组连续对子
  const pairRanks = byRank.filter(([, group]) => group.length >= 2).map(([rank]) => rank);
  for (let length = 3; length <= 6; length += 1) {
    for (let start = 3; start <= maxRank - length + 1; start += 1) {
      const windowRanks = [];
      for (let r = start; r < start + length; r += 1) windowRanks.push(r);
      const missing = windowRanks.filter((r) => !pairRanks.includes(r));
      if (missing.length * 2 > wildCount) continue;
      if (missing.length === 0) {
        const cards = [];
        for (const r of windowRanks) {
          const group = byRank.find(([rank]) => rank === r)[1];
          cards.push(...take(group, 2));
        }
        yield cards;
      } else if (missing.length * 2 <= wildCount) {
        const cards = [];
        let wildUsed = 0;
        for (const r of windowRanks) {
          if (pairRanks.includes(r)) {
            const group = byRank.find(([rank]) => rank === r)[1];
            cards.push(...take(group, 2));
          } else {
            cards.push(...wilds.slice(wildUsed, wildUsed + 2));
            wildUsed += 2;
          }
        }
        if (wildUsed === missing.length * 2) {
          yield cards;
        }
      }
    }
  }

  // 钢板：≥2 组连续三张
  const tripleRanks = byRank.filter(([, group]) => group.length >= 3).map(([rank]) => rank);
  for (let length = 2; length <= 4; length += 1) {
    for (let start = 3; start <= maxRank - length + 1; start += 1) {
      const windowRanks = [];
      for (let r = start; r < start + length; r += 1) windowRanks.push(r);
      const missing = windowRanks.filter((r) => !tripleRanks.includes(r));
      if (missing.length * 3 > wildCount) continue;
      if (missing.length === 0) {
        const cards = [];
        for (const r of windowRanks) {
          const group = byRank.find(([rank]) => rank === r)[1];
          cards.push(...take(group, 3));
        }
        yield cards;
      } else if (missing.length * 3 <= wildCount) {
        const cards = [];
        let wildUsed = 0;
        for (const r of windowRanks) {
          if (tripleRanks.includes(r)) {
            const group = byRank.find(([rank]) => rank === r)[1];
            cards.push(...take(group, 3));
          } else {
            cards.push(...wilds.slice(wildUsed, wildUsed + 3));
            wildUsed += 3;
          }
        }
        if (wildUsed === missing.length * 3) {
          yield cards;
        }
      }
    }
  }
}

/** 枚举手牌全部可出牌型（去重）。 */
export function enumerateMoves(hand, levelRank) {
  const wilds = hand.filter((card) => isWildcard(card, levelRank));
  const seen = new Set();
  const results = [];

  const push = (cards) => {
    if (cards.length === 0) return;
    const key = cards.map((card) => card.id).sort((a, b) => a - b).join(',');
    if (seen.has(key)) return;
    const combo = identify(cards, levelRank);
    if (!combo) return;
    seen.add(key);
    results.push(combo);
  };

  for (const cards of enumerateGroups(hand, wilds, levelRank)) {
    push(cards);
  }
  for (const cards of enumerateRuns(hand, wilds, levelRank)) {
    push(cards);
  }

  return results;
}

/** 枚举手牌中能压住 currentCombo 的出牌。 */
export function enumerateBeats(hand, currentCombo, levelRank) {
  const all = enumerateMoves(hand, levelRank);
  return all.filter((combo) => canBeat(combo, currentCombo, levelRank));
}

/** 手牌按掼蛋常规排序：点数升序，级牌靠后，王最后，同点按花色排 */
export function sortHand(hand, levelRank) {
  return [...hand].sort((a, b) => {
    const ea = effectiveRank(a, levelRank);
    const eb = effectiveRank(b, levelRank);
    if (ea !== eb) return ea - eb;
    const sa = a.suit === 'JOKER' ? 9 : ['S', 'H', 'D', 'C'].indexOf(a.suit);
    const sb = b.suit === 'JOKER' ? 9 : ['S', 'H', 'D', 'C'].indexOf(b.suit);
    return sa - sb;
  });
}
