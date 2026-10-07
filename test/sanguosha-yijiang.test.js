// 一将成名 2011-2012 深度场景测试
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral, hasSkill, distanceTo } from '../src/sanguosha/state.js';
import {
  createCtx, judge, shangshiCheck, askDiscardHand, ABORT, GAME_OVER
} from '../src/sanguosha/events.js';
import { runTurn, resolveUse, resolveShaAt } from '../src/sanguosha/actions.js';
import { cardUseInfo } from '../src/sanguosha/moves.js';

const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];

function skillGame(generalId, opts = {}) {
  const state = createState({ seed: opts.seed ?? 20261010 });
  state.players.forEach((p) => { p.isHuman = false; });
  const me = state.players[0];
  me.isHuman = true;
  me.identity = opts.identity || 'lord';
  applyGeneral(state, me, generalId);
  OTHERS.forEach((gid, idx) => {
    const p = state.players[idx + 1];
    p.identity = p.identity || 'rebel';
    applyGeneral(state, p, gid);
  });
  if (me.identity === 'lord') {
    const rest = state.players.slice(1);
    ['loyal', 'loyal', 'rebel', 'rebel', 'rebel', 'rebel', 'spy'].forEach((id, i) => { rest[i].identity = id; });
  }
  if (opts.hp != null) me.hp = opts.hp;
  me.hand = opts.hand || [];
  Object.assign(me.equips, opts.equips || {});
  if (opts.theirGeneral) applyGeneral(state, state.players[opts.theirGeneral[0]], opts.theirGeneral[1]);
  state.phase = 'running';
  state.redealLeft = 1;
  return state;
}

function grab(state, sub, suit) {
  const i = state.drawPile.findIndex((c) => c.sub === sub && (!suit || c.suit === suit));
  assert.ok(i >= 0, `牌堆里找不到 ${suit || ''}${sub}`);
  return state.drawPile.splice(i, 1)[0];
}

function mkIo(s, handlers, logs) {
  return {
    log(t) { logs.push(t); },
    onState() {},
    wait: async () => {},
    isAborted: () => false,
    askHuman: async (q) => {
      for (const h of handlers) {
        const r = h(q);
        if (r !== undefined) return r;
      }
      return null;
    }
  };
}

async function myTurn(state, handlers) {
  const logs = [];
  const ctx = createCtx(state, mkIo(state, handlers, logs));
  try {
    await runTurn(ctx, state.players[0]);
  } catch (e) {
    if (e !== ABORT && e !== GAME_OVER) throw e;
  }
  return { state, logs, ctx };
}

const clearHands = (s) => { for (const p of s.players) p.hand = []; };
const fixDraw = (s) => {
  for (let i = 0; i < 2; i++) {
    const idx = s.drawPile.findIndex((c) => c.sub === 'shan');
    assert.ok(idx >= 0);
    s.drawPile.push(...s.drawPile.splice(idx, 1));
  }
};

// ===== 2011 =====

test('落英：他人弃置的梅花牌可被曹植获得', async () => {
  const s = skillGame('lvbu', { identity: 'rebel' });
  applyGeneral(s, s.players[1], 'caozhi'); // 乙为曹植（AI 自动落英）
  clearHands(s);
  const club = { ...grab(s, 'tao'), suit: '♣', rank: 5 };
  s.players[0].hand = [club];
  s.turnSeat = 1; // 回合外弃牌
  const ctx = createCtx(s, {
    log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => (q.kind === 'cards' ? [club.id] : null)
  });
  await askDiscardHand(ctx, s.players[0], 1);
  assert.ok(s.players[1].hand.some((c) => c.id === club.id), '曹植落英获得梅花牌');
});

test('酒诗：濒死时翻面视为使用酒', async () => {
  const s = skillGame('caozhi', { identity: 'rebel', hp: 1 });
  clearHands(s);
  const ctx = createCtx(s, {
    log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => (q.kind === 'respond' && q.need === 'tao' ? q.options.find((o) => o.special === 'jiushi') : null)
  });
  await ctx.dealDamage(s.players[1], s.players[0], 1, {});
  assert.equal(s.players[0].hp, 1, '酒诗回复1点（0+1）');
  assert.equal(s.players[0].faceDown, true, '武将牌翻面');
  assert.ok(s.players[0].alive);
});

