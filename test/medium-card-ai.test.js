import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canPlayUnoCard,
  chooseUnoColor,
  chooseUnoMove,
  UNO_COLORS
} from '../src/unoAi.js';

const rng = () => 0;
const card = (id, color, type = 'N', value) => ({
  id,
  color,
  type,
  ...(value === undefined ? {} : { value })
});

function unoState(hand, options = {}) {
  const counts = options.handCounts || [4, hand.length + 2];
  return {
    hands: [[card('secret', 'blue', 'N', 8)], hand],
    handCounts: counts,
    playerCount: counts.length,
    current: 1,
    direction: 1,
    top: card('top', 'red', 'N', 0),
    discard: [card('top', 'red', 'N', 0)],
    ...options
  };
}


function deepFreeze(value, seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

test('UNO 有其他同色牌时不能出 +4，三档均选择合法普通牌', () => {
  const state = unoState([
    card('number', 'red', 'N', 5),
    card('wild4', 'black', 'W4')
  ], { handCounts: [5, 2] });
  for (const level of [1, 2, 3]) {
    assert.equal(chooseUnoMove(state, 1, level, rng).card.id, 'number');
  }
});

test('UNO +4 只能在没有其他同色牌时打出，AI 不会违规出 +4', () => {
  const top = card('top', 'red', 'N', 0);
  const wild4 = card('w4', 'black', 'W4');
  const withRed = [card('red5', 'red', 'N', 5), wild4];
  assert.equal(canPlayUnoCard(wild4, top, withRed), false, '有其他红色牌时不能出 +4');
  const noRed = [card('blue5', 'blue', 'N', 5), wild4];
  assert.equal(canPlayUnoCard(wild4, top, noRed), true, '没有其他红色牌时可以出 +4');
  const state = unoState(withRed, { top });
  assert.equal(chooseUnoMove(state, 1, 3, rng).card.id, 'red5', '大师不会在有同色牌时违规出 +4');
});

test('UNO 下家一张时提高攻击牌优先级', () => {
  const state = unoState([
    card('number', 'red', 'N', 5),
    card('draw2', 'red', 'D2'),
    card('wild4', 'black', 'W4')
  ], { handCounts: [1, 3] });
  for (const level of [2, 3]) {
    const move = chooseUnoMove(state, 1, level, rng);
    assert.equal(move.card.id, 'draw2', '攻击下家，同时保留 +4 应急');
  }

  const onlyWildAttack = unoState([
    card('number', 'red', 'N', 5),
    card('wild4', 'black', 'W4')
  ], { top: card('top', 'blue', 'N', 0), handCounts: [1, 3] });
  assert.equal(chooseUnoMove(onlyWildAttack, 1, 2, rng).card.id, 'wild4');
});

test('UNO 大师档按反转后的实际受害者比较功能牌', () => {
  const hand = [card('reverse', 'red', 'R'), card('skip', 'red', 'S')];
  const forward = unoState(hand, { handCounts: [5, 3, 1], direction: 1 });
  const backward = unoState(hand, { handCounts: [5, 3, 1], direction: -1 });
  assert.equal(chooseUnoMove(forward, 1, 3, rng).card.id, 'skip');
  assert.equal(chooseUnoMove(backward, 1, 3, rng).card.id, 'reverse');
});

test('UNO 选色兼顾功能卸载和连续出牌，不只比较颜色张数', () => {
  const remaining = [
    card('red9', 'red', 'N', 9),
    card('red0', 'red', 'N', 0),
    card('green-draw', 'green', 'D2'),
    card('green5', 'green', 'N', 5)
  ];
  assert.equal(chooseUnoColor(remaining, 3, rng), 'green');
  const state = unoState([card('wild', 'black', 'W'), ...remaining], {
    top: card('top', 'blue', 'N', 4),
    handCounts: [4, 5]
  });
  const move = chooseUnoMove(state, 1, 3, rng);
  assert.equal(move.card.id, 'wild');
  assert.equal(move.chosenColor, 'green');
});

test('UNO 三档都只返回合法牌和合法颜色，且不修改原状态', () => {
  const state = deepFreeze(unoState([
    card('red5', 'red', 'N', 5),
    card('blue0', 'blue', 'N', 0),
    card('wild', 'black', 'W'),
    card('wild4', 'black', 'W4')
  ]));
  for (const level of [1, 2, 3]) {
    const move = chooseUnoMove(state, 1, level, rng);
    assert.ok(move);
    assert.ok(state.hands[1].includes(move.card));
    assert.ok(canPlayUnoCard(move.card, state.top));
    assert.ok(UNO_COLORS.includes(move.chosenColor));
    assert.equal(move.card.chosenColor, undefined);
  }
  const noMove = unoState([card('blue8', 'blue', 'N', 8)]);
  assert.equal(chooseUnoMove(noMove, 1, 3, rng), null);
});

test('UNO 决策不需要读取对手手牌内容', () => {
  const state = {
    hands: [null, [card('red5', 'red', 'N', 5)]],
    handCounts: [1, 1],
    playerCount: 2,
    current: 1,
    top: card('top', 'red', 'N', 0)
  };
  assert.equal(chooseUnoMove(state, 1, 3, rng).card.id, 'red5');
});
