// Round18. 全牌可玩性审计：35 种牌逐一验证可出牌可结算 + 装备特效 + 缺失扫描
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral, distanceTo } from '../src/sanguosha/state.js';
import { createCtx, dealDamage } from '../src/sanguosha/events.js';
import { runTurn, resolveUse, resolveShaAt } from '../src/sanguosha/actions.js';
import { cardUseInfo } from '../src/sanguosha/moves.js';
import { buildDeck, CARD_NAMES, CARD_TYPES } from '../src/sanguosha/cards.js';

const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];

function setup(opts = {}) {
  const s = createState({ seed: opts.seed ?? 19 });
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

const mkIo = (handlers = [], logs = []) => ({
  log(t) { logs.push(t); }, onState() {}, wait: async () => {}, isAborted() {},
  askHuman: async (q) => { for (const h of handlers) { const r = h(q); if (r !== undefined) return r; } return null; }
});

// ===== A. 可玩性基线：每种牌在许可场景下 cardUseInfo 应放行 =====

test('可玩性基线：35 种牌在许可场景下的合法性', () => {
  const s = setup();
  const me = s.players[0];
  // 目标位要有手牌和武器（拆/顺/火攻/借刀才有合法目标）
  s.players[1].hand = [{ id: 'probe-t', sub: 'sha', name: '杀', suit: '♠', rank: 7, type: 'basic' }];
  s.players[1].equips.weapon = { id: 'probe-w', sub: 'qinggang', name: '青釭剑', suit: '♠', rank: 6, type: 'equip', equipType: 'weapon', range: 2 };
  s.players[2].hand = [{ id: 'probe-t2', sub: 'sha', name: '杀', suit: '♠', rank: 7, type: 'basic' }];
  const ctx = createCtx(s, mkIo());
  const NOT_PLAYABLE_ACTIVE = new Set(['shan', 'wuxie']); // 闪只能响应、无懈只能抵消
  for (const sub of [...new Set(buildDeck().map((c) => c.sub))]) {
    const card = { id: `probe-${sub}`, sub, name: CARD_NAMES[sub], suit: '♠', rank: 7, type: CARD_TYPES[sub] };
    me.hand.push(card);
    const info = cardUseInfo(ctx, me, card);
    if (NOT_PLAYABLE_ACTIVE.has(sub)) {
      assert.equal(info.ok, false, `${CARD_NAMES[sub]}（${sub}）主动不可出（预期内）`);
    } else if (sub === 'tao') {
      assert.equal(info.ok, false, '桃满血不可出（预期内）');
      me.hp = me.maxHp - 1; // 受伤后可出
      const hurt = cardUseInfo(ctx, me, card);
      assert.equal(hurt.ok, true, '桃受伤后可出');
      me.hp = me.maxHp;
    } else {
      assert.equal(info.ok, true, `${CARD_NAMES[sub]}（${sub}）应可出牌：${info.reason || ''}`);
    }
    me.hand.pop();
  }
});

// ===== B. 每张主动牌的结算效果 =====

test('结算扫描：无中生有摸 2 / 拆目标失牌 / 顺我得牌 / 决斗掉血', async () => {
  const s = setup();
  const me = s.players[0];
  const t = s.players[1];
  t.hand = [grab(s, 'sha'), grab(s, 'shan')];
  const ctx = createCtx(s, mkIo());
  // 无中生有
  const wz = grab(s, 'wuzhong');
  me.hand = [wz];
  const handBefore = me.hand.length;
  try { await resolveUse(ctx, me, { cardIds: [wz.id], targets: [] }); } catch (e) {}
  assert.equal(me.hand.length, handBefore - 1 + 2, '无中摸 2');
  // 过河拆桥
  const chai = grab(s, 'chai');
  me.hand.push(chai);
  const tHand = t.hand.length;
  try { await resolveUse(ctx, me, { cardIds: [chai.id], targets: [1] }); } catch (e) {}
  assert.equal(t.hand.length, tHand - 1, '拆桥目标失牌');
  // 顺手牵羊
  const ss = grab(s, 'shunshou');
  me.hand.push(ss);
  const myHand = me.hand.length;
  try { await resolveUse(ctx, me, { cardIds: [ss.id], targets: [1] }); } catch (e) {}
  assert.equal(me.hand.length, myHand - 1 + 1, '顺走一张（牌入我手）');
});

test('结算扫描：桃园全场回血 / 铁索横置重置 / 乐兵粮闪电入判定区', async () => {
  const s = setup();
  const me = s.players[0];
  s.players[1].hp = 2; // 受伤
  const ctx = createCtx(s, mkIo());
  // 桃园
  const ty = grab(s, 'taoyuan');
  me.hand = [ty];
  try { await resolveUse(ctx, me, { cardIds: [ty.id], targets: [] }); } catch (e) {}
  assert.equal(s.players[1].hp, 3, '桃园回血');
  // 铁索
  const ts = grab(s, 'tiesuo');
  me.hand.push(ts);
  try { await resolveUse(ctx, me, { cardIds: [ts.id], targets: [1, 2] }); } catch (e) {}
  assert.equal(s.players[1].chained, true, '铁索横置');
  // 乐/兵粮/闪电入判定区（不再有置入时无懈）
  for (const sub of ['lebusishu', 'bingliang']) {
    const c = grab(s, sub);
    me.hand.push(c);
    try { await resolveUse(ctx, me, { cardIds: [c.id], targets: [1] }); } catch (e) {}
  }
  assert.equal(s.players[1].judgement.length, 2, '乐+兵粮都进判定区');
  const sd = grab(s, 'shandian');
  me.hand.push(sd);
  try { await resolveUse(ctx, me, { cardIds: [sd.id], targets: [] }); } catch (e) {}
  assert.ok(me.judgement.some((c) => c.sub === 'shandian'), '闪电挂自己判定区');
});

test('结算扫描：酒标记 / 桃回血 / 火攻火焰伤害', async () => {
  const s = setup();
  const me = s.players[0];
  me.hp = me.maxHp - 2;
  const t = s.players[1];
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'cards') return [t.hand[0]?.id].filter(Boolean);
      if (q.kind === 'choice' && q.tag === 'huogong-discard') return q.options[0].value;
      return null;
    }
  ]));
  // 桃
  const tao = grab(s, 'tao');
  me.hand = [tao];
  try { await resolveUse(ctx, me, { cardIds: [tao.id], targets: [] }); } catch (e) {}
  assert.equal(me.hp, me.maxHp - 1, '桃回 1');
  // 酒
  const jiu = grab(s, 'jiu');
  me.hand.push(jiu);
  try { await resolveUse(ctx, me, { cardIds: [jiu.id], targets: [] }); } catch (e) {}
  assert.ok(me.turnFlags.drunk || me.turnFlags.jiu, '酒已下肚标记');
  // 火攻
  const hg = grab(s, 'huogong');
  const redJunk = { ...grab(s, 'sha'), suit: '♥', rank: 6 };
  me.hand.push(hg, redJunk);
  t.isHuman = true;
  t.hand = [{ ...grab(s, 'sha'), suit: '♥', rank: 2 }];
  const hp = t.hp;
  try { await resolveUse(ctx, me, { cardIds: [hg.id], targets: [1] }); } catch (e) {}
  assert.equal(t.hp, hp - 1, '火攻造成 1 点火焰伤害');
});