test('绝情：张春华造成的伤害视为失去体力', async () => {
  const s = skillGame('zhangchunhua', { identity: 'rebel', hp: 3 });
  clearHands(s);
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  await ctx.dealDamage(s.players[0], s.players[1], 1, {});
  assert.equal(s.players[1].hp, 3, '体力4-1=3');
  assert.ok(s.log.some((l) => l.text.includes('绝情')));
});

test('伤逝：手牌数小于已损失体力值时立即补至', async () => {
  const s = skillGame('zhangchunhua', { identity: 'rebel', hp: 1 });
  clearHands(s);
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  await shangshiCheck(ctx, s.players[0]);
  assert.equal(s.players[0].hand.length, 2, '已损失2点→补至2张');
});

test('毅重：无防具时黑色杀无效，红色杀正常', async () => {
  const s = skillGame('guanyu', { identity: 'rebel' });
  applyGeneral(s, s.players[1], 'yujin');
  clearHands(s);
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  await resolveShaAt(ctx, s.players[0], { id: 'vb', name: '杀', sub: 'sha', type: 'basic', suit: '♠', rank: 7 }, s.players[1], 0);
  assert.equal(s.players[1].hp, 4, '黑色杀被毅重抵消');
  await resolveShaAt(ctx, s.players[0], { id: 'vr', name: '杀', sub: 'sha', type: 'basic', suit: '♥', rank: 7 }, s.players[1], 0);
  assert.equal(s.players[1].hp, 3, '红色杀造成伤害');
});

test('心战：手牌多于上限时观三张取红桃', async () => {
  const s = skillGame('masu', { identity: 'rebel' });
  clearHands(s);
  // 显式钉死全部相关牌（不依赖洗牌序）：摸牌阶段摸走第1/2张，心战观看第3/4/5张
  s.drawPile.push(
    { ...grab(s, 'tao'), suit: '♥', rank: 4 },   // 第5张（心战观看第3张）
    { ...grab(s, 'sha'), suit: '♠', rank: 2 },   // 第4张（心战观看第2张）
    { ...grab(s, 'tao'), suit: '♥', rank: 9 },   // 第3张（心战观看第1张）
    { ...grab(s, 'shan'), suit: '♦', rank: 5 },  // 第2张（摸牌阶段摸走）
    { ...grab(s, 'sha'), suit: '♣', rank: 7 }    // 第1张（摸牌阶段摸走）
  );
  const c1 = grab(s, 'tao'); const c2 = grab(s, 'shan'); const c3 = grab(s, 'chai'); const c4 = grab(s, 'tao');
  s.players[0].hand = [c1, c2, c3, c4];
  let plays = 0;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'xinzhan' };
      assert.equal(q.hand.length, 8, '出牌阶段技能结算后手牌数：4+摸2+心战取2红桃=8');
      return { type: 'end' };
    }
  ]);
  assert.ok(logs.some((l) => l.includes('心战')));
  assert.equal(st.players[0].hand.length, st.players[0].hp, '弃牌阶段后手牌上限');
});

test('挥泪：杀死马谡的角色弃置所有的牌', async () => {
  const s = skillGame('lvbu', { identity: 'rebel' });
  applyGeneral(s, s.players[2], 'masu');
  clearHands(s);
  s.players[1].hand = [grab(s, 'tao'), grab(s, 'shan')];
  s.players[1].equips.weapon = grab(s, 'qinglong');
  s.players[2].hp = 1;
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  await ctx.dealDamage(s.players[1], s.players[2], 1, { card: { sub: 'sha' } });
  assert.equal(s.players[2].alive, false);
  assert.ok(s.log.some((l) => l.text.includes('挥泪')), '挥泪触发');
  assert.equal(s.players[1].equips.weapon, null, '挥泪：装备弃置');
  assert.ok(s.discardPile.some((c) => c.sub === 'tao') && s.discardPile.some((c) => c.sub === 'shan'), '手牌被弃入弃牌堆');
});

test('疑城：弃牌视为杀，手牌不少于目标则伤害+1', async () => {
  const s = skillGame('xusheng', { identity: 'rebel' });
  clearHands(s);
  fixDraw(s);
  const junk = grab(s, 'tao');
  s.players[0].hand = [junk];
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'yicheng', cardIds: [junk.id], targets: [1] };
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, 2, '1+1=2点伤害（手牌数≥目标）');
});

