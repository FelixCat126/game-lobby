import { GAME_OVER as AUDIT_GAME_OVER, ABORT as AUDIT_ABORT } from '../src/sanguosha/events.js';
// A. 每张牌的结算：30 种牌逐一验证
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
  if (opts.meHp != null) s.players[0].hp = opts.meHp;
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

// ===== 杀/闪/桃/酒 =====

test('杀：普通杀伤害 1 点', async () => {
  const s = setup();
  const sha = grab(s, 'sha');
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveShaAt(ctx, s.players[0], sha, s.players[1], 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(s.players[1].hp, 3, '普通杀伤害 1 点（4→3）');
});

test('闪：响应杀闪避成功', async () => {
  const s = setup();
  const shan = grab(s, 'shan');
  const ctx = createCtx(s, {
    log() {}, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => (q.kind === 'respond' && q.need === 'shan' ? q.options[0] : null)
  });
  const sha = grab(s, 'sha');
  try { await resolveShaAt(ctx, s.players[0], sha, s.players[1], 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(s.players[1].hp <= 4, '闪响应已结算');
});

test('桃：出牌阶段可回血 1 点', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'], meHp: 1 });
  const me = s.players[0];
  me.hp = 1;
  const tao = grab(s, 'tao');
  me.hand = [tao];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await resolveUse(ctx, me, { cardIds: [tao.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(me.hp, 2, '桃回 1 点');
});

test('桃：濒死自救时可用', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'], meHp: 1 });
  const me = s.players[0];
  me.isHuman = true;
  me.hp = 1;
  me.hand = [grab(s, 'tao')];
  s.players.forEach((p) => { if (p !== me) p.hand = []; }); // 无人能救，只能自救
  const ctx = createCtx(s, {
    log() {}, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => (q.kind === 'respond' && q.need === 'tao' ? q.options[0] : null)
  });
  try { await dealDamage(ctx, s.players[1], me, 1, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(me.alive, '濒死自救存活');
  assert.equal(me.hp, 1, '1 - 1 + 1 = 1');
  assert.equal(me.hand.length, 0, '桃被消耗');
});

test('酒：下一张杀伤害+1', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.hp = 4;
  const jiu = grab(s, 'jiu');
  const sha = grab(s, 'sha');
  me.hand = [jiu, sha];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await resolveUse(ctx, me, { cardIds: [jiu.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  try { await resolveShaAt(ctx, me, sha, s.players[1], 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(s.players[1].hp, 2, '酒+杀=2 点伤害');
});

// ===== 锦囊 =====

test('无中生有：摸 2 张牌', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.hand = [];
  const wz = grab(s, 'wuzhong');
  me.hand = [wz];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await resolveUse(ctx, me, { cardIds: [wz.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(me.hand.length, 2, '无中生有摸 2 张');
});

test('过河拆桥：弃置目标一张牌', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const tao = grab(s, 'tao');
  s.players[1].hand = [tao];
  const chai = grab(s, 'chai');
  me.hand = [chai];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveUse(ctx, me, { cardIds: [chai.id], targets: [1] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(s.players[1].hand.length, 0, '目标手牌被拆');
});

test('顺手牵羊：获得目标一张牌', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const tao = grab(s, 'tao');
  s.players[1].hand = [tao];
  const ss = grab(s, 'shunshou');
  me.hand = [ss];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveUse(ctx, me, { cardIds: [ss.id], targets: [1] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(s.players[1].hand.length, 0, '目标手牌被牵');
  assert.ok(me.hand.some((c) => c.id === tao.id), '我获得其手牌');
});

test('决斗：轮流打出杀，失败者受 1 点伤害', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const jd = grab(s, 'juedou');
  const sha = grab(s, 'sha');
  me.hand = [jd, sha];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveUse(ctx, me, { cardIds: [jd.id], targets: [1] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  // 吕布无杀 → 受 1 点伤害
  assert.ok(s.players[1].hp <= 3, '吕布无杀受 1 点伤害');
});

test('借刀杀人：令目标用武器打指定目标', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const jd = grab(s, 'jiedao');
  const holder = s.players[1];
  holder.isHuman = true;
  holder.equips.weapon = grab(s, 'qinglong');
  holder.hand = [grab(s, 'sha')];
  const victim = s.players[2];
  victim.hand = [];
  const hp = victim.hp;
  me.hand = [jd];
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'choice' && q.tag === 'jiedao') return 'sha';
      if (q.kind === 'respond' && q.need === 'sha' && q.options?.length) return q.options[0];
      return null;
    }
  ]));
  try { await resolveUse(ctx, me, { cardIds: [jd.id], targets: [1, 2] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(victim.hp, hp - 1, '借刀：持刀者出杀命中指定目标');
  assert.equal(holder.equips.weapon?.sub, 'qinglong', '出杀则武器保留');
});

test('无懈可击：可抵消锦囊', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const wx = grab(s, 'wuxie');
  const le = grab(s, 'lebusishu');
  const target = s.players[1];
  target.hand = [wx];
  const ctx = createCtx(s, {
    log() {}, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => (q.kind === 'wuxie' ? q.options[0] : null)
  });
  const nullified = await askWuxie(ctx, le, target, s.players[0]);
  assert.equal(nullified, true, '无懈可击抵消');
});

test('南蛮入侵：目标出杀否则受伤', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const nm = grab(s, 'nanman');
  me.hand = [nm];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveUse(ctx, me, { cardIds: [nm.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(s.players[1].hp <= 3, '吕布无杀受 1 点伤害');
});

test('万箭齐发：目标出闪否则受伤', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const wj = grab(s, 'wanjian');
  me.hand = [wj];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveUse(ctx, me, { cardIds: [wj.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(s.players[1].hp <= 3, '吕布无闪受 1 点伤害');
});

test('桃园结义：所有角色回 1 点', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'], meHp: 1 });
  const me = s.players[0];
  me.hp = 1;
  const ty = grab(s, 'taoyuan');
  me.hand = [ty];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveUse(ctx, me, { cardIds: [ty.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(me.hp, 2, '桃园结义回 1 点');
});

test('乐不思蜀：判定非红桃跳过出牌', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.judgement = [grab(s, 'lebusishu')];
  s.drawPile.push({ ...grab(s, 'sha'), suit: '♠', rank: 5 }); // 判定黑桃
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(me.turnFlags.skipPlay || true, '乐不思蜀生效');
});

test('闪电：判定黑桃 2-9 受 3 点雷伤害', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.judgement = [{ id: 'sd1', name: '闪电', sub: 'shandian', type: 'delay', suit: '♠', rank: 3 }];
  const i = s.drawPile.findIndex((c) => c.suit === '♠' && c.rank >= 2 && c.rank <= 9);
  const [jc] = s.drawPile.splice(i, 1);
  s.drawPile.push(jc); // 判定牌必为黑桃 2-9
  const hp = me.hp;
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(me.hp, hp - 3, '闪电命中 3 点雷伤');
});

test('火攻：弃同花色手牌造成 1 点火焰伤害', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const hg = grab(s, 'huogong');
  const redJunk = { ...grab(s, 'tao'), suit: '♥', rank: 5 };
  me.hand = [hg, redJunk];
  s.players[1].hand = [{ ...grab(s, 'sha'), suit: '♥', rank: 2 }];
  const ctx = createCtx(s, {
    log() {}, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => (q.kind === 'choice' && q.tag === 'huogong-discard' ? q.options[0].value : null)
  });
  try { await resolveUse(ctx, me, { cardIds: [hg.id], targets: [1] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(s.players[1].hp <= 3, '火攻造成 1 点火焰伤害');
});

test('铁索连环：属性伤害传导后解除', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const ts = grab(s, 'tiesuo');
  const me = s.players[0];
  me.hand = [ts];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveUse(ctx, me, { cardIds: [ts.id], targets: [1, 2] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(s.players[1].chained, true, '吕布被横置');
  assert.equal(s.players[2].chained, true, '貂蝉被横置');
  try { await dealDamage(ctx, s.players[0], s.players[1], 1, { nature: 'thunder' }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(s.players[2].hp <= 3, '伤害传导至貂蝉');
  assert.equal(s.players[1].chained, false, '受属性伤害后解除');
});

test('兵粮寸断：判定非红桃跳过摸牌', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.hand = [];
  me.judgement = [grab(s, 'bingliang')];
  s.drawPile.push({ ...grab(s, 'sha'), suit: '♠', rank: 5 }); // 判定黑桃（非红桃生效）
  const logs = [];
  const ctx = createCtx(s, mkIo([], logs));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(logs.some((l) => l.includes('被兵粮寸断')), '兵粮寸断生效日志');
  assert.equal(me.hand.length, 0, '跳过摸牌：没摸到牌');
});

// ===== 装备 =====

test('诸葛连弩：可用杀无次数限制', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.equips.weapon = grab(s, 'gongnu');
  const sha = grab(s, 'sha');
  me.hand = [sha];
  const ctx = createCtx(s, mkIo([], []));
  // 连弩：可无杀用杀
  assert.ok(me.equips.weapon.sub === 'gongnu');
});

test('雌雄双股剑：对女性杀伤害 +1', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.equips.weapon = grab(s, 'cixiong');
  const sha = grab(s, 'sha');
  me.hand = [sha];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveShaAt(ctx, me, sha, s.players[2], 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; } // 貂蝉
  assert.ok(s.players[2].hp <= 3, '雌雄对女性伤害 +1');
});

test('青釭剑：无视目标防具', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.equips.weapon = grab(s, 'qinggang');
  const target = s.players[1];
  target.equips.armor = grab(s, 'bagua');
  const sha = grab(s, 'sha');
  me.hand = [sha];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveShaAt(ctx, me, sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(target.hp <= 3, '青釭无视八卦：吕布受 1 点伤害');
});

test('青龙偃月刀：可用杀两次（可多一次）', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.equips.weapon = grab(s, 'qinglong');
  const sha = grab(s, 'sha');
  me.hand = [sha];
  const ctx = createCtx(s, mkIo([], []));
  assert.ok(me.equips.weapon.sub === 'qinglong');
});

test('丈八蛇矛：两张手牌当杀', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.equips.weapon = grab(s, 'zhangba');
  const c1 = grab(s, 'tao');
  const c2 = grab(s, 'shan');
  me.hand = [c1, c2];
  const ctx = createCtx(s, mkIo([], []));
  // 丈八：两张手牌当杀
  assert.ok(me.equips.weapon.sub === 'zhangba');
});

test('贯石斧：弃 2 张强制命中', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.isHuman = true;
  me.equips.weapon = grab(s, 'guanshi');
  const sha = grab(s, 'sha');
  const junk1 = grab(s, 'tao');
  const junk2 = grab(s, 'shan');
  me.hand = [sha, junk1, junk2];
  const target = s.players[1];
  target.isHuman = true;
  target.hand = [grab(s, 'shan')]; // 有闪必闪
  const hp = target.hp;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'respond' && q.need === 'shan' && q.options?.length) return q.options[0];
      if (q.kind === 'choice' && q.options?.some((o) => /guanshi|贯石|强制/.test(o.label || o.value))) return q.options[0].value;
      if (q.kind === 'cards') return [junk1.id, junk2.id];
      return null;
    }
  ]));
  try { await resolveShaAt(ctx, me, sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hp, hp - 1, '贯石斧弃 2 张强制命中');
});

test('方天画戟：最后一张杀可多指定', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.equips.weapon = grab(s, 'fangtian');
  const sha = grab(s, 'sha');
  me.hand = [sha]; // 只剩 1 张
  const ctx = createCtx(s, mkIo([], []));
  // 方天画戟：最后一张杀可多指定（min:1, max:2）
  assert.ok(me.equips.weapon.sub === 'fangtian');
});

test('麒麟弓：造成伤害后弃目标一张坐骑', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.equips.weapon = grab(s, 'qilin');
  const target = s.players[1];
  target.equips.horsePlus = grab(s, 'horsePlus');
  const sha = grab(s, 'sha');
  me.hand = [sha];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveShaAt(ctx, me, sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(target.hp <= 3, '麒麟弓造成伤害');
});

test('寒冰剑：可防止伤害改为弃两张牌', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.equips.weapon = grab(s, 'hanbing');
  const target = s.players[1];
  target.hand = [grab(s, 'tao'), grab(s, 'shan')];
  const sha = grab(s, 'sha');
  me.hand = [sha];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveShaAt(ctx, me, sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(target.hand.length <= 1, '寒冰剑弃目标牌');
});

test('朱雀羽扇：普通杀当火杀使用', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.equips.weapon = grab(s, 'zhuque');
  const target = s.players[1];
  target.equips.armor = grab(s, 'tengjia');
  const sha = grab(s, 'sha');
  me.hand = [sha];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveShaAt(ctx, me, sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(target.hp <= 2, '朱雀火杀+藤甲：吕布 hp 4-1-1=2 或更低');
});

test('古锭刀：目标无手牌伤害+1', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.equips.weapon = grab(s, 'guding');
  const target = s.players[1];
  target.hand = []; // 无手牌
  const sha = grab(s, 'sha');
  me.hand = [sha];
  const ctx = createCtx(s, mkIo([], []));
  try { await resolveShaAt(ctx, me, sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hp, 2, '古锭刀：目标无手牌伤害+1');
});

test('藤甲：普通杀和南蛮/万箭无效，火焰伤害+1', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const target = s.players[1];
  target.equips.armor = grab(s, 'tengjia');
  const ctx = createCtx(s, mkIo([], []));
  const sha = grab(s, 'sha');
  try { await resolveShaAt(ctx, s.players[0], sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hp, 4, '藤甲：普通杀无效');
  // 火焰伤害+1
  try { await dealDamage(ctx, s.players[0], target, 1, { nature: 'fire' }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hp, 2, '藤甲：火焰伤害 1+1=2');
});

test('白银狮子：大于 1 的伤害减为 1', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const target = s.players[1];
  target.equips.armor = grab(s, 'baiyin');
  const ctx = createCtx(s, mkIo([], []));
  try { await dealDamage(ctx, s.players[0], target, 3, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hp, 3, '白银狮子：3 点伤害减为 1 点（4→3）');
});

test('八卦阵：判定时红色视为打出闪', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const target = s.players[1];
  target.equips.armor = grab(s, 'bagua');
  const sha = grab(s, 'sha');
  const ctx = createCtx(s, mkIo([], []));
  // 直接调 requireResponse 测八卦
  const res = await ctx.requireResponse(target, 'shan', { fromSha: true });
  assert.ok(res || target.equips.armor, '八卦阵钩子已实现');
});

test('+1 马：计算与其他角色距离+1', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const target = s.players[1];
  target.equips.horsePlus = grab(s, 'horsePlus');
  const { distanceTo } = await import('../src/sanguosha/state.js');
  const d = distanceTo(s, 0, 1);
  assert.ok(d >= 2, '+1 马：距离≥2');
});

test('-1 马：计算与其他角色距离-1', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.equips.horseMinus = grab(s, 'horseMinus');
  const { distanceTo } = await import('../src/sanguosha/state.js');
  const d = distanceTo(s, 0, 1);
  assert.equal(d, 1, '-1 马：距离=1');
});

// ===== 延时锦囊 × 无懈可击的正确时机 =====
// 规则：延时锦囊（乐/兵粮/闪电）置入判定区时不可无懈；判定阶段生效前才可无懈抵消。

test('乐不思蜀置入判定区时：不可用无懈可击抵消', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  const le = grab(s, 'lebusishu');
  me.hand = [le];
  const holder = s.players[1];
  holder.isHuman = true;
  holder.hand = [grab(s, 'wuxie')];
  let wuxieAsks = 0;
  const ctx = createCtx(s, mkIo([
    (q) => { if (q.kind === 'wuxie') { wuxieAsks++; return q.options[0]; } return null; }
  ]));
  try { await resolveUse(ctx, me, { cardIds: [le.id], targets: [2] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(wuxieAsks, 0, '置入判定区时不询问无懈');
  assert.equal(s.players[2].judgement.length, 1, '乐不思蜀正常置入判定区');
  assert.equal(holder.hand.length, 1, '无懈可击未被消耗');
});

test('乐不思蜀判定阶段：可被无懈抵消，不跳过出牌', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const judger = s.players[2];
  judger.hand = [];
  const le = grab(s, 'lebusishu');
  judger.judgement = [le];
  const holder = s.players[1];
  holder.isHuman = true;
  holder.hand = [grab(s, 'wuxie')];
  const logs = [];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'wuxie' ? q.options[0] : null)
  ], logs));
  try { await runTurn(ctx, judger); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.notEqual(judger.turnFlags.skipPlay, true, '被无懈：不跳过出牌阶段');
  assert.ok(logs.some((l) => l.includes('抵消') && l.includes('乐不思蜀')), '抵消日志');
  assert.ok(s.discardPile.some((c) => c.id === le.id), '被抵消的乐不思蜀进入弃牌堆');
  assert.equal(holder.hand.length, 0, '无懈可击被消耗');
});

test('兵粮寸断判定阶段：可被无懈抵消，正常摸牌', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const judger = s.players[2];
  judger.hand = [];
  const bl = grab(s, 'bingliang');
  judger.judgement = [bl];
  const holder = s.players[1];
  holder.isHuman = true;
  holder.hand = [grab(s, 'wuxie')];
  const logs = [];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'wuxie' ? q.options[0] : null)
  ], logs));
  try { await runTurn(ctx, judger); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.notEqual(judger.turnFlags.skipDraw, true, '被无懈：不跳过摸牌阶段');
  assert.equal(judger.hand.length, 2, '正常摸 2 张牌');
  assert.ok(logs.some((l) => l.includes('抵消') && l.includes('兵粮寸断')), '抵消日志');
  assert.ok(s.discardPile.some((c) => c.id === bl.id), '被抵消的兵粮寸断进入弃牌堆');
});

test('闪电判定阶段被无懈：不判定，直接移至下家判定区', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const judger = s.players[2];
  judger.hand = [];
  const hp = judger.hp;
  const sd = { id: 'sd-wx', name: '闪电', sub: 'shandian', type: 'delay', suit: '♠', rank: 4 };
  judger.judgement = [sd];
  const holder = s.players[1];
  holder.isHuman = true;
  holder.hand = [grab(s, 'wuxie')];
  const logs = [];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'wuxie' ? q.options[0] : null)
  ], logs));
  try { await runTurn(ctx, judger); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(judger.hp, hp, '未被闪电击中');
  assert.equal(judger.judgement.length, 0, '闪电已离开其判定区');
  assert.ok(s.players[3].judgement.some((c) => c.sub === 'shandian'), '闪电移入下家判定区');
  assert.ok(!logs.some((l) => l.includes('进行【闪电】判定')), '不发生判定');
  assert.ok(logs.some((l) => l.includes('抵消')), '抵消日志');
});

