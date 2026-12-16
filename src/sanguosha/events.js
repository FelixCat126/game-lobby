// 事件/询问管线：所有决策统一为 question 对象，AI 同步作答，人类经 io.askHuman 返回 Promise。
// 伤害 → 濒死 → 死亡奖惩 → 胜负、判定（鬼才/天妒）、无懈可击嵌套都集中在这里。

import { cardLabel, isRed, isBlack } from './cards.js';
import { GENERALS, findGeneral, skillName } from './generals.js';
import {
  hasSkill, lordPlayer, identityName, pushLog, recordBehavior,
  alivePlayers, aliveFromSeat, othersFromSeat, refillDrawPile, toDiscard, distanceTo
} from './state.js';
import { cardUseInfo } from './moves.js';
import { convertOptions, fireSkillHooks } from './skills.js';
import { aiAnswer } from './ai.js';

import * as official from './official-skills.js';

export const ABORT = Symbol('sg-abort');
export const GAME_OVER = Symbol('sg-game-over');

const DEFAULT_AI_DELAY = 1050;
const QUICK_AI_DELAY = 560;

export function createCtx(state, io = {}) {
  const ctx = {
    state,
    io,
    // 可视化动作事件（UI 动画用）：{ type, sourceSeat, targetSeat, cardName?, amount?, hpDelta? }
    emitAction(action) {
      try { io.onAction?.(action); } catch { /* ignore */ }
    },
    log(text, kind = 'info') {
      pushLog(state, text, kind);
      io.log?.(text, kind);
      ctx.notify();
    },
    notify() {
      io.onState?.(state);
    },
    async wait(ms) {
      if (io.wait) await io.wait(ms);
      ctx.checkAbort();
    },
    checkAbort() {
      if (state.aborted || io.isAborted?.()) {
        state.aborted = true;
        throw ABORT;
      }
    },
    async ask(player, question) {
      ctx.checkAbort();
      if (state.phase === 'gameOver') throw GAME_OVER;
      question.seat = player.seat;
      io.onQuestion?.(question,state);
      ctx.notify();
      let answer;
      if (player.isHuman) {
        answer = io.askHuman ? await io.askHuman(question) : null;
        ctx.checkAbort();
      } else {
        await ctx.wait(question.quick ? QUICK_AI_DELAY : DEFAULT_AI_DELAY);
        answer = aiAnswer(ctx, player, question);
      }
      ctx.checkAbort();
      return answer;
    }
  };

  ctx.draw = (player, n, opts = {}) => {
    const cards = [];
    for (let i = 0; i < n; i++) {
      refillDrawPile(state);
      const c = state.drawPile.pop();
      if (c) { cards.push(c); player.hand.push(c); }
    }
    if (!opts.silent && cards.length) {
      ctx.log(`${playerName(player)} 摸了 ${cards.length} 张牌`);
    }
    return cards;
  };

  ctx.discardCards = (cards, why = '') => {
    if (!cards.length) return;
    toDiscard(state, cards);
    if (why) ctx.log(`${why}（${cards.map(cardLabel).join(' ')}）`);
  };

  // 把一张牌从其所在区域移除（手牌/装备/判定/弃牌堆/结算区），返回该牌或 null
  ctx.takeCard = (cardOrId) => {
    if(!cardOrId)return null;
    const id = typeof cardOrId === 'string' ? cardOrId : cardOrId.id;
    for (const p of state.players) {
      let idx = p.hand.findIndex((c) => c.id === id);
      if (idx >= 0) return p.hand.splice(idx, 1)[0];
      for (const slot of Object.keys(p.equips)) {
        if (p.equips[slot]?.id === id) {
          const card = p.equips[slot];
          p.equips[slot] = null;
          return card;
        }
      }
      idx = p.judgement.findIndex((c) => c.id === id);
      if (idx >= 0) return p.judgement.splice(idx, 1)[0];
      if (p.fields?.length) {
        const fi = p.fields.findIndex((c) => c.id === id);
        if (fi >= 0) return p.fields.splice(fi, 1)[0];
      }
    }
    let di = state.inPlay.findIndex((c) => c.id === id);
    if (di >= 0) return state.inPlay.splice(di, 1)[0];
    di = state.discardPile.findIndex((c) => c.id === id);
    if (di >= 0) return state.discardPile.splice(di, 1)[0];
    di = state.drawPile.findIndex((c) => c.id === id);
    if (di >= 0) return state.drawPile.splice(di, 1)[0];
    return null;
  };

  ctx.takeCardAsync=async(id)=>{const key=typeof id==='string'?id:id?.id;if(!key)return null;for(const p of state.players)for(const slot of Object.keys(p.equips))if(p.equips[slot]?.id===key)return ctx.unequip(p,slot,{discard:false});return ctx.takeCard(key);};

  ctx.gain = (player, cards, why = '') => {
    if (!cards.length) return;
    player.hand.push(...cards);
    if (why) ctx.log(`${playerName(player)} 获得 ${cards.map(cardLabel).join(' ')}`);
  };

  ctx.heal = (player, amount = 1, source = null) => {
    if (!player.alive || player.hp >= player.maxHp) return;
    player.hp = Math.min(player.maxHp,player.hp+amount);
    if(player.buquPile?.length){const excess=Math.max(0,player.buquPile.length-Math.max(0,1-player.hp));toDiscard(state,player.buquPile.splice(0,excess));player.buquSafe=player.hp<=0&&new Set(player.buquPile.map(c=>c.rank)).size===player.buquPile.length;}
    ctx.log(`${playerName(player)} 回复 ${amount} 点体力（${player.hp}/${player.maxHp}）`, 'heal');
    if (source) recordBehavior(state, 'heal', source.seat, player.seat, amount);
    ctx.emitAction({ type: 'heal', sourceSeat: source?.seat ?? null, targetSeat: player.seat, amount, hpDelta: amount });
    // 恩怨：他人令法正回复体力 → 其摸一张牌
    if (source && source.alive && source !== player && hasSkill(player, 'enyuan') && player.alive) {
      ctx.log(`${playerName(player)} 【恩怨】：${playerName(source)} 摸一张牌`, 'skill');
      ctx.draw(source, 1, { silent: true });
    }
  };

  // 体力流失（无伤害来源，不触发受伤类技能）
  ctx.loseHp = async (player, amount = 1, why = '') => {
    if (!player.alive) return;
    player.hp -= amount;
    ctx.log(`${playerName(player)} 失去 ${amount} 点体力${why ? `（${why}）` : ''}`, 'damage');
    ctx.emitAction({ type: 'damage', sourceSeat: null, targetSeat: player.seat, amount, cardName: `失去体力${why ? `（${why}）` : ''}`, cardSub: 'losehp', hpDelta: -amount });
    if (player.hp <= 0) await dyingProcess(ctx, player, null);
  };

  ctx.dealDamage = (source, target, amount, opts = {}) => dealDamage(ctx, source, target, amount, opts);

  // 可视化动作事件的便捷包装（UI 动画）
  ctx.emitDamage = (source, target, amount, card) => {
    ctx.emitAction({
      type: 'damage', sourceSeat: source?.seat ?? null, targetSeat: target.seat, amount,
      cardName: card?.name, cardSub: card?.sub, hpDelta: -amount
    });
  };

  ctx.judge = (player, reason, favorable = null) => judge(ctx, player, reason, favorable);

  ctx.requireResponse = (player, need, opts = {}) => requireResponse(ctx, player, need, opts);

  ctx.askWuxie = (trickCard, targetPlayer, user) => askWuxie(ctx, trickCard, targetPlayer, user);

  ctx.unequip = async (player, slot, { discard = true } = {}) => {
    const card = player.equips[slot];
    if (!card) return null;
    player.equips[slot] = null;
    if(discard) toDiscard(state,[card]);else state.inPlay.push(card);
    if(card.sub==='baiyin' && player.alive) ctx.heal(player,1);
    // 卸装备可能触发技能（枭姬/旋风），必须等待结算完成
    await fireSkillHooks(ctx,'loseEquip',{owner:player,card,slot});
    if(!discard)ctx.takeCard(card.id);
    return card;
  };

  ctx.cardUseInfo=(p,c)=>cardUseInfo(ctx,p,c);
  ctx.playerName = playerName;
  return ctx;
}

function playerName(p) {
  return p.isHuman ? '你' : (p.generalName || p.name);
}

// ---------- 判定 ----------

