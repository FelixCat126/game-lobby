// Round15. 卡牌×技能交互结算：奸雄/反馈/天香/恩怨/智迟/耀武/悲歌/蛊惑/无双/雷击
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, applyGeneral } from '../src/sanguosha/state.js';
import { createCtx, dealDamage, finalizeResponse, requireResponse } from '../src/sanguosha/events.js';
import { resolveShaAt } from '../src/sanguosha/actions.js';
import { targetFilter } from '../src/sanguosha/skills.js';

const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];

function setup(opts = {}) {
  const s = createState({ seed: opts.seed ?? 13 });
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
  assert.ok(i >= 0, `牌堆找不到 ${suit || ''}${sub}`);
  return s.drawPile.splice(i, 1)[0];
}

function presetJudge(s, pred) {
  const i = s.drawPile.findIndex(pred);
  assert.ok(i >= 0, '牌堆找不到满足条件的判定牌');
  const [c] = s.drawPile.splice(i, 1);
  s.drawPile.push(c);
  return c;
}

const mkIo = (handlers = [], logs = []) => ({
  log(t) { logs.push(t); }, onState() {}, wait: async () => {}, isAborted() {},
  askHuman: async (q) => { for (const h of handlers) { const r = h(q); if (r !== undefined) return r; } return null; }
});

test('奸雄（曹操）：受到伤害后获得造成伤害的牌', async () => {
  const s = setup();
  const caocao = s.players[4];
  applyGeneral(s, caocao, 'caocao');
  const sha = grab(s, 'sha');
  s.inPlay.push(sha); // 伤害牌处于结算区
  const ctx = createCtx(s, mkIo());
  try { await dealDamage(ctx, s.players[0], caocao, 1, { card: sha }); } catch (e) {}
  assert.ok(caocao.hand.some((c) => c.id === sha.id), '奸雄获得伤害牌');
});

test('反馈（司马懿）：受到伤害后获得伤害来源一张牌', async () => {
  const s = setup();
  const simayi = s.players[1];
  applyGeneral(s, simayi, 'simayi');
  simayi.hand = [];
  const source = s.players[0];
  source.hand = [grab(s, 'tao')];
  const ctx = createCtx(s, mkIo());
  try { await dealDamage(ctx, source, simayi, 1, {}); } catch (e) {}
  assert.equal(simayi.hand.length, 1, '反馈拿到一张牌');
  assert.equal(source.hand.length, 0, '来源失去一张牌');
});

test('天香（小乔）：弃红桃转移伤害，新目标摸已损失体力值的牌', async () => {
  const s = setup();
  const xiaoqiao = s.players[1];
  applyGeneral(s, xiaoqiao, 'xiaoqiao');
  xiaoqiao.isHuman = true;
  const heart = { ...grab(s, 'sha'), suit: '♥', rank: 5 };
  xiaoqiao.hand = [heart];
  const newTarget = s.players[2];
  newTarget.hp = newTarget.maxHp - 1; // 已损失 1 → 转移受 1 → 存活摸 X
  newTarget.hand = [];
  const hpBefore = newTarget.hp;
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'choice' && q.tag === 'tianxiang' ? `${heart.id}|2` : null)
  ]));
  try { await dealDamage(ctx, s.players[0], xiaoqiao, 1, {}); } catch (e) {}
  assert.equal(xiaoqiao.hp, xiaoqiao.maxHp, '小乔转移伤害自己不掉血');
  assert.equal(newTarget.hp, hpBefore - 1, '新目标承受伤害');
  assert.equal(newTarget.hand.length, newTarget.maxHp - newTarget.hp, '新目标摸 X 张（X=已损失体力值）');
});

