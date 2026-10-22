// 三国杀全技能场景测试：逐技能驱动真实回合流程，覆盖主动技/阶段技/触发技/主公技/武器与技能组合。
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral, lordPlayer } from '../src/sanguosha/state.js';
import { createCtx, ABORT, GAME_OVER, dyingProcess, pinDian, judge, requireResponse } from '../src/sanguosha/events.js';
import { runTurn, resolveUse, buildPlayQuestion } from '../src/sanguosha/actions.js';
import { checkLianying } from '../src/sanguosha/skills.js';
import { cardUseInfo } from '../src/sanguosha/moves.js';
import { aiAnswer } from '../src/sanguosha/ai.js';

// ---------- 场景构建 ----------

// 其他玩家固定阵容：1吕布(男) 2貂蝉(女) 3张飞(蜀男) 4曹操(魏男) 5甘宁(吴男) 6郭嘉(魏男) 7关羽(蜀男)
const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];

function skillGame(generalId, opts = {}) {
  const state = createState({ seed: opts.seed ?? 20260101 });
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
  // 重排身份：除我以外 2 忠 4 反 1 内（我 lord 时）
  if (me.identity === 'lord') {
    const rest = state.players.slice(1);
    ['loyal', 'loyal', 'rebel', 'rebel', 'rebel', 'rebel', 'spy'].forEach((id, i) => { rest[i].identity = id; });
  }
  if (opts.hp != null) me.hp = opts.hp;
  me.hand = opts.hand || [];
  Object.assign(me.equips, opts.equips || {});
  me.judgement = opts.judgement || [];
  if (opts.theirHands) {
    for (const [seat, cards] of Object.entries(opts.theirHands)) state.players[seat].hand = cards;
  }
  if (opts.rigDraw) state.drawPile.push(...opts.rigDraw);
  state.phase = 'running';
  state.redealLeft = 1;
  return state;
}

// 从牌堆里精确取牌（测试预置手牌/装备用）
function grab(state, sub, suit) {
  const i = state.drawPile.findIndex((c) => c.sub === sub && (!suit || c.suit === suit));
  assert.ok(i >= 0, `牌堆里找不到 ${suit || ''}${sub}`);
  return state.drawPile.splice(i, 1)[0];
}

function scriptedIo(handlers, logs) {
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

// 跑我（座0）的一个回合
async function myTurn(state, handlers) {
  const logs = [];
  const io = scriptedIo(handlers, logs);
  const ctx = createCtx(state, io);
  try {
    await runTurn(ctx, state.players[0]);
  } catch (e) {
    if (e !== ABORT && e !== GAME_OVER) throw e;
  }
  return { state, logs, ctx };
}

// 跑某个 AI 的回合
async function theirTurn(state, seat, handlers) {
  const logs = [];
  const io = scriptedIo(handlers, logs);
  const ctx = createCtx(state, io);
  try {
    await runTurn(ctx, state.players[seat]);
  } catch (e) {
    if (e !== ABORT && e !== GAME_OVER) throw e;
  }
  return { state, logs, ctx };
}

// 出牌阶段：第一次问用 build，之后全部结束出牌
function playOnce(build) {
  let used = false;
  return (q) => {
    if (q.kind !== 'play') return undefined;
    if (used) return { type: 'end' };
    used = true;
    return build(q);
  };
}

const handIds = (q, sub, n) => q.hand.filter((c) => c.sub === sub).slice(0, n).map((c) => c.id);

// ---------- 主动技 ----------

test('制衡：弃2摸2且每回合一次', async () => {
  const s = skillGame('sunquan', { identity: 'rebel' });
  s.players[0].hand = [grab(s, 'sha'), grab(s, 'shan')];
  let played = false;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; return { type: 'skill', skill: 'zhiheng', cardIds: handIds(q, 'sha', 1).concat(handIds(q, 'shan', 1)) }; }
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[0].hand.length, 4); // 2+摸2-弃2+摸2
  assert.equal(st.players[0].turnFlags.zhiheng, true);
  assert.ok(logs.some((l) => l.includes('制衡')));
});

test('苦肉：失去1体力摸2', async () => {
  const s = skillGame('huanggai', { identity: 'rebel', hp: 4 });
  let played = false;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; return { type: 'skill', skill: 'kurou' }; }
      assert.equal(q.hand.length, 4, '出牌阶段技能结算后手牌数');
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[0].hp, 3);
  assert.equal(st.players[0].hand.length, st.players[0].hp, '弃牌后手牌不超过体力'); // 摸2 + 苦肉2
});

test('仁德：给出≥2张自己回复1点', async () => {
  const s = skillGame('liubei', { identity: 'rebel', hp: 3 });
  s.players[0].hand = [grab(s, 'sha'), grab(s, 'shan'), grab(s, 'tao')];
  s.players[1].hand = [];
  let played = false;
  const { state: st } = await myTurn(s, [
    (q) => (q.kind === 'target' ? 1 : undefined),
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) {
        played = true;
        return { type: 'skill', skill: 'rende', cardIds: handIds(q, 'sha', 1).concat(handIds(q, 'shan', 1)), targets: [1] };
      }
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hand.length, 2);
  assert.equal(st.players[0].hp, 4); // 3 + 1
  assert.equal(st.players[0].hand.length, 3); // 初始3 + 摸2 - 给2
});

test('青囊：弃1令受伤角色回复1', async () => {
  const s = skillGame('huatuo', { identity: 'rebel' });
  s.players[0].hand = [grab(s, 'sha'), grab(s, 'shan')];
  s.players[1].hp = 3;
  let played = false;
  const { state: st } = await myTurn(s, [
    (q) => (q.kind === 'target' ? 1 : undefined),
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; return { type: 'skill', skill: 'qingnang', cardIds: handIds(q, 'sha', 1), targets: [1] }; }
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, 4);
  assert.equal(st.players[0].hand.length, 3); // 初始2 + 摸2 - 弃1
  assert.equal(st.players[0].turnFlags.qingnang, true);
});

test('结姻：弃2与受伤男性各回复1', async () => {
  const s = skillGame('sunshangxiang', { identity: 'rebel', hp: 2 });
  s.players[0].hand = [grab(s, 'sha'), grab(s, 'shan'), grab(s, 'tao')];
  s.players[1].hp = 3; // 吕布受伤男性
  let played = false;
  const { state: st } = await myTurn(s, [
    (q) => (q.kind === 'target' ? 1 : undefined),
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; return { type: 'skill', skill: 'jieyin', cardIds: handIds(q, 'sha', 1).concat(handIds(q, 'shan', 1)), targets: [1] }; }
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[0].hp, 3); // 2+1 回满（上限3）
  assert.equal(st.players[1].hp, 4);
});

test('反间：目标抽牌且花色不同时受1点伤害（周瑜英姿）', async () => {
  const s = skillGame('zhouyu', { identity: 'rebel' });
  s.players[0].hand = [grab(s, 'sha', '♠'), grab(s, 'shan', '♦')];
  const lvbuHp = s.players[1].hp;
  let played = false;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; return { type: 'skill', skill: 'fanjian', targets: [1] }; }
      assert.equal(q.hand.length, 4, '出牌阶段技能结算后手牌数');
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hand.length, 1); // 抽走1张
  assert.equal(st.players[0].hand.length, st.players[0].hp, '弃牌后手牌不超过体力'); // 初始2 + 英姿摸3 - 被抽1
  const damaged = st.players[1].hp === lvbuHp - 1;
  const guessed = st.players[1].hp === lvbuHp;
  assert.ok(damaged || guessed); // 随机花色，两种结果都合法
});

test('离间：令两名男性决斗', async () => {
  const s = skillGame('diaochan', { identity: 'rebel' });
  s.players[1].hand = []; // 吕布无杀
  s.players[3].hand = []; // 曹操无杀
  const hp1 = s.players[1].hp;
  let played = false;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; return { type: 'skill', skill: 'lijian', cardIds: handIds(q, 'sha', 1), targets: [1, 3] }; }
      return { type: 'end' };
    }
  ]);
  assert.ok(st.players[1].hp === hp1 - 1 || st.players[3].hp < 4);
});

