// 三国杀扩展包深度测试：火包/林包/山包技能 + 军争牌逐场景验证。
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral, hasSkill, distanceTo } from '../src/sanguosha/state.js';
import {
  createCtx, pinDian, judge, dyingProcess, requireResponse, askWuxie, askDiscardHand,
  gainHuashen, setHuashenActive, ABORT, GAME_OVER
} from '../src/sanguosha/events.js';
import { runTurn, resolveUse } from '../src/sanguosha/actions.js';
import { buildDeck, cardLabel } from '../src/sanguosha/cards.js';

const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];

function skillGame(generalId, opts = {}) {
  const state = createState({ seed: opts.seed ?? 20260909 });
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
  me.judgement = opts.judgement || [];
  if (opts.rigDraw) state.drawPile.push(...opts.rigDraw);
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
  const io = mkIo(state, handlers, logs);
  const ctx = createCtx(state, io);
  try {
    await runTurn(ctx, state.players[0]);
  } catch (e) {
    if (e !== ABORT && e !== GAME_OVER) throw e;
  }
  return { state, logs, ctx };
}

const clearHands = (s) => { for (const p of s.players) p.hand = []; };

// ---------- 军争牌 ----------

test('军争牌堆构成：酒×5 火攻×3 铁索×6 兵粮×3', () => {
  const deck = buildDeck();
  const count = (sub) => deck.filter((c) => c.sub === sub).length;
  assert.equal(count('jiu'), 5);
  assert.equal(count('huogong'), 3);
  assert.equal(count('tiesuo'), 6);
  assert.equal(count('bingliang'), 3);
  for (const e of ['hanbing', 'zhuque', 'guding', 'tengjia', 'baiyin']) assert.ok(count(e) >= 1, e);
});

test('酒：下一张杀伤害+1', async () => {
  const s = skillGame('zhangfei', { identity: 'rebel' });
  clearHands(s);
  const jiu = grab(s, 'jiu');
  const sha = grab(s, 'sha');
  s.players[0].hand = [jiu, sha];
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'card', cardIds: [jiu.id], targets: [] };
      if (plays === 2) return { type: 'card', cardIds: [sha.id], targets: [1] };
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, 2, '吕布 4-2=2（酒+杀）');
});

test('酒：每回合限一次', async () => {
  const s = skillGame('zhangfei', { identity: 'rebel' });
  clearHands(s);
  const jiu = grab(s, 'jiu');
  s.players[0].hand = [jiu];
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'card', cardIds: [jiu.id], targets: [] };
      if (plays === 2) return { type: 'card', cardIds: [jiu.id], targets: [] }; // 应被拒绝
      return { type: 'end' };
    }
  ]);
  assert.equal(st.turnFlags?.jiuUsed ?? st.players[0].turnFlags.jiuUsed, true);
  assert.equal(st.discardPile.filter((c) => c.sub === 'jiu').length, 1, '第二张酒未生效');
});

test('酒：濒死时可当桃自救', async () => {
  const s = skillGame('zhangfei', { identity: 'rebel', hp: 1 });
  clearHands(s);
  const jiu = grab(s, 'jiu');
  s.players[0].hand = [jiu];
  const ctx = createCtx(s, {
    log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => (q.kind === 'respond' && q.need === 'tao' ? q.options[0] : null)
  });
  await ctx.dealDamage(s.players[1], s.players[0], 1, {}); // source=乙 target=张飞
  assert.equal(s.players[0].hp, 1, '0+1=1（酒自救）');
  assert.ok(s.players[0].alive);
});

test('火攻：弃同花色手牌造成1点火焰伤害', async () => {
  const s = skillGame('zhouyu', { identity: 'rebel' });
  clearHands(s);
  const hg = grab(s, 'huogong');
  const redJunk = { ...grab(s, 'tao'), suit: '♥', rank: 5 };
  s.players[0].hand = [hg, redJunk];
  s.players[1].hand = [{ ...grab(s, 'sha'), suit: '♥', rank: 2 }];
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      return { type: 'card', cardIds: [hg.id], targets: [1] };
    },
    (q) => (q.kind === 'choice' && q.tag === 'huogong-discard' ? q.options[0].value : undefined)
  ]);
  assert.equal(st.players[1].hp, 3, '火攻造成1点伤害');
  assert.ok(logs.some((l) => l.includes('火攻')));
});

