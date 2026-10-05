import { GAME_OVER as AUDIT_GAME_OVER, ABORT as AUDIT_ABORT } from '../src/sanguosha/events.js';
// 第 3 轮：技能组合
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral } from '../src/sanguosha/state.js';
import { createCtx, dealDamage, judge, dyingProcess, checkVictory } from '../src/sanguosha/events.js';
import { runTurn, resolveUse, resolveShaAt } from '../src/sanguosha/actions.js';
import { buildPlayQuestion } from '../src/sanguosha/actions.js';

const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];

function setup(generalId, opts = {}) {
  const s = createState({ seed: opts.seed ?? 1 });
  s.players.forEach((p) => { p.isHuman = false; });
  const me = s.players[0];
  me.isHuman = true;
  me.identity = 'rebel';
  applyGeneral(s, me, generalId);
  OTHERS.forEach((gid, idx) => {
    const p = s.players[idx + 1];
    applyGeneral(s, p, gid);
    p.identity = opts.idents?.[idx] || 'rebel';
  });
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

// 1. 观星+洛神（诸葛亮观星把黑牌排顶 → 甄姬洛神判黑获得）
test('观星+洛神：观星排黑牌到牌堆顶，甄姬洛神判黑获得', async () => {
  const { s, me } = setup('zhugeliang', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  applyGeneral(s, s.players[1], 'zhenji'); // 下家甄姬
  const zhenji = s.players[1];
  zhenji.isHuman = true;
  me.hand = [];
  const { guanxingFlow, luoshenFlow } = await import('../src/sanguosha/skills.js');
  let gxCards = null;
  const logs = [];
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'guanxing') {
        gxCards = q.cards;
        const black = q.cards.find((c) => c.suit === '♠' || c.suit === '♣');
        return { top: [black.id], bottom: q.cards.filter((c) => c.id !== black.id).map((c) => c.id) };
      }
      if (q.kind === 'choice' && q.tag === 'luoshen') return q.options[0].value === 'yes' && gxCards ? 'yes' : 'no';
      return null;
    }
  ], logs));
  await guanxingFlow(ctx, me);
  // 观星后牌堆顶（末尾）是那张黑牌
  const topCard = s.drawPile[s.drawPile.length - 1];
  assert.ok(topCard.suit === '♠' || topCard.suit === '♣', '观星把黑牌排到牌堆顶');
  await luoshenFlow(ctx, zhenji);
  assert.ok(zhenji.hand.some((c) => c.id === topCard.id), '甄姬洛神判黑获得观星排的黑牌');
});

// 2. 缔盟：弃置手牌数之差的牌，交换两名角色手牌
test('缔盟：弃置差值的牌并交换两手牌', async () => {
  const { s, me } = setup('lusu', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  me.hand = [grab(s, 'sha'), grab(s, 'sha')];
  const a = s.players[1];
  const b = s.players[2];
  a.hand = [grab(s, 'tao'), grab(s, 'tao'), grab(s, 'tao')]; // 3 张
  const bCard = grab(s, 'wuxie');
  b.hand = [bCard]; // 1 张 → 差 2
  const logs = [];
  let plays = 0;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'play') {
        plays++;
        return plays === 1 ? { type: 'skill', skill: 'dimeng', cardIds: [me.hand[0].id], targets: [1, 2] } : { type: 'end' };
      }
      if (q.kind === 'cards') return me.hand.slice(0, q.count).map((c) => c.id);
      return null;
    }
  ], logs));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(a.hand.length, 1, '甲的手牌换到 1 张');
  assert.equal(b.hand.length, 3, '乙的手牌换到 3 张');
  assert.ok(a.hand.some((c) => c.id === bCard.id), '甲拿到了乙的牌');
  assert.ok(logs.some((l) => l.includes('缔盟')), '缔盟日志');
});

// 3. 父魂+武圣+咆哮：父魂同色后红牌当杀且可连出
test('父魂+武圣+咆哮：红色牌当杀连击', async () => {
  const { s, me } = setup('guanxingzhangbao', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  // 摸牌阶段父魂：预设牌堆顶两张同色（红）→ 本回合拥有武圣+咆哮
  const r1 = { ...grab(s, 'shan'), suit: '♥', rank: 3 };
  const r2 = { ...grab(s, 'shan'), suit: '♦', rank: 4 };
  s.drawPile.push(r1, r2); // r2 先被亮出（末尾先 pop），两张同红色
  const redSha = { ...grab(s, 'sha'), suit: '♥', rank: 7 };
  const redTao = { ...grab(s, 'tao'), suit: '♦', rank: 7 };
  me.hand = [redSha, redTao];
  const target = s.players[1];
  target.hand = []; // 无闪
  const hp = target.hp;
  let plays = 0;
  const logs = [];
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'choice' && q.tag === 'fuhun') return 'yes';
      if (q.kind === 'play') {
        plays++;
        if (plays === 1) return { type: 'card', cardIds: [redSha.id], targets: [1] };
        if (plays === 2) return { type: 'card', cardIds: [redTao.id], as: '杀', targets: [1] }; // 武圣：红牌当杀
        return { type: 'end' };
      }
      return null;
    }
  ], logs));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(logs.some((l) => l.includes('父魂') && l.includes('武圣')), '父魂同色获得武圣咆哮');
  assert.equal(target.hp, hp - 2, '咆哮允许连出第二张杀，两击全中');
});