test('武圣：红色牌当杀造成伤害', async () => {
  const s = skillGame('guanyu', { identity: 'rebel' });
  s.players[0].hand = [grab(s, 'tao')];
  s.players[1].hand = [];
  const hp1 = s.players[1].hp;
  let played = false;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) {
        played = true;
        const tao = q.hand.find((c) => c.sub === 'tao');
        return { type: 'skill', skill: 'wusheng', cardIds: [tao.id], targets: [1] };
      }
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, hp1 - 1);
});

test('龙胆：闪当杀造成伤害', async () => {
  const s = skillGame('zhaoyun', { identity: 'rebel' });
  s.players[0].hand = [grab(s, 'shan')];
  s.players[1].hand = [];
  const hp1 = s.players[1].hp;
  let played = false;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) {
        played = true;
        const shan = q.hand.find((c) => c.sub === 'shan');
        return { type: 'skill', skill: 'longdan', cardIds: [shan.id], targets: [1] };
      }
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, hp1 - 1);
});

test('奇袭：黑色牌当过河拆桥', async () => {
  const s = skillGame('ganning', { identity: 'rebel' });
  s.players[0].hand = [grab(s, 'sha', '♠')];
  s.players[1].hand = [grab(s, 'shan')];
  let played = false;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) {
        played = true;
        const sha = q.hand.find((c) => c.sub === 'sha');
        return { type: 'skill', skill: 'qixi', cardIds: [sha.id], targets: [1] };
      }
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hand.length, 0);
  assert.equal(st.discardPile.some((c) => c.sub === 'shan'), true);
});

test('国色：红色牌当乐不思蜀', async () => {
  const s = skillGame('daqiao', { identity: 'rebel' });
  s.players[0].hand = [grab(s, 'tao')];
  let played = false;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) {
        played = true;
        const tao = q.hand.find((c) => c.sub === 'tao');
        return { type: 'skill', skill: 'guose', cardIds: [tao.id], targets: [1] };
      }
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].judgement.length, 1);
  assert.equal(st.players[1].judgement[0].sub, 'lebusishu');
});

// ---------- 阶段技 ----------

test('观星：重排牌堆顶，先摸到自己放的牌', async () => {
  const s = skillGame('zhugeliang', { identity: 'rebel' });
  const tao = grab(s, 'tao');
  s.drawPile.push(grab(s, 'sha'), grab(s, 'shan'), grab(s, 'juedou'), tao);
  let ordered = false;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'guanxing') return undefined;
      ordered = true;
      // 把桃放牌堆顶第一位
      const rest = q.cards.filter((c) => c.sub !== 'tao').map((c) => c.id);
      return { top: [tao.id, ...rest], bottom: [] };
    },
    (q) => (q.kind === 'play' ? { type: 'end' } : undefined)
  ]);
  assert.equal(ordered, true);
  assert.equal(st.players[0].hand.some((c) => c.sub === 'tao'), true); // 摸牌阶段第一个摸到桃
});

test('洛神：黑色判定获得牌并停止于红色', async () => {
  const s = skillGame('zhenji', { identity: 'rebel' });
  s.drawPile.push(grab(s, 'sha', '♠'), grab(s, 'tao')); // 先黑（成功）后红（停止）
  let asks = 0;
  const { state: st, logs } = await myTurn(s, [
    (q) => (q.kind === 'choice' && q.tag === 'luoshen' ? (asks++ < 3 ? 'yes' : 'no') : undefined),
    (q) => (q.kind === 'play' ? { type: 'end' } : undefined)
  ]);
  assert.ok(st.players[0].hand.some((c) => c.sub === 'sha'));
  assert.ok(logs.some((l) => l.includes('洛神')));
});

test('突袭：摸牌阶段改为取两名角色各1张手牌', async () => {
  const s = skillGame('zhangliao', { identity: 'rebel' });
  s.players[1].hand = [grab(s, 'shan')];
  s.players[3].hand = [grab(s, 'tao')];
  const { state: st } = await myTurn(s, [
    (q) => (q.kind === 'targets' ? [1, 3] : undefined),
    (q) => (q.kind === 'play' ? { type: 'end' } : undefined)
  ]);
  assert.equal(st.players[0].hand.length, 2); // 摸牌被替代
  assert.equal(st.players[1].hand.length, 0);
  assert.equal(st.players[3].hand.length, 0);
});

test('裸衣：少摸1且本回合杀伤害+1', async () => {
  const s = skillGame('xuchu', { identity: 'rebel' });
  s.players[0].hand = [grab(s, 'sha')];
  s.players[1].hand = [];
  const hp1 = s.players[1].hp;
  const { state: st } = await myTurn(s, [
    (q) => (q.kind === 'choice' && q.tag === 'luoyi' ? 'yes' : undefined),
    (q) => {
      if (q.kind !== 'play') return undefined;
      const sha = q.hand.find((c) => c.sub === 'sha');
      if (sha) return { type: 'card', cardIds: [sha.id], targets: [1] };
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, hp1 - 2);
  assert.equal(st.players[0].hand.length, 1); // 摸1 - 杀1 = 0? 摸牌1张 + 初始1 - 用1 = 1
});

test('英姿：摸牌阶段摸3张', async () => {
  const s = skillGame('zhouyu', { identity: 'rebel' });
  const { state: st } = await myTurn(s, [
    (q) => (q.kind === 'play' ? { type: 'end' } : undefined)
  ]);
  assert.equal(st.players[0].hand.length, 3);
});

test('闭月：结束阶段摸1张', async () => {
  const s = skillGame('diaochan', { identity: 'rebel', hp: 9 });
  s.players[0].maxHp = 9;
  const { state: st } = await myTurn(s, [
    (q) => (q.kind === 'play' ? { type: 'end' } : undefined)
  ]);
  assert.equal(st.players[0].hand.length, 3); // 摸2 + 闭月1
});

test('克己：本回合无伤害则跳过弃牌', async () => {
  const s = skillGame('lvmeng', { identity: 'rebel', hp: 1 });
  const { state: st } = await myTurn(s, [
    (q) => (q.kind === 'play' ? { type: 'end' } : undefined)
  ]);
  assert.equal(st.players[0].hand.length, 2); // 手牌2 > 体力1，但克己跳过弃牌
});

test('连营：手牌为空后摸1', async () => {
  const s = skillGame('luxun', { identity: 'rebel', hp: 1 });
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  s.players[0].hand = [];
  await checkLianying(ctx, s.players[0]);
  assert.equal(s.players[0].hand.length, 1);
  s.players[0].hand=[];await checkLianying(ctx,s.players[0]);assert.equal(s.players[0].hand.length,1,'连营同回合可再次触发');
});

// ---------- 触发技 ----------

test('奸雄：受伤后获得造成伤害的牌', async () => {
  const s = skillGame('caocao', { identity: 'rebel' });
  s.players[0].maxHp = 9; s.players[0].hp = 8;
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  const sha = grab(s, 'sha');
  s.inPlay.push(sha);
  await ctx.dealDamage(s.players[1], s.players[0], 1, { card: sha });
  assert.ok(s.players[0].hand.some((c) => c.id === sha.id));
});

test('反馈：受伤后获得来源一张牌', async () => {
  const s = skillGame('simayi', { identity: 'rebel' });
  s.players[0].maxHp = 9; s.players[0].hp = 8;
  s.players[1].hand = [grab(s, 'shan')];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  await ctx.dealDamage(s.players[1], s.players[0], 1, {});
  assert.equal(s.players[0].hand.length, 1);
  assert.equal(s.players[1].hand.length, 0);
});

test('刚烈：判定非♥，来源选择弃2张手牌', async () => {
  const s = skillGame('xiahou', { identity: 'rebel' });
  s.players[0].maxHp = 9; s.players[0].hp = 8;
  s.drawPile.push(grab(s, 'sha', '♠')); // 判定♠
  s.players[1].hand = [grab(s, 'shan'), grab(s, 'tao'), grab(s, 'sha')];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  await ctx.dealDamage(s.players[1], s.players[0], 1, {});
  assert.equal(s.players[1].hand.length, 1); // 3 - 2
  assert.ok(s.log.some((l) => l.text.includes('刚烈')));
});

test('鬼才：用手牌替换判定牌', async () => {
  const s = skillGame('simayi', { identity: 'rebel' });
  const spade = grab(s, 'sha', '♠');
  s.players[0].hand = [spade];
  s.players[0].judgement = [grab(s, 'lebusishu')];
  s.drawPile.push(grab(s, 'tao')); // 判定♥（不会被乐）
  const { state: st, logs } = await myTurn(s, [
    (q) => (q.kind === 'guicai' ? { cardId: spade.id } : undefined),
    (q) => (q.kind === 'play' ? { type: 'end' } : undefined)
  ]);
  assert.equal(st.players[0].turnFlags.skipPlay, true); // 被换成♠后中乐
  assert.ok(logs.some((l) => l.includes('鬼才')));
});

test('天妒：判定牌生效后获得', async () => {
  const s = skillGame('guojia', { identity: 'rebel' });
  const le = grab(s, 'lebusishu');
  s.players[0].judgement = [le];
  s.drawPile.push(grab(s, 'sha', '♠'));
  const { state: st } = await myTurn(s, [
    (q) => (q.kind === 'play' ? { type: 'end' } : undefined)
  ]);
  assert.equal(st.players[0].turnFlags.skipPlay, true);
  assert.ok(st.players[0].hand.some((c) => c.suit === '♠'), '应获得♠判定牌');
});

test('遗计：每受1点伤害摸2并分配', async () => {
  const s = skillGame('guojia', { identity: 'rebel' });
  s.players[0].maxHp = 9; s.players[0].hp = 8;
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => 0 });
  await ctx.dealDamage(s.players[1], s.players[0], 1, {});
  assert.equal(s.players[0].hand.length, 2);
});

