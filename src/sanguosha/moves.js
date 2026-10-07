// 出牌合法性：每张手牌（含技能转化）的可使用信息与目标候选，供 AI 决策与 UI 提示共用。

import { isRed, isBlack } from './cards.js';
import {
  hasSkill, aliveFromSeat, othersFromSeat, distanceTo, inAttackRange, attackRange, alivePlayers
} from './state.js';
import { targetFilter } from './skills.js';

const GLOBAL_TRICKS = new Set(['nanman', 'wanjian', 'taoyuan', 'wugu']);
const NO_TARGET_CARDS = new Set(['wuzhong', ...GLOBAL_TRICKS, 'shandian']);
const DISTANCE_ONE = new Set(['shunshou']);

// 一名角色对某张牌的使用信息
// {ok, reason, targets(候选座位), min, max, victims?} （借刀 max=2：先持械者后受害者）
export function cardUseInfo(ctx,player,card,asName=null) {
  if(!asName&&hasSkill(player,'shizhi')&&player.hp===1&&card.sub==='shan')asName='杀';
  const type=asName?(['杀','闪','桃','酒'].includes(asName)?'basic':['乐不思蜀','兵粮寸断','闪电'].includes(asName)?'delay':'trick'):card.type;
  const blocked=reason=>({ok:false,reason,targets:[],min:0,max:0});
  if(ctx.state.activePhase==='play'&&player.turnFlags.sidiColors?.includes(isRed(card)?'red':'black'))return blocked('司敌：本阶段不能使用此颜色的牌');
  if(player.turnFlags.qiaoshuo==='lose'&&['trick','delay'].includes(type))return blocked('巧说：拼点未赢，本回合不能使用锦囊');
  const effective={...card,type};
  const info=baseCardUseInfo(ctx,player,effective,asName);
  const globalTrick = GLOBAL_TRICKS.has(asName ? subOfName(asName) : card.sub);
  if(player.turnFlags.zhuikong && globalTrick)return blocked('惴恐：不能指定其他角色');
  if(player.turnFlags.zishou && globalTrick)return blocked('自守：本回合不能对其他角色使用牌');
  if(player.turnFlags.zhuikong){info.targets=info.targets.filter(s=>s===player.seat);if(info.min>info.targets.length)info.ok=false;}
  if(player.turnFlags.qiaoshuo==='win'&&['basic','trick'].includes(type)&&info.ok){
    const name=asName||card.name;const add=othersFromSeat(ctx.state,player.seat).filter(t=>!targetFilter(ctx,player,name,t)&&!info.targets.includes(t.seat));
    if(['sha','juedou','huogong','chai','shunshou','tiesuo'].includes(asName?subOfName(asName):card.sub)){info.targets.push(...add.filter(t=>!['chai','shunshou','huogong'].includes(card.sub)||hasAnyCard(t)).map(t=>t.seat));info.max=Math.min(info.max+1,info.targets.length);info.min=Math.max(0,info.min-1);}
  }
  return info;
}
function baseCardUseInfo(ctx, player, card, asName = null) {
  const { state } = ctx;
  const name = asName || card.name;
  const sub = asName ? subOfName(asName) : card.sub;
  // 帷幕：黑色锦囊对贾诩无效；无言：普通锦囊不能指定徐庶，徐庶也不能指定他人
  const wuyanUser = hasSkill(player, 'wuyan');
  const qimuBlocks = (t) => isBlack(card) && (card.type === 'trick' || card.type === 'delay') && hasSkill(t, 'weimu');
  const wuyanBlocks = (t) => (card.type === 'trick' || card.type === 'delay') && hasSkill(t, 'wuyan');

  if (sub === 'tao') {
    if (player.hp >= player.maxHp) return { ok: false, reason: '体力已满', targets: [], min: 0, max: 0 };
    return { ok: true, targets: [], min: 0, max: 0 };
  }
  if (sub === 'wuxie') return { ok: false, reason: '无懈可击只能在锦囊结算时打出', targets: [], min: 0, max: 0 };
  if (sub === 'jiu') {
    if (hasSkill(player, 'jinjiu')) return { ok: false, reason: '禁酒：你的酒均视为杀', targets: [], min: 0, max: 0 };
    if (player.turnFlags.jiuUsed) return { ok: false, reason: '本回合已使用过酒', targets: [], min: 0, max: 0 };
    return { ok: true, targets: [], min: 0, max: 0 };
  }

  if (NO_TARGET_CARDS.has(sub)) {
    if (sub === 'shandian' && player.judgement.some((c) => c.sub === 'shandian')) {
      return { ok: false, reason: '判定区已有闪电', targets: [], min: 0, max: 0 };
    }
    if (sub === 'shandian' && isBlack(card) && hasSkill(player, 'weimu')) {
      return { ok: false, reason: '帷幕：黑色锦囊对你无效', targets: [], min: 0, max: 0 };
    }
    if (GLOBAL_TRICKS.has(sub) && wuyanUser) {
      return { ok: false, reason: '无言：锦囊不能指定其他角色', targets: [], min: 0, max: 0 };
    }
    return { ok: true, targets: [], min: 0, max: 0 };
  }

  if (card.type === 'equip' && !asName) {
    const slot = equipSlotOf(card);
    const cur = player.equips[slot];
    if (cur && cur.sub === card.sub) return { ok: false, reason: '已装备同类', targets: [], min: 0, max: 0 };
    return { ok: true, targets: [], min: 0, max: 0 };
  }

  let candidates = othersFromSeat(state, player.seat)
    .filter((t) => !qimuBlocks(t) && !wuyanBlocks(t));
  if (wuyanUser && (card.type === 'trick' || card.type === 'delay')) candidates = [];
  // 自守：本回合不能对其他角色使用牌
  if (player.turnFlags.zishou) candidates = [];

  if (sub === 'sha') {
    if (player.turnFlags.noSha) {
      return { ok: false, reason: '拼点没赢：本回合不能使用杀', targets: [], min: 0, max: 0 };
    }
    if (player.turnFlags.jiangchiMore) {
      return { ok: false, reason: '将驰：本回合不能使用杀', targets: [], min: 0, max: 0 };
    }
    // 方天画戟：手牌仅剩 1 张（即这张杀）时至多 3 个目标
    const fangtian = player.equips.weapon?.sub === 'fangtian' && player.hand.length === 1;
    const xz = player.turnFlags.xianzhen; // 陷阵赢：对该角色无视距离、次数无限
    const rangeFree = player.turnFlags.tianyiWin || player.turnFlags.gongqiFree
      || (card?.type === 'equip' && hasSkill(player, 'gongqi')); // 天义/弓骑：攻击范围无限（弓骑装备当杀本身即无距离）
    const targets = candidates.filter((t) => {
      if (targetFilter(ctx, player, '杀', t)) return false;
      return rangeFree || (xz != null && t.seat === xz) || inAttackRange(state, player.seat, t.seat);
    }).map((t) => t.seat);
    if (!targets.length) return { ok: false, reason: '攻击范围内无合法目标', targets: [], min: 0, max: 0 };
    const benxi=hasSkill(player,'benxi')&&state.turnSeat===player.seat&&othersFromSeat(state,player.seat).every(t=>distanceTo(state,player.seat,t.seat)===1);
    const max = benxi ? Math.min(2,targets.length) : fangtian ? Math.min(3, targets.length) : (player.turnFlags.tianyiWin ? Math.min(2, targets.length) : 1);
    const usedSha = player.turnFlags.shaUsed || 0;
    const limit = 1 + (player.turnFlags.tianyiWin ? 1 : 0) + (player.turnFlags.mingjian||0); // 天义赢：可多使用一张杀
    const unlimited = hasSkill(player, 'paoxiao') || player.equips.weapon?.sub === 'gongnu'
      || (xz != null && targets.length === 1 && targets[0] === xz);
    if (!unlimited && usedSha >= limit) return { ok: false, reason: '本回合使用杀次数已用尽', targets: [], min: 0, max: 0 };
    return { ok: true, targets, min: 1, max };
  }

  if (sub === 'juedou') {
    const targets = candidates.filter((t) => !targetFilter(ctx, player, '决斗', t)).map((t) => t.seat);
    if (!targets.length) return { ok: false, reason: '无合法目标', targets: [], min: 0, max: 0 };
    return { ok: true, targets, min: 1, max: 1 };
  }

  if (sub === 'chai') {
    const targets = candidates.filter((t) => {
      if (targetFilter(ctx, player, '过河拆桥', t)) return false;
      return hasAnyCard(t);
    }).map((t) => t.seat);
    if (!targets.length) return { ok: false, reason: '无人有牌可拆', targets: [], min: 0, max: 0 };
    return { ok: true, targets, min: 1, max: 1 };
  }

  if (sub === 'shunshou') {
    const noLimit = hasSkill(player, 'qicai');
    const targets = candidates.filter((t) => {
      if (targetFilter(ctx, player, '顺手牵羊', t)) return false;
      if (!hasAnyCard(t)) return false;
      return noLimit || distanceTo(state, player.seat, t.seat) <= 1;
    }).map((t) => t.seat);
    if (!targets.length) return { ok: false, reason: '距离 1 内无人有牌', targets: [], min: 0, max: 0 };
    return { ok: true, targets, min: 1, max: 1 };
  }

  if (sub === 'lebusishu') {
    const targets = candidates.filter((t) => !targetFilter(ctx, player, '乐不思蜀', t)).map((t) => t.seat);
    if (!targets.length) return { ok: false, reason: '无合法目标', targets: [], min: 0, max: 0 };
    return { ok: true, targets, min: 1, max: 1 };
  }

  if (sub === 'huogong') {
    const targets = candidates.filter((t) => t.hand.length > 0).map((t) => t.seat);
    if (!targets.length) return { ok: false, reason: '无人有手牌可展示', targets: [], min: 0, max: 0 };
    return { ok: true, targets, min: 1, max: 1 };
  }
  if (sub === 'tiesuo') {
    if (!candidates.length) return { ok: false, reason: '无合法目标', targets: [], min: 0, max: 0 };
    return { ok: true, targets: candidates.map((t) => t.seat), min: 1, max: 2 };
  }
  if (sub === 'bingliang') {
    // 普通兵粮寸断距离1；徐晃断粮转换后距离2
    const dist = asName && hasSkill(player, 'duanliang') ? 2 : 1;
    const targets = candidates.filter((t) => !t.judgement.some((c) => c.sub === 'bingliang')
      && distanceTo(state, player.seat, t.seat) <= dist
      && !targetFilter(ctx, player, '兵粮寸断', t)).map((t) => t.seat);
    if (!targets.length) return { ok: false, reason: '距离内无合法目标', targets: [], min: 0, max: 0 };
    return { ok: true, targets, min: 1, max: 1 };
  }

  if (sub === 'jiedao') {
    const holders = candidates.filter((t) => t.equips.weapon && t.hand.length >= 0).map((t) => t.seat);
    if (!holders.length) return { ok: false, reason: '无人装备武器', targets: [], min: 0, max: 0 };
    const victims = {};
    for (const seat of holders) {
      victims[seat] = othersFromSeat(state, seat)
        .filter((t) => inAttackRange(state, seat, t.seat) && t.seat !== player.seat)
        .map((t) => t.seat);
    }
    return { ok: true, targets: holders, min: 1, max: 2, victims };
  }

  return { ok: false, reason: '无法使用', targets: [], min: 0, max: 0 };
}

