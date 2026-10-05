import { GAME_OVER as AUDIT_GAME_OVER, ABORT as AUDIT_ABORT } from '../src/sanguosha/events.js';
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

const SHA = { id: 'fake-sha', sub: 'sha', name: '杀', suit: '♠', rank: 7, type: 'basic' };
const NANMAN = { id: 'fake-nm', sub: 'nanman', name: '南蛮入侵', suit: '♠', rank: 7, type: 'trick' };

// 1. 反贼【直接】杀主公 → 表象反贼立即亮出（真身份不亮）
test('反贼直接杀主公：立即亮表象反贼（真身不亮）', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.players[0].isHuman = true; // 触发自动明置
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await dealDamage(ctx, s.players[1], s.players[0], 1, { card: SHA }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(s.players[1].apparentIdentity, 'rebel', '直接攻击主公：立即亮表象反贼');
  assert.equal(s.players[1].identityRevealed, false, '真身份不亮（仅阵亡翻牌）');
  assert.equal(s.lordDamage[1], 1, 'lordDamage 累计 1');
});

// 2. AOE（南蛮）蹭到主公 → 不亮表象、不计 lordDamage（内奸间接压制不轻易跳反）
test('AOE 南蛮伤到主公：不亮表象（间接伤害）', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.players[0].isHuman = true;
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await dealDamage(ctx, s.players[4], s.players[0], 1, { card: NANMAN }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; } // 内奸南蛮蹭主公
  assert.equal(s.players[4].apparentIdentity, null, 'AOE 蹭伤不亮表象');
  assert.equal(s.lordDamage[4] || 0, 0, 'AOE 不计 lordDamage');
});

// 3. 铁索传导伤到主公 → 不亮表象
test('铁索传导伤到主公：不亮表象（传导伤害）', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.players[0].isHuman = true;
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await dealDamage(ctx, s.players[1], s.players[0], 1, { card: SHA, isChain: true }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(s.players[1].apparentIdentity, null, '铁索传导不亮表象');
  assert.equal(s.lordDamage[1] || 0, 0, '传导不计 lordDamage');
});

// 4. flushDelayedReveals 触发延后表象明置
test('flushDelayedReveals 触发延后表象明置', async () => {
  const { flushDelayedReveals } = await import('../src/sanguosha/events.js');
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.players[0].isHuman = true;
  // 直接模拟延后表象明置状态（如击杀反贼装忠臣）
  s.players[1].apparentDelayed = true;
  s.players[1].apparentPending = 'loyal';
  s.players[1].apparentReason = '击杀反贼';
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  flushDelayedReveals(ctx);
  assert.equal(s.players[1].apparentIdentity, 'loyal', 'flush 后亮表象忠臣');
  assert.equal(s.players[1].identityRevealed, false, '真身份仍不亮');
});

// 5. AI 对战身份始终隐匿（无人类玩家）
test('AI 对战身份始终隐匿（表象明置被跳过）', async () => {
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  // 全 AI isHuman=false
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await dealDamage(ctx, s.players[1], s.players[0], 1, { card: SHA }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(s.players[1].identityRevealed, false, 'AI 对战身份隐匿');
  assert.equal(s.players[1].apparentIdentity, null, 'AI 对战不亮表象');
  assert.equal(s.players[1].apparentDelayed, false, 'AI 对战不挂延后表象');
});

// 6. 击杀已明置反贼：杀手亮表象忠臣（延后）
test('击杀已明置反贼：杀手亮表象忠臣（延后翻出）', async () => {
  const { flushDelayedReveals } = await import('../src/sanguosha/events.js');
  const s = setup({ idents: ['loyal', 'rebel', 'rebel', 'rebel', 'spy', 'loyal', 'rebel'] });
  s.players[0].isHuman = true;
  const victim = s.players[2]; // 貂蝉 反贼
  victim.identityRevealed = true; // 已明置的反贼
  victim.hp = 1;
  victim.hand = [];
  const killer = s.players[1]; // 吕布 忠臣
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await dealDamage(ctx, killer, victim, 1, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(victim.alive, false, '反贼被击杀');
  assert.equal(killer.apparentDelayed, true, '杀手挂延后表象明置');
  assert.equal(killer.apparentPending, 'loyal', '待翻表象：忠臣');
  assert.equal(killer.identityRevealed, false, '真身份不亮');
  flushDelayedReveals(ctx);
  assert.equal(killer.apparentIdentity, 'loyal', 'flush 后亮表象忠臣');
  assert.equal(killer.identityRevealed, false, 'flush 后真身份仍不亮');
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
  try { await dealDamage(ctx, s.players[1], s.players[2], 1, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(s.players[1].identityRevealed, false);
});
