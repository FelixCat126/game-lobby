// 回合机与结算：runGame 主循环（选将 → 轮流回合 → 胜负）、六阶段、每张牌的效果、主动技能执行。

import { cardLabel, shuffle, isRed, isBlack, CARD_NAMES } from './cards.js';
import { GENERALS, findGeneral } from './generals.js';
import {
  hasSkill, lordPlayer, aliveFromSeat, othersFromSeat, nextAliveSeat,
  alivePlayers, assignIdentities, generalOffers, applyGeneral,
  distanceTo, attackRange, toDiscard, refillDrawPile, nearestOthers
} from './state.js';
import {
  createCtx, dyingProcess, checkVictory, askDiscardHand, pickCardFromPlayer, flushDelayedReveals,
  pinDian, guhuoAskChallenge, ABORT, GAME_OVER
} from './events.js';
import {
  fireSkillHooks, checkLianying, targetFilter, convertOptions,
  activeSkills, guanxingFlow, luoshenFlow, tuxiFlow, luoyiFlow
} from './skills.js';
import { cardUseInfo, skillUseInfo, subOfName } from './moves.js';
import { aiChooseGeneral } from './ai.js';

export { ABORT, GAME_OVER };

// ---------- 主入口 ----------

export async function runGame(state, io = {}) {
  const ctx = createCtx(state, io);
  try {
    await setup(ctx);
    await runTurns(ctx);
  } catch (err) {
    if (err === ABORT) return { aborted: true };
    if (err === GAME_OVER) return { winner: state.winner };
    throw err;
  }
  return { winner: state.winner };
}

async function setup(ctx) {
  const { state } = ctx;
  state.redealLeft = Infinity; // 换一批不限次数
  assignIdentities(state);

  const human = state.players.find((p) => p.isHuman);
  if (human) {
    const ans = await ctx.ask(human, { kind: 'setup', slow: true, prompt: '开局设置' });
    applyIdentityChoice(state, ans?.identity || 'random');
  }

  state.phase = 'chooseGeneral';
  const lord = lordPlayer(state);
  ctx.log(`身份分配完毕，主公是 ${ctx.playerName(lord)}。选将中…`, 'system');
  const offers = generalOffers(state);
  for (const p of aliveFromSeat(state, lord.seat)) {
    const offer = offers.get(p.seat) || [];
    if (!offer.length) continue;
    let pick;
    if (p.isHuman) {
      pick = await askHumanGeneral(ctx, p, offer);
    } else {
      pick = aiChooseGeneral(ctx, p, offer);
    }
    applyGeneral(state, p, pick);
    // 只播报选将，不播报身份（主公身份在开局已单独公布，其余身份阵亡时才翻开）
    ctx.log(`${p.isHuman ? '你' : p.name} 选择武将【${p.generalName}】`, 'system');
  }
  for (const p of state.players) ctx.draw(p, 4, { silent: true });
  ctx.log('发牌完毕，游戏开始！', 'system');
}

// 身份偏好落地：'random' 保持随机结果；否则人类玩家与该身份的持有者互换
export function applyIdentityChoice(state, choice) {
  const human = state.players.find((p) => p.isHuman) || state.players[0];
  if (choice && choice !== 'random' && human.identity !== choice) {
    const other = state.players.find((p) => p !== human && p.identity === choice);
    if (other) {
      [human.identity, other.identity] = [other.identity, human.identity];
    }
  }
  for (const p of state.players) p.identityRevealed = p.identity === 'lord';
}

// 人类选将：可换一批（每局 1 次，从剩余池重新发牌）
async function askHumanGeneral(ctx, p, offer) {
  const { state } = ctx;
  let current = offer;
  for (let guard = 0; guard < 60; guard++) {
    const ans = await ctx.ask(p, {
      kind: 'general',
      slow: true,
      options: current,
      redealLeft: state.redealLeft,
      prompt: '请选择你的武将'
    });
    if (ans && ans.redeal) {
      if (state.redealLeft > 0) {
        state.redealLeft -= 1;
        const taken = state.players.filter((x) => x.general).map((x) => x.general);
        const lord = lordPlayer(state);
        current = dealOffer(state, taken, p.seat === lord.seat ? 5 : 3);
      }
      continue;
    }
    const id = typeof ans === 'string' ? ans : ans?.general;
    if (id && current.includes(id)) return id;
  }
  return current[0];
}

// 从未选武将池中随机发 count 张
export function dealOffer(state, taken, count) {
  const pool = shuffle(GENERALS.filter((g) => !taken.includes(g.id)).map((g) => g.id), state.rng);
  return pool.splice(0, count);
}

async function runTurns(ctx) {
  const { state } = ctx;
  state.phase = 'running';
  let seat = lordPlayer(state).seat;
  while (state.phase !== 'gameOver' && !state.aborted) {
    const p = state.players[seat];
    if (p.alive && p.faceDown) {
      p.faceDown = false;
      ctx.log(`${ctx.playerName(p)} 翻回正面，跳过此回合`, 'system');
    } else if (p.alive) {
      await runTurn(ctx, p);
    }
    if (state.phase === 'gameOver') break;
    const next = nextAliveSeat(state, seat);
    if (next == null) break; // 只剩主公（已被 checkVictory 处理）或异常
    seat = next;
    if (state.turnCount > 500) {
      state.winner = 'timeout';
      state.phase = 'gameOver';
      ctx.log('回合数超限，判定为平局', 'system');
      break;
    }
  }
}

// ---------- 单个回合 ----------

