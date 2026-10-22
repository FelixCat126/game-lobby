// 三国杀引擎单测
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildDeck, isRed, isBlack, cardLabel } from '../src/sanguosha/cards.js';
import { GENERALS, findGeneral } from '../src/sanguosha/generals.js';
import {
  createState, createRng, assignIdentities, lordPlayer, applyGeneral,
  baseDistance, distanceTo, inAttackRange
} from '../src/sanguosha/state.js';
import { createCtx, checkVictory, dealDamage, judge, requireResponse, askWuxie, GAME_OVER } from '../src/sanguosha/events.js';
import { convertOptions, targetFilter, fireSkillHooks } from '../src/sanguosha/skills.js';
import { cardUseInfo } from '../src/sanguosha/moves.js';
import { runGame, applyIdentityChoice, dealOffer } from '../src/sanguosha/actions.js';
import { loyaltyScore, predictedSide } from '../src/sanguosha/ai.js';

const SILENT_IO = { log() {}, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null };

// ---------- 牌堆 ----------

test('牌堆共 143 张（标准 106 含五谷×2 + 军争 37 含火杀5雷杀9）且 id 唯一', () => {
  const deck = buildDeck();
  assert.equal(deck.length, 143);
  assert.equal(new Set(deck.map((c) => c.id)).size, 143);
});

test('关键牌张数与标准版一致', () => {
  const deck = buildDeck();
  const count = (sub) => deck.filter((c) => c.sub === sub).length;
  assert.equal(count('sha'), 44); // 标准 30 + 军争火杀 5 + 雷杀 9
  assert.equal(count('shan'), 15);
  assert.equal(count('tao'), 8);
  assert.equal(count('wuxie'), 4);
  assert.equal(count('chai'), 6);
  assert.equal(count('shunshou'), 5);
  assert.equal(count('juedou'), 3);
  assert.equal(count('lebusishu'), 3);
  assert.equal(count('shandian'), 2);
  assert.equal(count('bagua'), 2);
  assert.equal(count('horsePlus'), 3);
  assert.equal(count('horseMinus'), 3);
});

test('全部 80 名武将定义完整且无重复', () => {
  assert.equal(GENERALS.length, 113);
  const seen = new Set();
  for (const g of GENERALS) {
    assert.ok(g.name && g.faction && g.hp >= 3, `${g.name} 定义不完整`);
    assert.ok(g.skills.length >= 1);
    assert.ok(findGeneral(g.id), `${g.id} 查不到`);
    assert.ok(!seen.has(g.id), `${g.id} 重复定义`);
    seen.add(g.id);
  }
});

test('红黑花色判断', () => {
  const deck = buildDeck();
  for (const c of deck) {
    assert.equal(isRed(c), c.suit === '♥' || c.suit === '♦');
    assert.equal(isBlack(c), c.suit === '♠' || c.suit === '♣');
  }
});

// ---------- 距离 ----------

// 固定武将场景：0 主公刘备 / 1 忠关羽 / 2 反陆逊 / 3 反张飞 / 4 反马超 / 5 反诸葛亮 / 6 间司马懿 / 7 忠貂蝉
const SCENARIO_SEATS = [
  ['lord', 'liubei'], ['loyal', 'guanyu'], ['rebel', 'luxun'], ['rebel', 'zhangfei'],
  ['rebel', 'machao'], ['rebel', 'zhugeliang'], ['spy', 'simayi'], ['loyal', 'diaochan']
];

function makeScenario() {
  const state = createState({ seed: 2026 });
  state.players.forEach((p, i) => {
    const [identity, generalId] = SCENARIO_SEATS[i];
    p.identity = identity;
    p.identityRevealed = i === 0;
    applyGeneral(state, p, generalId);
  });
  state.players.forEach((p) => { p.isHuman = false; });
  return state;
}

test('八人环距离取顺逆时针较短者', () => {
  const state = makeScenario();
  assert.equal(baseDistance(state, 0, 1), 1);
  assert.equal(baseDistance(state, 0, 4), 4);
  assert.equal(baseDistance(state, 0, 7), 1);
});

