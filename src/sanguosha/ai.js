// 启发式 AI：身份推断（以主公为锚点的倾向分）+ 全题型决策。
// 所有回答同步完成；节奏延迟由 events.ask 控制。

import { isRed, isBlack } from './cards.js';
import {
  lordPlayer, othersFromSeat, hasSkill, alivePlayers, inAttackRange, distanceTo
} from './state.js';
import { cardUseInfo, skillUseInfo } from './moves.js';
import { officialActive } from './official-skills.js';
import { convertOptions } from './skills.js';
import { GENERALS, findGeneral } from './generals.js';

const HARMFUL_TRICKS = new Set(['乐不思蜀', '过河拆桥', '顺手牵羊', '决斗', '南蛮入侵', '万箭齐发', '闪电', '借刀杀人']);
const CRITICAL_TRICKS = new Set(['乐不思蜀', '兵粮寸断', '决斗', '南蛮入侵', '万箭齐发', '闪电', '火攻']);
const aiLevel = (ctx) => Number(ctx.state.aiLevel ?? ctx.io?.ai?.difficulty) || 2;

// ---------- 身份推断 ----------

// 倾向分：>0 亲主公方，<0 反贼方
// 以主公为锚点计算全场基础倾向分（两遍：直接交互 + 传播）
function baseScores(ctx) {
  const { state } = ctx;
  const lord = lordPlayer(state);
  const base = new Map(state.players.map((p) => [p.seat, 0]));
  if (!lord) return base;
  for (const b of state.behavior) {
    if (b.type === 'damage' && b.dst === lord.seat) {
      // 间接伤害（AOE/铁索传导）只是弱证据：内奸放 AOE 蹭到主公不轻易跳反
      base.set(b.src, base.get(b.src) - (b.indirect ? 1 : 3) * b.amount);
    } else if (b.type === 'tao' && b.dst === lord.seat) base.set(b.src, base.get(b.src) + 4);
    else if (b.type === 'trick' && b.hostile && b.dst === lord.seat) {
      // 拆/顺/乐/兵粮指定主公，属于明确的公开敌意证据
      base.set(b.src, base.get(b.src) - 2 * (b.amount || 1));
    } else if (b.type === 'wuxie' && b.dst === lord.seat) base.set(b.src, base.get(b.src) + 2);
    else if (b.type === 'heal' && b.dst === lord.seat) base.set(b.src, base.get(b.src) + 2 * (b.amount || 1));
    else if (b.type === 'damage' && b.src === lord.seat) base.set(b.dst, base.get(b.dst) - 1.5);
  }
  for (const b of state.behavior) {
    if (b.type === 'damage' && b.dst !== lord.seat) {
      const dp = state.players[b.dst];
      const leaning = dp && !dp.identityRevealed && dp.apparentIdentity
        ? (dp.apparentIdentity === 'loyal' ? 65 : -65)
        : (base.get(b.dst) || 0);
      if (leaning >= 25) base.set(b.src, base.get(b.src) - 1.5);
      else if (leaning <= -25) base.set(b.src, base.get(b.src) + 2 * b.amount);
    } else if (b.type === 'trick' && b.hostile && b.dst !== lord.seat) {
      const dp = state.players[b.dst];
      const leaning = dp && !dp.identityRevealed && dp.apparentIdentity
        ? (dp.apparentIdentity === 'loyal' ? 65 : -65)
        : (base.get(b.dst) || 0);
      if (leaning >= 25) base.set(b.src, base.get(b.src) - 1.2 * (b.amount || 1));
      else if (leaning <= -25) base.set(b.src, base.get(b.src) + 1.2 * (b.amount || 1));
    }
  }
  return base;
}

// 倾向分：>0 亲主公方，<0 反贼方
export function loyaltyScore(ctx, other) {
  const { state } = ctx;
  if (other.identityRevealed) {
    if (other.identity === 'lord') return 100;
    if (other.identity === 'loyal') return 70;
    if (other.identity === 'rebel') return -70;
    return 0;
  }
  if (other.apparentDelayed) {
    // 表象已触发但延后公布：挂起期间继续用公开行为分，而不是永久当中立
    const s = baseScores(ctx).get(other.seat) || 0;
    return Math.max(-100, Math.min(100, s));
  }
  if (other.apparentIdentity === 'loyal') {
    // 装忠不是永久护身符：持续拆顺/乐/伤害主公时，行为证据可推翻表象
    const s = baseScores(ctx).get(other.seat) || 0;
    return s <= -6 ? Math.max(-100, Math.min(100, s)) : 65;
  }
  if (other.apparentIdentity === 'rebel') return -65; // 表象反贼
  const s = baseScores(ctx).get(other.seat) || 0;
  return Math.max(-100, Math.min(100, s));
}

// 公开信息反贼计数：本局身份配额 − 已公开亮出的反贼（阵亡自动翻真身）。
// 只依赖公开信息，所有难度一致；不得读取存活角色的暗身份（低难度此前等于透视）。
export function publicRebelEstimate(ctx) {
  const { state } = ctx;
  const quota = state.players.length === 5 ? 2 : 4;
  const knownRebels = state.players.filter((p) => p.identityRevealed && p.identity === 'rebel').length;
  return Math.max(0, quota - knownRebels);
}

// viewer 视角下 other 是友方 / 敌方 / 中立
export function predictedSide(ctx, viewer, other) {
  if (viewer.seat === other.seat) return 'friend';
  const { state } = ctx;
  const lord = lordPlayer(state);
  const rebelsAlive = publicRebelEstimate(ctx);
  let score = loyaltyScore(ctx, other);
  // viewer 私有信息：被直接打过 → 敌意；被救过 → 好感
  // 间接伤害（AOE/传导）不产生私人仇恨——那是擦伤，谁放 AOE 都打全场
  // （但基础倾向分仍按 -1/点 缓慢累计，连环放 AOE 的反贼迟早露馅）
  const directHurt = state.behavior.some((b) => b.type === 'damage' && !b.indirect && b.src === other.seat && b.dst === viewer.seat);
  if (directHurt) score -= 12;
  if (state.behavior.some((b) => b.type === 'tao' && b.src === other.seat && b.dst === viewer.seat)) score += 10;
  switch (viewer.identity) {
    case 'lord':
      if (score >= 15) return 'friend';
      if (score <= -2) return 'enemy'; // 打过主公一次即视为敌人
      return 'neutral';
    case 'loyal':
      if (lord && other.seat === lord.seat) return 'friend';
      if (score <= -3) return 'enemy';
      if (score >= 15) return 'friend';
      return 'neutral';
    case 'rebel':
      if (lord && other.seat === lord.seat) return 'enemy';
      if (score <= -25) return 'friend';
      if (score >= 25) return 'enemy';
      return 'neutral';
    case 'spy':
      // 内奸的迷惑性打法：反贼≥2 时把主公当朋友（不直接拆装备/决斗/杀主公），
      // 主动打表象反贼装忠臣；反贼快清完才转头削弱主公方
      if (lord && other.seat === lord.seat) return rebelsAlive >= 2 ? 'friend' : 'enemy';
      if (score <= -8) return 'enemy'; // 打反贼（表象或倾向）＝装忠臣；倾向分稍露即出手维持平衡
      if (score >= 25) return rebelsAlive <= 1 ? 'enemy' : 'neutral'; // 残局才动主公方
      return 'neutral';
    default:
      return 'neutral';
  }
}

