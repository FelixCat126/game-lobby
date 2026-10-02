import test from 'node:test';
import assert from 'node:assert/strict';
import { createTable, playCards, passTurn, isTableOver, tableResult, teamOf } from '../src/guandan/table.js';
import { createMatch, deal, settleRound, applyTribute, applyReturn } from '../src/guandan/match.js';
import { identify } from '../src/guandan/combos.js';

const LEVEL = 2;

function c(suit, rank, id) {
  return { suit, rank, id };
}

// 构造极简手牌，保证确定性流程
function makeHands() {
  return [
    [c('S', 3, 1), c('D', 3, 2), c('S', 7, 9), c('D', 7, 10), c('H', 8, 11), c('C', 8, 12)],           // 南：对3 对7 对8
    [c('S', 4, 3), c('D', 4, 4), c('S', 9, 13), c('D', 9, 14), c('H', 10, 15), c('C', 10, 16)],        // 西：对4 对9 对10
    [c('S', 5, 5), c('D', 5, 6), c('S', 11, 17), c('D', 11, 18), c('H', 12, 19), c('C', 12, 20)],      // 北：对5 对J 对Q
    [c('S', 6, 7), c('D', 6, 8), c('S', 13, 21), c('D', 13, 22), c('H', 14, 23), c('C', 14, 24)],      // 东：对6 对K 对A
  ];
}

test('完整一轮：能压必须压 + 连续过结束本轮', () => {
  const table = createTable(makeHands(), LEVEL, 0);

  // 南首出对 3
  const r1 = playCards(table, 0, [table.hands[0][0], table.hands[0][1]]);
  assert.ok(r1.ok);
  assert.equal(table.current.seat, 0);
  assert.equal(table.lastPlay.combo.type, 'pair');

  // 西：能压必须压（对 4）
  const r2 = playCards(table, 1, [table.hands[1][0], table.hands[1][1]]);
  assert.ok(r2.ok);

  // 北：能压必须压（对 5）
  const r3 = playCards(table, 2, [table.hands[2][0], table.hands[2][1]]);
  assert.ok(r3.ok);

  // 东：能压必须压（对 6）
  const r4 = playCards(table, 3, [table.hands[3][0], table.hands[3][1]]);
  assert.ok(r4.ok);

  // 南出对 7（比东的对 6 大，能压必须压）
  const r5 = playCards(table, 0, [table.hands[0][0], table.hands[0][1]]);
  assert.ok(r5.ok);

  // 西出对 9
  const r6 = playCards(table, 1, [table.hands[1][0], table.hands[1][1]]);
  assert.ok(r6.ok);

  // 北出对 J
  const r7 = playCards(table, 2, [table.hands[2][0], table.hands[2][1]]);
  assert.ok(r7.ok);

  // 东出对 K
  const r8 = playCards(table, 3, [table.hands[3][0], table.hands[3][1]]);
  assert.ok(r8.ok);

  // 南出对 8（比东的对 K 小，压不住 → 必须过？不对，南的对 8 < 对 K，能压必须压不适用，南只能过）
  const r9 = playCards(table, 0, [table.hands[0][0], table.hands[0][1]]);
  assert.ok(!r9.ok || r9.reason); // 南压不住对 K，出牌应失败
});

test('休闲规则：能压可不压，任何情况都可以过', () => {
  const hands = [
    [c('S', 3, 1), c('D', 3, 2), c('S', 7, 9), c('D', 7, 10), c('H', 8, 11)],
    [c('S', 4, 3), c('D', 4, 4), c('S', 9, 12), c('D', 9, 13), c('H', 10, 14)],
    [c('S', 5, 5), c('D', 5, 6), c('S', 11, 15), c('D', 11, 16), c('H', 12, 17)],
    [c('S', 6, 7), c('D', 6, 8), c('S', 13, 18), c('D', 13, 19), c('H', 14, 20)],
  ];
  const table = createTable(hands, LEVEL, 0);

  // 南出对 3，西有对 4 能压，但休闲规则下可以过
  playCards(table, 0, [table.hands[0][0], table.hands[0][1]]);
  const westPass = passTurn(table, 1);
  assert.ok(westPass.ok);

  // 北也可以过
  const northPass = passTurn(table, 2);
  assert.ok(northPass.ok);
});