test('坐骑与马术修正距离', () => {
  const state = makeScenario();
  // 马超(座4)有马术：4 → 0 基础距离 4，马术 -1 → 3
  const machao = state.players[4];
  assert.equal(findGeneral(machao.general).id, 'machao');
  assert.equal(distanceTo(state, 4, 0), 3);
  assert.equal(distanceTo(state, 0, 4), 4); // 马术只作用于自己作为起点
  // 给 0 装 +1 马 → 5；再给马超装 -1 马 → 4
  const [plusHorse] = state.drawPile.filter((c) => c.sub === 'horsePlus');
  const [minusHorse] = state.drawPile.filter((c) => c.sub === 'horseMinus');
  state.players[0].equips.horsePlus = plusHorse;
  assert.equal(distanceTo(state, 4, 0), 4);
  machao.equips.horseMinus = minusHorse;
  assert.equal(distanceTo(state, 4, 0), 3);
});

test('攻击范围由武器决定', () => {
  const state = makeScenario();
  const p0 = state.players[0];
  assert.ok(!inAttackRange(state, 0, 4)); // 空手范围 1，0→4 距离 4
  p0.equips.weapon = state.drawPile.find((c) => c.sub === 'guanshi'); // 贯石斧范围 3
  assert.ok(inAttackRange(state, 0, 5)); // 0→5 距离 3
  assert.ok(!inAttackRange(state, 0, 4)); // 距离 4 超出范围 3
  p0.equips.weapon = state.drawPile.find((c) => c.sub === 'qilin'); // 麒麟弓范围 5
  assert.ok(inAttackRange(state, 0, 4));
});

// ---------- 胜负判定 ----------

test('主公死亡时胜负判定', () => {
  const state = makeScenario();
  // 全场只剩主公和内奸 → 内奸胜
  state.players.forEach((p) => { if (p.identity !== 'lord' && p.identity !== 'spy') p.alive = false; });
  state.players[6].alive = true; // spy
  assert.equal(checkVictory(state), null); // 主公还活着
  state.players[0].alive = false;
  assert.equal(checkVictory(state), 'spy');
  // 有反贼存活时主公死 → 反贼胜
  const state2 = makeScenario();
  state2.players[0].alive = false;
  assert.equal(checkVictory(state2), 'rebel');
  // 反贼与内奸全灭 → 主公胜
  const state3 = makeScenario();
  state3.players.forEach((p) => { if (p.identity === 'rebel' || p.identity === 'spy') p.alive = false; });
  assert.equal(checkVictory(state3), 'lord');
});

// ---------- 伤害 / 濒死 / 奖惩 ----------

test('杀死反贼摸 3 张（濒死无人救）', async () => {
  const state = makeScenario();
  const ctx = createCtx(state, SILENT_IO);
  const lord = state.players[0];
  const rebel = state.players[2];
  rebel.hand = [];
  const before = lord.hand.length;
  await dealDamage(ctx, lord, rebel, 99, {});
  assert.equal(rebel.alive, false);
  assert.equal(lord.hand.length, before + 3);
});

test('主公杀死忠臣弃全部牌', async () => {
  const state = makeScenario();
  const ctx = createCtx(state, SILENT_IO);
  const lord = state.players[0];
  const loyal = state.players[1];
  loyal.hand = [];
  lord.hand = state.drawPile.splice(-4);
  lord.equips.weapon = state.drawPile.pop();
  await dealDamage(ctx, lord, loyal, 99, {});
  assert.equal(loyal.alive, false);
  assert.equal(lord.hand.length, 0);
  assert.equal(lord.equips.weapon, null);
});

test('濒死求桃：有桃即救回', async () => {
  const state = makeScenario();
  const ctx = createCtx(state, SILENT_IO);
  const rebel = state.players[2];
  const mate = state.players[3];
  const tao = state.drawPile.find((c) => c.sub === 'tao');
  mate.hand = [tao];
  // 让 3 号（反贼）认出 2 号是同伙：2 号攻击过主公
  state.behavior.push({ type: 'damage', src: 2, dst: 0, amount: 9, turn: 1 });
  await dealDamage(ctx, state.players[0], rebel, 3, {}); // 陆逊 3 血扣 3 → 濒死，一张桃救回
  assert.equal(rebel.alive, true);
  assert.ok(rebel.hp >= 1);
  assert.equal(mate.hand.length, 0);
  assert.equal(state.discardPile.includes(tao), true);
});

// ---------- 判定 / 无懈可击 ----------

test('判定返回牌与 ok 标记', async () => {
  const state = makeScenario();
  const ctx = createCtx(state, SILENT_IO);
  const p = state.players[1];
  // 强制牌堆顶为红桃 → 八卦阵判定成功
  const heart = state.drawPile.find((c) => c.suit === '♥');
  state.drawPile.splice(state.drawPile.indexOf(heart), 1);
  state.drawPile.push(heart);
  const j = await judge(ctx, p, '八卦阵', (c) => c.suit === '♥');
  assert.equal(j.card.id, heart.id);
  assert.equal(j.ok, true);
});