test('倾国：黑色装备牌当闪响应', async () => {
  const s = skillGame('zhenji', { identity: 'lord' });
  s.drawPile.push(grab(s, 'tao'), grab(s, 'tao')); // 吕布摸牌填充，满血不会用
  applyGeneral(s, s.players[1], 'zhangfei'); // 换掉吕布，避免无双干扰
  const qinggang = grab(s, 'qinggang'); // ♠ 装备牌
  s.players[0].hand = [qinggang];
  s.players[1].hand = [grab(s, 'sha')];
  s.players[1].identity = 'rebel';
  const hp0 = s.players[0].hp;
  await theirTurn(s, 1, [
    (q) => (q.kind === 'respond' && q.need === 'shan' ? { cardIds: [qinggang.id], via: '倾国', as: '闪' } : undefined)
  ]);
  assert.equal(s.players[0].hp, hp0); // 用倾国躲过
  assert.equal(s.discardPile.some((c) => c.id === qinggang.id), true);
});

test('救援：孙权主公濒死时他人用桃回复+1', async () => {
  const s = skillGame('sunquan', { identity: 'lord', hp: 1 });
  s.players[1].identity = 'loyal';
  s.players[1].hand = [grab(s, 'tao')];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  await ctx.dealDamage(s.players[1], s.players[0], 1, {});
  assert.equal(s.players[0].hp, 2); // 0 + 2
});

test('流离：弃置一张牌后把杀转移给攻击范围内的其他角色', async () => {
  const s = skillGame('daqiao', { identity: 'lord' });
  const cost = grab(s, 'sha');
  s.players[0].hand = [cost];
  s.players[1].identity = 'rebel';
  s.players[1].hand = [grab(s, 'sha')];
  s.drawPile.push(grab(s, 'shan'), grab(s, 'shan')); // 固定摸牌，避免 AI 摸到其他进攻牌
  s.players[7].hand = [];
  const hp7 = s.players[7].hp;
  await theirTurn(s, 1, [
    (q) => q.tag === 'official:liuli' ? (q.kind === 'targets' ? [7] : cost.id) : undefined
  ]);
  assert.equal(s.players[0].hp, 4); // 我没受伤
  assert.equal(s.players[7].hp, hp7 - 1);
});

test('急救：回合外红色牌当桃', async () => {
  const s = skillGame('huatuo', { identity: 'rebel', hp: 1 });
  const redSha = grab(s, 'sha', '♥');
  s.players[0].hand = [redSha];
  s.turnSeat = 1; // 回合外
  const ctx = createCtx(s, {
    log() {}, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => (q.kind === 'respond' && q.need === 'tao' ? { cardIds: [redSha.id], as: '桃', via: '急救' } : null)
  });
  await ctx.dealDamage(s.players[1], s.players[0], 1, {});
  assert.equal(s.players[0].hp, 1);
});

test('激将：刘备需杀时蜀势力角色代打', async () => {
  const s = skillGame('liubei', { identity: 'lord', hp: 1 });
  s.drawPile.push(grab(s, 'tao'), grab(s, 'tao'));
  applyGeneral(s, s.players[1], 'caocao'); // 换掉吕布：无双会要求两张杀，离间会抢出牌
  s.players[1].identity = 'rebel';
  s.players[1].hand = [grab(s, 'juedou')]; // 敌方决斗我（我残血，AI 必出）
  s.players[3].hand = [grab(s, 'sha')]; // 张飞提供杀
  const hp1 = s.players[1].hp;
  await theirTurn(s, 1, [
    (q) => (q.kind === 'respond' && q.need === 'sha' ? { special: 'jijiang', cardIds: [] } : undefined)
  ]);
  assert.ok(s.log.some((l) => l.text.includes('激将')));
  assert.equal(s.players[1].hp, hp1 - 1); // 对方决斗失败
});

test('护驾：曹操需闪时魏势力角色代打', async () => {
  const s = skillGame('caocao', { identity: 'lord' });
  s.drawPile.push(grab(s, 'tao'), grab(s, 'tao'));
  applyGeneral(s, s.players[1], 'zhangfei'); // 换掉吕布，避免无双干扰
  s.players[1].identity = 'rebel';
  s.players[1].hand = [grab(s, 'sha')];
  s.players[4].hand = [grab(s, 'shan')]; // 曹操是我在4? 不对——4号是曹操自己
  // 修正：把4号换成司马懿提供闪
  applyGeneral(s, s.players[4], 'simayi');
  s.players[4].hand = [grab(s, 'shan')];
  const hp0 = s.players[0].hp;
  await theirTurn(s, 1, [
    (q) => (q.kind === 'respond' && q.need === 'shan' ? { special: 'hujia', cardIds: [] } : undefined)
  ]);
  assert.ok(s.log.some((l) => l.text.includes('护驾')));
  assert.equal(s.players[0].hp, hp0);
});

test('无双：吕布的杀需两张闪响应', async () => {
  const s = skillGame('lvbu', { identity: 'rebel' });
  s.players[0].hand = [grab(s, 'sha')];
  s.players[1].hand = [grab(s, 'shan')]; // 只有一张闪
  const hp1 = s.players[1].hp;
  let played = false;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; const sha = q.hand.find((c) => c.sub === 'sha'); return { type: 'card', cardIds: [sha.id], targets: [1] }; }
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, hp1 - 1);
});

test('无双：吕布决斗对手每次需两张杀', async () => {
  const s = skillGame('lvbu', { identity: 'rebel' });
  s.players[0].hand = [grab(s, 'juedou')];
  s.players[1].hand = [grab(s, 'sha')]; // 只有一张杀
  const hp1 = s.players[1].hp;
  let played = false;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; const j = q.hand.find((c) => c.sub === 'juedou'); return { type: 'card', cardIds: [j.id], targets: [1] }; }
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, hp1 - 1);
});

// ---------- 武器与组合 ----------

