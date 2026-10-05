import { GAME_OVER as AUDIT_GAME_OVER, ABORT as AUDIT_ABORT } from '../src/sanguosha/events.js';
// E. 极端组合：连锁/无懈奇偶/武器追伤/限定技/延时判定/濒死自救
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral } from '../src/sanguosha/state.js';
import { createCtx, dealDamage, askWuxie, tuntianCheck } from '../src/sanguosha/events.js';
import { runTurn, resolveUse, resolveShaAt } from '../src/sanguosha/actions.js';

const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];

function setup(opts = {}) {
  const s = createState({ seed: opts.seed ?? 7 });
  s.players.forEach((p) => { p.isHuman = false; });
  s.players[0].identity = 'lord';
  applyGeneral(s, s.players[0], opts.meGeneral || 'zhangfei');
  OTHERS.forEach((gid, idx) => {
    const p = s.players[idx + 1];
    applyGeneral(s, p, gid);
    p.identity = opts.idents?.[idx] || 'rebel';
  });
  if (opts.human !== false) s.players[0].isHuman = true;
  s.phase = 'running';
  return s;
}

function grab(s, sub, suit) {
  const i = s.drawPile.findIndex((c) => c.sub === sub && (!suit || c.suit === suit));
  assert.ok(i >= 0, `牌堆里找不到 ${suit || ''}${sub}`);
  return s.drawPile.splice(i, 1)[0];
}

// 把一张符合条件的牌挪到牌堆底（judge 从底部 pop）
function presetJudge(s, pred) {
  const i = s.drawPile.findIndex(pred);
  assert.ok(i >= 0, '牌堆里找不到满足条件的判定牌');
  const [c] = s.drawPile.splice(i, 1);
  s.drawPile.push(c);
  return c;
}

const mkIo = (handlers = [], logs = []) => ({
  log(t) { logs.push(t); }, onState() {}, wait: async () => {}, isAborted() {},
  askHuman: async (q) => { for (const h of handlers) { const r = h(q); if (r !== undefined) return r; } return null; }
});

// ===== 铁索连环 =====

test('铁索连环三人连锁：属性伤害传导两人且链条全部解除', async () => {
  const s = setup();
  const a = s.players[1]; const b = s.players[2]; const c = s.players[3];
  a.chained = true; b.chained = true; c.chained = true;
  const hpA = a.hp; const hpB = b.hp; const hpC = c.hp;
  const logs = [];
  const ctx = createCtx(s, mkIo([], logs));
  try { await dealDamage(ctx, s.players[0], a, 1, { nature: 'fire' }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(a.hp, hpA - 1, '起点掉血');
  assert.equal(b.hp, hpB - 1, '传导到第二人');
  assert.equal(c.hp, hpC - 1, '传导到第三人');
  assert.equal(a.chained, false, '起点链条解除');
  assert.equal(b.chained, false, '第二人链条解除');
  assert.equal(c.chained, false, '第三人链条解除');
});

test('铁索连环重置：铁索连环牌把横置角色重置', async () => {
  const s = setup();
  const t = s.players[1];
  t.chained = true;
  const tiesuo = grab(s, 'tiesuo');
  s.players[0].hand = [tiesuo];
  const ctx = createCtx(s, mkIo());
  try { await resolveUse(ctx, s.players[0], { cardIds: [tiesuo.id], targets: [1] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(t.chained, false, '横置被重置');
  // 再用一张翻转为横置
  const tiesuo2 = grab(s, 'tiesuo');
  s.players[0].hand = [tiesuo2];
  try { await resolveUse(ctx, s.players[0], { cardIds: [tiesuo2.id], targets: [1] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(t.chained, true, '重置后可再次横置');
});

// ===== 无懈可击奇偶 =====

test('无懈奇偶：1 张无懈 → 抵消生效（nullified=true）', async () => {
  const s = setup({ human: false });
  s.players.forEach((p) => { p.isHuman = true; }); // 全人类 → 全部走 askHuman
  const w1 = grab(s, 'wuxie');
  const le = grab(s, 'lebusishu');
  s.players[1].hand = [w1];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'wuxie' ? q.options[0] : null)
  ]));
  const nullified = await askWuxie(ctx, le, s.players[2], s.players[0]);
  assert.equal(nullified, true, '奇数层：无懈抵消生效');
});

test('无懈奇偶：2 张无懈 → 抵消被反抵消（nullified=false）', async () => {
  const s = setup({ human: false });
  s.players.forEach((p) => { p.isHuman = true; });
  const w1 = grab(s, 'wuxie');
  const w2 = grab(s, 'wuxie');
  const le = grab(s, 'lebusishu');
  s.players[1].hand = [w1];
  s.players[2].hand = [w2];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'wuxie' ? q.options[0] : null)
  ]));
  const nullified = await askWuxie(ctx, le, s.players[3], s.players[0]);
  assert.equal(nullified, false, '偶数层：反抵消后失效');
});

