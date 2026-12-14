// 响应合法性：伪造/陈旧答案不得改变结算；自然回合入口翻表象；放权额外回合排队执行
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { GAME_OVER, ABORT } from '../src/sanguosha/events.js';
import { createState, applyGeneral } from '../src/sanguosha/state.js';
import { createCtx, dealDamage, askWuxie } from '../src/sanguosha/events.js';
import { runTurn, runTurns } from '../src/sanguosha/actions.js';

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

const mkIo = (handler) => ({
  log() {}, onState() {}, wait: async () => {}, isAborted() {},
  askHuman: async (q) => handler(q)
});

const swallow = (e) => { if (e !== GAME_OVER && e !== ABORT) throw e; };

test('求桃：不在本次选项内的伪造答案不得回血', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const dying = s.players[1];
  dying.hp = 1;
  dying.hand = [];
  const rescuer = s.players[0];
  applyGeneral(s, rescuer, 'zhangfei');
  rescuer.isHuman = true;
  const tao = grab(s, 'tao');
  const sha = grab(s, 'sha');
  rescuer.hand = [tao, sha];
  s.players.forEach((p) => { if (p !== rescuer && p !== dying) p.hand = []; });
  // 回答用「杀」的 id：不在求桃合法选项内 → 必须被拒绝
  const ctx = createCtx(s, mkIo((q) => (q.kind === 'respond' && q.need === 'tao' ? { cardIds: [sha.id] } : null)));
  try { await dealDamage(ctx, rescuer, dying, 2, {}); } catch (e) { swallow(e); }
  assert.ok(!dying.alive || dying.hp <= 0, '伪造答案无效，濒死未被救回');
  assert.ok(rescuer.hand.some((c) => c.id === sha.id), '杀仍在手中，未被伪造答案消耗');
});

test('求桃：合法选项正常回血（对照）', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const dying = s.players[1];
  dying.hp = 1;
  dying.hand = [];
  const rescuer = s.players[0];
  applyGeneral(s, rescuer, 'zhangfei');
  rescuer.isHuman = true;
  const tao1 = grab(s, 'tao');
  const tao2 = grab(s, 'tao');
  rescuer.hand = [tao1, tao2];
  s.players.forEach((p) => { if (p !== rescuer && p !== dying) p.hand = []; });
  const ctx = createCtx(s, mkIo((q) => (q.kind === 'respond' && q.need === 'tao' ? q.options[0] : null)));
  try { await dealDamage(ctx, rescuer, dying, 2, {}); } catch (e) { swallow(e); }
  assert.ok(dying.alive, '合法桃应救回（1-2+1+1=1）');
  assert.equal(rescuer.hand.length, 0, '桃被实际消耗');
});

test('无懈：回答非选项牌不翻转抵消状态也不消耗', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const le = grab(s, 'lebusishu');
  const wuxie = grab(s, 'wuxie');
  const fake = grab(s, 'tao');
  const p1 = s.players[1];
  p1.isHuman = true;
  p1.hand = [wuxie, fake];
  s.players.forEach((p) => { if (p !== p1) p.hand = []; });
  // 故意回答手牌里「不是无懈」的牌
  const nullified = await askWuxie(createCtx(s, mkIo((q) => (q.kind === 'wuxie' ? { cardIds: [fake.id] } : null))),
    le, s.players[2], s.players[0]);
  assert.equal(nullified, false, '伪造无懈不得抵消锦囊');
  assert.ok(p1.hand.some((c) => c.id === fake.id), '伪造的牌未被消耗');
});

test('无懈：合法选项正常抵消并消耗（对照）', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const le = grab(s, 'lebusishu');
  const wuxie = grab(s, 'wuxie');
  const p1 = s.players[1];
  p1.isHuman = true;
  p1.hand = [wuxie];
  s.players.forEach((p) => { if (p !== p1) p.hand = []; });
  const nullified = await askWuxie(createCtx(s, mkIo((q) => (q.kind === 'wuxie' ? q.options[0] : null))),
    le, s.players[2], s.players[0]);
  assert.equal(nullified, true, '合法无懈应抵消锦囊');
  assert.ok(!p1.hand.length, '无懈被消耗');
});

test('自然回合入口翻出延后表象（不依赖手工调用 flush）', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.players.forEach((p) => { p.isHuman = false; });
  const p = s.players[1];
  p.apparentDelayed = true;
  p.apparentPending = 'rebel';
  p.apparentReason = '测试挂起';
  const ctx = createCtx(s, mkIo(() => null));
  try { await runTurns(ctx, { maxTurns: 8 }); } catch (e) { swallow(e); }
  assert.equal(p.apparentDelayed, false, '下个自然回合入口应翻出挂起表象');
  assert.equal(p.apparentIdentity, 'rebel');
});

test('放权额外回合：由 runTurns 在外层回合后排空执行', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  // 0 号主公换成刘禅（放权）
  applyGeneral(s, s.players[0], 'liushan');
  const lord = s.players[0];
  lord.isHuman = true;
  const partner = s.players[2];
  const logs = [];
  const io = {
    log: (t) => logs.push(typeof t === 'string' ? t : ''),
    onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => {
      if (q.tag === 'fangquan') return 'yes'; // 跳过出牌阶段
      if (q.tag === 'fangquan-give') return 'yes'; // 弃一张牌发动
      if (q.kind === 'cards') return (lord.hand[0] ? [lord.hand[0].id] : null);
      if (q.kind === 'targets' && String(q.prompt || '').includes('额外回合')) return [partner.seat];
      return null;
    }
  };
  const ctx = createCtx(s, io);
  lord.hand = [grab(s, 'tao')];
  try { await runTurns(ctx, { maxTurns: 3 }); } catch (e) { swallow(e); }
  assert.ok(logs.some((t) => t.includes('获得一个额外回合')), '放权生效并记录');
  assert.equal(s.pendingExtraTurns?.length ?? 0, 0, '额外回合队列被排空');
  assert.equal(s.turnSeat, null, '回合结束后 turnSeat 复位');
});