export function subOfName(name) {
  return {
    '杀': 'sha', '闪': 'shan', '桃': 'tao', '无中生有': 'wuzhong', '过河拆桥': 'chai',
    '顺手牵羊': 'shunshou', '决斗': 'juedou', '借刀杀人': 'jiedao', '无懈可击': 'wuxie',
    '南蛮入侵': 'nanman', '万箭齐发': 'wanjian', '桃园结义': 'taoyuan', '五谷丰登': 'wugu',
    '乐不思蜀': 'lebusishu', '闪电': 'shandian',
    '酒': 'jiu', '火攻': 'huogong', '铁索连环': 'tiesuo', '兵粮寸断': 'bingliang'
  }[name] || name;
}

export function equipSlotOf(card) {
  return card.equipType; // weapon | armor | horsePlus | horseMinus
}

function hasAnyCard(p) {
  return p.hand.length > 0 || Object.values(p.equips).some(Boolean) || p.judgement.length > 0;
}

// 手牌提示（UI 用）：每张牌可否使用及原因
export function handHints(ctx, player) {
  const hints = new Map();
  for (const card of player.hand) {
    hints.set(card.id, cardUseInfo(ctx, player, card, null));
  }
  return hints;
}

// 主动技能的目标候选
export function skillUseInfo(ctx, player, skill) {
  const { state } = ctx;
  const others = othersFromSeat(state, player.seat);
  switch (skill) {
    case 'rende':
      return { targets: others.map((t) => t.seat), min: 1, max: 1, cards: 'any' };
    case 'qingnang':
      return { targets: woundedSeats(state, player.seat), min: 1, max: 1, cards: 1 };
    case 'jieyin': {
      const males = others.filter((t) => t.gender === 'm' && t.hp < t.maxHp).map((t) => t.seat);
      return { targets: males, min: 1, max: 1, cards: 2 };
    }
    case 'fanjian':
      return { targets: others.map((t) => t.seat), min: 1, max: 1, cards: 0 };
    case 'tiaoxin': {
      const ts = others.filter((t) => inAttackRange(state, t.seat, player.seat)).map((t) => t.seat);
      return { targets: ts, min: 1, max: 1, cards: 0 };
    }
    case 'luanji':
      return { targets: [], min: 0, max: 0, cards: 2 };
    case 'qiangxi': {
      const ts = others.filter((t) => inAttackRange(state, player.seat, t.seat)).map((t) => t.seat);
      return { targets: ts, min: 1, max: 1, cards: 0 };
    }
    case 'tianyi': {
      // 天义：拼点对手需要有手牌
      const ts = others.filter((t) => t.hand.length > 0).map((t) => t.seat);
      return { targets: ts, min: 1, max: 1, cards: 1 };
    }
    case 'luanwu':
      return { targets: [], min: 0, max: 0, cards: 0 };
    case 'guhuo':
      // 蛊惑：先选 1 张扣置手牌，声称与目标在结算时询问
      return { targets: [], min: 0, max: 0, cards: 1 };
    case 'chongzhu':
      return { targets: [], min: 0, max: 0, cards: 1 };
    case 'zhiba':
      return { targets: [], min: 0, max: 0, cards: 1 };
    case 'quhu': {
      // 驱虎：只能与体力值大于自己的角色拼点
      const ts = others.filter((t) => t.hp > player.hp && t.hand.length > 0).map((t) => t.seat);
      return { targets: ts, min: 1, max: 1, cards: 1 };
    }
    case 'dimeng':
      return { targets: others.map((t) => t.seat), min: 2, max: 2, cards: 1 };
    case 'zhijian': {
      const ts = others.map((t) => t.seat);
      return { targets: ts, min: 1, max: 1, cards: 1 };
    }
    case 'jixi': {
      // 急袭：田当顺手牵羊，距离1（屯田已减距离）
      const ts = others.filter((t) => distanceTo(state, player.seat, t.seat) <= 1 && hasAnyCard(t)).map((t) => t.seat);
      return { targets: ts, min: 1, max: 1, cards: 0 };
    }
    case 'xinzhan':
      return { targets: [], min: 0, max: 0, cards: 0 };
    case 'yicheng': {
      const ts = others.filter((t) => inAttackRange(state, player.seat, t.seat)).map((t) => t.seat);
      return { targets: ts, min: 1, max: 1, cards: 1 };
    }
    case 'mingce': {
      const ts = others.map((t) => t.seat);
      return { targets: ts, min: 1, max: 1, cards: 1 };
    }
    case 'ganlu': {
      // 两名装备区牌数之差不超过自己装备区牌数的角色
      const mine = Object.values(player.equips).filter(Boolean).length;
      const eq = (p) => Object.values(p.equips).filter(Boolean).length;
      const ts = others.filter((t) => t.alive).map((t) => t.seat);
      return { targets: ts, min: 2, max: 2, cards: 0, note: `装备牌数之差需≤${mine}` };
    }
    case 'xianzhen': {
      const ts = others.filter((t) => t.hand.length > 0).map((t) => t.seat);
      return { targets: ts, min: 1, max: 1, cards: 1 };
    }
    case 'qice':
      return { targets: [], min: 0, max: 0, cards: 'any' };
    case 'paiyi':
      return { targets: alivePlayers(state).map((p) => p.seat).filter((x) => x !== player.seat).concat([player.seat]), min: 1, max: 1, cards: 0 };
    case 'anxu':
      return { targets: others.map((t) => t.seat), min: 2, max: 2, cards: 0 };
    case 'jiefan':
      return { targets: alivePlayers(state).map((p) => p.seat), min: 1, max: 1, cards: 0 };
    case 'lijian': {
      const males = others.filter((t) => t.gender === 'm').map((t) => t.seat);
      return { targets: males, min: 2, max: 2, cards: 1, note: '先选决斗使用者，再选目标' };
    }
    case 'zhiheng':
      return { targets: [], min: 0, max: 0, cards: 'any' };
    case 'kurou':
      return { targets: [], min: 0, max: 0, cards: 0 };
    case 'wusheng':
    case 'longdan':
      return { targets: shaTargets(ctx, player), min: 1, max: fangtianMax(player), cards: 1, as: '杀' };
    case 'qixi':
      return { targets: chaiTargets(ctx, player), min: 1, max: 1, cards: 1, as: '过河拆桥' };
    case 'guose':
      return { targets: leTargets(ctx, player), min: 1, max: 1, cards: 1, as: '乐不思蜀' };
    case 'huoji': {
      const t = othersFromSeat(state, player.seat).filter((x) => x.hand.length > 0 && !targetFilter(ctx, player, '火攻', x)).map((x) => x.seat);
      return { targets: t, min: 1, max: 1, cards: 1, as: '火攻' };
    }
    case 'lianhuan': {
      const t = othersFromSeat(state, player.seat).filter((x) => !targetFilter(ctx, player, '铁索连环', x)).map((x) => x.seat);
      return { targets: t, min: 1, max: 2, cards: 1, as: '铁索连环' };
    }
    case 'duanliang': {
      const t = othersFromSeat(state, player.seat).filter((x) => !x.judgement.some((c) => c.sub === 'bingliang')
        && distanceTo(state, player.seat, x.seat) <= 2
        && !targetFilter(ctx, player, '兵粮寸断', x)).map((x) => x.seat);
      return { targets: t, min: 1, max: 1, cards: 1, as: '兵粮寸断' };
    }
    case 'jiuchi':
      return { targets: [], min: 0, max: 0, cards: 1, as: '酒' };
    case 'jinjiu': {
      const t = shaTargets(ctx, player);
      return { targets: t, min: 1, max: 1, cards: 1, as: '杀' };
    }
    case 'gongqi': {
      // 弓骑：装备牌当杀，无距离限制
      const t = othersFromSeat(state, player.seat).filter((x) => !targetFilter(ctx, player, '杀', x)).map((x) => x.seat);
      return { targets: t, min: 1, max: 1, cards: 1, as: '杀' };
    }
    case 'shuangxiong': {
      const t = othersFromSeat(state, player.seat).filter((x) => !targetFilter(ctx, player, '决斗', x)).map((x) => x.seat);
      return { targets: t, min: 1, max: 1, cards: 1, as: '决斗' };
    }
    default:
      return { targets: [], min: 0, max: 0, cards: 0 };
  }
}

function shaTargets(ctx, player) {
  return othersFromSeat(ctx.state, player.seat)
    .filter((t) => !targetFilter(ctx, player, '杀', t) && inAttackRange(ctx.state, player.seat, t.seat))
    .map((t) => t.seat);
}
function chaiTargets(ctx, player) {
  return othersFromSeat(ctx.state, player.seat)
    .filter((t) => !targetFilter(ctx, player, '过河拆桥', t) && hasAnyCard(t))
    .map((t) => t.seat);
}
function leTargets(ctx, player) {
  return othersFromSeat(ctx.state, player.seat)
    .filter((t) => !targetFilter(ctx, player, '乐不思蜀', t))
    .map((t) => t.seat);
}
function fangtianMax(player) {
  return player.equips.weapon?.sub === 'fangtian' && player.hand.length === 1 ? 3 : 1;
}
function woundedSeats(state, exceptSeat) {
  return aliveFromSeat(state, exceptSeat).filter((p) => p.hp < p.maxHp).map((p) => p.seat);
}