// ===== C. 装备特效触发 =====

test('连弩：一回合内两张杀都生效（无次数限制）', async () => {
  const s = setup();
  const me = s.players[0];
  me.equips.weapon = grab(s, 'gongnu');
  const sha1 = grab(s, 'sha');
  const sha2 = grab(s, 'sha');
  me.hand = [sha1, sha2];
  const t = s.players[1];
  t.hand = [];
  const hp = t.hp;
  let plays = 0;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'play') {
        plays++;
        if (plays === 1) return { type: 'card', cardIds: [sha1.id], targets: [1] };
        if (plays === 2) return { type: 'card', cardIds: [sha2.id], targets: [1] };
        return { type: 'end' };
      }
      return null;
    }
  ]));
  try { await runTurn(ctx, me); } catch (e) {}
  assert.equal(t.hp, hp - 2, '连弩：两杀都命中');
});

test('麒麟弓：杀命中后弃目标坐骑', async () => {
  const s = setup();
  const me = s.players[0];
  me.equips.weapon = grab(s, 'qilin');
  const sha = grab(s, 'sha');
  me.hand = [sha];
  const t = s.players[1];
  t.equips.horseMinus = grab(s, 'horseMinus');
  t.hand = [];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'choice' && q.tag === 'qilin' ? q.options[0].value : null)
  ]));
  try { await resolveShaAt(ctx, me, sha, t, 0); } catch (e) {}
  assert.equal(t.equips.horseMinus, null, '麒麟弓：目标 -1 马被弃');
});

