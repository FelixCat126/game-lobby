/**
 * 掼蛋整场管理（match.js）
 *
 * - 级数 2→A，逢人配为红桃级牌。
 * - 胜方升级：头游+二游升 3，头游+三游升 2，头游+末游升 1。
 * - 打 A 规则：本级为 A 时必须头游才能通关，否则退 A 重打（退回 A，不是降回 2）。
 * - 进贡/还贡：末游向头游进贡最大单牌（逢人配除外，级牌需进贡），头游还贡 ≤10 的牌。
 *   双下（同队末两名）则革命免贡。
 * - 贡后首出：正常进贡由进贡者（末游）首出；双下革命免贡由头游首出。
 *   还贡方没有 ≤10 的牌时免还贡（显式记录，不静默交换）。
 */

import { createDeck, shuffle, effectiveRank, isWildcard } from './cards.js';
import { createTable, teamOf } from './table.js';

export const LEVEL_SEQUENCE = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]; // 2,3,...,K,A(14)

export function createMatch(options = {}) {
  const startLevel = options.startLevel ?? 2;
  const match = {
    levels: [startLevel, startLevel], // 两队各自级数（独立推进）
    dealerTeam: 0, // 本局按该队的级数打（上局胜方）
    round: 0,
    table: null,
    tribute: null, // { from, to, needReturn }
    nextLead: null, // 下一局首出座位（贡后首出规则）
    history: [],
    champion: null, // 通关队
    get levelRank() {
      return this.levels[this.dealerTeam];
    },
  };
  return match;
}

export function deal(match, seed) {
  // 支持数字种子或 rng 函数；不传时保持线上随机发牌
  let rng = Math.random;
  if (typeof seed === 'function') rng = seed;
  else if (Number.isFinite(seed)) {
    let value = seed >>> 0;
    rng = () => {
      value = (value * 1664525 + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }
  const deck = shuffle(createDeck(), rng);
  const hands = [[], [], [], []];
  for (let i = 0; i < deck.length; i += 1) {
    hands[i % 4].push(deck[i]);
  }
  match.round += 1;
  const startSeat = Number.isFinite(match.nextLead) ? match.nextLead : match.round % 4;
  match.nextLead = null; // 只对本局生效
  match.table = createTable(hands, match.levelRank, startSeat);
  return match.table;
}

/** 结算一局：返回进贡需求并更新级数 */
export function settleRound(match, result) {
  const { places, winnerTeam, levelUp } = result;
  const first = places[0];
  const last = places[3];
  const doubleDown = teamOf(places[2]) === teamOf(last) && teamOf(places[3]) === teamOf(last);
  const playedLevel = match.levelRank;

  // 打 A 规则：只有打 A 的一队（级数为 14 的队）自己头游才通关
  if (playedLevel === 14 && match.levels[winnerTeam] === 14 && teamOf(first) === winnerTeam) {
    match.champion = winnerTeam;
    match.tribute = null;
    match.nextLead = null;
    match.history.push({ places, winnerTeam, levelUp, nextLevel: null, doubleDown, champion: winnerTeam });
    return { levelUp, nextLevel: null, champion: winnerTeam, tribute: null, doubleDown, nextLead: null };
  }

  // 胜方按自身级数推进；败方级数不动（打 A 失败留在 A）
  const nextLevel = advanceLevel(match.levels[winnerTeam], levelUp);
  match.levels[winnerTeam] = nextLevel;
  match.dealerTeam = winnerTeam; // 下一局按胜方级数打

  // 进贡：只记录方向，牌在下一局发牌后从新手牌里取（G2）。
  // 贡后首出：正常进贡由进贡者首出；双下革命免贡由头游首出。
  let tribute = null;
  let nextLead;
  if (!doubleDown && winnerTeam !== null) {
    tribute = { from: last, to: first, needReturn: true };
    nextLead = last;
  } else {
    nextLead = first;
  }

  match.tribute = tribute;
  match.nextLead = nextLead;
  match.history.push({ places, winnerTeam, levelUp, nextLevel, doubleDown });
  return { levelUp, nextLevel, champion: null, tribute, doubleDown, nextLead };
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

/** 执行进贡：发牌后从进贡方新手牌里取最大单牌（除逢人配）交给对方 */
export function applyTribute(match) {
  const tribute = match.tribute;
  if (!tribute) return null;
  const { from, to } = tribute;
  const card = biggestSingle(match.table.hands[from], match.levelRank);
  if (!card) return null;
  const fromHand = match.table.hands[from];
  const index = fromHand.findIndex((c) => c.id === card.id);
  if (index >= 0) {
    fromHand.splice(index, 1);
    match.table.hands[to].push(card);
    match.table.log.push({ seat: from, type: 'tribute', card, to });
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
  match.table.log.push({ seat: tribute.to, type: 'return', card: returnCard, to: tribute.from });
  match.tribute = null;
  return true;
}
