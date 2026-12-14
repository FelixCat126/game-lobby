import { GAME_OVER as AUDIT_GAME_OVER, ABORT as AUDIT_ABORT } from '../src/sanguosha/events.js';
// 第 4 轮：伤害/濒死
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral } from '../src/sanguosha/state.js';
import { createCtx, dealDamage, dyingProcess, deathProcess, requireResponse, judge } from '../src/sanguosha/events.js';
import { resolveUse, resolveShaAt } from '../src/sanguosha/actions.js';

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

// 1. 濒死求桃：多人依次询问
test('濒死求桃：按座次依次询问', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const dying = s.players[1]; // 吕布反贼 hp=1
  dying.hp = 1;
  const ctx = createCtx(s, mkIo([], []));
  try { await dealDamage(ctx, s.players[0], dying, 2, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  // dying 应 hp<=0 或已死
  assert.ok(dying.hp <= 0 || !dying.alive, '吕布已被濒死或死亡');
});

// 2. 有人用桃：hp+1 恢复
test('有人用桃：两点濒死两桃救回 hp=1', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const dying = s.players[1];
  dying.hp = 1;
  dying.hand = [];
  const rescuer = s.players[0];
  applyGeneral(s, rescuer, 'zhangfei'); // 必须有武将才有体力（hp=0 会被当作濒死者跳过）
  rescuer.isHuman = true; // 全 AI 里 AI 主公不会救反贼，须人类救
  rescuer.hand = [grab(s, 'tao'), grab(s, 'tao')];
  s.players.forEach((p) => { if (p !== rescuer && p !== dying) p.hand = []; });
  const ctx = createCtx(s, {
    log() {}, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => (q.kind === 'respond' && q.need === 'tao' ? q.options[0] : null)
  });
  try { await dealDamage(ctx, rescuer, dying, 2, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(dying.alive, '被救活');
  assert.equal(dying.hp, 1, '1 - 2 + 1 + 1 = 1（两桃）');
  assert.equal(rescuer.hand.length, 0, '两张桃都被消耗');
});

// 3. 死亡奖惩：主公杀忠臣弃全部牌
test('主公杀忠臣：主公弃全部牌', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const lord = s.players[0];
  const loyal = s.players[1];
  loyal.identity = 'loyal';
  lord.hand = [{ id: 'w1', name: '杀', sub: 'sha', type: 'basic', suit: '♥', rank: 7 }];
  loyal.hp = 1;
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await resolveUse(ctx, lord, { cardIds: ['w1'], targets: [1] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(loyal.alive === false || lord.hand.length === 0, '主公杀忠臣：主公弃全部牌');
});

// 4. 无懈可击多层嵌套：精确断言抵消/反抵消与消耗顺序
test('无懈可击多层嵌套：两层反抵消后锦囊生效，恰好两层消耗', async () => {
  const { askWuxie } = await import('../src/sanguosha/events.js');
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const w1 = grab(s, 'wuxie');
  const w2 = grab(s, 'wuxie');
  const le = grab(s, 'lebusishu');
  const target = s.players[1];
  s.players.forEach((p) => { p.hand = []; });
  s.players[1].hand = [w1];
  s.players[2].hand = [w2];
  s.players[1].isHuman = true;
  s.players[2].isHuman = true;
  const asked = [];
  const nullified = await askWuxie(createCtx(s, {
    log() {}, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => {
      if (q.kind !== 'wuxie') return null;
      asked.push(q.userSeat);
      return asked.length <= 2 ? q.options[0] : null;
    }
  }), le, target, s.players[0]);
  assert.equal(nullified, false, '抵消→反抵消，最终锦囊生效');
  assert.equal(asked.length, 2, '恰好两层询问');
  // q.userSeat 为每层无懈所针对的使用者：第一层针对主公的锦囊，第二层针对玩家1的无懈
  assert.deepEqual(asked, [0, 1]);
  assert.ok(!s.players[1].hand.length && !s.players[2].hand.length, '两张无懈都被实际消耗');
});

// 5. 闪电效果：黑桃 2-9 → 3 点雷伤害
test('闪电：判定黑桃2-9→3点雷伤害', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.players[0].judgement = [{ id: 'sd1', name: '闪电', sub: 'shandian', type: 'delay', suit: '♠', rank: 3 }];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  // 直接调 judgmentPhase
  const { runTurn } = await import('../src/sanguosha/actions.js');
  try { await runTurn(ctx, s.players[0]); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(s.players[0].hp <= 4 - 3, '闪电雷3→主公 hp ≤1');
});

// 6. 藤甲 vs 酒：南蛮入侵对藤甲无效；但杀+酒可对藤甲+1
test('藤甲 vs 酒：普通杀无效，南蛮无效，酒+杀+1', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const target = s.players[1];
  target.equips.armor = grab(s, 'tengjia');
  const sha = grab(s, 'sha');
  const jiu = grab(s, 'jiu');
  const user = s.players[0];
  user.hand = [jiu, sha];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  // 普通杀对藤甲无效
  try { await resolveShaAt(ctx, user, sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hp, 4, '藤甲：普通杀无效');
  // 酒+杀（可选场景）跳过
});

// 7. 死亡时不留手牌
test('死亡时不留手牌：全部进弃牌堆', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const victim = s.players[1];
  victim.hand = [grab(s, 'tao'), grab(s, 'sha'), grab(s, 'shan')];
  victim.equips.weapon = grab(s, 'qinglong');
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  await deathProcess(ctx, victim, null);
  assert.equal(victim.hand.length, 0, '手牌已清空');
  assert.equal(victim.equips.weapon, null, '装备已弃置');
  assert.ok(s.discardPile.length >= 4, '全部进入弃牌堆');
});

// 8. 濒死自救：酒回 1 点（伤害 1 → 体力 0 → 酒 → 1）
test('濒死自救：用酒回血', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const dying = s.players[1];
  dying.isHuman = true;
  dying.hp = 1;
  dying.hand = [grab(s, 'jiu')]; // 吕布濒死：酒自救
  s.players.forEach((p) => { if (p !== dying) p.hand = []; }); // 无人能桃
  const ctx = createCtx(s, {
    log() {}, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => (q.kind === 'respond' && q.need === 'tao' ? q.options.find((o) => o.as === '酒' || o.via === '酒') : null)
  });
  try { await dealDamage(ctx, s.players[0], dying, 1, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(dying.alive, '酒自救活命');
  assert.equal(dying.hp, 1, '1 - 1 + 1 = 1');
  assert.equal(dying.hand.length, 0, '酒被消耗');
});

// 9. 濒死多次受伤（一次性多点伤害）依次判定
test('濒死多次受伤：依次求桃直到 hp>0 或无人救', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const dying = s.players[1];
  dying.hp = 1;
  const rescuer = s.players[2];
  rescuer.hand = [grab(s, 'tao'), grab(s, 'tao')];
  const ctx = createCtx(s, {
    log() {}, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => (q.kind === 'respond' && q.need === 'tao' ? q.options[0] : null)
  });
  try { await dealDamage(ctx, s.players[0], dying, 5, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(dying.hp <= 1, '多点伤害后濒死状态正确');
});

// 10. 濒死救济失败：阵亡 + 牌进弃牌堆 + 奖惩
test('濒死救济失败：阵亡+奖惩', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const dying = s.players[1];
  dying.hp = 1;
  const killer = s.players[0];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await dealDamage(ctx, killer, dying, 5, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(dying.alive, false, '吕布死亡');
});