export async function judge(ctx, player, reason, favorable = null) {
  const { state } = ctx;
  refillDrawPile(state);
  let card = state.drawPile.pop() || null;
  if(!card){
    ctx.log(`${playerName(player)} 进行【${reason}】判定：牌堆已空`, 'judge');
    return {card:null,ok:false};
  }
  const presentationId=`judge:${player.seat}:${ctx.presentationSequence=(ctx.presentationSequence||0)+1}`;
  ctx.emitAction({type:'judge',sourceSeat:player.seat,cardName:cardLabel(card),cardSub:card.sub,cards:[{...card}],pending:true,reason,presentationId});
  ctx.log(`${playerName(player)} 进行【${reason}】判定：${card ? cardLabel(card) : '牌堆为空'}`, 'judge');
  // 鬼才（任意黑/红手牌替换）/ 鬼道（黑色牌替换）：按座次询问（没有可换牌的不询问）
  for (const p of aliveFromSeat(state, state.turnSeat ?? player.seat)) {
    if (!p.alive) continue;
    const guiCai = hasSkill(p, 'guicai');
    const guiDao = hasSkill(p, 'guidao');
    if (!guiCai && !guiDao) continue;
    const hand = p.hand.filter((c) => c.id !== card.id && (!guiDao || guiCai || isBlack(c)));
    if (!hand.length) continue;
    const ans = await ctx.ask(p, {
      kind: 'guicai',
      quick: true,
      currentCard: card,
      hand: p.isHuman ? p.hand.filter((c) => c.id !== card.id && (guiCai || isBlack(c))) : hand,
      reason,
      judgerSeat: player.seat,
      favorableFn: favorable,
      prompt: guiCai ? `是否发动【鬼才】替换判定牌？（当前 ${cardLabel(card)}）` : `是否发动【鬼道】用黑色牌替换判定牌？（当前 ${cardLabel(card)}）`
    });
    if (ans && ans.cardId && p.hand.some((c) => c.id === ans.cardId)) {
      const rep = await ctx.takeCardAsync(ans.cardId);
      if (rep && (guiCai || isBlack(rep))) {
        toDiscard(state, [card]);
        card = rep;
        ctx.log(`${playerName(p)} 发动【${guiCai ? '鬼才' : '鬼道'}】，判定牌改为 ${cardLabel(card)}`, 'skill');
      } else if (rep) {
        p.hand.push(rep); // 鬼道只能用黑色牌，退还
      }
    }
  }
  // 贞烈：王异的判定牌生效前，可从牌堆顶亮出一张牌代替之
  if (hasSkill(player, 'zhenlie') && card) {
    const want = await ctx.ask(player, {
      kind: 'choice', tag: 'zhenlie', quick: !player.isHuman,
      options: [{ value: 'yes', label: '发动贞烈' }, { value: 'no', label: '不发动' }],
      prompt: `【贞烈】是否用牌堆顶的牌替换判定牌？（当前 ${cardLabel(card)}）`
    });
    if (want === 'yes') {
      refillDrawPile(state);
      const rep = state.drawPile.pop();
      if (rep) {
        toDiscard(state, [card]);
        card = rep;
        ctx.log(`${playerName(player)} 发动【贞烈】，判定牌改为 ${cardLabel(card)}`, 'skill');
      }
    }
  }
  // 红颜：判定者的黑桃判定牌视为红桃（不影响物理牌，只影响结算与花色判断）
  let view = card;
  if (hasSkill(player, 'hongyan') && card && card.suit === '♠') view = { ...card, suit: '♥' };
  const ok = favorable ? !!favorable(view) : null;
  ctx.emitAction({ type: 'judge', sourceSeat: player.seat, cardName: cardLabel(view), cardSub: view.sub, cards:[{...view}], ok, reason, presentationId });
  // 天妒：判定者自己拿走生效的判定牌
  if (hasSkill(player, 'tiandu')) {
    player.hand.push(card);
    ctx.log(`${playerName(player)} 发动【天妒】获得判定牌 ${cardLabel(card)}`, 'skill');
  } else {
    toDiscard(state, [card]);
  }
  return { card: view, ok };
}

// ---------- 伤害 / 濒死 / 死亡 ----------

