// Round13. 印记系统：田/权/醇/化身的计数与转换
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral, distanceTo } from '../src/sanguosha/state.js';
import { createCtx, dealDamage, tuntianCheck, gainHuashen, setHuashenActive } from '../src/sanguosha/events.js';
import { runTurn } from '../src/sanguosha/actions.js';
import { hasSkill } from '../src/sanguosha/state.js';

const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];

function setup(opts = {}) {
  const s = createState({ seed: opts.seed ?? 9 });
  s.players.forEach((p) => { p.isHuman = false; });
  s.players[0].identity = 'lord';
  applyGeneral(s, s.players[0], opts.meGeneral || 'zhangfei');
  OTHERS.forEach((gid, idx) => {
    const p = s.players[idx + 1];
    applyGeneral(s, p, gid);
    p.identity = opts.idents?.[idx] || 'rebel';
  });
  if (opts.human !== false) s.players[0].isHuman = true;
  s.phase = 'running';
  return s;
}

function grab(s, sub) {
  const i = s.drawPile.findIndex((c) => c.sub === sub);
  assert.ok(i >= 0, `牌堆找不到 ${sub}`);
  return s.drawPile.splice(i, 1)[0];
}

function presetJudge(s, pred) {
  const i = s.drawPile.findIndex(pred);
  assert.ok(i >= 0, '牌堆找不到满足条件的判定牌');
  const [c] = s.drawPile.splice(i, 1);
  s.drawPile.push(c);
  return c;
}

const mkIo = (handlers = [], logs = []) => ({
  log(t) { logs.push(t); }, onState() {}, wait: async () => {}, isAborted() {},
  askHuman: async (q) => { for (const h of handlers) { const r = h(q); if (r !== undefined) return r; } return null; }
});

// ===== 田（屯田/凿险/急袭） =====

test('屯田计数：回合外三次失去牌置三张田（计数累加）', async () => {
  const s = setup({ human: false });
  const dengai = s.players[1];
  applyGeneral(s, dengai, 'dengai');
  s.players.forEach((p) => { p.isHuman = p === dengai; });
  const ctx = createCtx(s, mkIo([(q) => (q.tag === 'tuntian' ? 'yes' : null)]));
  for (let i = 0; i < 3; i++) {
    presetJudge(s, (c) => c.suit !== '♥');
    await tuntianCheck(ctx, dengai);
  }
  assert.equal(dengai.fields.length, 3, '三次非红桃判定置三张田');
});

test('屯田：红桃判定不置田，且自己回合内不触发', async () => {
  const s = setup({ human: false });
  const dengai = s.players[1];
  applyGeneral(s, dengai, 'dengai');
  s.players.forEach((p) => { p.isHuman = p === dengai; });
  const ctx = createCtx(s, mkIo([(q) => (q.tag === 'tuntian' ? 'yes' : null)]));
  presetJudge(s, (c) => c.suit === '♥');
  await tuntianCheck(ctx, dengai);
  assert.equal((dengai.fields || []).length, 0, '红桃判定不置田');
  // 自己回合：turnSeat === seat → 直接返回，连询问都没有
  let asks = 0;
  s.turnSeat = dengai.seat;
  const ctx2 = createCtx(s, mkIo([(q) => { if (q.tag === 'tuntian') asks++; return 'yes'; }]));
  await tuntianCheck(ctx2, dengai);
  assert.equal(asks, 0, '自己回合内屯田不触发');
  assert.equal((dengai.fields || []).length, 0);
});

test('屯田距离：每张田让邓艾计算与其他角色的距离-1', async () => {
  const s = setup({ human: false });
  const dengai = s.players[1];
  applyGeneral(s, dengai, 'dengai');
  const before = distanceTo(s, dengai.seat, 4);
  dengai.fields = [grab(s, 'sha'), grab(s, 'shan')];
  const after = distanceTo(s, dengai.seat, 4);
  assert.equal(after, Math.max(1, before - 2), '两张田 → 距离-2（最小为1）');
});

