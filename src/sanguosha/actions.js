// 回合机与结算：runGame 主循环（选将 → 轮流回合 → 胜负）、六阶段、每张牌的效果、主动技能执行。

import { cardLabel, shuffle, isRed, isBlack, CARD_NAMES } from './cards.js';
import { GENERALS, findGeneral, SKILL_INFO } from './generals.js';
import {
  hasSkill, lordPlayer, aliveFromSeat, othersFromSeat, nextAliveSeat,
  alivePlayers, assignIdentities, generalOffers, applyGeneral,
  distanceTo, attackRange, inAttackRange, toDiscard, refillDrawPile, nearestOthers, recordBehavior
} from './state.js';
import {
  createCtx, dyingProcess, checkVictory, askDiscardHand, pickCardFromPlayer, flushDelayedReveals,
  pinDian, guhuoAskChallenge, tuntianCheck, gainHuashen, setHuashenActive, luoyingHook, ABORT, GAME_OVER
} from './events.js';
import {
  fireSkillHooks, checkLianying, targetFilter, convertOptions,
  activeSkills, guanxingFlow, luoshenFlow, tuxiFlow, luoyiFlow
} from './skills.js';
import { cardUseInfo, skillUseInfo, subOfName } from './moves.js';
import { aiChooseGeneral } from './ai.js';

import * as official from './official-skills.js';

export { ABORT, GAME_OVER };

// ---------- 主入口 ----------