export async function dealDamage(ctx, source, target, amount, opts = {}) {
  const { state } = ctx;
  if (state.phase === 'gameOver' || !target.alive || amount <= 0) return;
  if (opts.depth && opts.depth > 4) return;
  // 绝情：张春华造成的伤害均视为失去体力
  if (source && source.alive && hasSkill(source, 'jueqing') && !opts.isChain) {
    ctx.log(`${playerName(source)} 的【绝情】：伤害转化为失去体力`, 'skill');
    await ctx.loseHp(target, amount, '绝情');
    return;
  }
  amount = await official.beforeDamage(ctx,source,target,amount,opts);
  if (amount<=0) return;
  const nature = opts.nature || 'normal';
  // 藤甲：火焰伤害 +1（青釭剑无视防具）
  if (nature === 'fire' && target.equips.armor?.sub === 'tengjia'
    && !(opts.ignoreArmor&&!opts.isChain) && !(source?.equips.weapon?.sub==='qinggang'&&opts.card?.sub==='sha'&&!opts.isChain)) {
    amount += 1;
    ctx.log(`【藤甲】：${playerName(target)} 受到的火焰伤害 +1`, 'skill');
  }
  // 白银狮子：受到的伤害大于 1 时减为 1（青釭剑无视防具）
  if (amount > 1 && target.equips.armor?.sub === 'baiyin'
    && !(opts.ignoreArmor&&!opts.isChain) && !(source?.equips.weapon?.sub==='qinggang'&&opts.card?.sub==='sha'&&!opts.isChain)) {
    amount = 1;
    ctx.log(`【白银狮子】：${playerName(target)} 受到的伤害减为 1 点`, 'skill');
  }
  // 天香：小乔受伤害时可弃红桃手牌（红颜：黑桃视为红桃），把伤害转移给一名其他角色
  if (!opts.tianxiang && !opts.isChain && hasSkill(target, 'tianxiang') && target.alive) {
    const moved = await tianxiangFlow(ctx, source, target, amount, opts);
    if (moved) return;
  }
  target.hp -= amount;
  if (source) state.turnDamage.dealt.add(source.seat);
  state.turnDamage.taken.add(target.seat);
  ctx.emitDamage(source, target, amount, opts.card);
  if (ctx.state.activePhase === 'play') {
    ctx.state.playDamageOccurred = true;
    if (source?.seat===state.turnSeat) source.turnFlags.playDamage=(source.turnFlags.playDamage||0)+amount;
  }
  ctx.io.onDamage?.({source:source?.seat,target:target.seat,amount,card:opts.card,opts},state);
  // 狂骨：对距离1以内的角色造成伤害后回复1点
  if (source && source.alive && source !== target && hasSkill(source, 'kuanggu')
    && source.hp < source.maxHp && distanceTo(state, source.seat, target.seat) <= 1) {
    ctx.log(`${playerName(source)} 发动【狂骨】回复 1 点体力`, 'skill');
    ctx.heal(source, 1);
  }
  ctx.log(
    `${source ? playerName(source) : '伤害'} 对 ${playerName(target)} 造成 ${amount} 点伤害${opts.card ? `（${opts.card.name}）` : ''}，其体力降至 ${Math.max(0, target.hp)}`,
    'damage'
  );
  // 智迟：回合外受到伤害后，本回合杀和普通锦囊对陈宫无效
  if (hasSkill(target, 'zhichi') && state.turnSeat !== target.seat) {
    target.turnFlags = target.turnFlags || {};
    if (!target.turnFlags.zhichi) {
      target.turnFlags.zhichi = true;
      ctx.log(`${playerName(target)} 发动【智迟】，本回合【杀】和普通锦囊对其无效`, 'skill');
    }
  }
  if (source) {
    // 间接伤害（AOE/铁索传导）只是弱身份证据：内奸放 AOE 蹭到主公不应轻易跳反
    const indirect = !!opts.isChain || ['nanman', 'wanjian'].includes(opts.card?.sub);
    recordBehavior(state, 'damage', source.seat, target.seat, amount, indirect ? { indirect: true } : null);
  }

  // 表象明置①：【直接】攻击主公（杀/决斗/火攻指定主公）→ 行为如同反贼，立即亮表象
  // AOE 蹭伤、铁索传导、技能反噬都不算——内奸的间接压制不该轻易被认定为反贼
  const directLordHit = !opts.isChain && ['sha', 'juedou', 'huogong'].includes(opts.card?.sub);
  if (source && source.alive && !source.identityRevealed && source.identity !== 'lord'
    && target.identity === 'lord' && !opts.noReveal && directLordHit) {
    state.lordDamage[source.seat] = (state.lordDamage[source.seat] || 0) + amount;
    autoReveal(ctx, source, `直接攻击主公（${opts.card.name}）`, 'rebel', false);
  }

  if(target.hp<=0) await dyingProcess(ctx,target,source);
  await official.afterDamage(ctx,source,target,amount,opts);
  await fireSkillHooks(ctx, 'afterDamage', { owner: target, source, amount, opts });
  if(target.alive) {
  // 智愚：受伤后摸一张并展示手牌，颜色均相同则来源弃一张
  if (source && source.alive && hasSkill(target, 'zhiyu')) {
    const want = await ctx.ask(target, {
      kind: 'choice', tag: 'zhiyu', quick: !target.isHuman,
      options: [{ value: 'yes', label: '发动智愚' }, { value: 'no', label: '不发动' }],
      prompt: '【智愚】摸一张牌并展示所有手牌？'
    });
    if (want === 'yes') {
      ctx.draw(target, 1, { silent: true });
      const reveal = target.hand.map(cardLabel).join('、') || '（无）';
      ctx.log(`${playerName(target)} 发动【智愚】展示手牌：${reveal}`, 'skill');
      const colors = new Set(target.hand.map((c) => isRed(c) ? 'r' : 'b'));
      if (colors.size <= 1 && source.hand.length) {
        const dropped = await askDiscardHand(ctx, source, 1);
        ctx.discardCards(dropped, `【智愚】${playerName(source)} 弃置手牌`);
      }
    }
  }
  // 权计：每受到1点伤害后可摸一张并将一张手牌置于武将牌上称为【权】
  if (hasSkill(target, 'quanji') && target.alive) {
    for (let i = 0; i < amount; i++) {
      const want = await ctx.ask(target, {
        kind: 'choice', tag: 'quanji', quick: !target.isHuman,
        options: [{ value: 'yes', label: '发动权计（摸1并置【权】）' }, { value: 'no', label: '不发动' }],
        prompt: '【权计】是否摸一张牌并将一张手牌置为【权】？'
      });
      if (want !== 'yes') break;
      ctx.draw(target, 1, { silent: true });
      let picked = null;
      if (target.hand.length) {
        if (target.isHuman && target.hand.length > 1) {
          const ans = await ctx.ask(target, {
            kind: 'cards', from: 'hand', count: 1,
            prompt: '【权计】选择置为【权】的手牌'
          });
          const ids = Array.isArray(ans) ? ans : ans?.cardIds || [];
          picked = await ctx.takeCardAsync(ids[0]) || target.hand[target.hand.length - 1];
        } else {
          picked = target.hand.sort((a, b) => (a.rank || 0) - (b.rank || 0))[0];
          target.hand.splice(target.hand.indexOf(picked), 1);
        }
      }
      if (picked) {
        target.quan = target.quan || [];
        target.quan.push(picked);
        ctx.log(`${playerName(target)} 发动【权计】摸 1 张牌，置一张手牌为【权】（现有 ${target.quan.length} 张）`, 'skill');
      }
    }
  }
  // 耀武：华雄受到杀的伤害时
  if (opts.card?.sub === 'sha' && hasSkill(target, 'yaowu') && target.alive) {
    if (isRed(opts.card)) {
      if (source && source.alive) {
        const pick = await ctx.ask(source, {
          kind: 'choice', tag: 'yaowu', quick: !source.isHuman,
          options: [{ value: 'heal', label: '回复 1 点体力' }, { value: 'draw', label: '摸一张牌' }],
          prompt: '【耀武】红色杀伤害华雄，请选择'
        });
        if (pick === 'draw') ctx.draw(source, 1, { silent: true });
        else if (source.hp < source.maxHp) ctx.heal(source, 1);
        ctx.log(`【耀武】红色杀伤害来源获得收益`, 'skill');
      }
    } else {
      ctx.draw(target, 1, { silent: true });
      ctx.log(`【耀武】非红色杀，${playerName(target)} 摸 1 张牌`, 'skill');
    }
  }
  // 遗计：每受 1 点伤害摸 2 张并分配
  if (hasSkill(target, 'yiji')) {
    for (let i = 0; i < amount; i++) {
      const cards = ctx.draw(target, 2, { silent: true });
      ctx.log(`${playerName(target)} 发动【遗计】获得 2 张牌`, 'skill');
      await distributeCards(ctx, target, cards);
    }
  }
  // 反馈：拿伤害来源一张牌
  if (source && source.alive && hasSkill(target, 'fankui')) {
    const pick = pickCardFromPlayer(ctx, source);
    if (pick) {
      await ctx.takeCardAsync(pick.id);
      target.hand.push(pick);
      ctx.log(`${playerName(target)} 发动【反馈】获得 ${playerName(source)} 的 ${cardLabel(pick)}`, 'skill');
    }
  }
  // 奸雄仅获得仍在结算区的伤害实体牌，丈八等多牌转换要全部获得。
  if(opts.card && hasSkill(target,'jianxiong')) {
    const ids=opts.card.physicalIds||[opts.card.id];const got=[];
    for(const id of ids)if(state.inPlay.some(c=>c.id===id)){const c=ctx.takeCard(id);if(c)got.push(c);}
    if(got.length){target.hand.push(...got);ctx.log(`${playerName(target)} 发动【奸雄】获得 ${got.map(cardLabel).join('、')}`,'skill');}
  }
  // 恩怨：他人对法正造成伤害后，交给其一张手牌，否则失去1点体力
  if (source && source.alive && hasSkill(target, 'enyuan') && source !== target) {
    if (source.hand.length > 0) {
      const give = source.hand[Math.floor(state.rng() * source.hand.length)];
      await ctx.takeCardAsync(give.id);
      target.hand.push(give);
      ctx.log(`${playerName(target)} 【恩怨】：${playerName(source)} 交给其 ${cardLabel(give)}`, 'skill');
    } else {
      ctx.log(`${playerName(target)} 【恩怨】：${playerName(source)} 无手牌，失去 1 点体力`, 'skill');
      await ctx.loseHp(source, 1, '恩怨');
      if (state.phase === 'gameOver' || !target.alive) return;
    }
  }
  // 放逐：曹丕受伤后令一名其他角色翻面并摸X张牌（X=已损失体力值）
  if (hasSkill(target, 'fangzhu') && target.alive && target.maxHp > target.hp) {
    const lost = target.maxHp - target.hp;
    const candidates = othersFromSeat(state, target.seat);
    const want = await ctx.ask(target, {
      kind: 'choice', tag: 'fangzhu', quick: !target.isHuman,
      options: [{ value: 'yes', label: `发动放逐（摸${lost}张）` }, { value: 'no', label: '不发动' }],
      prompt: `【放逐】令一名其他角色翻面并摸 ${lost} 张牌？`
    });
    if (want === 'yes' && candidates.length) {
      const ans = await ctx.ask(target, { kind: 'targets', candidates: candidates.map((p) => p.seat), min: 1, max: 1, prompt: '【放逐】请选择翻面的角色' });
      const seats = Array.isArray(ans) ? ans : [];
      const victim = seats.length ? state.players[seats[0]] : null;
      if (victim && victim.alive) {
        victim.faceDown = true;
        if (lost > 0) ctx.draw(victim, lost, { silent: true });
        ctx.log(`${playerName(target)} 发动【放逐】：${playerName(victim)} 翻面${lost > 0 ? `并摸 ${lost} 张牌` : ''}`, 'skill');
      }
    }
  }
  // 刚烈：判定非 ♥ 则来源弃 2 手牌或受 1 点伤害
  if (source && source.alive && hasSkill(target, 'ganglie') && !opts.noGanglie) {
    const j = await judge(ctx, target, '刚烈', (c) => c.suit !== '♥');
    if (j.ok) {
      ctx.log(`${playerName(target)} 发动【刚烈】生效`, 'skill');
      const ans = await ctx.ask(source, {
        kind: 'choice',
        tag: 'ganglie',
        quick: true,
        options: [
          { value: 'discard', label: '弃 2 张手牌' },
          { value: 'damage', label: '受 1 点伤害' }
        ],
        prompt: `刚烈：被 ${playerName(target)} 刚烈，请选择`
      });
      if (ans === 'damage' || source.hand.length < 2) {
        await dealDamage(ctx, target, source, 1, { depth: (opts.depth || 0) + 1, noGanglie: false });
      } else {
        const sel = ans === 'discard' ? await askDiscardHand(ctx, source, 2) : null;
        if (sel && sel.length) {
          ctx.discardCards(sel, `${playerName(source)} 弃置手牌`);
        }
      }
    }
  }

  // 节命：荀彧受到1点伤害后，可令一名角色摸X张牌（X=其体力上限且至多为5）
  if (hasSkill(target, 'jiemin')) {
    for (let i = 0; i < amount; i++) {
      const want = await ctx.ask(target, {
        kind: 'choice', tag: 'jiemin', quick: !target.isHuman,
        options: [{ value: 'yes', label: '发动节命' }, { value: 'no', label: '不发动' }],
        prompt: '【节命】令一名角色将手牌补至X张（X=其体力上限，至多为5）？'
      });
      if (want !== 'yes') break;
      const seats = alivePlayers(state).filter((p) => p.alive).map((p) => p.seat);
      const ans = await ctx.ask(target, { kind: 'targets', candidates: seats, min: 1, max: 1, quick: !target.isHuman, prompt: '【节命】选择摸牌的角色' });
      const seat = Array.isArray(ans) ? ans[0] : ans?.targets?.[0];
      const lucky = seat != null ? state.players[seat] : null;
      if (!lucky) break;
      const x = Math.max(0, Math.min(5, lucky.maxHp) - lucky.hand.length);
      ctx.draw(lucky, x, { silent: true });
      ctx.log(`${playerName(target)} 发动【节命】，${playerName(lucky)} 摸 ${x} 张牌`, 'skill');
    }
  }
  // 悲歌：一名角色受到杀的伤害后，蔡文姬可弃一张牌令其判定
  if (opts.card?.sub === 'sha' && alivePlayers(state).some((p) => p.alive && hasSkill(p, 'bege'))) {
    const singer = alivePlayers(state).find((p) => p.alive && hasSkill(p, 'bege') && (p.hand.length || Object.values(p.equips).some(Boolean)));
    if (singer) {
      const want = await ctx.ask(singer, {
        kind: 'choice', tag: 'bege', quick: !singer.isHuman,
        options: [{ value: 'yes', label: '弃一张牌发动悲歌' }, { value: 'no', label: '不发动' }],
        prompt: `【悲歌】${playerName(target)} 受到杀的伤害，是否弃一张牌令其判定？`
      });
      if (want === 'yes') {
        const picked = await askDiscardHand(ctx, singer, 1);
        if (picked.length) {
          ctx.discardCards(picked,'【悲歌】弃牌');
          const j = await judge(ctx, target, '悲歌', (c) => c.suit === '♥');
          if (j.card.suit === '♥') {
            ctx.heal(target, 1);
            ctx.log(`【悲歌】♥：${playerName(target)} 回复 1 点体力`, 'skill');
          } else if (j.card.suit === '♦') {
            ctx.draw(target, 2, { silent: true });
            ctx.log(`【悲歌】♦：${playerName(target)} 摸 2 张牌`, 'skill');
          } else if (j.card.suit === '♣') {
            if (source && source.alive && source.hand.length) {
              const dropped = await askDiscardHand(ctx, source, Math.min(2, source.hand.length));
              ctx.discardCards(dropped, `【悲歌】♣：${playerName(source)} 弃置手牌`);
            }
          } else if (source && source.alive && source !== target) {
            source.faceDown = true;
            ctx.log(`【悲歌】♠：${playerName(source)} 翻面`, 'skill');
          }
        }
      }
    }
  }
  // 新生：左慈每受到1点伤害获得一张化身牌
  if (hasSkill(target, 'xinsheng') && target.alive) {
    for (let i = 0; i < amount; i++) gainHuashen(ctx, target);
  }
  }
  // 暴虐：群势力伤害来源可以判定，主公回复；不要求受伤者为主公。
  if (source && source.alive && source.faction === '群') {
    const lord = lordPlayer(state);
    if (lord && lord !== source && lord.alive && hasSkill(lord, 'baonve')) {
      const want = await ctx.ask(source, {kind:'choice',tag:'baonve',quick:!source.isHuman,
        options:[{value:'yes',label:'发动暴虐'},{value:'no',label:'不发动'}],prompt:'【暴虐】是否判定令主公回复体力？'});
      if (want === 'yes') {
        const j = await judge(ctx, source, '暴虐', c => c.suit === '♠');
        if (j.ok) ctx.heal(lord, 1);
      }
    }
  }
  // 铁索连环：受到属性伤害后重置自身，并传导给其他处于连环状态的角色
  if (nature !== 'normal' && target.chained) {
    target.chained = false;
    ctx.log(`【铁索连环】${playerName(target)} 受到${nature === 'fire' ? '火焰' : '雷电'}伤害，解除连环状态并传导伤害`, 'chain');
    const chained = opts.isChain ? [] : othersFromSeat(state,target.seat).filter(p=>p.chained);
    for (const p of chained) {
      if (!p.alive || !p.chained) continue;
      ctx.log(`【铁索连环】伤害传导至 ${playerName(p)}`, 'chain');
      await dealDamage(ctx, source, p, amount, { ...opts, isChain: true, depth: (opts.depth || 0) + 1 });
    }
  }

  if (target.hp <= 0 && target.alive) {
    await dyingProcess(ctx, target, source);
  }
}

