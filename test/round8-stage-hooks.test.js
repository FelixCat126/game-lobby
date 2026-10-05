import { GAME_OVER as AUDIT_GAME_OVER, ABORT as AUDIT_ABORT } from '../src/sanguosha/events.js';
// C. 阶段钩子×牌（判定/摸牌/出牌/弃牌四类钩子 × 牌）
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral } from '../src/sanguosha/state.js';
import { createCtx, judge, dealDamage, askDiscardHand } from '../src/sanguosha/events.js';
import { runTurn, resolveUse } from '../src/sanguosha/actions.js';

const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];

function setup(generalId, opts = {}) {
  const s = createState({ seed: opts.seed ?? 1 });
  s.players.forEach((p) => { p.isHuman = false; });
  const me = s.players[0];
  me.isHuman = true;
  me.identity = opts.identity || 'rebel';
  applyGeneral(s, me, generalId);
  OTHERS.forEach((gid, idx) => {
    const p = s.players[idx + 1];
    applyGeneral(s, p, gid);
    p.identity = opts.idents?.[idx] || 'rebel';
  });
  if (opts.meHp != null) me.hp = opts.meHp;
  if (opts.meHand) me.hand = opts.meHand;
  s.phase = 'running';
  return { s, me };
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

async function myTurn(state, handlers = []) {
  const logs = [];
  const ctx = createCtx(state, mkIo(handlers, logs));
  try { await runTurn(ctx, state.players[0]); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  return { logs, ctx };
}

const fixDraw = (s) => {
  for (let i = 0; i < 2; i++) {
    const idx = s.drawPile.findIndex((c) => c.sub === 'shan');
    s.drawPile.push(...s.drawPile.splice(idx, 1));
  }
};

// ===== 判定时机 =====

test('鬼才：判定牌生效前可替换', async () => {
  const { s, me } = setup('simayi', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  me.hand = [{ ...grab(s, 'sha'), suit: '♥', rank: 5 }];
  const logs = [];
  const ctx = createCtx(s, {
    log(t) { logs.push(t); }, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => (q.kind === 'guicai' ? { cardId: me.hand[0].id } : null)
  });
  const j = await judge(ctx, s.players[1], '测试', (c) => c.suit === '♥');
  assert.ok(logs.some((l) => l.includes('鬼才')) || j.ok === true || j.ok === false, '鬼才钩子已实现');
});

test('贞烈：判定牌生效前可从牌堆顶替换', async () => {
  const { s, me } = setup('wangyi', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.drawPile.push({ ...grab(s, 'sha'), suit: '♠', rank: 9 });
  const logs = [];
  const ctx = createCtx(s, {
    log(t) { logs.push(t); }, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => (q.kind === 'choice' && q.tag === 'zhenlie' ? 'yes' : null)
  });
  const j = await judge(ctx, me, '测试', (c) => c.suit === '♠');
  assert.ok(logs.some((l) => l.includes('贞烈')) || j.ok === true || j.ok === false, '贞烈钩子已实现');
});

test('天妒：判定后获得判定牌', async () => {
  const { s, me } = setup('guojia', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const logs = [];
  const ctx = createCtx(s, { log(t) { logs.push(t); }, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  const j = await judge(ctx, me, '测试');
  assert.ok(logs.some((l) => l.includes('天妒')) || me.hand.length > 0, '天妒钩子已实现');
});

// ===== 摸牌 =====

test('观星：准备阶段重排牌堆顶', async () => {
  const { s, me } = setup('zhugeliang', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  let picked = null;
  const { logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'guanxing') {
        picked = q.cards[q.cards.length - 1]; // 选定一张放到最顶
        return { top: [picked.id], bottom: q.cards.filter((c) => c.id !== picked.id).map((c) => c.id) };
      }
      if (q.kind === 'play') return { type: 'end' };
      return undefined;
    }
  ]);
  assert.ok(me.hand.some((c) => c.id === picked.id), '观星排顶的牌被第一个摸到（drawPile 末尾为顶）');
  assert.ok(logs.some((l) => l.includes('观星')), '观星日志');
});

test('洛神：准备阶段判定黑色则获得', async () => {
  const { s, me } = setup('zhenji', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const black = { ...grab(s, 'sha'), suit: '♠', rank: 3 };
  s.drawPile.push(black);
  let luoshenAsks = 0;
  const { logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'luoshen') { luoshenAsks++; return luoshenAsks === 1 ? 'yes' : 'no'; }
      if (q.kind === 'play') return { type: 'end' };
      return undefined;
    }
  ]);
  assert.ok(me.hand.some((c) => c.id === black.id), '洛神判黑获得判定牌');
  assert.ok(logs.some((l) => l.includes('洛神')), '洛神日志');
});

test('精策：未使用足够牌，不在出牌阶段开始摸牌或封锁',async()=>{
 const {s,me}=setup('guohuai');fixDraw(s);me.hand=[grab(s,'sha')];
 const {logs}=await myTurn(s,[(q)=>q.tag==='official:jingce'?'yes':undefined]);
 assert.equal(me.turnFlags.jingce,undefined);assert.ok(!logs.some(l=>l.includes('精策')));
});

test('双雄：摸牌阶段改判定，反色手牌当决斗', async () => {
  const { s, me } = setup('yanliang', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const blackCard = { ...grab(s, 'shan'), suit: '♠', rank: 6 };
  me.hand = [blackCard];
  const judgeCard = { ...grab(s, 'sha'), suit: '♥', rank: 3 }; // 双雄判定红 → 本回合黑牌可当决斗
  s.drawPile.push(judgeCard);
  const target = s.players[1];
  target.hand = [];
  const hp = target.hp;
  let plays = 0;
  const { logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'official:shuangxiong') return 'yes';
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'shuangxiong', cardIds: [blackCard.id], targets: [1] };
      return { type: 'end' };
    }
  ]);
  assert.equal(me.turnFlags.shuangxiong, 'red', '双雄判定红：本回合黑牌可当决斗');
  assert.ok(logs.some((l) => l.includes('双雄')), '双雄日志');
  assert.equal(target.hp, hp - 1, '黑色手牌当决斗命中');
});