// 4. 强袭：减 1 体力对范围内角色造成 1 点伤害
test('强袭：减体力对攻击范围内角色造成 1 点伤害', async () => {
  const { s, me } = setup('dianwei', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  me.hand = [];
  const target = s.players[1];
  const myHp = me.hp;
  const tHp = target.hp;
  let plays = 0;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'play') {
        plays++;
        return plays === 1 ? { type: 'skill', skill: 'qiangxi', cardIds: [], targets: [1] } : { type: 'end' };
      }
      if (q.kind === 'choice' && q.options?.some((o) => o.value === 'hp')) return 'hp';
      return null;
    }
  ]));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(me.hp, myHp - 1, '强袭减自己 1 点体力');
  assert.equal(target.hp, tHp - 1, '强袭对目标造成 1 点伤害');
});

// 5. 制霸：吴势力忠臣与主公孙策拼点，赢则无事
test('制霸：忠臣与主公拼点，忠臣赢则主公不得牌', async () => {
  const { s, me } = setup('sunshangxiang', { idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  me.identity = 'loyal';
  applyGeneral(s, s.players[1], 'sunce');
  const lord = s.players[1];
  lord.identity = 'lord';
  s.players[0].identityRevealed = false;
  const big = { ...grab(s, 'tao'), rank: 13 };
  me.hand = [big];
  lord.hand = [{ ...grab(s, 'sha'), rank: 2 }];
  const lordHand = lord.hand.length;
  let plays = 0;
  const logs = [];
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'play') {
        plays++;
        return plays === 1 ? { type: 'skill', skill: 'zhiba', cardIds: [big.id], targets: [] } : { type: 'end' };
      }
      return null;
    }
  ], logs));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(me.turnFlags.zhiba, true, '制霸已发动');
  assert.ok(logs.some((l) => l.includes('拼点')), '拼点日志');
  assert.ok(!me.hand.some((c) => c.id === big.id), '我的拼点牌已亮出');
  assert.equal(lord.hand.length, lordHand - 1, '主公的拼点牌也亮出；忠臣赢则主公不得牌');
});

// 6. 闪电效果：黑桃 2-9 雷+3
test('闪电：判定黑桃2-9→3点雷伤害', async () => {
  const { s, me } = setup('guanyu', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.players[0].judgement = [{ id: 'sd1', name: '闪电', sub: 'shandian', type: 'delay', suit: '♠', rank: 3 }];
  const idx = s.drawPile.findIndex((c) => c.suit === '♠' && c.rank >= 2 && c.rank <= 9);
  const [jc] = s.drawPile.splice(idx, 1);
  s.drawPile.push(jc); // 判定牌必为黑桃2-9
  const hp = me.hp;
  const ctx = createCtx(s, mkIo([(q) => (q.kind === 'play' ? { type: 'end' } : null)]));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(me.hp, hp - 3, '闪电命中：3 点雷电伤害');
  assert.ok(!s.players[0].judgement.length, '闪电已离开判定区');
});

// 7. 乐不思蜀+无懈可击：置入不问、判定阶段才可抵消（当前官方时点）
test('乐不思蜀+无懈可击：置入判定区不问无懈，判定阶段可抵消', async () => {
  const { s, me } = setup('guanyu', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const le = grab(s, 'lebusishu');
  const wuxie = grab(s, 'wuxie');
  s.players[1].hand = [wuxie];
  s.players[1].isHuman = true;
  me.hand = [le];
  let wuxieAsks = 0;
  const logs = [];
  const ctx = createCtx(s, mkIo([
    (q) => { if (q.kind === 'wuxie') { wuxieAsks++; return q.options[0]; } return null; },
    (q) => (q.kind === 'play' ? { type: 'end' } : null)
  ], logs));
  try { await resolveUse(ctx, me, { cardIds: [le.id], targets: [2] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(wuxieAsks, 0, '置入判定区时不询问无懈');
  assert.equal(s.players[2].judgement.length, 1, '乐不思蜀正常置入');
  // 轮到目标判定：此时无懈可抵消
  s.players[2].hand = [];
  try { await runTurn(ctx, s.players[2]); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(wuxieAsks, 1, '判定阶段询问无懈');
  assert.notEqual(s.players[2].turnFlags.skipPlay, true, '被抵消：不跳过出牌');
});

// 6. 酒+杀+叠罗汉（杀附加伤害）
test('酒+杀：伤害+1结算', async () => {
  const { s, me } = setup('zhangfei', { idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  const jiu = grab(s, 'jiu');
  const sha = grab(s, 'sha');
  me.hand = [jiu, sha];
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  const { resolveUse } = await import('../src/sanguosha/actions.js');
  try { await resolveUse(ctx, me, { cardIds: [jiu.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  try { await resolveUse(ctx, me, { cardIds: [sha.id], targets: [1] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.ok(s.players[1].hp <= 2, '酒+杀：吕布 hp 减2 或濒死');
});