// 天香：小乔弃红桃手牌（红颜：黑桃视为红桃）将伤害转移给一名其他角色，其摸X张牌（X=已损失体力值）
// 返回 true 表示伤害已转移
async function tianxiangFlow(ctx, source, target, amount, opts) {
  const { state } = ctx;
  const hearts = target.hand.filter((c) => c.suit === '♥' || (c.suit === '♠' && hasSkill(target, 'hongyan')));
  const candidates = othersFromSeat(state, target.seat).filter((p) => p.alive);
  if (!hearts.length || !candidates.length) return false;
  const options = [];
  for (const c of hearts) {
    for (const p of candidates) {
      options.push({ value: `${c.id}|${p.seat}`, label: `弃 ${cardLabel(c)}，转移给 ${playerName(p)}` });
    }
  }
  options.push({ value: 'no', label: '不发动天香' });
  const ans = await ctx.ask(target, {
    kind: 'choice', tag: 'tianxiang', quick: !target.isHuman,
    options, prompt: '【天香】：是否弃置一张红桃手牌，将伤害转移给一名其他角色？',
    lethal: amount >= target.hp, sourceSeat: source?.seat ?? null
  });
  if (!ans || ans === 'no') return false;
  const [cardId, seatStr] = String(ans).split('|');
  const card = await ctx.takeCardAsync(cardId);
  const newT = state.players[Number(seatStr)];
  if (!card || !newT || !newT.alive) return false;
  toDiscard(state, [card]);
  ctx.log(`${playerName(target)} 发动【天香】，将伤害转移给 ${playerName(newT)}`, 'skill');
  await dealDamage(ctx, source, newT, amount, { ...opts, depth: (opts.depth || 0) + 1, tianxiang: true });
  if (newT.alive && newT.maxHp > newT.hp) {
    const x = newT.maxHp - newT.hp;
    ctx.draw(newT, x, { silent: true });
    ctx.log(`【天香】${playerName(newT)} 摸 ${x} 张牌`, 'skill');
  }
  return true;
}

