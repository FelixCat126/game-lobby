import test from 'node:test';
import assert from 'node:assert/strict';
import { aiAnswer, bestEnemy, predictedSide, publicRebelEstimate, loyaltyScore } from '../src/sanguosha/ai.js';
import { createState, applyGeneral } from '../src/sanguosha/state.js';
import { createCtx } from '../src/sanguosha/events.js';
import { resolveUse } from '../src/sanguosha/actions.js';

function player(seat, identity, revealed = true) {
  return { seat, identity, identityRevealed: revealed, apparentIdentity: null, hp: 3, maxHp: 4, hand: [], alive: true };
}

function state(players) {
  return { players, behavior: [], turnCount: 5, aiLevel: 3, rng: () => 0.5 };
}

test('三国杀大师反贼优先集火可直接获胜的主公', () => {
  const lord = player(0, 'lord'); const rebel = player(1, 'rebel'); const loyal = player(2, 'loyal');
  lord.hp = 2; loyal.hp = 1;
  const ctx = { state: state([lord, rebel, loyal]) };
  assert.equal(bestEnemy(ctx, rebel, [loyal, lord]).seat, 0);
});

test('三国杀大师不读取未公开身份排列', () => {
  const rebel = player(0, 'rebel');
  const a = player(1, 'loyal', false); const b = player(2, 'spy', false); const lord = player(3, 'lord');
  const s1 = state([rebel, a, b, lord]);
  const s2 = state([rebel, { ...a, identity: 'spy' }, { ...b, identity: 'loyal' }, lord]);
  const pick1 = bestEnemy({ state: s1 }, rebel, [a, b])?.seat;
  const pick2 = bestEnemy({ state: s2 }, rebel, [s2.players[1], s2.players[2]])?.seat;
  assert.equal(pick1, pick2);
});

test('三国杀大师低手牌时保留无懈应对普通拆桥', () => {
  const me = player(0, 'lord'); me.hand = [{ id: 99 }];
  const friend = player(1, 'loyal'); const enemy = player(2, 'rebel');
  const ctx = { state: state([me, friend, enemy]) };
  const q = { kind: 'wuxie', targetSeat: 1, userSeat: 2, trickName: '过河拆桥', nullifyIntent: true, options: [{ cardIds: [99] }] };
  assert.equal(aiAnswer(ctx, me, q), null);
  q.trickName = '乐不思蜀';
  assert.deepEqual(aiAnswer(ctx, me, q), q.options[0]);
});

test('公开反贼计数：所有难度一致，只用已亮身份与配额', () => {
  // 五人局：主公亮、两名反贼暗、内奸暗、忠臣暗 → 公开计数应为配额 2
  const lord = player(0, 'lord');
  const r1 = player(1, 'rebel', false);
  const r2 = player(2, 'rebel', false);
  const spy = player(3, 'spy', false);
  const loyal = player(4, 'loyal', false);
  for (const level of [1, 2, 3]) {
    const ctx = { state: { ...state([lord, r1, r2, spy, loyal]), aiLevel: level } };
    assert.equal(publicRebelEstimate(ctx), 2, `难度 ${level} 公开反贼计数应为 2`);
  }
  // 一名反贼阵亡亮身份 → 计数降为 1
  r1.alive = false;
  r1.identityRevealed = true;
  const ctx = { state: state([lord, r1, r2, spy, loyal]) };
  assert.equal(publicRebelEstimate(ctx), 1);
  // 八人局配额 4
  const eight = [player(0, 'lord')];
  for (let i = 1; i <= 2; i += 1) eight.push(player(i, 'loyal', false));
  for (let i = 3; i <= 6; i += 1) eight.push(player(i, 'rebel', false));
  eight.push(player(7, 'spy', false));
  assert.equal(publicRebelEstimate({ state: state(eight) }), 4);
});

test('内奸开局依据公开计数把主公当朋友，不再因计数为 0 敌视主公', () => {
  // 开局只有主公亮身份：公开反贼计数 = 配额 ≥ 2 → 主公视为友方
  const lord = player(0, 'lord');
  const spy = player(1, 'spy', false);
  const r1 = player(2, 'rebel', false);
  const r2 = player(3, 'rebel', false);
  const loyal = player(4, 'loyal', false);
  for (const level of [1, 2, 3]) {
    const ctx = { state: { ...state([lord, spy, r1, r2, loyal]), aiLevel: level } };
    assert.equal(predictedSide(ctx, spy, lord), 'friend', `难度 ${level} 内奸开局应视主公为友`);
  }
  // 两名反贼都已公开阵亡后：计数 0 → 主公转为敌人
  r1.alive = false; r1.identityRevealed = true;
  r2.alive = false; r2.identityRevealed = true;
  const ctx = { state: state([lord, spy, r1, r2, loyal]) };
  assert.equal(predictedSide(ctx, spy, lord), 'enemy');
});