test('火攻：无同花色手牌则无伤害', async () => {
  const s = skillGame('zhouyu', { identity: 'rebel' });
  clearHands(s);
  const hg = grab(s, 'huogong');
  s.players[0].hand = [hg, grab(s, 'shan')]; // 闪是黑牌，目标展示红牌
  s.players[1].hand = [{ ...grab(s, 'tao'), suit: '♥', rank: 2 }];
  const { state: st } = await myTurn(s, [
    (q) => (q.kind !== 'play' ? undefined : { type: 'card', cardIds: [hg.id], targets: [1] })
  ]);
  assert.equal(st.players[1].hp, 4, '无同花色可弃，无伤害');
});

test('铁索连环：横置两角色，属性伤害传导后解除', async () => {
  const s = skillGame('zhaoyun', { identity: 'rebel' });
  clearHands(s);
  const ts = grab(s, 'tiesuo');
  s.players[0].hand = [ts];
  const { state: st, ctx } = await myTurn(s, [
    (q) => (q.kind !== 'play' ? undefined : { type: 'card', cardIds: [ts.id], targets: [1, 2] })
  ]);
  assert.equal(st.players[1].chained, true);
  assert.equal(st.players[2].chained, true);
  await ctx.dealDamage(null, st.players[1], 1, { nature: 'thunder' });
  assert.equal(st.players[2].hp, 2, '伤害传导至貂蝉（3-1）');
  assert.equal(st.players[1].chained, false, '受属性伤害后解除连环');
  assert.equal(st.players[2].chained, false);
});

test('铁索连环：普通伤害不传导', async () => {
  const s = skillGame('zhaoyun', { identity: 'rebel' });
  clearHands(s);
  const ts = grab(s, 'tiesuo');
  s.players[0].hand = [ts];
  const { state: st, ctx } = await myTurn(s, [
    (q) => (q.kind !== 'play' ? undefined : { type: 'card', cardIds: [ts.id], targets: [1, 2] })
  ]);
  await ctx.dealDamage(null, st.players[1], 1, {});
  assert.equal(st.players[2].hp, 3, '普通伤害不传导');
  assert.equal(st.players[1].chained, true, '连环状态保持');
});

test('重铸铁索：弃置并摸一张', async () => {
  const s = skillGame('zhaoyun', { identity: 'rebel' });
  clearHands(s);
  const ts = grab(s, 'tiesuo');
  s.players[0].hand = [ts];
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'chongzhu', cardIds: [ts.id] };
      return { type: 'end' };
    }
  ]);
  assert.ok(st.discardPile.some((c) => c.id === ts.id), '铁索进弃牌堆');
});

test('兵粮寸断：判定非♥跳过摸牌阶段', async () => {
  const s = skillGame('zhaoyun', { identity: 'rebel' });
  clearHands(s);
  s.players[0].judgement = [grab(s, 'bingliang')];
  s.drawPile.push({ ...grab(s, 'sha'), suit: '♠', rank: 5 }); // 判定牌：非♥
  const { logs } = await myTurn(s, []);
  assert.ok(logs.some((l) => l.includes('兵粮寸断')), '兵粮结算');
  assert.ok(logs.some((l) => l.includes('跳过摸牌')), '跳过摸牌阶段');
});

test('藤甲：普通杀无效、南蛮无效、火焰伤害+1', async () => {
  const s = skillGame('zhaoyun', { identity: 'rebel' });
  clearHands(s);
  const tengjia = grab(s, 'tengjia');
  s.players[1].equips.armor = tengjia;
  const { state: st, ctx } = await myTurn(s, []);
  st.players[0].isHuman = false; // 后续直调结算由 AI 自动应答
  // 普通杀
  const sha = grab(s, 'sha');
  s.players[0].hand = [sha];
  await resolveUse(ctx, st.players[0], { cardIds: [sha.id], targets: [1] });
  assert.equal(st.players[1].hp, 4, '普通杀被藤甲抵消');
  // 火攻 +1
  const hg = grab(s, 'huogong');
  s.players[0].hand = [hg, { ...grab(s, 'tao'), suit: '♥', rank: 6 }];
  s.players[1].hand = [{ ...grab(s, 'sha'), suit: '♥', rank: 3 }];
  await resolveUse(ctx, st.players[0], { cardIds: [hg.id], as: '火攻', targets: [1] });
  assert.equal(st.players[1].hp, 2, '火焰伤害1+藤甲1=2');
});