export async function dyingProcess(ctx, player, killer) {
  const { state } = ctx;
  if (state.phase === 'gameOver' || !player.alive) return;
  await official.xingshuai(ctx,player);
  if (player.hp>0) return;
  // 伏枥（限定技）：体力回复至X（X=存活角色数），然后翻面
  if (hasSkill(player, 'fuli') && !player.limitFlags?.fuli) {
    const want = await ctx.ask(player, {
      kind: 'choice', tag: 'fuli', quick: !player.isHuman,
      options: [{ value: 'yes', label: '发动伏枥' }, { value: 'no', label: '不发动' }],
      prompt: `【伏枥】将体力回复至 ${alivePlayers(state).length} 点并翻面？`
    });
    if (want === 'yes') {
      player.limitFlags = player.limitFlags || {};
      player.limitFlags.fuli = true;
      player.hp = Math.min(player.maxHp,alivePlayers(state).length);
      player.faceDown = true;
      ctx.log(`${playerName(player)} 发动【伏枥】！体力回复至 ${player.hp}，翻面`, 'skill');
      return;
    }
  }
  // 补益：吴国太展示濒死角色一张手牌，非基本牌则弃置并回复1点体力
  for (const helper of alivePlayers(state)) {
    if (!helper.alive || helper.seat === player.seat || !hasSkill(helper, 'buyi')) continue;
    if (!player.hand.length) break;
    const options = player.hand.map((c) => ({ value: c.id, label: `展示 ${cardLabel(c)}` }));
    options.push({ value: 'no', label: '不发动' });
    const ans = await ctx.ask(helper, {
      kind: 'choice', tag: 'buyi', quick: !helper.isHuman,
      options, prompt: `【补益】${playerName(player)} 濒死，是否展示其一张手牌？`
    });
    if (!ans || ans === 'no') break;
    const shown = player.hand.find((c) => c.id === ans);
    if (!shown) break;
    if (shown.type !== 'basic') {
      const dropped = await ctx.takeCardAsync(shown.id);
      if (dropped) toDiscard(state, [dropped]);
      player.hp += 1;
      ctx.log(`${playerName(helper)} 发动【补益】展示 ${cardLabel(shown)}，非基本牌弃置，${playerName(player)} 回复 1 点体力`, 'skill');
      if (player.hp > 0) return;
    } else {
      ctx.log(`【补益】展示的 ${cardLabel(shown)} 为基本牌，无效果`);
      break;
    }
  }
  // 醇醪：程普可将一张【醇】置入弃牌堆，视为濒死角色使用一张【酒】
  for (const helper of alivePlayers(state)) {
    if (!helper.alive || !hasSkill(helper, 'chunlao') || !(helper.chun?.length)) continue;
    const want = await ctx.ask(helper, {
      kind: 'choice', tag: 'chunlao-save', quick: !helper.isHuman,
      options: [{ value: 'yes', label: `用一张【醇】视为其使用【酒】` }, { value: 'no', label: '不发动' }],
      prompt: `【醇醪】${playerName(player)} 濒死，是否用【醇】相救？`
    });
    if (want === 'yes') {
      const chun = helper.chun.pop();
      if (chun) {
        toDiscard(state, [chun]);
        player.hp += 1;
        ctx.log(`${playerName(helper)} 发动【醇醪】，视为 ${playerName(player)} 使用【酒】回复 1 点体力`, 'skill');
        if (player.hp > 0) return;
      }
    }
  }
  // 风包原版不屈：保留非重复点数的创牌，体力可以为零或负数。
  if(hasSkill(player,'buqu') && await official.want(ctx,player,'buqu')) {
    player.buquPile ||= [];
    while(player.buquPile.length < 1-player.hp) {refillDrawPile(state); const c=state.drawPile.pop();if(!c)break;player.buquPile.push(c);}
    if(player.buquPile.length===1-player.hp && new Set(player.buquPile.map(c=>c.rank)).size===player.buquPile.length) {player.buquSafe=true;ctx.log(`${playerName(player)} 发动【不屈】，创牌点数无重复`,'skill');return;}
    player.buquSafe=false;
  }
  ctx.log(`${playerName(player)} 处于濒死状态！`, 'danger');
  ctx.emitAction({ type: 'dying', targetSeat: player.seat });
  // 涅槃：限定技，濒死时弃置所有牌并将体力回复至3点
  if (hasSkill(player, 'niepan') && !player.limitFlags?.niepan) {
    const want = await ctx.ask(player, {
      kind: 'choice',
      tag: 'niepan',
      quick: !player.isHuman,
      options: [{ value: 'yes', label: '发动涅槃' }, { value: 'no', label: '不发动' }],
      prompt: '【涅槃】弃置所有牌，将体力回复至3点？'
    });
    if (want === 'yes') {
      player.limitFlags = player.limitFlags || {};
      player.limitFlags.niepan = true;
      const hand = player.hand.splice(0, player.hand.length);
      const judged = player.judgement.splice(0, player.judgement.length);
      const equips = [];
      for (const slot of ['weapon', 'armor', 'horsePlus', 'horseMinus']) {
        const c = await ctx.unequip(player, slot);
        if (c) equips.push(c);
      }
      toDiscard(state, [...hand, ...judged]);
      const before = player.hp;
      player.hp = Math.min(3, player.maxHp);
      ctx.log(`${playerName(player)} 发动【涅槃】！弃置 ${hand.length + judged.length + equips.length} 张牌，体力回复至 ${player.hp}`, 'skill');
      ctx.emitAction({ type: 'heal', sourceSeat: player.seat, targetSeat: player.seat, amount: player.hp - before, hpDelta: player.hp - before });
      if (player.hp > 0) return;
    }
  }
  // 完杀：贾诩回合内，除自己和濒死角色外不能使用桃（贾诩自己濒死时只有他能用桃）
  const turnP = state.turnSeat != null ? state.players[state.turnSeat] : null;
  const wansha = !!(turnP && turnP.alive && hasSkill(turnP, 'wansha'));
  if (wansha) {
    ctx.log(`【完杀】：${playerName(turnP)} 的回合内，只有 ${playerName(turnP)}${turnP === player ? '' : ` 和濒死的 ${playerName(player)}`} 能用桃`, 'skill');
  }
  while (player.alive && player.hp <= 0 && state.phase !== 'gameOver') {
    let acted = false;
    for (const p of aliveFromSeat(state, player.seat)) {
      if (!p.alive || player.hp > 0 || state.phase === 'gameOver') continue;
      if (p !== player && p.hp <= 0) continue; // 濒死中的角色不能救别人
      if (wansha && p !== player && p.seat !== turnP.seat) continue;
      const options = taoOptions(ctx, p, player);
      if (!options.length) continue;
      // 本次问题的合法选项：答案必须从中来，防止陈旧/伪造答案改变结算
      const allowedIds = new Set(options.flatMap((option) => option.cardIds || []));
      const ans = await ctx.ask(p, {
        kind: 'respond',
        quick: true,
        need: 'tao',
        dyingSeat: player.seat,
        options,
        prompt: `${playerName(player)} 濒死，是否使用桃？`
      });
      if (!ans) continue;
      if (ans.special === 'jiushi') {
        p.faceDown = true;
        player.hp += 1; // 酒诗视为使用【酒】，回复1点体力
        acted = true;
        ctx.log(`${playerName(p)} 发动【酒诗】，翻面视为使用【酒】，${playerName(player)} 回复 1 点体力`, 'skill');
        if (player.hp > 0) break;
        continue;
      }
      if (!ans.cardIds?.length) continue;
      if (new Set(ans.cardIds).size !== ans.cardIds.length) continue; // 重复牌
      if (!ans.cardIds.every((id) => allowedIds.has(id))) continue;   // 不在本次合法选项内
      const spent = await spendResponseCards(ctx, p, ans);
      if (!spent.length) continue; // 实际没扣到牌不得回血
      const lord = lordPlayer(state);
      const amount = lord && player.identity === 'lord' && player.general === 'sunquan' && p !== player ? 2 : 1;
      player.hp += amount;
      acted = true;
      ctx.emitAction({ type: 'heal-link', sourceSeat: p.seat, targetSeat: player.seat, amount }); // 救命指向线
      ctx.log(`${playerName(p)} 使用桃，${playerName(player)} 回复 ${amount} 点体力（${player.hp}/${player.maxHp}）`, 'heal');
      if (p !== player) recordBehavior(state, 'tao', p.seat, player.seat, amount);
      // 注：救主不自动明置——忠臣的隐藏价值高于反贼的自我暴露，亮了会立刻被集火
      if (player.hp > 0) break;
    }
    if (player.hp <= 0 && !acted) {
      await deathProcess(ctx, player, killer);
      return;
    }
  }
}

export async function deathProcess(ctx, player, killer) {
  const { state } = ctx;
  player.alive = false;
  if (killer?.alive && state.activePhase==='play') killer.turnFlags.playKills=(killer.turnFlags.playKills||0)+1;
  const wasIdentityRevealed = Boolean(player.identityRevealed);
  player.identityRevealed = true; // 阵亡翻真身：表象身份（若有）即刻作废，内奸装忠臣至此揭晓
  ctx.log(`${playerName(player)} 阵亡，身份是【${identityName(player)}】`, 'death');
  ctx.emitAction({ type: 'death', targetSeat: player.seat, cardName: identityName(player) });
  // 断肠：杀死蔡文姬的角色失去所有技能
  if (hasSkill(player, 'duanchang') && killer && killer.alive && !killer.skillsLost) {
    killer.skillsLost = true;
    ctx.log(`【断肠】：${playerName(killer)} 失去所有武将技能！`, 'skill');
  }
  // 挥泪：杀死马谡的角色弃置所有的牌
  if (hasSkill(player, 'huilei') && killer && killer.alive) {
    const all = [...killer.hand, ...Object.values(killer.equips).filter(Boolean), ...killer.judgement];
    for (const c of all) await ctx.takeCardAsync(c.id);
    if (all.length) {
      toDiscard(state, all);
      ctx.log(`【挥泪】：${playerName(killer)} 弃置所有的牌（${all.length} 张）`, 'skill');
    }
  }
  for(const key of ['fields','quan','chun','ni','buquPile']){toDiscard(state,player[key]||[]);player[key]=[];}
  const left = [
    ...player.hand,
    ...Object.values(player.equips).filter(Boolean),
    ...player.judgement
  ];
  player.hand = [];
  player.judgement = [];
  for (const slot of Object.keys(player.equips)) player.equips[slot] = null;
  // 行殇：其他角色死亡时曹丕获得其所有牌
  const xingshangHolder = alivePlayers(state).find((p) => hasSkill(p, 'xingshang'));
  if (xingshangHolder && left.length) {
    xingshangHolder.hand.push(...left);
    ctx.log(`${playerName(xingshangHolder)} 发动【行殇】获得 ${playerName(player)} 的 ${left.length} 张牌`, 'skill');
  } else {
    toDiscard(state, left);
  }

  // 表象明置③：击杀已跳反的反贼（生前真明置或表象反贼）→ 行为如同忠臣（延后亮出）
  // 内奸借此装忠臣：亮的是表象而非真身，保留迷惑性
  const victimJumpedRebel = (player.identity === 'rebel' && wasIdentityRevealed)
    || player.apparentIdentity === 'rebel';
  if (killer && killer.alive && victimJumpedRebel && !killer.identityRevealed
    && killer.identity !== 'lord' && !killer.apparentIdentity && !killer.apparentDelayed) {
    autoReveal(ctx, killer, '击杀反贼', 'loyal');
  }

  // 死亡奖惩
  if (killer && killer.alive) {
    if (player.identity === 'rebel') {
      ctx.draw(killer, 3, { silent: true });
      ctx.log(`【奖惩】${playerName(killer)} 杀死反贼，摸 3 张牌`, 'reward');
    } else if (killer.identity === 'lord' && player.identity === 'loyal') {
      const all = [...killer.hand, ...Object.values(killer.equips).filter(Boolean)];
      if (all.length) {
        ctx.discardCards(all, `【奖惩】主公杀死忠臣，弃置全部牌`);
        killer.hand = [];
        for (const slot of Object.keys(killer.equips)) killer.equips[slot] = null;
      }
    }
  }

  const winner = checkVictory(state);
  if (winner) {
    state.winner = winner;
    state.phase = 'gameOver';
    const label = winner === 'lord' ? '主公与忠臣' : winner === 'rebel' ? '反贼' : '内奸';
    ctx.log(`游戏结束：【${label}】获胜！`, 'gameover');
    throw GAME_OVER;
  }
}

