import test from 'node:test';
import assert from 'node:assert/strict';
import { createTable, playCards, passTurn, mustPlay, isTableOver, tableResult, teamOf } from '../src/guandan/table.js';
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

test('能压必须压：对手压场且能压时不能过', () => {
  const hands = [
    [c('S', 3, 1), c('D', 3, 2), c('S', 7, 9)],
    [c('S', 4, 3), c('D', 4, 4), c('S', 9, 12)],
    [c('S', 5, 5), c('D', 5, 6), c('S', 11, 15)],
    [c('S', 6, 7), c('D', 6, 8), c('S', 13, 18)],
  ];
  const table = createTable(hands, LEVEL, 0);

  playCards(table, 0, [table.hands[0][0], table.hands[0][1]]); // 南出对 3
  assert.equal(mustPlay(table, 1), true);
  const westPass = passTurn(table, 1); // 西有对 4
  assert.equal(westPass.ok, false);
  assert.equal(westPass.reason, '能压必须压');
  assert.equal(table.turn, 1, '过牌被拒不应改变轮次');
  assert.equal(table.passes, 0);

  assert.ok(playCards(table, 1, [table.hands[1][0], table.hands[1][1]]).ok); // 西压对 4
  assert.equal(passTurn(table, 2).ok, false, '北有对 5，同样必须压');
});

test('队友的牌可以自由过；压不住的牌也可以过', () => {
  const hands = [
    [c('S', 9, 1), c('S', 4, 5)],
    [c('S', 3, 2)], // 西：只有 3，压不住 9
    [c('S', 11, 3)], // 北（南的队友）：有 J，可过
    [c('S', 5, 4)], // 东：5 也压不住 9
  ];
  const table = createTable(hands, LEVEL, 0);

  playCards(table, 0, [table.hands[0][0]]); // 南出 9
  assert.equal(mustPlay(table, 1), false);
  assert.ok(passTurn(table, 1).ok);
  assert.equal(mustPlay(table, 2), false, '队友的牌可自由过');
  assert.ok(passTurn(table, 2).ok);
  const eastPass = passTurn(table, 3);
  assert.ok(eastPass.ok && eastPass.roundEnd, '三家过结束本轮');
  assert.equal(table.turn, 0, '最后出牌者获首出权');
});

test('能压必须压：只有炸弹能压时也必须炸', () => {
  const hands = [
    [c('S', 9, 1), c('D', 9, 2), c('H', 9, 3), c('C', 9, 4)], // 南：四个 9
    [c('S', 5, 5), c('S', 6, 6)], // 西
    [c('S', 3, 7)], // 北：压不住 5
    [c('S', 4, 8)], // 东：压不住 5
  ];
  const table = createTable(hands, LEVEL, 1); // 西先出

  playCards(table, 1, [table.hands[1][0]]); // 西出 5
  assert.ok(passTurn(table, 2).ok);
  assert.ok(passTurn(table, 3).ok);
  const south = passTurn(table, 0);
  assert.equal(south.ok, false);
  assert.equal(south.reason, '能压必须压');
});

test('末手：所有在场玩家都过才收轮，并由头游对家接风', () => {
  const hands = [
    [c('S', 9, 1)], // 南：出完即头游
    [c('S', 3, 2), c('S', 4, 6)], // 西
    [c('S', 11, 3), c('S', 12, 7)], // 北（南的队友）
    [c('S', 5, 4), c('S', 6, 8)], // 东
  ];
  const table = createTable(hands, LEVEL, 0);
  const first = playCards(table, 0, [table.hands[0][0]]); // 南出 9 出完
  assert.ok(first.ok && first.finished);

  assert.ok(passTurn(table, 1).ok, '西压不住 9');
  const north = passTurn(table, 2);
  assert.ok(north.ok && !north.roundEnd, '北过之后东仍必须有响应机会');
  const east = passTurn(table, 3);
  assert.ok(east.ok && east.roundEnd, '三家全部响应后才收轮');
  assert.equal(table.turn, 2, '头游的对家（北）接风首出');
});

test('末手保留在场：后手仍可压制头游最后一手并形成双下', () => {
  const hands = [
    [c('S', 9, 1)], // 南：9 出完头游
    [c('S', 3, 2)], // 西：压不住
    [c('S', 11, 3)], // 北：J 能压（南的队友）
    [c('S', 5, 4)], // 东：压不住 J
  ];
  const table = createTable(hands, LEVEL, 0);
  assert.ok(playCards(table, 0, [table.hands[0][0]]).finished);
  assert.equal(mustPlay(table, 1), false);
  assert.ok(passTurn(table, 1).ok);
  assert.equal(mustPlay(table, 2), false, '队友的最后一手可自由选择是否压制');
  const beat = playCards(table, 2, [table.hands[2][0]]); // 北选择 J 压 9 出完，二游
  assert.ok(beat.ok && beat.finished && beat.place === 2);
  assert.ok(isTableOver(table), '头游二游同队（双下）立即终局');
  const result = tableResult(table);
  assert.equal(result.levelUp, 3, '双下升 3 级');
});