test('贯石斧：被闪后弃2张强制伤害', async () => {
  const s = skillGame('lvbu', { identity: 'rebel' });
  s.players[0].equips.weapon = grab(s, 'guanshi');
  s.players[0].hand = [grab(s, 'sha'), grab(s, 'tao'), grab(s, 'shan')];
  s.players[1].hand = [grab(s, 'shan')];
  const hp1 = s.players[1].hp;
  const { state: st } = await myTurn(s, [
    (q) => (q.kind === 'choice' && q.tag === 'guanshi' ? 'yes' : undefined),
    (q) => (q.kind === 'cards' ? q.hand.slice(0, 2).map((c) => c.id) : undefined),
    (q) => {
      if (q.kind !== 'play') return undefined;
      const sha = q.hand.find((c) => c.sub === 'sha');
      if (sha) return { type: 'card', cardIds: [sha.id], targets: [1] };
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, hp1 - 1);
});

test('麒麟弓：杀造成伤害时弃对方坐骑', async () => {
  const s = skillGame('lvbu', { identity: 'rebel' });
  s.players[0].equips.weapon = grab(s, 'qilin');
  s.players[0].hand = [grab(s, 'sha')];
  s.players[1].equips.horsePlus = grab(s, 'horsePlus');
  s.players[1].hand = [];
  let played = false;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; const sha = q.hand.find((c) => c.sub === 'sha'); return { type: 'card', cardIds: [sha.id], targets: [1] }; }
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].equips.horsePlus, null);
  assert.equal(st.discardPile.some((c) => c.sub === 'horsePlus'), true);
});

test('青釭剑：无视八卦阵', async () => {
  const s = skillGame('lvbu', { identity: 'rebel' });
  s.players[0].equips.weapon = grab(s, 'qinggang');
  s.players[0].hand = [grab(s, 'sha')];
  s.players[1].equips.armor = grab(s, 'bagua');
  s.players[1].hand = [];
  s.drawPile.push(grab(s, 'tao'), grab(s, 'shan'), grab(s, 'sha', '♠')); // 垫2张后♠在顶（青釭下不会判定）
  const hp1 = s.players[1].hp;
  let played = false;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; const sha = q.hand.find((c) => c.sub === 'sha'); return { type: 'card', cardIds: [sha.id], targets: [1] }; }
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, hp1 - 1);
  assert.ok(!logs.some((l) => l.includes('八卦阵'))); // 没有判定
});

test('八卦阵：红色判定视为闪', async () => {
  const s = skillGame('lvbu', { identity: 'rebel' });
  s.players[0].hand = [grab(s, 'sha')];
  s.players[1].equips.armor = grab(s, 'bagua');
  s.players[1].hand = [];
  s.drawPile.push(grab(s, 'shan'), grab(s, 'sha'), grab(s, 'tao')); // 垫2张后桃在顶
  const hp1 = s.players[1].hp;
  let played = false;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; const sha = q.hand.find((c) => c.sub === 'sha'); return { type: 'card', cardIds: [sha.id], targets: [1] }; }
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, hp1);
  assert.ok(logs.some((l) => l.includes('八卦阵')));
});

test('雌雄双股剑：对异性结算', async () => {
  const s = skillGame('lvbu', { identity: 'rebel' });
  s.players[0].equips.weapon = grab(s, 'cixiong');
  s.players[0].hand = [grab(s, 'sha')];
  s.players[2].hand = []; // 貂蝉无手牌 → 选择令对方摸1
  const myHand = s.players[0].hand.length;
  let played = false;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; const sha = q.hand.find((c) => c.sub === 'sha'); return { type: 'card', cardIds: [sha.id], targets: [2] }; }
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[0].hand.length, 3); // 初始1 + 摸2 - 杀1 + 雌雄1
});

test('方天画戟：最后一张手牌可指定至多3个目标', async () => {
  const s = skillGame('lvbu', { identity: 'rebel' });
  s.players[0].equips.weapon = grab(s, 'fangtian');
  s.players[0].hand = [grab(s, 'sha')];
  s.players[1].hand = []; s.players[2].hand = []; s.players[7].hand = [];
  const hp1 = s.players[1].hp, hp2 = s.players[2].hp, hp7 = s.players[7].hp;
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  const sha = s.players[0].hand[0];
  s.inPlay.push(sha);
  await resolveUse(ctx, s.players[0], { cardIds: [sha.id], as: null, targets: [1, 2, 7] });
  assert.equal(s.players[1].hp, hp1 - 1);
  assert.equal(s.players[2].hp, hp2 - 1);
  assert.equal(s.players[7].hp, hp7 - 1);
});

test('丈八蛇矛：两张手牌当杀', async () => {
  const s = skillGame('lvbu', { identity: 'rebel' });
  s.players[0].equips.weapon = grab(s, 'zhangba');
  const shan = grab(s, 'shan'), tao = grab(s, 'tao');
  s.players[0].hand = [shan, tao];
  s.players[1].hand = [];
  const hp1 = s.players[1].hp;
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  s.inPlay.push(shan, tao);
  await resolveUse(ctx, s.players[0], { cardIds: [shan.id, tao.id], as: '杀', targets: [1] });
  assert.equal(s.players[1].hp, hp1 - 1);
});

test('诸葛连弩+咆哮：连续出杀不设限（组合）', async () => {
  const s = skillGame('zhangfei', { identity: 'rebel' });
  s.players[0].equips.weapon = grab(s, 'gongnu');
  s.drawPile.push(grab(s, 'tao'), grab(s, 'shan')); // 摸牌填充
  s.players[0].hand = [grab(s, 'sha'), grab(s, 'sha'), grab(s, 'sha')];
  s.players[1].hand = [];
  const hp1 = s.players[1].hp;
  let count = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      const sha = q.hand.find((c) => c.sub === 'sha');
      if (sha) { count++; return { type: 'card', cardIds: [sha.id], targets: [1] }; }
      return { type: 'end' };
    }
  ]);
  assert.equal(count, 3);
  assert.equal(st.players[1].hp, hp1 - 3);
});

test('铁骑：非♠判定使杀不可被闪响应', async () => {
  const s = skillGame('machao', { identity: 'rebel' });
  s.players[0].hand = [grab(s, 'sha')];
  s.players[1].hand = [grab(s, 'shan')];
  s.drawPile.push(grab(s, 'tao'), grab(s, 'shan'), grab(s, 'sha', '♦')); // 垫2张后♦在顶
  const hp1 = s.players[1].hp;
  let played = false;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; const sha = q.hand.find((c) => c.sub === 'sha'); return { type: 'card', cardIds: [sha.id], targets: [1] }; }
      return { type: 'end' };
    }
  ]);
  assert.ok(logs.some((l) => l.includes('铁骑')));
  assert.equal(st.players[1].hp, hp1 - 1); // 有闪但被铁骑锁死
});

test('集智+无中生有组合：使用锦囊额外摸1', async () => {
  const s = skillGame('huangyueying', { identity: 'rebel' });
  s.players[0].hand = [grab(s, 'wuzhong')];
  let played = false;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; const w = q.hand.find((c) => c.sub === 'wuzhong'); return { type: 'card', cardIds: [w.id], targets: [] }; }
      assert.equal(q.hand.length, 5, '出牌阶段技能结算后手牌数');
      return { type: 'end' };
    }
  ]);
  // 初始1 + 摸2 - 无中1 + 无中2 + 集智1 = 5
  assert.equal(st.players[0].hand.length, st.players[0].hp, '弃牌后手牌不超过体力');
});

// ---------- AI 锦囊使用优化 ----------

function aiPlayAnswer(state, seat) {
  const io = scriptedIo([], []);
  const ctx = createCtx(state, io);
  const q = buildPlayQuestion(ctx, state.players[seat]);
  return aiAnswer(ctx, state.players[seat], q);
}

test('AI优化：手里没有杀且敌人能还手时不空手决斗', () => {
  const s = skillGame('caocao', { identity: 'rebel' });
  s.players[1].identity = 'lord';
  s.players[1].hp = 4;
  s.players[1].hand = [grab(s, 'sha'), grab(s, 'sha')]; // 有还手之力
  s.players[0].hand = [grab(s, 'juedou')];
  const ans = aiPlayAnswer(s, 0);
  const usesJuedou = ans.type === 'card' && ans.cardIds.some((id) => s.cardMap.get(id)?.sub === 'juedou');
  assert.equal(usesJuedou, false);
});

test('AI优化：决斗打空手敌人近似白嫖（没有杀也用）', () => {
  const s = skillGame('caocao', { identity: 'rebel' });
  s.players[1].identity = 'lord';
  s.players[1].hand = []; // 空城：还不起手
  s.players[0].hand = [grab(s, 'juedou')];
  const ans = aiPlayAnswer(s, 0);
  const usesJuedou = ans.type === 'card' && ans.cardIds.some((id) => s.cardMap.get(id)?.sub === 'juedou');
  assert.equal(usesJuedou, true);
});