// 表象明置：行为触发的阵营亮出（跳反/装忠）。
// 亮的是【表象身份】而非真身——内奸攻击反贼会被读作忠臣、间接压制主公不轻易读作反贼；
// 真身份只在阵亡时翻出。仅当场上有人类玩家时才展示，否则 AI 对战身份始终隐匿。
// revealDelay = true 让表象在下回合入口才翻出，避免立刻被集火/信任；= false 立即公布。
export function autoReveal(ctx, player, reason, apparent = 'rebel', revealDelay = true) {
  if (!player.alive || player.identityRevealed || player.identity === 'lord') return;
  if (player.apparentIdentity || player.apparentDelayed) return; // 已跳过一次身份，不反复
  const hasHuman = ctx.state.players.some((p) => p.isHuman);
  if (!hasHuman) return; // AI 对战：身份始终隐匿
  if (revealDelay) {
    player.apparentDelayed = true;
    player.apparentPending = apparent;
    player.apparentReason = reason;
  } else {
    player.apparentIdentity = apparent;
    ctx.log(`【明置】${playerName(player)} ${reason}，行为如同【${apparent === 'loyal' ? '忠臣' : '反贼'}】`, 'reveal');
    ctx.emitAction({ type: 'reveal', sourceSeat: player.seat, cardName: apparent === 'loyal' ? '忠臣' : '反贼' });
  }
}

// 翻开所有延后明置的表象身份（每回合开始时调用）
export function flushDelayedReveals(ctx) {
  const { state } = ctx;
  for (const p of state.players) {
    if (p.apparentDelayed) {
      p.apparentDelayed = false;
      p.apparentIdentity = p.apparentPending || 'rebel';
      p.apparentPending = null;
      ctx.log(`【明置】${playerName(p)} ${p.apparentReason || ''}，行为如同【${p.apparentIdentity === 'loyal' ? '忠臣' : '反贼'}】`, 'reveal');
      ctx.emitAction({ type: 'reveal', sourceSeat: p.seat, cardName: p.apparentIdentity === 'loyal' ? '忠臣' : '反贼' });
    }
  }
}

export function checkVictory(state) {
  const lord = lordPlayer(state);
  if (!lord) return null; // 主公被 swap 或初始化未完成时暂不判定
  if (!lord.alive) {
    const alive = alivePlayers(state);
    if (alive.length === 1 && alive[0].identity === 'spy') return 'spy';
    return 'rebel';
  }
  const evil = state.players.filter((p) => p.alive && (p.identity === 'rebel' || p.identity === 'spy'));
  return evil.length === 0 ? 'lord' : null;
}

// ---------- 响应（求闪 / 求杀 / 求桃） ----------

// 拼点：双方各选一张手牌，点数大者赢（相同则无人赢），所选牌置入弃牌堆。
// presetA 为已从 A 手牌中移除的牌（天义等技能先选定）；返回 'a' | 'b' | null。
// opts.reward: {a: player|null, b: player|null} 非平点时拼点牌归胜者（制霸用），否则进弃牌堆
export async function pinDian(ctx, a, b, presetA = null, opts = {}) {
  const { state } = ctx;
  if (!a.alive || !b.alive || !b.hand.length) {
    if (presetA) a.hand.push(presetA);
    return null;
  }
  let cardA = presetA;
  if (!cardA) {
    if (!a.hand.length) return null;
    const ansA = await ctx.ask(a, {
      kind: 'respond', need: 'pindian', quick: !a.isHuman, pindianWith: b.seat,
      options: a.hand.map((c) => ({ cardIds: [c.id], as: '拼点' })),
      prompt: `请选择拼点的手牌（对手：${playerName(b)}）`
    });
    cardA = ansA?.cardIds ? await ctx.takeCardAsync(ansA.cardIds[0]) : null;
    if (!cardA) return null;
  }
  const ansB = await ctx.ask(b, {
    kind: 'respond', need: 'pindian', quick: !b.isHuman, pindianWith: a.seat,
    options: b.hand.map((c) => ({ cardIds: [c.id], as: '拼点' })),
    prompt: `${playerName(a)} 与你拼点，请选择一张手牌`
  });
  const cardB = ansB?.cardIds ? await ctx.takeCardAsync(ansB.cardIds[0]) : null;
  if (!cardB) {
    a.hand.push(cardA); // 无法拼点，退还
    return null;
  }
  ctx.emitAction({type:'show',cardName:'拼点',cards:[{...cardA},{...cardB}],targetSeats:[a.seat,b.seat]});
  ctx.log(`${playerName(a)} 拼点亮出 ${cardLabel(cardA)}，${playerName(b)} 拼点亮出 ${cardLabel(cardB)}`, 'duel');
  const result=cardA.rank>cardB.rank?'a':cardB.rank>cardA.rank?'b':'tie';
  const reward=typeof opts.reward==='function'?await opts.reward(result,cardA,cardB):opts.reward?.[result];
  if(reward) reward.hand.push(cardA,cardB);else toDiscard(state,[cardA,cardB]);
  for(const [p,own,won] of [[a,cardA,result==='a'],[b,cardB,result==='b']]) if(hasSkill(p,'zongshiJianyong') && await official.want(ctx,p,'zongshiJianyong')) {
    const c=won?(cardA.rank<cardB.rank?cardA:cardB):own;
    if(state.discardPile.some(x=>x.id===c.id)) p.hand.push(await ctx.takeCardAsync(c.id));
  }
  return result==='tie'?null:result;
}

// 枚举一名角色能打出的 need 牌（含技能转化），人机共用
function taoOptions(ctx, player, dyingPlayer) {
  const options = convertOptions(ctx, player, 'tao', { dyingPlayer });
  // 酒：濒死角色可对自己使用（回复1点体力，与桃相同）
  if (player.seat === dyingPlayer.seat) {
    player.hand.filter((c) => c.sub === 'jiu').forEach((c) => options.push({ cardIds: [c.id], as: '酒', via: '酒' }));
    // 酒诗：武将牌正面朝上时可翻面视为使用【酒】
    if (hasSkill(player, 'jiushi') && !player.faceDown) {
      options.push({ special: 'jiushi', as: '酒', via: '酒诗', cardIds: [] });
    }
  }
  return options;
}

// 落英：其他角色的梅花牌因弃牌/判定进入弃牌堆时，曹植可获得之
export async function luoyingHook(ctx, loser, cards) {
  const { state } = ctx;
  const holder = state.players.find((p) => p.alive && hasSkill(p, 'luoying'));
  if (!holder || (loser && loser.seat === holder.seat)) return;
  const clubs = cards.filter((c) => c.suit === '♣');
  if (!clubs.length) return;
  const options = clubs.map((c) => ({ value: c.id, label: `获得 ${cardLabel(c)}` }));
  options.push({ value: 'no', label: '不获得' });
  const ans = await ctx.ask(holder, {
    kind: 'choice', tag: 'luoying', quick: !holder.isHuman,
    options, prompt: `【落英】有 ${clubs.length} 张梅花牌进入弃牌堆，是否获得？`
  });
  if (!ans || ans === 'no') return;
  const got = clubs.find((c) => c.id === ans);
  if (!got) return;
  const card = await ctx.takeCardAsync(got.id); // 已进弃牌堆：正常取回
  if (card) {
    holder.hand.push(card);
    ctx.log(`${playerName(holder)} 发动【落英】获得 ${cardLabel(card)}`, 'skill');
  } else {
    // 尚未入弃牌堆（调用点先钩后弃）：从待弃列表直接转移
    const gi = cards.indexOf(got);
    if (gi >= 0) cards.splice(gi, 1);
    holder.hand.push(got);
    ctx.log(`${playerName(holder)} 发动【落英】获得 ${cardLabel(got)}`, 'skill');
  }
}

// 伤逝：手牌数小于已损失体力值时立即补至（弃牌阶段外）
export async function shangshiCheck(ctx, player) {
  if (!player.alive || !hasSkill(player, 'shangshi')) return;
  const lost = player.maxHp - player.hp;
  if (lost > 0 && player.hand.length < lost) {
    const n = lost - player.hand.length;
    ctx.draw(player, n, { silent: true });
    ctx.log(`${playerName(player)} 发动【伤逝】，手牌补至 ${lost} 张`, 'skill');
  }
}

// 屯田：回合外失去牌后可判定，红色则判定牌置为【田】
export async function tuntianCheck(ctx, player) {
  const { state } = ctx;
  if (!player.alive || state.turnSeat === player.seat || !hasSkill(player, 'tuntian')) return;
  const want = await ctx.ask(player, {
    kind: 'choice', tag: 'tuntian', quick: !player.isHuman,
    options: [{ value: 'yes', label: '发动屯田' }, { value: 'no', label: '不发动' }],
    prompt: '【屯田】是否判定（非红桃则置为【田】）？'
  });
  if (want !== 'yes') return;
  const j = await judge(ctx, player, '屯田', (c) => c.suit !== '♥');
  if (j.ok) {
    const card = await ctx.takeCardAsync(j.card.id);
    if (card) {
      player.fields = player.fields || [];
      player.fields.push(card);
      ctx.log(`【屯田】判定非红桃，${cardLabel(card)} 置为【田】（现有 ${player.fields.length} 张）`, 'skill');
    }
  } else {
    ctx.log(`【屯田】判定为红桃，未置【田】`, 'skill');
  }
}