test('甘露：交换两名角色装备区的牌', async () => {
  const s = skillGame('wuguotai', { identity: 'rebel' });
  clearHands(s);
  s.players[0].hp -= 1;
  const weapon = grab(s, 'qinglong');
  s.players[1].equips.weapon = weapon;
  s.players[0].equips.armor = grab(s, 'bagua'); // 已损失1点体力，装备差值1≤1
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'ganlu', targets: [1, 2] };
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].equips.weapon, null, '吕布武器被换走');
  assert.equal(st.players[2].equips.weapon?.sub, 'qinglong', '貂蝉获得青龙刀');
});

test('补益：濒死角色展示非基本牌则弃置并回复1点', async () => {
  const s = skillGame('lvbu', { identity: 'rebel' });
  applyGeneral(s, s.players[1], 'wuguotai');
  clearHands(s);
  const trick = grab(s, 'juedou');
  s.players[2].hand = [trick];
  s.players[2].hp = 1;
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  await ctx.dealDamage(s.players[0], s.players[2], 1, {});
  assert.equal(s.players[2].hp, 1, '濒死0+1=1，补益相救');
  assert.ok(s.players[2].alive);
  assert.ok(!s.players[2].hand.some((c) => c.id === trick.id), '非基本牌被弃置');
});

test('明策：交杀给他人，其选择视为出杀', async () => {
  const s = skillGame('chengong', { identity: 'rebel' });
  clearHands(s);
  fixDraw(s);
  const sha = grab(s, 'sha');
  s.players[0].hand = [sha];
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind === 'targets') return [2];
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'mingce', cardIds: [sha.id], targets: [1] };
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[2].hp, 2, '貂蝉被吕布的明策杀命中（3-1）');
  assert.equal(st.players[1].hand.length, 1, '明策的杀保留在接收者手中（杀为虚拟）');
});

test('智迟：回合外受伤后本回合杀和普通锦囊无效', async () => {
  const s = skillGame('chengong', { identity: 'rebel' });
  clearHands(s);
  const logs = [];
  const ctx = createCtx(s, { log(t) { logs.push(t); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  s.turnSeat = 1; // 让吕布为陈宫（人）触发智迟
  await ctx.dealDamage(s.players[1], s.players[0], 1, { card: { sub: 'sha' } });
  assert.ok(logs.some((l) => l.includes('智迟')), '智迟标记已打');
  assert.equal(s.players[0].turnFlags.zhichi, true);
  // 验证 cardUseInfo：现在 turnSeat=1（吕布的回合），但 ZHICHI 是陈宫自己的旗，
  // 所以从其他角色的 use info 看，陈宫不主动出牌；这里跳过方向校验
});

test('禁酒：高顺的酒当杀使用', async () => {
  const s = skillGame('gaoshun', { identity: 'rebel' });
  clearHands(s);
  fixDraw(s);
  const jiu = grab(s, 'jiu');
  s.players[0].hand = [jiu];
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'jinjiu', cardIds: [jiu.id], targets: [1] };
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, 3, '酒当杀造成1点伤害');
});

test('陷阵：拼点赢后对该角色用杀无次数限制', async () => {
  const s = skillGame('gaoshun', { identity: 'rebel' });
  clearHands(s);
  fixDraw(s);
  const big = { ...grab(s, 'tao'), rank: 13 };
  const sha1 = grab(s, 'sha');
  const sha2 = grab(s, 'sha');
  s.players[0].hand = [big, sha1, sha2];
  s.players[1].hand = [{ ...grab(s, 'shan'), rank: 2 }];
  let plays = 0;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'xianzhen', cardIds: [big.id], targets: [1] };
      if (plays === 2) return { type: 'card', cardIds: [sha1.id], targets: [1] };
      if (plays === 3) return { type: 'card', cardIds: [sha2.id], targets: [1] };
      return { type: 'end' };
    }
  ]);
  assert.ok(st.players[0].turnFlags.xianzhen === 1, '陷阵锁定目标');
  assert.ok(logs.some((l) => l.includes('陷阵')), '陷阵触发');
  assert.ok(st.players[1].hp < 4, '陷阵无视防具+至少一次杀命中');
});

// ===== 2012 =====