function enemiesOf(ctx, player) {
  const others = othersFromSeat(ctx.state, player.seat).filter((p) => p.alive);
  const enemy = others.filter((p) => predictedSide(ctx, player, p) === 'enemy');
  if (enemy.length) return enemy;
  const lordSide = player.identity === 'lord' || player.identity === 'loyal';
  if (lordSide) {
    // 主忠没有确认敌人时，可依据公开敌意证据行动，而不是全场空过
    const evidenceEnemies = others.filter((p) => predictedSide(ctx, player, p) !== 'friend'
      && (baseScores(ctx).get(p.seat) || 0) < 0);
    if (evidenceEnemies.length) return evidenceEnemies;
  }
  // 僵局破局：回合拖太久（信息不足会演变成全场消极的死局），放宽敌人范围打破平衡。
  // 内奸同样适用——官方内奸必须收头才有胜机，无限隐忍只会陪着牌局烂尾。
  if ((ctx.state.turnCount || 0) > 30) {
    const pressable = others.filter((p) => predictedSide(ctx, player, p) !== 'friend');
    if (pressable.length) return pressable;
  }
  if (player.identity === 'spy') return enemy; // 内奸保持隐忍，不主动树敌
  // 残局兜底：无法确定敌人时把非确定友方视为潜在敌人，避免无人进攻的僵局（限存活≤4）
  const aliveN = ctx.state.players.filter((p) => p.alive).length;
  if (aliveN <= 4) return others.filter((p) => predictedSide(ctx, player, p) !== 'friend');
  return enemy;
}

function friendsOf(ctx, player) {
  return othersFromSeat(ctx.state, player.seat).filter((p) => predictedSide(ctx, player, p) === 'friend');
}

// 最优先打击的敌人：主公方先集火最确定的反贼，反贼方先打残血
export function bestEnemy(ctx, player, candidates = null) {
  const list = (candidates || enemiesOf(ctx, player)).slice();
  const lordSide = player.identity === 'lord' || player.identity === 'loyal';
  if (aiLevel(ctx) === 1 && list.length) return list[Math.floor(ctx.state.rng() * list.length)];
  if (aiLevel(ctx) === 3 && list.length) {
    const lord = lordPlayer(ctx.state);
    if (player.identity === 'rebel' && lord?.hp > 2 && ctx.state.rng() < 0.12) {
      // 身份未明时仍保留少量试探，不把隐藏身份局变成开局全员明牌集火主公
      const neutrals = othersFromSeat(ctx.state, player.seat).filter((p) => p.alive && predictedSide(ctx, player, p) === 'neutral' && list.some((candidate) => candidate.seat === p.seat));
      if (neutrals.length) return neutrals[Math.floor(ctx.state.rng() * neutrals.length)];
    }
    const focused = [...ctx.state.behavior].reverse().find((b) => b.type === 'damage' && list.some((p) => p.seat === b.dst));
    const score = (target) => {
      let value = (target.maxHp - target.hp) * 24 - target.hand.length * 3 - target.hp * 12;
      if (target.hp <= 1) value += 140;
      if (focused?.dst === target.seat) value += 28; // 集火黏滞，避免火力平均分散
      if (player.identity === 'rebel' && target.identity === 'lord') value += target.hp <= 2 ? 520 : 150;
      if (lordSide) value += -loyaltyScore(ctx, target) * 1.4;
      if (player.identity === 'spy') value += Math.abs(loyaltyScore(ctx, target)) * 0.2;
      return value;
    };
    list.sort((a, b) => score(b) - score(a));
    return list[0];
  }
  if (lordSide) {
    list.sort((a, b) => (loyaltyScore(ctx, a) - loyaltyScore(ctx, b)) || (a.hp - b.hp));
  } else if (player.identity === 'rebel') {
    // 身份不确定性：偶尔误打中立角色（真人局反贼也会猜错）
    if (ctx.state.rng() < 0.22) {
      const neutrals = othersFromSeat(ctx.state, player.seat)
        .filter((p) => p.alive && predictedSide(ctx, player, p) === 'neutral'
          && (!candidates || candidates.some((c) => c.seat === p.seat)));
      if (neutrals.length) return neutrals[Math.floor(ctx.state.rng() * neutrals.length)];
    }
    // 反贼以主公为主要目标，但保留相当火力打忠臣
    const lord = lordPlayer(ctx.state);
    if (lord?.alive && list.some((p) => p.seat === lord.seat) && ctx.state.rng() < 0.25) return lord;
    list.sort((a, b) => (a.hp - b.hp) || (loyaltyScore(ctx, a) - loyaltyScore(ctx, b)));
  } else {
    list.sort((a, b) => (a.hp - b.hp) || (loyaltyScore(ctx, a) - loyaltyScore(ctx, b)));
  }
  return list[0] || null;
}

// ---------- 牌的价值（弃牌/制衡/仁德用） ----------

const KEEP_VALUE = {
  tao: 9, wuxie: 8, shan: 7, sha: 6, juedou: 5, chai: 4, shunshou: 4,
  wuzhong: 6, lebusishu: 4, nanman: 3, wanjian: 3, taoyuan: 3, shandian: 2,
  jiedao: 2
};

function keepValue(card) {
  if (card.type === 'equip') return 5;
  return KEEP_VALUE[card.sub] ?? 3;
}

function pickDiscardIds(ctx, player, count, keepFloor = -1) {
  const sorted = player.hand.slice().sort((a, b) => keepValue(a) - keepValue(b));
  const picked = sorted.filter((c) => keepValue(c) <= keepFloor || true).slice(0, count);
  return picked.map((c) => c.id);
}

