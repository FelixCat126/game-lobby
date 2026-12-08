/**
 * 二十一点引擎（blackjackEngine.js）— 纯逻辑，不碰 DOM
 *
 * 规则：6 副牌牌靴、庄家软 17 停牌（S17）、庄家 peek 天牌（无保险）、
 * Blackjack 赔 3:2、加倍不限牌点（分牌后可加倍，分 A 除外）、
 * 可再分牌至多 4 手、分 A 只补一张且不再分。
 */

export const SHOE_DECKS = 6;
export const SHOE_TOTAL = SHOE_DECKS * 52;
/** 剩余不足 30% 时，本局结束后重洗 */
export const RESHUFFLE_LEFT = Math.floor(SHOE_TOTAL * 0.3);

export const SUITS = [
  { key: 'S', symbol: '♠', red: false },
  { key: 'H', symbol: '♥', red: true },
  { key: 'D', symbol: '♦', red: true },
  { key: 'C', symbol: '♣', red: false }
];
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function createShoe(rng = Math.random) {
  const cards = [];
  for (let deck = 0; deck < SHOE_DECKS; deck += 1) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        cards.push({ rank, suit });
      }
    }
  }
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export function cardValue(rank) {
  if (rank === 'A') {
    return 11;
  }
  if (rank === 'J' || rank === 'Q' || rank === 'K' || rank === '10') {
    return 10;
  }
  return Number(rank);
}

/** 点数与软硬：soft 表示有 A 仍按 11 计 */
export function handValue(cards) {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    total += cardValue(card.rank);
    if (card.rank === 'A') {
      aces += 1;
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return { total, soft: aces > 0 };
}

/** 天牌：首两张 21（分牌后的 21 不算） */
export function isNatural(cards) {
  return cards.length === 2 && handValue(cards).total === 21;
}

export function isPair(cards) {
  return cards.length === 2 && cardValue(cards[0].rank) === cardValue(cards[1].rank);
}

/** S17：庄家 17 点（含软 17）停牌 */
export function dealerShouldHit(cards) {
  return handValue(cards).total < 17;
}

/** 纯逻辑测试用：从随机牌池按 S17 规则模拟庄家补牌终局 */
export function dealerDraw(cards, rng = Math.random) {
  const next = [...cards];
  while (dealerShouldHit(next)) {
    const rank = RANKS[Math.floor(rng() * RANKS.length)];
    next.push({ rank, suit: SUITS[Math.floor(rng() * SUITS.length)] });
  }
  return next;
}

/**
 * 单手结算。返回 outcome（win/blackjack/push/lose/bust）与按注额计的净收益倍数 net。
 * blackjack 为 +1.5（3:2），win +1，push 0，lose/bust −1。
 */
export function settleHand(playerCards, dealerCards, { isSplitHand = false } = {}) {
  const player = handValue(playerCards);
  const dealer = handValue(dealerCards);
  const playerNatural = !isSplitHand && isNatural(playerCards);
  const dealerNatural = isNatural(dealerCards);

  if (player.total > 21) {
    return { outcome: 'bust', net: -1 };
  }
  if (playerNatural && dealerNatural) {
    return { outcome: 'push', net: 0 };
  }
  if (playerNatural) {
    return { outcome: 'blackjack', net: 1.5 };
  }
  if (dealerNatural) {
    return { outcome: 'lose', net: -1 };
  }
  if (dealer.total > 21 || player.total > dealer.total) {
    return { outcome: 'win', net: 1 };
  }
  if (player.total < dealer.total) {
    return { outcome: 'lose', net: -1 };
  }
  return { outcome: 'push', net: 0 };
}

/* ---------- 基本策略（S17 · 可加倍分牌 · 无投降） ---------- */

export const ACTION_LABELS = {
  hit: '要牌',
  stand: '停牌',
  double: '加倍',
  split: '分牌'
};

function hardAction(total, up, canDouble) {
  if (total >= 17) {
    return 'stand';
  }
  if (total >= 13) {
    return up <= 6 ? 'stand' : 'hit';
  }
  if (total === 12) {
    return up >= 4 && up <= 6 ? 'stand' : 'hit';
  }
  if (total === 11) {
    return canDouble && up <= 10 ? 'double' : 'hit'; // S17：对 A 要牌
  }
  if (total === 10) {
    return canDouble && up <= 9 ? 'double' : 'hit';
  }
  if (total === 9) {
    return canDouble && up >= 3 && up <= 6 ? 'double' : 'hit';
  }
  return 'hit';
}

function softAction(total, up, canDouble) {
  if (total >= 19) {
    return 'stand';
  }
  if (total === 18) {
    if (canDouble && up >= 3 && up <= 6) {
      return 'double';
    }
    return up === 2 || up === 7 || up === 8 ? 'stand' : 'hit';
  }
  if (total === 17) {
    return canDouble && up >= 3 && up <= 6 ? 'double' : 'hit';
  }
  if (total === 16 || total === 15) {
    return canDouble && up >= 4 && up <= 6 ? 'double' : 'hit';
  }
  if (total === 14 || total === 13) {
    return canDouble && up >= 5 && up <= 6 ? 'double' : 'hit';
  }
  return 'hit';
}

/**
 * 基本策略建议。dealerUp 为庄家明牌点数（A 记 11）。
 * canDouble / canSplit 反映资金与规则可行性；不可行的加倍/分牌自动回退到要牌。
 */
export function basicStrategy({ cards, dealerUp, canDouble = true, canSplit = false, isSplitHand = false }) {
  const value = handValue(cards);

  if (canSplit && isPair(cards)) {
    const v = cardValue(cards[0].rank);
    if (v === 11) {
      return 'split';
    }
    if (v === 9) {
      return dealerUp === 7 || dealerUp === 10 || dealerUp === 11 ? 'stand' : 'split';
    }
    if (v === 8) {
      return 'split';
    }
    if (v === 7) {
      return dealerUp <= 7 ? 'split' : hardAction(14, dealerUp, canDouble);
    }
    if (v === 6) {
      return dealerUp <= 6 ? 'split' : hardAction(12, dealerUp, canDouble);
    }
    if (v === 4) {
      return dealerUp === 5 || dealerUp === 6 ? 'split' : hardAction(8, dealerUp, canDouble);
    }
    if (v === 2 || v === 3) {
      return dealerUp <= 7 ? 'split' : hardAction(12, dealerUp, canDouble);
    }
    // 10 与 5 不分：10 对当硬 20 停牌，5 对当硬 10
  }

  if (isSplitHand && cards[0].rank === 'A' && cards.length === 2) {
    // 分 A 补牌后的常见情形没有决策点，此处仅为兜底
    return 'stand';
  }

  if (value.soft && cards.some((card) => card.rank === 'A')) {
    return softAction(value.total, dealerUp, canDouble);
  }
  return hardAction(value.total, dealerUp, canDouble);
}

/** 决策不可行时的回退（加倍→要牌，分牌→按点数硬解） */
export function fallbackAction(action, cards, dealerUp) {
  if (action === 'double') {
    return 'hit';
  }
  if (action === 'split') {
    const value = handValue(cards);
    return value.soft && cards.some((card) => card.rank === 'A')
      ? softAction(value.total, dealerUp, true)
      : hardAction(value.total, dealerUp, true);
  }
  return action;
}
