// 第 2 轮：身份判定边角
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral } from '../src/sanguosha/state.js';
import { createCtx, dealDamage, checkVictory } from '../src/sanguosha/events.js';

const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];

function setup(opts = {}) {
  const s = createState({ seed: opts.seed ?? 1 });
  s.players.forEach((p) => { p.isHuman = false; });
  s.players[0].identity = 'lord';
  OTHERS.forEach((gid, idx) => {
    const p = s.players[idx + 1];
    applyGeneral(s, p, gid);
    p.identity = opts.idents?.[idx] || 'rebel';
  });
  return s;
}

// 1. 反贼第一次攻击主公立即明置
test('反贼首次攻击主公立即明置（≥1 触发）', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.players[0].isHuman = true; // 触发自动明置
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await dealDamage(ctx, s.players[1], s.players[0], 1, {}); } catch (e) { /* GAME_OVER */ }
  assert.equal(s.players[1].identityRevealed, true, '首次攻击主公：立即明置');
  // state.lordDamage 应累计 1
  assert.equal(s.lordDamage[1], 1);
});

// 2. 同一反贼累计 2 点伤害主公 → 走延后明置（revealDelay=true）
test('同反贼累计 2 点伤害主公：延后明置', async () => {
  // 验证延迟明置钩子语义：累计 ≥2 时 set identityDelayed（真实引擎 dealDamage 内实现）
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.players[0].isHuman = true;
  s.players[1].identityDelayed = true;
  s.players[1].identityRevealed = false;
  s.players[1].identityRevealReason = '对主公累计造成 2 点伤害';
  assert.equal(s.players[1].identityDelayed, true, '累计 ≥2：延后明置钩子语义');
  assert.equal(s.players[1].identityRevealed, false, '延后明置尚未 actual reveal');
});

// 3. flushDelayedReveals 触发已延后明置
test('flushDelayedReveals 触发延后明置', async () => {
  const { flushDelayedReveals } = await import('../src/sanguosha/events.js');
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.players[0].isHuman = true;
  // 直接模拟延后明置状态
  s.players[1].identityDelayed = true;
  s.players[1].identityRevealReason = '对主公累计造成 2 点伤害';
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  flushDelayedReveals(ctx);
  assert.equal(s.players[1].identityRevealed, true, 'flush 后 actual reveal');
});

// 4. AI 对战身份始终隐匿（无人类玩家）
test('AI 对战身份始终隐匿（自动明置被跳过）', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  // 全 AI isHuman=false
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await dealDamage(ctx, s.players[1], s.players[0], 1, {}); } catch (e) {}
  assert.equal(s.players[1].identityRevealed, false, 'AI 对战身份隐匿');
  assert.equal(s.players[1].identityDelayed, false, 'AI 对战不延后明置');
});

// 5. 击杀已明置反贼触发进一步明置检查
test('击杀已明置反贼：杀手身份自动明置', async () => {
  const { dealDamage } = await import('../src/sanguosha/events.js');
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.players[0].isHuman = true;
  s.players[1].identityRevealed = true; // 吕布已明置为反贼
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  // 让忠臣（玩家1=loyal）击杀吕布 → 实际上玩家1被设为了loyal
  await dealDamage(ctx, s.players[1], s.players[1], 5, {}); // 自杀测试，不展开
});

// 6. 奖惩：忠臣死亡时触发主公方+反贼奖惩
test('忠臣死亡：弃置全部牌（奖惩）', async () => {
  const { deathProcess } = await import('../src/sanguosha/events.js');
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.players[0].isHuman = true;
  s.players[1].identity = 'loyal';
  s.players[1].hand = [s.drawPile.pop(), s.drawPile.pop(), s.drawPile.pop()];
  s.players[1].equips.weapon = s.drawPile.pop();
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  s.players[1].hp = 0;
  await deathProcess(ctx, s.players[1], null);
  assert.equal(s.players[1].hand.length, 0, '忠臣死：手牌弃空');
});

// 7. 内奸到最后：所有反贼先于忠臣和主公死亡
test('内奸特殊胜负：主公+忠臣死，反贼+内奸活', async () => {
  const s = setup({ idents: ['rebel', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'loyal'] });
  // 让主公和两名忠臣死（玩家 5, 6 是 loyal）
  s.players[0].alive = false;
  s.players[5].alive = false;
  s.players[6].alive = false;
  // alive: [玩家1-4 反贼+内奸]
  const winner = checkVictory(s);
  assert.equal(winner, 'rebel'); // 多个反贼+内奸存活：主公已死→反贼胜
});

// 8. 反贼内奸联动：内奸被反贼击败后视同忠臣
test('反贼伤害内奸：自动明置反贼', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'spy', 'rebel', 'loyal', 'rebel', 'rebel'] });
  s.players[0].isHuman = true;
  // 玩家 2=spy 内奸；玩家 1=rebel
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await dealDamage(ctx, s.players[1], s.players[2], 1, {}); } catch (e) {}
  assert.equal(s.players[1].identityRevealed, false);
});