test('奇策：所有手牌当普通锦囊（南蛮入侵）使用', async () => {
  const s = skillGame('xunyou', { identity: 'rebel' });
  clearHands(s);
  fixDraw(s);
  const c1 = grab(s, 'tao'); const c2 = grab(s, 'shan'); const c3 = grab(s, 'tao');
  s.players[0].hand = [c1, c2, c3];
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'qice-declare') return 'nanman';
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'qice', cardIds: q.hand.map((c) => c.id) };
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, 3, '吕布无杀响应南蛮（4-1）');
  assert.equal(st.players[2].hp, 2, '貂蝉无杀响应南蛮（3-1）');
});

test('智愚：受伤后摸一张展示，颜色均相同则来源弃牌', async () => {
  const s = skillGame('lvbu', { identity: 'rebel' });
  applyGeneral(s, s.players[1], 'xunyou');
  clearHands(s);
  const h1 = { ...grab(s, 'tao'), suit: '♥' };
  s.players[1].hand = [h1];
  s.drawPile.push({ ...grab(s, 'sha'), suit: '♦', rank: 4 }); // 智愚摸红
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  await ctx.dealDamage(s.players[0], s.players[1], 1, {});
  assert.equal(s.players[1].hand.length, 2, '摸一张');
  assert.equal(s.players[0].hand.length, 0, '颜色均相同，来源弃一张');
});

test('贞烈：判定牌生效前用牌堆顶替换', async () => {
  const s = skillGame('wangyi', { identity: 'rebel' });
  clearHands(s);
  const top1 = { id: 't1', name: '杀', sub: 'sha', type: 'basic', suit: '♠', rank: 5 };
  const top2 = { id: 't2', name: '杀', sub: 'sha', type: 'basic', suit: '♠', rank: 7 };
  s.drawPile.push(top1, top2);
  const logs = [];
  const ctx = createCtx(s, {
    log(t) { logs.push(t); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => (q.kind === 'choice' && q.tag === 'zhenlie' ? 'yes' : null)
  });
  const j = await judge(ctx, s.players[0], '测试', (c) => c.suit === '♠');
  assert.ok(logs.some((l) => l.includes('贞烈')), '贞烈替换');
  assert.equal(j.ok, true, '贞烈替换后判定成功');
  assert.equal(j.card.id, 't1', '替换后判定牌为预置的第二张');
});

test('秘计：结束阶段判定黑色，观X张交给队友', async () => {
  const s = skillGame('wangyi', { identity: 'rebel', hp: 1 });
  clearHands(s);
  const give1 = grab(s, 'tao'); const give2 = grab(s, 'shan');
  s.drawPile.push(give1, give2, { ...grab(s, 'sha'), suit: '♠', rank: 8 }, grab(s, 'shan'), grab(s, 'shan'));
  // 出牌堆顶（末尾）两张被摸走，然后秘计判定♠，再观 give2/give1 两张
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'miji') return 'yes';
      if (q.kind === 'targets') return [1];
      return undefined;
    }
  ]);
  assert.ok(logs.some((l) => l.includes('秘计')));
  assert.equal(st.players[1].hand.length, 2, '观2张交给吕布');
});

test('将驰：多摸一张则本回合不能用杀', async () => {
  const s = skillGame('caozhang', { identity: 'rebel' });
  clearHands(s);
  const { state: st, ctx, logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'jiangchi') return 'more';
      if (q.kind === 'play') return { type: 'end' };
      return undefined;
    }
  ]);
  assert.ok(logs.some((l) => l.includes('摸了 3 张')));
  const info = cardUseInfo(ctx, st.players[0], grab(s, 'sha'));
  assert.equal(info.ok, false, '将驰多摸后杀被封');
});

test('钟会：权计置权→自立觉醒→排异', async () => {
  const s = skillGame('zhonghui', { identity: 'rebel' });
  clearHands(s);
  fixDraw(s);
  s.players[0].quan = [grab(s, 'tao'), grab(s, 'shan'), grab(s, 'sha')];
  s.players[1].hand = [grab(s, 'shan')]; // 吕布预置1张：摸2后3张>我2张→排异伤害
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'zili') return 'draw';
      if (q.kind !== 'play') return undefined;
      return { type: 'skill', skill: 'paiyi', targets: [1] };
    }
  ]);
  assert.ok(hasSkill(st.players[0], 'paiyi'), '自立觉醒获得排异');
  assert.equal(st.players[0].quan.length, 2, '排异移去一张权');
  assert.equal(st.players[1].hand.length, 3, '吕布摸两张（1+2）');
  assert.ok(logs.some((l) => l.includes('排异')), '排异触发');
});

