/**
 * UNO 纯 AI 决策。
 *
 * 输入只包含当前 AI 的手牌、各玩家手牌数量、方向及公开弃牌。
 * 不读取其他玩家的手牌内容，也不会修改传入状态或牌对象。
 */

export const UNO_COLORS = ['red', 'yellow', 'green', 'blue'];

const NUMBER = 'N';
const SKIP = 'S';
const REVERSE = 'R';
const DRAW2 = 'D2';
const WILD = 'W';
const WILD4 = 'W4';
const ACTION_TYPES = new Set([SKIP, REVERSE, DRAW2]);
const WILD_TYPES = new Set([WILD, WILD4]);

const mod = (value, divisor) => ((value % divisor) + divisor) % divisor;
const normalizedLevel = (level) => [1, 2, 3].includes(Number(level)) ? Number(level) : 2;
const isWild = (card) => WILD_TYPES.has(card.type);

/** 与 unoGame.js 的公开跟牌规则保持一致；传入手牌时同时校验 +4 是否还有其他同色牌 */
export function canPlayUnoCard(card, top, hand = null) {
  if (!top) return true;
  if (card.type === WILD4 && Array.isArray(hand)) {
    const requiredColor = top.chosenColor || top.color;
    if (requiredColor && hand.some((other) => other.id !== card.id && other.color === requiredColor)) {
      return false;
    }
  }
  if (card.color === 'black') return true;
  if (card.type === NUMBER && top.type === NUMBER) {
    return card.color === top.color || card.value === top.value;
  }
  if (card.type === NUMBER && ACTION_TYPES.has(top.type)) {
    return card.color === top.color;
  }
  if (top.type === WILD || top.type === WILD4) {
    return card.color === top.chosenColor;
  }
  if (ACTION_TYPES.has(card.type)) {
    return card.color === top.color || card.type === top.type;
  }
  return false;
}

function ownHand(state, player) {
  return state.hand || state.hands?.[player] || [];
}

function publicTop(state) {
  return state.top || state.discard?.[state.discard.length - 1] || null;
}

function handCounts(state) {
  if (Array.isArray(state.handCounts)) return state.handCounts;
  // 只读取 length；牌面内容不属于 AI 输入。
  return Array.isArray(state.hands) ? state.hands.map((hand) => hand?.length || 0) : [];
}

function cardPoints(card) {
  if (card.type === NUMBER) return Number(card.value) || 0;
  if (isWild(card)) return 50;
  return 20;
}

function withoutCard(hand, card) {
  const identityIndex = hand.indexOf(card);
  const index = identityIndex >= 0 ? identityIndex : hand.findIndex((candidate) => candidate.id === card.id);
  return index < 0 ? [...hand] : hand.filter((_, i) => i !== index);
}

function effectiveTop(card, chosenColor) {
  return { ...card, chosenColor: isWild(card) ? chosenColor : card.color };
}

/**
 * 功能牌的实际受害者。反转先改变方向；两人反转与跳过一样作用于对手。
 * 该函数只用手牌数量，不推测任何对手的牌面。
 */
function effectInfo(state, player, card, playerCount) {
  const direction = state.direction === -1 ? -1 : 1;
  const naturalNext = mod(player + direction, playerCount);
  if (card.type === REVERSE) {
    return {
      target: mod(player - direction, playerCount),
      kind: playerCount === 2 ? 'skip' : 'reverse'
    };
  }
  if (card.type === SKIP) return { target: naturalNext, kind: 'skip' };
  if (card.type === DRAW2) return { target: naturalNext, kind: 'draw2' };
  if (card.type === WILD4) return { target: naturalNext, kind: 'draw4' };
  return { target: null, kind: 'none' };
}

function attackScore(targetCount, kind, level) {
  if (targetCount == null) return 0;
  const close = targetCount === 1 ? 1 : targetCount === 2 ? 0.48 : 0.08 / Math.max(1, targetCount - 2);
  const level3 = level === 3;
  if (kind === 'draw4') return (level3 ? 400 : 310) * close;
  if (kind === 'draw2') return (level3 ? 350 : 270) * close;
  if (kind === 'skip' || kind === 'reverse') return (level3 ? 285 : 190) * close;
  return 0;
}

