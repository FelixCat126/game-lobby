import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createShoe,
  cardValue,
  handValue,
  isNatural,
  isPair,
  dealerShouldHit,
  dealerDraw,
  settleHand,
  basicStrategy,
  fallbackAction,
  SHOE_TOTAL,
  RESHUFFLE_LEFT,
  SUITS
} from '../src/blackjackEngine.js';

const c = (rank) => ({ rank, suit: SUITS[0] });
const hand = (ranks) => ranks.map(c);

test('牌靴组成完整无重复', () => {
  const shoe = createShoe();
  assert.equal(shoe.length, SHOE_TOTAL);
  const seen = new Map();
  for (const card of shoe) {
    const key = `${card.rank}${card.suit.key}`;
    seen.set(key, (seen.get(key) || 0) + 1);
  }
  assert.equal(seen.size, 52);
  for (const count of seen.values()) {
    assert.equal(count, 6);
  }
  assert.ok(RESHUFFLE_LEFT > 0 && RESHUFFLE_LEFT < SHOE_TOTAL);
});

test('手牌点数与软硬', () => {
  assert.deepEqual(handValue(hand(['A', '7'])), { total: 18, soft: true });
  assert.deepEqual(handValue(hand(['A', '7', '9'])), { total: 17, soft: false });
  assert.deepEqual(handValue(hand(['K', 'Q'])), { total: 20, soft: false });
  assert.deepEqual(handValue(hand(['A', 'A'])), { total: 12, soft: true });
  assert.deepEqual(handValue(hand(['A', 'A', 'A'])), { total: 13, soft: true });
  assert.deepEqual(handValue(hand(['A', 'A', 'A', 'A', 'A', 'A', 'A', 'A'])), { total: 18, soft: true });
  assert.deepEqual(handValue(hand(['9', '7'])), { total: 16, soft: false });
});

test('天牌判定（分牌后的 21 不算）', () => {
  assert.equal(isNatural(hand(['A', 'K'])), true);
  assert.equal(isNatural(hand(['7', '7', '7'])), false);
  assert.equal(isNatural(hand(['A', 'A'])), false);
});

test('对子判定按点数（10J/QK 混合算对）', () => {
  assert.equal(isPair(hand(['K', 'Q'])), true);
  assert.equal(isPair(hand(['5', '5'])), true);
  assert.equal(isPair(hand(['5', '6'])), false);
  assert.equal(isPair(hand(['A', 'K'])), false);
});

test('S17：庄家软 17 停牌', () => {
  assert.equal(dealerShouldHit(hand(['A', '6'])), false);
  assert.equal(dealerShouldHit(hand(['A', '3', '3'])), false);
  assert.equal(dealerShouldHit(hand(['10', '6'])), true);
  assert.equal(dealerShouldHit(hand(['10', '7'])), false);
  assert.equal(dealerShouldHit(hand(['2', '2', '2'])), true);
});

test('庄家补牌到 17 点收手', () => {
  const final = dealerDraw(hand(['10', '6']), () => 0); // 恒抽 A
  const value = handValue(final);
  assert.ok(value.total >= 17);
  const standing = dealerDraw(hand(['K', 'Q']));
  assert.equal(handValue(standing).total, 20);
});

test('结算：天牌 3:2、分牌 21 只算普通胜', () => {
  assert.deepEqual(settleHand(hand(['A', 'K']), hand(['10', 'Q'])), { outcome: 'blackjack', net: 1.5 });
  assert.deepEqual(settleHand(hand(['A', 'K']), hand(['A', 'K'])), { outcome: 'push', net: 0 });
  assert.deepEqual(
    settleHand(hand(['A', 'K']), hand(['9', '9']), { isSplitHand: true }),
    { outcome: 'win', net: 1 }
  );
  assert.deepEqual(settleHand(hand(['10', '6', 'K']), hand(['10', '7'])), { outcome: 'bust', net: -1 });
  assert.deepEqual(settleHand(hand(['K', 'Q']), hand(['10', '7', '8'])), { outcome: 'win', net: 1 });
  assert.deepEqual(settleHand(hand(['K', 'Q']), hand(['10', 'Q'])), { outcome: 'push', net: 0 });
  assert.deepEqual(settleHand(hand(['K', 'Q']), hand(['A', 'K'])), { outcome: 'lose', net: -1 });
});

