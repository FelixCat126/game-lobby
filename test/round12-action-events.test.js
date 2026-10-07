import { GAME_OVER as AUDIT_GAME_OVER, ABORT as AUDIT_ABORT } from '../src/sanguosha/events.js';
// G. 动效事件：emitAction 覆盖判定/濒死/死亡/表象明置/闪避/主动技
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral } from '../src/sanguosha/state.js';
import { createCtx, dealDamage, judge, autoReveal, flushDelayedReveals } from '../src/sanguosha/events.js';
import { runTurn, resolveShaAt } from '../src/sanguosha/actions.js';

const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];

function setup(opts = {}) {
  const s = createState({ seed: opts.seed ?? 5 });
  s.players.forEach((p) => { p.isHuman = false; });
  s.players[0].identity = 'lord';
  applyGeneral(s, s.players[0], opts.meGeneral || 'zhangfei');
  OTHERS.forEach((gid, idx) => {
    const p = s.players[idx + 1];
    applyGeneral(s, p, gid);
    p.identity = opts.idents?.[idx] || 'rebel';
  });
  s.players[0].isHuman = true;
  s.phase = 'running';
  return s;
}

function grab(s, sub) {
  const i = s.drawPile.findIndex((c) => c.sub === sub);
  assert.ok(i >= 0, `牌堆找不到 ${sub}`);
  return s.drawPile.splice(i, 1)[0];
}

const mkIo = (actions = []) => ({
  log() {}, onState() {}, wait: async () => {}, isAborted() {},
  onAction(a) { actions.push(a); },
  askHuman: async () => null
});

// 1. 判定发射 judge 动作（含判定牌与有利/不利）
test('动效：判定发射 judge 动作', async () => {
  const s = setup();
  const actions = [];
  const ctx = createCtx(s, mkIo(actions));
  await judge(ctx, s.players[0], '乐不思蜀', (c) => c.suit === '♥');
  const j = actions.find((a) => a.type === 'judge');
  assert.ok(j, '判定应有 judge 动作');
  assert.equal(j.sourceSeat, 0, '判定者座位');
  assert.ok(j.cardName, '带判定牌名');
});

