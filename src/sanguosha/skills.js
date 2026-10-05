// 技能层：响应转化（武圣/龙胆/倾国/急救/丈八/激将/护驾）、主动技能流程、事件钩子。
// 本文件不 import events.js（避免循环依赖），运行时能力全部通过 ctx 提供。

import { isRed, isBlack, cardLabel } from './cards.js';
import { hasSkill, aliveFromSeat, othersFromSeat, distanceTo, lordPlayer } from './state.js';
import { officialActive } from './official-skills.js';
import { findGeneral } from './generals.js';

// 事件钩子：按座次（从当前回合角色起）遍历存活角色的技能
export async function fireSkillHooks(ctx, event, payload) {
  const { state } = ctx;
  for (const p of aliveFromSeat(state, state.turnSeat ?? 0)) {
    if (!p.alive) continue;
    const skills = p.general ? [...findGeneral(p.general).skills, ...(p.awakenedSkills || []), ...(p.huashenActive ? [p.huashenActive.skillId] : [])] : [];
    for (const skillId of skills) {
      const def = SKILL_DEFS[skillId];
      if (hasSkill(p, skillId) && def && typeof def[event] === 'function') {
        await def[event](ctx, { ...payload, player: p });
      }
    }
  }
}

// 连营：失去手牌后若手牌为空，摸 1（每回合一次）。actions.js 在关键弃牌点调用。
export async function checkLianying(ctx, player) {
  if (!player.alive || !hasSkill(player, 'lianying')) return;
  if (player.hand.length > 0) return;
  ctx.log(`${ctx.playerName(player)} 发动【连营】摸 1 张牌`, 'skill');
  ctx.draw(player, 1, { silent: true });
}

// 目标合法性过滤：返回 null 表示合法，否则为不可选原因
const ZHICHI_BLOCKED = new Set(['杀', '决斗', '过河拆桥', '顺手牵羊', '借刀杀人', '南蛮入侵', '万箭齐发', '火攻', '铁索连环', '无中生有', '桃园结义']);

export function targetFilter(ctx, user, cardName, target) {
  if (!target.alive) return '已阵亡';
  // 智迟：回合外受到伤害后，本回合杀和普通锦囊对陈宫无效
  if (target.turnFlags?.zhichi && ZHICHI_BLOCKED.has(cardName)) return '智迟';
  if ((cardName === '杀' || cardName === '决斗') && target.hand.length === 0 && hasSkill(target, 'kongcheng')) {
    return '空城';
  }
  if ((cardName === '顺手牵羊' || cardName === '乐不思蜀') && hasSkill(target, 'qianxun')) {
    return '谦逊';
  }
  if (cardName === '乐不思蜀' && target.judgement.some((c) => c.sub === 'lebusishu')) return '已有乐不思蜀';
  if (cardName === '闪电' && target.judgement.some((c) => c.sub === 'shandian')) return '已有闪电';
  return null;
}

// ---------- 响应选项枚举（人机共用） ----------