test('基本策略：硬牌', () => {
  const s = (ranks, up, opts = {}) => basicStrategy({ cards: hand(ranks), dealerUp: up, canDouble: true, canSplit: true, ...opts });
  assert.equal(s(['10', '6'], 10), 'hit');
  assert.equal(s(['10', '6'], 6), 'stand');
  assert.equal(s(['10', '6'], 2), 'stand'); // 硬 13-16 对 2-6 都停牌
  assert.equal(s(['7', '5'], 2), 'hit');
  assert.equal(s(['7', '5'], 6), 'stand');
  assert.equal(s(['7', '4'], 11), 'hit'); // S17 对 A 要牌
  assert.equal(s(['7', '4'], 10), 'double');
  assert.equal(s(['7', '2'], 6), 'double');
  assert.equal(s(['5', '4'], 6), 'double'); // 硬 9 对 3-6 加倍
  assert.equal(s(['5', '4'], 2), 'hit');
  assert.equal(s(['10', '7'], 10), 'stand');
  assert.equal(s(['9', '9'], 6), 'split'); // 9 对对 2-6/8/9 分牌
});

test('基本策略：软牌', () => {
  const s = (ranks, up, opts = {}) => basicStrategy({ cards: hand(ranks), dealerUp: up, canDouble: true, canSplit: true, ...opts });
  assert.equal(s(['A', '7'], 9), 'hit');
  assert.equal(s(['A', '7'], 7), 'stand');
  assert.equal(s(['A', '7'], 2), 'stand');
  assert.equal(s(['A', '7'], 5), 'double');
  assert.equal(s(['A', '7'], 8), 'stand');
  assert.equal(s(['A', '6'], 3), 'double');
  assert.equal(s(['A', '6'], 2), 'hit');
  assert.equal(s(['A', '3'], 6), 'double');
  assert.equal(s(['A', '3'], 5), 'double'); // A2/A3 对 5-6 加倍
  assert.equal(s(['A', '8'], 6), 'stand'); // S19 永远停牌（S17）
  assert.equal(s(['A', '4'], 4), 'double'); // A4/A5 对 4-6 加倍
  assert.equal(s(['A', '4'], 5), 'double');
});

test('基本策略：对子', () => {
  const s = (ranks, up, opts = {}) => basicStrategy({ cards: hand(ranks), dealerUp: up, canDouble: true, canSplit: true, ...opts });
  assert.equal(s(['A', 'A'], 11), 'split');
  assert.equal(s(['8', '8'], 10), 'split');
  assert.equal(s(['8', '8'], 2), 'split');
  assert.equal(s(['K', 'Q'], 6), 'stand'); // 10 对不分
  assert.equal(s(['5', '5'], 6), 'double'); // 5 对当硬 10
  assert.equal(s(['9', '9'], 7), 'stand');
  assert.equal(s(['9', '9'], 8), 'split');
  assert.equal(s(['9', '9'], 2), 'split');
  assert.equal(s(['7', '7'], 7), 'split');
  assert.equal(s(['7', '7'], 8), 'hit');
  assert.equal(s(['6', '6'], 6), 'split');
  assert.equal(s(['6', '6'], 7), 'hit');
  assert.equal(s(['4', '4'], 5), 'split');
  assert.equal(s(['4', '4'], 6), 'split');
  assert.equal(s(['4', '4'], 9), 'hit');
  assert.equal(s(['3', '3'], 8), 'hit');
  assert.equal(s(['2', '2'], 3), 'split');
  assert.equal(s(['2', '2'], 8), 'hit');
});

test('不可行动作自动回退', () => {
  const s = (ranks, up, opts = {}) => basicStrategy({ cards: hand(ranks), dealerUp: up, canDouble: true, canSplit: true, ...opts });
  assert.equal(s(['A', '7'], 5, { canDouble: false }), 'hit'); // 不能加倍时软 18 对 5 要牌
  assert.equal(s(['7', '4'], 10, { canDouble: false }), 'hit');
  assert.equal(s(['8', '8'], 10, { canSplit: false }), 'hit'); // 不能分时按硬 16
  assert.equal(s(['A', 'A'], 11, { canSplit: false }), 'hit'); // 软 12
  assert.equal(fallbackAction('double', hand(['7', '4']), 10), 'hit');
});

test('卡牌点数表', () => {
  assert.equal(cardValue('A'), 11);
  assert.equal(cardValue('10'), 10);
  assert.equal(cardValue('K'), 10);
  assert.equal(cardValue('7'), 7);
  assert.equal(cardValue('2'), 2);
});