// 2. 濒死/死亡发射 dying/death 动作
test('动效：濒死发射 dying、死亡发射 death', async () => {
  const s = setup({ human: false });
  s.players.forEach((p) => { p.isHuman = false; });
  const victim = s.players[1];
  victim.hp = 1;
  victim.hand = [];
  s.players.forEach((p) => { if (p !== victim) p.hand = []; });
  const actions = [];
  const ctx = createCtx(s, mkIo(actions));
  try { await dealDamage(ctx, s.players[0], victim, 2, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  const dying = actions.find((a) => a.type === 'dying');
  assert.ok(dying, '濒死应有 dying 动作');
  assert.equal(dying.targetSeat, victim.seat);
  const death = actions.find((a) => a.type === 'death');
  assert.ok(death, '死亡应有 death 动作');
  assert.equal(death.targetSeat, victim.seat);
  assert.ok(death.cardName, 'death 带身份名');
});

// 3. 表象明置发射 reveal 动作（立即 + flush 延后）
test('动效：表象明置发射 reveal 动作（立即与延后）', async () => {
  const s = setup();
  const actions = [];
  const ctx = createCtx(s, mkIo(actions));
  autoReveal(ctx, s.players[1], '直接攻击主公', 'rebel', false);
  const r1 = actions.find((a) => a.type === 'reveal');
  assert.ok(r1, '立即明置应有 reveal 动作');
  assert.equal(r1.cardName, '反贼');
  // 延后：先挂起，flush 时发射
  autoReveal(ctx, s.players[2], '击杀反贼', 'loyal');
  assert.equal(actions.filter((a) => a.type === 'reveal').length, 1, '延后时不发射');
  flushDelayedReveals(ctx);
  const r2 = actions.filter((a) => a.type === 'reveal');
  assert.equal(r2.length, 2, 'flush 后补发 reveal');
  assert.equal(r2[1].cardName, '忠臣');
});

// 4. 闪避成功发射 dodge 动作
test('动效：出闪成功发射 dodge 动作', async () => {
  const s = setup();
  const me = s.players[0];
  const target = s.players[1];
  target.isHuman = true;
  const shan = grab(s, 'shan');
  target.hand = [shan];
  const sha = grab(s, 'sha');
  me.hand = [sha];
  const actions = [];
  const ctx = createCtx(s, {
    ...mkIo(actions),
    askHuman: async (q) => (q.kind === 'respond' && q.need === 'shan' && q.options?.length ? q.options[0] : null)
  });
  const hp = target.hp;
  try { await resolveShaAt(ctx, me, sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hp, hp, '闪避成功不掉血');
  const d = actions.find((a) => a.type === 'dodge');
  assert.ok(d, '闪避应有 dodge 动作');
  assert.equal(d.sourceSeat, target.seat, '闪避者是动作主体');
});

// 5. 主动技经 executeSkill 发射 skill 动作（中文标签）
test('动效：主动技发射 skill 动作且用中文标签', async () => {
  const s = setup({ meGeneral: 'sunquan' });
  const me = s.players[0];
  me.hand = [grab(s, 'sha'), grab(s, 'tao')];
  const actions = [];
  let plays = 0;
  const ctx = createCtx(s, {
    ...mkIo(actions),
    askHuman: async (q) => {
      if (q.kind === 'play') {
        plays++;
        return plays === 1
          ? { type: 'skill', skill: 'zhiheng', cardIds: me.hand.map((c) => c.id), targets: [] }
          : { type: 'end' };
      }
      return null;
    }
  });
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  const sk = actions.find((a) => a.type === 'skill');
  assert.ok(sk, '主动技应有 skill 动作');
  assert.equal(sk.cardSub, 'zhiheng');
  assert.match(sk.cardName, /制衡/, '技能名是中文标签');
});

// 7. 闪电伤害动作带 cardSub=shandian（UI 雷劈特效的开关）
test('动效：闪电伤害动作带 cardSub=shandian', async () => {
  const s = setup();
  const actions = [];
  const ctx = createCtx(s, mkIo(actions));
  const SD = { id: 'fake-sd', sub: 'shandian', name: '闪电', suit: '♠', rank: 4, type: 'delay' };
  try { await dealDamage(ctx, null, s.players[1], 3, { card: SD, nature: 'thunder' }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  const d = actions.find((a) => a.type === 'damage');
  assert.ok(d, '闪电伤害应有 damage 动作');
  assert.equal(d.cardSub, 'shandian', 'UI 凭 cardSub 触发雷劈特效');
  assert.equal(d.amount, 3, '闪电 3 点伤害');
});
test('动效：南蛮入侵 use 动作带全部目标座位', async () => {
  const s = setup();
  const me = s.players[0];
  const nm = grab(s, 'nanman');
  me.hand = [nm];
  const actions = [];
  const ctx = createCtx(s, mkIo(actions));
  const { resolveUse } = await import('../src/sanguosha/actions.js');
  try { await resolveUse(ctx, me, { cardIds: [nm.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  const use = actions.find((a) => a.type === 'use' && a.cardSub === 'nanman');
  assert.ok(use, 'AOE 应有 use 动作');
  assert.ok(Array.isArray(use.targetSeats) && use.targetSeats.length >= 7, `南蛮应带 7 个目标（实际 ${use.targetSeats?.length}）`);
});

// 7. 闪电移往下家发射 shandian-move 动作（UI 电弧跳移动效）
test('动效：闪电未命中移往下家时发射 shandian-move 动作', async () => {
  const s = setup();
  const me = s.players[0];
  me.hand = [];
  me.judgement = [{ id: 'sd-mv', name: '闪电', sub: 'shandian', type: 'delay', suit: '♠', rank: 4 }];
  // 判定牌设为安全牌（非黑桃2-9）
  const i = s.drawPile.findIndex((c) => !(c.suit === '♠' && c.rank >= 2 && c.rank <= 9));
  const [jc] = s.drawPile.splice(i, 1);
  s.drawPile.push(jc);
  const actions = [];
  const ctx = createCtx(s, mkIo(actions));
  try { await runTurn(ctx, me); } catch (e) {}
  const mv = actions.find((a) => a.type === 'shandian-move');
  assert.ok(mv, '闪电移动应有 shandian-move 动作');
  assert.equal(mv.sourceSeat, me.seat, '来源是当前判定者');
  assert.equal(mv.targetSeat, 1, '移向下家 seat1');
  assert.ok(s.players[1].judgement.some((c) => c.sub === 'shandian'), '闪电确实移入下家判定区');
});