export async function runTurn(ctx, player) {
  const { state } = ctx;
  state.turnSeat = player.seat;
  state.turnCount += 1;
  player.turnFlags = {};
  state.turnDamage = { dealt: new Set(), taken: new Set() };
  ctx.log(`—— ${ctx.playerName(player)} 的回合 ——`, 'turn');
  if (!player.generalName) {
    // AI 数据异常兜底
    return;
  }

  // 准备阶段
  if (hasSkill(player, 'guanxing') && player.alive) await guanxingFlow(ctx, player);
  if (hasSkill(player, 'luoshen') && player.alive) await luoshenFlow(ctx, player);

  // 判定阶段
  await judgmentPhase(ctx, player);
  if (state.phase === 'gameOver' || !player.alive) return;

  // 摸牌阶段
  await drawPhase(ctx, player);
  if (state.phase === 'gameOver' || !player.alive) return;

  // 出牌阶段
  await playPhase(ctx, player);
  if (state.phase === 'gameOver' || !player.alive) return;

  // 弃牌阶段
  await discardPhase(ctx, player);
  if (state.phase === 'gameOver' || !player.alive) return;

  // 结束阶段
  if (hasSkill(player, 'biyue')) {
    ctx.log(`${ctx.playerName(player)} 发动【闭月】摸 1 张牌`, 'skill');
    ctx.draw(player, 1, { silent: true });
  }
  if (hasSkill(player, 'jushou') && player.alive) {
    const want = await ctx.ask(player, {
      kind: 'choice',
      tag: 'jushou',
      quick: !player.isHuman,
      options: [{ value: 'yes', label: '发动据守' }, { value: 'no', label: '不发动' }],
      prompt: '【据守】摸三张牌并翻面（跳过下个回合）？'
    });
    if (want === 'yes') {
      player.faceDown = true;
      ctx.draw(player, 3, { silent: true });
      ctx.log(`${ctx.playerName(player)} 发动【据守】摸 3 张牌并翻面`, 'skill');
    }
  }
  state.turnSeat = null;
}

async function judgmentPhase(ctx, player) {
  const { state } = ctx;
  // 后放入的先判定
  while (player.judgement.length && player.alive && state.phase !== 'gameOver') {
    const card = player.judgement[player.judgement.length - 1];
    if (card.sub === 'lebusishu') {
      player.judgement.pop();
      const j = await ctx.judge(player, '乐不思蜀', (c) => c.suit === '♥');
      if (j.ok) {
        ctx.log(`${ctx.playerName(player)} 判定生效，出牌阶段正常`, 'judge');
      } else {
        player.turnFlags.skipPlay = true;
        ctx.log(`${ctx.playerName(player)} 被乐不思蜀，跳过出牌阶段`, 'judge');
      }
    } else if (card.sub === 'shandian') {
      player.judgement.pop();
      const j = await ctx.judge(player, '闪电', (c) => !(c.suit === '♠' && c.rank >= 2 && c.rank <= 9));
      if (!j.ok) {
        ctx.log(`${ctx.playerName(player)} 被【闪电】击中！`, 'damage');
        await ctx.dealDamage(null, player, 3, { card, nature: 'thunder' });
      } else {
        let next = nextAliveSeat(state, player.seat);
        while (next != null && hasSkill(state.players[next], 'wuyan')) {
          ctx.log(`${ctx.playerName(state.players[next])} 【无言】：【闪电】不能移至其判定区`);
          next = nextAliveSeat(state, next);
        }
        if (next != null && next !== player.seat) {
          const moved = ctx.takeCard(card.id) || card;
          state.players[next].judgement.push(moved);
          ctx.log(`【闪电】移至 ${ctx.playerName(state.players[next])} 的判定区`);
        } else {
          ctx.log('【闪电】无处可移，进入弃牌堆');
        }
      }
    } else {
      player.judgement.pop();
      ctx.discardCards([card]);
    }
  }
}

async function drawPhase(ctx, player) {
  const { state } = ctx;
  let count = 2;
  // 神速：跳过摸牌，视为对任意距离的一名角色使用杀
  if (hasSkill(player, 'shensu') && player.alive) {
    const want = await ctx.ask(player, {
      kind: 'choice',
      tag: 'shensu',
      quick: !player.isHuman,
      options: [{ value: 'yes', label: '发动神速' }, { value: 'no', label: '正常摸牌' }],
      prompt: '【神速】跳过摸牌，视为对任意距离的一名角色使用【杀】？'
    });
    if (want === 'yes') {
      const candidates = othersFromSeat(state, player.seat).filter((t) => !targetFilter(ctx, player, '杀', t)).map((t) => t.seat);
      const ans = await ctx.ask(player, { kind: 'targets', candidates, min: 1, max: 1, prompt: '【神速】请选择【杀】的目标（无距离限制）' });
      const seats = Array.isArray(ans) ? ans : [];
      const target = seats.length ? state.players[seats[0]] : null;
      if (target && target.alive) {
        ctx.log(`${ctx.playerName(player)} 发动【神速】，视为对 ${ctx.playerName(target)} 使用【杀】`, 'skill');
        player.turnFlags.shaUsed = (player.turnFlags.shaUsed || 0) + 1;
        const virtualSha = { id: `vs-${player.seat}-${state.turnCount}`, name: '杀', sub: 'sha', type: 'basic', suit: '♥', rank: 7 };
        await resolveShaAt(ctx, player, virtualSha, target, 0);
        return;
      }
    }
  }
  if (hasSkill(player, 'yingzi')) {
    count += 1;
    ctx.log(`${ctx.playerName(player)} 发动【英姿】多摸 1 张牌`, 'skill');
  }
  if (hasSkill(player, 'luoyi')) {
    const used = await luoyiFlow(ctx, player);
    if (used) count -= 1;
  }
  // 再起：已受伤时可放弃摸牌，亮X+1张（X=已损失体力）获得♥牌
  if (hasSkill(player, 'zaiqi') && player.hp < player.maxHp) {
    const lost = player.maxHp - player.hp;
    const want = await ctx.ask(player, {
      kind: 'choice', tag: 'zaiqi', quick: !player.isHuman,
      options: [{ value: 'yes', label: `发动再起（亮${lost + 1}张）` }, { value: 'no', label: '正常摸牌' }],
      prompt: `【再起】放弃摸牌，亮出牌堆顶 ${lost + 1} 张牌获得其中的♥牌？`
    });
    if (want === 'yes') {
      const revealed = [];
      for (let i = 0; i < lost + 1; i++) {
        refillDrawPile(state);
        const c = state.drawPile.pop();
        if (c) revealed.push(c);
      }
      const gained = revealed.filter((c) => c.suit === '♥');
      const rest = revealed.filter((c) => c.suit !== '♥');
      player.hand.push(...gained);
      toDiscard(state, rest);
      ctx.log(`${ctx.playerName(player)} 发动【再起】：亮出 ${revealed.map(cardLabel).join(' ')}，获得 ${gained.length} 张♥牌`, 'skill');
      return;
    }
  }
  if (hasSkill(player, 'tuxi')) {
    const replaced = await tuxiFlow(ctx, player);
    if (replaced) return;
  }
  // 好施：多摸两张，手牌超过5张时一半交给手牌最少的其他角色
  if (hasSkill(player, 'haoshi')) count += 2;
  ctx.draw(player, count, { silent: true });
  ctx.log(`${ctx.playerName(player)} 摸 ${count} 张牌`);
  if (hasSkill(player, 'haoshi') && player.hand.length > 5) {
    const giveN = Math.floor(player.hand.length / 2);
    const recipients = othersFromSeat(state, player.seat).sort((a, b) => a.hand.length - b.hand.length);
    const target = recipients[0];
    if (target && giveN > 0) {
      const given = player.hand.splice(0, giveN);
      target.hand.push(...given);
      ctx.log(`${ctx.playerName(player)} 【好施】将 ${given.length} 张手牌交给 ${ctx.playerName(target)}`, 'skill');
    }
  }
}

