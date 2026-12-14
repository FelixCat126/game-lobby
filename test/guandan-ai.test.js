import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, exactMinTurns } from '../src/guandan/ai.js';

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
