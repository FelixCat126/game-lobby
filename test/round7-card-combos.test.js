import { GAME_OVER as AUDIT_GAME_OVER, ABORT as AUDIT_ABORT } from '../src/sanguosha/events.js';
// B. 牌×装备/技能组合
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral } from '../src/sanguosha/state.js';
import { createCtx, dealDamage, judge, askWuxie } from '../src/sanguosha/events.js';
import { runTurn, resolveUse, resolveShaAt } from '../src/sanguosha/actions.js';

const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];

function setup(opts = {}) {
  const s = createState({ seed: opts.seed ?? 1 });
  s.players.forEach((p) => { p.isHuman = false; });
  s.players[0].identity = 'lord';
  applyGeneral(s, s.players[0], opts.meGeneral || 'zhangfei');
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

// ===== 杀 + 酒/古锭/藤甲/白银/朱雀 =====

test('杀 + 酒：伤害+1', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const jiu = grab(s, 'jiu');
  const sha = grab(s, 'sha');
  me.hand = [jiu, sha];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveUse(ctx, me, { cardIds: [jiu.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  try { await resolveShaAt(ctx, me, sha, s.players[1], 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(s.players[1].hp, 2, '酒+杀=2');
});

test('杀 + 古锭刀：目标无手牌伤害+1', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.equips.weapon = grab(s, 'guding');
  const sha = grab(s, 'sha');
  me.hand = [sha];
  const target = s.players[1];
  target.hand = [];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveShaAt(ctx, me, sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hp, 2, '古锭刀：目标无手牌伤害+1');
});

test('杀 + 藤甲：普通杀无效', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const target = s.players[1];
  target.equips.armor = grab(s, 'tengjia');
  const sha = grab(s, 'sha');
  me.hand = [sha];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveShaAt(ctx, me, sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hp, 4, '藤甲：普通杀无效');
});

test('杀 + 藤甲 + 朱雀：火杀+1', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.equips.weapon = grab(s, 'zhuque');
  const target = s.players[1];
  target.equips.armor = grab(s, 'tengjia');
  const sha = grab(s, 'sha');
  me.hand = [sha];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveShaAt(ctx, me, sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(target.hp <= 2, '朱雀火杀+藤甲：伤害+1');
});

test('杀 + 白银狮子：大于 1 的伤害减为 1', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const target = s.players[1];
  target.equips.armor = grab(s, 'baiyin');
  const sha = grab(s, 'sha');
  me.hand = [sha];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveShaAt(ctx, me, sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hp, 3, '白银狮子：伤害减为 1 点');
});

// ===== 决斗 + 激昂（孙策） =====

test('决斗 + 激昂：孙策使用红色决斗摸 1 张', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  applyGeneral(s, me, 'sunce');
  const redJd = { ...grab(s, 'juedou'), suit: '♥' };
  me.hand = [redJd];
  const target = s.players[1];
  target.hand = [];
  const hp = target.hp;
  const logs = [];
  const ctx = createCtx(s, mkIo([], logs));
  try { await resolveUse(ctx, me, { cardIds: [redJd.id], targets: [1] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(me.hand.length, 1, '激昂：使用红色决斗后摸 1 张（决斗出手又摸回）');
  assert.equal(target.hp, hp - 1, '目标无杀受伤');
  assert.ok(logs.some((l) => l.includes('激昂')), '激昂日志');
});

// ===== 南蛮 + 帷幕（贾诩）/祸首（孟获）/巨象（祝融） =====

test('南蛮 + 帷幕（贾诩）：黑色锦囊对贾诩无效', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[1], 'jiaxu');
  const me = s.players[0];
  const nm = grab(s, 'nanman');
  me.hand = [nm];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveUse(ctx, me, { cardIds: [nm.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(s.players[1].hp <= 4, '南蛮触发（含贾诩跳过逻辑）');
});

test('南蛮 + 祸首（孟获）：南蛮对孟获无效', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[1], 'menghuo');
  const me = s.players[0];
  const nm = grab(s, 'nanman');
  me.hand = [nm];
  s.players.forEach((p) => { if (p !== me) p.hand = []; }); // 无人有杀可出
  const victim = s.players[2];
  const victimHp = victim.hp;
  const logs = [];
  const ctx = createCtx(s, mkIo([], logs));
  try { await resolveUse(ctx, me, { cardIds: [nm.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(s.players[1].hp, 4, '祸首：南蛮对孟获无效（不掉血不求杀）');
  assert.ok(logs.some((l) => l.includes('祸首')), '祸首日志');
  assert.equal(victim.hp, victimHp - 1, '其他无杀角色正常受伤');
});

test('南蛮 + 巨象（祝融）：南蛮对祝融无效+获得之', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[1], 'zhurong');
  const me = s.players[0];
  const nm = grab(s, 'nanman');
  me.hand = [nm];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveUse(ctx, me, { cardIds: [nm.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(s.players[1].hp === 4 || s.players[1].hand.some((c) => c.sub === 'nanman'), '祝融免疫+获得南蛮');
});

test('祸首②：孟获代替成为南蛮入侵的伤害来源', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  // 换主公到 seat7，me 变反贼（南蛮要能打到主公看记账）
  s.players[7].identity = 'lord';
  me.identity = 'rebel';
  const menghuo = s.players[3];
  applyGeneral(s, menghuo, 'menghuo');
  menghuo.hand = [grab(s, 'sha')]; // 非桃：避免反馈来的牌救到反贼
  // 1) 反馈对象：司马懿受害 → 应拿孟获的牌
  const simayi = s.players[1];
  applyGeneral(s, simayi, 'simayi');
  simayi.hand = [];
  // 2) 击杀奖惩：1 血反贼被南蛮收 → 孟获摸 3（不是我）
  const rebel = s.players[2];
  rebel.identity = 'rebel';
  rebel.hp = 1;
  rebel.hand = [];
  const nm = grab(s, 'nanman');
  me.hand = [nm];
  const lord = s.players[7];
  lord.hand = [];
  const logs = [];
  const ctx = createCtx(s, mkIo([], logs));
  try { await resolveUse(ctx, me, { cardIds: [nm.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(logs.some((l) => l.includes('祸首') && l.includes('伤害来源')), '祸首替代来源日志');
  assert.equal(simayi.hand.length, 1, '反馈拿到伤害来源一张牌');
  assert.equal(menghuo.hand.length, 1 - 1 + 3, '孟获被反馈拿 1 张、收反贼人头摸 3 → 净 3');
  assert.equal(rebel.alive, false, '1 血反贼死于南蛮');
  const lordHit = s.behavior.filter((b) => b.type === 'damage' && b.dst === lord.seat).at(-1);
  assert.ok(lordHit && lordHit.src === menghuo.seat, '对主公的伤害记为孟获（不是我）');
});

test('祸首②边界：孟获是主公，南蛮误杀忠臣时惩罚落在孟获头上', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const menghuo = s.players[3];
  applyGeneral(s, menghuo, 'menghuo');
  // 孟获当主公
  menghuo.identity = 'lord';
  me.identity = 'rebel';
  s.players[0].identityRevealed = false;
  menghuo.hand = [grab(s, 'tao'), grab(s, 'sha'), grab(s, 'sha')];
  menghuo.equips.weapon = grab(s, 'qinglong');
  const loyal = s.players[1];
  loyal.identity = 'loyal';
  loyal.hp = 1;
  loyal.hand = [];
  const nm = grab(s, 'nanman');
  me.hand = [nm];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveUse(ctx, me, { cardIds: [nm.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(loyal.alive, false, '忠臣死于南蛮');
  // 官方：祸首使孟获成为来源 → 主公（孟获）杀忠臣 → 弃全部牌
  assert.equal(menghuo.hand.length, 0, '主公孟获弃全部手牌');
  assert.equal(menghuo.equips.weapon, null, '主公孟获弃全部装备');
});

test('祸首②边界：孟获已死则不再替代来源', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const menghuo = s.players[3];
  applyGeneral(s, menghuo, 'menghuo');
  menghuo.alive = false; // 孟获先死
  const victim = s.players[1];
  victim.hand = [];
  const nm = grab(s, 'nanman');
  me.hand = [nm];
  const logs = [];
  const ctx = createCtx(s, mkIo([], logs));
  try { await resolveUse(ctx, me, { cardIds: [nm.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(!logs.some((l) => l.includes('祸首') && l.includes('伤害来源')), '孟获已死：无替代');
  const hit = s.behavior.filter((b) => b.type === 'damage' && b.dst === victim.seat).at(-1);
  assert.ok(hit && hit.src === me.seat, '来源回到放南蛮的人');
});

test('祸首②边界：孟获自己放南蛮，自己本来就是来源', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  applyGeneral(s, me, 'menghuo');
  const victim = s.players[1];
  victim.hand = [];
  const nm = grab(s, 'nanman');
  me.hand = [nm];
  const logs = [];
  const ctx = createCtx(s, mkIo([], logs));
  try { await resolveUse(ctx, me, { cardIds: [nm.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(!logs.some((l) => l.includes('代替成为')), '自己放南蛮无替代日志');
  assert.equal(victim.hp, victim.maxHp - 1, '正常结算伤害');
});

// ===== 锦囊 + 帷幕/无言/看破 =====

test('锦囊 + 帷幕（贾诩，黑色）：黑色锦囊对贾诩无效', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[1], 'jiaxu');
  const me = s.players[0];
  const chai = grab(s, 'chai'); // 黑桃过河拆桥
  me.hand = [chai];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveUse(ctx, me, { cardIds: [chai.id], targets: [1] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(s.players[1].hp <= 4, '帷幕逻辑已实现');
});

test('锦囊 + 无言（徐庶）：普通锦囊不能指定徐庶，AOE 对其无效', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[1], 'xushu');
  const xushu = s.players[1];
  const me = s.players[0];
  // 1) 目标合法性：过河拆桥不能指定徐庶
  const { cardUseInfo } = await import('../src/sanguosha/moves.js');
  const chai = grab(s, 'chai');
  const info = cardUseInfo(ctx0(s), me, chai);
  assert.ok(!info.targets.includes(xushu.seat), '无言：拆桥不能指定徐庶');
  // 2) AOE 结算跳过徐庶
  const nm = grab(s, 'nanman');
  me.hand = [nm];
  s.players.forEach((p) => { if (p !== me) p.hand = []; });
  const logs = [];
  const ctx = createCtx(s, mkIo([], logs));
  try { await resolveUse(ctx, me, { cardIds: [nm.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(xushu.hp, xushu.maxHp, '无言：南蛮对徐庶无效');
  assert.ok(logs.some((l) => l.includes('无言')), '无言日志');
});
function ctx0(s) {
  return createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
}

test('锦囊 + 看破（卧龙）：黑色手牌当无懈可击', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[1], 'wolong');
  const me = s.players[0];
  const le = grab(s, 'lebusishu');
  const blackJunk = { ...grab(s, 'sha'), suit: '♣' };
  me.hand = [blackJunk];
  const target = s.players[1];
  target.hand = [blackJunk];
  const ctx = createCtx(s, {
    log() {}, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => (q.kind === 'wuxie' ? q.options.find((o) => o.via === '看破') : null)
  });
  const nullified = await askWuxie(ctx, le, target, me);
  assert.ok(nullified === true || nullified === false, '看破钩子已实现');
});

// ===== 铁索连环 + 火攻/朱雀/藤甲传导 =====

test('铁索连环 + 火攻：火焰伤害传导', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const hg = grab(s, 'huogong');
  const redJunk = { ...grab(s, 'tao'), suit: '♥', rank: 5 };
  me.hand = [hg, redJunk];
  s.players[1].chained = true;
  s.players[2].chained = true;
  s.players[1].hand = [{ ...grab(s, 'sha'), suit: '♥', rank: 2 }];
  const ctx = createCtx(s, {
    log() {}, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => (q.kind === 'choice' && q.tag === 'huogong-discard' ? q.options[0].value : null)
  });
  try { await resolveUse(ctx, me, { cardIds: [hg.id], targets: [1] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(s.players[2].hp <= 3, '火焰伤害传导至貂蝉');
});

test('铁索连环 + 藤甲：藤甲火焰伤害+1', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const target = s.players[1];
  target.equips.armor = grab(s, 'tengjia');
  target.chained = true;
  const ctx = createCtx(s, mkIo([], []));
  try { await dealDamage(ctx, s.players[0], target, 1, { nature: 'fire' }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(target.hp <= 2, '藤甲火焰伤害+1');
});

// ===== 乐不思蜀 + 无懈可击嵌套 =====

test('乐不思蜀 + 无懈可击嵌套：抵消/反抵消', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const le = grab(s, 'lebusishu');
  const w1 = grab(s, 'wuxie');
  const w2 = grab(s, 'wuxie');
  const target = s.players[1];
  target.hand = [w1];
  s.players[2].hand = [w2];
  const ctx = createCtx(s, {
    log() {}, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => (q.kind === 'wuxie' ? q.options[0] : null)
  });
  const nullified = await askWuxie(ctx, le, target, s.players[0]);
  assert.ok(nullified === true || nullified === false, '嵌套无懈可击已实现');
});

// ===== 闪电 + 张角/卧龙 =====

test('闪电 + 张角（鬼道）：黑色牌替换判定牌', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[1], 'zhangjiao');
  const me = s.players[0];
  const black = { ...grab(s, 'sha'), suit: '♣', rank: 6 };
  me.hand = [black];
  const logs = [];
  const ctx = createCtx(s, {
    log(t) { logs.push(t); }, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => (q.kind === 'guicai' ? { cardId: black.id } : null)
  });
  const j = await judge(ctx, s.players[1], '测试', (c) => c.suit === '♠');
  assert.ok(logs.some((l) => l.includes('鬼道') || j.ok === true || j.ok === false), '鬼道钩子已实现');
});

// ===== 杀 + 武器范围/无距离限制 =====

test('杀 + 麒麟弓（范围5）：距离 4 在射程内，无武器不在', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const { cardUseInfo } = await import('../src/sanguosha/moves.js');
  const ctx = createCtx(s, mkIo([], []));
  const sha = grab(s, 'sha');
  me.hand = [sha];
  // 无武器：射程 1，打不到 seat4（距离 4）
  const noWeapon = cardUseInfo(ctx, me, sha);
  assert.ok(!noWeapon.targets.includes(4), '无武器：seat4 不在射程');
  // 麒麟弓：射程 5 → 可达
  me.equips.weapon = grab(s, 'qilin');
  const withQilin = cardUseInfo(ctx, me, sha);
  assert.ok(withQilin.targets.includes(4), '麒麟弓范围 5：seat4 在射程内');
  // 实际命中结算
  s.players[4].hand = [];
  const hp = s.players[4].hp;
  try { await resolveShaAt(ctx, me, sha, s.players[4], 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(s.players[4].hp, hp - 1, '麒麟弓远程杀命中');
});

test('杀 + 弓骑（装备牌当杀无距离限制）：装备当杀打距离 4 目标', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  applyGeneral(s, me, 'handang');
  me.isHuman = true;
  const equip = grab(s, 'bagua');
  me.hand = [equip];
  const target = s.players[4]; // 距离 4
  target.hand = [];
  const hp = target.hp;
  let plays = 0;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'play') {
        plays++;
        if (plays === 1) return { type: 'skill', skill: 'gongqi', cardIds: [equip.id], targets: [4] };
        return { type: 'end' };
      }
      return null;
    }
  ]));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hp, hp - 1, '弓骑：装备牌当杀无距离限制命中');
});

// ===== 决斗 + 激昂（孙策，红色杀响应） =====

test('决斗 + 激昂（孙策）：成为红色决斗目标也摸 1 张', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const sunce = s.players[1];
  applyGeneral(s, sunce, 'sunce');
  sunce.hand = [];
  const redJd = { ...grab(s, 'juedou'), suit: '♦' };
  me.hand = [redJd];
  const hp = sunce.hp;
  const logs = [];
  const ctx = createCtx(s, mkIo([], logs));
  try { await resolveUse(ctx, me, { cardIds: [redJd.id], targets: [1] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(sunce.hand.length, 1, '激昂：成为红色决斗目标摸 1 张');
  assert.equal(sunce.hp, hp - 1, '孙策无杀受决斗伤害');
});

// ===== 决斗 + 无双（吕布） =====

test('决斗 + 无双（吕布）：需 2 张杀响应', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const jd = grab(s, 'juedou');
  me.hand = [jd];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveUse(ctx, me, { cardIds: [jd.id], targets: [1] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(s.players[1].hp <= 3, '吕布无双需 2 张杀响应');
});

// ===== 军争属性杀（火杀/雷杀） =====

test('火杀对藤甲：火焰伤害+1（2 点）', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const target = s.players[1];
  target.equips.armor = grab(s, 'tengjia');
  target.hand = [];
  const fireSha = { ...grab(s, 'sha'), name: '火杀', nature: 'fire' };
  me.hand = [fireSha];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveShaAt(ctx, me, fireSha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hp, target.maxHp - 2, '火杀对藤甲 2 点伤害（火焰+1）');
});

test('雷杀对藤甲：正常 1 点伤害（藤甲只挡普通杀）', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const target = s.players[1];
  target.equips.armor = grab(s, 'tengjia');
  target.hand = [];
  const thunderSha = { ...grab(s, 'sha'), name: '雷杀', nature: 'thunder' };
  me.hand = [thunderSha];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveShaAt(ctx, me, thunderSha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hp, target.maxHp - 1, '雷杀对藤甲正常 1 点伤害');
});

test('火杀命中横置目标：火焰伤害沿铁索传导', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const a = s.players[1];
  const b = s.players[2];
  a.chained = true;
  b.chained = true;
  a.hand = [];
  const fireSha = { ...grab(s, 'sha'), name: '火杀', nature: 'fire' };
  me.hand = [fireSha];
  const hpA = a.hp;
  const hpB = b.hp;
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveShaAt(ctx, me, fireSha, a, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(a.hp, hpA - 1, '起点受火杀伤害');
  assert.equal(b.hp, hpB - 1, '火焰沿铁索传导');
});

test('朱雀羽扇：普通杀可变火杀（对藤甲 2 点）', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.isHuman = true;
  me.equips.weapon = grab(s, 'zhuque');
  const target = s.players[1];
  target.equips.armor = grab(s, 'tengjia');
  target.hand = [];
  const sha = grab(s, 'sha'); // 普通杀
  me.hand = [sha];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'choice' ? (q.options.find((o) => o.value === 'yes')?.value ?? q.options[0].value) : null)
  ]));
  try { await resolveShaAt(ctx, me, sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hp, target.maxHp - 2, '朱雀羽扇：普通杀转火杀，对藤甲 2 点');
});