test('白银狮子：大于1的伤害减为1', async () => {
  const s = skillGame('zhaoyun', { identity: 'rebel' });
  clearHands(s);
  s.players[1].equips.armor = grab(s, 'baiyin');
  const { state: st, ctx } = await myTurn(s, []);
  await ctx.dealDamage(null, st.players[1], 3, {});
  assert.equal(st.players[1].hp, 3, '3点伤害减为1（4-1=3）');
});

test('古锭刀：目标无手牌时杀伤害+1', async () => {
  const s = skillGame('zhaoyun', { identity: 'rebel', equips: { weapon: { id: 'w-gd', sub: 'guding', name: '古锭刀', type: 'equip', equipType: 'weapon', range: 2, suit: '♠', rank: 1 } } });
  clearHands(s);
  const sha = grab(s, 'sha');
  s.players[0].hand = [sha];
  const { state: st, ctx } = await myTurn(s, [
    (q) => (q.kind !== 'play' ? undefined : { type: 'card', cardIds: [sha.id], targets: [1] })
  ]);
  assert.equal(st.players[1].hp, 2, '1+1=2');
});

test('朱雀羽扇：普通杀视为火杀（配合藤甲+1）', async () => {
  const s = skillGame('zhaoyun', { identity: 'rebel', equips: { weapon: { id: 'w-zq', sub: 'zhuque', name: '朱雀羽扇', type: 'equip', equipType: 'weapon', range: 4, suit: '♦', rank: 1 } } });
  clearHands(s);
  s.players[1].equips.armor = grab(s, 'tengjia');
  const sha = grab(s, 'sha');
  s.players[0].hand = [sha];
  const { state: st } = await myTurn(s, [
    (q) => (q.kind !== 'play' ? undefined : { type: 'card', cardIds: [sha.id], targets: [1] })
  ]);
  assert.equal(st.players[1].hp, 2, '火杀1+藤甲1=2');
});

test('寒冰剑：防止伤害改为弃置其两张牌', async () => {
  const s = skillGame('zhaoyun', { identity: 'rebel', equips: { weapon: { id: 'w-hb', sub: 'hanbing', name: '寒冰剑', type: 'equip', equipType: 'weapon', range: 2, suit: '♠', rank: 2 } } });
  clearHands(s);
  s.players[1].hand = [grab(s, 'tao'), grab(s, 'tao'), grab(s, 'tao')];
  const sha = grab(s, 'sha');
  s.players[0].hand = [sha];
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'hanbing') return 'yes';
      if (q.kind === 'choice' && q.tag === 'hanbing-zone') return 'hand';
      if (q.kind !== 'play') return undefined;
      return { type: 'card', cardIds: [sha.id], targets: [1] };
    }
  ]);
  assert.equal(st.players[1].hp, 4, '伤害被防止');
  assert.equal(st.players[1].hand.length, 1, '弃置两张手牌');
});

// ---------- 火包 ----------

test('驱虎：拼点赢→对手攻击范围内角色受1点伤害', async () => {
  const s = skillGame('xunyu', { identity: 'rebel', hp: 3 });
  clearHands(s);
  const big = { ...grab(s, 'tao'), rank: 13 };
  s.players[0].hand = [big];
  s.players[1].hand = [{ ...grab(s, 'sha'), rank: 9 }];
  let plays = 0;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'quhu', cardIds: [big.id], targets: [1] };
      return { type: 'end' };
    },
    (q) => (q.kind === 'targets' ? [2] : undefined)
  ]);
  assert.equal(st.players[2].hp, 2, '吕布对貂蝉造成1点伤害');
  assert.ok(logs.some((l) => l.includes('驱虎')));
});

test('驱虎：拼点没赢→对手对我造成1点伤害', async () => {
  const s = skillGame('xunyu', { identity: 'rebel', hp: 3 });
  clearHands(s);
  const small = { ...grab(s, 'tao'), rank: 2 };
  s.players[0].hand = [small];
  s.players[1].hand = [{ ...grab(s, 'sha'), rank: 13 }];
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'quhu', cardIds: [small.id], targets: [1] };
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[0].hp, 2, '荀彧受1点伤害');
});

test('节命：受伤后令角色摸X张（X=其体力上限至多5）', async () => {
  const s = skillGame('xunyu', { identity: 'rebel', hp: 3 });
  clearHands(s);
  const ctx = createCtx(s, {
    log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => {
      if (q.kind === 'choice' && q.tag === 'jiemin') return 'yes';
      if (q.kind === 'targets') return [0];
      return null;
    }
  });
  await ctx.dealDamage(s.players[1], s.players[0], 1, {});
  assert.equal(s.players[0].hand.length, 3, 'X=体力上限3，摸3张');
});