async function discardPhase(ctx, player) {
  if (hasSkill(player, 'keji')
    && !ctx.state.turnDamage.dealt.has(player.seat)
    && !ctx.state.turnDamage.taken.has(player.seat)) {
    ctx.log(`${ctx.playerName(player)} 发动【克己】跳过弃牌阶段`, 'skill');
    return;
  }
  const extra = player.hand.length - player.hp;
  if (extra <= 0) return;
  const picked = await askDiscardHand(ctx, player, extra);
  if (picked.length) {
    ctx.discardCards(picked, `${ctx.playerName(player)} 弃置 ${picked.length} 张手牌`);
    await checkLianying(ctx, player);
  }
}

// ---------- 出牌阶段 ----------

async function playPhase(ctx, player) {
  const { state } = ctx;
  if (player.turnFlags.skipPlay) return;
  for (let guard = 0; guard < 40; guard++) {
    if (state.phase === 'gameOver' || !player.alive) return;
    const question = buildPlayQuestion(ctx, player);
    const ans = await ctx.ask(player, question);
    const parsed = validatePlayAnswer(ctx, player, ans);
    if (!parsed) {
      if (player.isHuman && ans && ans.type !== 'end') {
        ctx.log('无法执行该操作，请重新选择', 'warn');
        continue;
      }
      return; // AI 异常兜底：结束出牌
    }
    if (parsed.end) return;
    await executeAnswer(ctx, player, parsed);
    if (state.phase === 'gameOver' || !player.alive) return;
  }
}

export function buildPlayQuestion(ctx, player) {
  const hints = [];
  for (const card of player.hand) {
    const info = cardUseInfo(ctx, player, card, null);
    hints.push({ cardId: card.id, ok: info.ok, reason: info.reason, targets: info.targets, min: info.min, max: info.max, victims: info.victims || null });
  }
  const skills = activeSkills(ctx, player);
  const skillInfo = {};
  for (const s of skills) {
    skillInfo[s.skill] = skillUseInfo(ctx, player, s.skill);
  }
  return {
    kind: 'play',
    hand: player.hand,
    hints,
    skills,
    skillInfo,
    prompt: '出牌阶段：点选手牌与目标，或结束出牌'
  };
}

// 校验回答 → 规范化为 {end} | {use:{cardIds, as, targets}} | {skill, cardIds, targets}
function validatePlayAnswer(ctx, player, ans) {
  if (!ans || ans.type === 'end') return { end: true };
  const ids = (ans.cardIds || []).map((id) => player.hand.find((c) => c.id === id)).filter(Boolean);
  const targets = (ans.targets || []).map((s) => Number(s));

  if (ans.type === 'skill') {
    const def = activeSkills(ctx, player).find((s) => s.skill === ans.skill);
    if (!def) return null;
    if (def.mode === 'convert') {
      if (!ids.length) return null;
      const info = skillUseInfo(ctx, player, ans.skill);
      if (!info.targets.includes(targets[0])) return null;
      if (targets.length < info.min || targets.length > info.max) return null;
      return { use: { cardIds: ids.map((c) => c.id), as: info.as, targets } };
    }
    if (ans.skill === 'zhiheng') {
      if (player.turnFlags.zhiheng || !ids.length) return null;
      return { skill: 'zhiheng', cardIds: ids.map((c) => c.id) };
    }
    if (ans.skill === 'kurou') {
      if (player.turnFlags.kurou) return null;
      return { skill: 'kurou' };
    }
    if (ans.skill === 'rende') {
      if (!ids.length || targets.length !== 1) return null;
      return { skill: 'rende', cardIds: ids.map((c) => c.id), targets };
    }
    if (ans.skill === 'qingnang') {
      if (player.turnFlags.qingnang || ids.length !== 1 || targets.length !== 1) return null;
      return { skill: 'qingnang', cardIds: ids.map((c) => c.id), targets };
    }
    if (ans.skill === 'jieyin') {
      if (player.turnFlags.jieyin || ids.length !== 2 || targets.length !== 1) return null;
      return { skill: 'jieyin', cardIds: ids.map((c) => c.id), targets };
    }
    if (ans.skill === 'fanjian') {
      if (player.turnFlags.fanjian || targets.length !== 1) return null;
      return { skill: 'fanjian', targets };
    }
    if (ans.skill === 'lijian') {
      if (player.turnFlags.lijian || ids.length !== 1 || targets.length !== 2) return null;
      return { skill: 'lijian', cardIds: ids.map((c) => c.id), targets };
    }
    if (ans.skill === 'tiaoxin') {
      if (player.turnFlags.tiaoxin || targets.length !== 1) return null;
      return { skill: 'tiaoxin', targets };
    }
    if (ans.skill === 'luanji') {
      if (player.turnFlags.luanji || ids.length !== 2) return null;
      return { skill: 'luanji', cardIds: ids.map((c) => c.id) };
    }
    if (ans.skill === 'qiangxi') {
      if ((player.turnFlags.qiangxi || 0) >= 2 || targets.length !== 1) return null;
      return { skill: 'qiangxi', targets };
    }
    if (ans.skill === 'tianyi') {
      if (player.turnFlags.tianyi || ids.length !== 1 || targets.length !== 1) return null;
      return { skill: 'tianyi', cardIds: ids.map((c) => c.id), targets };
    }
    if (ans.skill === 'luanwu') {
      if (player.turnFlags.luanwu) return null;
      return { skill: 'luanwu', cardIds: [] };
    }
    if (ans.skill === 'guhuo') {
      if (ids.length !== 1) return null;
      return { skill: 'guhuo', cardIds: ids.map((c) => c.id), targets: [] };
    }
    return null;
  }

  if (ans.type === 'card') {
    if (!ids.length) return null;
    const as = ans.as || null;
    const first = ids[0];
    const info = cardUseInfo(ctx, player, first, as);
    if (!info.ok && !as) return null;
    // 丈八/多张杀
    if (ids.length === 2) {
      if (player.equips.weapon?.sub !== 'zhangba') return null;
      const killInfo = cardUseInfo(ctx, player, { ...first, name: '杀', sub: 'sha' }, '杀');
      if (!killInfo.ok || !killInfo.targets.includes(targets[0])) return null;
      return { use: { cardIds: ids.map((c) => c.id), as: '杀', targets } };
    }
    if (ids.length > 2) return null;
    const effInfo = as ? cardUseInfo(ctx, player, first, as) : info;
    if (targets.length < (effInfo.min || 0) || targets.length > (effInfo.max || 0)) return null;
    for (const t of targets) {
      if (!effInfo.targets.includes(t) && effInfo.max > 0) return null;
    }
    return { use: { cardIds: ids.map((c) => c.id), as, targets } };
  }
  return null;
}

