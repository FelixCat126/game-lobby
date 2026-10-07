// Round14. 锦囊结算矩阵：无懈覆盖 × 借刀 × 拆顺判定区 × 火攻 × 桃园 × 决斗
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral } from '../src/sanguosha/state.js';
import { createCtx, dealDamage } from '../src/sanguosha/events.js';
import { runTurn, resolveUse } from '../src/sanguosha/actions.js';

const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];

function setup(opts = {}) {
  const s = createState({ seed: opts.seed ?? 11 });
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

function grab(s, sub, suit) {
  const i = s.drawPile.findIndex((c) => c.sub === sub && (!suit || c.suit === suit));
  assert.ok(i >= 0, `牌堆找不到 ${suit || ''}${sub}`);
  return s.drawPile.splice(i, 1)[0];
}

const mkIo = (handlers = [], logs = []) => ({
  log(t) { logs.push(t); }, onState() {}, wait: async () => {}, isAborted() {},
  askHuman: async (q) => { for (const h of handlers) { const r = h(q); if (r !== undefined) return r; } return null; }
});

// ===== 普通锦囊的无懈可击覆盖 =====

test('决斗可被无懈抵消：无伤害无响应询问', async () => {
  const s = setup();
  const me = s.players[0];
  const jd = grab(s, 'juedou');
  me.hand = [jd];
  const holder = s.players[2];
  holder.isHuman = true;
  holder.hand = [grab(s, 'wuxie')];
  const target = s.players[1];
  const hp = target.hp;
  let shaAsks = 0;
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'wuxie' ? q.options[0] : null),
    (q) => { if (q.kind === 'respond' && q.need === 'sha') shaAsks++; return null; }
  ]));
  try { await resolveUse(ctx, me, { cardIds: [jd.id], targets: [1] }); } catch (e) {}
  assert.equal(target.hp, hp, '决斗被无懈：目标不掉血');
  assert.equal(shaAsks, 0, '决斗被无懈：没有求杀响应');
  assert.equal(holder.hand.length, 0, '无懈被消耗');
});

test('过河拆桥可被无懈抵消：目标牌保留', async () => {
  const s = setup();
  const me = s.players[0];
  const chai = grab(s, 'chai');
  me.hand = [chai];
  const target = s.players[1];
  target.hand = [grab(s, 'tao')];
  const holder = s.players[2];
  holder.isHuman = true;
  holder.hand = [grab(s, 'wuxie')];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'wuxie' ? q.options[0] : null)
  ]));
  try { await resolveUse(ctx, me, { cardIds: [chai.id], targets: [1] }); } catch (e) {}
  assert.equal(target.hand.length, 1, '拆桥被无懈：目标手牌保留');
});

test('顺手牵羊可被无懈抵消：目标牌不丢', async () => {
  const s = setup();
  const me = s.players[0];
  const ss = grab(s, 'shunshou');
  me.hand = [ss];
  const target = s.players[1];
  target.hand = [grab(s, 'tao')];
  const holder = s.players[2];
  holder.isHuman = true;
  holder.hand = [grab(s, 'wuxie')];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'wuxie' ? q.options[0] : null)
  ]));
  try { await resolveUse(ctx, me, { cardIds: [ss.id], targets: [1] }); } catch (e) {}
  assert.equal(target.hand.length, 1, '顺手被无懈：目标手牌不丢');
  assert.ok(!me.hand.some((c) => c.sub === 'tao'), '顺手被无懈：我没拿到目标的牌');
});

test('借刀杀人可被无懈抵消：武器不转移', async () => {
  const s = setup();
  const me = s.players[0];
  const jiedao = grab(s, 'jiedao');
  me.hand = [jiedao];
  const holder = s.players[1];
  holder.equips.weapon = grab(s, 'qinglong');
  const wuxieHolder = s.players[2];
  wuxieHolder.isHuman = true;
  wuxieHolder.hand = [grab(s, 'wuxie')];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'wuxie' ? q.options[0] : null)
  ]));
  try { await resolveUse(ctx, me, { cardIds: [jiedao.id], targets: [1, 3] }); } catch (e) {}
  assert.equal(holder.equips.weapon?.sub, 'qinglong', '借刀被无懈：武器保留');
  assert.ok(!me.hand.some((c) => c.sub === 'qinglong'), '我没拿到武器');
});

// ===== 借刀杀人结算 =====

test('借刀杀人：持刀者对指定目标出杀', async () => {
  const s = setup();
  const me = s.players[0];
  const jiedao = grab(s, 'jiedao');
  me.hand = [jiedao];
  const holder = s.players[1];
  holder.isHuman = true;
  holder.equips.weapon = grab(s, 'qinglong');
  const sha = grab(s, 'sha');
  holder.hand = [sha];
  const victim = s.players[3];
  victim.hand = [];
  const hp = victim.hp;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'choice' && q.tag === 'jiedao') return 'sha';
      if (q.kind === 'respond' && q.need === 'sha' && q.options?.length) return q.options[0];
      return null;
    }
  ]));
  try { await resolveUse(ctx, me, { cardIds: [jiedao.id], targets: [1, 3] }); } catch (e) {}
  assert.equal(victim.hp, hp - 1, '持刀者出杀命中指定目标');
  assert.equal(holder.equips.weapon?.sub, 'qinglong', '出杀后武器保留');
});