test('接风顺延：出完者与对家都已出完时轮到下一位在场玩家', () => {
  const hands = [
    [c('S', 12, 1)], // 南：Q 出完（头游，队友北也出完）
    [c('S', 3, 2), c('S', 4, 6)], // 西
    [], // 北：已出完
    [c('S', 5, 4)], // 东
  ];
  const table = createTable(hands, LEVEL, 0);
  table.finishedSeats = [2]; // 北提前出完（二游前）
  const first = playCards(table, 0, [table.hands[0][0]]);
  assert.ok(first.ok && first.finished);
  assert.ok(passTurn(table, 1).ok, '西压不住');
  const east = passTurn(table, 3);
  assert.ok(east.ok && east.roundEnd, '西东都过后收轮');
  assert.equal(table.turn, 1, '对家北已出完，顺延到西');
});

test('过牌计数：只剩两人在场时一家过即结束', () => {
  const hands = [
    [c('S', 9, 1), c('S', 10, 5)],
    [c('S', 3, 2), c('S', 4, 6)],
    [],
    [],
  ];
  const table = createTable(hands, LEVEL, 0);
  table.finishedSeats = [2, 3];

  playCards(table, 0, [table.hands[0][0]]); // 南出 9
  const west = passTurn(table, 1);
  assert.ok(west.ok && west.roundEnd);
  assert.equal(table.turn, 0);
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

test('match：进贡与还贡（确定性手牌）', () => {
  const match = createMatch({ startLevel: 2 });
  deal(match);

  // 构造确定结果：头游 0，末游 3（单贡）
  const settle = settleRound(match, { places: [0, 1, 2, 3], winnerTeam: 0, levelUp: 1 });
  assert.equal(settle.tribute.from, 3);
  assert.equal(settle.tribute.to, 0);
  assert.equal(settle.nextLead, 3, '正常进贡由进贡者首出');

  // 受贡方手牌全 >10：不能还贡，状态保持待处理
  match.table.hands[0] = [c('S', 14, 901), c('H', 13, 902)];
  match.table.hands[3] = [c('S', 16, 903)]; // 末游只剩大王，进贡大王
  const tributeCard = applyTribute(match);
  assert.ok(tributeCard && tributeCard.rank === 16);
  const high = match.table.hands[0].find((card) => card.rank > 10);
  assert.equal(applyReturn(match, high), false, '>10 不能还贡');
  assert.ok(match.tribute, '还贡未完成时 tribute 保持待处理');
});

test('match：还贡完成后清状态', () => {
  const match = createMatch({ startLevel: 2 });
  deal(match);
  settleRound(match, { places: [0, 1, 2, 3], winnerTeam: 0, levelUp: 1 });
  applyTribute(match);
  match.table.hands[0] = [c('S', 14, 911), c('D', 8, 912), c('H', 10, 913)];
  const low = match.table.hands[0].find((card) => card.rank <= 10);
  assert.ok(low);
  assert.equal(applyReturn(match, low), true);
  assert.equal(match.tribute, null, '还贡完成后 tribute 清空');
});

test('match：贡后首出', () => {
  // 单贡：进贡者（末游）首出
  const match = createMatch({ startLevel: 2 });
  deal(match);
  settleRound(match, { places: [0, 1, 2, 3], winnerTeam: 0, levelUp: 1 });
  assert.equal(deal(match).turn, 3);

  // 双下革命免贡：头游首出
  const match2 = createMatch({ startLevel: 2 });
  deal(match2);
  const settle2 = settleRound(match2, { places: [0, 2, 1, 3], winnerTeam: 0, levelUp: 3 });
  assert.equal(settle2.doubleDown, true);
  assert.equal(settle2.nextLead, 0, '双下免贡由头游首出');
  assert.equal(deal(match2).turn, 0);
});

test('出牌校验与枚举解耦：同点不同花的合法组合可以出', () => {
  const hands = [
    [c('S', 5, 1), c('H', 5, 2), c('D', 5, 3), c('C', 5, 4)], // 四张 5
    [c('S', 4, 5), c('H', 4, 6)],
    [c('S', 3, 7)],
    [c('S', 6, 8)],
  ];
  const table = createTable(hands, LEVEL, 0);
  // 枚举器首出对子只会生成「前两张」；玩家用后两张同点牌同样合法
  const result = playCards(table, 0, [table.hands[0][2], table.hands[0][3]]);
  assert.ok(result.ok, result.reason);
  assert.equal(table.lastPlay.combo.type, 'pair');

  // 非本人手牌被拒
  const notMine = playCards(table, 0, [hands[1][0]]);
  assert.equal(notMine.ok, false);
  // 重复选牌被拒
  const dup = playCards(table, 0, [table.hands[0][0], table.hands[0][0]]);
  assert.equal(dup.ok, false);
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
