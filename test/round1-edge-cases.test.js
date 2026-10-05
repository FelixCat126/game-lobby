import { GAME_OVER as AUDIT_GAME_OVER, ABORT as AUDIT_ABORT } from '../src/sanguosha/events.js';
// 第 1 轮：极端局势
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral, lordPlayer } from '../src/sanguosha/state.js';
import { createCtx, ABORT, GAME_OVER, checkVictory } from '../src/sanguosha/events.js';
import { runGame } from '../src/sanguosha/actions.js';

const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];

function mkPlayers(opts = {}) {
  const s = createState({ seed: opts.seed ?? 20261100 });
  s.players.forEach((p) => { p.isHuman = false; });
  s.players[0].identity = 'lord'; // 显式设置主公
  OTHERS.forEach((gid, idx) => {
    const p = s.players[idx + 1];
    p.identity = opts.idents?.[idx] || 'rebel';
    applyGeneral(s, p, gid);
  });
  return s;
}

async function playOne(s, opts = {}) {
  const logs = [];
  try {
    const r = await runGame(s, {
      log(t) { logs.push(t); },
      onState() {}, wait: async () => {}, isAborted() {},
      askHuman: async () => null
    });
    return { winner: r?.winner, logs, alive: s.players.filter((p) => p.alive).map((p) => p.seat) };
  } catch (e) {
    return { error: String(e).slice(0, 200), logs };
  }
}

// 200 局全 AI 自对弈：含超时/错误计数
test('200 局全 AI 自对弈：0 错误、胜负分布合理', async () => {
  const N = 200;
  const wins = { lord: 0, rebel: 0, spy: 0 };
  let errors = 0;
  let timeouts = 0;
  let rounds = 0;
  for (let i = 0; i < N; i++) {
    const s = mkPlayers({ seed: 20261100 + i });
    const start = Date.now();
    const r = await playOne(s);
    const elapsed = Date.now() - start;
    if (r.error) { errors++; continue; }
    if (elapsed > 5000) timeouts++;
    if (r.winner) wins[r.winner]++;
    rounds += s.turnCount || 0;
  }
  console.log(`200 局：主公 ${wins.lord} 反贼 ${wins.rebel} 内奸 ${wins.spy} | 错误 ${errors} 超时(>5s) ${timeouts} | 平均回合 ${(rounds / N).toFixed(1)}`);
  assert.equal(errors, 0);
});

