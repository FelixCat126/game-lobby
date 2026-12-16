import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, exactMinTurns, publicPassedTypes, simulatePublicReply } from '../src/guandan/ai.js';
import { identify } from '../src/guandan/combos.js';
import { enumerateMoves } from '../src/guandan/moves.js';

const c = (suit, rank, id) => ({ suit, rank, id });
const combo = (cards) => ({ type: 'single', key: cards[0].rank, count: 1, cards, isBomb: false });

function tableWith(hands, current = null, lastPlay = null) {
  return { hands, levelRank: 5, turn: 0, current, lastPlay, log: [], passes: 0, finishedSeats: [], round: 1, report: [false,false,false,false] };
}

test('掼蛋精确拆分识别连对一手出完', () => {
  const hand = [c('S',3,1),c('D',3,2),c('S',4,3),c('D',4,4),c('S',5,5),c('D',5,6)];
  assert.equal(exactMinTurns(hand, 5), 1);
});

test('掼蛋大师残局不抢队友牌权', () => {
  const teammateCard = c('S', 10, 20);
  const table = tableWith([
    [c('S', 11, 1), c('D', 11, 2), c('S', 3, 3)],
    [c('S', 4, 4)],
    [teammateCard],
    [c('S', 5, 5)]
  ], { seat: 2, combo: combo([teammateCard]) }, { seat: 2, combo: combo([teammateCard]) });
  table.turn = 0;
  assert.equal(decide(table, 0, [1, 1], 3), 'pass');
});

test('掼蛋大师决策不读取对手暗牌排列', () => {
  const own = [c('S', 6, 1), c('D', 6, 2), c('S', 9, 3), c('D', 9, 4)];
  const played = c('S', 3, 20);
  const base = [own, [c('S', 4, 21), c('D', 7, 22)], [c('S', 5, 23)], [c('H', 8, 24), c('C', 10, 25)]];
  const t1 = tableWith(base, { seat: 2, combo: combo([played]) }, { seat: 2, combo: combo([played]) });
  t1.turn = 0;
  const t2 = tableWith([own, [base[2][0], base[1][1]], [base[1][0]], base[3]], t1.current, t1.lastPlay);
  t2.turn = 0;
  const a = decide(t1, 0, [2, 2], 3);
  const b = decide(t2, 0, [2, 2], 3);
  assert.deepEqual(a, b);
});

test('团队模拟：自己赢墩后获得自由首出，队友能出完时双下路线可达', () => {
  const pair = [c('S', 3, 1), c('D', 3, 2)];
  const state = {
    hand: pair,
    counts: [2, 27, 2, 27],
    finishedSeats: [2],
    current: null,
    passedEvidence: new Map()
  };
  const combo = identify(pair, 5);
  const projected = simulatePublicReply(state, 0, combo, 5);
  assert.equal(projected.current, null, '自己赢墩后应自由首出，而不是压自己');
  assert.deepEqual(projected.finishedSeats, [2, 0], '队友已出完且自己随后出完，形成双下');
});

test('公开过牌史：队友主动让牌不算压不住，对手被迫过牌才计入证据', () => {
  const table = tableWith([[], [], [], []]);
  table.log = [
    { seat: 1, type: 'play', combo: { type: 'pair' } },
    { seat: 0, type: 'pass' } // 对手被迫过 → 计入
  ];
  const types = publicPassedTypes(table, [0, 3]);
  assert.deepEqual([...types], ['pair']);
  table.log = [
    { seat: 2, type: 'play', combo: { type: 'pair' } },
    { seat: 0, type: 'pass' }
  ];
  assert.equal(publicPassedTypes(table, [0]).size, 0, '队友让牌不应被当作压不住');
});

test('大手牌枚举：结果去重且与手牌签名缓存一致', () => {
  const hand = [];
  let id = 1;
  for (const rank of [3, 4, 5, 6, 7, 8, 9, 10, 11]) {
    hand.push(c('S', rank, id++), c('H', rank, id++));
  }
  hand.push(c('H', 5, id++), c('H', 5, id++)); // 两张逢人配
  const first = enumerateMoves(hand, 5);
  const keys = first.map((combo) => combo.cards.map((card) => card.id).sort((a, b) => a - b).join(','));
  assert.equal(new Set(keys).size, keys.length, '不得重复枚举同一组牌');
  const second = enumerateMoves(hand, 5);
  assert.equal(first.length, second.length, '缓存结果与重新枚举一致');
});