test('八阵：无防具视为八卦阵，红判定视为打出闪', async () => {
  const s = skillGame('zhaoyun', { identity: 'rebel' });
  clearHands(s);
  applyGeneral(s, s.players[1], 'wolong'); // 乙改为卧龙诸葛
  s.drawPile.push({ ...grab(s, 'sha'), suit: '♥', rank: 4 }); // 八卦判定：红（垫在摸牌之下）
  s.drawPile.push(grab(s, 'shan'), grab(s, 'shan')); // 本回合摸到的两张
  const sha = grab(s, 'sha');
  s.players[0].hand = [sha];
  const { state: st } = await myTurn(s, [
    (q) => (q.kind !== 'play' ? undefined : { type: 'card', cardIds: [sha.id], targets: [1] })
  ]);
  assert.equal(st.players[1].hp, 3, '八卦阵生效闪避（卧龙3体力无伤）');
  assert.equal(st.players[1].equips.armor, null, '并未实际装备防具');
});

test('火计：红色手牌当火攻使用', async () => {
  const s = skillGame('wolong', { identity: 'rebel' });
  clearHands(s);
  s.drawPile.push(grab(s, 'shan'), grab(s, 'shan')); // 摸牌固定
  const redJunk = { ...grab(s, 'shan'), suit: '♦', rank: 6 };
  const redKeep = { ...grab(s, 'tao'), suit: '♦', rank: 5 };
  s.players[0].hand = [redJunk, redKeep];
  s.players[1].hand = [{ ...grab(s, 'sha'), suit: '♦', rank: 2 }];
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'huoji', cardIds: [redJunk.id], targets: [1] };
      return { type: 'end' };
    },
    (q) => (q.kind === 'choice' && q.tag === 'huogong-discard' ? q.options[0].value : undefined)
  ]);
  assert.equal(st.players[1].hp, 3, '火计造成1点火焰伤害');
});

test('看破：黑色手牌当无懈可击抵消锦囊', async () => {
  const s = skillGame('wolong', { identity: 'rebel' });
  clearHands(s);
  const blackJunk = { ...grab(s, 'shan'), suit: '♣', rank: 6 };
  s.players[0].hand = [blackJunk];
  const juedou = grab(s, 'juedou');
  // 目标=貂蝉、使用者=吕布：无懈询问遍历吕布之外的角色（含我）
  const nullified = await askWuxieFlow(s, juedou, s.players[2], s.players[1], blackJunk);
  assert.equal(nullified, true, '看破转化无懈抵消');
});

// 直接驱动 askWuxie（带脚本化应答）
async function askWuxieFlow(s, trickCard, target, user, blackJunk) {
  const ctx = createCtx(s, {
    log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => (q.kind === 'wuxie' ? q.options.find((o) => o.via === '看破') : null)
  });
  return ctx.askWuxie(trickCard, target, user);
}

test('双雄：判定红色后红手牌当决斗', async () => {
  const s = skillGame('yanliang', { identity: 'rebel' });
  clearHands(s);
  const redJunk = { ...grab(s, 'shan'), suit: '♦', rank: 6 };
  s.players[0].hand = [redJunk];
  s.drawPile.push({ ...grab(s, 'sha'), suit: '♥', rank: 3 }); // 双雄判定：红
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'shuangxiong', cardIds: [redJunk.id], targets: [1] };
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, 3, '决斗命中（吕布无杀）');
});

test('猛进：杀被闪抵消后弃置其一张牌', async () => {
  const s = skillGame('pangde', { identity: 'rebel' });
  clearHands(s);
  s.players[1].hand = [grab(s, 'shan'), grab(s, 'tao')];
  const sha = grab(s, 'sha');
  s.players[0].hand = [sha];
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'mengjin') return 'yes';
      if (q.kind !== 'play') return undefined;
      return { type: 'card', cardIds: [sha.id], targets: [1] };
    }
  ]);
  assert.equal(st.players[1].hp, 4, '杀被闪抵消');
  assert.equal(st.players[1].hand.length, 0, '猛进弃置其牌（闪+桃各1，弃1剩... ');
  assert.ok(logs.some((l) => l.includes('猛进')));
});