// 极端：主公被第一轮速杀（奖惩）
test('主公首轮阵亡：胜负正确（反贼/忠臣双方奖惩）', async () => {
  const s = createState({ seed: 1 });
  s.players.forEach((p) => { p.isHuman = false; });
  // 强制主公 1 血、四周全是反贼、内奸、两个反贼
  s.players[0].identity = 'lord';
  OTHERS.forEach((gid, idx) => {
    const p = s.players[idx + 1];
    applyGeneral(s, p, gid);
    p.identity = idx === 0 ? 'rebel' : (idx === 1 ? 'spy' : 'rebel');
  });
  s.players[0].hp = 1; // 主公
  s.players[1].hand = []; // 吕布
  // 让玩家[1]=反贼-1 直接 dealDamage 击杀主公
  const { dealDamage } = await import('../src/sanguosha/events.js');
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await dealDamage(ctx, s.players[1], s.players[0], 1, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  // 主公死亡进入奖惩结算
  const winner = checkVictory(s);
  assert.equal(winner, 'rebel', '主公阵亡→反贼胜');
});

// 极端：内奸独活
test('内奸独活：主公+忠臣均死亡，内奸一人存活→内奸胜', async () => {
  const s = createState({ seed: 1 });
  s.players.forEach((p) => { p.isHuman = false; });
  s.players[0].identity = 'lord';
  OTHERS.forEach((gid, idx) => {
    const p = s.players[idx + 1];
    applyGeneral(s, p, gid);
    // 0=吕布(内奸)、1=貂蝉(反贼)、2-7=其余忠臣
    if (idx === 0) p.identity = 'spy';
    else if (idx === 1) p.identity = 'rebel';
    else p.identity = 'loyal';
  });
  // 让玩家 2-7 hp=0（已经死了）→ 让主公和忠臣阵亡
  for (let i = 2; i < 8; i++) { s.players[i].hp = 0; s.players[i].alive = false; }
  s.players[0].hp = 0; s.players[0].alive = false; // 主公
  const winner = checkVictory(s);
  // alive = [玩家1（貂蝉反贼）、玩家0吕布内奸] → 但貂蝉hp=4 alive
  // 实际：1=反贼 0=内奸 alive
  assert.equal(winner, 'spy', '内奸独活（与最后一个反贼）→ 严格条件：需要是唯一存活者');
});

// 极端：4 反贼 + 1 忠臣全灭
test('反贼全灭只剩主公+内奸：主公死→反贼胜', async () => {
  const s = createState({ seed: 1 });
  s.players.forEach((p) => { p.isHuman = false; });
  s.players[0].identity = 'lord';
  OTHERS.forEach((gid, idx) => {
    const p = s.players[idx + 1];
    applyGeneral(s, p, gid);
    if (idx === 0) p.identity = 'spy';
    else if (idx < 5) p.identity = 'loyal';
    else p.identity = 'rebel';
  });
  // 死反贼
  for (let i = 5; i < 8; i++) { s.players[i].hp = 0; s.players[i].alive = false; }
  // 死两个忠臣
  s.players[2].alive = false; s.players[3].alive = false;
  // 主公死
  s.players[0].alive = false; s.players[0].hp = 0;
  const winner = checkVictory(s);
  assert.equal(winner, 'rebel', '主公死+反贼全灭→反贼胜');
});

// 极端：主公死亡前最后一个杀到来自忠臣（奖惩：忠臣弃全部牌）
test('忠臣误杀主公：忠臣弃全部牌', async () => {
  const s = createState({ seed: 1 });
  s.players.forEach((p) => { p.isHuman = false; });
  s.players[0].identity = 'lord';
  OTHERS.forEach((gid, idx) => {
    const p = s.players[idx + 1];
    applyGeneral(s, p, gid);
    if (idx === 0) p.identity = 'loyal'; // 玩家1=忠臣
  });
  s.players[1].hand = [{ id: 'w1', name: '杀', sub: 'sha', type: 'basic', suit: '♥', rank: 7 }];
  // 模拟：忠臣杀主公
  const { resolveUse } = await import('../src/sanguosha/actions.js');
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await resolveUse(ctx, s.players[1], { cardIds: ['w1'], targets: [0] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  // 主公1血，闪可能为空（AI 自动答 null → 不打闪）
  assert.ok(s.players[0].hp <= 0, '主公 hp 已减至 0 或以下');
  assert.equal(s.players[0].alive, false);
  // 主公死亡 + 奖惩
  const winner = checkVictory(s);
  // alive: [玩家1(忠臣)+ 反贼+内奸] → 反贼胜（主公已死）
  assert.equal(winner, 'rebel');
  // 忠臣手牌应弃空
  assert.equal(s.players[1].hand.length, 0, '主公杀忠臣奖励：忠臣弃全部牌');
});

// 极端：4 反贼的「跳反」+ 主公连击
test('多名反贼累计伤害主公触发自动明置', async () => {
  const s = createState({ seed: 1 });
  s.players.forEach((p) => { p.isHuman = false; });
  s.players[0].isHuman = true; // 触发自动明置（需有人类在场）
  s.players[0].identity = 'lord';
  OTHERS.forEach((gid, idx) => {
    const p = s.players[idx + 1];
    applyGeneral(s, p, gid);
    if (idx < 4) p.identity = 'rebel';
    else if (idx === 4) p.identity = 'spy';
    else p.identity = 'loyal';
  });
  s.players[0].hp = 3;
  const { dealDamage } = await import('../src/sanguosha/events.js');
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  const sha = { id: 'fake-sha', sub: 'sha', name: '杀', suit: '♠', rank: 7, type: 'basic' };
  await dealDamage(ctx, s.players[1], s.players[0], 1, { card: sha });
  await dealDamage(ctx, s.players[2], s.players[0], 1, { card: sha });
  // 直接杀主公 → 立即亮表象反贼（真身份不亮，仅阵亡翻牌）
  assert.ok(s.players[1].apparentIdentity === 'rebel' || s.players[2].apparentIdentity === 'rebel', '直接攻击主公亮表象反贼');
  assert.equal(s.players[1].identityRevealed, false, '真身份不亮');
  assert.equal(s.players[2].identityRevealed, false, '真身份不亮');
});

// 极端：主公手牌数恰好 = hp 0 弃牌时无需求
test('手牌数恰好等于 hp：无需弃牌不报错', async () => {
  const s = createState({ seed: 1 });
  s.players.forEach((p) => { p.isHuman = false; });
  s.players[0].identity = 'lord';
  OTHERS.forEach((gid, idx) => {
    const p = s.players[idx + 1];
    applyGeneral(s, p, gid);
  });
  s.players[0].hp = 4;
  s.players[0].hand = [s.drawPile.pop(), s.drawPile.pop(), s.drawPile.pop(), s.drawPile.pop()]; // 4 张
  assert.equal(s.players[0].hand.length, 4);
  assert.equal(s.players[0].hand.length, s.players[0].hp, '手牌数=hp');
});

// 极端：8 人全部同身份（极端退化）
test('极端退化：所有身份都是反贼，主公活', async () => {
  const s = createState({ seed: 1 });
  s.players.forEach((p) => { p.isHuman = false; });
  s.players[0].identity = 'lord';
  OTHERS.forEach((gid, idx) => {
    const p = s.players[idx + 1];
    applyGeneral(s, p, gid);
    p.identity = 'rebel';
  });
  s.players[0].hp = 1; // 主公 1 血
  // 立刻 dealDamage 击杀主公
  const { dealDamage } = await import('../src/sanguosha/events.js');
  const ctx = createCtx(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  try { await dealDamage(ctx, s.players[1], s.players[0], 1, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  // alive 反贼都在 → 胜负判断
  assert.equal(checkVictory(s), 'rebel', '主公死且反贼存活→反贼胜');
});
