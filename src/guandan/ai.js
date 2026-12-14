/** 掼蛋公平 AI：默认进阶保留启发式，大师加强团队、公开牌史与精确小手牌拆分 */

import { enumerateMoves, enumerateBeats } from './moves.js';
import { canBeat } from './beats.js';
import { isTeammate, nextSeat } from './table.js';

const LONG_TYPES = new Set(['straight', 'pairRun', 'tripleRun']);
const BOMB_TYPES = new Set(['bomb', 'flush', 'superBomb']);
const isBomb = (combo) => BOMB_TYPES.has(combo.type);
const isLong = (combo) => LONG_TYPES.has(combo.type) && combo.count >= 5 && !isBomb(combo);
const keyOf = (combo) => combo.key + (combo.count - 1) * 0.1;

function smallestNonBomb(combos) {
  return combos.filter((combo) => !isBomb(combo)).sort((a, b) => keyOf(a) - keyOf(b))[0] ?? null;
}
function smallestBomb(combos) {
  return combos.filter(isBomb).sort((a, b) => keyOf(a) - keyOf(b))[0] ?? null;
}
function remainingAfter(hand, combo) {
  const ids = new Set(combo.cards.map((card) => card.id));
  return hand.filter((card) => !ids.has(card.id));
}

/** 快速启发式手数，供大手牌使用 */
export function estimateTurns(hand, levelRank) {
  if (!hand.length) return 0;
  const all = enumerateMoves(hand, levelRank);
  const longs = all.filter(isLong).sort((a, b) => b.count - a.count);
  const covered = new Set();
  let turns = 0;
  for (const combo of longs) {
    const ids = combo.cards.map((card) => card.id);
    if (ids.some((id) => covered.has(id))) continue;
    turns += 1;
    ids.forEach((id) => covered.add(id));
  }
  const remaining = hand.filter((card) => !covered.has(card.id));
  const groups = enumerateMoves(remaining, levelRank).filter((combo) => combo.count >= 2 && !isBomb(combo)).sort((a, b) => b.count - a.count);
  for (const combo of groups) {
    const ids = combo.cards.map((card) => card.id);
    if (ids.some((id) => covered.has(id))) continue;
    turns += 1;
    ids.forEach((id) => covered.add(id));
  }
  turns += remaining.filter((card) => !covered.has(card.id)).length;
  return turns;
}

/** 精确最小拆分数：只展开包含首张牌的组合，其余等价排列由递归覆盖 */
export function exactMinTurns(hand, levelRank, memo = new Map()) {
  if (!hand.length) return 0;
  const key = hand.map((card) => card.id).sort((a, b) => a - b).join(',');
  if (memo.has(key)) return memo.get(key);
  const first = hand[0];
  const combos = enumerateMoves(hand, levelRank).filter((combo) => combo.cards.some((card) => card.id === first.id));
  let best = hand.length;
  for (const combo of combos) {
    const rest = remainingAfter(hand, combo);
    best = Math.min(best, 1 + exactMinTurns(rest, levelRank, memo));
    if (best === 1) break;
  }
  memo.set(key, best);
  return best;
}

function evaluateHand(hand, levelRank, hard, memo) {
  if (!hand.length) return -1000;
  const turns = hard && hand.length <= 7 ? exactMinTurns(hand, levelRank, memo) : estimateTurns(hand, levelRank);
  const singles = enumerateMoves(hand, levelRank).filter((combo) => combo.type === 'single').length;
  return turns * 100 + singles * 0.05;
}

/** 公开过牌史：不读取其他家的牌，只读桌面日志 */
export function publicPassedTypes(table, seats) {
  const result = new Set();
  let currentType = null;
  for (const entry of table.log.slice(-18)) {
    if (entry.type === 'play') currentType = entry.combo?.type ?? null;
    if (entry.type === 'pass' && seats.includes(entry.seat) && currentType) result.add(currentType);
  }
  return result;
}

function solveOwnEndgame(hand, levelRank, current, hard, memo = new Map(), depth = 0) {
  if (!hand.length) return { turns: 0, sequence: [] };
  if (depth > (hard ? 9 : 8)) return null;
  const all = current ? enumerateBeats(hand, current, levelRank) : enumerateMoves(hand, levelRank);
  const full = all.find((combo) => combo.count === hand.length);
  if (full) return { turns: 1, sequence: [full] };
  const candidates = all.filter((combo) => !isBomb(combo) || hand.length <= 4).map((combo) => {
    const remaining = remainingAfter(hand, combo);
    return { combo, remaining, rest: evaluateHand(remaining, levelRank, hard, new Map()) };
  }).sort((a, b) => a.rest - b.rest || keyOf(a.combo) - keyOf(b.combo));
  let best = null;
  for (const { combo, remaining } of candidates.slice(0, hard ? 8 : 6)) {
    const sub = solveOwnEndgame(remaining, levelRank, null, hard, memo, depth + 1);
    if (!sub) continue;
    const total = 1 + sub.turns;
    if (!best || total < best.turns) best = { turns: total, sequence: [combo, ...sub.sequence] };
    if (best.turns <= 2) break;
  }
  return best;
}