async function executeAnswer(ctx, player, parsed) {
  if (parsed.end) return;
  if (parsed.skill) {
    await executeSkill(ctx, player, parsed.skill, parsed.cardIds || [], parsed.targets || []);
  } else if (parsed.use) {
    await resolveUse(ctx, player, parsed.use);
  }
  await checkLianying(ctx, player);
}

// ---------- 主动技能执行 ----------

async function executeSkill(ctx, player, skill, cardIds, targets) {
  const { state } = ctx;
  switch (skill) {
    case 'zhiheng': {
      player.turnFlags.zhiheng = true;
      const picked = [];
      for (const id of cardIds) {
        const c = ctx.takeCard(id);
        if (c) picked.push(c);
      }
      ctx.discardCards(picked, `${ctx.playerName(player)} 发动【制衡】弃置 ${picked.length} 张手牌`);
      ctx.draw(player, picked.length, { silent: true });
      break;
    }
    case 'kurou': {
      player.turnFlags.kurou = true;
      ctx.log(`${ctx.playerName(player)} 发动【苦肉】`, 'skill');
      await ctx.loseHp(player, 1, '苦肉');
      if (player.alive) ctx.draw(player, 2, { silent: true });
      break;
    }
    case 'rende': {
      const target = state.players[targets[0]];
      const picked = cardIds.map((id) => ctx.takeCard(id)).filter(Boolean);
      if (!target || !picked.length) break;
      target.hand.push(...picked);
      player.turnFlags.rendeGiven = (player.turnFlags.rendeGiven || 0) + picked.length;
      ctx.log(`${ctx.playerName(player)} 【仁德】将 ${picked.length} 张牌交给 ${ctx.playerName(target)}`, 'skill');
      if (player.turnFlags.rendeGiven >= 2 && !player.turnFlags.rendeHealed && player.hp < player.maxHp) {
        player.turnFlags.rendeHealed = true;
        ctx.heal(player, 1);
      }
      break;
    }
    case 'qingnang': {
      player.turnFlags.qingnang = true;
      const target = state.players[targets[0]];
      const card = ctx.takeCard(cardIds[0]);
      if (!target || !card) break;
      ctx.discardCards([card]);
      if (target.hp < target.maxHp) {
        ctx.log(`${ctx.playerName(player)} 发动【青囊】`, 'skill');
        ctx.heal(target, 1);
      }
      break;
    }
    case 'jieyin': {
      player.turnFlags.jieyin = true;
      const target = state.players[targets[0]];
      const picked = cardIds.map((id) => ctx.takeCard(id)).filter(Boolean);
      if (!target || picked.length !== 2) break;
      ctx.discardCards(picked);
      ctx.log(`${ctx.playerName(player)} 发动【结姻】`, 'skill');
      ctx.heal(player, 1);
      ctx.heal(target, 1);
      break;
    }
    case 'fanjian': {
      player.turnFlags.fanjian = true;
      const target = state.players[targets[0]];
      if (!target || !player.hand.length) break;
      ctx.log(`${ctx.playerName(player)} 对 ${ctx.playerName(target)} 发动【反间】`, 'skill');
      const suit = await ctx.ask(target, {
        kind: 'fanjianSuit',
        quick: true,
        prompt: '【反间】请选择一种花色'
      });
      const pickIdx = await ctx.ask(target, {
        kind: 'cards',
        quick: true,
        from: 'fanjian',
        count: 1,
        cards: player.hand.map((c) => c.id),
        prompt: '【反间】请抽取一张手牌（背面朝上）'
      });
      const pickIds = Array.isArray(pickIdx) ? pickIdx : [];
      const card = pickIds.length ? ctx.takeCard(pickIds[0]) : player.hand[0];
      if (!card) break;
      target.hand.push(card);
      ctx.log(`${ctx.playerName(target)} 获得 ${cardLabel(card)}`, 'skill');
      if (card.suit !== suit) {
        await ctx.dealDamage(player, target, 1, { card: null });
      } else {
        ctx.log(`${ctx.playerName(target)} 花色猜中，未受伤害`, 'skill');
      }
      break;
    }
    case 'tiaoxin': {
      player.turnFlags.tiaoxin = true;
      const target = state.players[targets[0]];
      if (!target) break;
      ctx.log(`${ctx.playerName(player)} 对 ${ctx.playerName(target)} 发动【挑衅】`, 'skill');
      const r = await ctx.requireResponse(target, 'sha', { slow: !target.isHuman, prompt: `【挑衅】是否对 ${ctx.playerName(player)} 使用【杀】？（不使用则被弃置一张牌）` });
      if (r) {
        const shaCard = r.spent?.[0] || { id: `virtual-tx-${Math.random()}`, name: '杀', sub: 'sha', type: 'basic', suit: '♥', rank: 7 };
        await resolveShaAt(ctx, target, shaCard, player, 0);
      } else {
        const pick = pickCardFromPlayer(ctx, target);
        if (pick) {
          ctx.takeCard(pick.id);
          ctx.discardCards([pick], `${ctx.playerName(player)} 弃置 ${ctx.playerName(target)} 的 ${cardLabel(pick)}`);
        }
      }
      break;
    }
    case 'luanji': {
      player.turnFlags.luanji = true;
      const picked = cardIds.map((id) => ctx.takeCard(id)).filter(Boolean);
      ctx.discardCards(picked, `${ctx.playerName(player)} 发动【乱击】将两张手牌当【万箭齐发】使用`);
      const virtual = {
        id: `lj-${Math.random()}`, name: '万箭齐发', sub: 'wanjian',
        type: 'trick', suit: picked[0]?.suit || '♥', rank: 1
      };
      await resolveAoe(ctx, player, virtual);
      break;
    }
    case 'tianyi': {
      player.turnFlags.tianyi = true;
      const target = state.players[targets[0]];
      const myCard = ctx.takeCard(cardIds[0]);
      const result = await pinDian(ctx, player, target, myCard);
      if (result === 'a') {
        player.turnFlags.tianyiWin = true;
        ctx.log(`${ctx.playerName(player)} 【天义】拼点赢！本回合攻击范围无限，可多使用一张杀且杀可额外指定一名目标`, 'skill');
      } else {
        player.turnFlags.noSha = true;
        ctx.log(`${ctx.playerName(player)} 【天义】拼点没赢，本回合不能使用杀`, 'skill');
      }
      break;
    }
    case 'luanwu': {
      player.turnFlags.luanwu = true;
      ctx.log(`${ctx.playerName(player)} 发动【乱武】！所有其他角色须对距离最近的角色使用杀，否则失去1点体力`, 'skill');
      for (const other of othersFromSeat(state, player.seat).filter((p) => p.alive)) {
        if (state.phase === 'gameOver' || !other.alive) continue;
        const near = nearestOthers(state, other);
        const sha = other.hand.find((c) => c.sub === 'sha');
        const legalNear = near.filter((t) => !targetFilter(ctx, other, '杀', t)).map((t) => t.seat);
        const canUse = legalNear.length > 0 && !!sha;
        if (canUse) {
          const use = await ctx.ask(other, {
            kind: 'choice', tag: 'luanwu-respond', quick: !other.isHuman,
            options: [{ value: 'sha', label: '对距离最近的角色使用杀' }, { value: 'lose', label: '失去1点体力' }],
            prompt: `【乱武】：请选择应对方式`
          });
          if (use === 'sha') {
            const tSel = await ctx.ask(other, {
              kind: 'targets', candidates: legalNear, min: 1, max: 1, quick: !other.isHuman,
              prompt: '【乱武】：选择杀的目标'
            });
            const tSe = Array.isArray(tSel) ? tSel[0] : tSel?.targets?.[0];
            const target = tSe != null ? state.players[tSe] : null;
            if (target && ctx.takeCard(sha.id)) {
              ctx.log(`${ctx.playerName(other)} 对 ${ctx.playerName(target)} 使用【杀】`, 'play');
              await resolveSha(ctx, other, [sha], [target]);
              continue;
            }
          }
        }
        ctx.log(`${ctx.playerName(other)} 无法使用杀，失去 1 点体力`, 'lose');
        await ctx.loseHp(other, 1, '乱武');
      }
      break;
    }
    case 'guhuo': {
      const physical = ctx.takeCard(cardIds[0]);
      if (!physical) break;
      const DECLS = ['sha', 'tao', 'wuzhong', 'chai', 'shunshou', 'juedou', 'jiedao', 'nanman', 'wanjian', 'taoyuan'];
      const opts = DECLS.map((sub) => ({ value: sub, label: CARD_NAMES[sub] }));
      opts.push({ value: 'no', label: '取消' });
      const decl = await ctx.ask(player, {
        kind: 'choice', tag: 'guhuo-declare', quick: !player.isHuman,
        options: opts, prompt: '【蛊惑】：声称这张牌是什么？'
      });
      if (!decl || decl === 'no' || !DECLS.includes(decl)) {
        player.hand.push(physical);
        break;
      }
      // 预检：按声称的牌必须能合法使用，否则取消蛊惑
      const vcard = { ...physical, name: CARD_NAMES[decl], sub: decl, type: ['sha', 'tao'].includes(decl) ? 'basic' : 'trick' };
      const pre = cardUseInfo(ctx, player, vcard);
      if (!pre.ok || pre.min > pre.targets.length) {
        player.hand.push(physical);
        break;
      }
      state.inPlay.push(physical);
      const challenger = await guhuoAskChallenge(ctx, player, CARD_NAMES[decl]);
      if (challenger) {
        const real = physical.sub === decl;
        ctx.log(`${ctx.playerName(challenger)} 质疑！亮出扣置的牌：${cardLabel(physical)}`, 'reveal');
        if (real) {
          ctx.log(`蛊惑为真！${ctx.playerName(challenger)} 失去 1 点体力`, 'lose');
          await ctx.loseHp(challenger, 1, '蛊惑');
          if (!player.alive || state.phase === 'gameOver') {
            const i0 = state.inPlay.indexOf(physical);
            if (i0 >= 0) state.inPlay.splice(i0, 1);
            toDiscard(state, [physical]);
            break;
          }
          await resolveGuhuoUse(ctx, player, physical, decl, pre);
        } else {
          ctx.log('蛊惑为假，此牌作废', 'reveal');
          const i1 = state.inPlay.indexOf(physical);
          if (i1 >= 0) state.inPlay.splice(i1, 1);
          toDiscard(state, [physical]);
        }
      } else {
        ctx.log(`无人质疑，按【${CARD_NAMES[decl]}】结算`, 'reveal');
        await resolveGuhuoUse(ctx, player, physical, decl, pre);
      }
      break;
    }
    case 'qiangxi': {
      player.turnFlags.qiangxi = (player.turnFlags.qiangxi || 0) + 1;
      const target = state.players[targets[0]];
      if (!target || !target.alive) break;
      const weaponCard = player.hand.find((c) => c.type === 'equip' && c.equipType === 'weapon');
      const options = [{ value: 'hp', label: '减少 1 点体力' }];
      if (weaponCard) options.unshift({ value: 'weapon', label: `弃置武器牌 ${weaponCard.name}` });
      const cost = await ctx.ask(player, {
        kind: 'choice', tag: 'qiangxi-cost', quick: !player.isHuman,
        options, prompt: '【强袭】选择代价'
      });
      if (cost === 'weapon' && weaponCard) {
        const c = ctx.takeCard(weaponCard.id);
        if (c) ctx.discardCards([c], `${ctx.playerName(player)} 弃置武器牌`);
      } else {
        await ctx.loseHp(player, 1, '强袭');
        if (!player.alive) break;
      }
      ctx.log(`${ctx.playerName(player)} 发动【强袭】`, 'skill');
      await ctx.dealDamage(player, target, 1, {});
      break;
    }
    case 'lijian': {
      player.turnFlags.lijian = true;
      const duelist = state.players[targets[0]];
      const victim = state.players[targets[1]];
      const card = ctx.takeCard(cardIds[0]);
      if (!duelist || !victim || !card) break;
      ctx.discardCards([card]);
      ctx.log(`${ctx.playerName(player)} 发动【离间】：${ctx.playerName(duelist)} 对 ${ctx.playerName(victim)} 视为使用【决斗】`, 'skill');
      await resolveJuedou(ctx, duelist, victim, null);
      break;
    }
    default:
      break;
  }
}

