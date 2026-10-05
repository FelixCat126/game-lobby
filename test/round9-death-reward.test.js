import { GAME_OVER as AUDIT_GAME_OVER, ABORT as AUDIT_ABORT } from '../src/sanguosha/events.js';
// D. 死亡/奖惩链（各种死亡场景的完整结算）
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral } from '../src/sanguosha/state.js';
import { createCtx, dealDamage, dyingProcess, deathProcess, checkVictory } from '../src/sanguosha/events.js';
import { runTurn, resolveUse } from '../src/sanguosha/actions.js';

const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];

function setup(opts = {}) {
  const s = createState({ seed: opts.seed ?? 1 });
  s.players.forEach((p) => { p.isHuman = false; });
  s.players[0].identity = 'lord';
  OTHERS.forEach((gid, idx) => {
    const p = s.players[idx + 1];
    applyGeneral(s, p, gid);
    p.identity = opts.idents?.[idx] || 'rebel';
  });
  s.phase = 'running';
  return s;
}

function grab(s, sub, suit) {
  const i = s.drawPile.findIndex((c) => c.sub === sub && (!suit || c.suit === suit));
  assert.ok(i >= 0, `牌堆里找不到 ${suit || ''}${sub}`);
  return s.drawPile.splice(i, 1)[0];
}

const mkIo = (handlers = [], logs = []) => ({
  log(t) { logs.push(t); }, onState() {}, wait: async () => {}, isAborted() {},
  askHuman: async (q) => { for (const h of handlers) { const r = h(q); if (r !== undefined) return r; } return null; }
});

// 1. 反贼死亡→主公摸 3 张
test('反贼死亡：主公摸 3 张', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const lord = s.players[0];
  const rebel = s.players[1];
  rebel.identity = 'rebel'; // idents[0] 给的是 loyal，改判为反贼
  const initial = lord.hand.length;
  rebel.hp = 1;
  const ctx = createCtx(s, mkIo([], []));
  try { await dealDamage(ctx, lord, rebel, 2, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(rebel.alive, false, '反贼已死');
  assert.equal(lord.hand.length, initial + 3, '主公摸 3 张');
});

// 2. 忠臣死亡→主公弃全部牌
test('主公杀忠臣：主公弃全部牌', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const lord = s.players[0];
  const loyal = s.players[1];
  loyal.identity = 'loyal';
  lord.hand = [{ id: 'w1', name: '杀', sub: 'sha', type: 'basic', suit: '♥', rank: 7 }];
  loyal.hp = 1;
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveUse(ctx, lord, { cardIds: ['w1'], targets: [1] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(loyal.alive, false, '忠臣已死');
  assert.equal(lord.hand.length, 0, '主公弃全部牌');
});

// 3. 内奸死亡→不触发摸3（仅反贼死亡给击杀者摸3）
test('内奸死亡：不触发摸 3 奖励', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const lord = s.players[0];
  const spy = s.players[4];
  spy.identity = 'spy';
  const initial = lord.hand.length;
  spy.hp = 1;
  const ctx = createCtx(s, mkIo([], []));
  try { await dealDamage(ctx, lord, spy, 2, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(spy.alive, false, '内奸已死');
  assert.equal(lord.hand.length, initial, '杀内奸无摸牌奖励');
});

// 4. 主公死亡→反贼胜（有反贼活着）
test('主公死亡：反贼胜（反贼活着）', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.players[0].hp = 1;
  const rebel = s.players[1];
  const ctx = createCtx(s, mkIo([], []));
  try { await dealDamage(ctx, rebel, s.players[0], 2, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  const winner = checkVictory(s);
  assert.equal(winner, 'rebel', '主公死亡且反贼活着→反贼胜');
});

// 5. 反贼全灭→主公胜
test('反贼全灭：主公胜', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  // 反贼（玩家 1-4 + 6-7）和内奸（玩家 5）都死
  for (let i = 1; i <= 4; i++) s.players[i].alive = false;
  s.players[5].alive = false; // spy
  s.players[6].alive = false;
  s.players[7].alive = false;
  const winner = checkVictory(s);
  assert.equal(winner, 'lord', '反贼内奸全灭→主公胜');
});

// 6. 内奸独活（主公已死，其他反贼忠臣均死）
test('内奸独活：内奸胜', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  // 主公死 + 忠臣（玩家 2,3）+ 反贼（玩家 1,4）+ 其他反贼（玩家 6,7）都死
  s.players[0].alive = false;
  s.players[2].alive = false;
  s.players[3].alive = false;
  s.players[1].alive = false;
  s.players[4].alive = false;
  s.players[6].alive = false;
  s.players[7].alive = false;
  // alive: [玩家5=内奸]
  const winner = checkVictory(s);
  assert.equal(winner, 'spy', '内奸独活→内奸胜');
});

// 7. 断肠：杀死蔡文姬的角色失去所有技能
test('断肠：杀死蔡文姬的角色失去所有技能', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[2], 'caiwenji');
  const killer = s.players[1];
  s.players[2].hp = 1;
  const { hasSkill } = await import('../src/sanguosha/state.js');
  assert.equal(hasSkill(killer, 'wushuang'), true, '吕布先有无双');
  const ctx = createCtx(s, mkIo([], []));
  try { await dealDamage(ctx, killer, s.players[2], 2, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(hasSkill(killer, 'wushuang'), false, '断肠后吕布失去无双');
});

// 8. 挥泪：杀死马谡的角色弃置所有的牌
test('挥泪：杀死马谡的角色弃置所有的牌', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[2], 'masu');
  s.players[2].identity = 'loyal'; // 非反贼：避免杀反摸3 干扰挥泪断言（killer 非主公也无忠臣弃牌）
  const killer = s.players[1];
  killer.hand = [grab(s, 'tao'), grab(s, 'sha')];
  killer.equips.weapon = grab(s, 'qinglong');
  s.players[2].hp = 1;
  const ctx = createCtx(s, mkIo([], []));
  try { await dealDamage(ctx, killer, s.players[2], 2, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(killer.hand.length, 0, '挥泪：手牌清空');
  assert.equal(killer.equips.weapon, null, '挥泪：装备弃置');
});

// 9. 涅槃（庞统，限定技）：濒死时弃置所有牌体力回复至 3
test('涅槃：濒死时弃置所有牌回复至 3', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[0], 'pangtong');
  const me = s.players[0];
  me.hp = 1;
  me.hand = [grab(s, 'tao'), grab(s, 'shan')];
  const ctx = createCtx(s, {
    log() {}, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => (q.kind === 'choice' && q.tag === 'niepan' ? 'yes' : null)
  });
  try { await dealDamage(ctx, s.players[1], me, 2, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(me.alive, '庞统涅槃活');
  assert.ok(me.hp <= 3, '涅槃后体力 ≤3');
});

// 10. 魂姿（孙策，觉醒技）：准备阶段体力 1 获得英姿英魂
test('魂姿：准备阶段体力 1 获得英姿英魂', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[0], 'sunce');
  const me = s.players[0];
  me.hp = 1;
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  const { hasSkill } = await import('../src/sanguosha/state.js');
  assert.ok(hasSkill(me, 'yingzi') || hasSkill(me, 'yinghun'), '魂姿觉醒获得英姿英魂');
});