test('连环：梅花手牌当铁索连环使用', async () => {
  const s = skillGame('pangtong', { identity: 'rebel' });
  clearHands(s);
  const club = { ...grab(s, 'sha'), suit: '♣', rank: 6 };
  s.players[0].hand = [club];
  const { state: st } = await myTurn(s, [
    (q) => (q.kind !== 'play' ? undefined : { type: 'skill', skill: 'lianhuan', cardIds: [club.id], targets: [1] })
  ]);
  assert.equal(st.players[1].chained, true, '梅花转铁索横置吕布');
});

// ---------- 林包 ----------

test('断粮：黑色基本牌当兵粮寸断（距离2内）', async () => {
  const s = skillGame('xuhuang', { identity: 'rebel' });
  clearHands(s);
  const blackShan = { ...grab(s, 'shan'), suit: '♣', rank: 6 }; // 覆写为黑桃（闪本身全红）
  s.players[0].hand = [blackShan];
  const { state: st } = await myTurn(s, [
    (q) => (q.kind !== 'play' ? undefined : { type: 'skill', skill: 'duanliang', cardIds: [blackShan.id], targets: [2] })
  ]);
  assert.equal(st.players[2].judgement.some((c) => c.sub === 'bingliang'), true, '距离2的貂蝉被贴兵粮');
});

test('巨象：南蛮无效且获得该南蛮', async () => {
  const s = skillGame('zhaoyun', { identity: 'rebel' });
  clearHands(s);
  applyGeneral(s, s.players[1], 'zhurong'); // 乙改为祝融
  const nanman = grab(s, 'nanman');
  s.players[0].hand = [nanman];
  const { state: st } = await myTurn(s, [
    (q) => (q.kind !== 'play' ? undefined : { type: 'card', cardIds: [nanman.id], targets: [] })
  ]);
  assert.equal(st.players[1].hp, 4, '祝融在南蛮下无伤');
  assert.ok(st.players[1].hand.some((c) => c.sub === 'nanman'), '祝融获得南蛮入侵');
});

test('烈刃：杀造成伤害后拼点赢获得其一张牌', async () => {
  const s = skillGame('zhurong', { identity: 'rebel' });
  clearHands(s);
  const big = { ...grab(s, 'tao'), rank: 13 };
  const sha = grab(s, 'sha');
  s.players[0].hand = [big, sha];
  s.drawPile.push(grab(s, 'shan'), grab(s, 'shan')); // 摸牌固定
  s.players[1].hand = [{ ...grab(s, 'tao'), rank: 2 }, { ...grab(s, 'tao'), suit: '♦', rank: 3 }]; // 无闪，两张牌一张拼点一张被夺
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind === 'respond' && q.need === 'pindian') return q.options[0];
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'card', cardIds: [sha.id], targets: [1] };
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, 3, '杀造成1点伤害');
  assert.equal(st.players[1].hand.length, 0, '烈刃拼点赢获得其手牌');
  assert.ok(st.players[0].hand.some((c) => c.sub === 'tao'), '获得对方的桃');
});

test('英魂：摸1弃X模式（X=已损失体力值）', async () => {
  const s = skillGame('sunjian', { identity: 'rebel', hp: 2 });
  clearHands(s);
  s.players[1].hand = [grab(s, 'tao'), grab(s, 'shan')];
  let plays = 0;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'yinghun') return 'discard';
      if (q.kind === 'targets') return [1];
      if (q.kind === 'cards') return undefined; // 目标 AI 自动弃
      if (q.kind !== 'play') return undefined;
      plays += 1;
      return { type: 'end' };
    }
  ]);
  assert.ok(logs.some((l) => l.includes('英魂')));
  assert.equal(st.players[1].hand.length, 1, '摸1弃2（X=2）：2+1-2=1');
});

test('酒池：黑桃手牌当酒，杀伤害+1', async () => {
  const s = skillGame('dongzhuo', { identity: 'rebel' });
  clearHands(s);
  const spadeShan = { ...grab(s, 'shan'), suit: '♠', rank: 6 }; // 覆写黑桃
  const sha = grab(s, 'sha');
  s.players[0].hand = [spadeShan, sha];
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'jiuchi', cardIds: [spadeShan.id] };
      if (plays === 2) return { type: 'card', cardIds: [sha.id], targets: [1] };
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, 2, '酒+杀=2点伤害');
});