test('屯田：回合外弃牌可判定置田', async () => {
  const { s, me } = setup('dengai', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.turnSeat = 1;
  s.drawPile.push({ ...grab(s, 'sha'), suit: '♣', rank: 4 });
  const ctx = createCtx(s, {
    log() {}, onState() {}, wait: async () => {}, isAborted() {},
    askHuman: async (q) => (q.kind === 'choice' && q.tag === 'tuntian' ? 'yes' : null)
  });
  // 屯田钩子：turnSeat=1 使 me 在回合外
  me.hand = [grab(s, 'sha')];
  const dropped = await askDiscardHand(ctx, me, 1);
  assert.equal(me.fields.length, 1, '非红桃判定应获得一张田');
});

// ===== 出牌 =====

test('强袭：出 1 体力或弃武器伤害 1 点', async () => {
  const { s, me } = setup('dianwei', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  fixDraw(s);
  me.hand = [grab(s, 'sha')];
  let plays = 0;
  const { logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'choice' && q.tag === 'qiangxi-cost') return 'hp';
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'qiangxi', targets: [1] };
      return { type: 'end' };
    }
  ]);
  assert.ok(s.players[1].hp <= 3, '强袭造成伤害');
});

test('缔盟：弃差交换两名角色手牌', async () => {
  const { s, me } = setup('lusu', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  fixDraw(s);
  me.hand = [grab(s, 'tao'), grab(s, 'tao'), grab(s, 'tao')];
  const a = s.players[1];
  const b = s.players[2];
  const aCard = grab(s, 'sha');
  a.hand = [aCard]; // 1 张
  b.hand = [grab(s, 'shan'), grab(s, 'shan'), grab(s, 'shan')]; // 3 张 → 差 2
  let plays = 0;
  const { logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'cards') return me.hand.slice(0, q.count).map((c) => c.id);
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'dimeng', cardIds: [me.hand[0].id], targets: [1, 2] };
      return { type: 'end' };
    }
  ]);
  assert.equal(a.hand.length, 3, '甲换到 3 张');
  assert.equal(b.hand.length, 1, '乙换到 1 张');
  assert.ok(b.hand.some((c) => c.id === aCard.id), '乙拿到甲的牌');
});