test('恩怨（法正）：来源给一张手牌，无手牌则失去 1 点体力', async () => {
  const s = setup();
  const fazheng = s.players[1];
  applyGeneral(s, fazheng, 'fazheng');
  fazheng.hand = [];
  const source = s.players[0];
  source.hand = [grab(s, 'tao')];
  const ctx = createCtx(s, mkIo());
  try { await dealDamage(ctx, source, fazheng, 1, {}); } catch (e) {}
  assert.equal(fazheng.hand.length, 1, '恩怨：来源交给法正一张牌');
  assert.equal(source.hand.length, 0);
  // 无手牌 → 失去 1 点体力
  const hp = source.hp;
  try { await dealDamage(ctx, source, fazheng, 1, {}); } catch (e) {}
  assert.equal(source.hp, hp - 1, '恩怨：来源无手牌失去 1 点体力');
});

test('智迟（陈宫）：回合外受伤后，本回合杀和普通锦囊对其无效', async () => {
  const s = setup();
  const chengong = s.players[1];
  applyGeneral(s, chengong, 'chengong');
  s.turnSeat = 0; // 非陈宫回合
  const ctx = createCtx(s, mkIo());
  try { await dealDamage(ctx, s.players[0], chengong, 1, {}); } catch (e) {}
  assert.equal(chengong.turnFlags.zhichi, true, '智迟标记');
  assert.equal(targetFilter(ctx, s.players[0], '杀', chengong), '智迟', '杀被智迟封锁');
  assert.equal(targetFilter(ctx, s.players[0], '决斗', chengong), '智迟', '决斗被智迟封锁');
  assert.notEqual(targetFilter(ctx, s.players[0], '乐不思蜀', chengong), '智迟', '延时锦囊不受智迟影响');
});

test('耀武（华雄）：红杀来源获益，黑杀华雄摸牌', async () => {
  const s = setup();
  const huaxiong = s.players[1];
  applyGeneral(s, huaxiong, 'huaxiong');
  const source = s.players[0];
  source.isHuman = true;
  source.hand = [];
  const redSha = { ...grab(s, 'sha'), suit: '♥', rank: 8 };
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'choice' && q.tag === 'yaowu' ? 'draw' : null)
  ]));
  try { await dealDamage(ctx, source, huaxiong, 1, { card: redSha }); } catch (e) {}
  assert.equal(source.hand.length, 1, '耀武红杀：来源选择摸牌');
  // 黑杀 → 华雄摸 1
  const blackSha = { ...grab(s, 'sha'), suit: '♠', rank: 8 };
  const hHand = huaxiong.hand.length;
  try { await dealDamage(ctx, source, huaxiong, 1, { card: blackSha }); } catch (e) {}
  assert.equal(huaxiong.hand.length, hHand + 1, '耀武黑杀：华雄摸 1 张');
});

test('悲歌（蔡文姬）♥：弃牌判定红桃，受伤者回复 1 点', async () => {
  const s = setup();
  const singer = s.players[3];
  applyGeneral(s, singer, 'caiwenji');
  singer.isHuman = true;
  const discard = grab(s, 'sha');
  singer.hand = [discard];
  const victim = s.players[2];
  victim.hand = [];
  presetJudge(s, (c) => c.suit === '♥');
  const sha = grab(s, 'sha');
  const hp = victim.hp;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'choice' && q.tag === 'bege') return 'yes';
      if (q.kind === 'cards') return [discard.id];
      return null;
    }
  ]));
  try { await dealDamage(ctx, s.players[1], victim, 1, { card: sha }); } catch (e) {}
  assert.equal(victim.hp, hp, '悲歌♥：伤害后回复 1 点（体力不变）');
});

test('悲歌（蔡文姬）♠：弃牌判定黑桃，伤害来源翻面', async () => {
  const s = setup();
  const singer = s.players[3];
  applyGeneral(s, singer, 'caiwenji');
  singer.isHuman = true;
  const discard = grab(s, 'sha');
  singer.hand = [discard];
  const source = s.players[1];
  const victim = s.players[2];
  victim.hand = [];
  presetJudge(s, (c) => c.suit === '♠' && !(c.rank >= 2 && c.rank <= 9) ? true : c.suit === '♠');
  const sha = grab(s, 'sha');
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'choice' && q.tag === 'bege') return 'yes';
      if (q.kind === 'cards') return [discard.id];
      return null;
    }
  ]));
  try { await dealDamage(ctx, source, victim, 1, { card: sha }); } catch (e) {}
  assert.equal(source.faceDown, true, '悲歌♠：伤害来源翻面');
});