// 从 answer 中扣牌并落入弃牌堆，返回实际花费的牌
export async function spendResponseCards(ctx, player, ans) {
  const owner = ans.providerSeat != null ? ctx.state.players[ans.providerSeat] : player;
  const spent = [];
  for (const id of ans.cardIds || []) {
    // 归属校验：只能花费自己（或指定提供者）的手牌，拒绝来自其他区域的伪造答案
    if (!owner?.hand.some((c) => c.id === id)) continue;
    const card = await ctx.takeCardAsync(id);
    if (card) spent.push(card);
  }
  if (spent.length) {
    toDiscard(ctx.state, spent);
    const responseId = `response:${ctx.responseSequence = (ctx.responseSequence || 0) + 1}`;
    // 响应牌（闪/杀/桃/无懈）也发到桌面中央（UI 飞牌动效）
    for (const c of spent) {
      ctx.emitAction({ type: 'use', sourceSeat: owner.seat, responseForSeat: player.seat, responseId, cardName: ans.as || c.name, cardSub: c.sub, cards:[{...c}], response:true, targetSeats: [] });
    }
  }
  await tuntianCheck(ctx, owner);
  await shangshiCheck(ctx, owner);
  // 使用、打出不是弃置，不触发落英。
  if(['shan','tao'].includes(spent[0]?.sub)) player.turnFlags.huomoUsed=[...new Set([...(player.turnFlags.huomoUsed||[]),spent[0].sub])];
  return spent;
}

export async function requireResponse(ctx, player, need, opts = {}) {
  const { state } = ctx;
  // 八卦阵（仅杀的响应）；八阵：卧龙诸葛无防具时视为装备八卦阵
  const baguaView = player.equips.armor?.sub === 'bagua'
    || (!player.equips.armor && hasSkill(player, 'bazhen'));
  if (need === 'shan' && opts.fromSha && !opts.ignoreArmor && !opts.noResponse
    && player.alive && baguaView) {
    const j = await judge(ctx, player, '八卦阵', (c) => isRed(c));
    if (j.ok) {
      ctx.log(`${playerName(player)} 的【八卦阵】生效，视为打出闪`, 'skill');
      return { via: '八卦阵', cardIds: [] };
    }
  }
  if (opts.noResponse || !player.alive) return null;

  let options = convertOptions(ctx,player,need,opts);
  if (!options.length) return null;

  const ans = await ctx.ask(player, {
    kind: 'respond',
    quick: !opts.slow,
    need,
    options,
    prompt: opts.prompt || (need === 'shan' ? '请打出一张闪' : need === 'sha' ? '请打出一张杀' : '请使用一张桃'),
    optional: true
  });
  if (!ans) return null;
  // 答案必须绑定本次问题的合法选项：拒绝其他玩家/其他区域的伪造或陈旧答案
  if (ans.cardIds?.length) {
    const allowedIds = new Set(options.flatMap((option) => option.cardIds || []));
    if (new Set(ans.cardIds).size !== ans.cardIds.length) return null;
    if (!ans.cardIds.every((id) => allowedIds.has(id))) return null;
  }
  const res=await finalizeResponse(ctx,player,ans,need);
  if(res&&need==='sha'&&state.activePhase==='play'&&state.turnSeat===player.seat)player.turnFlags.playShaUsedOrResponded=true;
  // 雷击（张角）：使用或打出闪后，可令一名角色判定，黑桃则受2点雷电伤害
  if (res && need === 'shan') await jileiHook(ctx, player);
  return res;
}

// 雷击：打出闪后触发（含八卦阵视为打出）
async function jileiHook(ctx, player) {
  if (!player.alive || !hasSkill(player, 'jilei')) return;
  const { state } = ctx;
  const options = alivePlayers(state).map((t) => ({ value: String(t.seat), label: `令 ${playerName(t)} 判定` }));
  options.push({ value: 'no', label: '不发动' });
  const ans = await ctx.ask(player, {
    kind: 'choice', tag: 'jilei', quick: !player.isHuman,
    options, prompt: '【雷击】：是否令一名角色进行判定？'
  });
  if (!ans || ans === 'no') return;
  const t = state.players[Number(ans)];
  if (!t || !t.alive) return;
  ctx.log(`${playerName(player)} 发动【雷击】，令 ${playerName(t)} 进行判定`, 'skill');
  const j = await judge(ctx, t, '雷击', (c) => c.suit === '♠');
  if (j.ok) {
    ctx.log(`${playerName(t)} 判定为黑桃，受到 2 点雷电伤害！`, 'damage');
    await dealDamage(ctx, player, t, 2, { why: '雷击', nature: 'thunder' });
  }
}

// ---------- 左慈化身 ----------

// 随机获得一张未在场/未持有的武将牌作为化身牌
export function gainHuashen(ctx, player, count = 1) {
  const { state } = ctx;
  const used = new Set(state.players.map((p) => p.general));
  for (const p of state.players) (p.huashenPool || []).forEach((g) => used.add(g));
  const candidates = GENERALS.map((g) => g.id).filter((id) => !used.has(id));
  for (let i = 0; i < count && candidates.length; i++) {
    const pick = candidates.splice(Math.floor(state.rng() * candidates.length), 1)[0];
    player.huashenPool = player.huashenPool || [];
    player.huashenPool.push(pick);
    ctx.log(`${playerName(player)} 【化身】获得武将牌「${findGeneral(pick).name}」`, 'skill');
  }
}

// 亮出一张化身牌并获得其首个技能
export function setHuashenActive(ctx, player, generalId) {
  const g = findGeneral(generalId);
  if (!g || !g.skills.length) return;
  player.huashenActive = { generalId, skillId: g.skills[0] };
  ctx.log(`${playerName(player)} 【化身】亮出「${g.name}」，获得技能【${skillName(g.skills[0])}】`, 'skill');
}

// 处理特殊选项（丈八选 2 / 激将 / 护驾）并扣牌
export async function finalizeResponse(ctx, player, ans, need) {
  if(['huomo','shifei','qinwang'].includes(ans.special)){const response=await official.response(ctx,player,ans,need);if(response)ctx.emitAction({type:'use',sourceSeat:player.seat,cardName:need==='sha'?'杀':need==='shan'?'闪':need==='tao'?'桃':'酒',cardSub:need,cards:[],response:true,targetSeats:[]});return response;}
  if (ans.special === 'zhangba' && !ans.cardIds) return null;
  if (ans.special === 'jijiang' || ans.special === 'hujia') {
    const skillNameTxt = ans.special === 'jijiang' ? '激将' : '护驾';
    const faction = ans.special === 'jijiang' ? '蜀' : '魏';
    for (const p of othersFromSeat(ctx.state, player.seat)) {
      if (!p.alive || p.faction !== faction) continue;
      const sub = convertOptions(ctx, p, ans.special === 'jijiang' ? 'sha' : 'shan', {});
      if (!sub.length) continue;
      const a = await ctx.ask(p, {
        kind: 'respond',
        quick: true,
        need: ans.special === 'jijiang' ? 'sha' : 'shan',
        options: sub,
        prompt: `${playerName(player)} 发动【${skillNameTxt}】，请你打出一张${ans.special === 'jijiang' ? '杀' : '闪'}`
      });
      if (a && a.cardIds?.length) {
        const owner = p;
        const spent = [];
        for (const id of a.cardIds) {
          const card = ctx.takeCard(id);
          if (card) spent.push(card);
        }
        toDiscard(ctx.state, spent);
        const responseId = `response:${ctx.responseSequence = (ctx.responseSequence || 0) + 1}`;
        for (const c of spent) {
          ctx.emitAction({ type: 'use', sourceSeat: owner.seat, responseForSeat: player.seat, responseId, cardName: a.as || c.name, cardSub: c.sub, cards:[{...c}], response:true, targetSeats: [] });
        }
        ctx.log(`${playerName(owner)} 响应【${skillNameTxt}】打出${need === 'sha' ? '杀' : '闪'}`, 'skill');
        return { via: skillNameTxt, providerSeat: owner.seat, cardIds: [] };
      }
    }
    return null;
  }
  if (!ans.cardIds || !ans.cardIds.length) return null;
  // 蛊惑打出：扣置任意手牌当作需要的牌，结算前可被质疑
  if (ans.via === '蛊惑') {
    const { state } = ctx;
    const physical = ctx.takeCard(ans.cardIds[0]);
    if (!physical) return null;
    state.inPlay.push(physical);
    const declared = need === 'sha' ? '杀' : need === 'shan' ? '闪' : '桃';
    const challenger = await guhuoAskChallenge(ctx, player, declared);
    if (challenger) {
      const real = physical.sub === need;
      ctx.log(`${ctx.playerName(challenger)} 质疑！亮出扣置的牌：${cardLabel(physical)}`, 'reveal');
      if (real) {
        ctx.log(`蛊惑为真！${ctx.playerName(challenger)} 失去 1 点体力`, 'lose');
        await ctx.loseHp(challenger, 1, '蛊惑');
        ctx.takeCard(physical.id);toDiscard(state,[physical]);
        ctx.log(`${playerName(player)} 打出${declared}（蛊惑）生效`);
        return { via: '蛊惑', cardIds: ans.cardIds, spent: [physical] };
      }
      ctx.log('蛊惑为假，此牌作废', 'reveal');
      const idx = state.inPlay.indexOf(physical);
      if (idx >= 0) state.inPlay.splice(idx, 1);
      toDiscard(state, [physical]);
      return null;
    }
    ctx.log(`${playerName(player)} 以【蛊惑】打出${declared}，无人质疑`);
    ctx.takeCard(physical.id);toDiscard(state,[physical]);
    return { via: '蛊惑', cardIds: ans.cardIds, spent: [physical] };
  }
  const spent = await spendResponseCards(ctx, player, ans);
  if (!spent.length && !(ans.via === '八卦阵')) return null;
  if (spent.length) {
    ctx.log(`${playerName(player)} 打出${need === 'sha' ? '杀' : need === 'shan' ? '闪' : '桃'}${ans.via ? `（${ans.via}）` : ''}`);
  }
  return { via: ans.via || null, cardIds: ans.cardIds, spent };
}

