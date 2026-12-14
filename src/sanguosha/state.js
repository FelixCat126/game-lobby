// 游戏状态：玩家区、座位环、距离计算、身份与武将分配（纯数据 + 同步纯函数）

import { buildDeck, shuffle } from './cards.js';
import { findGeneral, GENERALS } from './generals.js';

export const PLAYER_COUNT = 8; // 默认八人局（向后兼容；五人局用 createState({playerCount:5})）

// 五人局身份配比（官方）：1 主公 1 忠臣 2 反贼 1 内奸
const FIVE_IDENTITY_SET = ['lord', 'loyal', 'rebel', 'rebel', 'spy'];
const EIGHT_IDENTITY_SET = ['lord', 'loyal', 'loyal', 'rebel', 'rebel', 'rebel', 'rebel', 'spy'];
export const IDENTITY_NAMES = { lord: '主公', loyal: '忠臣', rebel: '反贼', spy: '内奸' };

// AI 座位的占位称呼用天干，避免与武将名混淆（选将后显示与日志均使用武将名）
const AI_NAMES = ['乙', '丙', '丁', '戊', '己', '庚', '辛'];

// mulberry32 种子随机（测试可复现）
export function createRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function emptyPlayer(seat, name, isHuman) {
  return {
    seat,
    name,
    isHuman,
    identity: null,        // lord | loyal | rebel | spy
    identityRevealed: false, // 真身份已亮（主公开局/阵亡翻牌）
    apparentIdentity: null,  // 行为表象身份：loyal | rebel（打反贼像忠臣、直攻打主公像反贼）
    apparentDelayed: false,  // 表象明置挂起：下回合入口才翻出（避免立刻被集火/信任）
    apparentPending: null,   // 挂起时待翻的表象身份
    apparentReason: '',
    general: null,         // 将 id
    generalName: '',
    faction: '',
    gender: 'm',
    maxHp: 0,
    hp: 0,
    hand: [],              // card[]
    equips: { weapon: null, armor: null, horsePlus: null, horseMinus: null },
    judgement: [],         // 延时锦囊区
    alive: true,
    chained:false,
    faceDown: false,       // 翻面（据守）：为真时跳过下个回合
    turnFlags: {},         // 每回合重置的技能标记
    limitFlags: {},        // 限定技（涅槃）每局一次
    dyingImmune: false     // 周泰不屈：体力1时杀伤不阵亡（濒死状态即可）
  };
}

export function createState({ humanName = '你', seed, playerCount = PLAYER_COUNT } = {}) {
  const players = [];
  for (let i = 0; i < playerCount; i++) {
    players.push(emptyPlayer(i, i === 0 ? humanName : AI_NAMES[i - 1], i === 0));
  }
  const rng = seed != null ? createRng(seed) : Math.random;
  const deck = shuffle(buildDeck(), rng);
  const cardMap = new Map(deck.map((c) => [c.id, c]));
  return {
    players,
    drawPile: deck,
    discardPile: [],
    cardMap,
    rng,
    seed: seed ?? null, // 复盘种子（null 表示不可复现的默认随机）
    inPlay: [],            // 正在结算中的牌（奸雄等技能从这里获得）
    lordDamage: {},        // 各座位对主公的累计直接伤害（表象明置用；AOE/传导不计）
    turnSeat: null,
    turnCount: 0,
    turnDamage: { dealt: new Set(), taken: new Set() },
    phase: 'setup',        // setup | chooseGeneral | running | gameOver
    winner: null,
    log: [],
    behavior: [],          // AI 身份推断用行为流水 {type, src, dst, amount}
    aborted: false
  };
}

// ---------- 座位与存活 ----------

export function alivePlayers(state) {
  return state.players.filter((p) => p.alive);
}

export function aliveSeats(state) {
  return state.players.filter((p) => p.alive).map((p) => p.seat);
}

// 从 seat（含）开始按座次遍历存活角色
export function aliveFromSeat(state, seat) {
  const n = state.players.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = state.players[(seat + i) % n];
    if (p.alive) out.push(p);
  }
  return out;
}

// 从 seat 的下家（不含 seat）开始遍历
export function othersFromSeat(state, seat) {
  const n = state.players.length;
  const out = [];
  for (let i = 1; i < n; i++) {
    const p = state.players[(seat + i) % n];
    if (p.alive) out.push(p);
  }
  return out;
}

export function nextAliveSeat(state, seat) {
  const others = othersFromSeat(state, seat);
  return others.length ? others[0].seat : null;
}

export function lordPlayer(state) {
  return state.players.find((p) => p.identity === 'lord') || null;
}

export function hasSkill(player, skillId) {
  if (player.lostSkills?.includes(skillId)) return false;
  if (player.skillsLost) return false; // 断肠：失去所有武将技能
  const g = findGeneral(player.general);
  if (g && g.skills.includes(skillId)) return true;
  if (player.awakenedSkills?.includes(skillId)) return true; // 凿险/魂姿/志继/自立觉醒后获得
  if (player.turnFlags?.fuhun && (skillId === 'wusheng' || skillId === 'paoxiao')) return true; // 父魂
  // 左慈化身：当前亮出的化身技能视为拥有
  return player.huashenActive?.skillId === skillId;
}

