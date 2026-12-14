/**
 * 掼蛋单局状态机（table.js）
 *
 * - 4 人 2v2（0/2 一队，1/3 一队），逆时针出牌。
 * - 能压必须压（对非队友），队友的牌可自由过。
 * - 每手牌打出后，其余所有在场玩家都必须获得响应机会；全部过牌才收轮。
 * - 收轮后最后出牌者获首出权；若其已出完，则由其对家「接风」首出。
 * - 头游+二游同队（双下）立即终局；出完即头游/二游/三游/末游。
 * - 剩 ≤10 张自动报牌。
 */

import { identify } from './combos.js';
import { canBeat } from './beats.js';
import { enumerateBeats, enumerateMoves } from './moves.js';
import { isJoker, effectiveRank } from './cards.js';

export const SEAT_NAMES = ['南', '西', '北', '东'];
export const TEAM_NAMES = ['青队', '橙队'];
export const teamOf = (seat) => (seat % 2 === 0 ? 0 : 1);
export const isTeammate = (a, b) => a !== b && teamOf(a) === teamOf(b);
export const nextSeat = (seat) => (seat + 1) % 4;

export function createTable(hands, levelRank, startSeat = 0) {
  return {
    hands: hands.map((hand) => [...hand]),
    levelRank,
    turn: startSeat,
    current: null,       // 本轮桌面最高出牌 { seat, combo }
    passes: 0,           // 连续过牌数（展示用；收轮判定以 pending 为准）
    pending: [],         // 本手牌尚待响应的在场座位
    lastPlay: null,      // { seat, combo } 本轮最后一次有效出牌
    finishedSeats: [],   // 已出完的座位（按顺序）
    round: 1,
    log: [],             // { seat, type: 'play'|'pass'|'win', combo? }
    report: [false, false, false, false], // 报牌标记
  };
}

export function remainingCount(table, seat) {
  return table.hands[seat].length;
}

/** 当前玩家是否必须出牌：对手压场且手里有能压的牌 → 能压必须压（队友的牌可自由过） */
export function mustPlay(table, seat = table.turn) {
  if (!table.current || !table.lastPlay) return false;
  if (isTeammate(seat, table.lastPlay.seat)) return false;
  return enumerateBeats(table.hands[seat], table.lastPlay.combo, table.levelRank).length > 0;
}

/** 当前玩家的合法出牌列表 */
export function legalPlays(table, seat = table.turn) {
  const hand = table.hands[seat];
  const levelRank = table.levelRank;
  if (table.current && table.lastPlay) {
    return enumerateBeats(hand, table.lastPlay.combo, levelRank);
  }
  return enumerateMoves(hand, levelRank);
}

/** 本手牌打出后，其余所有有牌玩家都需获得响应机会（按出牌顺序排列） */
function respondersNeeded(table, fromSeat) {
  const pending = [];
  for (let step = 1; step <= 3; step += 1) {
    const seat = (fromSeat + step) % 4;
    if (table.hands[seat].length > 0) pending.push(seat);
  }
  return pending;
}

/** 出牌。cards 为玩家选中的牌数组（已从手牌移除前校验合法性）。 */
export function playCards(table, seat, cards) {
  const levelRank = table.levelRank;
  const hand = table.hands[seat];

  // 牌必须属于本人且不重复：合法性由「识别 + 压牌」判定，不依赖枚举器恰好生成同一组牌
  if (!Array.isArray(cards) || cards.length === 0) {
    return { ok: false, reason: '请选择要出的牌' };
  }
  const idSet = new Set(cards.map((card) => card.id));
  if (idSet.size !== cards.length) {
    return { ok: false, reason: '选牌重复' };
  }
  const ownedIds = new Set(hand.map((card) => card.id));
  if (!cards.every((card) => ownedIds.has(card.id))) {
    return { ok: false, reason: '不是你的手牌' };
  }

  const combo = identify(cards, levelRank);
  if (!combo) {
    return { ok: false, reason: '无效牌型' };
  }

  if (table.current && table.lastPlay) {
    if (!canBeat(combo, table.lastPlay.combo, levelRank)) {
      return { ok: false, reason: '压不住当前牌' };
    }
  }

  // 从手牌移除
  table.hands[seat] = hand.filter((card) => !idSet.has(card.id));

  table.current = { seat, combo };
  table.lastPlay = { seat, combo };
  table.passes = 0;
  table.pending = respondersNeeded(table, seat);
  table.log.push({ seat, type: 'play', combo });

  // 报牌
  if (table.hands[seat].length <= 10 && !table.report[seat]) {
    table.report[seat] = true;
    table.log.push({ seat, type: 'report', count: table.hands[seat].length });
  }

  // 出完？
  if (table.hands[seat].length === 0) {
    table.finishedSeats.push(seat);
    table.log.push({ seat, type: 'finish', place: table.finishedSeats.length });

    // 天王炸收尾：立即结束本局
    if (combo.type === 'superBomb') {
      finishRemaining(table);
      return { ok: true, finished: true, place: table.finishedSeats.length, immediate: true };
    }

    // 最后一手保留在场：其余玩家（pending）仍可炸/压，全过后由出完者一方接风
    table.turn = nextSeat(seat);
    skipFinished(table);
    return { ok: true, finished: true, place: table.finishedSeats.length, nextTurn: table.turn };
  }

  table.turn = nextSeat(seat);
  skipFinished(table);
  return { ok: true };
}

