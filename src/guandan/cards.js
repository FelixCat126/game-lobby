/**
 * 掼蛋牌定义与工具（江苏规则，2 副牌 108 张）
 *
 * 牌结构：{ suit: 'S'|'H'|'D'|'C'|'JOKER', rank: 3..15, id }
 * rank 顺序：3<4<...<K<A<2<小王<大王（2 与大小王在级数=2 时另有级牌加成，见 table 层）
 * 级牌由 match 层给出，引擎函数以参数接收，便于测试。
 */

export const SUITS = [
  { key: 'S', symbol: '♠', red: false, order: 0 },
  { key: 'H', symbol: '♥', red: true, order: 1 },
  { key: 'D', symbol: '♦', red: true, order: 2 },
  { key: 'C', symbol: '♣', red: false, order: 3 }
];

export const SUIT_BY_KEY = Object.fromEntries(SUITS.map((suit) => [suit.key, suit]));

export const RANKS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]; // 11=J 12=Q 13=K 14=A 15=2
export const JOKER_RANKS = { small: 16, big: 17 }; // 小王16 大王17

export const RANK_LABELS = {
  3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
  11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2', 16: '小王', 17: '大王'
};

/** 级牌的有效点数：在比较牌型大小时，级牌 > A，仅次于王 */
export function effectiveRank(card, levelRank) {
  if (card.rank === 16) return 16; // 小王
  if (card.rank === 17) return 17; // 大王
  if (card.rank === levelFaceRank(levelRank)) return 15.5; // 级牌 > A(14) < 小王(16)
  return card.rank;
}

export function isJoker(card) {
  return card.rank >= 16;
}

/** 创建两副牌（108 张） */
export function createDeck() {
  const deck = [];
  let id = 0;
  for (let copy = 0; copy < 2; copy += 1) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        deck.push({ suit: suit.key, rank, id: id += 1 });
      }
    }
    deck.push({ suit: 'JOKER', rank: JOKER_RANKS.small, id: id += 1 });
    deck.push({ suit: 'JOKER', rank: JOKER_RANKS.big, id: id += 1 });
  }
  return deck;
}

export function shuffle(deck, rng = Math.random) {
  const next = [...deck];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

/** 逢人配：当前级数那张红桃牌 */
function levelFaceRank(levelRank) {
  return levelRank === 2 ? 15 : levelRank; // 牌面无 2（2 存为 15）
}

export function isWildcard(card, levelRank) {
  return card.suit === 'H' && card.rank === levelFaceRank(levelRank);
}

export function cardLabel(card) {
  return `${SUIT_BY_KEY[card.suit]?.symbol ?? ''}${RANK_LABELS[card.rank]}`;
}