// ===== 酒/青釭 × 白银狮子 =====

test('酒+杀+白银狮子：伤害 2 被减为 1', async () => {
  const s = setup();
  const me = s.players[0];
  const target = s.players[1];
  target.equips.armor = grab(s, 'baiyin');
  const jiu = grab(s, 'jiu');
  const sha = grab(s, 'sha');
  me.hand = [jiu, sha];
  const ctx = createCtx(s, mkIo());
  try { await resolveUse(ctx, me, { cardIds: [jiu.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  try { await resolveShaAt(ctx, me, sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hp, 3, '白银狮子把酒杀 2 点伤害减为 1');
});

test('青釭剑无视白银狮子：酒+杀完整 2 点伤害', async () => {
  const s = setup();
  const me = s.players[0];
  const target = s.players[1];
  target.equips.armor = grab(s, 'baiyin');
  me.equips.weapon = grab(s, 'qinggang');
  const jiu = grab(s, 'jiu');
  const sha = grab(s, 'sha');
  me.hand = [jiu, sha];
  const ctx = createCtx(s, mkIo());
  try { await resolveUse(ctx, me, { cardIds: [jiu.id], targets: [] }); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  try { await resolveShaAt(ctx, me, sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hp, 2, '青釭剑无视白银狮子：完整 2 点伤害');
});

// ===== 青龙偃月刀追杀 =====

test('青龙偃月刀：目标闪避后再追杀一张，第二击命中', async () => {
  const s = setup();
  const me = s.players[0];
  const target = s.players[1];
  me.equips.weapon = grab(s, 'qinglong');
  const sha = grab(s, 'sha');
  const sha2 = grab(s, 'sha');
  me.hand = [sha, sha2];
  const shan = grab(s, 'shan');
  target.hand = [shan];
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'respond' && q.need === 'shan' && q.options?.length) return q.options[0];
      if (q.kind === 'respond' && q.need === 'sha' && q.options?.length) return q.options[0];
      return null;
    }
  ]));
  const hp = target.hp;
  try { await resolveShaAt(ctx, me, sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hand.length, 0, '目标闪避消耗掉唯一一张闪');
  assert.equal(target.hp, hp - 1, '追杀第二击命中');
});

// ===== 雌雄双股剑 =====

test('雌雄双股剑：异性目标弃牌后没闪受伤', async () => {
  const s = setup();
  const me = s.players[0]; // 张飞 男
  const target = s.players[2]; // 貂蝉 女（OTHERS[1] → players[2]）
  target.isHuman = true; // 弃牌选择走 askHuman（AI 会自行应答，不进 handler）
  me.equips.weapon = grab(s, 'cixiong');
  const wuxie = grab(s, 'wuxie');
  target.hand = [wuxie];
  const sha = grab(s, 'sha');
  me.hand = [sha];
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'choice' && q.tag === 'cixiong') return 'discard';
      if (q.kind === 'cards') return [wuxie.id];
      return null;
    }
  ]));
  const hp = target.hp;
  try { await resolveShaAt(ctx, me, sha, target, 0); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(target.hand.length, 0, '雌雄双股剑弃掉目标手牌');
  assert.equal(target.hp, hp - 1, '弃牌后无闪，杀命中');
});