test('凿险觉醒：田≥3 准备阶段觉醒，减上限获得急袭', async () => {
  const s = setup({ meGeneral: 'dengai' });
  const me = s.players[0];
  me.hand = [];
  me.fields = [grab(s, 'sha'), grab(s, 'sha'), grab(s, 'sha')];
  const maxHp = me.maxHp;
  const logs = [];
  const ctx = createCtx(s, mkIo([(q) => (q.kind === 'play' ? { type: 'end' } : null)], logs));
  try { await runTurn(ctx, me); } catch (e) {}
  assert.equal(me.maxHp, maxHp - 1, '凿险觉醒体力上限-1');
  assert.ok(me.awakenedSkills.includes('jixi'), '觉醒获得急袭');
  assert.ok(hasSkill(me, 'jixi'), '急袭技能生效');
  assert.ok(logs.some((l) => l.includes('凿险')), '凿险觉醒日志');
});

test('急袭消耗顺序：优先使用最早置入的田（fields[0]）', async () => {
  const s = setup({ meGeneral: 'dengai' });
  const me = s.players[0];
  me.hand = [];
  me.awakenedSkills = [...(me.awakenedSkills || []), 'jixi'];
  const first = grab(s, 'tao');
  const second = grab(s, 'shan');
  me.fields = [first, second];
  const victim = s.players[1];
  victim.hand = [grab(s, 'wuxie')];
  let plays = 0;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'play') {
        plays++;
        return plays === 1 ? { type: 'skill', skill: 'jixi', cardIds: [], targets: [1] } : { type: 'end' };
      }
      return null;
    }
  ]));
  try { await runTurn(ctx, me); } catch (e) {}
  assert.equal(me.fields.length, 1, '消耗一张田');
  assert.equal(me.fields[0].id, second.id, '剩余的是后置入的田（先置先用）');
});

// ===== 权（权计/自立/排异） =====

test('权计计数：每受 1 点伤害摸 1 置 1 权（2 点伤害置 2 权）', async () => {
  const s = setup({ human: false });
  const zhonghui = s.players[1];
  applyGeneral(s, zhonghui, 'zhonghui');
  s.players.forEach((p) => { p.isHuman = p === zhonghui; });
  const ctx = createCtx(s, mkIo([(q) => (q.tag === 'quanji' ? 'yes' : null)]));
  try { await dealDamage(ctx, s.players[0], zhonghui, 2, {}); } catch (e) {}
  assert.equal(zhonghui.quan.length, 2, '2 点伤害置 2 张权（计数正确）');
});

test('权计：手牌上限 + 权数（弃牌阶段多留牌）', async () => {
  const s = setup({ meGeneral: 'zhonghui' });
  const me = s.players[0];
  me.hp = 3;
  me.hand = [grab(s, 'sha'), grab(s, 'sha'), grab(s, 'sha'), grab(s, 'sha')];
  me.quan = [grab(s, 'tao'), grab(s, 'shan')]; // 2 权 → 上限 3+2=5
  const ctx = createCtx(s, mkIo([(q) => (q.kind === 'play' ? { type: 'end' } : null)]));
  try { await runTurn(ctx, me); } catch (e) {}
  // 摸 2 → 6 张，弃到上限 5
  assert.equal(me.hand.length, 5, '手牌上限 3+2权=5（弃 1 张）');
});

test('自立觉醒：权≥3 准备阶段觉醒，减上限获得排异', async () => {
  const s = setup({ meGeneral: 'zhonghui' });
  const me = s.players[0];
  me.hand = [];
  me.quan = [grab(s, 'sha'), grab(s, 'sha'), grab(s, 'sha')];
  const maxHp = me.maxHp;
  const logs = [];
  const ctx = createCtx(s, mkIo([
    (q) => (q.tag === 'zili' ? 'draw' : null),
    (q) => (q.kind === 'play' ? { type: 'end' } : null)
  ], logs));
  try { await runTurn(ctx, me); } catch (e) {}
  assert.equal(me.maxHp, maxHp - 1, '自立觉醒体力上限-1');
  assert.ok(me.awakenedSkills.includes('paiyi'), '觉醒获得排异');
  assert.ok(logs.some((l) => l.includes('自立')), '自立觉醒日志');
});

test('排异：移去一张权令目标摸 2，目标手牌更多则受到 1 点伤害', async () => {
  const s = setup({ meGeneral: 'zhonghui' });
  const me = s.players[0];
  me.hand = [];
  me.awakenedSkills = [...(me.awakenedSkills || []), 'paiyi'];
  me.quan = [grab(s, 'sha')];
  const target = s.players[1];
  target.hand = [grab(s, 'sha'), grab(s, 'sha'), grab(s, 'sha'), grab(s, 'sha')]; // 4 张
  const hp = target.hp;
  let plays = 0;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'play') {
        plays++;
        return plays === 1 ? { type: 'skill', skill: 'paiyi', cardIds: [], targets: [1] } : { type: 'end' };
      }
      return null;
    }
  ]));
  try { await runTurn(ctx, me); } catch (e) {}
  assert.equal(me.quan.length, 0, '权被移去');
  assert.ok(target.hand.length >= 6, '目标摸 2 张');
  assert.equal(target.hp, hp - 1, '目标手牌多于我，受到 1 点伤害');
});