// ---------- 蛊惑 ----------

// 按座次询问其他角色是否质疑于吉声称的牌；返回第一名质疑者或 null
export async function guhuoAskChallenge(ctx, user, declaredName) {
  const { state } = ctx;
  const harmful = ['sha', 'juedou', 'chai', 'shunshou', 'nanman', 'wanjian', 'jiedao', 'lebusishu'];
  for (const p of aliveFromSeat(state, state.turnSeat ?? user.seat)) {
    if (!p.alive || p.seat === user.seat) continue;
    const ans = await ctx.ask(p, {
      kind: 'choice', tag: 'guhuo-challenge', quick: !p.isHuman,
      options: [{ value: 'challenge', label: '质疑！' }, { value: 'pass', label: '不质疑' }],
      prompt: `${playerName(user)} 以【蛊惑】声称使用/打出【${declaredName}】，是否质疑？（为真你失去1点体力，为假此牌作废）`,
      harmfulToMe: harmful.includes(declaredName === '杀' ? 'sha' : declaredName === '闪' ? 'shan' : declaredName === '桃' ? 'tao' : declaredName)
    });
    if (ans === 'challenge') return p;
  }
  return null;
}

// ---------- 无懈可击 ----------

// 返回 true 表示该锦囊（对该目标）被抵消。从使用者下家起按座次询问，可多层嵌套。
export async function askWuxie(ctx, trickCard, targetPlayer, user) {
  const { state } = ctx;
  let nullified = false;
  let pendingUser = user;
  let pendingTarget = targetPlayer;
  let depth = 0;
  for (; depth < 64; depth++) {
    let played = false;
    // 锚点：当前这张无懈的使用者下家（无使用者时从回合玩家下家起），不依赖全局当前回合玩家
    const anchorSeat = (pendingUser?.seat ?? state.turnSeat ?? 0);
    for (const p of aliveFromSeat(state, (anchorSeat + 1) % state.players.length)) {
      if (!p.alive) continue;
      let wuxieCards = p.hand.filter((c) => c.sub === 'wuxie');
      // 看破：卧龙诸葛可将黑色手牌当无懈可击使用
      if (hasSkill(p, 'kanpo')) wuxieCards = wuxieCards.concat(p.hand.filter((c) => isBlack(c) && c.sub !== 'wuxie'));
      if (!wuxieCards.length) continue; // 没有无懈可击（含人类）直接跳过，不打扰
      const options = wuxieCards.map((c) => ({ cardIds: [c.id], as: '无懈可击', via: c.sub === 'wuxie' ? null : '看破' }));
      const intent = !nullified ? '抵消' : '反抵消';
      const ans = await ctx.ask(p, {
        kind: 'wuxie',
        quick: true,
        trickName: trickCard.name,
        targetSeat: pendingTarget ? pendingTarget.seat : null,
        userSeat: pendingUser ? pendingUser.seat : null,
        nullifyIntent: !nullified,
        options,
        // 无懈可击问答永远可放弃（"我不打"=等价于不抵消；不消耗机会）
        optional: true,
        prompt: `是否用无懈可击${intent}【${trickCard.name}】${pendingTarget ? `（目标 ${playerName(pendingTarget)}）` : ''}？`
      });
      if (ans && ans.cardIds?.length) {
        // 答案必须与本次选项完全一致，防止伪造答案翻转抵消状态
        const legal = options.some((option) => option.cardIds.length === ans.cardIds.length
          && option.cardIds.every((id) => ans.cardIds.includes(id)));
        if (!legal) continue;
        const spent=await spendResponseCards(ctx,p,ans);
        if(!spent.length) continue;
        recordBehavior(state, 'wuxie', p.seat, pendingTarget?.seat ?? null, 1, { trickName: trickCard.name });
        await fireSkillHooks(ctx,'afterTrick',{user:p,card:{...spent[0],type:'trick',sub:'wuxie'}});
        nullified = !nullified;
        played = true;
        pendingUser = p;
        const viaTxt = ans.via ? `（${ans.via}）` : '';
        ctx.log(`${playerName(p)} 打出【无懈可击】${viaTxt}${nullified ? '抵消' : '反抵消'}【${trickCard.name}】${pendingTarget ? `对 ${playerName(pendingTarget)} 的效果` : ''}`, 'skill');
        break;
      }
    }
    if (!played) break;
  }
  if (depth >= 64) {
    // 真实对局不会出现 64 层无懈链；到顶说明结算异常，显式暴露而不是静默截断
    ctx.log('【无懈可击】响应链异常过长，强制结束本层结算', 'system');
  }
  return nullified;
}

// ---------- 工具 ----------

// 让玩家弃 n 张手牌（human 弹选择，AI 自动挑低值牌）
export async function askDiscardHand(ctx, player, n) {
  const count = Math.min(n, player.hand.length);
  if (count <= 0) return [];
  const ans = await ctx.ask(player, {
    kind: 'cards',
    quick: true,
    from: 'hand',
    count,
    prompt: `请弃置 ${count} 张手牌`
  });
  const ids = Array.isArray(ans) ? ans : ans?.cardIds || [];
  // Mandatory discard must use unique cards from this player's hand, never another zone.
  const selected = [...new Set(ids)].map(id=>player.hand.find(c=>c.id===id)).filter(Boolean).slice(0,count);
  for (const c of player.hand) if(selected.length<count&&!selected.some(x=>x.id===c.id))selected.push(c);
  const picked = selected.map(c=>ctx.takeCard(c.id)).filter(Boolean);
  await tuntianCheck(ctx, player);
  await shangshiCheck(ctx, player);
  await luoyingHook(ctx, player, picked);
  // 死谏：失去最后一张手牌时触发
  if (!player.hand.length) {
    await fireSkillHooks(ctx, 'emptyHand', { owner: player, player });
  }
  return picked;
}

// 从一名角色处拿一张牌（反馈/突袭/顺手等）：优先明牌可指定，否则随机手牌
export function pickCardFromPlayer(ctx, from, prefer = null) {
  const visible = [...Object.values(from.equips).filter(Boolean), ...from.judgement];
  if (prefer && visible.some((c) => c.id === prefer)) return from.equips.weapon?.id === prefer ? from.equips.weapon : visible.find((c) => c.id === prefer);
  if (prefer) {
    const got = from.hand.find(c=>c.id===prefer);
    if (got) return got;
  }
  if (visible.length) return visible[0];
  if (!from.hand.length) return null;
  const idx = Math.floor(ctx.state.rng() * from.hand.length);
  return from.hand[idx];
}

// 遗计/奸雄等：把若干牌分配给任意角色（AI 自动全给自己）
async function distributeCards(ctx, player, cards) {
  for (const card of cards) {
    const ans = await ctx.ask(player, {
      kind: 'target',
      quick: true,
      candidates: aliveFromSeat(ctx.state, player.seat).map((p) => p.seat),
      cardId: card.id,
      prompt: `【遗计】请选择 ${cardLabel(card)} 的获得者`
    });
    const seat = typeof ans === 'number' ? ans : ans?.seat;
    const target = seat != null ? ctx.state.players[seat] : player;
    // 先从原持有者手牌移除（牌通常已在手中），避免自分时重复
    const idx = player.hand.findIndex((c) => c.id === card.id);
    if (idx >= 0) player.hand.splice(idx, 1);
    if (!target || !target.alive) { player.hand.push(card); continue; }
    target.hand.push(card);
    ctx.log(`${cardLabel(card)} 交给 ${playerName(target)}`);
  }
}