// ---------- 主入口 ----------

export function aiAnswer(ctx, player, question) {
  try {
    switch (question.kind) {
      case 'respond': return aiRespond(ctx, player, question);
      case 'wuxie': return aiWuxie(ctx, player, question);
      case 'guicai': return aiGuicai(ctx, player, question);
      case 'choice': return aiChoice(ctx, player, question);
      case 'targets': return aiTargets(ctx, player, question);
      case 'target': return aiTarget(ctx, player, question);
      case 'cards': return aiCards(ctx, player, question);
      case 'guanxing': return aiGuanxing(ctx, player, question);
      case 'fanjianSuit': return ['♠', '♥', '♣', '♦'][Math.floor(ctx.state.rng() * 4)];
      case 'play': return aiPlay(ctx, player);
      default: return null;
    }
  } catch (err) {
    ctx.io.onAIError?.({question,seat:player.seat,error:err});
    return question.kind === 'play' ? { type: 'end' } : null;
  }
}

// ---------- 响应（闪/杀/桃） ----------

function aiRespond(ctx, player, q) {
  const { options, need } = q;
  if (!options.length) return null;
  if (need === 'pindian') {
    // 拼点：出点数最大的牌
    const ranked = options.slice().sort((a, b) => {
      const ca = player.hand.find((c) => c.id === a.cardIds?.[0]);
      const cb = player.hand.find((c) => c.id === b.cardIds?.[0]);
      return (cb?.rank ?? 0) - (ca?.rank ?? 0);
    });
    return ranked[0];
  }
  if (need === 'tao') {
    const dying = ctx.state.players[q.dyingSeat];
    if (!dying) return null;
    if (dying.seat === player.seat) return options[0];
    const side = predictedSide(ctx, player, dying);
    const rebelsAlive = publicRebelEstimate(ctx);
    if (side === 'friend') return options[0];
    if (player.identity === 'spy' && dying.identity === 'lord' && rebelsAlive >= 2) return options[0];
    return null;
  }
  if (need === 'sha') {
    // 决斗/南蛮响应：有杀就出，但被决斗时保留最后一张杀给……休闲 AI：直接出
    return options[0];
  }
  // 闪：有就出
  return options[0];
}

function aiWuxie(ctx, player, q) {
  const { state } = ctx;
  const target = q.targetSeat != null ? state.players[q.targetSeat] : null;
  const user = q.userSeat != null ? state.players[q.userSeat] : null;
  const harmful = HARMFUL_TRICKS.has(q.trickName);
  let wantPrevent;
  if (harmful) {
    if (target && target.seat === player.seat) wantPrevent = true;
    else if (target) wantPrevent = predictedSide(ctx, player, target) === 'friend';
    else wantPrevent = false;
  } else {
    const side = user ? predictedSide(ctx, player, user) : 'neutral';
    wantPrevent = side === 'enemy';
  }
  const has = q.options.length > 0;
  if (!has) return null;
  if (aiLevel(ctx) === 3 && harmful && wantPrevent) {
    const critical = target && (target.hp <= 1 || target.identity === 'lord' || CRITICAL_TRICKS.has(q.trickName));
    // 普通拆顺且局面不危急时，低手牌的大师保留无懈应对关键结算
    if (!critical && player.hand.length <= 2) return null;
  }
  // nullifyIntent=true：打出即抵消锦囊；false：打出即恢复锦囊效果
  if (aiLevel(ctx) === 3 && !harmful && wantPrevent && player.hand.length <= 2
    && !CRITICAL_TRICKS.has(q.trickName)) {
    return null; // 低手牌时保留无懈应对关键结算，不随便反制普通补牌锦囊
  }
  if (q.nullifyIntent) return wantPrevent ? q.options[q.options.length - 1] : null;
  return wantPrevent ? null : q.options[q.options.length - 1];
}

function aiGuicai(ctx, player, q) {
  const fn = q.favorableFn;
  if (!fn) return null;
  const judger = ctx.state.players[q.judgerSeat];
  if (!judger) return null;
  const wantSuccess = predictedSide(ctx, player, judger) === 'friend';
  const curOk = !!fn(q.currentCard);
  const hand = player.hand.filter((c) => c.id !== q.currentCard.id);
  if (wantSuccess && !curOk) {
    const rep = hand.find((c) => fn(c));
    if (rep) return { cardId: rep.id };
  }
  if (!wantSuccess && curOk) {
    const rep = hand.find((c) => !fn(c));
    if (rep) return { cardId: rep.id };
  }
  return null;
}

