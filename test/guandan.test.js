import test from 'node:test';
import assert from 'node:assert/strict';
import { identify } from '../src/guandan/combos.js';
import { canBeat } from '../src/guandan/beats.js';
import { enumerateMoves } from '../src/guandan/moves.js';

// 便捷造牌：S3 表示黑桃 3；JH 表示红桃 J；SJOKER/BOKER 大小王
function makeCard(spec, id) {
  if (spec === 'SJOKER') return { suit: 'JOKER', rank: 16, id: id ?? 1 };
  if (spec === 'BJOKER') return { suit: 'JOKER', rank: 17, id: id ?? 1 };
  const suit = spec.slice(-1);
  const rankPart = spec.slice(0, -1);
  const ranks = {
    '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10,
    J: 11, Q: 12, K: 13, A: 14, '2': 15
  };
  return { suit, rank: ranks[rankPart], id: id ?? 1 };
}

const LEVEL = 5; // 级牌 5，逢人配为红桃 5

function id(cards) {
  return identify(cards.map((spec, i) => makeCard(spec, i + 1)), LEVEL);
}

test('单张识别与级牌加成', () => {
  const combo = id(['AS']);
  assert.equal(combo.type, 'single');
  assert.equal(combo.key, 14);

  const level = id(['5S']); // 级牌单张，> A
  assert.equal(level.type, 'single');
  assert.ok(level.key > 14 && level.key < 16);
});

test('对子：自然 + 逢人配', () => {
  assert.equal(id(['5H', '9S']).type, 'pair'); // 红桃5 是逢人配
  assert.equal(id(['AH', 'AD']).type, 'pair');
  assert.equal(id(['9S', '9D', 'JH']), null); // 三张不同点不能成对
});

test('三张', () => {
  assert.equal(id(['9S', '9D', '9H']).type, 'triple');
  assert.equal(id(['9S', '9D', '5H']).type, 'triple'); // 万能牌补三张
  assert.equal(id(['KS', 'KH', 'QD']), null);
});

test('三带二', () => {
  assert.equal(id(['9S', '9D', '9H', 'AS', 'AD']).type, 'triplePair');
  assert.equal(id(['9S', '9D', '9H', 'AS', '5H']).type, 'triplePair'); // 万能牌补对子
  assert.equal(id(['9S', '9D', 'AS', 'AD', '5H']).type, 'triplePair'); // 万能牌补三张
});

test('顺子：基础 + 逢人配填充', () => {
  assert.equal(id(['6S', '7D', '8H', '9C', '10S']).type, 'straight');
  assert.equal(id(['6S', '7D', '8H', '10S', '5H']).type, 'straight'); // 缺 9，万能补
  assert.equal(id(['6S', '7D', '8H', '9C', '5H']).type, 'straight'); // 万能顶替 10，凑 6-10
  assert.equal(id(['6S', '7D', '8H', 'QC', '5H']), null); // 自然牌跨度太大无法收束
  assert.equal(id(['JS', 'QD', 'KH', 'AC', '2S']), null); // 2 不可参与顺子
  assert.equal(id(['10S', 'JD', 'QH', 'KC', 'AS']).type, 'straight'); // A 顶
});

test('同花顺 vs 普通顺子', () => {
  const flush = id(['6H', '7H', '8H', '9H', '10H']);
  assert.equal(flush.type, 'flush');
  assert.ok(flush.isBomb);

  const straight = id(['6H', '7H', '8H', '9H', '10S']);
  assert.equal(straight.type, 'straight');
  assert.ok(!straight.isBomb);

  const wildFlush = id(['6H', '7H', '8H', '10H', '5H']); // 红桃5 万能
  assert.equal(wildFlush.type, 'flush');
});