test('AI优化：有杀或对方残血时会用决斗', () => {
  const s = skillGame('caocao', { identity: 'rebel' });
  s.players[1].identity = 'lord';
  s.players[1].hp = 1;
  s.players[0].hand = [grab(s, 'juedou')];
  const ans = aiPlayAnswer(s, 0);
  assert.equal(ans.type, 'card');
  assert.ok(ans.cardIds.some((id) => s.cardMap.get(id)?.sub === 'juedou'));
});

test('AI优化：目标都已贴乐时不再用乐不思蜀', () => {
  const s = skillGame('caocao', { identity: 'rebel' });
  const le = grab(s, 'lebusishu');
  s.players[0].hand = [le];
  // 给所有敌人贴乐
  for (const p of s.players) {
    if (p !== s.players[0]) {
      const fakeLe = { ...le, id: `le-${p.seat}` };
      p.judgement = [fakeLe];
    }
  }
  const ans = aiPlayAnswer(s, 0);
  const usesLe = ans.type === 'card' && ans.cardIds.some((id) => s.cardMap.get(id)?.sub === 'lebusishu');
  assert.equal(usesLe, false);
});

// ---------- 风 / 火扩展武将 ----------

test('烈弓：手牌多于目标时杀不可被闪响应', async () => {
  const s = skillGame('huangzhong', { identity: 'rebel' });
  s.players[0].hand = [grab(s, 'sha'), grab(s, 'tao'), grab(s, 'shan')];
  s.players[1].hand = [grab(s, 'shan')];
  const hp1 = s.players[1].hp;
  let played = false;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; const sha = q.hand.find((c) => c.sub === 'sha'); return { type: 'card', cardIds: [sha.id], targets: [1] }; }
      return { type: 'end' };
    }
  ]);
  assert.ok(logs.some((l) => l.includes('烈弓')));
  assert.equal(st.players[1].hp, hp1 - 1);
});

test('狂骨：对距离1以内角色造成伤害后回复1点', async () => {
  const s = skillGame('weiyan', { identity: 'rebel', hp: 2 });
  s.players[0].hand = [grab(s, 'sha')];
  s.players[1].hand = [];
  let played = false;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; const sha = q.hand.find((c) => c.sub === 'sha'); return { type: 'card', cardIds: [sha.id], targets: [1] }; }
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[0].hp, 3); // 2 + 狂骨1
});

test('挑衅：无杀目标被弃牌', async () => {
  const s = skillGame('jiangwei', { identity: 'rebel' });
  s.players[1].hand = [grab(s, 'shan')]; // 吕布无杀可响应
  let played = false;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; return { type: 'skill', skill: 'tiaoxin', targets: [1] }; }
      return { type: 'end' };
    }
  ]);
  assert.ok(logs.some((l) => l.includes('挑衅')));
  assert.equal(st.players[1].hand.length, 0);
});

test('神速：跳过摸牌视为使用无距离限制的杀', async () => {
  const s = skillGame('xiahouyuan', { identity: 'rebel' });
  s.players[1].hand = [];
  const hp4 = s.players[4].hp; // 距离4，普通杀打不到
  let asked = false;
  const { state: st } = await myTurn(s, [
    (q) => (q.kind === 'choice' && q.tag === 'shensu' ? (asked = true, 'yes') : undefined),
    (q) => (q.kind === 'targets' ? [4] : undefined),
    (q) => (q.kind === 'play' ? { type: 'end' } : undefined)
  ]);
  assert.equal(asked, true);
  assert.equal(st.players[4].hp, hp4 - 1);
  assert.equal(st.players[0].hand.length, 0); // 摸牌被跳过
});

test('据守：结束阶段摸三张并翻面', async () => {
  const s = skillGame('caoren', { identity: 'rebel', hp: 9 });
  s.players[0].maxHp = 9;
  let answered = false;
  const { state: st } = await myTurn(s, [
    (q) => (q.kind === 'choice' && q.tag === 'jushou' ? (answered = true, 'yes') : undefined),
    (q) => (q.kind === 'play' ? { type: 'end' } : undefined)
  ]);
  assert.equal(answered, true);
  assert.equal(st.players[0].faceDown, true);
  assert.equal(st.players[0].hand.length, 5); // 摸2 + 据守3
});

test('帷幕：黑色锦囊对贾诩无效', () => {
  const s = skillGame('jiaxu', { identity: 'rebel' });
  const io = scriptedIo([], []);
  const ctx = createCtx(s, io);
  const le = grab(s, 'lebusishu', '♠');
  const shun = grab(s, 'shunshou', '♦');
  const juedouRed = grab(s, 'juedou', '♦');
  const shan = grab(s, 'shan');
  // 从攻击者（吕布）视角：黑色乐不可指定贾诩，红色决斗可以
  const attacker = s.players[1];
  const infoLe = cardUseInfo(ctx, attacker, le);
  assert.ok(!infoLe.targets.includes(0), '帷幕应拦下黑色乐不思蜀');
  const infoJd = cardUseInfo(ctx, attacker, juedouRed);
  assert.ok(infoJd.targets.includes(0), '红色决斗不受帷幕影响');
  assert.ok(shun); // 占位
});

test('完杀：贾诩回合内他人不能用桃救人', async () => {
  const s = skillGame('jiaxu', { identity: 'lord' });
  s.turnSeat = 0; // 贾诩的回合
  s.players[2].identity = 'rebel';
  s.players[2].hp = 1;
  s.players[2].hand = [];
  s.players[3].identity = 'rebel'; // 同阵营，若无完杀本会用桃
  s.players[3].hand = [grab(s, 'tao')];
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  try {
    await ctx.dealDamage(s.players[1], s.players[2], 1, {});
  } catch (e) { if (e !== GAME_OVER) throw e; }
  assert.equal(s.players[2].alive, false);
  assert.ok(s.log.some((l) => l.text.includes('完杀')));
});

test('激昂：使用红色杀摸一张', async () => {
  const s = skillGame('sunce', { identity: 'rebel' });
  s.players[0].hand = [grab(s, 'sha', '♥')];
  s.players[1].hand = [];
  let played = false;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; const sha = q.hand.find((c) => c.sub === 'sha'); return { type: 'card', cardIds: [sha.id], targets: [1] }; }
      return { type: 'end' };
    }
  ]);
  // 初始1 + 摸2 - 杀1 + 激昂1 = 3
  assert.equal(st.players[0].hand.length, 3);
});

test('涅槃：濒死弃所有牌回复至3点，每局一次', async () => {
  const s = skillGame('pangtong', { identity: 'rebel', hp: 1 });
  s.players[1].identity = 'lord';
  s.players[1].identityRevealed = true;
  s.players[0].hand = [grab(s, 'sha')];
  s.players[0].equips.weapon = grab(s, 'qinggang');
  const ctx = createCtx(s, {
    log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => (q.kind === 'choice' && q.tag === 'niepan' ? 'yes' : null)
  });
  await ctx.dealDamage(s.players[1], s.players[0], 1, {});
  assert.equal(s.players[0].hp, 3);
  assert.equal(s.players[0].hand.length, 0);
  assert.equal(s.players[0].equips.weapon, null);
  assert.equal(s.players[0].limitFlags.niepan, true);
  // 第二次濒死不再触发
  await ctx.dealDamage(s.players[1], s.players[0], 9, {});
  assert.equal(s.players[0].alive, false);
});

// ---------- 林 / 其他扩展武将 ----------

test('行殇：其他角色死亡时曹丕获得其所有牌', async () => {
  const s = skillGame('caopi', { identity: 'lord' });
  s.players[1].identity = 'rebel';
  s.players[1].hand = [grab(s, 'shan')];
  s.players[1].equips.weapon = grab(s, 'qinglong');
  s.players[1].hp = 1;
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  try {
    await ctx.dealDamage(s.players[0], s.players[1], 1, {});
  } catch (e) { if (e !== GAME_OVER) throw e; }
  assert.equal(s.players[1].alive, false);
  assert.ok(s.players[0].hand.some((c) => c.sub === 'shan'));
  assert.ok(s.players[0].hand.some((c) => c.sub === 'qinglong'));
  assert.ok(s.log.some((l) => l.text.includes('行殇')));
});

