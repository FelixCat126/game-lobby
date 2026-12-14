import { GAME_OVER as AUDIT_GAME_OVER, ABORT as AUDIT_ABORT } from '../src/sanguosha/events.js';
// F. 内奸迷惑性 + 表象身份推断
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral, recordBehavior } from '../src/sanguosha/state.js';
import { createCtx, dealDamage, deathProcess, flushDelayedReveals } from '../src/sanguosha/events.js';
import { loyaltyScore, predictedSide } from '../src/sanguosha/ai.js';

const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];

function setup(opts = {}) {
  const s = createState({ seed: opts.seed ?? 3 });
  s.players.forEach((p) => { p.isHuman = false; });
  s.players[0].identity = 'lord';
  OTHERS.forEach((gid, idx) => {
    const p = s.players[idx + 1];
    applyGeneral(s, p, gid);
    p.identity = opts.idents?.[idx] || 'rebel';
  });
  s.players[0].isHuman = true; // 表象明置仅人类局生效
  s.phase = 'running';
  return s;
}

const mkIo = (logs = []) => ({
  log(t) { logs.push(t); }, onState() {}, wait: async () => {}, isAborted() {},
  askHuman: async () => null
});

const SHA = { id: 'fake-sha', sub: 'sha', name: '杀', suit: '♠', rank: 7, type: 'basic' };
const NANMAN = { id: 'fake-nm', sub: 'nanman', name: '南蛮入侵', suit: '♠', rank: 7, type: 'trick' };

// 1. 内奸击杀明置反贼 → 亮表象忠臣（迷惑性），真身仍是内奸
test('内奸击杀明置反贼：亮表象忠臣而非暴露内奸', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'loyal', 'rebel', 'spy', 'loyal', 'rebel'] });
  const spy = s.players[5]; // 内奸
  assert.equal(spy.identity, 'spy');
  const rebel = s.players[1];
  rebel.identityRevealed = true; // 已明置的反贼
  rebel.hp = 1;
  rebel.hand = [];
  const ctx = createCtx(s, mkIo());
  try { await dealDamage(ctx, spy, rebel, 2, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(rebel.alive, false);
  assert.equal(spy.apparentDelayed, true, '内奸挂延后表象明置');
  assert.equal(spy.apparentPending, 'loyal', '待翻表象：忠臣（不是内奸）');
  flushDelayedReveals(ctx);
  assert.equal(spy.apparentIdentity, 'loyal', '内奸亮表象忠臣（迷惑性）');
  assert.equal(spy.identityRevealed, false, '真身内奸不暴露');
  assert.equal(spy.identity, 'spy', '真实身份不变');
  // AI 推断：表象忠臣 → 倾向分 +65
  assert.equal(loyaltyScore(ctx, spy), 65, 'AI 把表象忠臣当忠臣看');
});

// 2. 内奸 AOE 蹭主公 → 不亮表象、弱证据（不轻易跳反）
test('内奸放南蛮蹭到主公：不亮表象，倾向分仅小降', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'loyal', 'rebel', 'spy', 'loyal', 'rebel'] });
  const spy = s.players[5];
  const lord = s.players[0];
  const ctx = createCtx(s, mkIo());
  try { await dealDamage(ctx, spy, lord, 1, { card: NANMAN }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(spy.apparentIdentity, null, 'AOE 蹭伤不亮表象');
  assert.equal(s.lordDamage[5] || 0, 0, 'AOE 不计 lordDamage');
  const score = loyaltyScore(ctx, spy);
  assert.ok(score < 0 && score > -5, `间接伤害弱证据：倾向分小幅为负（实际 ${score}）`);
  // 主公视角：一次 AOE 蹭伤不足以视为敌人
  assert.notEqual(predictedSide(ctx, lord, spy), 'enemy', '主公不轻易把 AOE 蹭伤者当反贼');
});

// 3. 对比：直接杀主公 → 强证据，立即表象反贼
test('直接杀主公：强证据立即表象反贼，主公视为敌人', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'loyal', 'rebel', 'spy', 'loyal', 'rebel'] });
  const spy = s.players[5];
  const lord = s.players[0];
  const ctx = createCtx(s, mkIo());
  try { await dealDamage(ctx, spy, lord, 1, { card: SHA }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(spy.apparentIdentity, 'rebel', '直接杀主公 → 表象反贼');
  assert.equal(spy.identity, 'spy', '真身内奸不变');
  assert.equal(loyaltyScore(ctx, spy), -65, 'AI 按表象反贼给 -65');
  assert.equal(predictedSide(ctx, lord, spy), 'enemy', '主公视为敌人');
});