// ---------- 距离与攻击范围 ----------

// 存活环上的基本距离（顺/逆时针取短）
export function baseDistance(state, from, to) {
  if (from === to) return 0;
  const seats = aliveSeats(state);
  const fi = seats.indexOf(from);
  const ti = seats.indexOf(to);
  if (fi < 0 || ti < 0) return Infinity;
  const n = seats.length;
  return Math.min(Math.abs(ti - fi), n - Math.abs(ti - fi));
}

export function distanceTo(state, fromSeat, toSeat) {
  const from = state.players[fromSeat];
  const to = state.players[toSeat];
  let d = baseDistance(state, fromSeat, toSeat);
  if (from?.turnFlags?.zhuikongDistance === toSeat) return 1;
  if (from && hasSkill(from,'qianju')) d -= Math.max(0,from.maxHp-from.hp);
  if (from && hasSkill(from,'benxi')) d -= from.turnFlags.benxi||0;
  if (from && hasSkill(from, 'mashu')) d -= 1;
  if (from && hasSkill(from, 'tuntian')) d -= (from.fields?.length || 0); // 屯田：距离-X
  if (from && from.equips.horseMinus) d -= 1;
  if (to && to.equips.horsePlus) d += 1;
  return Math.max(1, d);
}

export function attackRange(player) {
  return player.equips.weapon?.range || 1;
}

export function inAttackRange(state, fromSeat, toSeat) {
  if (fromSeat === toSeat) return false;
  const from=state.players[fromSeat];
  if(from.faction==='吴' && state.players.some(p=>p.alive&&p.identity==='lord'&&p!==from&&hasSkill(p,'zhaofu')&&distanceTo(state,p.seat,toSeat)===1))return true;
  return distanceTo(state, fromSeat, toSeat) <= attackRange(state.players[fromSeat]);
}

// 距离最近的其他存活角色（乱武用），并列时全部返回
export function nearestOthers(state, player) {
  const others = othersFromSeat(state, player.seat).filter((p) => p.alive);
  if (!others.length) return [];
  let best = Infinity;
  const out = [];
  for (const p of others) {
    const d = distanceTo(state, player.seat, p.seat);
    if (d < best) { best = d; out.length = 0; out.push(p); }
    else if (d === best) out.push(p);
  }
  return out;
}

// ---------- 牌堆与牌区 ----------

export function refillDrawPile(state) {
  if (state.drawPile.length === 0 && state.discardPile.length > 0) {
    state.drawPile = shuffle(state.discardPile, state.rng);
    state.discardPile = [];
    state.log.push({ kind: 'system', text: '弃牌堆已洗回牌堆' });
  }
}

export function drawOne(state) {
  refillDrawPile(state);
  return state.drawPile.pop() || null;
}

export function toDiscard(state, cards) {
  for (const c of cards) state.discardPile.push(c);
}

export function allCardsOf(player) {
  return [
    ...player.hand,
    ...Object.values(player.equips).filter(Boolean),
    ...player.judgement
  ];
}

// 手牌数（AI 弃牌决策用）
export function handCount(player) {
  return player.hand.length;
}

// ---------- 身份与武将 ----------

export function assignIdentities(state, rng = state.rng) {
  const set = state.players.length === 5 ? FIVE_IDENTITY_SET : EIGHT_IDENTITY_SET;
  const bag = shuffle(set, rng);
  state.players.forEach((p, i) => {
    p.identity = bag[i];
  });
  const lord = lordPlayer(state);
  lord.identityRevealed = true;
  return lord;
}

// 选将池：主公 5 张，其余各 3 张（池内不重复，不足则有几张发几张）
export function generalOffers(state, rng = state.rng) {
  const pool = shuffle(GENERALS.map((g) => g.id), rng);
  const lord = lordPlayer(state);
  const offers = new Map();
  offers.set(lord.seat, pool.splice(0, 5));
  for (const p of aliveFromSeat(state, (lord.seat + 1) % state.players.length)) {
    if (p.seat === lord.seat) continue;
    offers.set(p.seat, pool.splice(0, 3));
  }
  return offers;
}

export function applyGeneral(state, player, generalId) {
  const g = findGeneral(generalId);
  if (!g) return;
  player.general = g.id;
  player.generalName = g.name;
  player.faction = g.faction;
  player.gender = g.gender;
  player.maxHp = g.hp + (player.identity === 'lord' ? 1 : 0);
  player.hp = player.maxHp;
}

// 阵亡后的身份展示名
export function identityName(player) {
  return IDENTITY_NAMES[player.identity] || '?';
}

// ---------- 行为流水（AI 身份推断输入） ----------

export function recordBehavior(state, type, srcSeat, dstSeat, amount = 1, extra = null) {
  if (srcSeat == null || dstSeat == null || srcSeat === dstSeat) return;
  state.behavior.push({ type, src: srcSeat, dst: dstSeat, amount, turn: state.turnCount, ...(extra || {}) });
}

export function pushLog(state, text, kind = 'info') {
  state.log.push({ kind, text, turn: state.turnCount });
  if (state.log.length > 400) state.log.splice(0, state.log.length - 400);
}