test('放逐：受伤后令他人翻面并摸X张', async () => {
  const s = skillGame('caopi', { identity: 'rebel', hp: 2 });
  s.players[1].identity = 'rebel';
  s.players[1].hand = [grab(s, 'sha')];
  s.drawPile.push(grab(s, 'tao'), grab(s, 'shan'));
  const ctx = createCtx(s, {
    log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => {
      if (q.kind === 'choice' && q.tag === 'fangzhu') return 'yes';
      if (q.kind === 'targets') return [1];
      return null;
    }
  });
  await ctx.dealDamage(s.players[1], s.players[0], 1, {});
  assert.equal(s.players[0].hp, 1); // 2-1
  assert.equal(s.players[1].faceDown, true);
  assert.equal(s.players[1].hand.length, 3); // 初始1 + X=1 摸1 → 2? 已损=1 → 摸1
});

test('无言：徐庶不能被普通锦囊指定，也不能指定他人', () => {
  const s = skillGame('xushu', { identity: 'rebel' });
  const io = scriptedIo([], []);
  const ctx = createCtx(s, io);
  const attacker = s.players[1];
  const le = grab(s, 'lebusishu');
  const juedou = grab(s, 'juedou', '♦');
  const wuzhong = grab(s, 'wuzhong');
  s.players[1].hand = [le, juedou];
  s.players[0].hand = [wuzhong];
  // 他人锦囊不能指定徐庶
  const infoLe = cardUseInfo(ctx, attacker, le);
  assert.ok(!infoLe.targets.includes(0), '乐不可指定徐庶');
  const infoJd = cardUseInfo(ctx, attacker, juedou);
  assert.ok(!infoJd.targets.includes(0), '决斗不可指定徐庶');
  // 徐庶自己的无中生有（目标为自己）可用
  const infoWz = cardUseInfo(ctx, s.players[0], wuzhong);
  assert.equal(infoWz.ok, true);
  // 徐庶的锦囊（乐）无目标可选
  const infoLe2 = cardUseInfo(ctx, s.players[0], le);
  assert.equal(infoLe2.ok, false);
});

test('好施：多摸两张且超5张分一半给手牌最少者', async () => {
  const s = skillGame('lusu', { identity: 'rebel', hp: 9 });
  s.players[0].maxHp = 9;
  s.players[0].hand = [grab(s, 'sha'), grab(s, 'shan'), grab(s, 'tao')];
  s.drawPile.push(grab(s, 'sha'), grab(s, 'shan'), grab(s, 'tao'), grab(s, 'juedou'));
  s.players[1].hand = []; // 手牌最少者
  const { state: st, logs } = await myTurn(s, [
    (q) => (q.kind === 'play' ? { type: 'end' } : undefined)
  ]);
  assert.equal(st.players[0].hand.length, 4); // 初始3 + 好施摸4 = 7 → 给3 → 剩4
  assert.equal(st.players[1].hand.length, 3); // 手牌最少者获得3张
  assert.ok(logs.some((l) => l.includes('好施')));
});

test('乱击：两张手牌当万箭齐发', async () => {
  const s = skillGame('yuanshao', { identity: 'rebel' });
  s.players[0].hand=[grab(s,'sha','♠'),grab(s,'sha','♠')];
  for (const seat of [1, 2, 3, 4, 5, 6, 7]) s.players[seat].hand = [];
  const hp1 = s.players[1].hp;
  let played = false;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (!played) { played = true; return { type: 'skill', skill: 'luanji', cardIds: q.hand.slice(0, 2).map((c) => c.id) }; }
      return { type: 'end' };
    }
  ]);
  assert.equal(st.players[1].hp, hp1 - 1);
  assert.ok(logs.some((l) => l.includes('乱击')));
});

test('祸首：南蛮入侵对孟获无效', async () => {
  const s = skillGame('menghuo', { identity: 'lord' });
  s.players[2].identity = 'loyal';
  const nanman = grab(s, 'nanman');
  const attacker = s.players[1];
  attacker.identity = 'rebel';
  attacker.hand = [nanman];
  s.drawPile.push(grab(s, 'tao'), grab(s, 'tao')); // 攻击者摸牌填充（满血不会用）
  const hp0 = s.players[0].hp;
  await theirTurn(s, 1, [
    (q) => (q.kind === 'respond' && q.need === 'sha' ? null : undefined)
  ]);
  assert.equal(s.players[0].hp, hp0); // 南蛮对孟获无效
  assert.ok(s.log.some((l) => l.text.includes('祸首')));
});

test('再起：亮损失体力数牌，红桃回复其余获得', async () => {
  const s = skillGame('menghuo', { identity: 'rebel', hp: 2 });
  s.drawPile.push(grab(s, 'sha', '♠'), grab(s, 'tao'), grab(s, 'shan', '♦')); // 垫1张后桃♥在顶（X+1=2张）
  let asked = false;
  const { state: st } = await myTurn(s, [
    (q) => (q.kind === 'choice' && q.tag === 'zaiqi' ? (asked = true, 'yes') : undefined),
    (q) => (q.kind === 'play' ? { type: 'end' } : undefined)
  ]);
  assert.equal(asked, true);
  assert.equal(st.players[0].hand.length, 1); // 获得1张♥
  assert.equal(st.players[0].hp,3);assert.ok(st.players[0].hand.every(c=>c.suit!=='♥'));
});

test('旋风：失去装备区牌后对距离1内角色造成伤害', async () => {
  const s = skillGame('lingtong', { identity: 'rebel' });
  s.players[0].equips.weapon = grab(s, 'qinggang');
  s.players[1].hand = [];
  const hp1 = s.players[1].hp;
  const ctx = createCtx(s, {
    log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => {
      if (q.kind === 'choice' && q.tag === 'xuanfeng') return 'yes';
      if (q.kind === 'targets') return [1];
      return null;
    }
  });
  await ctx.unequip(s.players[0], 'weapon');
  assert.equal(s.players[1].hp, hp1 - 1);
  assert.ok(s.log.some((l) => l.text.includes('旋风')));
});

test('恩怨：他人为法正回复体力时摸牌；造成伤害时交牌', async () => {
  const s = skillGame('fazheng', { identity: 'rebel', hp: 2 });
  s.players[1].identity = 'rebel';
  s.players[1].hand = [grab(s, 'sha')];
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  // 恩怨-a：他人回血 → 其摸1
  ctx.heal(s.players[0], 1, s.players[1]);
  assert.equal(s.players[1].hand.length, 2); // 初始1 + 恩怨摸1
  // 恩怨-b：他人造成伤害 → 交一张手牌
  await ctx.dealDamage(s.players[1], s.players[0], 1, {});
  assert.equal(s.players[0].hand.length, 1); // 收到1张
  assert.equal(s.players[1].hand.length, 1); // 2-1
});

test('强袭：弃武器牌或减体力造成1点伤害，每出牌阶段限一次', async () => {
  const s = skillGame('dianwei', { identity: 'rebel', hp: 4 });
  s.players[0].hand = [grab(s, 'qinggang')];
  s.players[1].hand = [];
  let played = 0;
  const { state: st } = await myTurn(s, [
    (q) => (q.kind === 'choice' && q.tag === 'qiangxi-cost' ? 'weapon' : undefined),
    (q) => {
      if (q.kind !== 'play') return undefined;
      if (played < 2) { played++; return { type: 'skill', skill: 'qiangxi', targets: [1] }; }
      return { type: 'end' };
    }
  ]);
  assert.equal(played, 2);
  assert.equal(st.players[1].hp,3,'第二次发动应被拒绝');
  assert.equal(st.players[0].hand.length, 2); // 武器牌弃掉，剩摸牌2张
  assert.equal(st.players[0].hp,4,'不能因第二次违规强袭扣体力');
});

// ---------- 表象明置（根据行动亮出阵营表象，真身份仅阵亡翻出） ----------

