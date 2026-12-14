import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canPlayUnoCard,
  chooseUnoColor,
  chooseUnoMove,
  UNO_COLORS
} from '../src/unoAi.js';
import {
  chooseDominoMove,
  enumerateDominoMoves,
  inferMissingDominoNumbers,
  simulateDominoMove
} from '../src/dominoAi.js';

const rng = () => 0;
const card = (id, color, type = 'N', value) => ({
  id,
  color,
  type,
  ...(value === undefined ? {} : { value })
});
const piece = (a, b) => ({ a, b, id: `${a}-${b}` });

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

function dominoState(hand, options = {}) {
  return {
    hands: [[piece(3, 3)], hand],
    handCounts: [2, hand.length],
    current: 1,
    leftEnd: 6,
    rightEnd: 2,
    stock: [piece(0, 4)],
    stockCount: 0,
    passCount: 0,
    publicPasses: [],
    ...options
  };
}

function deepFreeze(value, seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

test('UNO 进阶档有普通牌可出时不滥用 +4，入门档保留原基线', () => {
  const state = unoState([
    card('number', 'red', 'N', 5),
    card('wild4', 'black', 'W4')
  ], { handCounts: [5, 2] });
  assert.equal(chooseUnoMove(state, 1, 1, rng).card.id, 'wild4');
  for (const level of [2, 3]) {
    assert.equal(chooseUnoMove(state, 1, level, rng).card.id, 'number');
  }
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
  ], { handCounts: [1, 3] });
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

test('多米诺完整枚举合法 {piece, side}，同牌接两端不丢选项', () => {
  const state = dominoState([piece(6, 2), piece(6, 5), piece(1, 1)]);
  const moves = enumerateDominoMoves(state, 1);
  assert.deepEqual(moves.map((move) => `${move.piece.id}:${move.side}`), [
    '6-2:left', '6-2:right', '6-5:left'
  ]);
  for (const move of moves) {
    const result = simulateDominoMove(state.hands[1], move, state.leftEnd, state.rightEnd);
    assert.ok(result.leftEnd >= 0 && result.rightEnd >= 0);
    assert.equal(result.hand.length, state.hands[1].length - 1);
  }
});

test('多米诺进阶档比较左右结果，选择能保留更多后续牌的右侧', () => {
  const state = dominoState([piece(6, 2), piece(6, 5), piece(6, 4), piece(6, 3)]);
  const move = chooseDominoMove(state, 1, 2, rng);
  assert.equal(move.piece.id, '6-2');
  assert.equal(move.side, 'right');
  const result = simulateDominoMove(state.hands[1], move, state.leftEnd, state.rightEnd);
  assert.equal(result.rightEnd, 6);
  assert.equal(enumerateDominoMoves({ ...state, ...result, hand: result.hand }, 1).length, 6);
});

test('多米诺进阶档保留数字链，同时仍会卸载高点双牌', () => {
  const connected = dominoState([piece(6, 6), piece(6, 5), piece(5, 4), piece(4, 3)], {
    leftEnd: 6,
    rightEnd: 6
  });
  assert.equal(chooseDominoMove(connected, 1, 2, rng).piece.id, '6-5');

  const doubles = dominoState([piece(6, 6), piece(5, 5)], { leftEnd: 6, rightEnd: 5 });
  assert.equal(chooseDominoMove(doubles, 1, 2, rng).piece.id, '6-6');
});

test('多米诺大师档利用公开过牌缺门阻挡对手，不偷看其手牌', () => {
  const state = dominoState([piece(6, 2), piece(6, 5)], {
    hands: [null, [piece(6, 2), piece(6, 5)]],
    handCounts: [2, 2],
    stock: null,
    stockCount: 0,
    publicPasses: [{ player: 0, leftEnd: 6, rightEnd: 2, stockCount: 0 }]
  });
  deepFreeze(state);
  assert.deepEqual([...inferMissingDominoNumbers(state, 0)].sort(), [2, 6]);
  assert.equal(chooseDominoMove(state, 1, 2, rng).piece.id, '6-5');
  const move = chooseDominoMove(state, 1, 3, rng);
  assert.equal(move.piece.id, '6-2');
  const result = simulateDominoMove(state.hands[1], move, 6, 2);
  assert.equal(result.leftEnd, 2);
  assert.equal(result.rightEnd, 2);
});

test('多米诺临近锁局时阻挡并降低剩余点数', () => {
  const state = dominoState([piece(2, 6), piece(2, 0)], {
    leftEnd: 2,
    rightEnd: 2,
    passCount: 1,
    publicPasses: [{ player: 0, leftEnd: 2, rightEnd: 2, stockCount: 0 }]
  });
  const move = chooseDominoMove(state, 1, 3, rng);
  assert.equal(move.piece.id, '2-6', '卸掉高点，保留低点的 2-0');
  const result = simulateDominoMove(state.hands[1], move, 2, 2);
  assert.equal(result.hand[0].a + result.hand[0].b, 2);
});

test('多米诺三档返回合法选择且不修改冻结局面', () => {
  const state = deepFreeze(dominoState([piece(6, 2), piece(6, 5), piece(1, 1)], {
    publicPasses: [{ player: 0, leftEnd: 6, rightEnd: 2, stockCount: 0 }]
  }));
  const legal = enumerateDominoMoves(state, 1);
  for (const level of [1, 2, 3]) {
    const move = chooseDominoMove(state, 1, level, rng);
    assert.ok(legal.some((candidate) => candidate.piece === move.piece && candidate.side === move.side));
  }
  assert.equal(chooseDominoMove({ ...state, hands: [[], [piece(1, 1)]] }, 1, 3, rng), null);
});
