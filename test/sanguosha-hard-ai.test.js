import test from 'node:test';
import assert from 'node:assert/strict';
import { aiAnswer, bestEnemy } from '../src/sanguosha/ai.js';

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