function aiChoice(ctx, player, q) {
  const source=ctx.state.players[q.sourceSeat],target=ctx.state.players[q.targetSeat];
  switch (q.tag) {
    case 'ganglie':
      return player.hand.length >= 3 ? 'discard' : 'damage';
    case 'cixiong':
      return player.hand.length >= 2 ? 'discard' : 'draw';
    case 'jiedao': {
      const has = convertOptions(ctx, player, 'sha', {}).length > 0;
      return has ? 'sha' : 'give';
    }
    case 'luoyi': {
      const kills = convertOptions(ctx, player, 'sha', {}).length;
      return kills >= 1 && player.hp >= 2 ? 'yes' : 'no';
    }
    case 'luoshen':
      return 'yes';
    case 'shensu':
      // 跳过摸2换一张无距离限制的杀，通常划算
      return 'yes';
    case 'jushou':
      // 摸3跳过下回合，残血或手牌少时更划算
      return player.hp >= 2 ? 'yes' : 'no';
    case 'niepan':
      return 'yes';
    case 'fangzhu':
      return 'yes';
    case 'xuanfeng':
      return 'yes';
    case 'zaiqi':
      return 'yes';
    case 'qiangxi-cost':
      // 优先弃武器牌保命
      return player.hand.some((c) => c.type === 'equip' && c.equipType === 'weapon') ? 'weapon' : 'hp';
    case 'jilei': {
      // 雷击：优先判定敌人（25%黑桃期望），无敌人不发动
      const enemies = enemiesOf(ctx, player).filter((e) => e.alive);
      if (!enemies.length) return 'no';
      return String(enemies[0].seat);
    }
    case 'tianxiang': {
      // 天香：致命伤害才转移，优先转给伤害来源，否则第一个选项
      if (!q.lethal) return 'no';
      if (q.sourceSeat != null) {
        const hit = q.options.find((o) => o.value !== 'no' && o.value.endsWith(`|${q.sourceSeat}`));
        if (hit) return hit.value;
      }
      return q.options.find((o) => o.value !== 'no')?.value ?? 'no';
    }
    case 'luanwu-respond':
      // 乱武：有杀就出（外层已校验目标合法性）
      return 'sha';
    case 'guhuo-challenge':
      // 质疑蛊惑：声称的牌对自己有害才赌一把
      return q.harmfulToMe ? 'challenge' : 'pass';
    case 'jiemin':
      return 'yes';
    case 'yinghun':
      // 英魂：默认选弃牌模式（配合 AI 目标选敌人）
      return 'discard';
    case 'fangquan':
    case 'fangquan-give':
      return 'no';
    case 'benghuai':
      return player.hp >= 3 ? 'hp' : 'max';
    case 'guzheng':
      return 'yes';
    case 'ziji':
      return player.hp < player.maxHp ? 'heal' : 'draw';
    case 'qiaobian-摸牌':
      return player.hand.length >= 2 ? 'yes' : 'no';
    case 'qiaobian-弃牌':
      return player.hand.length > player.hp + 1 ? 'yes' : 'no';
    case 'qiaobian-出牌':
      return 'no';
    case 'tuntian':
      return 'yes';
    case 'shenju':
    case 'maoyi':
      return 'no';
    case 'jingce':
      return player.hp >= 2 ? 'yes' : 'no';
    case 'qiaoshuo':
      return player.hand.some((c) => c.rank >= 11) ? 'yes' : 'no';
    case 'pindi':
      return 'yes';
    case 'qiangshi':
      return 'yes';
    case 'yifa':
    case 'cangxie':
    case 'ganhuo':
      return 'no';
    case 'huitu':
      return 'no';
    case 'fencheng':
    case 'miewei':
    case 'junxing-respond':
    case 'jiange-respond':
    case 'yifa-respond':
    case 'jiefan-respond':
    case 'miji-give':
      return null;
    case 'siji':
      // 司敌：优先弃装备>手牌>受伤害
      if (source?.equips?.weapon || source?.equips?.armor) return 'equip';
      if (source?.hand?.length >= 2) return 'hand';
      return 'damage';
    case 'sijian':
      return source?.hand?.length >= 2 ? 'hand' : 'damage';
    case 'junxing':
      return 'lose';
    case 'jiange-respond':
      return target?.hand?.length >= 2 ? 'discard' : (target?.hand?.length ? 'discard' : 'lose');
    case 'yifa-respond':
      return target?.hand?.length ? 'give' : 'no';
    case 'gongshi':
      return source?.hand?.length ? 'yes' : 'no';
    case 'danshou':
      return 'yes';
    case 'jiefan':
      return 'no';
    case 'fencheng-respond':
      return player.hand.length ? 'discard' : 'damage';
    case 'miewei-respond':
      return player.equips.weapon ? 'discard' : 'damage';
    case 'chengxiang':
      return 'no';
    case 'lihuo':
      return 'no';
    case 'jiangchi':
      return player.hp >= 3 ? 'less' : 'no';
    case 'qianxi':
      return 'yes';
    case 'mingce-respond':
      return 'sha';
    default:
      return q.options?.[0]?.value ?? null;
  }
}

function aiTargets(ctx, player, q) {
  // 通用目标意图：benefit 优先进给最需要补牌/治疗的友方；harm 优先打敌方的薄弱目标。
  // 只在官方技能明确声明意图时使用，其余维持原路径，避免为全部武将重写规则。
  if (q.intent === 'benefit' || q.intent === 'harm') {
    const candidates = (q.candidates || []).map((seat) => ctx.state.players[seat]).filter((p) => p?.alive);
    const score = (p) => {
      const side = predictedSide(ctx, player, p);
      if (q.intent === 'benefit') {
        if (side === 'friend') return 100 + (p.maxHp - p.hp) * 18 + Math.max(0, 6 - p.hand.length) * 4;
        if (side === 'neutral') return 10;
        return -100;
      }
      if (side === 'enemy') return 100 + (p.maxHp - p.hp) * 12 - p.hp * 4 - p.hand.length * 2;
      if (side === 'neutral') return 10;
      return -100;
    };
    candidates.sort((a, b) => score(b) - score(a) || a.hp - b.hp);
    return candidates.slice(0, q.max || 1).map((p) => p.seat);
  }
  if (q.tag === 'official:zhiyan') {
    // 直言是补牌/回复技能，优先帮助已知友方，不因座位排序给敌方主公持续补给。
    const allies = (q.candidates || []).map((seat) => ctx.state.players[seat])
      .filter((p) => p?.alive && predictedSide(ctx, player, p) === 'friend');
    allies.sort((a, b) => ((b.maxHp - b.hp) - (a.maxHp - a.hp)) || (a.hand.length - b.hand.length));
    return allies.slice(0, q.max || 1).map((p) => p.seat);
  }
  if(q.tag?.startsWith('official:')) return (q.candidates||[]).slice(0,q.max||1);
  // 秘计：牌交给队友（或自己）
  if (q.tag === 'miji-give') {
    const cands = (q.candidates || []).map((seat) => ctx.state.players[seat]).filter((p) => p && p.alive);
    const self = cands.find((p) => p.seat === player.seat);
    if (self) return [self.seat];
    const friend = cands.find((p) => predictedSide(ctx, player, p) === 'friend');
    return friend ? [friend.seat] : cands.length ? [cands[0].seat] : null;
  }
  // 放权：额外回合给主公或队友
  if (q.tag === 'fangquan') {
    const lord = lordPlayer(ctx.state);
    const cands = (q.candidates || []).map((seat) => ctx.state.players[seat]).filter((p) => p && p.alive);
    const friend = cands.find((p) => p.seat === lord?.seat) || cands.find((p) => predictedSide(ctx, player, p) === 'friend');
    return friend ? [friend.seat] : null;
  }
  // 目前唯一用途是突袭
  const candidates = (q.candidates || [])
    .map((seat) => ctx.state.players[seat])
    .filter((p) => p && p.hand.length);
  const score = (p) => {
    const side = predictedSide(ctx, player, p);
    if (side === 'enemy') return 0;
    if (side === 'neutral') return 1;
    return 2;
  };
  return candidates.sort((a, b) => score(a) - score(b)).slice(0, q.max || 1).map((p) => p.seat);
}