function matchingLinks(hand) {
  let links = 0;
  let connectedCards = 0;
  for (let i = 0; i < hand.length; i += 1) {
    let connected = false;
    for (let j = i + 1; j < hand.length; j += 1) {
      const a = hand[i];
      const b = hand[j];
      const sameColor = a.color !== 'black' && a.color === b.color;
      const sameNumber = a.type === NUMBER && b.type === NUMBER && a.value === b.value;
      const sameAction = ACTION_TYPES.has(a.type) && a.type === b.type;
      if (sameColor || sameNumber || sameAction) {
        links += sameColor ? 2 : 3;
        connected = true;
      }
    }
    if (connected) connectedCards += 1;
  }
  return { links, connectedCards };
}

/** 剩余手牌在当前弃牌下的颜色、数字和功能连接性。 */
function handConnectivity(hand, top, level) {
  if (hand.length === 0) return 0;
  const playable = hand.filter((card) => canPlayUnoCard(card, top));
  const { links, connectedCards } = matchingLinks(hand);
  const colorCounts = Object.fromEntries(UNO_COLORS.map((color) => [color, 0]));
  for (const card of hand) {
    if (colorCounts[card.color] != null) colorCounts[card.color] += 1;
  }
  const strongestColor = Math.max(...Object.values(colorCounts));
  const wildReserve = hand.filter(isWild).length;
  const pipBurden = hand.reduce((sum, card) => sum + cardPoints(card), 0);

  return playable.length * (level === 3 ? 18 : 14)
    + links * 3
    + connectedCards * 4
    + strongestColor * (level === 3 ? 4 : 3)
    + (level === 3 ? wildReserve * 16 : 0)
    - pipBurden * 0.3
    - hand.length * 2;
}

function sequencePotential(hand, first) {
  const rest = withoutCard(hand, first);
  const followups = rest.filter((card) => canPlayUnoCard(card, effectiveTop(first, first.color)));
  let bestSecondFollowups = 0;
  for (const second of followups) {
    const afterSecond = withoutCard(rest, second);
    const top = effectiveTop(second, second.color);
    bestSecondFollowups = Math.max(bestSecondFollowups, afterSecond.filter((card) => canPlayUnoCard(card, top)).length);
  }
  return { followups: followups.length, bestSecondFollowups };
}

/**
 * 选色不仅统计张数，还比较立即可出、高点/功能卸载以及后续连出。
 */
function colorScore(hand, color, level) {
  const colored = hand.filter((card) => card.color === color);
  const wildTop = { color: 'black', type: WILD, chosenColor: color };
  const playable = hand.filter((card) => canPlayUnoCard(card, wildTop));
  const unload = colored.reduce((sum, card) => sum + cardPoints(card), 0);
  const actionUnload = colored.filter((card) => ACTION_TYPES.has(card.type)).length;
  const { links } = matchingLinks(colored);
  let totalFollowups = 0;
  let bestFollowups = 0;
  let bestSecondFollowups = 0;
  for (const first of colored) {
    const potential = sequencePotential(hand, first);
    totalFollowups += potential.followups;
    bestFollowups = Math.max(bestFollowups, potential.followups);
    bestSecondFollowups = Math.max(bestSecondFollowups, potential.bestSecondFollowups);
  }

  if (level <= 1) return colored.length * 100;
  if (level === 2) {
    return colored.length * 9 + playable.length * 8 + unload * 0.45
      + actionUnload * 5 + bestFollowups * 9 + links * 2;
  }
  return colored.length * 4 + playable.length * 15 + unload * 1.1
    + actionUnload * 12 + totalFollowups * 3 + bestFollowups * 20
    + bestSecondFollowups * 14 + links * 3;
}