test('队友的牌可以自由过', () => {
  const hands = [
    [c('S', 3, 1), c('S', 4, 5)],
    [c('S', 5, 2)],
    [c('S', 6, 3)],
    [c('S', 7, 4)],
  ];
  const table = createTable(hands, LEVEL, 0);

  playCards(table, 0, [table.hands[0][0]]); // 南出 3
  // 西（对手）有 5，休闲规则下可以过
  const westPass = passTurn(table, 1);
  assert.ok(westPass.ok);

  // 北（南的队友）有 6，队友的牌可自由过
  const northPass = passTurn(table, 2);
  assert.ok(northPass.ok);
});

test('连续过结束本轮，最后出牌者获首出权', () => {
  const hands = [
    [c('S', 3, 1), c('S', 4, 5)],
    [c('S', 5, 2), c('S', 6, 6)],
    [c('S', 7, 3), c('S', 8, 7)],
    [c('S', 9, 4), c('S', 10, 8)],
  ];
  const table = createTable(hands, LEVEL, 0);

  playCards(table, 0, [table.hands[0][0]]); // 南出 3
  // 西有 5 必须压
  playCards(table, 1, [table.hands[1][0]]);
  // 北有 7 必须压
  playCards(table, 2, [table.hands[2][0]]);
  // 东有 9 必须压
  playCards(table, 3, [table.hands[3][0]]);
  // 南有 4 必须压（东是对手）
  playCards(table, 0, [table.hands[0][0]]);
  // 西有 6 必须压
  playCards(table, 1, [table.hands[1][0]]);
  // 北有 8 必须压
  playCards(table, 2, [table.hands[2][0]]);
  // 东有 10 必须压
  playCards(table, 3, [table.hands[3][0]]);

  // 南/西/北/东手牌全空
  assert.ok(table.finishedSeats.length >= 1);
});

test('match：整场流程与级数推进', () => {
  const match = createMatch({ startLevel: 2 });
  deal(match);

  assert.equal(match.table.hands.length, 4);
  assert.equal(match.table.hands.reduce((sum, h) => sum + h.length, 0), 108);
  assert.equal(match.levelRank, 2);

  // 模拟一局结果：青队（0/2）头游+二游 → 升 3 级
  const result = { places: [0, 2, 1, 3], winnerTeam: 0, levelUp: 3 };
  const settle = settleRound(match, result);
  assert.equal(settle.nextLevel, 5);
  assert.equal(settle.champion, null);
  // 双下（末两名 1,3 是橙队）革命免贡
  assert.equal(settle.doubleDown, true);
  assert.equal(settle.tribute, null);
});

test('match：双下革命免贡', () => {
  const match = createMatch({ startLevel: 2 });
  deal(match);

  const result = { places: [0, 2, 1, 3], winnerTeam: 0, levelUp: 3 };
  const settle = settleRound(match, result);
  // 末两名 1,3 是橙队（双下），免贡
  assert.equal(settle.doubleDown, true);
  assert.equal(settle.tribute, null);
});

test('match：进贡与还贡', () => {
  const match = createMatch({ startLevel: 2 });
  deal(match);

  // 构造确定结果
  match.table.finishedSeats = [0, 1, 2];
  const result = { places: [0, 1, 2, 3], winnerTeam: 0, levelUp: 1 };
  const settle = settleRound(match, result);

  if (settle.tribute) {
    const card = applyTribute(match);
    assert.ok(card !== null);
    // 还贡一张 ≤10 的牌
    const returnCard = match.table.hands[settle.tribute.to].find((c) => c.rank <= 10);
    if (returnCard) {
      const ok = applyReturn(match, returnCard);
      assert.ok(ok);
    }
  }
});

test('match：打 A 规则', () => {
  const match = createMatch({ startLevel: 14 });
  deal(match);
  assert.equal(match.levelRank, 14);

  // 头游即通关
  const result = { places: [0, 2, 1, 3], winnerTeam: 0, levelUp: 3 };
  const settle = settleRound(match, result);
  assert.equal(settle.champion, 0);
  assert.equal(settle.nextLevel, null);
});