/** 过牌。对手压场且能压时必须出牌（能压必须压）。 */
export function passTurn(table, seat) {
  if (mustPlay(table, seat)) {
    return { ok: false, reason: '能压必须压' };
  }
  table.passes += 1;
  table.log.push({ seat, type: 'pass' });

  if (table.pending?.length) {
    table.pending = table.pending.filter((pendingSeat) => pendingSeat !== seat);
  }

  // 本手牌的所有待响应玩家都过了 → 收轮
  if (!table.pending || table.pending.length === 0 || countActive(table) <= 1) {
    const winner = table.lastPlay?.seat;
    table.current = null;
    table.lastPlay = null;
    table.passes = 0;
    table.pending = [];
    table.round += 1;
    table.turn = leadAfterRound(table, winner, seat);
    skipFinished(table);
    return { ok: true, roundEnd: true, nextTurn: table.turn };
  }

  table.turn = nextSeat(seat);
  skipFinished(table);
  return { ok: true };
}

/** 收轮后确定首出权：出牌者仍在场则续出；已出完则由其对家接风，对家也出完才顺延 */
function leadAfterRound(table, winner, fallback) {
  if (winner === undefined) return nextSeat(fallback);
  if (table.hands[winner].length > 0) return winner;
  const teammate = (winner + 2) % 4;
  if (table.hands[teammate].length > 0) return teammate;
  for (let step = 1; step <= 4; step += 1) {
    const seat = (winner + step) % 4;
    if (table.hands[seat].length > 0) return seat;
  }
  return winner;
}

function countActive(table) {
  return [0, 1, 2, 3].filter((seat) => table.hands[seat].length > 0).length;
}

function skipFinished(table) {
  let guard = 0;
  while (table.hands[table.turn].length === 0 && countActive(table) > 0 && guard < 8) {
    table.turn = nextSeat(table.turn);
    guard += 1;
  }
}

function finishRemaining(table) {
  // 天王炸收尾：按剩余牌数补足名次
  const remaining = [0, 1, 2, 3]
    .filter((seat) => !table.finishedSeats.includes(seat))
    .sort((a, b) => table.hands[a].length - table.hands[b].length);
  for (const seat of remaining) {
    table.finishedSeats.push(seat);
  }
}

export function isTableOver(table) {
  const done = table.finishedSeats.length;
  if (done >= 2) {
    // 头游与二游同队（双下）立即终局；否则打满三游
    if (teamOf(table.finishedSeats[0]) === teamOf(table.finishedSeats[1])) return true;
    if (done >= 3) return true;
  }
  return countActive(table) <= 1;
}

/** 对局结果：{ places: [头游, 二游, 三游, 末游], winnerTeam, levelUp } */
export function tableResult(table) {
  const places = [...table.finishedSeats];
  // 未出完的按剩余牌数补足
  const remaining = [0, 1, 2, 3].filter((seat) => !places.includes(seat));
  remaining.sort((a, b) => table.hands[a].length - table.hands[b].length);
  for (const seat of remaining) {
    places.push(seat);
  }

  const first = places[0];
  const winnerTeam = teamOf(first);
  let levelUp = 1;
  if (places[1] !== undefined && teamOf(places[1]) === winnerTeam) {
    levelUp = 3; // 头游+二游
  } else if (places[2] !== undefined && teamOf(places[2]) === winnerTeam) {
    levelUp = 2; // 头游+三游
  }

  return { places, winnerTeam, levelUp };
}