test('肉林：对女性角色的杀需两张闪', async () => {
  const s = skillGame('dongzhuo', { identity: 'rebel', equips: { weapon: { id: 'w-ql', sub: 'qilin', name: '麒麟弓', type: 'equip', equipType: 'weapon', range: 5, suit: '♥', rank: 5 } } });
  clearHands(s);
  const sha = grab(s, 'sha');
  s.players[0].hand = [sha];
  s.players[2].hand = [grab(s, 'shan')]; // 貂蝉只有一张闪
  const { state: st } = await myTurn(s, [
    (q) => (q.kind !== 'play' ? undefined : { type: 'card', cardIds: [sha.id], targets: [2] })
  ]);
  assert.equal(st.players[2].hp, 2, '一张闪不够，肉林需两闪（3-1=2）');
});

test('崩坏：回合结束时体力不是全场最高则失去体力', async () => {
  const s = skillGame('dongzhuo', { identity: 'rebel', hp: 3 });
  clearHands(s);
  const { state: st, logs } = await myTurn(s, [
    (q) => (q.kind === 'choice' && q.tag === 'benghuai' ? 'hp' : undefined),
    (q) => (q.kind !== 'play' ? undefined : { type: 'end' })
  ]);
  assert.equal(st.players[0].hp, 2, '体力3→失去1→2（他人4更高）');
  assert.ok(logs.some((l) => l.includes('崩坏')));
});

test('悲歌：受伤者判定♠→伤害来源翻面', async () => {
  const s = skillGame('caiwenji', { identity: 'rebel' });
  clearHands(s);
  const junk = grab(s, 'tao');
  s.players[0].hand = [junk];
  const sha = grab(s, 'sha');
  s.players[1].hand = [sha];
  s.drawPile.push({ ...grab(s, 'tao'), suit: '♠', rank: 6 }); // 悲歌判定：♠
  const ctx = createCtx(s, {
    log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => {
      if (q.kind === 'choice' && q.tag === 'bege') return 'yes';
      if (q.kind === 'cards') return [junk.id];
      return null;
    }
  });
  await ctx.dealDamage(s.players[1], s.players[2], 1, { card: sha }); // 吕布杀貂蝉
  assert.equal(s.players[1].faceDown, true, '悲歌♠：吕布翻面');
});

test('断肠：杀死蔡文姬的角色失去所有技能', async () => {
  const s = skillGame('lvbu', { identity: 'rebel' });
  clearHands(s);
  applyGeneral(s, s.players[2], 'caiwenji');
  s.players[2].hp = 1;
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  assert.equal(hasSkill(s.players[1], 'wushuang'), true);
  await ctx.dealDamage(s.players[1], s.players[2], 1, { card: { sub: 'sha' } });
  assert.equal(s.players[2].alive, false);
  assert.equal(hasSkill(s.players[1], 'wushuang'), false, '断肠后吕布失去无双');
});

// ---------- 山包 ----------

test('享乐：使用者弃基本牌后杀才生效', async () => {
  const s = skillGame('zhaoyun', { identity: 'rebel' });
  clearHands(s);
  applyGeneral(s, s.players[1], 'liushan');
  const sha = grab(s, 'sha');
  const tao = grab(s, 'tao');
  s.players[0].hand = [sha, tao];
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'xiangle') return 'yes';
      if (q.kind !== 'play') return undefined;
      return { type: 'card', cardIds: [sha.id], targets: [1] };
    }
  ]);
  assert.equal(st.players[1].hp, 2, '弃基本牌后杀生效（3-1）');
  assert.equal(st.players[0].hand.length, 2, '出杀+弃桃后剩摸牌2张');
});

test('享乐：无基本牌可弃则杀无效', async () => {
  const s = skillGame('zhaoyun', { identity: 'rebel' });
  clearHands(s);
  applyGeneral(s, s.players[1], 'liushan');
  const sha = grab(s, 'sha');
  const shan = grab(s, 'shan');
  s.players[0].hand = [sha, shan]; // 闪是基本牌？闪属于基本牌——换装牌
  s.players[0].hand = [sha, { ...grab(s, 'tiesuo') }]; // 铁索是锦囊
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'xiangle') return 'no';
      if (q.kind !== 'play') return undefined;
      return { type: 'card', cardIds: [sha.id], targets: [1] };
    }
  ]);
  assert.equal(st.players[1].hp, 3, '无基本牌可弃，杀无效（刘禅满血）');
});

test('放权：跳过出牌阶段，回合结束令他人获得额外回合', async () => {
  const s = skillGame('liushan', { identity: 'rebel' });
  clearHands(s);
  const junk = grab(s, 'shan');
  s.players[0].hand = [junk];
  const { logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'fangquan') return 'yes';
      if (q.kind === 'choice' && q.tag === 'fangquan-give') return 'yes';
      if (q.kind === 'cards') return [junk.id];
      if (q.kind === 'targets') return [1];
      return undefined;
    }
  ]);
  assert.ok(logs.some((l) => l.includes('放权')));
  assert.ok(logs.some((l) => l.includes('获得一个额外回合')));
});