test('无懈可击可抵消锦囊（AI 对敌方无中使用无懈）', async () => {
  const state = makeScenario();
  const ctx = createCtx(state, SILENT_IO);
  const user = state.players[2]; // rebel
  const target = state.players[3]; // rebel 同伙，改为忠臣视角
  user.hand = [state.drawPile.find((c) => c.sub === 'wuzhong')];
  const wuxie = state.drawPile.find((c) => c.sub === 'wuxie');
  target.hand = [wuxie];
  target.identity = 'loyal';
  target.identityRevealed = false;
  // 让 2 号在 3 号（忠臣）眼里成为敌人：多次攻击主公
  for (let i = 0; i < 5; i++) state.behavior.push({ type: 'damage', src: 2, dst: 0, amount: 1, turn: 1 });
  const trick = { sub: 'wuzhong', name: '无中生有' };
  const nullified = await askWuxie(ctx, trick, target, user);
  assert.equal(nullified, true);
  assert.equal(state.discardPile.includes(wuxie), true);
});

// ---------- 转化技能 ----------

test('关羽武圣：红色牌可当杀', () => {
  const state = makeScenario();
  const ctx = createCtx(state, SILENT_IO);
  const guanyuSeat = state.players.findIndex((p) => p.general === 'guanyu');
  assert.ok(guanyuSeat >= 0, '场景中应有关羽');
  const guanyu = state.players[guanyuSeat];
  const heartCard = { id: 't1', sub: 'tao', name: '桃', suit: '♥', rank: 5, type: 'basic' };
  const spadeSha = { id: 't2', sub: 'sha', name: '杀', suit: '♠', rank: 7, type: 'basic' };
  guanyu.hand = [heartCard, spadeSha];
  const opts = convertOptions(ctx, guanyu, 'sha', {});
  assert.ok(opts.some((o) => o.cardIds.includes('t1') && o.via === '武圣'));
  assert.ok(opts.some((o) => o.cardIds.includes('t2') && !o.via));
});

test('空城：无手牌不能成为杀目标', () => {
  const state = makeScenario();
  const ctx = createCtx(state, SILENT_IO);
  const zhugeSeat = state.players.findIndex((p) => p.general === 'zhugeliang');
  const zhuge = state.players[zhugeSeat];
  zhuge.hand = [];
  assert.equal(targetFilter(ctx, state.players[0], '杀', zhuge), '空城');
  zhuge.hand = [state.drawPile[0]];
  assert.equal(targetFilter(ctx, state.players[0], '杀', zhuge), null);
});

test('谦逊：陆逊不能被顺手牵羊', () => {
  const state = makeScenario();
  const ctx = createCtx(state, SILENT_IO);
  const luxunSeat = state.players.findIndex((p) => p.general === 'luxun');
  const luxun = state.players[luxunSeat];
  assert.equal(targetFilter(ctx, state.players[0], '顺手牵羊', luxun), '谦逊');
  assert.equal(targetFilter(ctx, state.players[0], '乐不思蜀', luxun), '谦逊');
  assert.equal(targetFilter(ctx, state.players[0], '决斗', luxun), null);
});

test('杀的目标与次数限制', () => {
  const state = makeScenario();
  const ctx = createCtx(state, SILENT_IO);
  const p0 = state.players[0];
  const sha = { id: 's1', sub: 'sha', name: '杀', suit: '♠', rank: 7, type: 'basic' };
  p0.hand = [sha];
  const info = cardUseInfo(ctx, p0, sha);
  assert.equal(info.ok, true);
  assert.equal(info.max, 1);
  assert.ok(info.targets.includes(1));
  assert.ok(!info.targets.includes(4)); // 距离 4 超出攻击范围 1
  // 再出杀被限制
  p0.turnFlags.shaUsed = 1;
  const info2 = cardUseInfo(ctx, p0, sha);
  assert.equal(info2.ok, false);
  // 张飞咆哮解除限制
  const zhangfeiSeat = state.players.findIndex((p) => p.general === 'zhangfei');
  const zhangfei = state.players[zhangfeiSeat];
  zhangfei.hand = [sha];
  zhangfei.turnFlags.shaUsed = 2;
  assert.equal(cardUseInfo(ctx, zhangfei, sha).ok, true);
});

// ---------- AI 身份推断 ----------