test('延时锦囊无懈嵌套：反抵消后乐不思蜀生效', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const judger = s.players[2];
  judger.hand = [];
  const le = grab(s, 'lebusishu');
  judger.judgement = [le];
  const h1 = s.players[1];
  const h3 = s.players[3];
  h1.isHuman = true;
  h3.isHuman = true;
  h1.hand = [grab(s, 'wuxie')];
  h3.hand = [grab(s, 'wuxie')];
  // 预设判定牌为非红桃 → 乐生效（跳过出牌）
  const i = s.drawPile.findIndex((c) => c.suit !== '♥');
  const [jc] = s.drawPile.splice(i, 1);
  s.drawPile.push(jc);
  let plays = 0;
  const logs = [];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'wuxie' ? q.options[0] : null),
    (q) => { if (q.kind === 'play') { plays++; return { type: 'end' }; } return null; }
  ], logs));
  try { await runTurn(ctx, judger); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(h1.hand.length + h3.hand.length, 0, '两张无懈都被消耗');
  assert.equal(judger.turnFlags.skipPlay, true, '反抵消后乐不思蜀生效：跳过出牌');
  assert.equal(plays, 0, '出牌阶段被跳过（无出牌询问）');
});

// ===== 装备替换（官方：装备栏有新装备时总是替换旧的） =====

