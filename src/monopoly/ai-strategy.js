import {
  LOAN_INSTALLMENT,
  getGroupProperties,
  getHouseCost,
  getPlayerProperties,
  getRedeemCost,
  getRent,
  stockValue
} from './engine.js?v=a221cb27ad0c';
import { GROUPS } from './data.js?v=5338b3d2fa5d';

export const AI_LEVELS = Object.freeze(['easy', 'normal', 'hard']);

// 两颗公平骰子的公开概率；估值不会读取或推进 state.rng。
export const DICE_PROBABILITIES = Object.freeze({
  2: 1 / 36,
  3: 2 / 36,
  4: 3 / 36,
  5: 4 / 36,
  6: 5 / 36,
  7: 6 / 36,
  8: 5 / 36,
  9: 4 / 36,
  10: 3 / 36,
  11: 2 / 36,
  12: 1 / 36
});

const DICE_SUMS = Object.freeze(Object.keys(DICE_PROBABILITIES).map(Number));
const JAIL_CARD_VALUE = 50;

export function normalizeAiLevel(level) {
  const value = typeof level === 'object' && level !== null ? level.level : level;
  return AI_LEVELS.includes(value) ? value : 'normal';
}

/**
 * 入门档的“失误”由独立随机源或公开状态的稳定哈希产生。
 * 这里刻意不调用 state.rng，避免策略选择改变骰子、事件和牌堆序列。
 */