test('若愚：主公刘禅濒死时体力上限+1并回复1点', async () => {
  const s = skillGame('liushan', { identity: 'lord', hp: 1 });
  clearHands(s);
  assert.equal(s.players[0].maxHp, 4, '主公+1上限');
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  await ctx.dealDamage(s.players[1], s.players[0], 1, {});
  assert.equal(s.players[0].maxHp, 5, '濒死触发若愚：4+1');
  assert.equal(s.players[0].hp, 1, '回复1点体力');
  assert.ok(s.players[0].alive);
});

test('巧变：弃牌跳过摸牌并获得至多两人各一张手牌', async () => {
  const s = skillGame('zhanghe', { identity: 'rebel' });
  clearHands(s);
  const junk = grab(s, 'tao');
  s.players[0].hand = [junk];
  s.players[1].hand = [grab(s, 'shan')];
  s.players[2].hand = [grab(s, 'tao')];
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'qiaobian-摸牌') return 'yes';
      if (q.kind === 'cards') return [junk.id];
      if (q.kind === 'targets') return [1, 2];
      return undefined;
    }
  ]);
  assert.ok(logs.some((l) => l.includes('巧变')));
  assert.equal(st.players[0].hand.length, 2, '弃1得2');
});

test('屯田：回合外弃牌判定红色置为田，距离-X', async () => {
  const s = skillGame('dengai', { identity: 'rebel' });
  clearHands(s);
  const junk = grab(s, 'tao');
  s.players[0].hand = [junk];
  s.turnSeat = 1; // 回合外
  const ctx = createCtx(s, {
    log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => (q.kind === 'choice' && q.tag === 'tuntian' ? 'yes' : null)
  });
  s.drawPile.push({ ...grab(s, 'sha'), suit: '♥', rank: 4 }); // 判定：红
  await askDiscardHand(ctx, s.players[0], 1);
  assert.equal(s.players[0].fields.length, 1, '田+1');
  const d0 = distanceTo(s, 0, 4);
  assert.equal(d0, 3, '基础距离4（对座）-1田=3');
});

test('凿险：田≥3准备阶段觉醒获得急袭；急袭当顺手牵羊', async () => {
  const s = skillGame('dengai', { identity: 'rebel' });
  clearHands(s);
  s.players[0].fields = [grab(s, 'tao'), grab(s, 'sha'), grab(s, 'shan')];
  s.players[1].hand = [grab(s, 'tao')];
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      return { type: 'skill', skill: 'jixi', targets: [1] };
    }
  ]);
  assert.ok(logs.some((l) => l.includes('凿险') && l.includes('觉醒')));
  assert.ok(hasSkill(st.players[0], 'jixi'), '觉醒获得急袭');
  assert.equal(st.players[1].hand.length, 0, '急袭顺走吕布手牌');
  assert.equal(st.players[0].hand.length, 3, '摸2张+获得顺来的1张');
});

test('直谏：装备牌置于他人装备区并摸一张', async () => {
  const s = skillGame('zhangzhao', { identity: 'rebel' });
  clearHands(s);
  s.drawPile.push(grab(s, 'shan'), grab(s, 'shan')); // 摸牌固定
  const weapon = grab(s, 'qinglong');
  const junk = grab(s, 'tao');
  s.players[0].hand = [weapon, junk];
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'zhijian', cardIds: [weapon.id], targets: [1] };
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].equips.weapon?.sub, 'qinglong', '装备置于吕布装备区');
  assert.equal(st.players[0].hand.length, 4, '2初始+2摸-1给装备+1直谏摸=4');
});

test('固政：他人弃牌阶段结束后返还一张并获得其余', async () => {
  const s = skillGame('zhangzhao', { identity: 'rebel' });
  clearHands(s);
  s.players[1].hp = 2;
  s.players[1].hand = [grab(s, 'tao'), grab(s, 'shan'), grab(s, 'sha'), grab(s, 'shan')];
  // 吕布（AI）弃牌阶段弃 2 张
  const { state: st, logs } = await theirTurnZ(s, 1, [
    (q) => (q.kind === 'choice' && q.tag === 'guzheng' ? 'yes' : undefined)
  ]);
  assert.ok(logs.some((l) => l.includes('固政')));
  assert.equal(st.players[0].hand.length, 1, '我获得其余弃牌（2-1=1）');
});