test('蛊惑为真：质疑者失去 1 点体力，打出的牌生效', async () => {
  const s = setup();
  const yuji = s.players[1];
  applyGeneral(s, yuji, 'yuji');
  const realSha = grab(s, 'sha');
  yuji.hand = [realSha];
  const challenger = s.players[2];
  challenger.isHuman = true; // 座次 2 最先被问到
  const hp = challenger.hp;
  const logs = [];
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'choice' && q.tag === 'guhuo-challenge' ? 'challenge' : null)
  ], logs));
  const res = await finalizeResponse(ctx, yuji, { via: '蛊惑', cardIds: [realSha.id] }, 'sha');
  assert.ok(res, '蛊惑为真：牌生效');
  assert.equal(challenger.hp, hp - 1, '质疑为真：质疑者失去 1 点体力');
  assert.ok(logs.some((l) => l.includes('蛊惑为真')), '蛊惑为真日志');
});

test('蛊惑为假：此牌作废，质疑者不受罚', async () => {
  const s = setup();
  const yuji = s.players[1];
  applyGeneral(s, yuji, 'yuji');
  const fake = grab(s, 'tao'); // 不是杀
  yuji.hand = [fake];
  const challenger = s.players[2];
  challenger.isHuman = true;
  const hp = challenger.hp;
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'choice' && q.tag === 'guhuo-challenge' ? 'challenge' : null)
  ]));
  const res = await finalizeResponse(ctx, yuji, { via: '蛊惑', cardIds: [fake.id] }, 'sha');
  assert.equal(res, null, '蛊惑为假：牌作废');
  assert.equal(challenger.hp, hp, '质疑为假：质疑者不失去体力');
  assert.ok(s.discardPile.some((c) => c.id === fake.id), '假牌进弃牌堆');
});

test('无双（吕布）：杀需 2 张闪，目标只有 1 张仍受伤', async () => {
  const s = setup({ meGeneral: 'lvbu' });
  const me = s.players[0];
  const target = s.players[1];
  target.isHuman = true;
  target.hand = [grab(s, 'shan')]; // 仅 1 张闪
  const sha = grab(s, 'sha');
  me.hand = [sha];
  const hp = target.hp;
  const ctx = createCtx(s, mkIo([
    (q) => (q.kind === 'respond' && q.need === 'shan' && q.options?.length ? q.options[0] : null)
  ]));
  try { await resolveShaAt(ctx, me, sha, target, 0); } catch (e) {}
  assert.equal(target.hp, hp - 1, '无双：1 张闪不够，杀命中');
  assert.equal(target.hand.length, 0, '闪已打出');
});

test('雷击（张角）：打出闪后判定黑桃，目标受 2 点雷电伤害', async () => {
  const s = setup();
  const zhangjiao = s.players[1];
  applyGeneral(s, zhangjiao, 'zhangjiao');
  zhangjiao.isHuman = true;
  const shan = grab(s, 'shan');
  zhangjiao.hand = [shan];
  const victim = s.players[2];
  victim.hand = [];
  presetJudge(s, (c) => c.suit === '♠');
  const hp = victim.hp;
  const ctx = createCtx(s, mkIo([
    (q) => {
      if (q.kind === 'respond' && q.need === 'shan' && q.options?.length) return q.options[0];
      if (q.kind === 'choice' && q.tag === 'jilei') return '2'; // 令玩家2判定
      return null;
    }
  ]));
  await requireResponse(ctx, zhangjiao, 'shan', {});
  assert.equal(victim.hp, hp - 2, '雷击：黑桃判定 2 点雷电伤害');
});