test('攻击主公的角色倾向分下降', () => {
  const state = makeScenario();
  const ctx = createCtx(state, SILENT_IO);
  const attacker = state.players[4];
  const lord = state.players[0];
  state.behavior.push({ type: 'damage', src: 4, dst: 0, amount: 1, turn: 1 });
  const s1 = loyaltyScore(ctx, attacker);
  assert.ok(s1 < 0);
  assert.equal(predictedSide(ctx, lord, attacker), 'enemy');
});

// ---------- 技能钩子归属（集智 / 枭姬） ----------

function makeTwoPlayerScenario(generalA, generalB) {
  const state = createState({ seed: 77 });
  state.players.forEach((p) => { p.isHuman = false; });
  state.players[0].identity = 'rebel';
  applyGeneral(state, state.players[0], generalA);
  state.players[1].identity = 'lord';
  state.players[1].identityRevealed = true;
  applyGeneral(state, state.players[1], generalB);
  state.turnSeat = 0;
  return state;
}

test('集智只在黄月英自己使用锦囊时摸牌', async () => {
  const state = makeTwoPlayerScenario('huangyueying', 'caocao');
  const ctx = createCtx(state, SILENT_IO);
  const yueying = state.players[0];
  const before = yueying.hand.length;
  // 曹操用锦囊 → 黄月英不触发
  await fireSkillHooks(ctx, 'afterTrick', { user: state.players[1], card: { sub: 'wuzhong' } });
  assert.equal(yueying.hand.length, before);
  // 黄月英自己用锦囊 → 摸 1
  await fireSkillHooks(ctx, 'afterTrick', { user: yueying, card: { sub: 'wuzhong' } });
  assert.equal(yueying.hand.length, before + 1);
});

test('枭姬只在孙尚香失去自己装备时摸牌', async () => {
  const state = makeTwoPlayerScenario('sunshangxiang', 'lvbu');
  const ctx = createCtx(state, SILENT_IO);
  const sxx = state.players[0];
  const before = sxx.hand.length;
  // 别人掉装备 → 不触发
  state.players[1].equips.armor = state.drawPile.find((c) => c.sub === 'bagua');
  ctx.unequip(state.players[1], 'armor');
  assert.equal(sxx.hand.length, before);
  // 自己掉装备 → 摸 2
  sxx.equips.weapon = state.drawPile.find((c) => c.sub === 'qinggang');
  ctx.unequip(sxx, 'weapon');
  assert.equal(sxx.hand.length, before + 2);
});

test('无懈可击不询问手里没有无懈的玩家（含人类）', async () => {
  const state = makeTwoPlayerScenario('zhaoyun', 'lvbu');
  state.players[0].isHuman = true;
  let askedCount = 0;
  const io = {
    ...SILENT_IO,
    askHuman: async (q) => {
      if (q.kind === 'wuxie') askedCount++;
      return null;
    }
  };
  const ctx = createCtx(state, io);
  const trick = { sub: 'wuzhong', name: '无中生有' };
  await askWuxie(ctx, trick, state.players[1], state.players[1]);
  assert.equal(askedCount, 0);
  // 手里有无懈时才询问
  const wuxie = state.drawPile.find((c) => c.sub === 'wuxie');
  state.players[0].hand = [wuxie];
  await askWuxie(ctx, trick, state.players[1], state.players[1]);
  assert.equal(askedCount, 1);
});

// ---------- 开局设置（身份手动指定 / 换一批） ----------

test('手动选身份与持有者互换且全场配比不变', async () => {
  const state = createState({ seed: 5 });
  assignIdentities(state);
  state.players[0].isHuman = true;
  const before = {};
  for (const p of state.players) before[p.identity] = (before[p.identity] || 0) + 1;

  applyIdentityChoice(state, 'lord');
  assert.equal(state.players[0].identity, 'lord');
  const after = {};
  for (const p of state.players) after[p.identity] = (after[p.identity] || 0) + 1;
  assert.deepEqual(after, before);
  // 新主公明置，原主公收回
  assert.equal(state.players[0].identityRevealed, true);
  const oldLord = state.players.find((p) => p !== state.players[0] && p.identity === 'lord');
  assert.equal(oldLord, undefined); // 主公已换成玩家

  applyIdentityChoice(state, 'spy');
  assert.equal(state.players[0].identity, 'spy');
  const after2 = {};
  for (const p of state.players) after2[p.identity] = (after2[p.identity] || 0) + 1;
  assert.deepEqual(after2, before);
});