function rankedColors(hand, level) {
  return UNO_COLORS.map((color, index) => ({ color, index, score: colorScore(hand, color, level) }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
}

/** 为已经打出的万能牌选色；hand 应包含打出万能牌后的剩余手牌。 */
export function chooseUnoColor(hand, level = 2, rng = Math.random) {
  const strength = normalizedLevel(level);
  const ranked = rankedColors(Array.isArray(hand) ? hand : [], strength);
  if (strength === 1 && ranked.length > 1 && ranked[0].score === ranked[1].score) {
    const tied = ranked.filter((entry) => entry.score === ranked[0].score);
    return tied[Math.min(tied.length - 1, Math.floor(rng() * tied.length))].color;
  }
  return ranked[0].color;
}

function levelOneScore(card) {
  if (card.type === WILD4) return 100;
  if (card.type === WILD) return 50;
  if (ACTION_TYPES.has(card.type)) return 30;
  if (card.type === NUMBER) return Number(card.value) || 0;
  return 0;
}

function strategicScore(state, player, card, chosenColor, level, playerCount, hasColoredAlternative) {
  const hand = ownHand(state, player);
  const remaining = withoutCard(hand, card);
  const counts = handCounts(state);
  const top = effectiveTop(card, chosenColor);
  let score;

  if (level === 2) {
    if (card.type === NUMBER) score = 38 + (Number(card.value) || 0) * 2;
    else if (card.type === DRAW2) score = 58;
    else if (ACTION_TYPES.has(card.type)) score = 48;
    else score = card.type === WILD4 ? 24 : 18;
  } else {
    if (card.type === NUMBER) score = 48 + (Number(card.value) || 0) * 1.6;
    else if (card.type === DRAW2) score = 82;
    else if (ACTION_TYPES.has(card.type)) score = 68;
    else score = card.type === WILD4 ? 18 : 8;
  }

  // 有可出的有色牌时，万能牌主要用于应急或明确的近胜攻击。
  if (isWild(card) && hasColoredAlternative) score -= card.type === WILD4 ? 120 : 155;

  // 进阶档看自然下家；大师档看功能效果实际作用的人（含反转后的目标）。
  const direction = state.direction === -1 ? -1 : 1;
  const naturalNext = mod(player + direction, playerCount);
  const effect = level === 3
    ? effectInfo(state, player, card, playerCount)
    : {
      target: ACTION_TYPES.has(card.type) || card.type === WILD4 ? naturalNext : null,
      kind: card.type === DRAW2 ? 'draw2' : card.type === WILD4 ? 'draw4'
        : card.type === SKIP || card.type === REVERSE ? 'skip' : 'none'
    };
  score += attackScore(effect.target == null ? null : counts[effect.target], effect.kind, level);

  score += handConnectivity(remaining, top, level);
  if (isWild(card)) score += colorScore(remaining, chosenColor, level) * (level === 3 ? 0.8 : 0.45);
  if (remaining.length === 0) score += 100000;
  else if (remaining.length === 1) score += 55;
  return score;
}

/**
 * 选择一张合法牌。
 * 返回 { card, chosenColor }；无牌可出返回 null。card 是原手牌中的对象，函数本身不写回它。
 */
export function chooseUnoMove(state, player = state.current ?? 1, level = 2, rng = Math.random) {
  const strength = normalizedLevel(level);
  const hand = ownHand(state, player);
  const top = publicTop(state);
  const playable = hand.filter((card) => canPlayUnoCard(card, top, hand));
  if (playable.length === 0) return null;
  const playerCount = Math.max(2, Number(state.playerCount) || state.hands?.length || state.handCounts?.length || 2);
  const hasColoredAlternative = playable.some((card) => !isWild(card));
  const candidates = [];

  for (let handIndex = 0; handIndex < hand.length; handIndex += 1) {
    const card = hand[handIndex];
    if (!canPlayUnoCard(card, top, hand)) continue;
    const colors = isWild(card) ? UNO_COLORS : [card.color];
    for (const chosenColor of colors) {
      let score;
      if (strength === 1) {
        const colorTieBreak = isWild(card) ? colorScore(withoutCard(hand, card), chosenColor, 1) * 0.001 : 0;
        score = levelOneScore(card) + colorTieBreak + rng() * 0.0001;
      } else {
        score = strategicScore(state, player, card, chosenColor, strength, playerCount, hasColoredAlternative);
      }
      candidates.push({ card, chosenColor, score, handIndex });
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.handIndex - b.handIndex || UNO_COLORS.indexOf(a.chosenColor) - UNO_COLORS.indexOf(b.chosenColor));
  const best = candidates[0];
  return { card: best.card, chosenColor: best.chosenColor };
}