// 蛊惑结算：按声称的牌选目标并复用 resolveUse（physical 已在 inPlay 中）
async function resolveGuhuoUse(ctx, player, physical, decl, pre) {
  const { state } = ctx;
  const vname = CARD_NAMES[decl];
  let targetSeats = [];
  if (pre.min > 0 || pre.max > 0) {
    const needN = decl === 'jiedao' ? 2 : 1;
    const ans = await ctx.ask(player, {
      kind: 'targets', candidates: pre.targets, min: Math.min(pre.min, needN), max: needN,
      quick: !player.isHuman, prompt: `【蛊惑】选择【${vname}】的目标`
    });
    targetSeats = Array.isArray(ans) ? ans : (ans?.targets || []);
  }
  if (pre.min > 0 && targetSeats.length < Math.min(pre.min, decl === 'jiedao' ? 2 : 1)) {
    // 目标不足：取消使用，牌回手
    const idx = state.inPlay.indexOf(physical);
    if (idx >= 0) state.inPlay.splice(idx, 1);
    player.hand.push(physical);
    return;
  }
  await resolveUse(ctx, player, { cardIds: [physical.id], as: vname, targets: targetSeats });
}

// ---------- 牌的结算 ----------

export async function resolveUse(ctx, user, use) {
  const { state } = ctx;
  const cards = use.cardIds.map((id) => ctx.takeCard(id)).filter(Boolean);
  if (!cards.length) return;
  const name = use.as || cards[0].name;
  state.inPlay.push(...cards);
  const targets = use.targets.map((s) => state.players[s]).filter((p) => p && p.alive);

  try {
    if (!use.as && cards[0].type === 'equip') {
      const slot = cards[0].equipType;
      const old = await ctx.unequip(user, slot);
      if (old) ctx.log(`${ctx.playerName(user)} 卸下 ${cardLabel(old)}`);
      user.equips[slot] = cards[0];
      state.inPlay.splice(state.inPlay.indexOf(cards[0]), 1);
      ctx.log(`${ctx.playerName(user)} 装备了 ${cardLabel(cards[0])}`, 'use');
      return;
    }

    ctx.log(`${ctx.playerName(user)} 使用【${name}】${targets.length ? `→ ${targets.map((t) => ctx.playerName(t)).join('、')}` : ''}`, 'use');
    ctx.emitAction({
      type: 'use', sourceSeat: user.seat, targetSeat: targets[0]?.seat ?? null,
      cardName: name, cardSub: use.as ? subOfName(use.as) : cards[0].sub,
      targetSeats: targets.map((t) => t.seat)
    });

    const effectiveSub = use.as ? subOfName(use.as) : cards[0].sub;
    // 激昂：使用决斗或红色杀指定目标后摸1
    if (hasSkill(user, 'jiangang') && targets.length
      && (effectiveSub === 'juedou' || (effectiveSub === 'sha' && isRed(cards[0])))) {
      ctx.log(`${ctx.playerName(user)} 发动【激昂】摸 1 张牌`, 'skill');
      ctx.draw(user, 1, { silent: true });
    }
    switch (effectiveSub) {
      case 'sha':
        user.turnFlags.shaUsed = (user.turnFlags.shaUsed || 0) + 1;
        await resolveSha(ctx, user, cards, targets);
        break;
      case 'juedou':
        if (targets[0]) await resolveJuedou(ctx, user, targets[0], cards[0]);
        break;
      case 'tao':
        ctx.heal(user, 1);
        break;
      case 'wuzhong':
        ctx.draw(user, 2, { silent: true });
        break;
      case 'chai':
        if (targets[0]) await resolveChai(ctx, user, targets[0], cards[0], false);
        break;
      case 'shunshou':
        if (targets[0]) await resolveChai(ctx, user, targets[0], cards[0], true);
        break;
      case 'jiedao':
        if (targets[0]) await resolveJiedao(ctx, user, targets[0], state.players[use.targets[1]], cards[0]);
        break;
      case 'nanman':
      case 'wanjian':
        await resolveAoe(ctx, user, cards[0]);
        break;
      case 'taoyuan':
        for (const p of aliveFromSeat(state, user.seat)) {
          if (state.phase === 'gameOver') break;
          if (await ctx.askWuxie(cards[0], p, user)) continue;
          if (p.hp < p.maxHp) ctx.heal(p, 1);
        }
        break;
      case 'lebusishu':
        if (targets[0]) {
          if (!(await ctx.askWuxie(cards[0], targets[0], user))) {
            // 技能转化的乐（如国色）需以乐不思蜀身份进判定区，否则判定阶段不识别
            const placed = use.as
              ? { ...cards[0], name: '乐不思蜀', sub: 'lebusishu', via: use.as }
              : cards[0];
            targets[0].judgement.push(placed);
            state.inPlay.splice(state.inPlay.indexOf(cards[0]), 1);
          }
        }
        break;
      case 'shandian':
        if (!(await ctx.askWuxie(cards[0], user, user))) {
          user.judgement.push(cards[0]);
          state.inPlay.splice(state.inPlay.indexOf(cards[0]), 1);
        }
        break;
      default:
        break;
    }

    // 集智：使用非延时锦囊摸 1（按实际效果牌名判定）
    if (effectiveSub === 'wuzhong' || effectiveSub === 'chai' || effectiveSub === 'shunshou'
      || effectiveSub === 'juedou' || effectiveSub === 'jiedao' || effectiveSub === 'wuxie'
      || effectiveSub === 'nanman' || effectiveSub === 'wanjian' || effectiveSub === 'taoyuan') {
      await fireSkillHooks(ctx, 'afterTrick', { user, card: cards[0] });
    }
  } finally {
    // 未进入持久区的牌进弃牌堆
    for (const c of cards) {
      const idx = state.inPlay.indexOf(c);
      if (idx >= 0) {
        state.inPlay.splice(idx, 1);
        state.discardPile.push(c);
      }
    }
  }
}