test('明置①：直接攻击主公立即亮表象反贼（真身份不亮）', async () => {
  // 强制有 isHuman（自动明置仅人类局生效）
  const s = skillGame('zhangfei', { identity: 'lord' });
  s.players[0].isHuman = true; // 已设但保留一行明示
  s.players[1].identity = 'rebel';
  const sha = grab(s, 'sha');
  s.players[1].hand = [sha, grab(s, 'sha')];
  s.players[1].maxHp = 9; s.players[1].hp = 9;
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  await ctx.dealDamage(s.players[1], s.players[0], 1, { card: sha });
  assert.equal(s.players[1].apparentIdentity, 'rebel'); // 直接攻击主公 → 表象反贼
  assert.equal(s.players[1].identityRevealed, false); // 真身份不亮
  assert.equal(s.lordDamage[1], 1);
  assert.ok(s.log.some((l) => l.text.includes('明置')));
  // 再次直接攻击：不反复亮，lordDamage 继续累计
  await ctx.dealDamage(s.players[1], s.players[0], 1, { card: sha });
  assert.equal(s.players[1].apparentIdentity, 'rebel');
  assert.equal(s.lordDamage[1], 2);
});

test('明置②：救回濒死主公不亮身份（忠臣保持隐藏）', async () => {
  const s = skillGame('liubei', { identity: 'lord', hp: 1 });
  s.players[2].identity = 'loyal';
  s.players[2].hand = [grab(s, 'tao')];
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  await ctx.dealDamage(s.players[1], s.players[0], 1, {});
  assert.equal(s.players[2].identityRevealed, false); // 忠臣保持隐藏
  assert.equal(s.players[2].apparentIdentity, null); // 救主也不亮表象
});

test('明置③：击杀已明置反贼延后亮表象忠臣（下回合翻牌）', async () => {
  const s = skillGame('liubei', { identity: 'lord', hp: 9 });
  s.players[0].isHuman = true;
  s.players[0].maxHp = 9;
  s.players[2].identity = 'rebel';
  s.players[2].identityRevealed = true; // 已明置的反贼
  s.players[2].hand = [];
  s.players[2].hp = 1;
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  await ctx.dealDamage(s.players[1], s.players[2], 1, {});
  assert.equal(s.players[2].alive, false);
  assert.equal(s.players[1].identityRevealed, false); // 真身份不亮
  assert.equal(s.players[1].apparentDelayed, true); // 表象延后
  assert.equal(s.players[1].apparentPending, 'loyal');
  const flushMod = await import('../src/sanguosha/events.js');
  flushMod.flushDelayedReveals(ctx);
  assert.equal(s.players[1].apparentIdentity, 'loyal'); // 亮表象忠臣
  assert.equal(s.players[1].identityRevealed, false); // 真身份仍不亮
  assert.ok(s.log.some((l) => l.text.includes('击杀反贼')));
});

test('明置：内奸直接杀主公立即亮表象反贼（真身仍是内奸）', async () => {
  const s = skillGame('liubei', { identity: 'lord', hp: 9 });
  s.players[6].identity = 'spy';
  s.players[6].identityRevealed = false;
  s.players[0].isHuman = true;
  const sha = grab(s, 'sha');
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  await ctx.dealDamage(s.players[6], s.players[0], 1, { card: sha });
  assert.equal(s.players[6].apparentIdentity, 'rebel'); // 直接攻击 → 表象反贼
  assert.equal(s.players[6].identityRevealed, false); // 真身（内奸）不亮
  assert.equal(s.players[6].identity, 'spy'); // 真实身份不变
});


// ---------- 风包 / 拼点 / 限定技 ----------

test('不屈：零体力展示非重复点数创牌，可以存活', async () => {
  const s = skillGame('zhoutai', { identity: 'rebel', hp: 1 });
  s.players[1].identity = 'rebel';
  s.players[1].hand = [grab(s, 'sha')];
  const shaCard = s.players[1].hand[0];
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman:async q=>q.tag==='official:buqu'?'yes':null });
  await ctx.dealDamage(s.players[1], s.players[0], 1, { card: shaCard });
  assert.equal(s.players[0].alive, true);
  assert.equal(s.players[0].hp,0);assert.equal(s.players[0].buquPile.length,1);
  assert.ok(s.log.some((l) => l.text.includes('不屈')));
});

test('拼点：点数大者赢，平点无人赢，空手无法拼点', async () => {
  const s = skillGame('taishici', { identity: 'rebel', hp: 4 });
  s.players[0].isHuman = false; // 双方走 AI 应答
  for (const p of s.players) p.hand = [];
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  const a = s.players[0];
  const b = s.players[1];
  a.hand = [{ ...grab(s, 'sha'), rank: 13 }];
  b.hand = [{ ...grab(s, 'shan'), rank: 9 }];
  assert.equal(await pinDian(ctx, a, b), 'a');
  assert.equal(a.hand.length, 0);
  assert.equal(b.hand.length, 0);
  b.hand = [{ ...grab(s, 'sha'), rank: 13 }];
  a.hand = [{ ...grab(s, 'shan'), rank: 13 }];
  assert.equal(await pinDian(ctx, a, b), null); // 平点
  b.hand = [];
  a.hand = [{ ...grab(s, 'shan'), rank: 5 }];
  assert.equal(await pinDian(ctx, a, b), null); // 对方没手牌
  assert.equal(a.hand.length, 1); // 退还
});

test('天义：拼点赢→范围无限+多一次杀+多一目标', async () => {
  const s = skillGame('taishici', { identity: 'rebel', hp: 4 });
  for (const p of s.players) p.hand = [];
  s.players[1].hand = [{ ...grab(s, 'shan'), rank: 9 }];
  const bigSha = { ...grab(s, 'sha'), rank: 13 };
  const sha2 = grab(s, 'sha');
  const tianyiCard = { ...grab(s, 'tao'), rank: 12 };
  s.players[0].hand = [bigSha, sha2, tianyiCard];
  let plays = 0;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'tianyi', cardIds: [tianyiCard.id], targets: [1] };
      if (plays === 2) return { type: 'card', cardIds: [bigSha.id], targets: [1] };
      if (plays === 3) return { type: 'card', cardIds: [sha2.id], targets: [1] };
      return { type: 'end' };
    }
  ]);
  assert.ok(st.players[0].turnFlags.tianyiWin, '天义应已赢');
  // 两张杀都应结算：乙(吕布) 4-1-1=2
  assert.equal(st.players[1].hp, 2);
  assert.ok(logs.some((l) => l.includes('天义')));
});

test('天义：拼点没赢→本回合不能使用杀', async () => {
  const s = skillGame('taishici', { identity: 'rebel', hp: 4 });
  for (const p of s.players) p.hand = [];
  s.players[1].hand = [{ ...grab(s, 'sha'), rank: 13 }];
  const small = { ...grab(s, 'tao'), rank: 2 };
  const sha = grab(s, 'sha');
  s.players[0].hand = [small, sha];
  let plays = 0;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'tianyi', cardIds: [small.id], targets: [1] };
      if (plays === 2) return { type: 'card', cardIds: [sha.id], targets: [1] }; // 应被拒绝
      return { type: 'end' };
    }
  ]);
  assert.ok(st.players[0].turnFlags.noSha, 'noSha 应置位');
  assert.equal(st.players[1].hp, 4, '杀未生效，吕布应满血');
  assert.ok(logs.some((l) => l.includes('没赢')));
});

test('乱武：有杀者用杀指向主公，无杀者失去1点体力', async () => {
  const s = skillGame('jiaxu', { identity: 'lord', hp: 3 });
  for (const p of s.players) p.hand = [];
  for (let i = 3; i < 8; i++) s.players[i].alive = false;
  s.players[1].identity = 'rebel';
  s.players[2].identity = 'rebel';
  s.players[1].hand = [{ ...grab(s, 'sha'), rank: 10 }];
  s.players[0].hand = [grab(s, 'tao')]; // 给主公一张牌，使 AI 的杀有明确目标
  let plays = 0;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'luanwu' };
      return { type: 'end' };
    },
    () => undefined
  ]);
  assert.ok(st.players[0].turnFlags.luanwu, '乱武应置位');
  assert.ok(logs.some((l) => l.includes('乱武')));
  assert.equal(st.players[0].hp, 2, '乙的杀命中主公贾诩（3→2）');
  assert.equal(st.players[1].hp, 4, '乙用杀应对，不失去体力');
  assert.equal(st.players[2].hp, 2, '丙无杀失去1点体力（3→2）');
});

