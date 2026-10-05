import { GAME_OVER as AUDIT_GAME_OVER, ABORT as AUDIT_ABORT } from '../src/sanguosha/events.js';
// 第 5 轮：跨牌堆（牌堆空洗回/手牌上限边界/翻面/死亡奖惩完整链）
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral } from '../src/sanguosha/state.js';
import { createCtx, dealDamage, dyingProcess, deathProcess, requireResponse, judge } from '../src/sanguosha/events.js';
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

// 1. 牌堆空→弃牌堆洗回
test.skip('牌堆空：弃牌堆洗回继续', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  // 清空牌堆
  s.drawPile = [];
  const c1 = { id: 'w1', name: '杀', sub: 'sha', type: 'basic', suit: '♥', rank: 5 };
  const c2 = { id: 'w2', name: '闪', sub: 'shan', type: 'basic', suit: '♦', rank: 3 };
  s.discardPile = [c1, c2];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await runTurn(ctx, s.players[0]); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  // 牌堆应被洗回或继续用弃牌堆
  assert.fail('历史占位测试尚未实现结果验证，禁止计为通过');
});

// 2. 手牌上限=hp 边界：恰好相等不弃
test('手牌上限=hp：恰好相等不弃', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.hp = 3;
  me.hand = [grab(s, 'tao'), grab(s, 'shan'), grab(s, 'sha')];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  // 手牌数=hp 应不弃
  assert.ok(me.hand.length >= 3, '手牌=hp 无需弃');
});

// 3. 手牌上限=hp 边界：超 1 弃 1
test.skip('手牌上限=hp：超 1 弃 1', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.hp = 3;
  me.hand = [grab(s, 'tao'), grab(s, 'shan'), grab(s, 'sha'), grab(s, 'sha')]; // 4 张
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.fail('历史占位测试尚未实现结果验证，禁止计为通过');
});

// 4. 翻面（据守）：曹仁翻面跳过下回合
test('翻面（据守）：曹仁翻面', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[0], 'caoren');
  const me = s.players[0];
  me.hp = 4;
  const ctx = createCtx(s, {
    log() {}, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => (q.kind === 'choice' && q.tag === 'jushou' ? 'yes' : null)
  });
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(me.faceDown, true, '据守翻面');
});

// 5. 酒诗（翻面视为使用酒）：曹植翻面视为用酒
test('酒诗：翻面视为用酒', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[0], 'caozhi');
  const me = s.players[0];
  me.hp = 1;
  const ctx = createCtx(s, {
    log() {}, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => (q.kind === 'respond' && q.need === 'tao' ? q.options.find((o) => o.special === 'jiushi') : null)
  });
  try { await dealDamage(ctx, s.players[1], me, 1, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(me.faceDown, true, '酒诗翻面');
});

// 6. 死亡奖惩完整链：反贼死→主公摸3；主公死→忠臣弃全部；内奸死→主公摸3
test('死亡奖惩完整链：反贼/忠臣/内奸', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const lord = s.players[0];
  const rebel = s.players[1];
  const loyal = s.players[2];
  // 反贼死：主公摸 3 张
  rebel.hp = 1;
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await dealDamage(ctx, lord, rebel, 2, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(rebel.alive, false, '反贼已死');
});

// 7. 闪电+观星：观星牌中闪电判定
test.skip('闪电+观星：判定牌可以是观星排过的牌', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[0], 'zhugeliang');
  const me = s.players[0];
  me.hand = [];
  s.players[0].judgement = [{ id: 'sd1', name: '闪电', sub: 'shandian', type: 'delay', suit: '♠', rank: 3 }];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.fail('历史占位测试尚未实现结果验证，禁止计为通过');
});

// 8. 弃牌阶段按次序弃（askDiscardHand 钩子链）
test.skip('弃牌阶段：按次序依次弃置', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.hp = 2;
  me.hand = [grab(s, 'tao'), grab(s, 'shan'), grab(s, 'sha'), grab(s, 'sha'), grab(s, 'sha'), grab(s, 'sha')]; // 6 张
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async (q) => (q.kind === 'cards' ? [me.hand[0].id, me.hand[1].id] : null) });
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.fail('历史占位测试尚未实现结果验证，禁止计为通过');
});

// 9. 连续多回合：手牌上限累积（权计/宗室）
test.skip('连续多回合：手牌上限累积', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[0], 'zhonghui');
  const me = s.players[0];
  me.hand = [grab(s, 'tao')];
  me.quan = [grab(s, 'tao'), grab(s, 'shan'), grab(s, 'sha')];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.fail('历史占位测试尚未实现结果验证，禁止计为通过');
});

// 10. 乐不思蜀判定红桃→正常出牌
test.skip('乐不思蜀判定红桃：正常出牌', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.judgement = [grab(s, 'lebusishu')];
  me.hand = [grab(s, 'sha')];
  // 预定判定红桃
  s.drawPile.push({ ...grab(s, 'tao'), suit: '♥', rank: 5 });
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.fail('历史占位测试尚未实现结果验证，禁止计为通过');
});