// 辅助：跑某 AI 的回合（张昭&张纮作为旁观者应答）
async function theirTurnZ(state, seat, handlers) {
  const logs = [];
  const io = mkIo(state, handlers, logs);
  const ctx = createCtx(state, io);
  try {
    await runTurn(ctx, state.players[seat]);
  } catch (e) {
    if (e !== ABORT && e !== GAME_OVER) throw e;
  }
  return { state, logs, ctx };
}

test('志继：结束阶段无手牌觉醒获得观星', async () => {
  const s = skillGame('jiangwei', { identity: 'rebel', hp: 3 });
  clearHands(s);
  // 摸到的两张为 杀+决斗，全部打出后手牌为空
  s.drawPile.push(grab(s, 'juedou'), grab(s, 'sha'));
  let plays = 0;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'ziji') return 'draw';
      if (q.kind !== 'play') return undefined;
      plays += 1;
      const card = ['sha', 'juedou'].map((sub) => q.hand.find((c) => c.sub === sub)).find(Boolean);
      if (card && q.hand.some((c) => c.sub === 'sha' || c.sub === 'juedou')) {
        return { type: 'card', cardIds: [card.id], targets: [1] };
      }
      return { type: 'end' };
    }
  ]);
  assert.ok(hasSkill(st.players[0], 'guanxing'), '觉醒获得观星');
  assert.ok(logs.some((l) => l.includes('志继')));
  assert.equal(st.players[0].hand.length, 2, '志继摸两张牌');
});

test('魂姿：准备阶段体力值1觉醒获得英姿英魂', async () => {
  const s = skillGame('sunce', { identity: 'rebel', hp: 1 });
  clearHands(s);
  const { state: st, logs } = await myTurn(s, [
    (q) => (q.kind !== 'play' ? undefined : { type: 'end' })
  ]);
  assert.ok(hasSkill(st.players[0], 'yingzi'), '获得英姿');
  assert.ok(hasSkill(st.players[0], 'yinghun'), '获得英魂');
  assert.ok(logs.some((l) => l.includes('魂姿') && l.includes('觉醒')));
});

test('制霸：吴角色拼点没赢→主公孙策获得拼点牌', async () => {
  const s = skillGame('sunquan', { identity: 'loyal' });
  clearHands(s);
  applyGeneral(s, s.players[1], 'sunce');
  s.players[1].identity = 'lord';
  const big = { ...grab(s, 'tao'), rank: 3 };
  s.players[0].hand = [big];
  s.players[1].hand = [{ ...grab(s, 'sha'), rank: 13 }];
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'zhiba', cardIds: [big.id] };
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hand.length, 2, '原牌已入拼点，获回两张拼点牌');
});

test('制霸：吴角色拼点赢→视为对孙策使用决斗', async () => {
  const s = skillGame('sunquan', { identity: 'loyal' });
  clearHands(s);
  applyGeneral(s, s.players[1], 'sunce');
  s.players[1].identity = 'lord';
  const big = { ...grab(s, 'tao'), rank: 13 };
  s.players[0].hand = [big];
  s.players[1].hand = [{ ...grab(s, 'sha'), rank: 3 }];
  let plays = 0;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'zhiba', cardIds: [big.id] };
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, 3, '决斗命中（孙策无杀响应）');
  assert.ok(logs.some((l) => l.includes('制霸')));
});

test('化身：获得化身技能生效（hasSkill）', () => {
  const s = skillGame('zuoci', { identity: 'rebel' });
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  gainHuashen(ctx, s.players[0], 2);
  assert.equal(s.players[0].huashenPool.length, 2);
  const pick = s.players[0].huashenPool[0];
  setHuashenActive(ctx, s.players[0], pick);
  assert.ok(s.players[0].huashenActive, '化身已亮出');
  // 化身技能视为拥有：亮出的武将首个技能可用
  const g = s.players[0].huashenActive;
  assert.ok(g.skillId, '化身技能ID存在');
});

test('新生：受伤后获得新的化身牌', async () => {
  const s = skillGame('zuoci', { identity: 'rebel' });
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  gainHuashen(ctx, s.players[0], 1);
  const before = s.players[0].huashenPool.length;
  await ctx.dealDamage(s.players[1], s.players[0], 1, {});
  assert.equal(s.players[0].huashenPool.length, before + 1, '新生：每受1点伤害获得一张化身牌');
});
