// Round16. 五人局：身份配比/座位环/胜负/整局
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral, assignIdentities, distanceTo, aliveFromSeat, othersFromSeat } from '../src/sanguosha/state.js';
import { createCtx, dealDamage, checkVictory, flushDelayedReveals } from '../src/sanguosha/events.js';
import { runGame } from '../src/sanguosha/actions.js';

const mkIo = () => ({
  log() {}, onState() {}, wait: async () => {}, isAborted() {},
  askHuman: async () => null
});

test('五人局：createState 只造 5 个玩家', () => {
  const s = createState({ seed: 1, playerCount: 5 });
  assert.equal(s.players.length, 5, '五个座位');
  assert.equal(s.drawPile.length, s.cardMap.size, '牌堆完整');
});

test('五人局：身份配比 1主公 1忠臣 2反贼 1内奸', () => {
  const s = createState({ seed: 2, playerCount: 5 });
  s.players.forEach((p) => { p.isHuman = false; });
  assignIdentities(s);
  const count = (id) => s.players.filter((p) => p.identity === id).length;
  assert.equal(count('lord'), 1);
  assert.equal(count('loyal'), 1);
  assert.equal(count('rebel'), 2);
  assert.equal(count('spy'), 1);
  assert.equal(s.players.find((p) => p.identity === 'lord').identityRevealed, true, '主公明置');
});

test('五人局：座位环距离按 5 人计算（对座距离 2）', () => {
  const s = createState({ seed: 3, playerCount: 5 });
  assert.equal(distanceTo(s, 0, 2), 2, '隔一个座位距离 2');
  assert.equal(distanceTo(s, 0, 3), 2, '反向同样 2');
  assert.equal(distanceTo(s, 0, 1), 1, '相邻距离 1');
  assert.equal(aliveFromSeat(s, 0).length, 5);
  assert.equal(othersFromSeat(s, 0).length, 4);
});

test('五人局：主公阵亡且有多个存活者 → 反贼胜', async () => {
  const s = createState({ seed: 4, playerCount: 5 });
  s.players.forEach((p) => { p.isHuman = false; });
  assignIdentities(s);
  const lord = s.players.find((p) => p.identity === 'lord');
  applyGeneral(s, lord, 'zhangfei');
  s.players.forEach((p) => { if (p !== lord) applyGeneral(s, p, 'lvbu'); });
  lord.hp = 1;
  lord.hand = [];
  const killer = s.players.find((p) => p.identity === 'rebel');
  const ctx = createCtx(s, mkIo());
  try { await dealDamage(ctx, killer, lord, 2, {}); } catch (e) {}
  assert.equal(s.winner, 'rebel', '五人局主公死→反贼胜');
  assert.equal(s.phase, 'gameOver');
});

test('五人局：反贼全灭但内奸存活 → 继续；内奸也死 → 主公方胜', async () => {
  const s = createState({ seed: 5, playerCount: 5 });
  s.players.forEach((p) => { p.isHuman = false; });
  assignIdentities(s);
  for (const p of s.players) {
    if (p.identity === 'rebel') p.alive = false;
  }
  assert.equal(checkVictory(s), null, '内奸还在：比赛继续（主忠 vs 内奸残局）');
  const spy = s.players.find((p) => p.identity === 'spy');
  spy.alive = false;
  assert.equal(checkVictory(s), 'lord', '内奸也阵亡 → 主公方胜');
});

test('五人局：完整一局能跑完（AI 对弈）', async () => {
  const s = createState({ seed: 6, playerCount: 5 });
  s.players.forEach((p) => { p.isHuman = false; });
  const result = await runGame(s, mkIo());
  assert.ok(result.winner, `五人局出结果：${result.winner}`);
  assert.equal(s.phase, 'gameOver');
  assert.ok(s.turnCount > 2, '进行了多个回合');
});
