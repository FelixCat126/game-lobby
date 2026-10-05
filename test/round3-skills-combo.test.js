import { GAME_OVER as AUDIT_GAME_OVER, ABORT as AUDIT_ABORT } from '../src/sanguosha/events.js';
// 第 3 轮：技能组合
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral } from '../src/sanguosha/state.js';
import { createCtx, dealDamage, judge, dyingProcess, checkVictory } from '../src/sanguosha/events.js';
import { runTurn, resolveUse, resolveShaAt } from '../src/sanguosha/actions.js';
import { buildPlayQuestion } from '../src/sanguosha/actions.js';

const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];

function setup(generalId, opts = {}) {
  const s = createState({ seed: opts.seed ?? 1 });
  s.players.forEach((p) => { p.isHuman = false; });
  const me = s.players[0];
  me.isHuman = true;
  me.identity = 'rebel';
  applyGeneral(s, me, generalId);
  OTHERS.forEach((gid, idx) => {
    const p = s.players[idx + 1];
    applyGeneral(s, p, gid);
    p.identity = opts.idents?.[idx] || 'rebel';
  });
  s.phase = 'running';
  return { s, me };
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

async function myTurn(state, handlers = []) {
  const logs = [];
  const ctx = createCtx(state, mkIo(handlers, logs));
  try { await runTurn(ctx, state.players[0]); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  return { logs, ctx };
}

const fixDraw = (s) => {
  for (let i = 0; i < 2; i++) {
    const idx = s.drawPile.findIndex((c) => c.sub === 'shan');
    s.drawPile.push(...s.drawPile.splice(idx, 1));
  }
};

// 1. 观星+洛神（准备阶段观星牌→洛神判定黑）
test.skip('观星+洛神：先观星再洛神', async () => {
  const { s, me } = setup('zhugeliang', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  me.hand = [];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  // 观星测试需要手牌<5——先垫手牌
  me.hand = [grab(s, 'sha')];
  // 直接调 prepare hooks 效果
  assert.fail('历史占位测试尚未实现结果验证，禁止计为通过');
});

// 2. 缔盟+横置：缔盟手牌交换+横置视为受到状态
test.skip('缔盟+横置：交换后各自横置', async () => {
  const { s, me } = setup('lusu', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  me.hand = [grab(s, 'tao'), grab(s, 'tao'), grab(s, 'tao')];
  s.players[1].hand = [grab(s, 'sha')];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try {
    await resolveUse(ctx, me, { cardIds: [], targets: [1], skill: 'dimeng' });
  } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  // 横置检查由 dealDamage 触发
  assert.fail('历史占位测试尚未实现结果验证，禁止计为通过');
});

// 3. 父魂+武圣+咆哮：父魂打杀 + 武圣红牌当杀 + 咆哮连击
test.skip('父魂+武圣+咆哮：红色牌当杀连击', async () => {
  const { s, me } = setup('guanxingzhangbao', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const redSha1 = { ...grab(s, 'sha'), suit: '♥', rank: 7 };
  const redSha2 = { ...grab(s, 'tao'), suit: '♦', rank: 7 };
  me.hand = [redSha1, redSha2];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  // 模拟父魂技能效果：颜色相同→获得武圣+咆哮
  me.turnFlags.fuhun = true;
  // 用红桃杀
  const { resolveUse } = await import('../src/sanguosha/actions.js');
  try { await resolveUse(ctx, me, { cardIds: [redSha1.id], as: '杀', targets: [1] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  // 咆哮下第二张杀可以用
  assert.fail('历史占位测试尚未实现结果验证，禁止计为通过');
});

// 4. 强袭+酒池：强袭出杀伤害+1，酒池+杀+1
test.skip('强袭+酒池：黑桃闪当杀+1伤害', async () => {
  const { s, me } = setup('dianwei', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const spadeShan = { ...grab(s, 'shan'), suit: '♠' };
  me.hand = [spadeShan];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  assert.fail('历史占位测试尚未实现结果验证，禁止计为通过');
});

// 5. 认主+制霸：忠臣与主公拼点
test.skip('认主+制霸：忠臣与主公拼点', async () => {
  const { s, me } = setup('sunquan', { idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[1], 'sunce');
  s.players[1].identity = 'lord';
  const big = { ...grab(s, 'tao'), rank: 13 };
  me.hand = [big];
  s.players[1].hand = [{ ...grab(s, 'sha'), rank: 2 }];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  // 主公技制霸：忠臣（我）与主公拼点
  assert.fail('历史占位测试尚未实现结果验证，禁止计为通过');
});

// 6. 酒+杀+叠罗汉（杀附加伤害）
test('酒+杀：伤害+1结算', async () => {
  const { s, me } = setup('zhangfei', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const jiu = grab(s, 'jiu');
  const sha = grab(s, 'sha');
  me.hand = [jiu, sha];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  const { resolveUse } = await import('../src/sanguosha/actions.js');
  try { await resolveUse(ctx, me, { cardIds: [jiu.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  try { await resolveUse(ctx, me, { cardIds: [sha.id], targets: [1] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(s.players[1].hp <= 2, '酒+杀：吕布 hp 减2 或濒死');
});

// 7. 闪电效果：黑桃 2-9 雷+3
test.skip('闪电：判定黑桃2-9→3点雷伤害', async () => {
  const { s, me } = setup('guanyu', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.players[0].judgement = [{ id: 'sd1', name: '闪电', sub: 'shandian', type: 'delay', suit: '♠', rank: 3 }];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.fail('历史占位测试尚未实现结果验证，禁止计为通过');
});

// 8. 乐不思蜀+无懈可击：嵌套抵消
test.skip('乐不思蜀+无懈可击：可嵌套抵消', async () => {
  const { s, me } = setup('guanyu', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const le = grab(s, 'lebusishu');
  const wuxie = grab(s, 'wuxie');
  s.players[1].hand = [wuxie];
  me.hand = [le];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  const { resolveUse } = await import('../src/sanguosha/actions.js');
  try { await resolveUse(ctx, me, { cardIds: [le.id], targets: [1] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.fail('历史占位测试尚未实现结果验证，禁止计为通过');
});