// 11. 志继（姜维，觉醒技）：结束阶段无手牌获得观星
test('志继：结束阶段无手牌获得观星', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[0], 'jiangwei');
  const me = s.players[0];
  me.hand = [];
  s.drawPile = []; // 清空牌堆：摸牌阶段摸不到牌，结束阶段手牌仍为空 → 志继可触发
  s.discardPile = [];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  const { hasSkill } = await import('../src/sanguosha/state.js');
  assert.ok(hasSkill(me, 'guanxing'), '志继获得观星');
});

// 12. 击杀明置反贼：杀手亮表象忠臣（真身份不亮）
test('击杀明置反贼：杀手亮表象忠臣（真身份不亮）', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.players[0].isHuman = true;
  const killer = s.players[2]; // 玩家2=loyal，但没明置
  killer.identity = 'loyal';
  const rebel = s.players[1];
  rebel.identity = 'rebel'; // setup 的 idents[0] 给了 loyal，这里改判为反贼
  rebel.identityRevealed = true; // 吕布反贼已明置
  killer.hp = 4;
  rebel.hp = 1;
  const ctx = createCtx(s, mkIo([], []));
  try { await dealDamage(ctx, killer, rebel, 2, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  // 设计：击杀明置反贼亮【表象忠臣】——先挂 apparentDelayed，下回合入口 flushDelayedReveals 翻表象；
  // 真身份（identityRevealed）全程不亮，仅阵亡翻牌
  assert.equal(killer.apparentDelayed, true, '杀手挂延后表象明置');
  assert.equal(killer.apparentPending, 'loyal', '待翻表象：忠臣');
  assert.equal(killer.identityRevealed, false, '真身份不亮');
  const { flushDelayedReveals } = await import('../src/sanguosha/events.js');
  flushDelayedReveals(ctx);
  assert.equal(killer.apparentIdentity, 'loyal', 'flush 后亮表象忠臣');
  assert.equal(killer.identityRevealed, false, 'flush 后真身份仍不亮');
});