export async function runGame(state, io = {}) {
  const ctx = createCtx(state, io);
  ctx.resolveUse = (p,use) => resolveUse(ctx,p,use);
  ctx.resolveShaAt = (p,card,target,depth) => resolveShaAt(ctx,p,card,target,depth);
  ctx.cardUseInfo = (p,card) => cardUseInfo(ctx,p,card);
  ctx.pinDian = (a,b) => pinDian(ctx,a,b);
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
      pick = await askHumanGeneral(ctx, p, offer, offers);
    } else {
      pick = aiChooseGeneral(ctx, p, offer);
    }
    applyGeneral(state, p, pick);
    // 只播报选将，不播报身份（主公身份在开局已单独公布，其余身份阵亡时才翻开）
    ctx.log(`${p.isHuman ? '你' : p.name} 选择武将【${p.generalName}】`, 'system');
  }
  // 左慈：游戏开始时获得 3 张化身牌并亮出其中一张
  for (const p of state.players) {
    if (p.general === 'zuoci' && p.alive) {
      gainHuashen(ctx, p, 3);
      const ans = await ctx.ask(p, {
        kind: 'choice', tag: 'huashen-init', quick: !p.isHuman,
        options: (p.huashenPool || []).map((id) => ({ value: id, label: `化身【${findGeneral(id)?.name}】` })),
        prompt: '【化身】亮出一张化身牌并获得其技能'
      });
      const pick = ans && ans !== 'no' ? ans : (p.huashenPool || [])[0];
      if (pick) setHuashenActive(ctx, p, pick);
    }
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
// offers：全场待选 offer 图——换一批必须排除别人手里待选的武将，否则会出现双将
export async function askHumanGeneral(ctx, p, offer, offers = null) {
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
        if (offers) for (const arr of offers.values()) taken.push(...arr);
        for (const id of current) taken.push(id); // 当前这批也不再回来
        const lord = lordPlayer(state);
        current = dealOffer(state, taken, p.seat === lord.seat ? 5 : 3);
        if (offers) offers.set(p.seat, current);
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

export async function runTurns(ctx, { maxTurns = 500 } = {}) {
  const { state } = ctx;
  state.phase = 'running';
  let seat = lordPlayer(state).seat;
  while (state.phase !== 'gameOver' && !state.aborted) {
    const p = state.players[seat];
    if (p.alive && p.faceDown) {
      p.faceDown = false;
      ctx.log(`${ctx.playerName(p)} 翻回正面，跳过此回合`, 'system');
    } else if (p.alive) {
      // 自然回合入口：翻出上一回合挂起的表象明置（技能给的额外回合不算自然回合）
      flushDelayedReveals(ctx);
      await runTurn(ctx, p);
    }
    state.activePhase = null;
    // 放权等额外回合：等外层回合 afterTurn 与清理完全结束后再执行（不递归嵌套）
    while (state.phase !== 'gameOver' && !state.aborted && state.pendingExtraTurns?.length) {
      const extraSeat = state.pendingExtraTurns.shift();
      const extra = state.players[extraSeat];
      if (extra?.alive) await runTurn(ctx, extra);
      state.activePhase = null;
    }
    if (state.phase === 'gameOver') break;
    const next = nextAliveSeat(state, seat);
    if (next == null) break; // 只剩主公（已被 checkVictory 处理）或异常
    seat = next;
    if (state.turnCount > maxTurns) {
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
  ctx.resolveUse ||= (p,use) => resolveUse(ctx,p,use);
  ctx.resolveShaAt ||= (p,card,target,depth) => resolveShaAt(ctx,p,card,target,depth);
  ctx.cardUseInfo ||= (p,card) => cardUseInfo(ctx,p,card);
  ctx.pinDian ||= (a,b) => pinDian(ctx,a,b);
  state.turnDamage = { dealt: new Set(), taken: new Set() };
  state.activePhase = 'prepare'; // 供 UI 阶段条显示；其它模块只判断是否等于 'play'。要早于 startTurn（准备阶段技能在它里面触发）
  await official.startTurn(ctx,player);
  ctx.log(`—— ${ctx.playerName(player)} 的回合 ——`, 'turn');
  if (!player.generalName) {
    // AI 数据异常兜底
    return;
  }

  // 准备阶段
  // 左慈：回合开始时可更改化身
  if (hasSkill(player, 'huashen') && player.alive && (player.huashenPool?.length || 0) > 1) {
    const options = player.huashenPool.map((id) => ({ value: id, label: `化身【${findGeneral(id)?.name}】` }));
    options.push({ value: 'no', label: '保持当前化身' });
    const ans = await ctx.ask(player, {
      kind: 'choice', tag: 'huashen-change', quick: !player.isHuman,
      options, prompt: '【化身】是否更改化身技能？'
    });
    if (ans && ans !== 'no') setHuashenActive(ctx, player, ans);
  }
  // 当先（锁定）：回合开始时执行一个额外的出牌阶段
  if (hasSkill(player, 'dangxian') && player.alive) {
    ctx.log(`${ctx.playerName(player)} 发动【当先】，执行一个额外的出牌阶段`, 'skill');
    await playPhase(ctx, player);
    if (state.phase === 'gameOver' || !player.alive) return;
  }
  // 志继（觉醒）：准备阶段无手牌 → 回1体力或摸2张，获得观星
  if (hasSkill(player, 'ziji') && player.alive && !player.hand.length
    && !(player.awakenedSkills || []).includes('guanxing')) {
    const ans = await ctx.ask(player, {
      kind: 'choice', tag: 'ziji', quick: !player.isHuman,
      options: [{ value: 'heal', label: '回复 1 点体力' }, { value: 'draw', label: '摸两张牌' }],
      prompt: '【志继】觉醒！选择回复 1 点体力或摸两张牌'
    });
    if (ans === 'heal' && player.hp < player.maxHp) ctx.heal(player, 1);
    else ctx.draw(player, 2, { silent: true });
    player.maxHp = Math.max(1, player.maxHp - 1);
    player.hp = Math.min(player.hp, player.maxHp);
    player.awakenedSkills = [...(player.awakenedSkills || []), 'guanxing'];
    ctx.log(`${ctx.playerName(player)} 发动【志继】觉醒！获得【观星】`, 'skill');
  }
  // 自立（觉醒）：准备阶段权≥3 → 回1体力或摸2，减1上限获得排异
  if (hasSkill(player, 'zili') && player.alive && (player.quan?.length || 0) >= 3
    && !(player.awakenedSkills || []).includes('paiyi')) {
    const pick = await ctx.ask(player, {
      kind: 'choice', tag: 'zili', quick: !player.isHuman,
      options: [{ value: 'heal', label: '回复 1 点体力' }, { value: 'draw', label: '摸两张牌' }],
      prompt: '【自立】觉醒！选择回复 1 点体力或摸两张牌'
    });
    if (pick === 'heal' && player.hp < player.maxHp) ctx.heal(player, 1);
    else ctx.draw(player, 2, { silent: true });
    player.maxHp = Math.max(1, player.maxHp - 1);
    player.hp = Math.min(player.hp, player.maxHp);
    player.awakenedSkills = [...(player.awakenedSkills || []), 'paiyi'];
    ctx.log(`${ctx.playerName(player)} 发动【自立】觉醒！体力上限 -1，获得【排异】`, 'skill');
  }
  // 秘计仅在结束阶段触发（准备阶段不调，避免与结束阶段重复）
  // 凿险（觉醒）：准备阶段田数≥3 → 减1上限，获得急袭
  if (hasSkill(player, 'zaoxian') && player.alive && (player.fields?.length || 0) >= 3
    && !(player.awakenedSkills || []).includes('jixi')) {
    player.maxHp = Math.max(1, player.maxHp - 1);
    player.hp = Math.min(player.hp, player.maxHp);
    player.awakenedSkills = [...(player.awakenedSkills || []), 'jixi'];
    ctx.log(`${ctx.playerName(player)} 发动【凿险】觉醒！体力上限 -1，获得【急袭】`, 'skill');
  }
  // 魂姿（觉醒）：准备阶段体力值1 → 减1上限，获得英姿+英魂
  if (hasSkill(player, 'hunzi') && player.alive && player.hp === 1
    && !(player.awakenedSkills || []).includes('yingzi')) {
    player.maxHp = Math.max(1, player.maxHp - 1);
    player.awakenedSkills = [...(player.awakenedSkills || []), 'yingzi', 'yinghun'];
    ctx.log(`${ctx.playerName(player)} 发动【魂姿】觉醒！体力上限 -1，获得【英姿】【英魂】`, 'skill');
  }
  // 英魂：回合开始阶段已受伤可发动
  if (hasSkill(player, 'yinghun') && player.alive && player.hp < player.maxHp) {
    const lost = player.maxHp - player.hp;
    const others = othersFromSeat(state, player.seat).filter((p) => p.alive);
    if (others.length) {
      const want = await ctx.ask(player, {
        kind: 'choice', tag: 'yinghun', quick: !player.isHuman,
        options: [
          { value: 'draw', label: `令其摸 ${lost} 张牌然后弃置一张手牌` },
          { value: 'discard', label: `令其摸 1 张牌然后弃置 ${lost} 张手牌` },
          { value: 'no', label: '不发动' }
        ],
        prompt: `【英魂】（X=${lost}）请选择`
      });
      if (want === 'draw' || want === 'discard') {
        const ans = await ctx.ask(player, {
          kind: 'targets', candidates: others.map((p) => p.seat), min: 1, max: 1,
          quick: !player.isHuman, prompt: '【英魂】选择目标角色'
        });
        const seat = Array.isArray(ans) ? ans[0] : ans?.targets?.[0];
        const target = seat != null ? state.players[seat] : null;
        if (target && target.alive) {
          if (want === 'draw') {
            ctx.draw(target, lost, { silent: true });
            if (target.hand.length) {
              const dropped = await askDiscardHand(ctx, target, 1);
              ctx.discardCards(dropped, `【英魂】${ctx.playerName(target)} 弃置手牌`);
            }
            ctx.log(`${ctx.playerName(player)} 发动【英魂】：${ctx.playerName(target)} 摸 ${lost} 张牌弃 1 张`, 'skill');
          } else {
            ctx.draw(target, 1, { silent: true });
            const n = Math.min(lost, target.hand.length);
            if (n > 0) {
              const dropped = await askDiscardHand(ctx, target, n);
              ctx.discardCards(dropped, `【英魂】${ctx.playerName(target)} 弃置手牌`);
            }
            ctx.log(`${ctx.playerName(player)} 发动【英魂】：${ctx.playerName(target)} 摸 1 张牌弃 ${n} 张`, 'skill');
          }
        }
      }
    }
  }
  if (hasSkill(player, 'guanxing') && player.alive) await guanxingFlow(ctx, player);
  if (hasSkill(player, 'luoshen') && player.alive) await luoshenFlow(ctx, player);

  // 判定阶段
  state.activePhase = 'judge';
  await judgmentPhase(ctx, player);
  if (state.phase === 'gameOver' || !player.alive) return;

  // 摸牌阶段
  state.activePhase = 'draw';
  await drawPhase(ctx, player);
  if (state.phase === 'gameOver' || !player.alive) return;

  // 出牌阶段
  state.activePhase = 'play';
  await playPhase(ctx, player);
  if (state.phase === 'gameOver' || !player.alive) return;

  // 弃牌阶段
  state.activePhase = 'discard';
  await discardPhase(ctx, player);
  if (state.phase === 'gameOver' || !player.alive) return;
  // 固政：其他角色弃牌阶段结束后可回收
  if (state.phaseDiscards && state.phaseDiscards.cards.length) {
    const holder = alivePlayers(state).find((p) => p.alive && p.seat !== state.phaseDiscards.seat && hasSkill(p, 'guzheng'));
    const owner = state.players[state.phaseDiscards.seat];
    if (holder && owner) {
      const want = await ctx.ask(holder, {
        kind: 'choice', tag: 'guzheng', quick: !holder.isHuman,
        options: [{ value: 'yes', label: '发动固政' }, { value: 'no', label: '不发动' }],
        prompt: `【固政】${ctx.playerName(owner)} 弃置了 ${state.phaseDiscards.cards.length} 张牌，是否回收？`
      });
      if (want === 'yes') {
        const cards = state.phaseDiscards.cards
          .map((id) => ctx.takeCard(id)).filter(Boolean);
        if (cards.length) {
          owner.hand.push(cards[0]);
          holder.hand.push(...cards.slice(1));
          ctx.log(`【固政】${ctx.playerName(holder)} 将 ${cardLabel(cards[0])} 返还给 ${ctx.playerName(owner)}，获得其余 ${cards.length - 1} 张`, 'skill');
        }
      }
    }
    state.phaseDiscards = null;
  }

  // 结束阶段
  state.activePhase = 'finish';
  await official.endTurn(ctx,player);
  // 秘计（结束阶段）
  if (hasSkill(player, 'miji') && player.alive && player.hp < player.maxHp) {
    await mijiFlow(ctx, player, '结束阶段');
  }
  // 醇醪：结束阶段武将牌上没牌时可置任意数量的杀为【醇】
  if (hasSkill(player, 'chunlao') && player.alive && !(player.chun?.length)) {
    const shas = player.hand.filter((c) => c.sub === 'sha');
    if (shas.length) {
      const want = await ctx.ask(player, {
        kind: 'choice', tag: 'chunlao', quick: !player.isHuman,
        options: [{ value: 'yes', label: `置 ${shas.length} 张杀为【醇】` }, { value: 'no', label: '不置' }],
        prompt: '【醇醪】是否将【杀】置于武将牌上称为【醇】？'
      });
      if (want === 'yes') {
        player.chun = shas.map((c) => ctx.takeCard(c.id)).filter(Boolean);
        ctx.log(`${ctx.playerName(player)} 发动【醇醪】，置 ${player.chun.length} 张杀为【醇】`, 'skill');
      }
    }
  }
  // 崩坏：回合结束时体力值不是全场最高 → 减1体力或减1上限
  if (hasSkill(player, 'benghuai') && player.alive) {
    const hasLowerHp = alivePlayers(state).some(p => p !== player && p.hp < player.hp);
    if (hasLowerHp) {
      const ans = await ctx.ask(player, {
        kind: 'choice', tag: 'benghuai', quick: !player.isHuman,
        options: [{ value: 'hp', label: '减 1 点体力' }, { value: 'max', label: '减 1 点体力上限' }],
        prompt: '【崩坏】有角色体力值比你小，请选择'
      });
      if (ans === 'max') {
        player.maxHp = Math.max(1, player.maxHp - 1);
        player.hp = Math.min(player.hp, player.maxHp);
        ctx.log(`【崩坏】${ctx.playerName(player)} 体力上限降至 ${player.maxHp}`, 'skill');
      } else {
        ctx.log(`【崩坏】${ctx.playerName(player)} 失去 1 点体力`, 'skill');
        await ctx.loseHp(player, 1, '崩坏');
      }
    }
  }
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
  // 放权：弃一张手牌令一名其他角色获得额外回合
  if (player.turnFlags.fangquan && player.alive && player.hand.length) {
    const others = othersFromSeat(state, player.seat).filter((p) => p.alive);
    const give = await ctx.ask(player, {
      kind: 'choice', tag: 'fangquan-give', quick: !player.isHuman,
      options: [{ value: 'yes', label: `弃置 1 张手牌，令他人获得额外回合` }, { value: 'no', label: '不发动' }],
      prompt: '【放权】是否弃置一张手牌并指定额外回合的角色？'
    });
    if (give === 'yes' && others.length) {
      const dropped = await askDiscardHand(ctx, player, 1);
      if (dropped.length) {
        ctx.discardCards(dropped,'【放权】弃牌');
        const ans = await ctx.ask(player, {
          kind: 'targets', candidates: others.map((p) => p.seat), min: 1, max: 1,
          quick: !player.isHuman, prompt: '【放权】选择获得额外回合的角色'
        });
        const seat = Array.isArray(ans) ? ans[0] : ans?.targets?.[0];
        const lucky = seat != null ? state.players[seat] : null;
        if (lucky && lucky.alive) {
          ctx.log(`${ctx.playerName(player)} 发动【放权】：${ctx.playerName(lucky)} 获得一个额外回合`, 'skill');
          // 排入队列，由 runTurns 在外层回合完全收尾后执行，避免递归重置 turnSeat/activePhase/turnDamage
          state.pendingExtraTurns = state.pendingExtraTurns || [];
          state.pendingExtraTurns.push(lucky.seat);
        }
      }
    }
  }
  await official.afterTurn(ctx,player);
  state.turnSeat = null;
}

async function judgmentPhase(ctx, player) {
  const { state } = ctx;
  await official.beforeJudge(ctx,player);
  // 后放入的先判定
  while (player.judgement.length && player.alive && state.phase !== 'gameOver') {
    const card = player.judgement[player.judgement.length - 1];
    if (card.sub === 'lebusishu' || card.sub === 'bingliang' || card.sub === 'shandian') {
      // 延时锦囊只有在判定阶段生效前才可被无懈可击抵消（置入判定区时不可抵消）
      if (await ctx.askWuxie(card, player, null)) {
        player.judgement.pop();
        if (card.sub === 'shandian') {
          // 无懈闪电：不判定，直接移至下家判定区
          await moveShandian(ctx, player, card);
        } else {
          ctx.log(`【${card.name}】被无懈可击抵消，不生效`, 'judge');
          ctx.discardCards([card]);
        }
        continue;
      }
    }
    if (card.sub === 'lebusishu') {
      player.judgement.pop();
      const j = await ctx.judge(player, '乐不思蜀', (c) => c.suit === '♥');
      if (j.ok) {
        ctx.log(`${ctx.playerName(player)} 判定生效，出牌阶段正常`, 'judge');
      } else {
        player.turnFlags.skipPlay = true;
        ctx.log(`${ctx.playerName(player)} 被乐不思蜀，跳过出牌阶段`, 'judge');
      }
      ctx.discardCards([card]);
    } else if (card.sub === 'bingliang') {
      player.judgement.pop();
      const j = await ctx.judge(player, '兵粮寸断', (c) => c.suit === '♣');
      if (!j.ok) {
        player.turnFlags.skipDraw = true;
        ctx.log(`${ctx.playerName(player)} 被兵粮寸断，跳过摸牌阶段`, 'judge');
      } else {
        ctx.log(`${ctx.playerName(player)} 判定生效，摸牌阶段正常`, 'judge');
      }
      ctx.discardCards([card]);
    } else if (card.sub === 'shandian') {
      player.judgement.pop();
      const j = await ctx.judge(player, '闪电', (c) => !(c.suit === '♠' && c.rank >= 2 && c.rank <= 9));
      if (!j.ok) {
        ctx.log(`${ctx.playerName(player)} 被【闪电】击中！`, 'damage');
        state.inPlay.push(card);
        try {await ctx.dealDamage(null,player,3,{card,nature:'thunder'});}
        finally {const c=await ctx.takeCardAsync(card.id);if(c)ctx.discardCards([c]);}
      } else {
        await moveShandian(ctx, player, card);
      }
    } else {
      player.judgement.pop();
      ctx.discardCards([card]);
    }
  }
}

// 闪电移至下一名存活角色的判定区（跳过无言），无处可移则弃置
async function moveShandian(ctx, player, card) {
  const { state } = ctx;
  let next = nextAliveSeat(state, player.seat);
  while (next != null && hasSkill(state.players[next], 'wuyan')) {
    ctx.log(`${ctx.playerName(state.players[next])} 【无言】：【闪电】不能移至其判定区`);
    next = nextAliveSeat(state, next);
  }
  if (next != null && next !== player.seat) {
    const moved = await ctx.takeCardAsync(card.id) || card;
    state.players[next].judgement.push(moved);
    ctx.emitAction({ type: 'shandian-move', sourceSeat: player.seat, targetSeat: next, cardSub: 'shandian' });
    ctx.log(`【闪电】移至 ${ctx.playerName(state.players[next])} 的判定区`);
  } else {
    ctx.log('【闪电】无处可移，进入弃牌堆');
    ctx.discardCards([card]);
  }
}

// 秘计：判定黑色则观牌堆顶X张（X=已损失体力值）交给一名角色
async function mijiFlow(ctx, player, phaseName) {
  const { state } = ctx;
  const want = await ctx.ask(player, {
    kind: 'choice', tag: 'miji', quick: !player.isHuman,
    options: [{ value: 'yes', label: '发动秘计' }, { value: 'no', label: '不发动' }],
    prompt: `【秘计】${phaseName}：已受伤，是否判定？`
  });
  if (want !== 'yes') return;
  const j = await ctx.judge(player, '秘计', (c) => isBlack(c));
  if (!j.ok) {
    ctx.log(`【秘计】判定为红色，无效果`, 'skill');
    return;
  }
  const lost = player.maxHp - player.hp;
  const cards = [];
  for (let i = 0; i < lost; i++) {
    refillDrawPile(state);
    const c = state.drawPile.pop();
    if (c) cards.push(c);
  }
  if (!cards.length) return;
  ctx.log(`【秘计】判定为黑色，观看牌堆顶 ${cards.length} 张：${cards.map(cardLabel).join('、')}`, 'skill');
  const others = alivePlayers(state).map((p) => p.seat);
  const ans = await ctx.ask(player, {
    kind: 'targets', candidates: others, min: 1, max: 1,
    quick: !player.isHuman, tag: 'miji-give',
    prompt: '【秘计】将这些牌交给一名角色'
  });
  const seat = Array.isArray(ans) ? ans[0] : ans?.targets?.[0];
  const lucky = seat != null ? state.players[seat] : player;
  if (lucky) {
    lucky.hand.push(...cards);
    ctx.log(`【秘计】${cards.length} 张牌交给 ${ctx.playerName(lucky)}`, 'skill');
  }
}

// 直摸 n 张（不触发英姿等，供将驰/父魂/自守的替代摸牌使用）
async function drawCardsN(ctx, player, n) {
  ctx.draw(player, n, { silent: true });
  ctx.log(`${ctx.playerName(player)} 摸了 ${n} 张牌`);
}

// 巧变：弃一张手牌跳过一个阶段
async function qiaobianSkip(ctx, player, phase) {
  const { state } = ctx;
  if (!hasSkill(player, 'qiaobian') || !player.alive || !player.hand.length) return false;
  const want = await ctx.ask(player, {
    kind: 'choice', tag: `qiaobian-${phase}`, quick: !player.isHuman,
    options: [{ value: 'yes', label: `弃一张手牌跳过${phase}阶段` }, { value: 'no', label: '正常进行' }],
    prompt: `【巧变】是否弃一张手牌跳过${phase}阶段？`
  });
  if (want !== 'yes') return false;
  const dropped = await askDiscardHand(ctx, player, 1);
  if (!dropped.length) return false;
  ctx.discardCards(dropped,'【巧变】弃牌');
  player.turnFlags.skipped=(player.turnFlags.skipped||0)+1;
  ctx.log(`${ctx.playerName(player)} 发动【巧变】，弃一张手牌跳过${phase}阶段`, 'skill');
  if (phase === '摸牌') player.turnFlags.qiaobianDraw = true;
  return true;
}

async function drawPhase(ctx, player) {
  if(await official.skipPhase(ctx,player,'draw')) return;
  const { state } = ctx;
  // 一将成名 2013：称象（曹冲）——每名其他角色的摸牌阶段开始前可弃牌令其获得三张随机牌并跳过摸牌阶段
  if (alivePlayers(state).some((p) => p.alive && hasSkill(p, 'chengxiang') && p !== player)) {
    const owner = alivePlayers(state).find((p) => p.alive && hasSkill(p, 'chengxiang') && p !== player);
    if (owner) {
      const droppable = owner.hand.length > 0 || Object.values(owner.equips).some(Boolean);
      if (droppable) {
        const want = await ctx.ask(owner, {
          kind: 'choice', tag: 'chengxiang', quick: !owner.isHuman,
          options: [{ value: 'yes', label: '弃一张牌发动【称象】' }, { value: 'no', label: '不发动' }],
          prompt: `【称象】${ctx.playerName(player)} 摸牌阶段开始前，弃一张牌令其获得三种随机牌？`
        });
        if (want === 'yes') {
          // 弃一张
          const allCards = [...owner.hand, ...Object.values(owner.equips).filter(Boolean)];
          const idx = Math.floor(state.rng() * allCards.length);
          const dropped = allCards[idx];
          if (dropped.type === 'equip' || dropped.equipType) {
            const slot = dropped.equipType;
            await ctx.unequip(owner, slot);
          } else {
            await ctx.takeCardAsync(dropped.id);
          }
          ctx.discardCards([dropped], `【称象】${ctx.playerName(owner)} 弃置 ${cardLabel(dropped)}`);
          // 给 player 三张随机牌：1基本+1普通锦囊+1装备
          const giveBasic = () => state.drawPile.splice(state.drawPile.findIndex((c) => c.type === 'basic'), 1)[0];
          const giveTrick = () => state.drawPile.splice(state.drawPile.findIndex((c) => c.type === 'trick'), 1)[0];
          const giveEquip = () => state.drawPile.splice(state.drawPile.findIndex((c) => c.type === 'equip'), 1)[0];
          // drawPile.findIndex 返回首次出现的索引，splice 删除
          const idxBasic = state.drawPile.findIndex((c) => c.type === 'basic');
          const idxTrick = state.drawPile.findIndex((c) => c.type === 'trick');
          const idxEquip = state.drawPile.findIndex((c) => c.type === 'equip');
          if (idxBasic >= 0) { const c = state.drawPile.splice(idxBasic, 1)[0]; player.hand.push(c); }
          if (idxTrick >= 0) { const c = state.drawPile.splice(idxTrick, 1)[0]; player.hand.push(c); }
          if (idxEquip >= 0) { const c = state.drawPile.splice(idxEquip, 1)[0]; player.hand.push(c); }
          ctx.log(`【称象】${ctx.playerName(player)} 获得3张随机牌（基本+锦囊+装备）并跳过摸牌阶段`, 'skill');
          return; // 跳过摸牌
        }
      }
    }
  }
  // 将驰：多摸不能杀 / 少摸杀无限
  if (hasSkill(player, 'jiangchi') && player.alive) {
    const pick = await ctx.ask(player, {
      kind: 'choice', tag: 'jiangchi', quick: !player.isHuman,
      options: [
        { value: 'more', label: '多摸一张牌（本回合不能用杀）' },
        { value: 'less', label: '少摸一张牌（杀无距离且可多用一张）' },
        { value: 'no', label: '正常摸牌' }
      ],
      prompt: '【将驰】请选择'
    });
    if (pick === 'more') {
      player.turnFlags.jiangchiMore = true;
      await drawCardsN(ctx, player, 3);
      return;
    }
    if (pick === 'less') {
      player.turnFlags.tianyiWin = true; // 复用：杀无距离+多用一张
      await drawCardsN(ctx, player, 1);
      return;
    }
  }
  // 父魂：放弃摸牌亮出牌堆顶两张，颜色相同则本回合拥有武圣咆哮
  if (hasSkill(player, 'fuhun') && player.alive) {
    const want = await ctx.ask(player, {
      kind: 'choice', tag: 'fuhun', quick: !player.isHuman,
      options: [{ value: 'yes', label: '放弃摸牌，亮出牌堆顶两张牌' }, { value: 'no', label: '正常摸牌' }],
      prompt: '【父魂】是否发动？'
    });
    if (want === 'yes') {
      const top = [];
      for (let i = 0; i < 2; i++) {
        refillDrawPile(state);
        const c = state.drawPile.pop();
        if (c) top.push(c);
      }
      player.hand.push(...top);
      ctx.log(`${ctx.playerName(player)} 发动【父魂】亮出并获得：${top.map(cardLabel).join('、')}`, 'skill');
      if (top.length === 2 && isRed(top[0]) === isRed(top[1])) {
        player.turnFlags.fuhun = true;
        ctx.log(`【父魂】两张牌颜色相同，本回合拥有【武圣】【咆哮】`, 'skill');
      }
      return;
    }
  }
  // 自守：已受伤可多摸X（X=已损失体力值），本回合不能对其他角色用牌
  if (hasSkill(player, 'zishou') && player.alive && player.hp < player.maxHp) {
    const x = player.maxHp - player.hp;
    const want = await ctx.ask(player, {
      kind: 'choice', tag: 'zishou', quick: !player.isHuman,
      options: [{ value: 'yes', label: `多摸 ${x} 张牌（本回合不能对其他角色用牌）` }, { value: 'no', label: '正常摸牌' }],
      prompt: '【自守】是否发动？'
    });
    if (want === 'yes') {
      player.turnFlags.zishou = true;
      await drawCardsN(ctx, player, 2 + x);
      return;
    }
  }
  if (await qiaobianSkip(ctx, player, '摸牌')) {
    // 跳过摸牌：可获得至多两名角色各一张手牌
    const rich = othersFromSeat(state, player.seat).filter((p) => p.alive && p.hand.length);
    if (rich.length) {
      const ans = await ctx.ask(player, {
        kind: 'targets', candidates: rich.map((p) => p.seat), min: 1, max: Math.min(2, rich.length),
        quick: !player.isHuman, tag: 'qiaobian-draw',
        prompt: '【巧变】获得至多两名角色的各一张手牌'
      });
      const seats = Array.isArray(ans) ? ans : ans?.targets || [];
      for (const seat of seats.slice(0, 2)) {
        const p = state.players[seat];
        if (!p || !p.hand.length) continue;
        const got = pickCardFromPlayer(ctx, p);
        if (got) {
          await ctx.takeCardAsync(got.id);
          player.hand.push(got);
        }
      }
      if (seats.length) ctx.log(`${ctx.playerName(player)} 【巧变】获得 ${Math.min(2, seats.length)} 名角色的各一张手牌`, 'skill');
    }
    return true; // 跳过正常摸牌
  }
  if (player.turnFlags.skipDraw) {
    player.turnFlags.skipped=(player.turnFlags.skipped||0)+1;
    player.turnFlags.skipDraw = false;
    ctx.log(`${ctx.playerName(player)} 跳过摸牌阶段`, 'judge');
    return;
  }
  if(hasSkill(player,'shuangxiong')&&await official.want(ctx,player,'shuangxiong')){const j=await ctx.judge(player,'双雄');if(!j.card)return;player.turnFlags.shuangxiong=isRed(j.card)?'red':'black';const c=ctx.takeCard(j.card.id);if(c)player.hand.push(c);ctx.log('【双雄】替代摸牌，获得判定牌并以反色牌转化决斗','skill');return;}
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
      options: [{ value: 'yes', label: `发动再起（亮${lost}张）` }, { value: 'no', label: '正常摸牌' }],
      prompt: `【再起】放弃摸牌，亮出牌堆顶 ${lost} 张牌获得其中的♥牌？`
    });
    if (want === 'yes') {
      const revealed = [];
      for (let i = 0; i < lost; i++) {
        refillDrawPile(state);
        const c = state.drawPile.pop();
        if (c) revealed.push(c);
      }
      const rest=revealed.filter(c=>c.suit==='♥');
      const gained=revealed.filter(c=>c.suit!=='♥');
      ctx.heal(player,rest.length);
      player.hand.push(...gained);
      toDiscard(state, rest);
      ctx.log(`${ctx.playerName(player)} 发动【再起】：亮出 ${revealed.map(cardLabel).join(' ')}，回复${rest.length}点体力并获得其余${gained.length}张牌`, 'skill');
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
  if(await official.skipPhase(ctx,player,'discard')) return;
  if (await qiaobianSkip(ctx, player, '弃牌')) return;
  if (hasSkill(player, 'keji')
    && !player.turnFlags.playShaUsedOrResponded) {
    ctx.log(`${ctx.playerName(player)} 发动【克己】跳过弃牌阶段`, 'skill');
    return;
  }
  const { state } = ctx;
  let limit = player.turnFlags.jigong ? (player.turnFlags.playDamage||0) : player.hp;
  limit += player.turnFlags.mingjian||0;
  if(player.identity==='lord'&&hasSkill(player,'xueyi'))limit+=othersFromSeat(state,player.seat).filter(t=>t.faction==='群').length*2;
  if (hasSkill(player, 'quanji')) limit += (player.quan?.length || 0); // 权计：手牌上限+权数
  if (hasSkill(player, 'zongshi')) {
    const factions = new Set(alivePlayers(state).filter((p) => p.alive).map((p) => p.faction));
    limit += factions.size; // 宗室：手牌上限+势力数
  }
  const extra = player.hand.length - limit;
  if (extra <= 0) return;
  const picked = await askDiscardHand(ctx, player, extra);
  if (picked.length) {
    ctx.discardCards(picked, `${ctx.playerName(player)} 弃置 ${picked.length} 张手牌`);
    await official.afterDiscard(ctx,player,picked);
    state.phaseDiscards = { seat: player.seat, cards: picked.map((c) => c.id) };
    await checkLianying(ctx, player);
  }
}

// ---------- 出牌阶段 ----------

async function playPhase(ctx, player) {
  if (player.turnFlags.skipPlay) {player.turnFlags.skipped=(player.turnFlags.skipped||0)+1;return;}
  if(await official.skipPhase(ctx,player,'play')) return;
  ctx.state.activePhase = 'play';
  ctx.state.playDamageOccurred = false;
  await official.startPlay(ctx,player);
  try { await playPhaseBody(ctx,player); }
  finally { if (player.alive && ctx.state.phase !== 'gameOver') await official.endPlay(ctx,player); ctx.state.activePhase = null; }
}
async function playPhaseBody(ctx, player) {
  const { state } = ctx;
  if (player.turnFlags.skipPlay) return;
  // 巧变：弃一张手牌跳过出牌阶段并移动场上一张牌
  if (hasSkill(player, 'qiaobian') && player.alive && player.hand.length) {
    const want = await ctx.ask(player, {
      kind: 'choice', tag: 'qiaobian-出牌', quick: !player.isHuman,
      options: [{ value: 'yes', label: '弃一张手牌跳过出牌阶段' }, { value: 'no', label: '正常出牌' }],
      prompt: '【巧变】是否弃一张手牌跳过出牌阶段并移动场上的一张牌？'
    });
    if (want === 'yes') {
      const dropped = await askDiscardHand(ctx, player, 1);
      if (dropped.length) {
        ctx.discardCards(dropped,'【巧变】弃牌');
        player.turnFlags.skipped=(player.turnFlags.skipped||0)+1;
        ctx.log(`${ctx.playerName(player)} 发动【巧变】，弃一张手牌跳过出牌阶段`, 'skill');
        // 收集场上装备/判定区可移动的牌
        const zones = [];
        for (const p of alivePlayers(state)) {
          for (const slot of ['weapon', 'armor', 'horsePlus', 'horseMinus']) {
            if (p.equips[slot]) zones.push({ owner: p, slot, card: p.equips[slot] });
          }
          for (const j of p.judgement) zones.push({ owner: p, slot: 'judgement', card: j });
        }
        if (zones.length) {
          const pick = await ctx.ask(player, {
            kind: 'choice', tag: 'qiaobian-move', quick: !player.isHuman,
            options: zones.slice(0, 12).map((z, i) => ({
              value: String(i),
              label: `${ctx.playerName(z.owner)} 的 ${z.slot === 'judgement' ? '判定区' : '装备区'} ${cardLabel(z.card)}`
            })),
            prompt: '【巧变】选择要移动的场上牌'
          });
          const zi = Number(pick);
          const z = zones[zi];
          if (z) {
            const dests = alivePlayers(state).filter((p) => {
              if (p.seat === z.owner.seat) return false;
              if (z.slot === 'judgement') {
                return !p.judgement.some((c) => c.sub === z.card.sub) && !(z.card.sub === 'shandian' && isBlack(z.card) && hasSkill(p, 'weimu')) && !hasSkill(p, 'wuyan');
              }
              return !p.equips[z.slot];
            }).map((p) => p.seat);
            if (dests.length) {
              const ans = await ctx.ask(player, {
                kind: 'targets', candidates: dests, min: 1, max: 1,
                quick: !player.isHuman, prompt: '【巧变】移动到哪名角色的对应区域？'
              });
              const seat = Array.isArray(ans) ? ans[0] : ans?.targets?.[0];
              const dest = seat != null ? state.players[seat] : null;
              if (dest) {
                if (z.slot === 'judgement') {
                  const idx = z.owner.judgement.findIndex((c) => c.id === z.card.id);
                  if (idx >= 0) z.owner.judgement.splice(idx, 1);
                  dest.judgement.push(z.card);
                } else {
                  const moved=await ctx.unequip(z.owner,z.slot,{discard:false});
                  if (moved) dest.equips[z.slot] = moved;
                }
                ctx.log(`【巧变】${cardLabel(z.card)} 移至 ${ctx.playerName(dest)} 的${z.slot === 'judgement' ? '判定区' : '装备区'}`, 'skill');
              }
            }
          }
        }
        return;
      }
    }
  }
  // 放权：可跳过出牌阶段，回合结束时弃一张手牌令一名其他角色获得额外回合
  if (hasSkill(player, 'fangquan') && player.alive) {
    const want = await ctx.ask(player, {
      kind: 'choice', tag: 'fangquan', quick: !player.isHuman,
      options: [{ value: 'yes', label: '跳过出牌阶段（放权）' }, { value: 'no', label: '正常出牌' }],
      prompt: '【放权】跳过出牌阶段，回合结束时令一名其他角色获得额外回合？'
    });
    if (want === 'yes') {
      player.turnFlags.fangquan = true;
      return;
    }
  }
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
  const state = ctx.state;
  if (!ans || ans.type === 'end') return { end: true };
  const ids = (ans.cardIds || []).map((id) => player.hand.find((c) => c.id === id)).filter(Boolean);
  const targets=(ans.targets||[]).map(Number);
  if(new Set(ans.cardIds||[]).size!==(ans.cardIds||[]).length||new Set(targets).size!==targets.length)return null;

  if (ans.type === 'skill') {
    const def = activeSkills(ctx, player).find((s) => s.skill === ans.skill);
    if (!def) return null;
    if (def.mode === 'official') return {skill: ans.skill, cardIds: [], targets: []};
    if (def.mode === 'convert') {
      if (!ids.length) return null;
      const info = skillUseInfo(ctx, player, ans.skill);
      if (targets.length < (info.min ?? 1) || targets.length > (info.max ?? 1)) return null;
      if (targets.length && !info.targets.includes(targets[0])) return null;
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
      if(ids.length!==2||ids[0].suit!==ids[1].suit)return null;
      return { skill: 'luanji', cardIds: ids.map((c) => c.id) };
    }
    if (ans.skill === 'qiangxi') {
      if ((player.turnFlags.qiangxi||0)>=1 || targets.length !== 1) return null;
      return { skill: 'qiangxi', targets };
    }
    if (ans.skill === 'tianyi') {
      if (player.turnFlags.tianyi || ids.length !== 1 || targets.length !== 1) return null;
      return { skill: 'tianyi', cardIds: ids.map((c) => c.id), targets };
    }
    if (ans.skill === 'luanwu') {
      if(player.limitFlags.luanwu)return null;
      return { skill: 'luanwu', cardIds: [] };
    }
    if (ans.skill === 'xinzhan') {
      if (player.hand.length <= player.maxHp) return null;
      return { skill: 'xinzhan', cardIds: [] };
    }
    if (ans.skill === 'yicheng') {
      if (ids.length !== 1 || targets.length !== 1) return null;
      return { skill: 'yicheng', cardIds: ids.map((c) => c.id), targets };
    }
    if (ans.skill === 'mingce') {
      if (player.turnFlags.mingce || ids.length !== 1 || targets.length !== 1) return null;
      if (ids[0].type !== 'equip' && ids[0].sub !== 'sha') return null;
      return { skill: 'mingce', cardIds: ids.map((c) => c.id), targets };
    }
    if (ans.skill === 'ganlu') {
      if (player.turnFlags.ganlu || targets.length !== 2) return null;
      const eq = (p) => Object.values(p.equips).filter(Boolean).length;
      const mine = player.maxHp - player.hp;
      const a = state.players[targets[0]];
      const b = state.players[targets[1]];
      if (!a || !b || Math.abs(eq(a) - eq(b)) > mine) return null;
      return { skill: 'ganlu', cardIds: [], targets };
    }
    if (ans.skill === 'xianzhen') {
      if (player.turnFlags.xianzhen != null || ids.length !== 1 || targets.length !== 1) return null;
      return { skill: 'xianzhen', cardIds: ids.map((c) => c.id), targets };
    }
    if (ans.skill === 'qice') {
      if (player.turnFlags.qice || !player.hand.length || ids.length !== player.hand.length) return null;
      return { skill: 'qice', cardIds: ids.map((c) => c.id), targets: [] };
    }
    if (ans.skill === 'paiyi') {
      if (player.turnFlags.paiyi || targets.length !== 1 || (player.quan?.length || 0) < 1) return null;
      return { skill: 'paiyi', cardIds: [], targets };
    }
    if (ans.skill === 'anxu') {
      if (player.turnFlags.anxu || targets.length !== 2) return null;
      const a = state.players[targets[0]];
      const b = state.players[targets[1]];
      if (!a || !b || a.hand.length === b.hand.length || !a.hand.length || !b.hand.length) return null;
      return { skill: 'anxu', cardIds: [], targets };
    }
    if (ans.skill === 'jiefan') {
      if (player.limitFlags?.jiefan || targets.length !== 1) return null;
      return { skill: 'jiefan', cardIds: [], targets };
    }
    if(ans.skill==='jixi'){if(targets.length!==1||!(player.fields?.length))return null;return {skill:'jixi',cardIds:[],targets};}
    if (ans.skill === 'chongzhu') {
      const okCard = ids[0] && (ids[0].sub === 'tiesuo'
        || (ids[0].suit === '♣' && hasSkill(player, 'lianhuan')));
      if (ids.length !== 1 || !okCard) return null;
      return { skill: 'chongzhu', cardIds: ids.map((c) => c.id) };
    }
    if (ans.skill === 'zhiba') {
      if (player.turnFlags.zhiba) return null;
      return { skill: 'zhiba', cardIds: ids.map((c) => c.id) };
    }
    if (ans.skill === 'quhu') {
      if (player.turnFlags.quhu || ids.length !== 1 || targets.length !== 1) return null;
      return { skill: 'quhu', cardIds: ids.map((c) => c.id), targets };
    }
    if (ans.skill === 'dimeng') {
      if (player.turnFlags.dimeng || ids.length !== 1 || targets.length !== 2) return null;
      return { skill: 'dimeng', cardIds: ids.map((c) => c.id), targets };
    }
    if (ans.skill === 'zhijian') {
      if (ids.length !== 1 || ids[0].type !== 'equip' || targets.length !== 1) return null;
      return { skill: 'zhijian', cardIds: ids.map((c) => c.id), targets };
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
    // 丈八/多张杀优先：双牌当杀要先于单牌合法性判断（单牌自身可能不可出，如满血的桃）
    if (ids.length === 2) {
      if (player.equips.weapon?.sub !== 'zhangba') return null;
      const killInfo = cardUseInfo(ctx, player, { ...first, name: '杀', sub: 'sha' }, '杀');
      if (!killInfo.ok || !killInfo.targets.includes(targets[0])) return null;
      return { use: { cardIds: ids.map((c) => c.id), as: '杀', targets } };
    }
    if (ids.length > 2) return null;
    const info = cardUseInfo(ctx, player, first, as);
    if(!info.ok)return null;
    if(as && ids.length===1){const allowed=activeSkills(ctx,player).some(d=>d.mode==='convert'&&d.as===as&&d.filter?.(first));if(!allowed)return null;}
    const effInfo = as ? cardUseInfo(ctx, player, first, as) : info;
    if (targets.length < (effInfo.min || 0) || targets.length > (effInfo.max || 0)) return null;
    // 借刀两段目标单独校验：首目标必须是持械者，次目标（被杀者）在其可杀范围内；
    // 只选持械者（1 目标）也合法——对方若不杀则交出武器
    if (effInfo.victims) {
      if (!effInfo.targets.includes(targets[0])) return null;
      if (targets.length === 2 && !(effInfo.victims[targets[0]] || []).includes(targets[1])) return null;
      return { use: { cardIds: ids.map((c) => c.id), as, targets } };
    }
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
  const skillLabel = SKILL_INFO[skill]?.name
    || activeSkills(ctx, player).find((s) => s.skill === skill)?.label
    || skill;
  ctx.emitAction({ type: 'skill', sourceSeat: player.seat, cardSub: skill, cardName: skillLabel });
  if (official.officialActive(ctx,player).some(s=>s.skill===skill)) { await official.executeOfficial(ctx,player,skill); return; }
  switch (skill) {
    case 'zhiheng': {
      player.turnFlags.zhiheng = true;
      const picked = [];
      for (const id of cardIds) {
        const c = await ctx.takeCardAsync(id);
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
      const card = await ctx.takeCardAsync(cardIds[0]);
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
      const card = pickIds.length ? await ctx.takeCardAsync(pickIds[0]) : player.hand[0];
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
          await ctx.takeCardAsync(pick.id);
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
      const myCard = await ctx.takeCardAsync(cardIds[0]);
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
      player.turnFlags.luanwu=true;player.limitFlags.luanwu=true;
      ctx.log(`${ctx.playerName(player)} 发动【乱武】！所有其他角色须对距离最近的角色使用杀，否则失去1点体力`, 'skill');
      for (const other of othersFromSeat(state, player.seat).filter((p) => p.alive)) {
        if (state.phase === 'gameOver' || !other.alive) continue;
        const near = nearestOthers(state, other);
        const sha = other.hand.find((c) => c.sub === 'sha');
        const legalNear=near.filter(t=>inAttackRange(state,other.seat,t.seat)&&!targetFilter(ctx,other,'杀',t)).map((t) => t.seat);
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
            if(target){
              ctx.log(`${ctx.playerName(other)} 对 ${ctx.playerName(target)} 使用【杀】`, 'play');
              await resolveUse(ctx,other,{cardIds:[sha.id],targets:[target.seat]});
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
      const physical = await ctx.takeCardAsync(cardIds[0]);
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
    case 'jixi': {
      // 急袭：将一张田当顺手牵羊使用（无距离限制受屯田减距影响）
      const target = state.players[targets[0]];
      const fieldCard = (player.fields || [])[0];
      if (!target || !fieldCard) break;
      ctx.log(`${ctx.playerName(player)} 发动【急袭】，将【田】${cardLabel(fieldCard)} 当【顺手牵羊】使用`, 'skill');
      // takeCard 会从 fields 区移除该牌，这里不要提前过滤
      await resolveUse(ctx, player, { cardIds: [fieldCard.id], as: '顺手牵羊', targets });
      break;
    }
    case 'xinzhan': {
      player.turnFlags.xinzhan = true;
      const top = [];
      for (let i = 0; i < 3; i++) {
        refillDrawPile(state);
        const c = state.drawPile.pop();
        if (c) top.push(c);
      }
      ctx.log(`${ctx.playerName(player)} 发动【心战】观看牌堆顶三张：${top.map(cardLabel).join('、')}`, 'skill');
      const hearts = top.filter((c) => c.suit === '♥');
      const rest = top.filter((c) => c.suit !== '♥');
      if (hearts.length) {
        player.hand.push(...hearts);
        ctx.log(`【心战】获得红桃牌 ${hearts.map(cardLabel).join('、')}`, 'skill');
      }
      state.drawPile.push(...rest); // 其余置于牌堆底
      break;
    }
    case 'yicheng': {
      const target = state.players[targets[0]];
      const cost = await ctx.takeCardAsync(cardIds[0]);
      if (!target || !cost) break;
      ctx.discardCards([cost], `${ctx.playerName(player)} 【疑城】弃置一张牌`);
      const virtualSha = { id: `yc-${player.seat}-${state.turnCount}`, name: '杀', sub: 'sha', type: 'basic', suit: '♦', rank: 7 };
      ctx.log(`${ctx.playerName(player)} 发动【疑城】，视为对 ${ctx.playerName(target)} 使用【杀】`, 'skill');
      await resolveShaAt(ctx, player, virtualSha, target, 0, { yicheng: true });
      break;
    }
    case 'mingce': {
      player.turnFlags.mingce = true;
      const receiver = state.players[targets[0]];
      const card = await ctx.takeCardAsync(cardIds[0]);
      if (!receiver || !card) { if (card) player.hand.push(card); break; }
      receiver.hand.push(card);
      ctx.log(`${ctx.playerName(player)} 发动【明策】将 ${cardLabel(card)} 交给 ${ctx.playerName(receiver)}`, 'skill');
      const pick = await ctx.ask(receiver, {
        kind: 'choice', tag: 'mingce-respond', quick: !receiver.isHuman,
        options: [{ value: 'sha', label: '视为对其指定角色使用【杀】' }, { value: 'draw', label: '摸一张牌' }],
        prompt: `【明策】请选择`
      });
      if (pick === 'draw') {
        ctx.draw(receiver, 1, { silent: true });
        break;
      }
      // 明策使用者选择目标（接收者攻击范围内）
      const cands = othersFromSeat(state, receiver.seat).filter((p) => p.alive && inAttackRange(state, receiver.seat, p.seat) && p.seat !== player.seat).map((p) => p.seat);
      if (!cands.length) {
        ctx.draw(receiver, 1, { silent: true });
        break;
      }
      const tSel = await ctx.ask(player, { kind: 'targets', candidates: cands, min: 1, max: 1, quick: !player.isHuman, prompt: '【明策】选择杀的目标' });
      const seat = Array.isArray(tSel) ? tSel[0] : tSel?.targets?.[0];
      const victim = seat != null ? state.players[seat] : null;
      if (victim && victim.alive) {
        const vSha = { id: `mc-${player.seat}-${state.turnCount}`, name: '杀', sub: 'sha', type: 'basic', suit: '♦', rank: 7 };
        await resolveShaAt(ctx, receiver, vSha, victim, 0);
      }
      break;
    }
    case 'ganlu': {
      const a=state.players[targets[0]],b=state.players[targets[1]];
      if(!a||!b||!a.alive||!b.alive||a===b||player.turnFlags.ganlu)break;
      const eq=p=>Object.values(p.equips).filter(Boolean).length;
      if(Math.abs(eq(a)-eq(b))>player.maxHp-player.hp)break;
      player.turnFlags.ganlu=true;
      const moving=[];
      for(const [from,to]of [[a,b],[b,a]])for(const slot of Object.keys(from.equips)){
        if(!from.equips[slot])continue;
        const card=await ctx.unequip(from,slot,{discard:false});
        if(card){state.inPlay.push(card);moving.push({to,slot,card});}
      }
      for(const {to,slot,card}of moving){ctx.takeCard(card.id);if(to.alive)to.equips[slot]=card;else ctx.discardCards([card]);}
      ctx.log(`【甘露】${ctx.playerName(a)} 与 ${ctx.playerName(b)} 交换装备区里的牌`, 'skill');
      break;
    }
    case 'xianzhen': {
      player.turnFlags.xianzhen = null; // 先占位防重复
      const rival = state.players[targets[0]];
      const myCard = await ctx.takeCardAsync(cardIds[0]);
      const result = await pinDian(ctx, player, rival, myCard);
      if (result === 'a') {
        player.turnFlags.xianzhen = rival.seat;
        ctx.log(`${ctx.playerName(player)} 【陷阵】拼点赢！本回合无视与 ${ctx.playerName(rival)} 的距离及其防具，对其用杀无次数限制`, 'skill');
      } else {
        player.turnFlags.xianzhen = undefined;
        player.turnFlags.noSha = true;
        ctx.log(`${ctx.playerName(player)} 【陷阵】拼点没赢，本回合不能使用杀`, 'skill');
      }
      break;
    }
    case 'qice': {
      player.turnFlags.qice = true;
      const DECLS = ['wuzhong', 'chai', 'shunshou', 'juedou', 'jiedao', 'nanman', 'wanjian', 'taoyuan'];
      const opts2 = DECLS.map((sub) => ({ value: sub, label: CARD_NAMES[sub] }));
      opts2.push({ value: 'no', label: '取消' });
      const decl = await ctx.ask(player, {
        kind: 'choice', tag: 'qice-declare', quick: !player.isHuman,
        options: opts2, prompt: '【奇策】将所有手牌当哪张普通锦囊使用？'
      });
      if (!decl || decl === 'no' || !DECLS.includes(decl)) break;
      const vcard = { id: `qc-${player.seat}-${state.turnCount}`, name: CARD_NAMES[decl], sub: decl, type: 'trick', suit: '♥', rank: 1 };
      const pre = cardUseInfo(ctx, player, vcard);
      if (!pre.ok || pre.min > pre.targets.length) break;
      let targetSeats = [];
      if (pre.min > 0 || pre.max > 0) {
        const needN = decl === 'jiedao' ? 2 : 1;
        const ans = await ctx.ask(player, {
          kind: 'targets', candidates: pre.targets, min: Math.min(pre.min, needN), max: needN,
          quick: !player.isHuman, prompt: `【奇策】选择【${CARD_NAMES[decl]}】的目标`
        });
        targetSeats = Array.isArray(ans) ? ans : (ans?.targets || []);
      }
      if (pre.min > 0 && targetSeats.length < Math.min(pre.min, decl === 'jiedao' ? 2 : 1)) break;
      const handCards = player.hand.map((c) => c.id);
      await resolveUse(ctx, player, { cardIds: handCards, as: CARD_NAMES[decl], targets: targetSeats });
      break;
    }
    case 'paiyi': {
      player.turnFlags.paiyi = true;
      const quanCard = (player.quan || []).pop();
      if (!quanCard) break;
      toDiscard(state, [quanCard]);
      const target = state.players[targets[0]];
      if (!target || !target.alive) break;
      ctx.draw(target, 2, { silent: true });
      ctx.log(`${ctx.playerName(player)} 发动【排异】移去一张【权】，${ctx.playerName(target)} 摸 2 张牌`, 'skill');
      if (target.hand.length > player.hand.length) {
        ctx.log(`【排异】${ctx.playerName(target)} 手牌更多，受到 1 点伤害`, 'skill');
        await ctx.dealDamage(player, target, 1, { why: '排异' });
      }
      break;
    }
    case 'anxu': {
      player.turnFlags.anxu = true;
      const a = state.players[targets[0]];
      const b = state.players[targets[1]];
      if (!a || !b || !a.alive || !b.alive) break;
      const [less, more] = a.hand.length < b.hand.length ? [a, b] : [b, a];
      const idx = Math.floor(state.rng() * more.hand.length);
      const gained = more.hand.splice(idx, 1)[0];
      less.hand.push(gained);
      ctx.log(`${ctx.playerName(player)} 发动【安恤】：${ctx.playerName(less)} 获得 ${ctx.playerName(more)} 的手牌`, 'skill');
      const suits = new Set(less.hand.filter((c) => c.id !== gained.id).map((c) => c.suit));
      if (!suits.has(gained.suit)) {
        ctx.draw(player, 1, { silent: true });
        ctx.log(`【安恤】获得的牌花色为 ${gained.suit}，与原有手牌花色均不同，${ctx.playerName(player)} 摸一张牌`, 'skill');
      }
      break;
    }
    case 'jiefan': {
      player.limitFlags = player.limitFlags || {};
      player.limitFlags.jiefan = true;
      const target = state.players[targets[0]];
      if (!target || !target.alive) break;
      ctx.log(`${ctx.playerName(player)} 发动【解烦】，指定 ${ctx.playerName(target)}`, 'skill');
      for (const p of aliveFromSeat(state, player.seat)) {
        if (!p.alive || p.seat === target.seat) continue;
        if (!inAttackRange(state, p.seat, target.seat)) continue;
        const weapon = p.equips.weapon;
        const options = [];
        if (weapon) options.push({ value: 'discard', label: `弃置武器 ${cardLabel(weapon)}` });
        options.push({ value: 'draw', label: '令其摸一张牌' });
        const pick = await ctx.ask(p, {
          kind: 'choice', tag: 'jiefan-respond', quick: !p.isHuman,
          options, prompt: `【解烦】请选择`
        });
        if (pick === 'discard' && weapon) {
          const w = await ctx.unequip(p, 'weapon');
          if(w)ctx.log(`【解烦】${ctx.playerName(p)} 弃置武器牌`);
        } else {
          ctx.draw(target, 1, { silent: true });
          ctx.log(`【解烦】${ctx.playerName(target)} 摸一张牌`, 'skill');
        }
      }
      break;
    }
    case 'chongzhu': {
      const c=await ctx.takeCardAsync(cardIds[0]);
      if (!c) break;
      ctx.discardCards([c], `${ctx.playerName(player)} 【重铸】铁索连环`);
      ctx.draw(player, 1, { silent: true });
      break;
    }
    case 'zhiba': {
      const lord=lordPlayer(state);
      if(!lord||!lord.alive||!hasSkill(lord,'zhiba')||lord===player||player.faction!=='吴'||player.turnFlags.zhiba)break;
      player.turnFlags.zhiba=true;
      if((lord.awakenedSkills||[]).includes('yingzi')){
        const allow=await ctx.ask(lord,{kind:'choice',tag:'zhiba-refuse',options:[{value:'yes',label:'接受拼点'},{value:'no',label:'拒绝拼点'}],prompt:'【制霸】是否接受拼点？'});
        if(allow==='no')break;
      }
      const myCard=cardIds.length?await ctx.takeCardAsync(cardIds[0]):null;
      await pinDian(ctx,player,lord,myCard,{reward:async result=>{
        if(result==='a')return null;
        const gain=await ctx.ask(lord,{kind:'choice',tag:'zhiba-gain',options:[{value:'yes',label:'获得拼点牌'},{value:'no',label:'不获得'}],prompt:'【制霸】是否获得两张拼点牌？'});
        return gain==='yes'?lord:null;
      }});
      ctx.log('【制霸】拼点结算完毕','skill');
      break;
    }
    case 'quhu': {
      // 驱虎：与体力值大于自己的角色拼点；赢→其对其攻击范围内我选角色造成1伤害；没赢→其对我造成1伤害
      player.turnFlags.quhu = true;
      const rival = state.players[targets[0]];
      const myCard = await ctx.takeCardAsync(cardIds[0]);
      const result = await pinDian(ctx, player, rival, myCard);
      if (result === 'a' && rival.alive) {
        const cands = othersFromSeat(state, rival.seat).filter((p) => p.alive && inAttackRange(state, rival.seat, p.seat)).map((p) => p.seat);
        if (!cands.length) {
          ctx.log(`【驱虎】${ctx.playerName(rival)} 攻击范围内无角色，无效果`);
          break;
        }
        const ans = await ctx.ask(player, { kind: 'targets', candidates: cands, min: 1, max: 1, quick: !player.isHuman, prompt: '【驱虎】选择被虎噬的角色' });
        const seat = Array.isArray(ans) ? ans[0] : ans?.targets?.[0];
        const victim = seat != null ? state.players[seat] : null;
        if (victim && victim.alive) {
          ctx.log(`【驱虎】拼点赢，${ctx.playerName(rival)} 对 ${ctx.playerName(victim)} 造成 1 点伤害`, 'skill');
          await ctx.dealDamage(rival, victim, 1, { why: '驱虎' });
        }
      } else if (rival.alive) {
        ctx.log(`【驱虎】拼点没赢，${ctx.playerName(rival)} 对 ${ctx.playerName(player)} 造成 1 点伤害`, 'skill');
        await ctx.dealDamage(rival, player, 1, { why: '驱虎' });
      }
      break;
    }
    case 'dimeng': {
      // 缔盟：弃置手牌数差的牌，交换两名角色手牌
      player.turnFlags.dimeng = true;
      const a = state.players[targets[0]];
      const b = state.players[targets[1]];
      if (!a || !b || !a.alive || !b.alive) break;
      const diff = Math.abs(a.hand.length - b.hand.length);
      if (diff > 0) {
        if (player.hand.length < diff) {
          ctx.log(`【缔盟】手牌不足 ${diff} 张，无法交换`);
          break;
        }
        const picked = await askDiscardHand(ctx, player, diff);
        ctx.discardCards(picked, `【缔盟】${ctx.playerName(player)} 弃置 ${diff} 张手牌`);
      }
      const tmp = a.hand; a.hand = b.hand; b.hand = tmp;
      ctx.log(`【缔盟】${ctx.playerName(a)} 与 ${ctx.playerName(b)} 交换手牌`, 'skill');
      break;
    }
    case 'zhijian': {
      // 直谏：将手牌装备牌置于其他角色装备区，然后摸一张
      const target = state.players[targets[0]];
      const equipCard = await ctx.takeCardAsync(cardIds[0]);
      if (!target || !equipCard) break;
      const slot = equipCard.equipType;
      const old = await ctx.unequip(target, slot);
      if (old) ctx.log(`${ctx.playerName(target)} 的 ${cardLabel(old)} 被替换`);
      target.equips[slot] = equipCard;
      ctx.log(`${ctx.playerName(player)} 【直谏】将 ${cardLabel(equipCard)} 置于 ${ctx.playerName(target)} 的装备区，摸一张牌`, 'skill');
      ctx.draw(player, 1, { silent: true });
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
        const c = await ctx.takeCardAsync(weaponCard.id);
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
      const card = await ctx.takeCardAsync(cardIds[0]);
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
  ctx.resolveUse ||= (p,use) => resolveUse(ctx,p,use);
  ctx.resolveShaAt ||= (p,card,target,depth) => resolveShaAt(ctx,p,card,target,depth);
  ctx.cardUseInfo ||= (p,card) => cardUseInfo(ctx,p,card);
  const originalUser = user;
  const cards = use.cardIds.map((id) => ctx.takeCard(id)).filter(Boolean);
  if (!cards.length) return;
  const name = use.as || cards[0].name;
  state.inPlay.push(...cards);
  const targets = use.targets.map((s) => state.players[s]).filter((p) => p && p.alive);

  try {
    const asName=use.as || (hasSkill(user,'shizhi')&&user.hp===1&&cards[0].sub==='shan'?'杀':null);
    const effective = asName ? {...cards[0],sub:subOfName(asName),name:asName,type:['杀','闪','桃','酒'].includes(asName)?'basic':['乐不思蜀','兵粮寸断','闪电'].includes(asName)?'delay':'trick'} : cards[0];
    effective.physicalIds=cards.map(c=>c.id);
    if(effective.sub==='sha'&&state.activePhase==='play')originalUser.turnFlags.playShaUsedOrResponded=true;
    if(effective.type==='basic') originalUser.turnFlags.huomoUsed=[...new Set([...(originalUser.turnFlags.huomoUsed||[]),effective.sub])];
    user=await official.zenhui(ctx,user,effective,targets);
    if(effective.sub==='sha')originalUser.turnFlags.shaUsed=(originalUser.turnFlags.shaUsed||0)+1;
    await official.cardUsed(ctx,originalUser,effective,targets);
    if (!use.as && cards[0].type === 'equip') {
      const slot = cards[0].equipType;
      const old = await ctx.unequip(user, slot);
      if (old) ctx.log(`${ctx.playerName(user)} 卸下 ${cardLabel(old)}`);
      user.equips[slot] = cards[0];
      state.inPlay.splice(state.inPlay.indexOf(cards[0]), 1);
      ctx.emitAction({type:'use',sourceSeat:user.seat,cardName:cards[0].name,cardSub:cards[0].sub,cards:cards.map(c=>({...c})),targetSeats:[user.seat]});
      ctx.log(`${ctx.playerName(user)} 装备了 ${cardLabel(cards[0])}`, 'use');
      return;
    }

    ctx.log(`${ctx.playerName(user)} 使用【${name}】${targets.length ? `→ ${targets.map((t) => ctx.playerName(t)).join('、')}` : ''}`, 'use');
    const effectiveSub=effective.sub;
    if(effective.type==='trick') await fireSkillHooks(ctx,'afterTrick',{user:originalUser,card:effective});
    // AOE（南蛮/万箭/桃园）目标由结算内部算出：动效层补全为全部其他存活角色
    const AOE_SUBS = new Set(['nanman', 'wanjian', 'taoyuan']);
    const fxTargets = AOE_SUBS.has(effectiveSub) && !targets.length
      ? othersFromSeat(state, user.seat).filter((p) => p.alive)
      : targets;
    ctx.emitAction({
      type: 'use', sourceSeat: user.seat, targetSeat: fxTargets[0]?.seat ?? null,
      cardName: effective.name, cardSub: effectiveSub, cards:cards.map(c=>({...c})),
      targetSeats: fxTargets.map((t) => t.seat)
    });
    // 激昂：使用决斗或红色杀指定目标后摸1
    if (hasSkill(user, 'jiangang') && targets.length
      && (effectiveSub === 'juedou' || (effectiveSub === 'sha' && isRed(cards[0])))) {
      ctx.log(`${ctx.playerName(user)} 发动【激昂】摸 1 张牌`, 'skill');
      ctx.draw(user, 1, { silent: true });
    }
    switch (effectiveSub) {
      case 'sha':
        await resolveSha(ctx,user,[effective],targets);
        await official.afterSha(ctx,user,effective,targets);
        break;
        break;
      case 'juedou':
        for (const t of targets) {
          if (await ctx.askWuxie(effective, t, user)) continue; // 决斗可被无懈抵消
          await resolveJuedou(ctx, user, t, effective);
        }
        break;
      case 'tao':
        ctx.heal(user, 1);
        break;
      case 'jiu':
        user.turnFlags.jiuUsed = true;
        user.turnFlags.drunk = true;
        ctx.log(`${ctx.playerName(user)} 使用【酒】，本回合下一张【杀】伤害+1`, 'use');
        break;
      case 'huogong':
        for(const t of targets) await resolveHuogong(ctx,user,t,effective);
        break;
      case 'tiesuo':
        for (const p of targets) {
          if (!p || !p.alive) continue;
          if(await ctx.askWuxie(effective,p,user)) continue;
          p.chained = !p.chained;
          if(p.chained) await official.turned(ctx,p,'chain');
          ctx.log(`【铁索连环】${ctx.playerName(p)} ${p.chained ? '被横置（连环）' : '被重置（解除连环）'}`, 'use');
        }
        break;
      case 'bingliang':
        if (targets[0] && targets[0].alive) {
          recordBehavior(state, 'trick', originalUser.seat, targets[0].seat, 1, { sub: 'bingliang', hostile: true });
          // 延时锦囊置入判定区时不可被无懈（判定阶段生效前才能无懈抵消）
          const placed = use.as
            ? { ...cards[0], name: '兵粮寸断', sub: 'bingliang', via: use.as }
            : cards[0];
          targets[0].judgement.push(placed);
          state.inPlay.splice(state.inPlay.indexOf(cards[0]), 1);
        }
        break;
      case 'wuzhong':
        if(!await ctx.askWuxie(effective,user,user)) ctx.draw(user,2,{silent:true});
        break;
      case 'chai':
        for (const t of targets) {
          if (await ctx.askWuxie(effective, t, user)) continue; // 过河拆桥可被无懈抵消
          recordBehavior(state, 'trick', originalUser.seat, t.seat, 1, { sub: 'chai', hostile: true });
          await resolveChai(ctx, user, t, effective, false);
        }
        break;
      case 'shunshou':
        for (const t of targets) {
          if (await ctx.askWuxie(effective, t, user)) continue; // 顺手牵羊可被无懈抵消
          recordBehavior(state, 'trick', originalUser.seat, t.seat, 1, { sub: 'shunshou', hostile: true });
          await resolveChai(ctx, user, t, effective, true);
        }
        break;
      case 'jiedao':
        if (targets[0] && !(await ctx.askWuxie(cards[0], targets[0], user))) {
          await resolveJiedao(ctx, user, targets[0], state.players[use.targets[1]], cards[0]);
        }
        break;
      case 'nanman':
      case 'wanjian':
        await resolveAoe(ctx,user,effective);
        // 巨象：其他角色使用的南蛮入侵结算结束后置入弃牌堆时，祝融获得之
        if (effectiveSub === 'nanman') {
          const rong = alivePlayers(state).find((p) => p.alive && p.seat !== user.seat && hasSkill(p, 'juxiang'));
          if (rong) {
            const got = await ctx.takeCardAsync(cards[0].id);
            if (got) {
              rong.hand.push(got);
              ctx.log(`${ctx.playerName(rong)} 发动【巨象】获得【南蛮入侵】`, 'skill');
            }
          }
        }
        break;
      case 'taoyuan':
        for (const p of aliveFromSeat(state, user.seat)) {
          if (state.phase === 'gameOver') break;
          // 无言：徐庶的普通锦囊不能指定他人，他人的普通锦囊也不能指定徐庶
          if (p !== user && (hasSkill(p, 'wuyan') || hasSkill(user, 'wuyan'))) continue;
          if (await ctx.askWuxie(cards[0], p, user)) continue;
          if (p.hp < p.maxHp) ctx.heal(p, 1);
        }
        break;
      case 'wugu': {
        // 五谷丰登：亮出存活角色数的牌，从使用者开始按座次各选一张（每份可被无懈）
        const alive = alivePlayers(state);
        const shown = [];
        for (let i = 0; i < alive.length; i++) {
          refillDrawPile(state);
          const c = state.drawPile.pop();
          if (c) shown.push(c);
        }
        ctx.log(`${ctx.playerName(user)} 使用【五谷丰登】，亮出 ${shown.map(cardLabel).join('、')}`, 'use');
        ctx.emitAction({ type: 'wugu-show', sourceSeat: user.seat, cardName: '五谷丰登', cards: shown.map((c) => ({ ...c })) });
        for (const p of aliveFromSeat(state, user.seat)) {
          if (state.phase === 'gameOver' || !p.alive || !shown.length) break;
          // 无言：徐庶的普通锦囊不能指定他人，他人的普通锦囊也不能指定徐庶
          if (p !== user && (hasSkill(p, 'wuyan') || hasSkill(user, 'wuyan'))) continue;
          if (await ctx.askWuxie(cards[0], p, user)) {
            ctx.log(`【五谷丰登】对 ${ctx.playerName(p)} 的发牌被无懈可击抵消`, 'skill');
            continue;
          }
          const options = shown.map((c) => ({ value: c.id, label: cardLabel(c) }));
          const ans = await ctx.ask(p, {
            kind: 'choice', tag: 'wugu-pick', quick: !p.isHuman,
            cards: shown.map((c) => c.id), // UI 亮牌点选
            options, prompt: '【五谷丰登】请选择一张牌获得'
          });
          const pick = shown.find((c) => c.id === ans) || shown[0];
          shown.splice(shown.indexOf(pick), 1);
          p.hand.push(pick);
          ctx.emitAction({ type: 'wugu-pick', sourceSeat: p.seat, cardId: pick.id, cardName: pick.name });
          ctx.log(`${ctx.playerName(p)} 从【五谷丰登】获得 ${cardLabel(pick)}`, 'use');
        }
        ctx.emitAction({ type: 'wugu-end' });
        if (shown.length) toDiscard(state, shown);
        break;
      }
      case 'lebusishu':
        if (targets[0]) {
          recordBehavior(state, 'trick', originalUser.seat, targets[0].seat, 1, { sub: 'lebusishu', hostile: true });
          // 延时锦囊置入判定区时不可被无懈（判定阶段生效前才能无懈抵消）
          const placed = use.as
            ? { ...cards[0], name: '乐不思蜀', sub: 'lebusishu', via: use.as }
            : cards[0];
          targets[0].judgement.push(placed);
          state.inPlay.splice(state.inPlay.indexOf(cards[0]), 1);
        }
        break;
      case 'shandian':
        // 闪电挂自己判定区同样不可被无懈（轮到判定时才可抵消）
        user.judgement.push(cards[0]);
        state.inPlay.splice(state.inPlay.indexOf(cards[0]), 1);
        break;
      default:
        break;
    }

  } finally {
    if (hasSkill(originalUser,'benxi') && state.turnSeat===originalUser.seat) originalUser.turnFlags.benxi=(originalUser.turnFlags.benxi||0)+1;
    // 未进入持久区的牌进弃牌堆
    const toDrop = [];
    for (const c of cards) {
      const idx = state.inPlay.indexOf(c);
      if (idx >= 0) {
        state.inPlay.splice(idx, 1);
        state.discardPile.push(c);
        toDrop.push(c);
      }
    }
    // 使用完毕不属于弃置：落英只处理弃置和判定牌。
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

export async function resolveShaAt(ctx, user, shaCard, target, depth, sopts = {}) {
  const { state } = ctx;
  if(depth===0&&!shaCard.physicalIds?.length)ctx.emitAction({type:'use',sourceSeat:user.seat,cardName:'杀',cardSub:'sha',cards:shaCard.id?[{...shaCard}]:[],targetSeats:[target.seat]});
  if (!target.alive || state.phase === 'gameOver' || depth > 3) return;

  await official.qiuyuan(ctx,user,shaCard,target,depth);
  // 杀的属性：朱雀羽扇把普通杀视为火杀；疠火：程普可将普通杀当火杀
  let shaNature=shaCard.nature||'normal';
  if(shaNature==='normal'&&user.equips.weapon?.sub==='zhuque'&&await official.want(ctx,user,'zhuque')) shaNature='fire';
  if (shaNature === 'normal' && shaCard.sub === 'sha' && hasSkill(user, 'lihuo')) {
    const want = await ctx.ask(user, {
      kind: 'choice', tag: 'lihuo', quick: !user.isHuman,
      options: [{ value: 'yes', label: '当火杀使用（伤害后失去1点体力）' }, { value: 'no', label: '普通杀' }],
      prompt: '【疠火】是否将这张普通杀当火杀使用？'
    });
    if (want === 'yes') {
      shaNature = 'fire';
      sopts.lihuoFire = true;
    }
  }
  // 毅重：于禁无防具时黑色杀对其无效
  if (isBlack(shaCard) && !target.equips.armor && hasSkill(target, 'yizhong')) {
    ctx.log(`【毅重】：黑色【杀】对 ${ctx.playerName(target)} 无效`, 'skill');
    return;
  }
  // 藤甲：普通杀对藤甲无效（青釭剑无视防具；陷阵赢无视其防具）
  const xz = user.turnFlags.xianzhen;
  const ignoreTargetArmor=user.equips.weapon?.sub==='qinggang'||(xz!=null&&target.seat===xz)||official.benxiArmor(ctx,user);
  if (shaNature === 'normal' && target.equips.armor?.sub === 'tengjia' && !ignoreTargetArmor) {
    ctx.log(`【藤甲】：普通【杀】对 ${ctx.playerName(target)} 无效`, 'skill');
    return;
  }
  // 享乐：刘禅为杀目标时，使用者需额外弃一张基本牌，否则此杀无效
  if (hasSkill(target, 'xiangle') && user.alive) {
    const basic = user.hand.find((c) => c.type === 'basic' && c.id !== shaCard.id);
    if (!basic) {
      ctx.log(`【享乐】：${ctx.playerName(user)} 无基本牌可弃，【杀】对 ${ctx.playerName(target)} 无效`, 'skill');
      return;
    }
    const ans = await ctx.ask(user, {
      kind: 'choice', tag: 'xiangle', quick: !user.isHuman,
      options: [{ value: 'yes', label: `弃置基本牌 ${cardLabel(basic)}` }, { value: 'no', label: '此杀无效' }],
      prompt: `【享乐】是否额外弃置一张基本牌，让【杀】指定 ${ctx.playerName(target)}？`
    });
    if (ans !== 'yes') {
      ctx.log(`【享乐】：${ctx.playerName(user)} 放弃弃牌，【杀】对 ${ctx.playerName(target)} 无效`, 'skill');
      return;
    }
    const paid = await ctx.takeCardAsync(basic.id);
    if (paid) ctx.discardCards([paid], `【享乐】${ctx.playerName(user)} 弃置基本牌`);
  }

  // 流离：弃置一张手牌或装备牌，转移到弃牌后仍在自身攻击范围内的角色。
  if (hasSkill(target, 'liuli')) {
    const costs = [...target.hand, ...Object.values(target.equips).filter(Boolean)];
    const inRangeAfterCost = (card, candidate) => {
      const equips = {...target.equips};
      for (const slot of Object.keys(equips)) if (equips[slot]?.id === card.id) equips[slot] = null;
      const players = state.players.map(p => p === target ? {...p, equips} : p);
      return inAttackRange({...state, players}, target.seat, candidate.seat);
    };
    const candidates = othersFromSeat(state, target.seat)
      .filter(p => p.alive && p.seat !== user.seat && !targetFilter(ctx, user, '杀', p)
        && costs.some(card => inRangeAfterCost(card, p)));
    const [newTarget] = await official.selectTargets(ctx, target, 'liuli', candidates, 0, 1);
    if (newTarget) {
      const cost = await official.pick(ctx, target, 'liuli', costs.filter(card => inRangeAfterCost(card, newTarget)), true);
      if (cost) {
        const paid = await ctx.takeCardAsync(cost.id);
        if (paid) {
          ctx.discardCards([paid], `【流离】${ctx.playerName(target)} 弃置一张牌`);
          ctx.log(`${ctx.playerName(target)} 发动【流离】，将杀转移给 ${ctx.playerName(newTarget)}`, 'skill');
          await resolveShaAt(ctx, user, shaCard, newTarget, depth + 1, sopts);
          return;
        }
      }
    }
  }

  // 铁骑
  let noShan = false;
  if (hasSkill(user, 'tieji')) {
    const j=await ctx.judge(user,'铁骑',c=>isRed(c));
    if(j.ok) {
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

  // 闪响应（无双需两张；肉林：董卓对女性、女性对董卓的杀需两张）
  const roulin = (hasSkill(user, 'roulin') && target.gender === 'f')
    || (hasSkill(target, 'roulin') && user.gender === 'f');
  const needCount=(hasSkill(user,'wushuang')||roulin)?2:1;
  let dodged = true;
  for (let i = 0; i < needCount; i++) {
    const r = await ctx.requireResponse(target, 'shan', {
      fromSha: true,
      ignoreArmor: ignoreTargetArmor,
      noResponse: noShan,
      prompt: `${ctx.playerName(user)} 对你使用【杀】${needCount > 1 ? `（无双：需第 ${i + 1} 张闪）` : ''}`
    });
    if (!r) { dodged = false; break; }
    (shaCard.shanSpent ||= []).push(...(r.spent||[]));
  }

  if (dodged) {
    ctx.emitAction({ type: 'dodge', sourceSeat: target.seat, targetSeat: user.seat });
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
        await applyShaDamage(ctx, user, target, shaCard, shaNature, sopts);
      }
    }
    ctx.log(`${ctx.playerName(target)} 使用闪避开了【杀】`);
    // 猛进：杀被闪抵消时可弃置其一张牌
    if (hasSkill(user, 'mengjin') && user.alive && target.alive) {
      const want = await ctx.ask(user, {
        kind: 'choice', tag: 'mengjin', quick: !user.isHuman,
        options: [{ value: 'yes', label: '弃置其一张牌' }, { value: 'no', label: '不发动' }],
        prompt: '【猛进】是否弃置其一张牌？'
      });
      if (want === 'yes') {
        const got = pickCardFromPlayer(ctx, target);
        if (got) {
          await ctx.takeCardAsync(got.id);
          ctx.discardCards([got], `【猛进】弃置 ${ctx.playerName(target)} 的 ${cardLabel(got)}`);
        }
      }
    }
    return;
  }
  await applyShaDamage(ctx, user, target, shaCard, shaNature, sopts);
}

async function applyShaDamage(ctx, user, target, shaCard, nature = 'normal', sopts = {}) {
  // 潜袭：杀对距离1目标造成伤害时可判定，非红桃防止伤害改为减1体力上限
  if (hasSkill(user, 'qianxi') && distanceTo(ctx.state, user.seat, target.seat) <= 1 && target.maxHp > 0) {
    const want = await ctx.ask(user, {
      kind: 'choice', tag: 'qianxi', quick: !user.isHuman,
      options: [{ value: 'yes', label: '发动潜袭（判定非红桃则防伤并减其上限）' }, { value: 'no', label: '正常造成伤害' }],
      prompt: '【潜袭】是否发动？'
    });
    if (want === 'yes') {
      const j = await ctx.judge(user, '潜袭', (c) => !(c.suit === '♥'));
      if (j.ok) {
        target.maxHp = Math.max(1, target.maxHp - 1);
        target.hp = Math.min(target.hp, target.maxHp);
        ctx.log(`【潜袭】判定非红桃，防止伤害，${ctx.playerName(target)} 体力上限减至 ${target.maxHp}`, 'skill');
        return;
      }
      ctx.log(`【潜袭】判定为红桃，正常造成伤害`, 'skill');
    }
  }
  let amount = 1 + (user.turnFlags.luoyi ? 1 : 0);
  // 疑城：徐盛视为的杀，手牌数不小于其则伤害+1
  if (sopts.yicheng && user.hand.length >= target.hand.length) {
    amount += 1;
    ctx.log(`【疑城】手牌数不小于目标，伤害 +1`, 'skill');
  }
  // 酒：下一张杀伤害+1
  if (user.turnFlags.drunk) {
    amount += 1;
    user.turnFlags.drunk = false;
    ctx.log(`【酒】生效，伤害 +1`, 'skill');
  }
  // 古锭刀：目标没有手牌则伤害+1
  if (user.equips.weapon?.sub === 'guding' && !target.hand.length) {
    amount += 1;
    ctx.log(`【古锭刀】生效，${ctx.playerName(target)} 无手牌伤害 +1`, 'skill');
  }
  // 寒冰剑：可防止伤害，改为弃置其两张牌
  if (user.equips.weapon?.sub === 'hanbing' && user.alive) {
    const want = await ctx.ask(user, {
      kind: 'choice', tag: 'hanbing', quick: !user.isHuman,
      options: [{ value: 'yes', label: '弃置其两张牌（防止伤害）' }, { value: 'no', label: '正常造成伤害' }],
      prompt: '【寒冰剑】是否发动？'
    });
    if (want === 'yes') {
      const zones = [];
      if (target.hand.length) zones.push('hand');
      for (const slot of ['weapon', 'armor', 'horsePlus', 'horseMinus']) if (target.equips[slot]) zones.push(slot);
      for (let i = 0; i < 2 && (target.hand.length || Object.values(target.equips).some(Boolean)); i++) {
        const use = zones.length > 1 ? await ctx.ask(user, {
          kind: 'choice', tag: 'hanbing-zone', quick: !user.isHuman,
          options: [
            ...(target.hand.length ? [{ value: 'hand', label: '手牌' }] : []),
            ...['weapon', 'armor', 'horsePlus', 'horseMinus'].filter((sl) => target.equips[sl]).map((sl) => ({ value: sl, label: `装备：${cardLabel(target.equips[sl])}` }))
          ], prompt: '【寒冰剑】弃置其一张牌'
        }) : zones[0];
        if (use === 'hand') {
          const picked = await askDiscardHand(ctx, target, 1);
          ctx.discardCards(picked, `【寒冰剑】弃置 ${ctx.playerName(target)} 的手牌`);
        } else if (use && use !== 'no') {
          const c = await ctx.unequip(target, use);
          if(c)ctx.log(`【寒冰剑】弃置 ${ctx.playerName(target)} 的装备`);
        }
      }
      ctx.log(`【寒冰剑】防止伤害，改为弃置 ${ctx.playerName(target)} 两张牌`, 'skill');
      return;
    }
  }
  await ctx.dealDamage(user,target,amount,{card:shaCard,nature,ignoreArmor:user.equips.weapon?.sub==='qinggang'||user.turnFlags.xianzhen===target.seat||official.benxiArmor(ctx,user)});
  // 疠火：以此法当火杀使用并造成伤害后失去1点体力
  if (sopts.lihuoFire && nature === 'fire' && user.alive) {
    ctx.log(`【疠火】火杀造成伤害，${ctx.playerName(user)} 失去 1 点体力`, 'skill');
    await ctx.loseHp(user, 1, '疠火');
  }
  // 烈刃：造成伤害后可拼点，赢则获得其一张牌
  if (hasSkill(user, 'lieren') && user.alive && target.alive && target.hand.length) {
    const result = await pinDian(ctx, user, target);
    if (result === 'a') {
      const got = pickCardFromPlayer(ctx, target);
      if (got) {
        await ctx.takeCardAsync(got.id);
        user.hand.push(got);
        ctx.log(`${ctx.playerName(user)} 发动【烈刃】拼点赢，获得 ${ctx.playerName(target)} 的 ${cardLabel(got)}`, 'skill');
      }
    }
  }
  // 麒麟弓
  if (user.alive && target.alive && user.equips.weapon?.sub === 'qilin') {
    const horseSlots = ['horsePlus', 'horseMinus'].filter((s) => target.equips[s]);
    if (horseSlots.length) {
      const slot = horseSlots.includes('horsePlus') ? 'horsePlus' : horseSlots[0];
      const horse = await ctx.unequip(target, slot);
      if (horse) {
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
  // 注：使用者侧激昂由 resolveUse 统一结算（任何决斗），这里不再重复摸牌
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
// 火攻：目标展示一张手牌，使用者弃同花色手牌则造成1点火焰伤害
async function resolveHuogong(ctx, user, target, card) {
  const { state } = ctx;
  if (await ctx.askWuxie(card, target, user)) return;
  if (!target.alive || !target.hand.length) return;
  let shown;
  if (target.hand.length === 1 || !target.isHuman) {
    shown = target.hand[Math.floor(state.rng() * target.hand.length)];
  } else {
    const ans = await ctx.ask(target, {
      kind: 'cards', from: 'hand', count: 1,
      prompt: '【火攻】请展示一张手牌'
    });
    const ids = Array.isArray(ans) ? ans : ans?.cardIds || [];
    shown = target.hand.find((c) => c.id === ids[0]) || target.hand[0];
  }
  ctx.log(`${ctx.playerName(target)} 展示 ${cardLabel(shown)}`, 'reveal');
  const sameSuit = user.hand.filter((c) => c.suit === shown.suit);
  if (!sameSuit.length || !user.alive) {
    ctx.log(`${ctx.playerName(user)} 无同花色手牌，【火攻】未造成伤害`);
    return;
  }
  const opts = sameSuit.map((c) => ({ value: c.id, label: `弃 ${cardLabel(c)}` }));
  opts.push({ value: 'no', label: '不弃置' });
  const pick = await ctx.ask(user, {
    kind: 'choice', tag: 'huogong-discard', quick: !user.isHuman,
    options: opts, prompt: `【火攻】弃置一张${shown.suit}手牌，对其造成1点火焰伤害？`
  });
  if (!pick || pick === 'no') return;
  const c = await ctx.takeCardAsync(pick);
  if (c) ctx.discardCards([c]);
  await ctx.dealDamage(user, target, 1, { card, nature: 'fire' });
}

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
    pickedCard = await ctx.takeCardAsync(pickValue);
  }
  if (!pickedCard) return;
  if (steal) {
    user.hand.push(pickedCard);
    ctx.log(`${ctx.playerName(user)} 获得了 ${ctx.playerName(target)} 的 ${cardLabel(pickedCard)}`, 'use');
  } else {
    ctx.discardCards([pickedCard]);
    ctx.log(`${cardLabel(pickedCard)} 被弃置`, 'use');
    await luoyingHook(ctx, target, [pickedCard]);
  }
  await tuntianCheck(ctx, target); // 屯田：回合外失去牌可判定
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
    await ctx.unequip(holder,'weapon',{discard:false});
    user.hand.push(weapon);
    ctx.log(`${ctx.playerName(holder)} 将 ${cardLabel(weapon)} 交给 ${ctx.playerName(user)}`, 'use');
  }
}

// 南蛮 / 万箭
async function resolveAoe(ctx, user, card) {
  const { state } = ctx;
  // 祸首②：其他角色使用【南蛮入侵】时，孟获代替成为此牌伤害的来源
  // （反馈/刚烈/恩怨的对象、击杀奖惩、身份推断记账都落在孟获头上）
  const huoshouHolder = card.sub === 'nanman' && !hasSkill(user, 'huoshou')
    ? alivePlayers(state).find((p) => p.alive && hasSkill(p, 'huoshou'))
    : null;
  if (huoshouHolder) ctx.log(`【祸首】：${ctx.playerName(huoshouHolder)} 代替成为【南蛮入侵】的伤害来源`, 'skill');
  for (const p of othersFromSeat(state, user.seat)) {
    if (state.phase === 'gameOver') return;
    if (!p.alive) continue;
    if (isBlack(card) && hasSkill(p, 'weimu')) {
      ctx.log(`【帷幕】：【${card.name}】对 ${ctx.playerName(p)} 无效`, 'skill');
      continue;
    }
    // 藤甲：南蛮入侵与万箭齐发无效
    if (p.equips.armor?.sub === 'tengjia' && user.equips.weapon?.sub !== 'qinggang') {
      ctx.log(`【藤甲】：【${card.name}】对 ${ctx.playerName(p)} 无效`, 'skill');
      continue;
    }
    if (card.sub === 'nanman' && hasSkill(p, 'huoshou')) {
      ctx.log(`【祸首】：【南蛮入侵】对 ${ctx.playerName(p)} 无效`, 'skill');
      continue;
    }
    if (card.sub === 'nanman' && hasSkill(p, 'juxiang')) {
      ctx.log(`【巨象】：【南蛮入侵】对 ${ctx.playerName(p)} 无效`, 'skill');
      continue;
    }
    // 无言：普通锦囊不能指定徐庶——南蛮/万箭全场指定，对其无效
    if (hasSkill(p, 'wuyan')) {
      ctx.log(`【无言】：【${card.name}】对 ${ctx.playerName(p)} 无效`, 'skill');
      continue;
    }
    if (await ctx.askWuxie(card, p, user)) continue;
    const need = card.sub === 'nanman' ? 'sha' : 'shan';
    const r = await ctx.requireResponse(p, need, {
      prompt: `【${card.name}】请打出一张${need === 'sha' ? '杀' : '闪'}`
    });
    if (!r) {
      await ctx.dealDamage(huoshouHolder || user, p, 1, { card });
    }
  }
}