test('换一批从剩余池发牌且数量正确', () => {
  const state = createState({ seed: 6 });
  const taken = ['liubei', 'caocao', 'sunquan'];
  const offer = dealOffer(state, taken, 3);
  assert.equal(offer.length, 3);
  for (const id of offer) assert.ok(!taken.includes(id));
  const offer5 = dealOffer(state, [], 5);
  assert.equal(offer5.length, 5);
  assert.equal(new Set(offer5).size, 5);
});

// ---------- 全 AI 自对弈回归 ----------

test('全 AI 自对弈能完整跑完一局', async () => {
  for (const seed of [11, 22, 33]) {
    const state = createState({ seed });
    state.players.forEach((p) => { p.isHuman = false; });
    const result = await runGame(state, SILENT_IO);
    assert.equal(state.phase, 'gameOver');
    assert.ok(['lord', 'rebel', 'spy', 'timeout'].includes(state.winner), `winner=${state.winner}`);
    assert.ok(state.turnCount >= 1);
  }
});

test('中止标记可以打断游戏', async () => {
  const state = createState({ seed: 9 });
  state.players.forEach((p) => { p.isHuman = false; });
  let aborted = false;
  const io = {
    ...SILENT_IO,
    isAborted: () => aborted,
    wait: async () => { aborted = true; }
  };
  const result = await runGame(state, io);
  assert.deepEqual(result, { aborted: true });
});

test('借刀杀人：两段目标通过出牌校验（修复前会被引擎拒收）', async () => {
  const { createState, applyGeneral } = await import('../src/sanguosha/state.js');
  const { createCtx } = await import('../src/sanguosha/events.js');
  const { buildPlayQuestion, resolveUse } = await import('../src/sanguosha/actions.js');
  const s = createState({ seed: 424242, playerCount: 4 });
  s.phase = 'running'; s.activePhase = 'play'; s.turnSeat = 0;
  ['guanyu', 'zhangliao', 'xuchu', 'sunquan'].forEach((g, i) => applyGeneral(s, s.players[i], g));
  const grab = (sub) => s.drawPile.splice(s.drawPile.findIndex((c) => c.sub === sub), 1)[0];
  const me = s.players[0];
  me.isHuman = true;
  me.hand = [grab('jiedao'), grab('sha')];
  s.players[1].equips.weapon = grab('qinggang');
  const io = { log() {}, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null };
  const ctx = createCtx(s, io);
  const q = buildPlayQuestion(ctx, me);
  const hint = q.hints.find((h) => h.cardId === me.hand[0].id);
  assert.ok(hint.ok && hint.victims, '借刀提示应带 victims');
  assert.ok(hint.targets.includes(1), '持械者应在候选目标里');
  assert.ok(hint.victims[1].includes(2), '许褚应在张辽可杀范围内');

  // 出牌校验等价路径：resolveUse 可结算两段目标（修复前 validatePlayAnswer 会拒收次目标）
  const hpBefore = s.players[2].hp;
  s.players[1].hand = [grab('sha')]; // 张辽有杀 → 应向许褚出杀
  await resolveUse(ctx, me, { cardIds: [me.hand[0].id], targets: [1, 2] });
  assert.ok(s.players[2].hp < hpBefore, '持械者出杀后许褚应掉血');
});

test('借刀杀人完整结算：持械者出杀则杀受害者，否则交出武器', async () => {
  const { createState, applyGeneral } = await import('../src/sanguosha/state.js');
  const { createCtx } = await import('../src/sanguosha/events.js');
  const { resolveUse } = await import('../src/sanguosha/actions.js');
  const s = createState({ seed: 424243, playerCount: 4 });
  s.phase = 'running'; s.activePhase = 'play'; s.turnSeat = 0;
  ['guanyu', 'zhangliao', 'xuchu', 'sunquan'].forEach((g, i) => applyGeneral(s, s.players[i], g));
  const grab = (sub) => s.drawPile.splice(s.drawPile.findIndex((c) => c.sub === sub), 1)[0];
  const me = s.players[0];
  me.hand = [grab('jiedao')];
  s.players[1].equips.weapon = grab('qinggang');
  s.players[1].hand = []; // 张辽无杀 → 应交武器
  const hpBefore = s.players[2].hp;
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null });
  await resolveUse(ctx, me, { cardIds: [me.hand[0].id], targets: [1, 2] });
  assert.equal(s.players[1].equips.weapon, null, '持械者无杀应交出武器');
  assert.ok(me.hand.some((c) => c.sub === 'qinggang'), '武器应到我手里');
  assert.equal(s.players[2].hp, hpBefore, '未出杀则受害者不掉血');
});