// 杀对单个目标的完整结算（含流离/铁骑/雌雄/无双/武器骑乘）
async function resolveSha(ctx, user, shaCards, targets) {
  const { state } = ctx;
  const shaCard = shaCards[0];
  for (const target of targets) {
    if (!target.alive || state.phase === 'gameOver') break;
    await resolveShaAt(ctx, user, shaCard, target, 0);
  }
}

async function resolveShaAt(ctx, user, shaCard, target, depth) {
  const { state } = ctx;
  if (!target.alive || state.phase === 'gameOver' || depth > 3) return;

  // 流离：目标可转移
  if (hasSkill(target, 'liuli')) {
    const candidates = othersFromSeat(state, target.seat)
      .filter((p) => p.alive && p.seat !== user.seat
        && distanceTo(state, target.seat, p.seat) <= 1
        && !targetFilter(ctx, user, '杀', p))
      .map((p) => p.seat);
    if (candidates.length) {
      const redirect = await ctx.ask(target, {
        kind: 'targets',
        quick: true,
        candidates,
        min: 0,
        max: 1,
        prompt: `${ctx.playerName(user)} 对你使用【杀】，是否发动【流离】转移？`
      });
      const seats = Array.isArray(redirect) ? redirect : [];
      if (seats.length) {
        const newTarget = state.players[seats[0]];
        ctx.log(`${ctx.playerName(target)} 发动【流离】，将杀转移给 ${ctx.playerName(newTarget)}`, 'skill');
        await resolveShaAt(ctx, user, shaCard, newTarget, depth + 1);
        return;
      }
    }
  }

  // 铁骑
  let noShan = false;
  if (hasSkill(user, 'tieji')) {
    const j = await ctx.judge(user, '铁骑', (c) => c.suit === '♠');
    if (!j.ok) {
      noShan = true;
      ctx.log(`【铁骑】生效：${ctx.playerName(target)} 不能响应闪`, 'skill');
    }
  }
  // 烈弓：手牌多于目标或体力不高于目标 → 杀不可被闪响应
  if (!noShan && hasSkill(user, 'liegong')
    && (user.hand.length > target.hand.length || user.hp <= target.hp)) {
    noShan = true;
    ctx.log(`【烈弓】生效：${ctx.playerName(target)} 不能响应闪`, 'skill');
  }

  // 激昂：成为红色杀的目标
  if (isRed(shaCard) && hasSkill(target, 'jiangang') && target.alive) {
    ctx.log(`${ctx.playerName(target)} 发动【激昂】摸 1 张牌`, 'skill');
    ctx.draw(target, 1, { silent: true });
  }

  // 雌雄双股剑
  if (user.equips.weapon?.sub === 'cixiong' && target.gender !== user.gender) {
    const ans = await ctx.ask(target, {
      kind: 'choice',
      tag: 'cixiong',
      quick: true,
      options: [{ value: 'discard', label: '弃一张手牌' }, { value: 'draw', label: '令对方摸一张牌' }],
      prompt: '【雌雄双股剑】请选择'
    });
    if (ans === 'discard' && target.hand.length) {
      const picked = await askDiscardHand(ctx, target, 1);
      ctx.discardCards(picked, `${ctx.playerName(target)} 弃置手牌`);
    } else {
      ctx.draw(user, 1, { silent: true });
    }
  }

  // 闪响应（无双需两张）
  const needCount = hasSkill(user, 'wushuang') ? 2 : 1;
  let dodged = true;
  for (let i = 0; i < needCount; i++) {
    const r = await ctx.requireResponse(target, 'shan', {
      fromSha: true,
      ignoreArmor: user.equips.weapon?.sub === 'qinggang',
      noResponse: noShan,
      prompt: `${ctx.playerName(user)} 对你使用【杀】${needCount > 1 ? `（无双：需第 ${i + 1} 张闪）` : ''}`
    });
    if (!r) { dodged = false; break; }
  }

  if (dodged) {
    // 青龙偃月刀：可再出一张杀
    if (user.equips.weapon?.sub === 'qinglong' && user.alive) {
      const again = await ctx.requireResponse(user, 'sha', {
        slow: true,
        prompt: '【青龙偃月刀】是否对其再出一张杀？'
      });
      if (again) {
        await resolveShaAt(ctx, user, shaCard, target, depth + 1);
        return;
      }
    }
    // 贯石斧：弃 2 张强制伤害
    if (user.equips.weapon?.sub === 'guanshi' && user.alive && user.hand.length >= 2) {
      const force = await ctx.ask(user, {
        kind: 'choice',
        tag: 'guanshi',
        quick: true,
        options: [{ value: 'yes', label: '弃 2 张牌强制伤害' }, { value: 'no', label: '放弃' }],
        prompt: '【贯石斧】是否弃 2 张牌强制造成伤害？'
      });
      if (force === 'yes') {
        const picked = await askDiscardHand(ctx, user, 2);
        ctx.discardCards(picked, `${ctx.playerName(user)} 发动【贯石斧】`);
        await applyShaDamage(ctx, user, target, shaCard);
      }
    }
    ctx.log(`${ctx.playerName(target)} 使用闪避开了【杀】`);
    return;
  }
  await applyShaDamage(ctx, user, target, shaCard);
}

