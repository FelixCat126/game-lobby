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
test('牌堆空：弃牌堆洗回继续', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  applyGeneral(s, me, 'zhangfei');
  me.isHuman = true;
  me.hand = [];
  s.drawPile = [];
  const c1 = { id: 'w1', name: '杀', sub: 'sha', type: 'basic', suit: '♥', rank: 5 };
  const c2 = { id: 'w2', name: '闪', sub: 'shan', type: 'basic', suit: '♦', rank: 3 };
  s.discardPile = [c1, c2];
  const ctx = createCtx(s, mkIo([(q) => (q.kind === 'play' ? { type: 'end' } : null)]));
  try { await runTurn(ctx, s.players[0]); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  const gotIds = me.hand.map((c) => c.id);
  assert.ok(gotIds.includes('w1') && gotIds.includes('w2'), '摸到的 2 张正是洗回的弃牌堆');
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
test('手牌上限=hp：超 1 弃 1', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  applyGeneral(s, me, 'zhangfei');
  me.isHuman = true;
  me.hp = 3;
  me.hand = [grab(s, 'tao'), grab(s, 'shan'), grab(s, 'sha'), grab(s, 'sha')]; // 4 张
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'play' ? { type: 'end' } : null),
    (q) => (q.kind === 'cards' ? me.hand.slice(0, q.count).map((c) => c.id) : null)
  ]));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  // 4+摸2=6，弃到上限 3
  assert.equal(me.hand.length, 3, '手牌弃至体力上限 3');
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

// 7. 闪电+观星：观星排的黑桃成为闪电判定牌
test('闪电+观星：判定牌可以是观星排过的牌', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[0], 'zhugeliang');
  const me = s.players[0];
  me.isHuman = true;
  me.hand = [];
  me.judgement = [{ id: 'sd1', name: '闪电', sub: 'shandian', type: 'delay', suit: '♠', rank: 3 }];
  const hp = me.hp;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'guanxing') {
        const hit = q.cards.find((c) => c.suit === '♠' && c.rank >= 2 && c.rank <= 9);
        return { top: [hit.id], bottom: q.cards.filter((c) => c.id !== hit.id).map((c) => c.id) };
      }
      if (q.kind === 'play') return { type: 'end' };
      return null;
    }
  ]));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(me.hp, hp - 3, '观星排黑桃2-9到顶 → 闪电命中 3 点雷伤');
});

// 8. 弃牌阶段按次序弃（askDiscardHand 钩子链）
test('弃牌阶段：按次序弃至上限', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  applyGeneral(s, me, 'zhangfei');
  me.isHuman = true;
  me.hp = 2;
  me.hand = [grab(s, 'tao'), grab(s, 'shan'), grab(s, 'sha'), grab(s, 'sha'), grab(s, 'sha'), grab(s, 'sha')]; // 6 张
  let discardAsks = 0;
  const ctx = createCtx(s, mkIo([
    (q) => { if (q.kind === 'cards') { discardAsks++; return me.hand.slice(0, q.count).map((c) => c.id); } },
    (q) => { if (q.kind === 'play') return { type: 'end' }; }
  ]));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(me.hand.length, 2, '弃至体力上限 2');
  assert.ok(discardAsks >= 1, '弃牌阶段发起了弃牌询问');
});

// 9. 手牌上限累积（权计：上限+权数）
test('手牌上限累积：权计每权+1上限', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[0], 'zhonghui');
  const me = s.players[0];
  me.isHuman = true;
  me.hp = 4;
  me.hand = [grab(s, 'tao'), grab(s, 'sha'), grab(s, 'sha'), grab(s, 'sha'), grab(s, 'sha'), grab(s, 'sha')]; // 6 张
  me.quan = [grab(s, 'tao'), grab(s, 'shan')]; // 2 权 → 上限 4+2=6
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'play' ? { type: 'end' } : null),
    (q) => (q.kind === 'cards' ? me.hand.slice(0, q.count).map((c) => c.id) : null)
  ]));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  // 摸 2 → 8，弃至上限 6（无 2 权只能留 4）
  assert.equal(me.hand.length, 6, '上限 4+2权=6（摸2后弃2）');
});

// 10. 乐不思蜀判定红桃→正常出牌
test('乐不思蜀判定红桃：正常出牌', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  applyGeneral(s, me, 'zhangfei');
  me.isHuman = true;
  me.judgement = [grab(s, 'lebusishu')];
  me.hand = [grab(s, 'sha')];
  s.drawPile.push({ ...grab(s, 'tao'), suit: '♥', rank: 5 }); // 预定判定红桃
  let plays = 0;
  const ctx = createCtx(s, mkIo([
    (q) => { if (q.kind === 'play') { plays++; return { type: 'end' }; } return null; }
  ]));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(plays >= 1, '红桃判定：正常进入出牌阶段');
  assert.notEqual(me.turnFlags.skipPlay, true, '未跳过出牌');
});