// ===== 醇（醇醪） =====

test('醇醪：结束阶段无醇时可将全部杀置为醇（计数）', async () => {
  const s = setup({ meGeneral: 'chengpu' });
  const me = s.players[0];
  me.hand = [grab(s, 'sha'), grab(s, 'sha'), grab(s, 'sha')];
  me.hp = 4;
  const ctx = createCtx(s, mkIo([
    (q) => (q.tag === 'chunlao' ? 'yes' : null),
    (q) => (q.kind === 'play' ? { type: 'end' } : null)
  ]));
  try { await runTurn(ctx, me); } catch (e) {}
  assert.equal(me.chun.length, 3, '三张杀置为三张醇（计数正确）');
  assert.equal(me.hand.filter((c) => c.sub === 'sha').length, 0, '杀已离手');
});

test('醇醪救人：濒死时消耗一张醇视为其使用酒', async () => {
  const s = setup({ human: false });
  const helper = s.players[1];
  applyGeneral(s, helper, 'chengpu');
  helper.isHuman = true;
  helper.chun = [grab(s, 'sha')];
  const dying = s.players[2];
  dying.hp = 1;
  dying.hand = [];
  s.players.forEach((p) => { if (p !== helper) p.hand = []; });
  const logs = [];
  const ctx = createCtx(s, mkIo([
    (q) => (q.tag === 'chunlao-save' ? 'yes' : null)
  ], logs));
  try { await dealDamage(ctx, s.players[0], dying, 1, {}); } catch (e) {}
  assert.ok(dying.alive, '醇醪救回');
  assert.equal(dying.hp, 1, '醇视为酒回复 1 点');
  assert.equal(helper.chun.length, 0, '醇被消耗');
  assert.ok(logs.some((l) => l.includes('醇醪')), '醇醪救人日志');
});

// ===== 化身（左慈） =====

test('化身：获得 3 张化身牌并亮出一张获得其技能', async () => {
  const s = setup({ human: false });
  const zuoci = s.players[1];
  applyGeneral(s, zuoci, 'zuoci');
  const ctx = createCtx(s, mkIo());
  gainHuashen(ctx, zuoci, 3);
  assert.equal(zuoci.huashenPool.length, 3, '化身池 3 张');
  const pick = zuoci.huashenPool[0];
  setHuashenActive(ctx, zuoci, pick);
  assert.equal(zuoci.huashenActive.generalId, pick, '亮出化身（记录武将与其一个技能）');
  assert.ok(zuoci.huashenActive.skillId, '化身带技能 id');
});

test('新生：每受 1 点伤害获得一张新化身（计数）', async () => {
  const s = setup({ human: false });
  const zuoci = s.players[1];
  applyGeneral(s, zuoci, 'zuoci');
  gainHuashen(createCtx(s, mkIo()), zuoci, 2);
  const before = zuoci.huashenPool.length;
  const ctx = createCtx(s, mkIo());
  try { await dealDamage(ctx, s.players[0], zuoci, 2, {}); } catch (e) {}
  assert.equal(zuoci.huashenPool.length, before + 2, '2 点伤害获得 2 张新化身');
});

test('化身：准备阶段可更换亮出的化身', async () => {
  const s = setup({ meGeneral: 'zuoci' });
  const me = s.players[0];
  me.hand = [];
  const ctx0 = createCtx(s, mkIo());
  gainHuashen(ctx0, me, 3);
  const first = me.huashenPool[0];
  const second = me.huashenPool[1];
  setHuashenActive(ctx0, me, first);
  const ctx = createCtx(s, mkIo([
    (q) => (q.tag === 'huashen-change' ? second : null),
    (q) => (q.kind === 'play' ? { type: 'end' } : null)
  ]));
  try { await runTurn(ctx, me); } catch (e) {}
  assert.equal(me.huashenActive.generalId, second, '准备阶段更换了化身');
});