async function applyShaDamage(ctx, user, target, shaCard) {
  const amount = 1 + (user.turnFlags.luoyi ? 1 : 0);
  await ctx.dealDamage(user, target, amount, { card: shaCard });
  // 麒麟弓
  if (user.alive && target.alive && user.equips.weapon?.sub === 'qilin') {
    const horseSlots = ['horsePlus', 'horseMinus'].filter((s) => target.equips[s]);
    if (horseSlots.length) {
      const slot = horseSlots.includes('horsePlus') ? 'horsePlus' : horseSlots[0];
      const horse = await ctx.unequip(target, slot);
      if (horse) {
        ctx.discardCards([horse]);
        ctx.log(`【麒麟弓】弃置 ${ctx.playerName(target)} 的 ${cardLabel(horse)}`, 'skill');
      }
    }
  }
}

// 决斗（离间复用）
async function resolveJuedou(ctx, user, target, juedouCard) {
  const { state } = ctx;
  // 激昂：成为决斗目标（红色决斗）摸1
  if (juedouCard && isRed(juedouCard) && hasSkill(target, 'jiangang') && target.alive) {
    ctx.log(`${ctx.playerName(target)} 发动【激昂】摸 1 张牌`, 'skill');
    ctx.draw(target, 1, { silent: true });
  }
  if (juedouCard && isRed(juedouCard) && hasSkill(user, 'jiangang') && user.alive) {
    ctx.log(`${ctx.playerName(user)} 发动【激昂】摸 1 张牌`, 'skill');
    ctx.draw(user, 1, { silent: true });
  }
  let current = target;
  let other = user;
  const doubleForTarget = hasSkill(user, 'wushuang');
  for (let round = 0; round < 20; round++) {
    const times = doubleForTarget && current.seat === target.seat ? 2 : 1;
    let played = true;
    for (let i = 0; i < times; i++) {
      const r = await ctx.requireResponse(current, 'sha', {
        prompt: `【决斗】${ctx.playerName(other)} 要求你打出杀${times > 1 ? `（无双：第 ${i + 1} 张）` : ''}`
      });
      if (!r) { played = false; break; }
    }
    if (!played) {
      await ctx.dealDamage(other, current, 1 + (other.turnFlags.luoyi ? 1 : 0), { card: juedouCard });
      return;
    }
    const tmp = current;
    current = other;
    other = tmp;
  }
}

