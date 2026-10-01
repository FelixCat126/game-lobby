/**
 * 掼蛋单局状态机（table.js）
 *
 * - 4 人 2v2（0/2 一队，1/3 一队），逆时针出牌。
 * - 能压必须压（对非队友），队友的牌可自由过。
 * - 连续 3 家过 → 本轮结束，最后出牌者获首出权；出完即头游/二游/三游/末游。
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
    passes: 0,           // 连续过牌数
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

/** 当前玩家是否必须出牌（非队友压场时能压必须压） */
export function mustPlay(table) {
  const { turn, current, lastPlay } = table;
  if (!current || !lastPlay) return false;
  if (lastPlay.seat === turn) return false;
  if (isTeammate(lastPlay.seat, turn)) return false;
  return true;
}

/** 当前玩家的合法出牌列表 */
export function legalPlays(table, seat = table.turn) {
  const hand = table.hands[seat];
  const levelRank = table.levelRank;
  if (table.current && table.lastPlay) {
    const beats = enumerateBeats(hand, table.lastPlay.combo, levelRank);
    // 队友压场时可自由过，但这里仍返回能压的（由 UI 决定是否出过牌按钮）
    return beats;
  }
  return enumerateMoves(hand, levelRank);
}

/** 出牌。cards 为玩家选中的牌数组（已从手牌移除前校验合法性）。 */
export function playCards(table, seat, cards) {
  const levelRank = table.levelRank;
  const hand = table.hands[seat];

  const combo = identify(cards, levelRank);
  if (!combo) {
    return { ok: false, reason: '无效牌型' };
  }

  // 能压必须压（非队友压场时）
  if (table.current && table.lastPlay && !isTeammate(table.lastPlay.seat, seat)) {
    const beats = enumerateBeats(hand, table.lastPlay.combo, levelRank);
    const legal = beats.some((beat) => sameCards(beat.cards, cards));
    if (!legal) {
      return { ok: false, reason: '能压必须压' };
    }
  } else if (table.current && table.lastPlay) {
    // 队友压场：仍需能压才能跟（否则只能过）
    const beats = enumerateBeats(hand, table.lastPlay.combo, levelRank);
    const legal = beats.some((beat) => sameCards(beat.cards, cards));
    if (!legal) {
      return { ok: false, reason: '压不住队友的牌，请选择「过」' };
    }
  } else {
    // 首出：任意合法牌型
    const all = enumerateMoves(hand, levelRank);
    const legal = all.some((move) => sameCards(move.cards, cards));
    if (!legal) {
      return { ok: false, reason: '无效出牌' };
    }
  }

  // 从手牌移除
  const cardIds = new Set(cards.map((card) => card.id));
  table.hands[seat] = hand.filter((card) => !cardIds.has(card.id));

  table.current = { seat, combo };
  table.lastPlay = { seat, combo };
  table.passes = 0;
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

    // 头游后其队友继续；头游固定下一家出牌
    if (table.finishedSeats.length === 1) {
      table.turn = nextSeat(seat);
      table.current = null;
      table.lastPlay = null;
      table.passes = 0;
      return { ok: true, finished: true, place: 1, nextTurn: table.turn };
    }

    // 二游/三游后照常轮转
    table.turn = nextSeat(seat);
    skipFinished(table);
    return { ok: true, finished: true, place: table.finishedSeats.length };
  }

  table.turn = nextSeat(seat);
  skipFinished(table);
  return { ok: true };
}

/** 过牌。能压必须压时不允许过（非队友压场且能压）。 */
export function passTurn(table, seat) {
  if (mustPlay(table) && table.turn === seat) {
    const beats = enumerateBeats(table.hands[seat], table.lastPlay.combo, table.levelRank);
    if (beats.length > 0) {
      return { ok: false, reason: '能压必须压' };
    }
  }

  table.passes += 1;
  table.log.push({ seat, type: 'pass' });

  // 连续 3 家过 → 本轮结束
  const activeSeats = [0, 1, 2, 3].filter((s) => table.hands[s].length > 0 || table.finishedSeats.includes(s) === false);
  if (table.passes >= 3 || countActive(table) <= 1) {
    const winner = table.lastPlay?.seat;
    table.current = null;
    table.lastPlay = null;
    table.passes = 0;
    table.round += 1;
    table.turn = winner !== undefined ? winner : nextSeat(seat);
    skipFinished(table);
    return { ok: true, roundEnd: true, nextTurn: table.turn };
  }

  table.turn = nextSeat(seat);
  skipFinished(table);
  return { ok: true };
}

function sameCards(a, b) {
  if (a.length !== b.length) return false;
  const idsA = a.map((card) => card.id).sort((x, y) => x - y);
  const idsB = b.map((card) => card.id).sort((x, y) => x - y);
  return idsA.every((id, index) => id === idsB[index]);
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
  return table.finishedSeats.length >= 3 || countActive(table) <= 1;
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