function aiCards(ctx, player, q) {
  if (q.from === 'fanjian') {
    // 信息不对等：从给出的牌里随机抽
    const ids = q.cards || [];
    if (!ids.length) return null;
    return [ids[Math.floor(ctx.state.rng() * ids.length)]];
  }
  const n = Math.min(q.count ?? 1, player.hand.length);
  return pickDiscardIds(ctx, player, n);
}

function aiGuanxing(ctx, player, q) {
  const le = player.judgement.find((c) => c.sub === 'lebusishu');
  const shandian = player.judgement.find((c) => c.sub === 'shandian');
  const isBadLightning = (c) => c.suit === '♠' && c.rank >= 2 && c.rank <= 9;
  const rank = (c) => keepValue(c) * 10 + (isRed(c) && le ? 100 : 0);
  const good = q.cards.filter((c) => !isBadLightning(c)).sort((a, b) => rank(b) - rank(a));
  const bad = q.cards.filter(isBadLightning);
  if (shandian) {
    // 闪电判定牌在顶：尽量放红桃
    const hearts = good.filter((c) => c.suit === '♥');
    const rest = good.filter((c) => c.suit !== '♥');
    return { top: [...hearts, ...rest].map((c) => c.id), bottom: bad.map((c) => c.id) };
  }
  return { top: good.map((c) => c.id), bottom: bad.map((c) => c.id) };
}

// ---------- 出牌阶段主决策 ----------

function cardAns(card, targets = [], as = null) {
  return { type: 'card', cardIds: [card.id], targets, as };
}

// 出牌前合法性兜底：目标不合法/距离不够时返回 false，AI 跳过该选项继续找下一步
function useOk(ctx, player, card, targets = [], as = null) {
  const info = cardUseInfo(ctx, player, card, as);
  if (!info.ok) return false;
  if ((info.max || 0) === 0) return targets.length === 0;
  return targets.length >= (info.min || 0)
    && targets.length <= (info.max || 0)
    && targets.every((t) => info.targets.includes(t));
}

function aiTarget(ctx, player, q) {
  // 遗计等单体目标：优先给最需要的友方，不再无条件全留给自己
  const candidates = (q.candidates || alivePlayers(ctx.state).map((p) => p.seat))
    .map((seat) => ctx.state.players[seat])
    .filter((p) => p?.alive);
  const allies = candidates.filter((p) => predictedSide(ctx, player, p) === 'friend');
  allies.sort((a, b) => ((b.maxHp - b.hp) - (a.maxHp - a.hp)) || (a.hand.length - b.hand.length));
  return allies[0]?.seat ?? player.seat;
}

function bestOfficialSkill(ctx, player, enemies) {
  const newSkills = officialActive(ctx, player);
  if (!newSkills.length || !enemies.length) return null;
  // 有明确可打的杀时先出杀；没有杀时按技能收益选择，而不是盲取首个
  if (bestKillOption(ctx, player, enemies)) return null;
  const priority = {
    zhanjue: 100, wurong: 95, yanzhu: 90, mingjian: 85, junxing: 80, danshou: 75,
    mieji: 70, shenxing: 65, xianzhou: 60, anguo: 55, huaiyi: 50, pindi: 45, fencheng: 40
  };
  return newSkills.slice().sort((a, b) => (priority[b.skill] ?? 0) - (priority[a.skill] ?? 0))[0] ?? null;
}