export function convertOptions(ctx, player, need, opts = {}) {
  const out = [];
  const hand = player.hand;
  const push = (cardIds, as, via = null, extra = {}) => out.push({ cardIds, as, via, ...extra });

  if (need === 'sha') {
    hand.filter((c) => c.sub === 'sha' || (hasSkill(player,'shizhi') && player.hp===1 && c.sub==='shan')).forEach((c) => push([c.id], '杀'));
    if (hasSkill(player, 'longdan')) {
      hand.filter((c) => c.sub === 'shan' && !(hasSkill(player,'shizhi') && player.hp===1)).forEach((c) => push([c.id], '杀', '龙胆'));
    }
    if (hasSkill(player, 'wusheng')) {
      hand.filter((c) => isRed(c) && c.sub !== 'sha').forEach((c) => push([c.id], '杀', '武圣'));
    }
    if (player.equips.weapon?.sub === 'zhangba' && hand.length >= 2) {
      out.push({ special: 'zhangba', as: '杀', via: '丈八蛇矛', cardIds: [] });
    }
    if (hasSkill(player, 'jijiang') && othersFromSeat(ctx.state, player.seat).some((p) => p.faction === '蜀')) {
      out.push({ special: 'jijiang', as: '杀', via: '激将', cardIds: [] });
    }
    if (hasSkill(player, 'jinjiu')) {
      hand.filter((c) => c.sub === 'jiu').forEach((c) => push([c.id], '杀', '禁酒'));
    }
    if (hasSkill(player, 'gongqi')) {
      hand.filter((c) => c.type === 'equip').forEach((c) => push([c.id], '杀', '弓骑'));
    }
  } else if (need === 'shan') {
    hand.filter((c) => c.sub === 'shan' && !(hasSkill(player,'shizhi') && player.hp===1)).forEach((c) => push([c.id], '闪'));
    if (hasSkill(player, 'longdan')) {
      hand.filter((c) => c.sub === 'sha' || (hasSkill(player,'shizhi') && player.hp===1 && c.sub==='shan')).forEach((c) => push([c.id], '闪', '龙胆'));
    }
    if (hasSkill(player, 'qingguo')) {
      hand.filter((c) => isBlack(c)).forEach((c) => push([c.id], '闪', '倾国'));
    }
    if (hasSkill(player, 'hujia') && othersFromSeat(ctx.state, player.seat).some((p) => p.faction === '魏')) {
      out.push({ special: 'hujia', as: '闪', via: '护驾', cardIds: [] });
    }
  } else if (need === 'tao') {
    hand.filter((c) => c.sub === 'tao').forEach((c) => push([c.id], '桃'));
    // 急救：回合外红色牌当桃
    if (hasSkill(player, 'jijiu') && ctx.state.turnSeat !== player.seat) {
      hand.filter((c) => isRed(c) && c.sub !== 'tao').forEach((c) => push([c.id], '桃', '急救'));
    }
  }
  if (need === 'shan' && hasSkill(player,'shifei')) out.push({special:'shifei',as:'闪',cardIds:[]});
  if (need === 'sha' && hasSkill(player,'qinwang') && player.identity==='lord' && (hand.length || Object.values(player.equips).some(Boolean))) out.push({special:'qinwang',as:'杀',cardIds:[]});
  if (hasSkill(player,'huomo') && need!=='sha' && !(player.turnFlags.huomoUsed||[]).includes(need)) for(const c of [...hand,...Object.values(player.equips).filter(Boolean)].filter(c=>isBlack(c)&&c.type!=='basic')) out.push({special:'huomo',costId:c.id,as:need==='shan'?'闪':'桃',cardIds:[]});
  if(ctx.state.activePhase==='play' && ctx.state.turnSeat===player.seat && player.turnFlags.sidiColors?.length) return out.filter(o=>!(o.cardIds||[]).some(id=>hand.some(c=>c.id===id&&player.turnFlags.sidiColors.includes(isRed(c)?'red':'black'))));
  // 蛊惑：于吉可扣置任意手牌当作需要打出/使用的牌（结算前可被质疑）
  if (hasSkill(player, 'guhuo') && hand.length > 0) {
    const needName = need === 'sha' ? '杀' : need === 'shan' ? '闪' : need === 'tao' ? '桃' : null;
    if (needName) hand.forEach((c) => push([c.id], needName, '蛊惑'));
  }
  return out;
}

// ---------- 出牌阶段主动技能 ----------

