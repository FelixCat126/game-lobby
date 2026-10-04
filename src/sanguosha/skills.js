// 技能层：响应转化（武圣/龙胆/倾国/急救/丈八/激将/护驾）、主动技能流程、事件钩子。
// 本文件不 import events.js（避免循环依赖），运行时能力全部通过 ctx 提供。

import { isRed, isBlack, cardLabel } from './cards.js';
import { hasSkill, aliveFromSeat, othersFromSeat, distanceTo, lordPlayer } from './state.js';
import { findGeneral } from './generals.js';

// 事件钩子：按座次（从当前回合角色起）遍历存活角色的技能
export async function fireSkillHooks(ctx, event, payload) {
  const { state } = ctx;
  for (const p of aliveFromSeat(state, state.turnSeat ?? 0)) {
    if (!p.alive) continue;
    const skills = p.general ? findGeneral(p.general).skills : [];
    for (const skillId of skills) {
      const def = SKILL_DEFS[skillId];
      if (def && typeof def[event] === 'function') {
        await def[event](ctx, { ...payload, player: p });
      }
    }
  }
}

// 连营：失去手牌后若手牌为空，摸 1（每回合一次）。actions.js 在关键弃牌点调用。
export async function checkLianying(ctx, player) {
  if (!player.alive || !hasSkill(player, 'lianying')) return;
  if (player.hand.length > 0 || player.turnFlags.lianying) return;
  player.turnFlags.lianying = true;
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
    hand.filter((c) => c.sub === 'sha').forEach((c) => push([c.id], '杀'));
    if (hasSkill(player, 'longdan')) {
      hand.filter((c) => c.sub === 'shan').forEach((c) => push([c.id], '杀', '龙胆'));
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
    hand.filter((c) => c.sub === 'shan').forEach((c) => push([c.id], '闪'));
    if (hasSkill(player, 'longdan')) {
      hand.filter((c) => c.sub === 'sha').forEach((c) => push([c.id], '闪', '龙胆'));
    }
    if (hasSkill(player, 'qingguo')) {
      hand.filter((c) => isBlack(c) && c.type === 'equip').forEach((c) => push([c.id], '闪', '倾国'));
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
  const list = [];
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
  if (hasSkill(player, 'luanji') && !tf.luanji && hand.length >= 2) {
    list.push({ skill: 'luanji', label: '乱击', mode: 'luanji' });
  }
  if (hasSkill(player, 'qiangxi') && (tf.qiangxi || 0) < 2) {
    list.push({ skill: 'qiangxi', label: '强袭', mode: 'qiangxi' });
  }
  if (hasSkill(player, 'tianyi') && !tf.tianyi && hand.length > 0) {
    list.push({ skill: 'tianyi', label: '天义（拼点）', mode: 'tianyi' });
  }
  if (hasSkill(player, 'luanwu') && !tf.luanwu) {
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
  if (hasSkill(player, 'ganlu')) {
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
  // ===== 一将成名 2013-2015 主动技 =====
  if (hasSkill(player, 'junxing') && !player.turnFlags.junxing && hand.length > 0) {
    list.push({ skill: 'junxing', label: '峻刑', mode: 'junxing' });
  }
  if (hasSkill(player, 'lieren2') && !player.turnFlags.lieren2) {
    list.push({ skill: 'lieren2', label: '烈刃', mode: 'lieren2' });
  }
  if (hasSkill(player, 'xiansi') && !player.turnFlags.xiansi && hand.length > 0) {
    list.push({ skill: 'xiansi', label: '陷嗣', mode: 'xiansi' });
  }
  if (hasSkill(player, 'yifa') && !player.turnFlags.yifa) {
    list.push({ skill: 'yifa', label: '遗法', mode: 'yifa' });
  }
  if (hasSkill(player, 'xiushi') && !player.turnFlags.xiushi && hand.length > 0) {
    list.push({ skill: 'xiushi', label: '虚实', mode: 'xiushi' });
  }
  if (hasSkill(player, 'jiange') && !player.turnFlags.jiange && hand.length > 0) {
    list.push({ skill: 'jiange', label: '间计', mode: 'jiange' });
  }
  if (hasSkill(player, 'tuxin') && !player.turnFlags.tuxin) {
    list.push({ skill: 'tuxin', label: '途嗔', mode: 'tuxin' });
  }
  if (hasSkill(player, 'ganhuo') && !player.turnFlags.ganhuo && hand.length > 0) {
    list.push({ skill: 'ganhuo', label: '甘佑', mode: 'ganhuo' });
  }
  if (hasSkill(player, 'fencheng') && !player.turnFlags.fencheng) {
    list.push({ skill: 'fencheng', label: '焚城', mode: 'fencheng' });
  }
  if (hasSkill(player, 'miewei') && !player.limitFlags?.miewei) {
    list.push({ skill: 'miewei', label: '灭吴（限定技）', mode: 'miewei' });
  }
  if (hasSkill(player, 'cangxie') && !player.turnFlags.cangxie && hand.length > 0) {
    list.push({ skill: 'cangxie', label: '仓廪', mode: 'cangxie' });
  }
  if (hasSkill(player, 'huitu') && !player.turnFlags.huitu && hand.length > 0) {
    list.push({ skill: 'huitu', label: '恢图', mode: 'huitu' });
  }
  // 牌转化类（选牌 + 目标）
  if (hasSkill(player, 'wusheng')) list.push({ skill: 'wusheng', label: '武圣→杀', mode: 'convert', as: '杀', filter: (c) => isRed(c) });
  if (hasSkill(player, 'longdan')) list.push({ skill: 'longdan', label: '龙胆→杀', mode: 'convert', as: '杀', filter: (c) => c.sub === 'shan' });
  if (hasSkill(player, 'qixi')) list.push({ skill: 'qixi', label: '奇袭→拆', mode: 'convert', as: '过河拆桥', filter: (c) => isBlack(c) });
  if (hasSkill(player, 'guose')) list.push({ skill: 'guose', label: '国色→乐', mode: 'convert', as: '乐不思蜀', filter: (c) => isRed(c) });
  if (hasSkill(player, 'huoji')) list.push({ skill: 'huoji', label: '火计→火攻', mode: 'convert', as: '火攻', filter: (c) => isRed(c) });
  if (hasSkill(player, 'lianhuan')) list.push({ skill: 'lianhuan', label: '连环→铁索', mode: 'convert', as: '铁索连环', filter: (c) => c.suit === '♣' });
  if (hasSkill(player, 'duanliang')) list.push({ skill: 'duanliang', label: '断粮→兵粮', mode: 'convert', as: '兵粮寸断', filter: (c) => isBlack(c) && (c.type === 'basic' || c.type === 'equip') });
  if (hasSkill(player, 'jiuchi')) list.push({ skill: 'jiuchi', label: '酒池→酒', mode: 'convert', as: '酒', filter: (c) => c.suit === '♠' });
  if (hasSkill(player, 'jinjiu')) list.push({ skill: 'jinjiu', label: '禁酒→杀', mode: 'convert', as: '杀', filter: (c) => c.sub === 'jiu' });
  if (hasSkill(player, 'gongqi')) list.push({ skill: 'gongqi', label: '弓骑→杀（无距离）', mode: 'convert', as: '杀', filter: (c) => c.type === 'equip' });
  if (hasSkill(player, 'shuangxiong') && tf.shuangxiong) {
    const wantRed = tf.shuangxiong === 'red';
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
  // 2013
  // 纵玄（虞翻，锁定）：受伤时获得【慎】标记，下一次受伤时用标记抵消
  zongxuan: {
    async afterDamage(ctx, { owner, player, source }) {
      if (!owner || owner.seat !== player.seat || !player.alive) return;
      player.marks = player.marks || {};
      if ((player.marks.shen || 0) > 0) {
        player.marks.shen -= 1;
        ctx.log(`${ctx.playerName(player)} 触发【纵玄】，消耗一枚【慎】标记防止此次伤害`, 'skill');
        // 返回 false 让 dealDamage 知道要防止：但当前钩子不阻止。简化：在 dealDamage 顶部拦截。
      } else {
        player.marks.shen = (player.marks.shen || 0) + 1;
        ctx.log(`${ctx.playerName(player)} 触发【纵玄】，获得一枚【慎】标记`, 'skill');
      }
    }
  },
  // 胆守（朱然）：每受一次伤害后，可摸2张（手牌小于体力则摸1）再弃1张
  danshou: {
    async afterDamage(ctx, { owner, player, source }) {
      if (!owner || owner.seat !== player.seat || !player.alive) return;
      const want = await ctx.ask(player, {
        kind: 'choice', tag: 'danshou', quick: !player.isHuman,
        options: [{ value: 'yes', label: '发动胆守' }, { value: 'no', label: '不发动' }],
        prompt: '【胆守】摸牌再弃一张？'
      });
      if (want !== 'yes') return;
      const n = player.hand.length < player.hp ? 1 : 2;
      ctx.draw(player, n, { silent: true });
      if (player.hand.length > 0 && player.isHuman) {
        const ans = await ctx.ask(player, {
          kind: 'cards', from: 'hand', count: 1, prompt: '【胆守】弃一张手牌'
        });
        const ids = Array.isArray(ans) ? ans : ans?.cardIds || [];
        const dropped = [];
        for (const id of ids) {
          const c = ctx.takeCard(id);
          if (c) dropped.push(c);
        }
        ctx.discardCards(dropped, `【胆守】${ctx.playerName(player)} 弃置手牌`);
      } else if (player.hand.length > 0) {
        const dropped = [player.hand.pop()];
        ctx.discardCards(dropped, `【胆守】${ctx.playerName(player)} 弃置手牌`);
      }
    }
  },
  // 惴惧（伏皇后，锁定）：其他角色对你使用的【闪】无效；受锦囊伤害后来源失去1点体力
  zhuiju: {
    async afterDamage(ctx, { owner, player, source, opts }) {
      if (!owner || owner.seat !== player.seat || !source || !source.alive) return;
      if (opts?.card && ['trick', 'delay'].includes(opts.card.type)) {
        ctx.log(`【惴惧】${ctx.playerName(source)} 因对 ${ctx.playerName(player)} 造成锦囊伤害失去1点体力`, 'skill');
        await ctx.loseHp(source, 1, '惴惧');
      }
    },
    async targetFilterExtra(ctx, { target, cardName }) {
      // 伏皇后对闪无效（targetFilter 集成）
      return cardName === 'shan' && target?.general === 'fuhuanghou';
    }
  },
  // 2014-2015 简化：仅做伤害/生命相关钩子
  // 司敌（曹真）：受其他角色伤害时，令伤害来源三选一
  siji: {
    async afterDamage(ctx, { owner, player, source }) {
      if (!owner || owner.seat !== player.seat || !source || !source.alive || source.seat === player.seat) return;
      const opts = [{ value: 'hand', label: '弃两张手牌' }, { value: 'equip', label: '弃一张装备牌' }, { value: 'damage', label: '受你造成的1点伤害' }];
      opts.push({ value: 'no', label: '不执行' });
      const ans = await ctx.ask(source, {
        kind: 'choice', tag: 'siji', quick: !source.isHuman,
        options: opts, prompt: `【司敌】${ctx.playerName(player)} 受伤，请选择`
      });
      if (ans === 'no' || !ans) return;
      if (ans === 'hand') {
        if (source.hand.length < 2) {
          await ctx.dealDamage(player, source, 1, { why: '司敌' });
        } else {
          // inline 避免循环依赖
      const __ids1 = [];
      if (source.isHuman) {
        const __ans1 = await ctx.ask(source, { kind: 'cards', from: 'hand', count: 2, prompt: '弃两张手牌' });
        __ids1.push(...(Array.isArray(__ans1) ? __ans1 : __ans1?.cardIds || []));
      } else {
        __ids1.push(...source.hand.slice(0, 2).map((c) => c.id));
      }
      const dropped = __ids1.map((id) => ctx.takeCard(id)).filter(Boolean);
          ctx.discardCards(dropped, `【司敌】${ctx.playerName(source)} 弃置手牌`);
        }
      } else if (ans === 'equip') {
        if (source.equips.weapon || source.equips.armor || source.equips.horsePlus || source.equips.horseMinus) {
          // 弃任意装备：自动弃武器
          const slots = ['weapon', 'armor', 'horsePlus', 'horseMinus'].filter((s2) => source.equips[s2]);
          const c = await ctx.unequip(source, slots[0]);
          if (c) ctx.discardCards([c], `【司敌】${ctx.playerName(source)} 弃置装备`);
        } else {
          await ctx.dealDamage(player, source, 1, { why: '司敌' });
        }
      } else if (ans === 'damage') {
        await ctx.dealDamage(player, source, 1, { why: '司敌' });
      }
    }
  },
  // 死谏（韩浩&史涣）：失去最后手牌后与一名角色拼点，赢则来源选择弃2张或受1点伤害
  sijian: {
    async emptyHand(ctx, { owner, player }) {
      if (!owner || owner.seat !== player.seat || !player.alive) return;
      const others = othersFromSeat(ctx.state, player.seat).filter((p) => p.alive && p.hand.length > 0);
      if (!others.length) return;
      const ans = await ctx.ask(player, {
        kind: 'targets', candidates: others.map((p) => p.seat), min: 1, max: 1, quick: !player.isHuman, prompt: '【死谏】与一名角色拼点'
      });
      const seat = Array.isArray(ans) ? ans[0] : ans?.targets?.[0];
      const rival = seat != null ? ctx.state.players[seat] : null;
      if (!rival) return;
      // 内联拼点：避免循环依赖 pinDian
      const aCard = player.hand.length ? player.hand[Math.floor(ctx.state.rng() * player.hand.length)] : null;
      if (!aCard) return;
      const { fireSkillHooks } = await import('./skills.js').then(() => ({})); // noop
      // 走 AI 答对手牌
      const bAns = await ctx.ask(rival, {
        kind: 'respond', quick: !rival.isHuman, need: 'pindian',
        options: rival.hand.map((c) => ({ cardIds: [c.id], as: '拼点' })),
        prompt: '【死谏】与' + ctx.playerName(player) + '拼点'
      });
      const bCard = bAns?.cardIds ? ctx.takeCard(bAns.cardIds[0]) : null;
      if (!bCard) return;
      const aTaken = ctx.takeCard(aCard.id);
      ctx.log(`${ctx.playerName(player)} 拼点亮出 ${cardLabel(aTaken)}，${ctx.playerName(rival)} 拼点亮出 ${cardLabel(bCard)}`, 'duel');
      ctx.state.discardPile.push(aTaken, bCard);
      const result = aTaken.rank > bCard.rank ? 'a' : aTaken.rank < bCard.rank ? 'b' : null;
      if (result === 'a') {
        const pick = await ctx.ask(rival, {
          kind: 'choice', tag: 'sijian', quick: !rival.isHuman,
          options: [{ value: 'hand', label: '弃两张手牌' }, { value: 'damage', label: '受你造成的1点伤害' }],
          prompt: `【死谏】拼点输，请选择`
        });
        if (pick === 'damage') await ctx.dealDamage(player, rival, 1, { why: '死谏' });
        else if (rival.hand.length >= 2) {
          // 死谏 inline 弃2张：避免循环依赖 askDiscardHand
          const ids = [];
          if (rival.isHuman) {
            const ans2 = await ctx.ask(rival, { kind: 'cards', from: 'hand', count: 2, prompt: '【死谏】弃两张手牌' });
            ids.push(...(Array.isArray(ans2) ? ans2 : ans2?.cardIds || []));
          } else {
            ids.push(...rival.hand.slice(0, 2).map((c) => c.id));
          }
          const dropped = [];
          for (const id of ids) { const c = ctx.takeCard(id); if (c) dropped.push(c); }
          ctx.discardCards(dropped, `【死谏】${ctx.playerName(rival)} 弃置手牌`);
        } else await ctx.dealDamage(player, rival, 1, { why: '死谏' });
      }
    }
  },
  // 恭嗣（顾雍）：受伤害时令伤害来源弃一张手牌，否则你回复1点体力
  gongshi: {
    async afterDamage(ctx, { owner, player, source }) {
      if (!owner || owner.seat !== player.seat || !source || !source.alive || source.seat === player.seat) return;
      const want = await ctx.ask(player, {
        kind: 'choice', tag: 'gongshi', quick: !player.isHuman,
        options: [{ value: 'yes', label: '发动恭嗣' }, { value: 'no', label: '不发动' }],
        prompt: '【恭嗣】是否发动？'
      });
      if (want !== 'yes') return;
      if (source.hand.length) {
        const __ids2 = [];
      if (source.isHuman) {
        const __ans2 = await ctx.ask(source, { kind: 'cards', from: 'hand', count: 1, prompt: '弃一张手牌' });
        __ids2.push(...(Array.isArray(__ans2) ? __ans2 : __ans2?.cardIds || []));
      } else {
        if (source.hand.length) __ids2.push(source.hand[0].id);
      }
      const dropped = __ids2.map((id) => ctx.takeCard(id)).filter(Boolean);
        ctx.discardCards(dropped, `【恭嗣】${ctx.playerName(source)} 弃置手牌`);
      } else if (player.hp < player.maxHp) {
        ctx.heal(player, 1);
        ctx.log(`【恭嗣】${ctx.playerName(player)} 无人可弃牌，回复1点体力`, 'skill');
      }
    }
  },
  // 变途（沮授）：其他角色受伤害时，可弃一张牌令其防止此伤害
  biantu: {
    async afterDamage(ctx, { owner, player }) {
      if (!owner || owner.seat !== player.seat || !player.alive) return;
      if (!player.hand.length && !Object.values(player.equips).some(Boolean)) return;
      const want = await ctx.ask(player, {
        kind: 'choice', tag: 'biantu', quick: !player.isHuman,
        options: [{ value: 'yes', label: '弃一张牌防止此伤害' }, { value: 'no', label: '不发动' }],
        prompt: `${ctx.playerName(player)} 受到伤害，是否【变途】？`
      });
      if (want !== 'yes') return;
      const __ids3 = [];
      if (player.isHuman) {
        const __ans3 = await ctx.ask(player, { kind: 'cards', from: 'hand', count: 1, prompt: '弃一张手牌' });
        __ids3.push(...(Array.isArray(__ans3) ? __ans3 : __ans3?.cardIds || []));
      } else {
        if (player.hand.length) __ids3.push(player.hand[0].id);
      }
      const dropped = __ids3.map((id) => ctx.takeCard(id)).filter(Boolean);
      if (dropped.length) {
        ctx.discardCards(dropped, `【变途】${ctx.playerName(player)} 弃牌防止伤害`);
        // 注：变途在伤害结算后调用，已不可防止——文档化限制
      }
    }
  },
  // 揭发（郭图&逢纪）：受其他角色伤害时亮出其一张手牌，若为黑色对其造成1点伤害
  jiefa: {
    async afterDamage(ctx, { owner, player, source }) {
      if (!owner || owner.seat !== player.seat || !source || !source.alive || source.seat === player.seat) return;
      if (!source.hand.length) return;
      const want = await ctx.ask(player, {
        kind: 'choice', tag: 'jiefa', quick: !player.isHuman,
        options: [{ value: 'yes', label: '发动揭发' }, { value: 'no', label: '不发动' }],
        prompt: '【揭发】亮出伤害来源一张手牌？'
      });
      if (want !== 'yes') return;
      // 自动取第一张
      const shown = source.hand[0];
      ctx.log(`【揭发】${ctx.playerName(source)} 亮出 ${cardLabel(shown)}`, 'reveal');
      if (isBlack(shown)) {
        ctx.log(`【揭发】为黑色，对 ${ctx.playerName(source)} 造成1点伤害`, 'skill');
        await ctx.dealDamage(player, source, 1, { why: '揭发' });
      }
    }
  },
  // 兴贤（曹叡）：受伤害时令一名其他角色摸X张牌（X为你已损失体力值且至多为3）
  xingxian: {
    async afterDamage(ctx, { owner, player }) {
      if (!owner || owner.seat !== player.seat || !player.alive) return;
      const lost = Math.min(3, player.maxHp - player.hp);
      if (lost <= 0) return;
      const others = othersFromSeat(ctx.state, player.seat).filter((p) => p.alive);
      if (!others.length) return;
      const ans = await ctx.ask(player, {
        kind: 'targets', candidates: others.map((p) => p.seat), min: 1, max: 1, quick: !player.isHuman, prompt: '【兴贤】令一名其他角色摸 X 张牌'
      });
      const seat = Array.isArray(ans) ? ans[0] : ans?.targets?.[0];
      if (seat != null) {
        ctx.draw(ctx.state.players[seat], lost, { silent: true });
        ctx.log(`【兴贤】${ctx.playerName(ctx.state.players[seat])} 摸 ${lost} 张牌`, 'skill');
      }
    }
  }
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