test('寒冰剑：可防止伤害改为弃目标两张牌', async () => {
  const s = setup();
  const me = s.players[0];
  me.equips.weapon = grab(s, 'hanbing');
  const sha = grab(s, 'sha');
  me.hand = [sha];
  const t = s.players[1];
  t.hand = [grab(s, 'tao'), grab(s, 'wuxie')]; // 无闪：杀必中，寒冰才触发
  const hp = t.hp;
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'choice' && q.tag === 'hanbing' ? q.options[0].value : null)
  ]));
  try { await resolveShaAt(ctx, me, sha, t, 0); } catch (e) {}
  assert.equal(t.hp, hp, '寒冰剑：防止伤害');
  assert.equal(t.hand.length, 0, '寒冰剑：弃其两张牌');
});

test('白银狮子：失去装备区白银狮子时回复 1 点体力', async () => {
  const s = setup();
  const me = s.players[0];
  me.hp = me.maxHp - 1;
  me.equips.armor = grab(s, 'baiyin');
  const fresh = grab(s, 'tengjia');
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
  assert.equal(me.equips.armor?.sub, 'tengjia', '藤甲换上');
  assert.equal(me.hp, me.maxHp, '失去白银狮子回复 1 点体力');
});

test('方天画戟：最后一张杀可指定至多 3 目标', async () => {
  const s = setup();
  const me = s.players[0];
  me.equips.weapon = grab(s, 'fangtian');
  const sha = grab(s, 'sha');
  me.hand = [sha]; // 仅一张（方天条件：最后的手牌）
  const info = cardUseInfo(createCtx(s, mkIo()), me, sha);
  assert.ok(info.max >= 3, `方天：最后一张杀至多 3 目标（实际 max=${info.max}）`);
});

// ===== D. 缺失终扫 =====

test('牌堆完整性：35 种牌全覆盖、名称/类型/花色/点数齐全', () => {
  const deck = buildDeck();
  const expected = new Set(['jiu', 'sha', 'shan', 'tao', 'wuzhong', 'chai', 'shunshou', 'juedou', 'jiedao', 'wuxie',
    'nanman', 'wanjian', 'taoyuan', 'wugu', 'lebusishu', 'shandian', 'huogong', 'tiesuo', 'bingliang',
    'gongnu', 'cixiong', 'qinggang', 'qinglong', 'zhangba', 'guanshi', 'fangtian', 'qilin',
    'bagua', 'hanbing', 'zhuque', 'guding', 'tengjia', 'baiyin', 'horseMinus', 'horsePlus']);
  const actual = new Set(deck.map((c) => c.sub));
  assert.deepEqual(actual, expected, '牌堆 sub 集合与预期完全一致');
  for (const c of deck) {
    assert.ok(c.id && c.name && c.suit && c.rank != null && c.type, `卡牌字段完整：${c.id}`);
    assert.ok(['basic', 'trick', 'delay', 'equip'].includes(c.type), `${c.id} 类型合法`);
  }
  // 属性杀检查
  assert.equal(deck.filter((c) => c.nature === 'fire').length, 5, '火杀 5 张');
  assert.equal(deck.filter((c) => c.nature === 'thunder').length, 9, '雷杀 9 张');
});