test('借刀杀人：持刀者不交杀则武器交给借刀者', async () => {
  const s = setup();
  const me = s.players[0];
  const jiedao = grab(s, 'jiedao');
  me.hand = [jiedao];
  const holder = s.players[1];
  holder.isHuman = true;
  holder.equips.weapon = grab(s, 'qinglong');
  holder.hand = [];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'choice' && q.tag === 'jiedao' ? 'give' : null)
  ]));
  try { await resolveUse(ctx, me, { cardIds: [jiedao.id], targets: [1, 3] }); } catch (e) {}
  assert.equal(holder.equips.weapon, null, '武器已交出');
  assert.ok(me.hand.some((c) => c.sub === 'qinglong'), '武器到了借刀者手牌');
});

// ===== 拆/顺 × 判定区 =====

test('过河拆桥可拆判定区的延时锦囊', async () => {
  const s = setup();
  const me = s.players[0];
  me.isHuman = true;
  const chai = grab(s, 'chai');
  me.hand = [chai];
  const target = s.players[1];
  target.hand = [grab(s, 'tao')];
  const le = { id: 'le-chai', name: '乐不思蜀', sub: 'lebusishu', type: 'delay', suit: '♥', rank: 6 };
  target.judgement = [le];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'choice' && q.tag === 'chaiZone' ? le.id : null)
  ]));
  try { await resolveUse(ctx, me, { cardIds: [chai.id], targets: [1] }); } catch (e) {}
  assert.equal(target.judgement.length, 0, '判定区的乐不思蜀被拆掉');
  assert.ok(s.discardPile.some((c) => c.id === le.id), '乐不思蜀进入弃牌堆');
});

test('顺手牵羊可牵走判定区的延时锦囊', async () => {
  const s = setup();
  const me = s.players[0];
  me.isHuman = true;
  const ss = grab(s, 'shunshou');
  me.hand = [ss];
  const target = s.players[1];
  target.hand = [grab(s, 'tao')];
  const le = { id: 'le-steal', name: '乐不思蜀', sub: 'lebusishu', type: 'delay', suit: '♥', rank: 6 };
  target.judgement = [le];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'choice' && q.tag === 'chaiZone' ? le.id : null)
  ]));
  try { await resolveUse(ctx, me, { cardIds: [ss.id], targets: [1] }); } catch (e) {}
  assert.equal(target.judgement.length, 0, '判定区的乐被牵走');
  assert.ok(me.hand.some((c) => c.id === 'le-steal'), '乐不思蜀到了我手牌');
});

// ===== 火攻 =====

test('火攻：展示手牌后弃同花色牌造成 1 点火焰伤害', async () => {
  const s = setup();
  const me = s.players[0];
  me.isHuman = true;
  const hg = grab(s, 'huogong');
  const myHeart = { ...grab(s, 'sha'), suit: '♥', rank: 5 };
  me.hand = [hg, myHeart];
  const target = s.players[1];
  target.isHuman = true;
  const shown = { ...grab(s, 'tao'), suit: '♥', rank: 9 };
  target.hand = [shown];
  const hp = target.hp;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'cards') return [shown.id];
      if (q.kind === 'choice' && q.tag === 'huogong-discard') return myHeart.id;
      return null;
    }
  ]));
  try { await resolveUse(ctx, me, { cardIds: [hg.id], targets: [1] }); } catch (e) {}
  assert.equal(target.hp, hp - 1, '火攻造成 1 点伤害');
  assert.ok(!me.hand.some((c) => c.id === myHeart.id), '同花色牌已弃置');
});

test('火攻：无同花色手牌则不造成伤害', async () => {
  const s = setup();
  const me = s.players[0];
  const hg = grab(s, 'huogong');
  const mySpade = { ...grab(s, 'sha'), suit: '♠', rank: 5 };
  me.hand = [hg, mySpade];
  const target = s.players[1];
  target.isHuman = true;
  const shown = { ...grab(s, 'tao'), suit: '♥', rank: 9 };
  target.hand = [shown];
  const hp = target.hp;
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'cards' ? [shown.id] : null)
  ]));
  try { await resolveUse(ctx, me, { cardIds: [hg.id], targets: [1] }); } catch (e) {}
  assert.equal(target.hp, hp, '无同花色：火攻未造成伤害');
  assert.equal(me.hand.length, 1, '我的手牌未被动');
});

// ===== 桃园结义 =====