// ===== 乱武（贾诩限定技） =====

test('乱武：全场其他角色无杀可用，各失去 1 点体力', async () => {
  const s = setup({ meGeneral: 'jiaxu' });
  const me = s.players[0];
  me.hand = [];
  const others = s.players.slice(1);
  others.forEach((p) => { p.hand = []; });
  const before = others.map((p) => p.hp);
  const logs = [];
  let plays = 0;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'play') {
        plays++;
        return plays === 1
          ? { type: 'skill', skill: 'luanwu', cardIds: [], targets: [] }
          : { type: 'end' };
      }
      return null;
    }
  ], logs));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  others.forEach((p, i) => {
    assert.equal(p.hp, before[i] - 1, `${p.name || '玩家'} 失去 1 点体力`);
  });
  assert.ok(logs.some((l) => l.includes('乱武')), '乱武发动日志');
});

// ===== 离间（貂蝉） =====

test('离间：两名男性角色决斗，无杀目标掉血', async () => {
  const s = setup({ meGeneral: 'diaochan' });
  const me = s.players[0];
  me.hand = [];
  s.players.slice(1).forEach((p) => { p.hand = []; });
  const duelist = s.players[1]; // 吕布 男
  const victim = s.players[3]; // 张飞 男
  const hp = victim.hp;
  let plays = 0;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'play') {
        plays++;
        if (plays === 1) {
          const card = me.hand[0];
          assert.ok(card, '摸牌阶段应摸到牌');
          return { type: 'skill', skill: 'lijian', cardIds: [card.id], targets: [1, 3] };
        }
        return { type: 'end' };
      }
      return null;
    }
  ]));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(victim.hp, hp - 1, '离间决斗：无杀目标失去 1 点体力');
  assert.equal(me.turnFlags.lijian, true, '离间限一次标记');
});

// ===== 屯田 → 急袭 链 =====

test('屯田：判定非红桃置为田', async () => {
  const s = setup({ human: false });
  const dengai = s.players[1];
  applyGeneral(s, dengai, 'dengai');
  s.players.forEach((p) => { p.isHuman = p === dengai; });
  presetJudge(s, (c) => c.suit === '♣'); // 判定非红桃
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'choice' && q.tag === 'tuntian' ? 'yes' : null)
  ]));
  await tuntianCheck(ctx, dengai);
  assert.equal((dengai.fields || []).length, 1, '屯田非红桃判定置为田');
});

test('急袭：田当顺手牵羊，目标手牌被拿走', async () => {
  const s = setup({ meGeneral: 'dengai' });
  const me = s.players[0];
  me.hand = [];
  me.awakenedSkills = [...(me.awakenedSkills || []), 'jixi'];
  const fieldCard = grab(s, 'sha');
  me.fields = [fieldCard];
  const victim = s.players[1];
  victim.hand = [grab(s, 'wuxie')];
  let plays = 0;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'play') {
        plays++;
        return plays === 1
          ? { type: 'skill', skill: 'jixi', cardIds: [], targets: [1] }
          : { type: 'end' };
      }
      return null;
    }
  ]));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(victim.hand.length, 0, '急袭顺走目标唯一手牌');
  assert.equal(me.fields.length, 0, '田已被消耗');
});

// ===== 延时锦囊判定 =====

test('乐不思蜀生效：跳过出牌阶段（全程无出牌询问）', async () => {
  const s = setup();
  const me = s.players[0];
  me.hand = [];
  me.judgement = [{ id: 'le1', name: '乐不思蜀', sub: 'lebusishu', type: 'delay', suit: '♦', rank: 6 }];
  presetJudge(s, (c) => c.suit !== '♥'); // 判定非红桃 → 生效
  const logs = [];
  let plays = 0;
  const ctx = createCtx(s, mkIo([
    (q) => { if (q.kind === 'play') { plays++; return { type: 'end' }; } return null; }
  ], logs));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(plays, 0, '被乐不思蜀：没有出牌阶段询问');
  assert.ok(logs.some((l) => l.includes('跳过出牌阶段')), '跳过出牌日志');
});