function aiPlay(ctx, player) {
  const { state } = ctx;
  const hand = player.hand;
  const enemies = enemiesOf(ctx, player);
  const friends = friendsOf(ctx, player);
  if (aiLevel(ctx) === 3) {
    const chosen = bestOfficialSkill(ctx, player, enemies);
    if (chosen) return { type: 'skill', skill: chosen.skill, cardIds: [], targets: [] };
  } else {
    const newSkills = officialActive(ctx, player);
    if (newSkills.length && state.rng() < 0.35) return { type: 'skill', skill: newSkills[0].skill, cardIds: [], targets: [] };
  }

  // 1. 濒危自保；大师主公更重视保持血线，避免被反贼一轮压进斩杀线
  if (aiLevel(ctx) === 3 && (player.identity === 'lord' || (player.identity === 'loyal' && player.hp <= 3)) && player.hp < player.maxHp) {
    const tao = hand.find((c) => c.sub === 'tao');
    if (tao) return cardAns(tao);
  }
  if (player.hp <= 2 && player.hp < player.maxHp) {
    const tao = hand.find((c) => c.sub === 'tao');
    if (tao) return cardAns(tao);
  }

  // 2. 上装备
  for (const c of hand) {
    if (c.type !== 'equip') continue;
    const info = cardUseInfo(ctx, player, c);
    if (!info.ok) continue;
    const cur = player.equips[c.equipType];
    // 等价坐骑/不同护甲并不自动构成升级；反复换装会让囤牌武将耗尽出牌次数。
    // 白银狮子卸甲时的回复是明确收益，仍允许在受伤时换下。
    const better = !cur
      || (c.equipType === 'weapon' && c.range > cur.range)
      || (c.equipType === 'armor' && cur.sub === 'baiyin' && player.hp < player.maxHp);
    if (better) return cardAns(c);
  }

  // 3. 无中生有
  const wuzhong = hand.find((c) => c.sub === 'wuzhong');
  if (wuzhong) return cardAns(wuzhong);

  // 3.5 天义：先用大点数牌拼点（赢则本回合多一张杀且范围无限），再考虑出杀
  if (hasSkill(player, 'tianyi') && !player.turnFlags.tianyi) {
    const big = hand.slice().sort((a, b) => b.rank - a.rank)
      .find((c) => c.sub !== 'tao' && c.sub !== 'wuxie' && c.rank >= 10);
    const hasSha = hand.some((c) => c.sub === 'sha');
    const t = enemies.find((e) => e.hand.length > 0 && inAttackRange(state, player.seat, e.seat));
    if (big && hasSha && t) return { type: 'skill', skill: 'tianyi', cardIds: [big.id], targets: [t.seat] };
  }

  // 3.8 酒：出杀前先喝酒
  // 先确认本回合仍有合法杀及目标，避免无杀空喝酒；同一次决策复用目标。
  const kill = bestKillOption(ctx, player, enemies);
  if (kill && !player.turnFlags.jiuUsed) {
    const jiu = hand.find((c) => c.sub === 'jiu');
    if (jiu && !kill.cardIds.includes(jiu.id) && useOk(ctx, player, jiu)) return cardAns(jiu);
    if (!jiu && hasSkill(player, 'jiuchi')) {
      const spade = hand.find((c) => c.suit === '♠' && c.sub !== 'jiu' && keepValue(c) <= 5 && c.sub !== 'shan'
        && !kill.cardIds.includes(c.id));
      if (spade) {
        return { type: 'skill', skill: 'jiuchi', cardIds: [spade.id] };
      }
    }
  }

  // 3.9 火攻：敌人有手牌且我方有同花色牌可弃
  const hg = hand.find((c) => c.sub === 'huogong');
  if (hg) {
    const t = enemies.find((e) => e.hand.length > 0 && useOk(ctx, player, hg, [e.seat]));
    if (t) return cardAns(hg, [t.seat]);
  }

  // 3.95 兵粮寸断（真牌或断粮转化）：贴没贴过的敌人
  const bl = hand.find((c) => c.sub === 'bingliang');
  if (bl) {
    const t = enemies.find((e) => !e.judgement.some((c) => c.sub === 'bingliang')
      && useOk(ctx, player, bl, [e.seat]));
    if (t) return cardAns(bl, [t.seat]);
  } else if (hasSkill(player, 'duanliang')) {
    const blackJunk = hand.find((c) => isBlack(c) && (c.type === 'basic' || c.type === 'equip') && keepValue(c) <= 5 && c.sub !== 'sha' && c.sub !== 'shan');
    const t = blackJunk && enemies.find((e) => !e.judgement.some((c) => c.sub === 'bingliang')
      && distanceTo(state, player.seat, e.seat) <= 2
      && useOk(ctx, player, blackJunk, [e.seat], '兵粮寸断'));
    if (t) return { type: 'skill', skill: 'duanliang', cardIds: [blackJunk.id], targets: [t.seat] };
  }

  // 4. 杀（真杀 / 武圣 / 龙胆 / 丈八）
  if (kill) return kill;

  // 5. 乐不思蜀（真牌 / 国色）：只打给还没贴乐的敌人
  const leTarget = bestEnemy(ctx, player, enemies.filter((e) => !e.judgement.some((c) => c.sub === 'lebusishu')));
  const le = hand.find((c) => c.sub === 'lebusishu');
  if (le && leTarget && useOk(ctx, player, le, [leTarget.seat])) return cardAns(le, [leTarget.seat]);
  if (hasSkill(player, 'guose') && leTarget) {
    const red = hand.find((c) => isRed(c) && c.sub !== 'tao' && c.type !== 'equip');
    if (red && useOk(ctx, player, red, [leTarget.seat], '乐不思蜀')) {
      return { type: 'skill', skill: 'guose', cardIds: [red.id], targets: [leTarget.seat] };
    }
  }

  // 6. 拆顺
  const chai = hand.find((c) => c.sub === 'chai');
  const shun = hand.find((c) => c.sub === 'shunshou');
  const strip = bestStripTarget(ctx, player, chai ? enemies : null);
  if (chai && strip && useOk(ctx, player, chai, [strip.seat])) return cardAns(chai, [strip.seat]);
  if (shun && strip && useOk(ctx, player, shun, [strip.seat])) return cardAns(shun, [strip.seat]);
  if (hasSkill(player, 'qixi')) {
    const black = hand.find((c) => isBlack(c) && c.sub !== 'shan' && c.type !== 'equip');
    if (black && strip && useOk(ctx, player, black, [strip.seat], '过河拆桥')) {
      return { type: 'skill', skill: 'qixi', cardIds: [black.id], targets: [strip.seat] };
    }
  }

  // 7. 决斗：手里没有杀（打不过）且目标血量健康时不用
  const juedou = hand.find((c) => c.sub === 'juedou');
  const myShaCount = hand.filter((c) => c.sub === 'sha' || (isRed(c) && hasSkill(player, 'wusheng'))).length;
  if (juedou) {
    const t = bestEnemy(ctx, player);
    // 目标手牌枯竭时决斗近似白嫖：对方还不起手（我有一张杀兜底或对方空手即可）
    if (t && t.hand.length <= 1 && (myShaCount >= 1 || t.hand.length === 0)) {
      if (useOk(ctx, player, juedou, [t.seat])) return cardAns(juedou, [t.seat]);
    }
    if (t && (myShaCount >= 1 || t.hp <= 1) && (t.hp <= 2 || myShaCount >= 2 || hasSkill(player, 'wushuang'))) {
      if (useOk(ctx, player, juedou, [t.seat])) return cardAns(juedou, [t.seat]);
    }
  }

  // 8. AOE：至少有1个敌人和3个目标才放（AOE 全场结算，敌多友少才赚）
  const nanman = hand.find((c) => c.sub === 'nanman');
  const wanjian = hand.find((c) => c.sub === 'wanjian');
  const aoeTargets = othersFromSeat(state, player.seat).filter((p) => p.alive);
  const aoeNet = aoeTargets.reduce((sum, target) => {
    const side = predictedSide(ctx, player, target);
    const lethal = target.hp <= 1 ? 20 : 0;
    if (side === 'enemy') return sum + 24 + lethal;
    if (side === 'friend') return sum - 34;
    return sum - 5;
  }, 0);
  const aoeAllowed = aiLevel(ctx) === 3 ? aoeNet > 18 : enemies.length >= 1 && aoeTargets.length >= 3;
  if ((nanman || wanjian) && aoeAllowed && useOk(ctx, player, nanman || wanjian)) {
    return cardAns(nanman || wanjian);
  }

  // 9. 桃园
  const taoyuan = hand.find((c) => c.sub === 'taoyuan');
  if (taoyuan && useOk(ctx, player, taoyuan)) {
    const woundedFriends = alivePlayers(state).filter((p) => p.hp < p.maxHp && (p.seat === player.seat || friends.some((f) => f.seat === p.seat))).length;
    const woundedEnemies = enemies.filter((e) => e.hp < e.maxHp).length;
    if (player.hp <= 2 || woundedFriends > woundedEnemies) return cardAns(taoyuan);
  }

  // 9.5 五谷丰登：我手牌少或友方不少于敌方时用（全场发牌，收益看阵营人数）
  const wugu = hand.find((c) => c.sub === 'wugu');
  if (wugu && useOk(ctx, player, wugu) && (hand.length <= 3 || friends.length >= enemies.length)) return cardAns(wugu);

  // 10. 闪电
  const shandian = hand.find((c) => c.sub === 'shandian');
  if (shandian && player.hp >= 3 && useOk(ctx, player, shandian)) return cardAns(shandian);

  // 11. 主动技能
  const sk = aiSkillAction(ctx, player, { enemies, friends });
  if (sk) return sk;

  return { type: 'end' };
}