test('桃园结义：满血不回复，受伤角色回血', async () => {
  const s = setup();
  const me = s.players[0];
  const ty = grab(s, 'taoyuan');
  me.hand = [ty];
  const full = s.players[1];
  const hurt = s.players[2];
  hurt.hp = hurt.maxHp - 2;
  const fullHp = full.hp;
  const ctx = createCtx(s, mkIo());
  try { await resolveUse(ctx, me, { cardIds: [ty.id], targets: [] }); } catch (e) {}
  assert.equal(full.hp, fullHp, '满血角色不回复（不溢出）');
  assert.equal(hurt.hp, hurt.maxHp - 1, '受伤角色回复 1 点');
});

// ===== 决斗无双 =====

test('决斗×无双（吕布）：目标需 2 张杀，只有 1 张仍受伤', async () => {
  const s = setup({ meGeneral: 'lvbu' });
  const me = s.players[0];
  const jd = grab(s, 'juedou');
  me.hand = [jd];
  const target = s.players[1];
  target.isHuman = true;
  target.hand = [grab(s, 'sha')]; // 只有 1 张杀
  const hp = target.hp;
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'respond' && q.need === 'sha' && q.options?.length ? q.options[0] : null)
  ]));
  try { await resolveUse(ctx, me, { cardIds: [jd.id], targets: [1] }); } catch (e) {}
  assert.equal(target.hp, hp - 1, '无双决斗：1 张杀不够，目标受伤');
  assert.equal(target.hand.length, 0, '那张杀已打出');
});

// ===== 铁索重铸 =====

test('铁索连环重铸：弃置铁索摸 1 张牌', async () => {
  const s = setup();
  const me = s.players[0];
  const tiesuo = grab(s, 'tiesuo');
  me.hand = [tiesuo];
  let plays = 0;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'play') {
        plays++;
        if (plays === 1) return { type: 'skill', skill: 'chongzhu', cardIds: [tiesuo.id], targets: [] };
        return { type: 'end' };
      }
      return null;
    }
  ]));
  try { await runTurn(ctx, me); } catch (e) {}
  assert.ok(!me.hand.some((c) => c.id === tiesuo.id), '铁索已弃置重铸');
});

// ===== 五谷丰登 =====

test('五谷丰登：亮出存活数张牌，从使用者开始按座次各选一张', async () => {
  const s = setup();
  const me = s.players[0];
  const wg = grab(s, 'wugu');
  me.hand = [wg];
  const picks = new Map();
  const logs = [];
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'choice' && q.tag === 'wugu-pick') {
        const id = q.options[Math.floor(Math.random() * q.options.length)].value;
        picks.set(q.seat, id);
        return id;
      }
      return null;
    }
  ], logs));
  const before = new Map(s.players.map((p) => [p.seat, p.hand.length]));
  try { await resolveUse(ctx, me, { cardIds: [wg.id], targets: [] }); } catch (e) {}
  for (const p of s.players) {
    if (p.seat === me.seat) assert.equal(p.hand.length, 1, '使用者打出五谷后自己也选得一张');
    else assert.equal(p.hand.length, before.get(p.seat) + 1, `seat${p.seat} 各得一张`);
  }
  const allPicks = [...picks.values()];
  assert.equal(new Set(allPicks).size, allPicks.length, '每人拿到的牌互不相同');
  assert.ok(logs.some((l) => l.includes('五谷丰登') && l.includes('亮出')), '亮牌日志');
});

test('五谷丰登：某人的那份可被无懈可击抵消', async () => {
  const s = setup();
  const me = s.players[0];
  const wg = grab(s, 'wugu');
  me.hand = [wg];
  const blocker = s.players[2];
  blocker.isHuman = true;
  blocker.hand = [grab(s, 'wuxie')];
  const blockerHand = blocker.hand.length;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'wuxie' && q.targetSeat === blocker.seat) return q.options[0];
      if (q.kind === 'choice' && q.tag === 'wugu-pick') return q.options[0].value;
      return null;
    }
  ]));
  try { await resolveUse(ctx, me, { cardIds: [wg.id], targets: [] }); } catch (e) {}
  assert.equal(blocker.hand.length, blockerHand - 1, '被无懈：不得牌（只消耗了无懈）');
  assert.equal(s.players[1].hand.length, 1, '其他角色正常得牌');
});

test('五谷丰登：无言徐庶不能被五谷指定（他人也不得牌给他）', async () => {
  const s = setup();
  const me = s.players[0];
  applyGeneral(s, s.players[2], 'xushu');
  const xushu = s.players[2];
  xushu.hand = [];
  const wg = grab(s, 'wugu');
  me.hand = [wg];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'choice' && q.tag === 'wugu-pick' ? q.options[0].value : null)
  ]));
  try { await resolveUse(ctx, me, { cardIds: [wg.id], targets: [] }); } catch (e) {}
  assert.equal(xushu.hand.length, 0, '无言：徐庶不得五谷的牌');
});