// 返回可用主动技能按钮列表：{skill, label, mode}
export function activeSkills(ctx, player) {
  const list = officialActive(ctx, player);
  const tf = player.turnFlags;
  const hand = player.hand;
  if (hasSkill(player, 'zhiheng') && !tf.zhiheng && hand.length > 0) {
    list.push({ skill: 'zhiheng', label: '制衡', mode: 'zhiheng' });
  }
  if (hasSkill(player, 'kurou') && !tf.kurou && player.hp > 0) {
    list.push({ skill: 'kurou', label: '苦肉', mode: 'kurou' });
  }
  if (hasSkill(player, 'rende') && hand.length > 0) {
    list.push({ skill: 'rende', label: '仁德', mode: 'rende' });
  }
  if (hasSkill(player, 'qingnang') && !tf.qingnang && hand.length > 0) {
    list.push({ skill: 'qingnang', label: '青囊', mode: 'qingnang' });
  }
  if (hasSkill(player, 'jieyin') && !tf.jieyin && hand.length >= 2) {
    list.push({ skill: 'jieyin', label: '结姻', mode: 'jieyin' });
  }
  if (hasSkill(player, 'fanjian') && !tf.fanjian && hand.length > 0) {
    list.push({ skill: 'fanjian', label: '反间', mode: 'fanjian' });
  }
  if (hasSkill(player, 'lijian') && !tf.lijian && hand.length > 0) {
    list.push({ skill: 'lijian', label: '离间', mode: 'lijian' });
  }
  if (hasSkill(player, 'tiaoxin') && !tf.tiaoxin) {
    list.push({ skill: 'tiaoxin', label: '挑衅', mode: 'tiaoxin' });
  }
  if (hasSkill(player,'luanji')&&hand.some(c=>hand.filter(x=>x.suit===c.suit).length>=2)) {
    list.push({ skill: 'luanji', label: '乱击', mode: 'luanji' });
  }
  if (hasSkill(player, 'qiangxi') && (tf.qiangxi||0)<1) {
    list.push({ skill: 'qiangxi', label: '强袭', mode: 'qiangxi' });
  }
  if (hasSkill(player, 'tianyi') && !tf.tianyi && hand.length > 0) {
    list.push({ skill: 'tianyi', label: '天义（拼点）', mode: 'tianyi' });
  }
  if (hasSkill(player,'luanwu')&&!player.limitFlags.luanwu) {
    list.push({ skill: 'luanwu', label: '乱武（限定技）', mode: 'luanwu' });
  }
  if (hasSkill(player, 'guhuo') && hand.length > 0) {
    list.push({ skill: 'guhuo', label: '蛊惑', mode: 'guhuo' });
  }
  // 重铸铁索（任何人持有铁索连环；庞统连环可用梅花手牌）
  if (hand.some((c) => c.sub === 'tiesuo' || (c.suit === '♣' && hasSkill(player, 'lianhuan')))) {
    list.push({ skill: 'chongzhu', label: '重铸（铁索/梅花）', mode: 'chongzhu' });
  }
  // 制霸（主公技）：其他吴角色与主公孙策拼点
  const lordP = lordPlayer(ctx.state);
  if (lordP && lordP.general === 'sunce' && lordP.alive && lordP.seat !== player.seat
    && player.faction === '吴' && !tf.zhiba) {
    list.push({ skill: 'zhiba', label: '制霸（与主公拼点）', mode: 'zhiba' });
  }
  if (hasSkill(player, 'quhu') && !tf.quhu && hand.length > 0) {
    list.push({ skill: 'quhu', label: '驱虎（拼点）', mode: 'quhu' });
  }
  if (hasSkill(player, 'dimeng') && !tf.dimeng && hand.length > 0) {
    list.push({ skill: 'dimeng', label: '缔盟', mode: 'dimeng' });
  }
  if (hasSkill(player, 'zhijian') && hand.some((c) => c.type === 'equip')) {
    list.push({ skill: 'zhijian', label: '直谏', mode: 'zhijian' });
  }
  if (hasSkill(player, 'jixi') && (player.fields?.length || 0) > 0) {
    list.push({ skill: 'jixi', label: '急袭（田当顺手）', mode: 'jixi' });
  }
  // ===== 一将成名 2011-2012 主动技 =====
  if (hasSkill(player, 'xinzhan') && hand.length > player.maxHp) {
    list.push({ skill: 'xinzhan', label: '心战', mode: 'xinzhan' });
  }
  if (hasSkill(player, 'yicheng') && hand.length > 0) {
    list.push({ skill: 'yicheng', label: '疑城（视为杀）', mode: 'yicheng' });
  }
  if (hasSkill(player, 'mingce') && !tf.mingce && hand.some((c) => c.type === 'equip' || c.sub === 'sha')) {
    list.push({ skill: 'mingce', label: '明策', mode: 'mingce' });
  }
  if (hasSkill(player, 'ganlu') && !tf.ganlu) {
    list.push({ skill: 'ganlu', label: '甘露（换装备）', mode: 'ganlu' });
  }
  if (hasSkill(player, 'xianzhen') && !tf.xianzhen && hand.length > 0) {
    list.push({ skill: 'xianzhen', label: '陷阵（拼点）', mode: 'xianzhen' });
  }
  if (hasSkill(player, 'qice') && !tf.qice && hand.length > 0) {
    list.push({ skill: 'qice', label: '奇策（所有手牌当锦囊）', mode: 'qice' });
  }
  if (hasSkill(player, 'paiyi') && (player.quan?.length || 0) > 0) {
    list.push({ skill: 'paiyi', label: '排异（移权）', mode: 'paiyi' });
  }
  if (hasSkill(player, 'anxu') && !tf.anxu) {
    list.push({ skill: 'anxu', label: '安恤', mode: 'anxu' });
  }
  if (hasSkill(player, 'jiefan') && !player.limitFlags?.jiefan) {
    list.push({ skill: 'jiefan', label: '解烦（限定技）', mode: 'jiefan' });
  }
  // 牌转化类（选牌 + 目标）
  if (hasSkill(player, 'wusheng')) list.push({ skill: 'wusheng', label: '武圣→杀', mode: 'convert', as: '杀', filter: (c) => isRed(c) });
  if (hasSkill(player, 'longdan')) list.push({ skill: 'longdan', label: '龙胆→杀', mode: 'convert', as: '杀', filter: (c) => c.sub === 'shan' });
  if (hasSkill(player, 'qixi')) list.push({ skill: 'qixi', label: '奇袭→拆', mode: 'convert', as: '过河拆桥', filter: (c) => isBlack(c) });
  if (hasSkill(player, 'guose')) list.push({ skill: 'guose', label:'国色→乐',mode:'convert',as:'乐不思蜀',filter:c=>c.suit==='♦' });
  if (hasSkill(player, 'huoji')) list.push({ skill: 'huoji', label: '火计→火攻', mode: 'convert', as: '火攻', filter: (c) => isRed(c) });
  if (hasSkill(player, 'lianhuan')) list.push({ skill: 'lianhuan', label: '连环→铁索', mode: 'convert', as: '铁索连环', filter: (c) => c.suit === '♣' });
  if (hasSkill(player, 'duanliang')) list.push({ skill: 'duanliang', label: '断粮→兵粮', mode: 'convert', as: '兵粮寸断', filter: (c) => isBlack(c) && (c.type === 'basic' || c.type === 'equip') });
  if (hasSkill(player, 'jiuchi')) list.push({ skill: 'jiuchi', label: '酒池→酒', mode: 'convert', as: '酒', filter: (c) => c.suit === '♠' });
  if (hasSkill(player, 'jinjiu')) list.push({ skill: 'jinjiu', label: '禁酒→杀', mode: 'convert', as: '杀', filter: (c) => c.sub === 'jiu' });
  if (hasSkill(player, 'gongqi')) list.push({ skill: 'gongqi', label: '弓骑→杀（无距离）', mode: 'convert', as: '杀', filter: (c) => c.type === 'equip' });
  if (hasSkill(player, 'shuangxiong') && tf.shuangxiong) {
    const wantRed=tf.shuangxiong!=='red';
    list.push({ skill: 'shuangxiong', label: `双雄→决斗（${wantRed ? '红' : '黑'}）`, mode: 'convert', as: '决斗', filter: (c) => isRed(c) === wantRed });
  }
  return list;
}