test('仅交换未公开身份时内奸救桃判断不变', () => {
  const lord = player(0, 'lord');
  lord.hp = 0; lord.dyingSeat = 0;
  const spy = player(1, 'spy', false);
  spy.hand = [{ id: 7, sub: 'tao', name: '桃' }];
  const a = player(2, 'rebel', false);
  const b = player(3, 'loyal', false);
  const extra = player(4, 'loyal', false);
  const base = { kind: 'respond', need: 'tao', dyingSeat: 0, options: [{ cardIds: [7], as: '桃' }] };
  const q1 = { ...base };
  const q2 = { ...base };
  const s1 = { ...state([lord, spy, a, b, extra]), aiLevel: 3 };
  const s2 = { ...state([lord, spy, { ...a, identity: 'loyal' }, { ...b, identity: 'rebel' }, extra]), aiLevel: 3 };
  const ans1 = aiAnswer({ state: s1 }, spy, q1);
  const ans2 = aiAnswer({ state: s2 }, spy, q2);
  assert.deepEqual(ans1, ans2);
  assert.deepEqual(ans1, { cardIds: [7], as: '桃' }, '反贼配额未公开消耗完时内奸应救主公');
});

test('延后表象挂起期间用公开行为分而不是永久中立', () => {
  const lord = player(0, 'lord');
  const attacker = player(1, 'rebel', false);
  attacker.apparentDelayed = true; // 表象已触发但延后公布
  attacker.apparentPending = 'rebel';
  const ctx = { state: { ...state([lord, attacker]), behavior: [{ type: 'damage', src: 1, dst: 0, amount: 3, indirect: false }] } };
  assert.ok(predictedSide(ctx, lord, attacker) === 'enemy', '打过主公的角色在表象挂起期间也应被识别为敌人');
});

test('通用目标意图：受益优先给最需要补牌的友方，受损优先打敌方', () => {
  const me = player(0, 'loyal');
  const ally = player(1, 'loyal', false);
  ally.hp = 1;
  ally.apparentIdentity = 'loyal'; // 已公开行为友方
  const enemy = player(2, 'rebel', false);
  enemy.hp = 2;
  const enemy2 = player(3, 'rebel', false);
  const ctx = { state: state([me, ally, enemy, enemy2]) };
  const benefit = { kind: 'targets', tag: 'official:zhiyan', intent: 'benefit', candidates: [2, 1, 0], min: 1, max: 1 };
  assert.deepEqual(aiAnswer(ctx, me, benefit), [1], '受益目标优先给残血友方而不是敌方主公');
  const harm = { kind: 'targets', tag: 'official:pingkou', intent: 'harm', candidates: [1, 2, 3], min: 1, max: 1 };
  assert.deepEqual(aiAnswer(ctx, me, harm), [2], '受损目标优先给敌方');
});

test('锦囊行为证据：对主公拆顺/乐不思蜀会被主忠识别为敌意', async () => {
  const s = createState({ seed: 7 });
  s.phase = 'running';
  const rebel = s.players[1];
  s.players[0].identity = 'lord';
  rebel.identity = 'rebel';
  applyGeneral(s, rebel, 'guanyu');
  const chai = s.drawPile.find((card) => card.sub === 'chai');
  assert.ok(chai);
  rebel.hand.push(chai);
  const ctx = createCtx(s, { wait: async () => {}, onState() {}, isAborted() {}, log() {}, askHuman: async () => null });
  await resolveUse(ctx, rebel, { cardIds: [chai.id], targets: [0] });
  assert.equal(predictedSide(ctx, s.players[0], rebel), 'enemy');
});

test('装忠不是永久护身符：持续攻击主公时行为分可以推翻表象', () => {
  const lord = player(0, 'lord');
  const spy = player(1, 'spy', false);
  spy.apparentIdentity = 'loyal';
  const s = state([lord, spy]);
  for (let i = 0; i < 3; i += 1) s.behavior.push({ type: 'trick', src: 1, dst: 0, amount: 1, hostile: true, sub: 'chai' });
  assert.ok(loyaltyScore({ state: s }, spy) < 0);
  assert.equal(predictedSide({ state: s }, lord, spy), 'enemy');
});

test('大师主动技：有更高收益技能时先发动战绝，单体目标优先给残血主公', () => {
  const s = createState({ seed: 9 });
  s.phase = 'running';
  s.aiLevel = 3;
  const player = s.players[1];
  s.players[0].identity = 'lord';
  player.identity = 'rebel';
  applyGeneral(s, player, 'liuchen');
  player.hand = [{ id: 900, sub: 'tao', name: '桃', type: 'basic', suit: '♥', rank: 7 }];
  const ctx = createCtx(s, { wait: async () => {}, onState() {}, isAborted() {}, log() {}, askHuman: async () => null });
  const action = aiAnswer(ctx, player, { kind: 'play' });
  assert.equal(action.type, 'skill');
  assert.equal(action.skill, 'zhanjue');

  const lord = s.players[0];
  applyGeneral(s, lord, 'caocao');
  lord.hp = 1;
  const loyal = s.players[1];
  loyal.identity = 'loyal';
  const target = aiAnswer(ctx, loyal, { kind: 'target', candidates: [0, 1] });
  assert.equal(target, 0, '遗计等单体目标应给残血主公');
});