test('连对与钢板', () => {
  assert.equal(id(['6S', '6D', '7S', '7H', '8S', '8D']).type, 'pairRun');
  assert.equal(id(['6S', '6D', '7S', '7D', '8S', '8D']).type, 'pairRun'); // 万能不缺位
  assert.equal(id(['6S', '6D', '7S', '8S', '8D', '5H']).type, 'pairRun'); // 单张万能可补连对缺口（G4）
  assert.equal(id(['9S', '9D', '9H', '10S', '10D', '10H']).type, 'tripleRun');
  assert.equal(id(['9S', '9D', '10S', '10D', '10H', '5H']).type, 'tripleRun'); // 单张万能可补钢板缺口（G4）
});

test('炸弹识别', () => {
  assert.equal(id(['9S', '9D', '9H', '9C']).type, 'bomb');
  assert.equal(id(['9S', '9D', '9H', '9C', '9S']).count, 5);
});

test('逢人配不可充当炸弹成员（江苏规则）', () => {
  assert.equal(id(['9S', '9D', '9H', '5H']), null); // 三张 9 + 逢人配不是炸弹
  assert.equal(id(['9S', '9D', '9H', '9C', '5H']), null); // 四张 9 + 逢人配也不是
  assert.equal(id(['5H', '5H']).type, 'pair'); // 两张红桃级牌本身是一对级牌，不是炸弹
  assert.equal(id(['5H', '5H', '5H', '5H']), null); // 四张逢人配什么都不是
  // 级牌（非红桃）照常可以组炸弹
  assert.equal(id(['5S', '5D', '5C', '5S']).type, 'bomb');
});

test('天王炸', () => {
  assert.equal(id(['SJOKER', 'BJOKER', 'SJOKER', 'BJOKER']).type, 'superBomb');
  assert.equal(id(['SJOKER', 'SJOKER', 'BJOKER', '9S']), null); // 4 王必须全是王
});

test('逢人配不可充当王', () => {
  assert.equal(id(['SJOKER', '5H']), null); // 王 + 万能不是对王
  assert.equal(id(['SJOKER', 'SJOKER', '5H']), null); // 万能参与的三张里不能有王
  assert.equal(id(['9S', '9D', '9H', 'SJOKER', '5H']), null); // 王 + 万能不成对（三王带对不行）
  assert.equal(id(['BJOKER', 'BJOKER', '9S', '9D', '5H']).key, 9); // 万能补小点三张，王对自然成对
});

test('三带二：两张万能的形态', () => {
  assert.equal(id(['9S', '9D', '9H', '5H', '5H']).type, 'triplePair'); // 三张自然 + 两万能充当对子
  assert.equal(id(['9S', 'SJOKER', 'SJOKER', '5H', '5H']).key, 9); // 两万能当三张 9，王对自然成对
});

test('枚举：万能补连对/钢板部分缺口与三带二双万能', () => {
  // 678 连对，7 只有单张 → 一张万能补缺口
  const hand = ['6S', '6D', '7S', '8S', '8D', '5H'].map((spec, i) => makeCard(spec, i + 1));
  assert.ok(enumerateMoves(hand, LEVEL).some((m) => m.type === 'pairRun' && m.key === 8));

  // 910J 钢板，10 只有单张 → 两张万能补缺口需要 2 张万能，这里只有 1 张 → 应无钢板，但有 910 连对?
  // （钢板每组 3 张，单张 10 缺 2 → 1 张万能不够 → 不应枚举出钢板）
  const hand2 = ['9S', '9D', '10S', 'JD', 'JH', '5H'].map((spec, i) => makeCard(spec, i + 31));
  assert.ok(!enumerateMoves(hand2, LEVEL).some((m) => m.type === 'tripleRun'));

  // 三张自然 + 两万能当对子
  const hand3 = ['9S', '9D', '9H', '5H', '5H'].map((spec, i) => makeCard(spec, i + 61));
  assert.ok(enumerateMoves(hand3, LEVEL).some((m) => m.type === 'triplePair' && m.key === 9));

  // 一张自然 + 两万能当三张，另一对自然王成对
  const hand4 = ['9S', 'SJOKER', 'SJOKER', '5H', '5H'].map((spec, i) => makeCard(spec, i + 91));
  assert.ok(enumerateMoves(hand4, LEVEL).some((m) => m.type === 'triplePair' && m.key === 9));
});