// 事件钩子注册表（由 fireSkillHooks 按座次触发）
// 注意：fireSkillHooks 会把 payload.player 覆写为技能持有者，
// 因此钩子必须校验 player 是否就是事件当事人（user/owner），否则会替别人触发技能。
export const SKILL_DEFS = {
  // 枭姬：孙尚香失去自己装备区的牌时摸 2
  xiaoji: {
    async loseEquip(ctx, { owner, player }) {
      if (!owner || !player || owner.seat !== player.seat) return;
      ctx.log(`${ctx.playerName(player)} 发动【枭姬】摸 2 张牌`, 'skill');
      ctx.draw(player, 2, { silent: true });
    }
  },
  // 集智：黄月英自己使用非延时锦囊时摸 1
  jizhi: {
    async afterTrick(ctx, { user, player }) {
      if (!user || !player || user.seat !== player.seat) return;
      ctx.log(`${ctx.playerName(player)} 发动【集智】摸 1 张牌`, 'skill');
      ctx.draw(player, 1, { silent: true });
    }
  },
  // 旋风：凌统失去装备区的牌后，可对距离1以内的一名角色造成1点伤害
  xuanfeng: {
    async loseEquip(ctx, { owner, player }) {
      if (!owner || !player || owner.seat !== player.seat || !player.alive) return;
      if (ctx.state.phase === 'gameOver') return;
      const candidates = othersFromSeat(ctx.state, player.seat)
        .filter((t) => distanceTo(ctx.state, player.seat, t.seat) <= 1);
      if (!candidates.length) return;
      const want = await ctx.ask(player, {
        kind: 'choice', tag: 'xuanfeng', quick: !player.isHuman,
        options: [{ value: 'yes', label: '发动旋风' }, { value: 'no', label: '不发动' }],
        prompt: '【旋风】对距离1以内的一名角色造成1点伤害？'
      });
      if (want !== 'yes') return;
      const ans = await ctx.ask(player, { kind: 'targets', candidates: candidates.map((t) => t.seat), min: 1, max: 1, prompt: '【旋风】请选择目标' });
      const seats = Array.isArray(ans) ? ans : [];
      const target = seats.length ? ctx.state.players[seats[0]] : null;
      if (target && target.alive) {
        ctx.log(`${ctx.playerName(player)} 发动【旋风】`, 'skill');
        await ctx.dealDamage(player, target, 1, {});
      }
    }
  },

};