test('雷击：打出闪后令他人判定，黑桃则受2点雷电伤害', async () => {
  const s = skillGame('zhangjiao', { identity: 'rebel', hp: 3 });
  for (const p of s.players) p.hand = [];
  const shan = grab(s, 'shan');
  s.players[0].hand = [shan];
  s.drawPile.push({ ...grab(s, 'tao'), suit: '♠', rank: 6 }); // 判定牌（堆顶）
  const ctx = createCtx(s, {
    log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => {
      if (q.kind === 'respond') return q.options[0];
      if (q.kind === 'choice' && q.tag === 'jilei') return '1';
      return null;
    }
  });
  const res = await requireResponse(ctx, s.players[0], 'shan', { fromSha: true });
  assert.ok(res, '闪应生效');
  assert.equal(s.players[1].hp, 2, '黑桃判定→2点雷电伤害');
  assert.ok(s.log.some((l) => l.text.includes('雷击')));
});

test('鬼道：用黑色牌替换判定牌', async () => {
  const s = skillGame('zhangjiao', { identity: 'rebel', hp: 3 });
  for (const p of s.players) p.hand = [];
  const club = { ...grab(s, 'sha'), suit: '♣', rank: 10 };
  s.players[0].hand = [club];
  s.drawPile.push({ ...grab(s, 'tao'), suit: '♦', rank: 5 }); // 判定牌：方片（不利）
  const ctx = createCtx(s, {
    log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => (q.kind === 'guicai' ? { cardId: club.id } : null)
  });
  const j = await judge(ctx, s.players[1], '测试判定', (c) => isBlackForTest(c));
  assert.equal(j.ok, true, '鬼道换牌后应为黑色');
  assert.ok(s.log.some((l) => l.text.includes('鬼道')));
});

function isBlackForTest(c) {
  return c.suit === '♠' || c.suit === '♣';
}

test('红颜：小乔的黑桃判定牌视为红桃', async () => {
  const s = skillGame('xiaoqiao', { identity: 'rebel', hp: 3 });
  for (const p of s.players) p.hand = [];
  s.drawPile.push({ ...grab(s, 'tao'), suit: '♠', rank: 12 });
  const ctx = createCtx(s, { log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  const j = await judge(ctx, s.players[0], '测试判定', (c) => c.suit === '♠');
  assert.equal(j.ok, false, '红颜：黑桃判定视为红桃，♠判定不应成立');
  assert.equal(j.card.suit, '♥');
});

test('天香：弃红桃（含黑桃经红颜）手牌转移伤害，被转移者摸已损失体力值', async () => {
  const s = skillGame('xiaoqiao', { identity: 'rebel', hp: 3 });
  for (const p of s.players) p.hand = [];
  const spade = { ...grab(s, 'sha'), suit: '♠', rank: 2 };
  s.players[0].hand = [spade];
  const ctx = createCtx(s, {
    log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => (q.kind === 'choice' && q.tag === 'tianxiang' ? `${spade.id}|1` : null)
  });
  await ctx.dealDamage(s.players[1], s.players[0], 1, {}); // source=乙 target=小乔
  assert.equal(s.players[0].hp, 3, '小乔未受伤');
  assert.equal(s.players[1].hp, 3, '伤害转移给乙（4→3）');
  assert.equal(s.players[0].hand.length, 0, '红桃（黑桃）手牌已弃');
  assert.equal(s.players[1].hand.length, 1, '乙已损失1点体力→天香摸1');
  assert.ok(s.log.some((l) => l.text.includes('天香')));
});

test('蛊惑打出：声称闪实际是杀→被质疑为假→作废', async () => {
  const s = skillGame('yuji', { identity: 'rebel', hp: 3 });
  for (const p of s.players) p.hand = [];
  const fakeSha = grab(s, 'sha');
  s.players[0].hand = [fakeSha];
  s.players[2].isHuman = true; // 丙作为质疑者
  const ctx = createCtx(s, {
    log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => {
      if (q.kind === 'respond') return q.options.find((o) => o.via === '蛊惑');
      if (q.kind === 'choice' && q.tag === 'guhuo-challenge') return 'challenge';
      return null;
    }
  });
  const res = await requireResponse(ctx, s.players[0], 'shan', { fromSha: true });
  assert.equal(res, null, '假蛊惑被质疑后应作废');
  assert.ok(s.log.some((l) => l.text.includes('作废')));
});

test('蛊惑打出：实际是闪→质疑为真→质疑者失去1点体力，闪生效', async () => {
  const s = skillGame('yuji', { identity: 'rebel', hp: 3 });
  for (const p of s.players) p.hand = [];
  const realShan = grab(s, 'shan');
  s.players[0].hand = [realShan];
  s.players[2].isHuman = true; // 丙（貂蝉）作为质疑者
  const ctx = createCtx(s, {
    log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => {
      if (q.kind === 'respond') return q.options.find((o) => o.via === '蛊惑');
      if (q.kind === 'choice' && q.tag === 'guhuo-challenge') return 'challenge';
      return null;
    }
  });
  const res = await requireResponse(ctx, s.players[0], 'shan', { fromSha: true });
  assert.ok(res, '真蛊惑应生效');
  assert.equal(s.players[2].hp, 2, '质疑者失去1点体力（3→2）');
  assert.ok(s.log.some((l) => l.text.includes('蛊惑为真')));
});

test('蛊惑使用：声明杀但牌为假→被质疑作废，无人受伤', async () => {
  const s = skillGame('yuji', { identity: 'rebel', hp: 3 });
  for (const p of s.players) p.hand = [];
  const junk = grab(s, 'shan');
  s.players[0].hand = [junk];
  let plays = 0;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'guhuo', cardIds: [junk.id] };
      return { type: 'end' };
    },
    (q) => (q.kind === 'choice' && q.tag === 'guhuo-declare' ? 'sha' : undefined)
  ]);
  assert.ok(logs.some((l) => l.includes('作废')), '假蛊惑应作废');
  assert.equal(st.players[1].hp, 4, '无人受伤');
});

test('蛊惑使用：声明桃且无人质疑→按桃结算回复体力', async () => {
  const s = skillGame('yuji', { identity: 'rebel', hp: 2 });
  for (const p of s.players) p.hand = [];
  const junk = grab(s, 'shan');
  s.players[0].hand = [junk];
  let plays = 0;
  const { state: st, logs } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'guhuo', cardIds: [junk.id] };
      return { type: 'end' };
    },
    (q) => (q.kind === 'choice' && q.tag === 'guhuo-declare' ? 'tao' : undefined)
  ]);
  assert.equal(st.players[0].hp, 3, '按桃结算回复1点（2→3）');
  assert.ok(logs.some((l) => l.includes('无人质疑')));
});

test('帷幕（weimu）：黑色锦囊对贾诩无效', async () => {
  const s = skillGame('jiaxu', { identity: 'rebel', hp: 3 });
  const info = cardUseInfo(createCtx(s, { onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null }), s.players[0], { ...grab(s, 'shandian'), suit: '♠' });
  assert.equal(info.ok, false);
  assert.ok((info.reason || '').includes('帷幕'));
});


test('完杀边缘：贾诩自己回合内濒死，只有贾诩能用桃', async () => {
  const s = skillGame('jiaxu', { identity: 'lord' });
  s.turnSeat = 0; // 贾诩自己的回合
  s.players[0].hp = 1;
  s.players[0].hand = [];
  s.players[1].identity = 'loyal';
  s.players[1].hand = [grab(s, 'tao')]; // 忠臣有桃也不应被询问
  const asked = [];
  const ctx = createCtx(s, {
    log(t) { s.log.push({ text: t }); }, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => { if (q.kind === 'respond' && q.need === 'tao') asked.push(q); return null; }
  });
  try {
    await ctx.dealDamage(s.players[1], s.players[0], 1, {});
  } catch (e) { if (e !== GAME_OVER) throw e; }
  assert.equal(s.players[0].alive, false, '贾诩无桃自救应当阵亡');
  assert.equal(asked.length, 0, '完杀下任何人（包括忠臣）都不应被问桃');
  assert.ok(s.log.some((l) => l.text.includes('完杀')));
});