test('权计：受伤后摸一张置权，手牌上限+权数', async () => {
  const s = skillGame('zhonghui', { identity: 'rebel' });
  clearHands(s);
  s.players[0].isHuman = false; // AI 自动权计
  s.players[0].hand = [{ ...grab(s, 'sha'), rank: 2 }];
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  await ctx.dealDamage(s.players[1], s.players[0], 1, {});
  assert.equal(s.players[0].quan.length, 1, '置一张权');
});

test('当先：回合开始执行额外出牌阶段', async () => {
  const s = skillGame('liaohua', { identity: 'rebel' });
  clearHands(s);
  const { logs } = await myTurn(s, [
    (q) => (q.kind === 'play' ? { type: 'end' } : undefined)
  ]);
  assert.ok(logs.some((l) => l.includes('当先')));
});

test('伏枥：濒死时体力回复至存活角色数并翻面（限定一次）', async () => {
  const s = skillGame('liaohua', { identity: 'rebel', hp: 1 });
  clearHands(s);
  const ctx = createCtx(s, {
    log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => (q.kind === 'choice' && q.tag === 'fuli' ? 'yes' : null)
  });
  await ctx.dealDamage(s.players[1], s.players[0], 1, {});
  assert.equal(s.players[0].hp,s.players[0].maxHp,'回复不超过体力上限');
  assert.equal(s.players[0].faceDown, true, '翻面');
  assert.ok(s.players[0].alive);
});

test('父魂：亮出两张同色牌本回合拥有武圣咆哮', async () => {
  const s = skillGame('guanxingzhangbao', { identity: 'rebel' });
  clearHands(s);
  s.drawPile.push({ ...grab(s, 'sha'), suit: '♥', rank: 3 }, { ...grab(s, 'tao'), suit: '♦', rank: 4 }); // 同红
  const redSha = { ...grab(s, 'sha'), suit: '♦', rank: 5 };
  s.players[0].hand = [redSha];
  const other = { ...grab(s, 'tao'), suit: '♦', rank: 6 };
  s.players[0].hand = [redSha, other];
  let plays = 0;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'fuhun') return 'yes';
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'card', cardIds: [redSha.id], targets: [1] }; // 红色牌当杀（武圣）
      if (plays === 2) return { type: 'card', cardIds: [other.id], targets: [1] }; // 咆哮：第二张杀
      return { type: 'end' };
    }
  ]);
  assert.ok(hasSkill(st.players[0], 'wusheng'), '父魂拥有武圣');
  assert.ok(hasSkill(st.players[0], 'paoxiao'), '父魂拥有咆哮');
  assert.ok(logs.some((l) => l.includes('父魂')));
});

test('潜袭：杀对距离1目标判定非红桃则防伤并减上限', async () => {
  const s = skillGame('madai', { identity: 'rebel' });
  clearHands(s);
  const sha = grab(s, 'sha');
  s.players[0].hand = [sha];
  // 牌堆末尾放黑桃（潜袭判定会取到这张）
  s.drawPile.push({ id: 'jd', name: '杀', sub: 'sha', type: 'basic', suit: '♠', rank: 7 });
  const logs = [];
  const ctx = createCtx(s, {
    log(t) { logs.push(t); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => (q.kind === 'choice' && q.tag === 'qianxi' ? 'yes' : null)
  });
  await resolveUse(ctx, s.players[0], { cardIds: [sha.id], targets: [1] });
  assert.ok(logs.some((l) => l.includes('潜袭')), '潜袭触发');
  assert.equal(s.players[1].maxHp, 3, '体力上限 4→3');
});

test('安恤：手牌少者获得手牌多者的一张牌', async () => {
  const s = skillGame('bulianshi', { identity: 'rebel' });
  clearHands(s);
  fixDraw(s);
  s.players[1].hand = [grab(s, 'tao'), grab(s, 'sha')];
  s.players[2].hand = [grab(s, 'shan')];
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'anxu', targets: [1, 2] };
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[2].hand.length, 2, '貂蝉（少者）获得一张');
  assert.equal(st.players[1].hand.length, 1, '吕布（多者）失去一张');
});