// ---------- 阶段类技能流程（actions.js 调用） ----------

// 观星：重排牌堆顶 X 张。answer = {top:[ids...], bottom:[ids...]}
export async function guanxingFlow(ctx, player) {
  const { state } = ctx;
  const count = Math.min(5, aliveFromSeat(state, player.seat).length);
  const cards = state.drawPile.splice(state.drawPile.length - count, count);
  ctx.log(`${ctx.playerName(player)} 发动【观星】，观看牌堆顶 ${count} 张牌`, 'skill');
  const ans = await ctx.ask(player, {
    kind: 'guanxing',
    slow: true,
    cards,
    prompt: '【观星】请排列牌堆（上：先摸到的牌）'
  });
  const top = (ans?.top || []).map((id) => cards.find((c) => c.id === id)).filter(Boolean);
  const bottom = (ans?.bottom || []).map((id) => cards.find((c) => c.id === id)).filter(Boolean);
  const rest = cards.filter((c) => !top.includes(c) && !bottom.includes(c));
  // drawPile 末尾是“顶”：top 顺序即摸牌顺序，需倒序压回（首个摸到的最后压入）
  for (const c of [...bottom.slice().reverse(), ...rest, ...top.slice().reverse()]) state.drawPile.push(c);
}

// 洛神：准备阶段反复判定，黑色则获得判定牌
export async function luoshenFlow(ctx, player) {
  for (let i = 0; i < 20; i++) {
  const want = await ctx.ask(player, {
    kind: 'choice',
    tag: 'luoshen',
    quick: true,
    options: [{ value: 'yes', label: '发动洛神' }, { value: 'no', label: '停止' }],
    prompt: '【洛神】是否进行判定？'
  });
    if (want !== 'yes') break;
    const j = await ctx.judge(player, '洛神', (c) => isBlack(c));
    if (j.ok) {
      const card = ctx.takeCard(j.card.id);
      if (card) {
        player.hand.push(card);
        ctx.log(`${ctx.playerName(player)} 【洛神】成功，获得 ${cardLabelOf(card)}`, 'skill');
      }
    } else {
      break;
    }
  }
}

// 突袭：摸牌阶段改为获得至多两名其他角色各 1 张手牌
export async function tuxiFlow(ctx, player) {
  const { state } = ctx;
  const candidates = othersFromSeat(state, player.seat).filter((p) => p.hand.length > 0);
  if (!candidates.length) return false; // 无人有手牌，不询问
  const ans = await ctx.ask(player, {
    kind: 'targets',
    slow: true,
    candidates: candidates.map((p) => p.seat),
    min: 0,
    max: 2,
    prompt: '【突袭】选择至多两名角色获得其各 1 张手牌（选 0 名则正常摸牌）'
  });
  const seats = Array.isArray(ans) ? ans : [];
  if (!seats.length) return false;
  for (const seat of seats) {
    const from = state.players[seat];
    if (!from?.hand.length) continue;
    const idx = Math.floor(state.rng() * from.hand.length);
    const card = from.hand.splice(idx, 1)[0];
    player.hand.push(card);
    ctx.log(`${ctx.playerName(player)} 【突袭】获得 ${ctx.playerName(from)} 的一张手牌`, 'skill');
  }
  return true;
}

// 裸衣：询问是否少摸 1
export async function luoyiFlow(ctx, player) {
  const want = await ctx.ask(player, {
    kind: 'choice',
    tag: 'luoyi',
    quick: true,
    options: [{ value: 'yes', label: '发动裸衣' }, { value: 'no', label: '不发动' }],
    prompt: '【裸衣】是否少摸 1 张牌，本回合杀/决斗伤害 +1？'
  });
  if (want === 'yes') {
    player.turnFlags.luoyi = true;
    ctx.log(`${ctx.playerName(player)} 发动【裸衣】`, 'skill');
    return true;
  }
  return false;
}

function cardLabelOf(card) {
  return `${card.name}${card.suit}${card.rank === 1 ? 'A' : card.rank === 11 ? 'J' : card.rank === 12 ? 'Q' : card.rank === 13 ? 'K' : card.rank}`;
}
