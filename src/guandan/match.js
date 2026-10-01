/**
 * 掼蛋整场管理（match.js）
 *
 * - 级数 2→A，逢人配为红桃级牌。
 * - 胜方升级：头游+二游升 3，头游+三游升 2，头游+末游升 1。
 * - 打 A 规则：本级为 A 时必须头游才能通关，否则退 A 重打（退回 A，不是降回 2）。
 * - 进贡/还贡：末游向头游进贡最大单牌（逢人配除外，级牌需进贡），头游还贡 ≤10 的牌。
 *   双下（同队末两名）则革命免贡。
 */

import { createDeck, shuffle, effectiveRank, isWildcard } from './cards.js';
import { createTable, teamOf } from './table.js';

export const LEVEL_SEQUENCE = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]; // 2,3,...,K,A(14)

export function createMatch(options = {}) {
  const startLevel = options.startLevel ?? 2;
  return {
    levelRank: startLevel,
    levels: [startLevel, startLevel], // 两队当前级数（实际全场共用一级，这里记录便于打 A 规则）
    round: 0,
    table: null,
    tribute: null, // { from, to, card, needReturn }
    history: [],
    champion: null, // 通关队
  };
}

export function deal(match, seed) {
  const deck = shuffle(createDeck());
  const hands = [[], [], [], []];
  for (let i = 0; i < deck.length; i += 1) {
    hands[i % 4].push(deck[i]);
  }
  match.round += 1;
  match.table = createTable(hands, match.levelRank, match.round % 4);
  return match.table;
}

/** 结算一局：返回进贡需求并更新级数 */
export function settleRound(match, result) {
  const { places, winnerTeam, levelUp } = result;
  const first = places[0];
  const last = places[3];
  const doubleDown = teamOf(places[2]) === teamOf(last) && teamOf(places[3]) === teamOf(last);

  // 级数推进
  const nextLevel = advanceLevel(match.levelRank, levelUp, match.levelRank === 14 && winnerTeam !== null);
  match.levels[winnerTeam] = nextLevel;

  // 打 A 规则：胜方到 A 后若未能头游则退 A
  if (match.levelRank === 14 && winnerTeam !== null) {
    // 头游即通关
    match.champion = winnerTeam;
    return { levelUp, nextLevel: null, champion: winnerTeam, tribute: null, doubleDown };
  }

  match.levelRank = nextLevel;

  // 进贡
  let tribute = null;
  if (!doubleDown && winnerTeam !== null) {
    const loserHand = match.table.hands[last];
    const biggest = biggestSingle(loserHand, match.levelRank);
    if (biggest) {
      tribute = {
        from: last,
        to: first,
        card: biggest,
        needReturn: true,
      };
    }
  }

  match.tribute = tribute;
  match.history.push({ places, winnerTeam, levelUp, nextLevel, doubleDown });
  return { levelUp, nextLevel, champion: null, tribute, doubleDown };
}

function advanceLevel(current, up) {
  const index = LEVEL_SEQUENCE.indexOf(current);
  const nextIndex = Math.min(LEVEL_SEQUENCE.length - 1, index + up);
  return LEVEL_SEQUENCE[nextIndex];
}

/** 从手牌找最大单牌（逢人配除外，级牌需进贡） */
function biggestSingle(hand, levelRank) {
  if (!hand || hand.length === 0) return null;
  const candidates = hand.filter((card) => !isWildcard(card, levelRank));
  if (candidates.length === 0) return null;
  let best = candidates[0];
  for (const card of candidates) {
    if (effectiveRank(card, levelRank) > effectiveRank(best, levelRank)) {
      best = card;
    }
  }
  return best;
}

/** 执行进贡（从 from 手牌移除 card，交给 to） */
export function applyTribute(match) {
  const tribute = match.tribute;
  if (!tribute) return null;
  const { from, to, card } = tribute;
  const fromHand = match.table.hands[from];
  const index = fromHand.findIndex((c) => c.id === card.id);
  if (index >= 0) {
    fromHand.splice(index, 1);
    match.table.hands[to].push(card);
  }
  return card;
}

/** 还贡：胜方选一张 ≤10 的牌回给败方 */
export function applyReturn(match, returnCard) {
  const tribute = match.tribute;
  if (!tribute || !returnCard) return false;
  if (returnCard.rank > 10) return false;
  const toHand = match.table.hands[tribute.to];
  const index = toHand.findIndex((c) => c.id === returnCard.id);
  if (index < 0) return false;
  toHand.splice(index, 1);
  match.table.hands[tribute.from].push(returnCard);
  match.tribute = null;
  return true;
}
