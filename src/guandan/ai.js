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

/** 公开过牌史：只把对手被迫过牌视为牌型证据，队友主动让牌不算“压不住” */
export function publicPassedTypes(table, seats) {
  const result = new Set();
  let currentType = null;
  let currentSeat = null;
  for (const entry of table.log.slice(-18)) {
    if (entry.type === 'play') {
      currentType = entry.combo?.type ?? null;
      currentSeat = entry.seat;
    }
    if (entry.type === 'pass' && seats.includes(entry.seat) && currentType
      && !isTeammate(entry.seat, currentSeat)) {
      result.add(currentType);
    }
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

/**
 * 团队残局：只使用其他家的剩余张数（公开信息），按真实座位轮转模拟一轮。
 * 队友在能直接出完时允许跟进，其余默认放行；对手按公开牌型证据与张数估算响应。
 * 自己赢墩后 current 置空，获得自由首出，不再要求自己压自己。
 */
export function simulatePublicReply(state, seat, combo, levelRank) {
  const counts = [...state.counts];
  const finishedSeats = [...state.finishedSeats];
  counts[seat] = state.hand.length - combo.count;
  if (counts[seat] === 0 && !finishedSeats.includes(seat)) finishedSeats.push(seat);
  let current = { seat, combo };
  let turn = nextSeat(seat);
  let someoneElsePlayed = false;
  const passedEvidence = state.passedEvidence || new Map();

  for (let guard = 0; guard < 8 && turn !== seat; guard += 1) {
    if (counts[turn] === 0) {
      turn = nextSeat(turn);
      continue;
    }
    const partner = isTeammate(turn, seat);
    const passedType = passedEvidence.get(turn);
    const knownCannotBeat = passedType?.has(current.combo.type);
    if (partner) {
      // 队友只在能直接出完时跟进，否则保留牌权让队友冲线
      if (counts[turn] !== current.combo.count) {
        turn = nextSeat(turn);
        continue;
      }
    } else if (counts[turn] < current.combo.count || knownCannotBeat) {
      turn = nextSeat(turn);
      continue;
    }
    // 只用张数与公开牌型证据做保守模拟：不构造或读取其具体手牌。
    counts[turn] -= current.combo.count;
    if (counts[turn] === 0 && !finishedSeats.includes(turn)) finishedSeats.push(turn);
    someoneElsePlayed = true;
    current = {
      seat: turn,
      combo: { ...current.combo, key: current.combo.key + 0.1 }
    };
    turn = nextSeat(turn);
  }

  const roundFinished = finishedSeats.length >= 2 && isTeammate(finishedSeats[0], finishedSeats[1]);
  return {
    counts,
    finishedSeats,
    current: roundFinished || !someoneElsePlayed ? null : current,
    passedEvidence
  };
}

function teamEndgameScore(state, seat, levelRank, memo) {
  const partner = (seat + 2) % 4;
  const opponents = [0, 1, 2, 3].filter((other) => other !== seat && !isTeammate(seat, other));
  if (state.hand.length === 0) {
    const place = state.finishedSeats.length;
    const partnerCount = state.counts[partner];
    if (place === 1) return 1100 + (partnerCount <= 3 ? 260 : 0);
    if (place === 2 && state.finishedSeats[0] === partner) return 1900; // 双下升三级
    if (place === 2) return 520;
    if (place === 3) return 140;
    return -300;
  }
  const partnerCount = state.counts[partner];
  const minOpponent = Math.min(...opponents.map((other) => state.counts[other] || 99), 99);
  const ownTurns = evaluateHand(state.hand, levelRank, true, memo);
  // 双下已由引擎判定终局；队友第二张即将完成时提高放行/支援价值
  const partnerAlmostDone = partnerCount > 0 && partnerCount <= 3 ? 140 : 0;
  const enemyAlmostDone = minOpponent <= 3 ? -18 : 0;
  return -ownTurns * 100 + partnerAlmostDone + enemyAlmostDone;
}

function solveTeamEndgame(initial, seat, levelRank, memo = new Map(), depth = 0) {
  const immediate = teamEndgameScore(initial, seat, levelRank, memo);
  if (!initial.hand.length || depth >= 3) return { score: immediate, sequence: [] };

  const legal = initial.current
    ? enumerateBeats(initial.hand, initial.current.combo, levelRank)
    : enumerateMoves(initial.hand, levelRank);
  const candidates = legal.map((combo) => {
    const remaining = remainingAfter(initial.hand, combo);
    return { combo, remaining, turns: evaluateHand(remaining, levelRank, true, memo) };
  }).sort((a, b) => a.turns - b.turns || keyOf(a.combo) - keyOf(b.combo)).slice(0, 6);

  let best = { score: immediate, sequence: [] };
  for (const { combo } of candidates) {
    const remaining = remainingAfter(initial.hand, combo);
    let candidateState;
    if (!remaining.length) {
      const finishedSeats = [...initial.finishedSeats, seat];
      const counts = [...initial.counts];
      counts[seat] = 0;
      candidateState = { hand: remaining, counts, finishedSeats, current: null };
    } else {
      const projected = simulatePublicReply(initial, seat, combo, levelRank);
      candidateState = { hand: remaining, ...projected };
    }
    const sub = solveTeamEndgame(candidateState, seat, levelRank, memo, depth + 1);
    const score = sub.score - keyOf(combo) * 0.08;
    if (score > best.score) best = { score, sequence: [combo, ...sub.sequence] };
    if (best.score >= 1900) break; // 已找到双下路线，无需继续展开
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

function publicPassedEvidence(table) {
  const evidence = new Map();
  for (let seat = 0; seat < 4; seat += 1) {
    const types = publicPassedTypes(table, [seat]);
    if (types.size) evidence.set(seat, types);
  }
  return evidence;
}

function publicTributeInfo(table, seat) {
  const entries = [...(table.log || [])].reverse();
  const tribute = entries.find((entry) => entry.type === 'tribute');
  const returned = entries.find((entry) => entry.type === 'return');
  return {
    lostBigSingle: tribute?.to === seat,
    receivedCardId: returned?.seat === seat ? returned.card?.id : null
  };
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
    if (!hard) {
      // 进阶保留原策略与既有回归基线
      const solution = solveOwnEndgame(hand, levelRank, current?.combo ?? null, hard);
      if (solution?.sequence.length) return { cards: solution.sequence[0].cards };
    } else {
      const initial = {
        hand,
        counts: table.hands.map((cards) => cards.length),
        finishedSeats: [...table.finishedSeats],
        current: current && lastPlay ? { seat: lastPlay.seat, combo: current.combo } : null,
        passedEvidence: publicPassedEvidence(table)
      };
      // 团队残局：共享同一 memo（精确手数缓存），真实座位轮转，深度/宽度受限；找不到仍走原启发式
      const solution = solveTeamEndgame(initial, seat, levelRank, new Map(), 0);
      if (solution?.sequence.length) return { cards: solution.sequence[0].cards };
    }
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
    const tribute = publicTributeInfo(table, seat);
    const memo = new Map();
    const candidates = all.filter((combo) => !isBomb(combo) || combo.count === hand.length).map((combo) => {
      const remaining = remainingAfter(hand, combo);
      const singleBoost = combo.type === 'single' && tribute.lostBigSingle ? 6 : 0;
      const receivedBoost = tribute.receivedCardId && combo.cards.some((card) => card.id === tribute.receivedCardId) ? 4 : 0;
      const score = evaluateHand(remaining, levelRank, hard, memo) + keyOf(combo) * 0.2
        - (passed.has(combo.type) ? 6 : 0) + singleBoost + receivedBoost;
      return { combo, score };
    }).sort((a, b) => a.score - b.score);
    if (candidates.length) return { cards: candidates[0].combo.cards };
    const bomb = smallestBomb(all);
    return bomb ? { cards: bomb.cards } : 'pass';
  }

  const beats = enumerateBeats(hand, lastPlay.combo, levelRank);
  if (!beats.length) return 'pass';
  const nonBombs = beats.filter((combo) => !isBomb(combo));

  // 当前对手报牌：优先用最大非炸封锁；对手只剩 1 张或没有非炸可压时允许最小炸弹
  if (!isTeammate(lastPlay.seat, seat) && table.hands[lastPlay.seat].length <= 5) {
    const finishing = nonBombs.find((combo) => combo.count === hand.length);
    if (finishing) return { cards: finishing.cards };
    const urgent = table.hands[lastPlay.seat].length <= 1 || nonBombs.length === 0;
    if (urgent) {
      const bomb = smallestBomb(beats);
      if (bomb) return { cards: bomb.cards };
    }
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