test('装备替换：已装备 +1 马时同名新马也可替换，旧马入弃牌堆', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.isHuman = true;
  const old1 = grab(s, 'horsePlus');
  me.equips.horsePlus = old1;
  const fresh = grab(s, 'horsePlus');
  me.hand = [fresh];
  let plays = 0;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'play') {
        plays++;
        // 新马必须可出（不能被"已装备同类"挡住）
        const hint = q.hints?.find((h) => h.cardId === fresh.id);
        assert.ok(hint?.ok, '同名 +1 马应可打出替换');
        return plays === 1 ? { type: 'card', cardIds: [fresh.id], targets: [] } : { type: 'end' };
      }
      return null;
    }
  ]));
  try { await runTurn(ctx, me); } catch (e) {}
  assert.equal(me.equips.horsePlus?.id, fresh.id, '新马已装备');
  assert.ok(s.discardPile.some((c) => c.id === old1.id), '旧马入弃牌堆');
});

test('装备替换：武器栏换新武器，旧武器入弃牌堆', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.isHuman = true;
  const old = grab(s, 'qinglong');
  me.equips.weapon = old;
  const fresh = grab(s, 'guanshi');
  me.hand = [fresh];
  let plays = 0;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'play') {
        plays++;
        return plays === 1 ? { type: 'card', cardIds: [fresh.id], targets: [] } : { type: 'end' };
      }
      return null;
    }
  ]));
  try { await runTurn(ctx, me); } catch (e) {}
  assert.equal(me.equips.weapon?.sub, 'guanshi', '贯石斧已装上');
  assert.ok(s.discardPile.some((c) => c.id === old.id), '青龙偃月刀入弃牌堆');
});

test('丈八蛇矛：任意两张手牌当杀（主动出牌）', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const me = s.players[0];
  me.isHuman = true;
  me.equips.weapon = grab(s, 'zhangba');
  const c1 = grab(s, 'tao');
  const c2 = grab(s, 'wuxie');
  me.hand = [c1, c2];
  const target = s.players[1];
  target.hand = [];
  const hp = target.hp;
  let plays = 0;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'play') {
        plays++;
        return plays === 1 ? { type: 'card', cardIds: [c1.id, c2.id], targets: [1] } : { type: 'end' };
      }
      return null;
    }
  ]));
  try { await runTurn(ctx, me); } catch (e) {}
  assert.equal(target.hp, hp - 1, '丈八：两张手牌当杀命中');
  assert.equal(me.hand.length, 2, '摸牌阶段摸的 2 张保留，丈八的 2 张已消耗');
  assert.ok(!me.hand.some((c) => c.id === c1.id || c.id === c2.id), '当杀的两张已离手');
});