// ---------- 压牌比较 ----------

function combo(specs) {
  return identify(specs.map((spec, i) => makeCard(spec, i + 1)), LEVEL);
}

test('同牌型比大小', () => {
  assert.ok(canBeat(combo(['AS']), combo(['KS']), LEVEL));
  assert.ok(!canBeat(combo(['KS']), combo(['AS']), LEVEL));
  assert.ok(canBeat(combo(['6S', '7D', '8H', '9C', '10S']), combo(['5S', '6D', '7H', '8C', '9S']), LEVEL));
  assert.ok(!canBeat(combo(['AS', 'AD']), combo(['AS', 'AH']), LEVEL)); // 同 key 不压
});

test('牌型不同不压', () => {
  assert.ok(!canBeat(combo(['AS', 'AD']), combo(['KS']), LEVEL)); // 对子不能压单张
  assert.ok(!canBeat(combo(['9S', '9D', '9H']), combo(['9S', '9D']), LEVEL)); // 三张不能压对子
});

test('炸弹压普通牌型', () => {
  // 级牌 5 的红桃是逢人配，不能进炸弹，所以用黑桃/方块/梅花凑
  const bomb = combo(['5S', '5D', '5C', '5S']);
  assert.ok(canBeat(bomb, combo(['AS']), LEVEL));
  assert.ok(!canBeat(combo(['AS']), bomb, LEVEL));
});

test('炸弹层级：4<5<同花顺<6<7<8', () => {
  const bomb4 = combo(['5S', '5D', '5C', '5S']);
  const bomb5 = combo(['6S', '6D', '6H', '6C', '6S']);
  const bomb6 = combo(['7S', '7D', '7H', '7C', '7S', '7D']);
  const flush = combo(['6H', '7H', '8H', '9H', '10H']);

  assert.ok(canBeat(bomb5, bomb4, LEVEL));
  assert.ok(!canBeat(bomb4, bomb5, LEVEL));

  assert.ok(canBeat(flush, bomb4, LEVEL));
  assert.ok(canBeat(flush, bomb5, LEVEL));
  assert.ok(!canBeat(bomb4, flush, LEVEL));

  assert.ok(canBeat(bomb6, flush, LEVEL));
  assert.ok(!canBeat(flush, bomb6, LEVEL));
});

test('天王炸压一切', () => {
  const superBomb = combo(['SJOKER', 'BJOKER', 'SJOKER', 'BJOKER']);
  const flush = combo(['6H', '7H', '8H', '9H', '10H']);
  const bomb8 = combo(['4S', '4D', '4H', '4C', '4S', '4D', '4H', '4C']); // 4 不是级牌，红桃可入炸弹

  assert.ok(canBeat(superBomb, flush, LEVEL));
  assert.ok(canBeat(superBomb, bomb8, LEVEL));
  assert.ok(!canBeat(flush, superBomb, LEVEL));
});

test('级牌单张 > A', () => {
  const levelCard = combo(['5S']); // 级牌
  const ace = combo(['AS']);
  assert.ok(canBeat(levelCard, ace, LEVEL));
  assert.ok(!canBeat(ace, levelCard, LEVEL));
});

test('逢人配补位后的顺子比较', () => {
  const natural = combo(['6S', '7D', '8H', '9C', '10S']);
  const wildFilled = combo(['6S', '7D', '8H', '10S', '5H']); // 万能补 9
  assert.ok(canBeat(wildFilled, combo(['5S', '6D', '7H', '8C', '9S']), LEVEL));
  assert.ok(!canBeat(wildFilled, natural, LEVEL)); // 6-10 相同 key，不压
});