function nextOpponentThreat(table, seat) {
  const opponents = [0, 1, 2, 3].filter((other) => other !== seat && !isTeammate(seat, other));
  let next = nextSeat(seat);
  for (let step = 0; step < 4; step += 1) {
    if (opponents.includes(next) && table.hands[next].length > 0 && table.hands[next].length <= 5) return next;
    next = nextSeat(next);
  }
  return -1;
}

export function decide(table, seat, opponentsRemaining = [27, 27, 27], level = 2) {
  const hand = table.hands[seat];
  const levelRank = table.levelRank;
  const current = table.current;
  const lastPlay = table.lastPlay;
  const hard = level === 3;
  const opponents = [0, 1, 2, 3].filter((other) => other !== seat && !isTeammate(seat, other));
  const minOpponent = Math.min(...opponents.map((other) => table.hands[other].length || 99), 99);
  const teammateLead = current && lastPlay && isTeammate(lastPlay.seat, seat);
  const threatSeat = nextOpponentThreat(table, seat);

  if (level === 1) {
    if (teammateLead) return 'pass';
    const legal = current ? enumerateBeats(hand, lastPlay.combo, levelRank) : enumerateMoves(hand, levelRank);
    if (!legal.length) return 'pass';
    const normal = legal.filter((combo) => !isBomb(combo));
    const pool = normal.length ? normal : legal;
    return { cards: pool[Math.floor(Math.random() * pool.length)].cards };
  }

  // 队友压场：默认放行。只有直接出完，或明确的下一对手报牌威胁才抢。
  if (teammateLead) {
    const beats = enumerateBeats(hand, lastPlay.combo, levelRank);
    const finish = beats.find((combo) => combo.count === hand.length);
    if (finish) return { cards: finish.cards };
    const teammateNearlyDone = table.hands[lastPlay.seat].length <= 3;
    if (!teammateNearlyDone && threatSeat >= 0 && minOpponent <= 3) {
      const block = smallestNonBomb(beats) ?? smallestBomb(beats);
      if (block) return { cards: block.cards };
    }
    return 'pass';
  }

  if (hand.length <= (hard ? 9 : 8)) {
    const solution = solveOwnEndgame(hand, levelRank, current?.combo ?? null, hard);
    if (solution?.sequence.length) return { cards: solution.sequence[0].cards };
  }

  // 首出：大师以出后剩余手数为主，利用对手公开过牌选择更安全的牌型
  if (!current) {
    const all = enumerateMoves(hand, levelRank);
    if (!hard) {
      // 进阶保留原版易理解的长牌型首出，大师才做全局拆分
      const longs = all.filter(isLong).sort((a, b) => b.count - a.count || keyOf(b) - keyOf(a));
      if (longs.length) return { cards: longs[0].cards };
      const smallest = smallestNonBomb(all);
      if (smallest) return { cards: smallest.cards };
      const bomb = smallestBomb(all);
      return bomb ? { cards: bomb.cards } : 'pass';
    }
    const passed = publicPassedTypes(table, opponents);
    const memo = new Map();
    const candidates = all.filter((combo) => !isBomb(combo) || combo.count === hand.length).map((combo) => {
      const remaining = remainingAfter(hand, combo);
      const score = evaluateHand(remaining, levelRank, hard, memo) + keyOf(combo) * 0.2 - (passed.has(combo.type) ? 6 : 0);
      return { combo, score };
    }).sort((a, b) => a.score - b.score);
    if (candidates.length) return { cards: candidates[0].combo.cards };
    const bomb = smallestBomb(all);
    return bomb ? { cards: bomb.cards } : 'pass';
  }

  const beats = enumerateBeats(hand, lastPlay.combo, levelRank);
  if (!beats.length) return 'pass';
  const nonBombs = beats.filter((combo) => !isBomb(combo));

  // 当前对手报牌：优先用最大非炸封锁，必须炸时才用最小炸弹
  if (!isTeammate(lastPlay.seat, seat) && table.hands[lastPlay.seat].length <= 5) {
    if (nonBombs.length) {
      nonBombs.sort((a, b) => keyOf(b) - keyOf(a));
      return { cards: nonBombs[0].cards };
    }
    const bomb = smallestBomb(beats);
    return bomb ? { cards: bomb.cards } : 'pass';
  }

  const memo = new Map();
  const candidates = nonBombs.map((combo) => ({
    combo,
    score: evaluateHand(remainingAfter(hand, combo), levelRank, hard, memo) + keyOf(combo) * 0.15
  })).sort((a, b) => a.score - b.score);
  if (candidates.length) return { cards: candidates[0].combo.cards };
  const bomb = smallestBomb(beats);
  return bomb ? { cards: bomb.cards } : 'pass';
}