function bestKillOption(ctx, player, enemies) {
  const hand = player.hand;
  const real = hand.filter((c) => c.sub === 'sha');
  const viaWusheng = hasSkill(player, 'wusheng')
    ? hand.filter((c) => isRed(c) && c.sub !== 'sha' && c.sub !== 'tao')
    : [];
  const viaLongdan = hasSkill(player, 'longdan') && hand.filter((c) => c.sub === 'shan').length >= 2
    ? hand.filter((c) => c.sub === 'shan')
    : [];
  const pool = [...real, ...viaWusheng, ...viaLongdan];
  for (const card of pool) {
    const info = cardUseInfo(ctx, player, card, card.sub === 'sha' ? null : '杀');
    if (!info.ok) continue;
    const inRange = enemies.filter((e) => info.targets.includes(e.seat));
    const t = bestEnemy(ctx, player, inRange);
    if (t) {
      return cardAns(card, [t.seat], card.sub === 'sha' ? null : '杀');
    }
  }
  // 丈八蛇矛
  if (player.equips.weapon?.sub === 'zhangba' && player.hand.length >= 3) {
    const sorted = hand.slice().sort((a, b) => keepValue(a) - keepValue(b));
    const info = cardUseInfo(ctx, player, sorted[0], '杀');
    if (!info.ok) return null;
    const t = bestEnemy(ctx, player, enemies.filter((e) => info.targets.includes(e.seat)));
    if (t) {
      return { type: 'card', cardIds: sorted.slice(0, 2).map((c) => c.id), as: '杀', targets: [t.seat] };
    }
  }
  return null;
}

function bestStripTarget(ctx, player, candidates) {
  const list = (candidates || enemiesOf(ctx, player)).filter((p) =>
    p.hand.length || Object.values(p.equips).some(Boolean) || p.judgement.length);
  const score = (p) => {
    if (p.equips.weapon) return 0;
    if (p.equips.armor) return 1;
    if (p.judgement.length) return 2;
    return 3 + p.hand.length;
  };
  return list.sort((a, b) => score(a) - score(b))[0] || null;
}