test('兵粮寸断生效：跳过摸牌（手牌不增）', async () => {
  const s = setup();
  const me = s.players[0];
  me.hand = [];
  me.judgement = [{ id: 'bl1', name: '兵粮寸断', sub: 'bingliang', type: 'delay', suit: '♠', rank: 10 }];
  presetJudge(s, (c) => c.suit !== '♣'); // 非梅花 → 生效
  const logs = [];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'play' ? { type: 'end' } : null)
  ], logs));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(me.hand.length, 0, '被兵粮寸断：摸牌阶段没摸到牌');
  assert.ok(logs.some((l) => l.includes('跳过摸牌阶段')), '跳过摸牌日志');
});

test('兵粮寸断失效：判定梅花，正常摸 2 张', async () => {
  const s = setup();
  const me = s.players[0];
  me.hand = [];
  me.judgement = [{ id: 'bl2', name: '兵粮寸断', sub: 'bingliang', type: 'delay', suit: '♠', rank: 10 }];
  presetJudge(s, (c) => c.suit === '♣'); // 梅花 → 失效
  const logs = [];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'play' ? { type: 'end' } : null)
  ], logs));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(me.hand.length, 2, '兵粮寸断失效：正常摸 2 张');
  assert.ok(logs.some((l) => l.includes('摸牌阶段正常')), '判定生效日志');
});

// ===== 闪电 + 铁索传导 =====

test('闪电击中横置角色：3 点雷电伤害并沿铁索传导', async () => {
  const s = setup();
  const me = s.players[0]; // 张飞 主公：4+1=5 血
  const chained = s.players[3]; // 张飞 4 血
  me.chained = true;
  chained.chained = true;
  const hpMe = me.hp;
  const hpChained = chained.hp;
  me.judgement = [{ id: 'sd1', name: '闪电', sub: 'shandian', type: 'delay', suit: '♠', rank: 4 }];
  presetJudge(s, (c) => c.suit === '♠' && c.rank >= 2 && c.rank <= 9); // 必被击中
  const logs = [];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'play' ? { type: 'end' } : null)
  ], logs));
  try { await runTurn(ctx, me); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(me.hp, hpMe - 3, '闪电 3 点伤害');
  assert.equal(chained.hp, hpChained - 3, '铁索传导：连环角色同受 3 点');
  assert.equal(me.chained, false, '传导后起点链条解除');
  assert.equal(chained.chained, false, '传导后连环角色链条解除');
  assert.ok(logs.some((l) => l.includes('闪电') && l.includes('击中')), '闪电击中日志');
});

// ===== 濒死自救 =====

test('濒死：连用两张酒自救（濒死循环两轮）', async () => {
  const s = setup({ human: false });
  s.players.forEach((p) => { p.isHuman = false; });
  const dying = s.players[1];
  dying.isHuman = true; // 濒死求问走 askHuman
  const jiu1 = grab(s, 'jiu');
  const jiu2 = grab(s, 'jiu');
  dying.hand = [jiu1, jiu2];
  dying.hp = 1;
  s.players.forEach((p) => { if (p !== dying) p.hand = []; }); // 无人能桃
  let asks = 0;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'respond' && q.need === 'tao') {
        asks++;
        return q.options.find((o) => o.via === '酒') || q.options[0] || null;
      }
      return null;
    }
  ]));
  try { await dealDamage(ctx, s.players[0], dying, 2, {}); } catch (e) { if (e !== AUDIT_GAME_OVER && e !== AUDIT_ABORT) throw e; }
  assert.equal(dying.hp, 1, '1 体力受 2 伤害至 -1，两张酒各 +1 → 1');
  assert.ok(dying.alive, '濒死自救成功');
  assert.equal(asks, 2, '濒死循环问了两轮（-1→0→1）');
  assert.equal(dying.hand.length, 0, '两张酒均被消耗');
});