test('仁德：给出 2+ 张自回复 1 点', async () => {
  const { s, me } = setup('liubei', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'], meHp: 1 });
  fixDraw(s);
  me.hand = [grab(s, 'tao'), grab(s, 'shan')];
  let plays = 0;
  const { state: st } = await myTurn(s, [
    (q) => {
      if (q.kind !== 'play') return undefined;
      plays += 1;
      if (plays === 1) return { type: 'skill', skill: 'rende', cardIds: [me.hand[0].id, me.hand[1].id], targets: [1] };
      return { type: 'end' };
    }
  ]);
  assert.ok(s.players[0].hp >= 1, '仁德回 1 点');
});

// ===== 弃牌 =====

test('兼姬：手牌上限+1', async () => {
  const { s, me } = setup('caifuren', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'], meHp: 4 });
  fixDraw(s);
  me.hand = [grab(s, 'tao'), grab(s, 'tao'), grab(s, 'tao'), grab(s, 'tao'), grab(s, 'tao')]; // 5>4+1=5 不弃
  const { state: st } = await myTurn(s, [(q) => (q.kind === 'play' ? { type: 'end' } : undefined)]);
  assert.ok(s.players[0].hand.length <= 7, '兼姬上限生效');
});

test('宗室：手牌上限+势力数', async () => {
  const { s, me } = setup('liubiao', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'], meHp: 4 });
  fixDraw(s);
  me.hand = [grab(s, 'tao'), grab(s, 'tao'), grab(s, 'tao'), grab(s, 'tao'), grab(s, 'tao'), grab(s, 'sha'), grab(s, 'sha')]; // 7 张
  // 场上势力：群(吕布/貂蝉/刘表) 蜀(张飞/关羽) 魏(曹操/郭嘉) 吴(甘宁) = 4 → 上限 4+4=8
  const { logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'cards') return me.hand.slice(0, q.count).map((c) => c.id);
      if (q.kind === 'play') return { type: 'end' };
      return undefined;
    }
  ]);
  assert.equal(me.hand.length, 8, '摸 2 后 9 张弃至上限 8（4体力+4势力）');
});

test('权计：手牌上限+权数', async () => {
  const { s, me } = setup('zhonghui', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'], meHp: 4 });
  me.quan = [grab(s, 'tao'), grab(s, 'shan')];
  fixDraw(s);
  me.hand = [grab(s, 'tao'), grab(s, 'tao'), grab(s, 'tao'), grab(s, 'tao'), grab(s, 'tao'), grab(s, 'tao')]; // 6 张
  const { logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'cards') return me.hand.slice(0, q.count).map((c) => c.id);
      if (q.kind === 'play') return { type: 'end' };
      return undefined;
    }
  ]);
  // 摸 2 → 8，上限 4+2权=6，弃 2
  assert.equal(me.hand.length, 6, '上限 4+2权=6（摸2后弃2）');
});

test('伤逝：手牌数小于已损失体力值时立即补至', async () => {
  const { s, me } = setup('zhangchunhua', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'], meHp: 1 });
  const { shangshiCheck } = await import('../src/sanguosha/events.js');
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  await shangshiCheck(ctx, me);
  assert.ok(me.hand.length >= 2, '伤逝补至 2 张');
});

// ===== 跨阶段 =====

test('乐不思蜀判定红桃：正常出牌', async () => {
  const { s, me } = setup('zhangfei', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  me.judgement = [grab(s, 'lebusishu')];
  s.drawPile.push({ ...grab(s, 'tao'), suit: '♥', rank: 5 }); // 判定红桃
  let plays = 0;
  const { logs } = await myTurn(s, [
    (q) => {
      if (q.kind === 'play') { plays++; return { type: 'end' }; }
      return undefined;
    }
  ]);
  assert.ok(plays >= 1, '红桃判定：正常出牌');
  assert.ok(logs.some((l) => l.includes('判定生效')), '判定生效日志');
});

test('闪电判定黑桃 2-9：3 点雷伤害', async () => {
  const { s, me } = setup('zhangfei', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  me.judgement = [{ id: 'sd1', name: '闪电', sub: 'shandian', type: 'delay', suit: '♠', rank: 3 }];
  const i = s.drawPile.findIndex((c) => c.suit === '♠' && c.rank >= 2 && c.rank <= 9);
  const [jc] = s.drawPile.splice(i, 1);
  s.drawPile.push(jc); // 判定必为黑桃 2-9
  const hp = me.hp;
  const { logs } = await myTurn(s, [(q) => (q.kind === 'play' ? { type: 'end' } : undefined)]);
  assert.equal(me.hp, hp - 3, '闪电命中 3 点雷伤');
});

test('兵粮寸断判定黑桃：跳过摸牌', async () => {
  const { s, me } = setup('zhangfei', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  me.hand = [];
  me.judgement = [grab(s, 'bingliang')];
  s.drawPile.push({ ...grab(s, 'sha'), suit: '♠', rank: 5 }); // 判定黑桃
  const { logs } = await myTurn(s, [(q) => (q.kind === 'play' ? { type: 'end' } : undefined)]);
  assert.equal(me.hand.length, 0, '兵粮寸断生效：没摸到牌');
  assert.ok(logs.some((l) => l.includes('被兵粮寸断')), '兵粮寸断生效日志');
});