function aiSkillAction(ctx, player, { enemies, friends }) {
  const {state}=ctx;
  const hand = player.hand;
  const worst = () => hand.slice().sort((a, b) => keepValue(a) - keepValue(b))[0];
  const worstN = (n) => hand.slice().sort((a, b) => keepValue(a) - keepValue(b)).slice(0, n).map((c) => c.id);

  if (hasSkill(player, 'zhiheng') && !player.turnFlags.zhiheng && hand.length >= 4) {
    return { type: 'skill', skill: 'zhiheng', cardIds: worstN(hand.length - 2) };
  }
  if (hasSkill(player, 'kurou') && !player.turnFlags.kurou && player.hp >= 3 && hand.length <= 1) {
    return { type: 'skill', skill: 'kurou' };
  }
  if (hasSkill(player, 'qingnang') && !player.turnFlags.qingnang && hand.length >= 2) {
    const wounded = [player, ...friends].filter((p) => p.hp < p.maxHp)
      .sort((a, b) => a.hp - b.hp)[0];
    if (wounded) {
      return { type: 'skill', skill: 'qingnang', cardIds: [worst().id], targets: [wounded.seat] };
    }
  }
  if (hasSkill(player, 'jieyin') && !player.turnFlags.jieyin && player.hp < player.maxHp && hand.length >= 3) {
    const male = friends.find((p) => p.gender === 'm' && p.hp < p.maxHp);
    if (male) return { type: 'skill', skill: 'jieyin', cardIds: worstN(2), targets: [male.seat] };
  }
  if (hasSkill(player, 'fanjian') && !player.turnFlags.fanjian && hand.length >= 2 && enemies.length) {
    return { type: 'skill', skill: 'fanjian', targets: [enemies[0].seat] };
  }
  if (hasSkill(player, 'lijian') && !player.turnFlags.lijian && hand.length >= 2) {
    const males = othersFromSeat(ctx.state, player.seat).filter((p) => p.gender === 'm');
    const enemyMale = males.find((p) => predictedSide(ctx, player, p) === 'enemy');
    const otherMale = males.find((p) => p.seat !== enemyMale?.seat);
    if (enemyMale && otherMale) {
      return { type: 'skill', skill: 'lijian', cardIds: [worst().id], targets: [enemyMale.seat, otherMale.seat] };
    }
  }
  if (hasSkill(player, 'rende') && player.hp < player.maxHp && hand.length >= 2 && friends.length) {
    const target = friends.find((p) => p.hp < p.maxHp) || friends[0];
    return { type: 'skill', skill: 'rende', cardIds: worstN(2), targets: [target.seat] };
  }
  if (hasSkill(player, 'qiangxi') && (player.turnFlags.qiangxi || 0) < 2) {
    const canPay = player.hp > 1 || hand.some((c) => c.type === 'equip' && c.equipType === 'weapon');
    const t = enemies.find((e) => e.hp <= 1 && inAttackRange(state, player.seat, e.seat));
    if (canPay && t) return { type: 'skill', skill: 'qiangxi', targets: [t.seat] };
  }
  if (hasSkill(player, 'luanwu') && !player.turnFlags.luanwu) {
    // 乱武：场上其他角色≥3且敌人多于队友时引爆
    const others = othersFromSeat(ctx.state, player.seat).filter((p) => p.alive);
    const enemyN = others.filter((p) => predictedSide(ctx, player, p) === 'enemy').length;
    if (others.length >= 3 && enemyN > others.length - enemyN) {
      return { type: 'skill', skill: 'luanwu' };
    }
  }
  if (hasSkill(player, 'quhu') && !player.turnFlags.quhu && enemies.length) {
    // 驱虎：与体力大于自己的敌人拼点，手里有大点数牌时（没赢会被打1点，要求大点数或体力健康）
    const rival = enemies.find((e) => e.hp > player.hp && e.hand.length > 0);
    const big = hand.slice().sort((a, b) => b.rank - a.rank)
      .find((c) => c.sub !== 'tao' && c.sub !== 'wuxie' && c.rank >= 11);
    if (rival && big && (player.hp >= 3 || player.hp > rival.hp - 1)) {
      return { type: 'skill', skill: 'quhu', cardIds: [big.id], targets: [rival.seat] };
    }
  }
  if (hasSkill(player, 'zhiba') === false && player.faction === '吴' && !player.turnFlags.zhiba) {
    // 制霸：主公是孙策时吴角色可拼点（AI 保守：手里有大牌才拼）
    const lord = lordPlayer(ctx.state);
    if (lord && lord.general === 'sunce' && lord.alive && lord.seat !== player.seat) {
      const big = hand.slice().sort((a, b) => b.rank - a.rank)
        .find((c) => c.sub !== 'tao' && c.sub !== 'wuxie' && c.rank >= 12);
      if (big) return { type: 'skill', skill: 'zhiba', cardIds: [big.id] };
    }
  }
  if (hasSkill(player, 'huoji') && enemies.some((e) => e.hand.length > 0)) {
    // 火计：红色废牌转火攻
    const red = hand.find((c) => isRed(c) && c.sub !== 'sha' && c.sub !== 'tao' && keepValue(c) <= 4);
    const t = enemies.find((e) => e.hand.length > 0);
    if (red && t) return { type: 'skill', skill: 'huoji', cardIds: [red.id], targets: [t.seat] };
  }
  if (hasSkill(player, 'zhijian') && hand.some((c) => c.type === 'equip')) {
    // 直谏：把装备给缺该槽位的队友
    for (const c of hand.filter((x) => x.type === 'equip')) {
      const friend = friendsOf(ctx, player).find((f) => f.alive && !f.equips[c.equipType]);
      if (friend) return { type: 'skill', skill: 'zhijian', cardIds: [c.id], targets: [friend.seat] };
    }
  }
  if ((player.fields?.length || 0) > 0 && hasSkill(player, 'jixi')) {
    // 急袭：顺手牵羊偷距离1内敌人
    const t = enemies.find((e) => distanceTo(state, player.seat, e.seat) <= 1
      && (e.hand.length || Object.values(e.equips).some(Boolean)));
    if (t) return { type: 'skill', skill: 'jixi', targets: [t.seat] };
  }
  // ===== 一将成名 2011-2012 主动技 =====
  if (hasSkill(player, 'xinzhan') && hand.length > player.maxHp) {
    return { type: 'skill', skill: 'xinzhan' };
  }
  if (hasSkill(player, 'xianzhen') && player.turnFlags.xianzhen == null && enemies.length) {
    const big = hand.slice().sort((a, b) => b.rank - a.rank)
      .find((c) => c.sub !== 'tao' && c.sub !== 'wuxie' && c.rank >= 11);
    const t = enemies.find((e) => e.hand.length > 0 && e.hp > 1);
    if (big && t) return { type: 'skill', skill: 'xianzhen', cardIds: [big.id], targets: [t.seat] };
  }
  if (hasSkill(player, 'paiyi') && !player.turnFlags.paiyi && (player.quan?.length || 0) > 0) {
    const t = enemies.slice().sort((a, b) => b.hand.length - a.hand.length)[0];
    if (t) return { type: 'skill', skill: 'paiyi', targets: [t.seat] };
  }
  if (hasSkill(player, 'qice') && !player.turnFlags.qice && hand.length >= 3) {
    return { type: 'skill', skill: 'qice', cardIds: hand.map((c) => c.id) };
  }
  if (hasSkill(player, 'yicheng') && hand.length >= 2) {
    const junk = hand.slice().sort((a, b) => keepValue(a) - keepValue(b))
      .find((c) => c.sub !== 'sha' && keepValue(c) <= 4);
    const t = enemies.find((e) => inAttackRange(state, player.seat, e.seat));
    if (junk && t) return { type: 'skill', skill: 'yicheng', cardIds: [junk.id], targets: [t.seat] };
  }
  if (hasSkill(player, 'anxu') && !player.turnFlags.anxu) {
    const friends2 = friendsOf(ctx, player).filter((p) => p.alive && p.hand.length);
    const enemyMore = enemies.filter((e) => e.hand.length);
    let pair = null;
    for (const f of friends2) {
      for (const e of enemyMore) {
        if (e.hand.length > f.hand.length) pair = [f, e];
      }
    }
    if (pair) return { type: 'skill', skill: 'anxu', targets: [pair[0].seat, pair[1].seat] };
  }
  if (hand.some((c) => c.sub === 'tiesuo') && hand.length >= 4) {
    // 重铸铁索：手里多余时换牌
    const ts = hand.find((c) => c.sub === 'tiesuo');
    return { type: 'skill', skill: 'chongzhu', cardIds: [ts.id] };
  }
  if (hasSkill(player, 'guhuo') && hand.length >= 2) {
    // 蛊惑：攻击范围内有敌人且没有真杀时，用废牌声称杀
    const junk = hand.slice().sort((a, b) => keepValue(a) - keepValue(b))
      .find((c) => c.sub !== 'sha' && keepValue(c) <= 4);
    if (junk && enemies.some((e) => inAttackRange(state, player.seat, e.seat))) {
      return { type: 'skill', skill: 'guhuo', cardIds: [junk.id] };
    }
  }
  if (hasSkill(player, 'luanji') && !player.turnFlags.luanji && hand.length >= 3 && enemies.length >= 2) {
    const junk = worstN(2);
    const usesCore = junk.some((id) => keepValue(state.cardMap.get(id)) >= 6);
    if (!usesCore) return { type: 'skill', skill: 'luanji', cardIds: junk };
  }
  return null;
}

// ---------- 选将 ----------

const generalHpCache = new Map(GENERALS.map((g) => [g.id, g.hp]));

// 简单策略：体力优先，其次随机
export function aiChooseGeneral(ctx, player, options) {
  const rng = ctx.state.rng;
  if (aiLevel(ctx) === 3 && player.identity === 'lord') {
    // 主公大师选将：优先高体力与主公技/防御能力，而非统一只看体力
    const scored = options.map((id) => {
      const general = findGeneral(id);
      const hp = generalHpCache.get(id) || 3;
      const defensive = general?.skills?.some((skill) => ['zhu', 'xiangle', 'bagua', 'huashen'].includes(skill)) ? 1 : 0;
      return { id, score: hp + defensive * 0.6 + (hp >= 4 ? 0.4 : 0) };
    }).sort((a, b) => b.score - a.score);
    if (scored.length) return scored[0].id;
  }
  // 70% 选最高体力，30% 在候选中随机——保证 3 体力将（张角/于吉/小乔等）有出场机会
  const sorted = options.slice().sort((a, b) => (generalHpCache.get(b) || 3) - (generalHpCache.get(a) || 3));
  if (rng() < 0.7) return sorted[0];
  return options[Math.floor(rng() * options.length)];
}