// 4. 攻击表象反贼的玩家得忠臣分（推断传播正 credit）
test('攻击表象反贼 → 推断为忠臣方（主公视角 friend）', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const attacker = s.players[1];
  const apparentRebel = s.players[2];
  apparentRebel.apparentIdentity = 'rebel'; // 已跳反
  const lord = s.players[0];
  const ctx = createCtx(s, mkIo());
  for (let i = 0; i < 8; i++) recordBehavior(s, 'damage', attacker.seat, apparentRebel.seat, 1);
  const score = loyaltyScore(ctx, attacker);
  assert.ok(score >= 15, `持续攻击表象反贼 → 忠臣倾向分 ≥15（实际 ${score}）`);
  assert.equal(predictedSide(ctx, lord, attacker), 'friend', '主公视其为忠臣方');
});

// 5. 内奸 AI 打法：前期主公是朋友、表象反贼是敌人、表象忠臣不动
test('内奸 AI：反贼≥2 时主公是 friend，表象反贼是 enemy，表象忠臣不碰', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'loyal', 'rebel', 'spy', 'loyal', 'rebel'] });
  const spy = s.players[5];
  const lord = s.players[0];
  const apparentRebel = s.players[1];
  apparentRebel.apparentIdentity = 'rebel';
  const apparentLoyal = s.players[2];
  apparentLoyal.apparentIdentity = 'loyal';
  const ctx = createCtx(s, mkIo());
  // 反贼存活 4（players 1,2,4,7 → 其中 players[2] 被设为 loyal 表象但真身 rebel）
  assert.equal(predictedSide(ctx, spy, lord), 'friend', '反贼≥2：内奸不直接动主公');
  assert.equal(predictedSide(ctx, spy, apparentRebel), 'enemy', '内奸打表象反贼装忠臣');
  assert.equal(predictedSide(ctx, spy, apparentLoyal), 'neutral', '反贼≥2：内奸不碰表象忠臣');
  // 反贼清到只剩 1（阵亡公开亮身份后）：表象忠臣变成可打击对象
  s.players.forEach((p) => { if (p.identity === 'rebel' && p !== apparentRebel) { p.alive = false; p.identityRevealed = true; } });
  assert.equal(predictedSide(ctx, spy, apparentLoyal), 'enemy', '公开反贼≤1：内奸转头削弱主公方');
});

// 6. 内奸阵亡翻真身：表象作废，AI 按真身份（中立 0 分）
test('内奸阵亡翻真身：表象忠臣作废，露出内奸', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'loyal', 'rebel', 'spy', 'loyal', 'rebel'] });
  const spy = s.players[5];
  spy.apparentIdentity = 'loyal'; // 生前装忠臣
  const ctx = createCtx(s, mkIo());
  assert.equal(loyaltyScore(ctx, spy), 65, '生前：表象忠臣 65 分');
  try { await deathProcess(ctx, spy, s.players[1]); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(spy.identityRevealed, true, '阵亡翻真身');
  assert.equal(loyaltyScore(ctx, spy), 0, '死后：真身内奸，表象作废');
});

// 7. 表象只亮一次：已亮表象忠臣后再直杀主公，表象不被反复改写
test('表象不反复：亮过表象忠臣后再打主公，表象不立即改写', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'loyal', 'rebel', 'spy', 'loyal', 'rebel'] });
  const spy = s.players[5];
  spy.apparentIdentity = 'loyal';
  const lord = s.players[0];
  const ctx = createCtx(s, mkIo());
  try { await dealDamage(ctx, spy, lord, 1, { card: SHA }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(spy.apparentIdentity, 'loyal', '已亮过的表象不被覆盖');
  assert.ok((s.lordDamage[5] || 0) >= 1, '但直接伤害仍被记录');
});

// 8. 决斗/火攻指定主公也算直接攻击
test('决斗主公：同样算直接攻击（表象反贼）', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'loyal', 'rebel', 'spy', 'loyal', 'rebel'] });
  const rebel = s.players[1];
  const JUEDOU = { id: 'fake-jd', sub: 'juedou', name: '决斗', suit: '♦', rank: 1, type: 'trick' };
  const ctx = createCtx(s, mkIo());
  try { await dealDamage(ctx, rebel, s.players[0], 1, { card: JUEDOU }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(rebel.apparentIdentity, 'rebel', '决斗主公 → 表象反贼');
});

// 9. 击杀【表象反贼】也算除贼（误杀装反的忠臣也看起来像忠臣）
test('击杀表象反贼（哪怕真身是忠臣）：杀手照样亮表象忠臣', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'loyal', 'rebel', 'spy', 'loyal', 'rebel'] });
  const killer = s.players[1];
  const victim = s.players[2];
  victim.identity = 'loyal'; // 真身忠臣
  victim.apparentIdentity = 'rebel'; // 但跳了反（表象反贼）
  victim.hp = 1;
  victim.hand = [];
  const ctx = createCtx(s, mkIo());
  try { await dealDamage(ctx, killer, victim, 2, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(victim.alive, false);
  assert.equal(killer.apparentDelayed, true, '杀手挂延后表象');
  assert.equal(killer.apparentPending, 'loyal', '杀表象反贼 → 表象忠臣');
});