export function strategyRandom(state, playerId, key, level = 'normal') {
  const options = typeof level === 'object' && level !== null ? level : null;
  const supplied = options?.random ?? options?.rng;
  if (typeof supplied === 'function') {
    const value = Number(supplied());
    return Number.isFinite(value) ? Math.max(0, Math.min(0.999999999, value)) : 0.5;
  }
  const player = state.players[playerId];
  const signature = [
    key,
    state.round,
    state.current,
    state.phase,
    player?.position,
    player?.cash,
    state.board.map((tile) => `${tile.owner ?? '-'}:${tile.houses ?? 0}:${tile.mortgaged ? 1 : 0}`).join('|')
  ].join(':');
  let hash = 2166136261;
  for (let index = 0; index < signature.length; index += 1) {
    hash ^= signature.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  hash ^= hash >>> 16;
  return (hash >>> 0) / 4294967296;
}

/** 只复制估值所需的状态；任何投影修改都不会触及原对象。 */
export function cloneMonopolyView(state) {
  return {
    ...state,
    board: state.board.map((tile) => ({ ...tile })),
    players: state.players.map((player) => ({
      ...player,
      items: [...(player.items ?? [])],
      holdings: { ...(player.holdings ?? {}) }
    }))
  };
}

function ownable(tile) {
  return tile && ['street', 'station', 'utility'].includes(tile.type);
}

/** 某一玩家下一次双骰行动的逐点租金暴露。 */
export function rentExposureDetails(state, playerId, position = state.players[playerId]?.position) {
  const bySum = {};
  let expected = 0;
  let worst = 0;
  if (!Number.isInteger(position) || !state.board.length) return { expected: 0, worst: 0, bySum };
  for (const sum of DICE_SUMS) {
    const index = (position + sum) % state.board.length;
    const tile = state.board[index];
    const rent = ownable(tile) && tile.owner !== null && tile.owner !== undefined && tile.owner !== playerId
      ? getRent(state, index, sum)
      : 0;
    const probability = DICE_PROBABILITIES[sum];
    bySum[sum] = { index, rent, probability, expected: rent * probability };
    expected += rent * probability;
    worst = Math.max(worst, rent);
  }
  return { expected, worst, bySum };
}

export function rentExposure(state, playerId, position = state.players[playerId]?.position) {
  return rentExposureDetails(state, playerId, position).expected;
}

/** 动态准备金同时考虑均值与单次高租金尾部风险。 */
export function hardReserve(state, playerId) {
  const player = state.players[playerId];
  if (!player) return 0;
  const exposure = rentExposureDetails(state, playerId);
  const shieldFactor = player.rentShields > 0 ? 0.5 : 1;
  const base = 90 + Math.min(180, state.round * 5);
  const loan = player.loan > 0 ? LOAN_INSTALLMENT : 0;
  const reserve = base + loan + (exposure.expected * 1.3 + exposure.worst * 0.18) * shieldFactor;
  return Math.max(90, Math.min(1100, Math.round(reserve)));
}

function expectedRentFromPayer(state, ownerId, payer) {
  if (!payer || payer.bankrupt || payer.hospitalTurns > 0 || payer.inJail) return 0;
  let expected = 0;
  for (const sum of DICE_SUMS) {
    const index = (payer.position + sum) % state.board.length;
    const tile = state.board[index];
    if (!ownable(tile) || tile.owner !== ownerId) continue;
    expected += getRent(state, index, sum) * DICE_PROBABILITIES[sum];
  }
  return expected;
}

/** 公开对手位置带来的下一轮预期租金收入。 */
export function expectedRentIncome(state, playerId) {
  return state.players.reduce((total, player) => {
    if (player.id === playerId || player.bankrupt) return total;
    return total + expectedRentFromPayer(state, playerId, player);
  }, 0);
}

function groupDevelopmentOption(state, playerId, group) {
  if (group === 'station' || group === 'utility') return 0;
  const tiles = getGroupProperties(state, group).filter((tile) => tile.type === 'street');
  if (!tiles.length) return 0;
  const owned = tiles.filter((tile) => tile.owner === playerId);
  const full = owned.length === tiles.length;
  const currentRent = tiles.reduce((total, tile) => total + getRent(state, state.board.indexOf(tile), 7), 0);

  if (full && tiles.every((tile) => !tile.mortgaged)) {
    const targetLevel = Math.min(3, Math.max(2, Math.min(...tiles.map((tile) => tile.houses)) + 1));
    const projectedRent = tiles.reduce((total, tile) => {
      const level = Math.max(tile.houses, targetLevel);
      return total + (tile.rents[level] ?? tile.rents[tile.rents.length - 1]);
    }, 0);
    const remainingCost = tiles.reduce((total, tile) => {
      const level = Math.max(tile.houses, targetLevel);
      return total + Math.max(0, level - tile.houses) * getHouseCost(state, playerId, tile);
    }, 0);
    return Math.max(0, (projectedRent - currentRent) * 0.65 - remainingCost * 0.35);
  }

  if (owned.length === tiles.length - 1) {
    const missing = tiles.find((tile) => tile.owner !== playerId);
    const availability = missing?.owner === null || missing?.owner === undefined ? 0.28 : 0.1;
    const projectedRent = tiles.reduce((total, tile) => total + (tile.rents[2] ?? 0), 0);
    const baseRent = tiles.reduce((total, tile) => total + (tile.rents[0] ?? 0), 0);
    const cost = tiles.reduce((total, tile) => total + getHouseCost(state, playerId, tile) * 2, 0);
    return Math.max(0, projectedRent - baseRent - cost * 0.5) * availability;
  }
  return 0;
}

/**
 * 组合价值 = 流动资产 + 物业/建筑折价值 + 当前租金收益
 * + 成套或准成套的开发资格 + 公开位置推导的预期租金。
 */
export function portfolioValue(state, playerId) {
  const player = state.players[playerId];
  if (!player || player.bankrupt) return 0;
  let value = player.cash + player.jailCards * JAIL_CARD_VALUE + stockValue(state, playerId);
  for (const tile of getPlayerProperties(state, playerId)) {
    const index = state.board.indexOf(tile);
    const base = tile.mortgaged ? Math.floor(tile.price / 2) : tile.price;
    const building = tile.type === 'street' ? tile.houses * tile.houseCost * 0.85 : 0;
    const yieldMultiple = tile.type === 'street' ? 2.4 : 2.1;
    value += base + building + getRent(state, index, 7) * yieldMultiple;
  }
  for (const group of Object.keys(GROUPS)) value += groupDevelopmentOption(state, playerId, group);
  value += expectedRentIncome(state, playerId) * 3;
  return value;
}

function ownsGroup(state, playerId, group) {
  const tiles = getGroupProperties(state, group);
  return tiles.length > 0 && tiles.every((tile) => tile.owner === playerId);
}

export function newlyCompletedGroups(before, after, playerId) {
  return Object.keys(GROUPS).filter((group) => {
    return !ownsGroup(before, playerId, group) && ownsGroup(after, playerId, group);
  });
}

/** 新成套后升至三房的公开租金威胁；低租金套组不施加额外惩罚。 */
export function developedGroupThreat(state, playerId, group) {
  if (group === 'station' || group === 'utility' || !ownsGroup(state, playerId, group)) return 0;
  const projected = cloneMonopolyView(state);
  const tiles = getGroupProperties(projected, group);
  let rentAtThree = 0;
  for (const tile of tiles) {
    if (tile.type !== 'street') return 0;
    tile.houses = Math.max(tile.houses, 3);
    tile.mortgaged = false;
    rentAtThree += getRent(projected, projected.board.indexOf(tile), 7);
  }
  if (rentAtThree < 650) return 0;
  const incrementalIncome = Math.max(0, expectedRentIncome(projected, playerId) - expectedRentIncome(state, playerId));
  return rentAtThree * 0.42 + incrementalIncome * 2;
}

function blockingValue(state, playerId, tileIndex) {
  const candidate = state.board[tileIndex];
  if (!candidate?.group || candidate.owner !== null && candidate.owner !== undefined) return 0;
  const tiles = getGroupProperties(state, candidate.group);
  let value = 0;
  for (const opponent of state.players) {
    if (opponent.id === playerId || opponent.bankrupt) continue;
    const others = tiles.filter((tile) => state.board.indexOf(tile) !== tileIndex);
    if (!others.length || !others.every((tile) => tile.owner === opponent.id)) continue;
    const completed = cloneMonopolyView(state);
    completed.board[tileIndex].owner = opponent.id;
    const opponentGain = Math.max(0, portfolioValue(completed, opponent.id) - portfolioValue(state, opponent.id));
    const threat = developedGroupThreat(completed, opponent.id, candidate.group);
    value = Math.max(value, opponentGain * 0.3 + threat * 0.45);
  }
  return value;
}

/** 购买与拍卖共用的风险调整估值及现金上限。 */
export function hardPropertyAssessment(state, playerId, tileIndex) {
  const player = state.players[playerId];
  const tile = state.board[tileIndex];
  if (!player || !ownable(tile)) {
    return { value: 0, cap: 0, reserve: 0, ownGain: 0, blocking: 0, liquidityRisk: 1 };
  }
  const before = portfolioValue(state, playerId);
  const acquired = cloneMonopolyView(state);
  acquired.board[tileIndex].owner = playerId;
  const ownGain = Math.max(0, portfolioValue(acquired, playerId) - before);
  const blocking = blockingValue(state, playerId, tileIndex);
  const rawValue = Math.max(tile.price * 0.55, ownGain + blocking);
  const reserve = hardReserve(state, playerId);
  const cashPressure = Math.max(0, Math.min(0.15, reserve / Math.max(1, player.cash) - 0.5));
  const liquidityRisk = Math.min(0.35, 0.04 + cashPressure + (tile.mortgaged ? 0.18 : 0));
  const value = Math.max(0, rawValue * (1 - liquidityRisk));
  const safeCash = Math.max(0, player.cash - Math.round(reserve * 0.8));
  const cap = Math.max(0, Math.floor(Math.min(value, safeCash)));
  return {
    value,
    cap,
    reserve,
    ownGain,
    blocking,
    liquidityRisk,
    exposure: rentExposure(state, playerId)
  };
}

export function hardPropertyValue(state, playerId, tileIndex) {
  return hardPropertyAssessment(state, playerId, tileIndex).value;
}

/** 建房与赎回共用同一组合增值模型，但由调用方执行真实引擎动作。 */
export function hardInvestmentAssessment(state, playerId, tileIndex, action) {
  const tile = state.board[tileIndex];
  const player = state.players[playerId];
  if (!tile || !player || tile.owner !== playerId || !['build', 'redeem'].includes(action)) {
    return { feasible: false, score: -Infinity, netGain: -Infinity, cost: 0 };
  }
  if (action === 'build' && (tile.type !== 'street' || tile.houses >= 5 || tile.mortgaged)) {
    return { feasible: false, score: -Infinity, netGain: -Infinity, cost: 0 };
  }
  if (action === 'redeem' && !tile.mortgaged) {
    return { feasible: false, score: -Infinity, netGain: -Infinity, cost: 0 };
  }
  const cost = action === 'build' ? getHouseCost(state, playerId, tile) : getRedeemCost(state, playerId, tile);
  const projected = cloneMonopolyView(state);
  if (action === 'build') projected.board[tileIndex].houses += 1;
  else projected.board[tileIndex].mortgaged = false;
  const gain = portfolioValue(projected, playerId) - portfolioValue(state, playerId);
  const netGain = gain - cost;
  const reserve = hardReserve(state, playerId);
  const cashAfter = player.cash - cost;
  const liquidityPenalty = Math.max(0, reserve - cashAfter) * 1.4;
  const score = netGain - liquidityPenalty;
  return {
    feasible: player.cash >= cost && cashAfter >= reserve * 0.9 && netGain >= -cost * 0.12,
    score,
    netGain,
    cost,
    cashAfter,
    reserve,
    gain
  };
}

function normalizedSide(side = {}) {
  const value = side && typeof side === 'object' ? side : {};
  return {
    cash: Number(value.cash ?? 0),
    tiles: Array.isArray(value.tiles) ? [...value.tiles] : [],
    jailCards: Number(value.jailCards ?? 0)
  };
}

/** 在复制投影上应用交易，原状态、牌堆指针和 RNG 均不变。 */
export function projectTrade(state, offer) {
  const projected = cloneMonopolyView(state);
  const give = normalizedSide(offer.give);
  const receive = normalizedSide(offer.receive);
  projected.players[offer.from].cash += receive.cash - give.cash;
  projected.players[offer.to].cash += give.cash - receive.cash;
  projected.players[offer.from].jailCards += receive.jailCards - give.jailCards;
  projected.players[offer.to].jailCards += give.jailCards - receive.jailCards;
  for (const index of give.tiles) projected.board[index].owner = offer.to;
  for (const index of receive.tiles) projected.board[index].owner = offer.from;
  return projected;
}

function validTradeProjection(state, offer, aiId) {
  if (!offer || offer.to !== aiId || offer.from === aiId) return false;
  const from = state.players[offer.from];
  const to = state.players[offer.to];
  if (!from || !to || from.bankrupt || to.bankrupt) return false;
  const give = normalizedSide(offer.give);
  const receive = normalizedSide(offer.receive);
  for (const side of [give, receive]) {
    if (!Number.isFinite(side.cash) || !Number.isFinite(side.jailCards) || side.cash < 0 || side.jailCards < 0) return false;
    if (new Set(side.tiles).size !== side.tiles.length) return false;
  }
  if (from.cash < give.cash || to.cash < receive.cash || from.jailCards < give.jailCards || to.jailCards < receive.jailCards) return false;
  const transferable = (index, owner) => {
    const tile = state.board[index];
    if (!ownable(tile) || tile.owner !== owner) return false;
    return tile.type !== 'street' || getGroupProperties(state, tile.group).every((item) => item.houses === 0);
  };
  return give.tiles.every((index) => transferable(index, offer.from))
    && receive.tiles.every((index) => transferable(index, offer.to));
}

/** 比较双方交易前后组合资格、预期租金和现金风险，全程纯计算。 */
export function evaluateHardTrade(state, offer, aiId) {
  if (!validTradeProjection(state, offer, aiId)) {
    return { accept: false, score: -Infinity, reason: '报价方向、资产或数量无效' };
  }
  const ai = state.players[aiId];
  const opponentId = offer.from;
  const after = projectTrade(state, offer);
  const reserve = hardReserve(state, aiId);
  const cashAfter = after.players[aiId].cash;
  if (cashAfter < 40) return { accept: false, score: -1000, reason: '大师 AI 需要保留偿债现金' };

  const ownDelta = portfolioValue(after, aiId) - portfolioValue(state, aiId);
  const opponentDelta = portfolioValue(after, opponentId) - portfolioValue(state, opponentId);
  const opponentGroups = newlyCompletedGroups(state, after, opponentId);
  const ownGroups = newlyCompletedGroups(state, after, aiId);
  const opponentLostGroups = newlyCompletedGroups(after, state, opponentId);
  const opponentThreat = opponentGroups.reduce((total, group) => total + developedGroupThreat(after, opponentId, group), 0);
  const lostOpponentThreat = opponentLostGroups.reduce((total, group) => total + developedGroupThreat(state, opponentId, group), 0);
  const ownThreat = ownGroups.reduce((total, group) => total + developedGroupThreat(after, aiId, group), 0);
  const beforeRisk = Math.max(0, reserve - ai.cash);
  const afterRisk = Math.max(0, reserve - cashAfter);
  const cashRiskDelta = afterRisk - beforeRisk;
  // 收购对手缺口地也有价值：除了自身组合增益，还计算让对手少成套的阻断收益
  const score = ownDelta - Math.max(0, opponentDelta) * 0.45 - opponentThreat + ownThreat * 0.25
    + lostOpponentThreat * 0.35 - cashRiskDelta * 1.4;
  const threshold = 20;
  const accept = score >= threshold;
  const result = {
    accept,
    score,
    ownDelta,
    opponentDelta,
    opponentThreat,
    cashAfter,
    reserve,
    reason: accept
      ? '大师 AI 认为交易后的组合与现金风险可接受'
      : opponentThreat > 0
        ? '拒绝账面小赚但让对手形成高开发套组的交易'
        : `交易后组合收益不足（估值差 ${Math.round(score)}，至少需要 ${threshold}）`
  };
  if (!accept && Number.isFinite(score) && opponentThreat === 0) {
    const cashGap = Math.max(threshold - score, Math.max(0, reserve - cashAfter) * 1.4);
    if (cashGap <= 150) {
      result.counter = { extraCash: Math.max(10, Math.ceil(cashGap / 10) * 10) };
      result.reason = `还需追加 $${result.counter.extraCash} 才能覆盖组合与现金风险`;
    }
  }
  return result;
}