// 拆桥 / 顺手（steal=true 时牌进使用者手中）
async function resolveChai(ctx, user, target, card, steal) {
  const { state } = ctx;
  const options = [];
  if (target.hand.length) options.push({ value: 'hand', label: '手牌（随机抽取）' });
  for (const slot of ['weapon', 'armor', 'horsePlus', 'horseMinus']) {
    if (target.equips[slot]) options.push({ value: target.equips[slot].id, label: `装备：${cardLabel(target.equips[slot])}` });
  }
  for (const j of target.judgement) options.push({ value: j.id, label: `判定区：${cardLabel(j)}` });
  if (!options.length) return;
  let pickValue;
  if (options.length === 1) {
    pickValue = options[0].value;
  } else {
    pickValue = await ctx.ask(user, {
      kind: 'choice',
      tag: 'chaiZone',
      quick: !user.isHuman,
      options,
      prompt: `【${card.name}】请选择要${steal ? '获得' : '弃置'}的牌`
    });
  }
  let pickedCard = null;
  if (pickValue === 'hand') {
    const idx = Math.floor(state.rng() * target.hand.length);
    pickedCard = target.hand.splice(idx, 1)[0];
  } else if (pickValue) {
    pickedCard = ctx.takeCard(pickValue);
  }
  if (!pickedCard) return;
  if (steal) {
    user.hand.push(pickedCard);
    ctx.log(`${ctx.playerName(user)} 获得了 ${ctx.playerName(target)} 的 ${cardLabel(pickedCard)}`, 'use');
  } else {
    ctx.discardCards([pickedCard]);
    ctx.log(`${cardLabel(pickedCard)} 被弃置`, 'use');
  }
}

// 借刀杀人
async function resolveJiedao(ctx, user, holder, victim, card) {
  if (!holder?.equips.weapon) return;
  const canSha = !!victim && victim.alive;
  const ans = await ctx.ask(holder, {
    kind: 'choice',
    tag: 'jiedao',
    quick: !holder.isHuman,
    options: [
      ...(canSha ? [{ value: 'sha', label: `对 ${ctx.playerName(victim)} 出杀` }] : []),
      { value: 'give', label: '将武器交给借刀者' }
    ],
    prompt: `${ctx.playerName(user)} 对你使用【借刀杀人】`
  });
  if (ans === 'sha' && canSha) {
    const r = await ctx.requireResponse(holder, 'sha', { slow: !holder.isHuman, prompt: `【借刀杀人】请对 ${ctx.playerName(victim)} 出杀` });
    if (r) {
      const shaCard = r.spent?.[0] || card;
      await resolveShaAt(ctx, holder, shaCard, victim, 0);
      return;
    }
  }
  const weapon = holder.equips.weapon;
  if (weapon) {
    await ctx.unequip(holder, 'weapon');
    user.hand.push(weapon);
    ctx.log(`${ctx.playerName(holder)} 将 ${cardLabel(weapon)} 交给 ${ctx.playerName(user)}`, 'use');
  }
}

// 南蛮 / 万箭
async function resolveAoe(ctx, user, card) {
  const { state } = ctx;
  for (const p of othersFromSeat(state, user.seat)) {
    if (state.phase === 'gameOver') return;
    if (!p.alive) continue;
    if (isBlack(card) && hasSkill(p, 'weimu')) {
      ctx.log(`【帷幕】：【${card.name}】对 ${ctx.playerName(p)} 无效`, 'skill');
      continue;
    }
    if (card.sub === 'nanman' && hasSkill(p, 'huoshou')) {
      ctx.log(`【祸首】：【南蛮入侵】对 ${ctx.playerName(p)} 无效`, 'skill');
      continue;
    }
    if (await ctx.askWuxie(card, p, user)) continue;
    const need = card.sub === 'nanman' ? 'sha' : 'shan';
    const r = await ctx.requireResponse(p, need, {
      prompt: `【${card.name}】请打出一张${need === 'sha' ? '杀' : '闪'}`
    });
    if (!r) {
      await ctx.dealDamage(user, p, 1, { card });
    }
  }
}