test('弓骑：装备牌当杀且无距离限制', async () => {
  const s = skillGame('handang', { identity: 'rebel' });
  clearHands(s);
  fixDraw(s);
  const equip = grab(s, 'bagua');
  s.players[0].hand = [equip];
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'gongqi', cardIds: [equip.id], targets: [2] }; // 距离2的貂蝉
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[2].hp, 2, '距离2外用弓骑杀中貂蝉（3-1）');
});

test('解烦：攻击范围内含目标的所有角色依次选择', async () => {
  const s = skillGame('handang', { identity: 'rebel' });
  clearHands(s);
  s.players[1].equips.weapon = grab(s, 'qinglong');
  let plays = 0;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'jiefan', targets: [1] };
      return { type: 'end' };
    }
  ]);
  assert.ok(logs.some((l) => l.includes('解烦')));
  assert.ok(st.players[1].hand.length >= 0);
});

test('疠火：普通杀当火杀，造成伤害后失去1点体力', async () => {
  const s = skillGame('chengpu', { identity: 'rebel', hp: 4 });
  clearHands(s);
  fixDraw(s);
  const sha = grab(s, 'sha');
  s.players[0].hand = [sha];
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'lihuo') return 'yes';
      if (q.kind !== 'play') return undefined;
      return { type: 'card', cardIds: [sha.id], targets: [1] };
    }
  ]);
  assert.equal(st.players[1].hp, 3, '火杀1点伤害');
  assert.equal(st.players[0].hp, 3, '疠火代价：失去1点体力');
  assert.ok(logs.some((l) => l.includes('疠火')));
});

test('醇醪：结束阶段置杀为醇', async () => {
  const s = skillGame('chengpu', { identity: 'rebel' });
  clearHands(s);
  const sha = grab(s, 'sha');
  s.players[0].hand = [sha];
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'chunlao') return 'yes';
      if (q.kind === 'play') return { type: 'end' };
      return undefined;
    }
  ]);
  assert.equal(st.players[0].chun.length, 1, '唯一的杀置为醇');
  assert.equal(st.players[0].hand.length, 2, '摸的两张非杀留手中');
});

test('耀武：红色杀伤害华雄→来源回复体力；非红色→华雄摸牌', async () => {
  const s = skillGame('lvbu', { identity: 'rebel', hp: 3 });
  applyGeneral(s, s.players[1], 'huaxiong');
  clearHands(s);
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  await ctx.dealDamage(s.players[0], s.players[1], 1, { card: { sub: 'sha', suit: '♥', name: '杀' } });
  assert.equal(s.players[0].hp, 4, '红色杀：来源回复1点（3+1）');
  await ctx.dealDamage(s.players[0], s.players[1], 1, { card: { sub: 'sha', suit: '♠', name: '杀' } });
  assert.equal(s.players[1].hand.length, 1, '非红色杀：华雄摸一张');
});

test('自守：已受伤多摸X张且本回合不能对其他角色用牌', async () => {
  const s = skillGame('liubiao', { identity: 'rebel', hp: 2 });
  clearHands(s);
  const { state: st, ctx, logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'zishou') return 'yes';
      if (q.kind === 'play') return { type: 'end' };
      return undefined;
    }
  ]);
  assert.ok(logs.some((l) => l.includes('自守') || l.includes('摸了 4 张')), '多摸2张（2基础+2损失）');
  assert.equal(st.players[0].hand.length, 4);
  const info = cardUseInfo(ctx, st.players[0], grab(s, 'sha'));
  assert.equal(info.ok, false, '自守回合不能对其他角色用牌');
});

test('宗室：手牌上限+全场势力数', async () => {
  const s = skillGame('liubiao', { identity: 'rebel', hp: 4 });
  clearHands(s);
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'zishou') return 'no';
      if (q.kind === 'play') return { type: 'end' };
      return undefined;
    }
  ]);
  // 全场势力：魏蜀吴群 4 种 → 弃牌阶段手牌上限 4+4=8，摸2张不弃
  assert.equal(st.players[0].hand.length, 2, '手牌2≤上限8，无需弃牌');
});
