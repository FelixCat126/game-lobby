import {
  AUCTION_MIN_INCREMENT,
  LOAN_AMOUNT,
  LOAN_INSTALLMENT,
  buildHouse,
  buyStock,
  declareBankruptcy,
  executeTrade,
  getAuctionBidder,
  getGroupProperties,
  getHouseCost,
  getPlayerProperties,
  getPurchasePrice,
  getRedeemCost,
  getRent,
  mortgageProperty,
  netWorth,
  ownsFullGroup,
  sellHouse,
  sellStock,
  takeLoan,
  unmortgageProperty,
  useItem
} from './engine.js?v=242f30aae59d';
import { GROUPS } from './data.js?v=29214fc112a0';
import {
  evaluateHardTrade,
  cloneMonopolyView,
  hardInvestmentAssessment,
  hardPropertyAssessment,
  hardPropertyValue,
  hardReserve,
  normalizeAiLevel,
  portfolioValue,
  projectTrade,
  rentExposure,
  strategyRandom
} from './ai-strategy.js';

export const JAIL_CARD_VALUE = 50;

function dangerBonus(state, playerId) {
  let bonus = 0;
  for (const opponent of state.players) {
    if (opponent.id === playerId || opponent.bankrupt) continue;
    for (const group of Object.keys(GROUPS)) {
      if (group === 'station' || group === 'utility') continue;
      if (!ownsFullGroup(state, opponent.id, group)) continue;
      const houses = getGroupProperties(state, group).reduce((total, tile) => total + tile.houses, 0);
      if (houses >= 6) bonus = Math.max(bonus, 200);
      else if (houses >= 3) bonus = Math.max(bonus, 120);
    }
  }
  return bonus;
}

function reserveFor(state, playerId = state.current, level = 'normal') {
  const mode = normalizeAiLevel(level);
  if (mode === 'hard') return hardReserve(state, playerId);
  const normal = Math.min(240, 90 + state.round * 5) + dangerBonus(state, playerId);
  return mode === 'easy' ? normal + 80 : normal;
}

export function propertyValue(state, playerId, tileIndex, level = 'normal') {
  if (normalizeAiLevel(level) === 'hard') return hardPropertyValue(state, playerId, tileIndex);
  const tile = state.board[tileIndex];
  if (!tile) return 0;
  const own = getGroupProperties(state, tile.group).filter((item) => item.owner === playerId).length;
  const opponents = state.players.filter((player) => player.id !== playerId && !player.bankrupt);
  const enemyMax = Math.max(0, ...opponents.map((player) => {
    return getGroupProperties(state, tile.group).filter((item) => item.owner === player.id).length;
  }));
  const groupSize = getGroupProperties(state, tile.group).length;
  let value = tile.price;

  if (tile.type === 'station') return 130 + own * 65 + (enemyMax >= 2 ? 25 : 0);
  if (tile.type === 'utility') return 105 + own * 55;

  value += own * tile.price * 0.28;
  if (own === groupSize - 1) value += tile.price * 1.15;
  if (own === groupSize) value += tile.price * 1.45 + tile.rents[0] * 4;
  if (enemyMax === groupSize - 1) value += tile.price * 0.5;
  if (enemyMax === groupSize) value += tile.price * 0.2;
  if (tile.mortgaged) value -= Math.floor(tile.price / 2) * 0.45;
  return value;
}

export function shouldBuy(state, playerId, tileIndex, level = 'normal') {
  const mode = normalizeAiLevel(level);
  const player = state.players[playerId];
  const tile = state.board[tileIndex];
  if (!tile) return false;
  const price = getPurchasePrice(state, tile);
  if (player.cash < price) return false;
  if (mode === 'hard') {
    if (!['street', 'station', 'utility'].includes(tile.type) || tile.owner !== null && tile.owner !== undefined) return false;
    const assessment = hardPropertyAssessment(state, playerId, tileIndex);
    return assessment.value >= price && price <= assessment.cap;
  }
  const after = player.cash - price;
  const value = propertyValue(state, playerId, tileIndex, mode);
  const reserve = reserveFor(state, playerId, mode);
  if (mode === 'easy' && after < Math.max(35, reserve * 0.45)) return false;
  if (value >= price * 1.8 && after >= 35) {
    return mode !== 'easy' || strategyRandom(state, playerId, `buy-value:${tileIndex}`, level) >= 0.12;
  }
  if (after >= reserve) {
    return mode !== 'easy' || strategyRandom(state, playerId, `buy-reserve:${tileIndex}`, level) >= 0.16;
  }
  return price <= 120 && after >= reserve * 0.45;
}

// ---- 拍卖 ----

export function aiBid(state, playerId, level = 'normal') {
  const mode = normalizeAiLevel(level);
  const auction = state.auction;
  if (!auction || getAuctionBidder(state) !== playerId) return { pass: true };
  const player = state.players[playerId];
  const tileIndex = auction.tile;
  const tile = state.board[tileIndex];
  const assessment = mode === 'hard' ? hardPropertyAssessment(state, playerId, tileIndex) : null;
  const cap = mode === 'hard'
    ? assessment.cap
    : propertyValue(state, playerId, tileIndex, mode) * (mode === 'easy' ? 0.82 : 0.92);
  const minBid = Math.max(10, auction.currentBid + AUCTION_MIN_INCREMENT);
  const reserve = reserveFor(state, playerId, mode);
  if (minBid > cap) return { pass: true };
  if (player.cash - minBid < Math.round(reserve * (mode === 'hard' ? 0.8 : 0.6))) return { pass: true };
  if (player.cash < minBid) return { pass: true };
  if (mode === 'easy' && strategyRandom(state, playerId, `auction:${tileIndex}:${auction.currentBid}`, level) < 0.14) return { pass: true };
  const completesGroup = tile.group && getGroupProperties(state, tile.group).every((item) => item.owner === playerId || item === tile);
  const openingBonus = mode === 'hard' ? 20 : 30;
  const bid = completesGroup && auction.currentBid === 0 ? Math.min(Math.floor(cap), minBid + openingBonus) : minBid;
  return { pass: false, bid: Math.min(bid, player.cash) };
}

// ---- 抉择卡 ----

export function aiChooseCardOption(state, playerId, level = 'normal') {
  const mode = normalizeAiLevel(level);
  const pending = state.pendingChoice;
  if (!pending) return 1;
  if (pending.type === 'reroll') return 0;
  const player = state.players[playerId];
  const options = pending.card.options;
  let best = options.findIndex((option) => (option.cost ?? 0) <= player.cash);
  if (best === -1) best = 0;
  let bestScore = -Infinity;
  options.forEach((option, index) => {
    if ((option.cost ?? 0) > player.cash) return;
    let score = 0;
    if (option.effect === 'money') score = option.amount;
    else if (option.effect === 'venture') score = -option.cost + option.win * 0.5 - (player.cash - option.cost < reserveFor(state, playerId, mode) ? 90 : 0);
    else if (option.effect === 'buyJailCard') score = JAIL_CARD_VALUE + 35 - option.cost + (player.cash > 600 ? 40 : 0);
    else if (option.effect === 'institutionLoan') score = player.cash < 650 ? 190 : 35;
    else if (option.effect === 'institutionRepay') score = 80 - option.cost;
    else if (option.effect === 'institutionStockBuy') score = 125 - option.cost * 0.35;
    else if (option.effect === 'institutionStockSell') score = 95;
    else if (option.effect === 'institutionCourse') score = 125 - option.cost;
    else if (option.effect === 'institutionItem') score = 135 - option.cost;
    else if (option.effect === 'institutionBuild') {
      const investment = mode === 'hard' ? hardInvestmentAssessment(state, playerId, option.tile, 'build') : null;
      score = mode === 'hard' && Number.isFinite(investment?.netGain)
        ? 170 + investment.netGain - option.cost * 0.5
        : 230 - option.cost * 0.5;
    }
    else if (option.effect === 'advanceNearest') score = 48;
    else if (option.effect === 'drawCommunity') score = 45;
    else if (option.effect === 'move') score = option.steps > 0 ? 30 : 10;
    else if (option.effect === 'moveMoney') score = option.amount + (player.cash < 180 ? 60 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  });
  if (mode === 'easy' && options.length > 1 && strategyRandom(state, playerId, `choice:${pending.card.id ?? pending.tileIndex}`, level) < 0.28) {
    for (let offset = 1; offset <= options.length; offset += 1) {
      const index = (best + offset) % options.length;
      if ((options[index].cost ?? 0) <= player.cash) return index;
    }
  }
  return best;
}

// ---- 交易 ----

export function evaluateTrade(state, offer, aiId, level = 'normal') {
  const mode = normalizeAiLevel(level);
  if (mode === 'hard') return evaluateHardTrade(state, offer, aiId);
  if (offer.to !== aiId || offer.from === aiId) return { accept: false, score: -Infinity, reason: '报价方向无效' };
  const incoming = { cash: 0, tiles: [], jailCards: 0, ...offer.give };
  const outgoing = { cash: 0, tiles: [], jailCards: 0, ...offer.receive };
  const ai = state.players[aiId];
  if (!ai || ai.bankrupt) return { accept: false, score: -Infinity, reason: '对手已出局' };
  if (ai.cash - outgoing.cash < 40) return { accept: false, score: -1000, reason: '电脑需要保留现金' };

  let score = incoming.cash - outgoing.cash;
  score += (incoming.jailCards - outgoing.jailCards) * JAIL_CARD_VALUE;
  for (const index of incoming.tiles) score += propertyValue(state, aiId, index, mode);
  for (const index of outgoing.tiles) score -= propertyValue(state, aiId, index, mode);

  const threshold = (mode === 'easy' ? 45 : 25) + Math.max(0, outgoing.tiles.length - incoming.tiles.length) * 20;
  const accept = score >= threshold && (mode !== 'easy' || strategyRandom(state, aiId, `trade:${offer.from}:${score}`, level) >= 0.12);
  const result = {
    accept,
    score,
    reason: accept ? '电脑认为这笔交易划算' : `电脑觉得回报不够（估值差 ${Math.round(score)}，至少需要 ${threshold}）`
  };
  if (!accept && Number.isFinite(score)) {
    const gap = threshold - score;
    if (gap > 0 && gap <= 150) {
      result.counter = { extraCash: Math.ceil(gap / 10) * 10 };
      result.reason = `还差一些：你再追加 $${result.counter.extraCash} 现金即可成交`;
    }
  }
  return result;
}

function maybeTakeHardLoan(state, playerId) {
  const player = state.players[playerId];
  if (player.loan > 0 || player.cash < 0) return false;
  const reserve = hardReserve(state, playerId);
  for (const tile of getPlayerProperties(state, playerId)) {
    if (tile.type !== 'street' || tile.houses >= 5 || tile.mortgaged) continue;
    const group = getGroupProperties(state, tile.group);
    if (!ownsFullGroup(state, playerId, tile.group) || group.some((item) => item.mortgaged)) continue;
    const index = state.board.indexOf(tile);
    const projected = cloneMonopolyView(state);
    projected.players[playerId].cash += LOAN_AMOUNT;
    const assessment = hardInvestmentAssessment(projected, playerId, index, 'build');
    if (!assessment.feasible) continue;
    const cost = getHouseCost(state, playerId, tile);
    const short = cost - player.cash;
    if (short <= 0 || short > LOAN_AMOUNT) continue;
    const afterLoanCash = player.cash + LOAN_AMOUNT - cost;
    if (afterLoanCash < Math.round(reserve * 0.45)) continue;
    projected.board[index].houses += 1;
    const rentGain = getRent(projected, index, 7) - getRent(state, index, 7);
    // 两步评估：借款后的建造成本之外，还要覆盖至少两期贷款与风险准备金
    if (assessment.netGain + rentGain * 3 > LOAN_INSTALLMENT * 2 + 20) {
      takeLoan(state, playerId);
      return true;
    }
  }
  return false;
}

function aiManageHard(state, playerId) {
  // 赎回与建房都按同一组合净增值排序，且只执行估值为正的合法动作。
  for (let step = 0; step < 5; step += 1) {
    const candidates = getPlayerProperties(state, playerId)
      .filter((tile) => tile.mortgaged && ownsFullGroup(state, playerId, tile.group))
      .map((tile) => ({ tile, assessment: hardInvestmentAssessment(state, playerId, state.board.indexOf(tile), 'redeem') }))
      .filter((entry) => entry.assessment.feasible)
      .sort((a, b) => b.assessment.score - a.assessment.score);
    if (!candidates.length) break;
    const result = unmortgageProperty(state, playerId, state.board.indexOf(candidates[0].tile));
    if (!result.ok) break;
  }

  maybeTakeHardLoan(state, playerId);
  aiTradeStocks(state, playerId, 'hard');

  for (let step = 0; step < 8; step += 1) {
    const candidates = getPlayerProperties(state, playerId).filter((tile) => {
      if (tile.type !== 'street' || tile.houses >= 5 || !ownsFullGroup(state, playerId, tile.group)) return false;
      const group = getGroupProperties(state, tile.group);
      return !group.some((item) => item.mortgaged) && tile.houses === Math.min(...group.map((item) => item.houses));
    }).map((tile) => ({ tile, assessment: hardInvestmentAssessment(state, playerId, state.board.indexOf(tile), 'build') }))
      .filter((entry) => entry.assessment.feasible)
      .sort((a, b) => {
        const returnA = a.assessment.score / Math.max(1, a.assessment.cost);
        const returnB = b.assessment.score / Math.max(1, b.assessment.cost);
        return returnB - returnA;
      });
    if (!candidates.length) break;
    const result = buildHouse(state, playerId, state.board.indexOf(candidates[0].tile));
    if (!result.ok) break;
  }
}

export function aiManage(state, playerId, level = 'normal') {
  const mode = normalizeAiLevel(level);
  if (mode === 'hard') return aiManageHard(state, playerId);
  const player = state.players[playerId];
  const reserve = reserveFor(state, playerId, mode);

  for (const tile of getPlayerProperties(state, playerId)) {
    if (!tile.mortgaged || !ownsFullGroup(state, playerId, tile.group)) continue;
    const cost = getRedeemCost(state, playerId, tile);
    if (player.cash - cost >= reserve + 100) unmortgageProperty(state, playerId, state.board.indexOf(tile));
  }

  aiTradeStocks(state, playerId, mode);

  if (player.loan === 0) {
    const target = getPlayerProperties(state, playerId).find((tile) => {
      return tile.type === 'street' && ownsFullGroup(state, playerId, tile.group)
        && tile.houses < 5 && !getGroupProperties(state, tile.group).some((item) => item.mortgaged);
    });
    if (target) {
      const cost = getHouseCost(state, playerId, target);
      const short = cost - player.cash;
      if (short > 0 && short <= LOAN_AMOUNT && player.cash + LOAN_AMOUNT - cost >= Math.round(reserve * 0.5)) {
        takeLoan(state, playerId);
      }
    }
  }

  const maxBuilds = mode === 'easy' ? 3 : 8;
  for (let step = 0; step < maxBuilds; step += 1) {
    const candidates = getPlayerProperties(state, playerId).filter((tile) => {
      if (tile.type !== 'street' || tile.houses >= 5 || !ownsFullGroup(state, playerId, tile.group)) return false;
      const group = getGroupProperties(state, tile.group);
      if (group.some((item) => item.mortgaged)) return false;
      const cost = getHouseCost(state, playerId, tile);
      return tile.houses === Math.min(...group.map((item) => item.houses)) && player.cash - cost >= reserve;
    });
    if (candidates.length === 0) break;
    candidates.sort((a, b) => {
      const gainA = (a.rents[a.houses + 1] - a.rents[a.houses]) / getHouseCost(state, playerId, a);
      const gainB = (b.rents[b.houses + 1] - b.rents[b.houses]) / getHouseCost(state, playerId, b);
      return gainB - gainA;
    });
    if (mode === 'easy' && strategyRandom(state, playerId, `build:${step}:${state.board.indexOf(candidates[0])}`, level) < 0.16) break;
    const chosen = candidates[0];
    const result = buildHouse(state, playerId, state.board.indexOf(chosen));
    if (!result.ok) break;
  }
}

export function aiResolveDebt(state, playerId, level = 'normal') {
  const mode = normalizeAiLevel(level);
  for (let step = 0; step < 60 && state.debt?.player === playerId; step += 1) {
    const player = state.players[playerId];
    // 股票全额变现无损耗，优先卖出
    const holding = state.stocks.find((stock) => (player.holdings[stock.id]?.shares ?? 0) > 0);
    if (holding) {
      sellStock(state, playerId, holding.id, player.holdings[holding.id].shares);
      continue;
    }
    const properties = getPlayerProperties(state, playerId);
    // 优先抵押孤立低产物业，避免为了偿债直接拆散高租金核心组
    const mortgageable = properties.filter((tile) => {
      if (tile.mortgaged) return false;
      return tile.type !== 'street' || getGroupProperties(state, tile.group).every((item) => item.houses === 0);
    });
    if (mortgageable.length > 0) {
      mortgageable.sort((a, b) => {
        const coreA = ownsFullGroup(state, playerId, a.group) ? 1 : 0;
        const coreB = ownsFullGroup(state, playerId, b.group) ? 1 : 0;
        const devA = a.houses > 0 ? 1 : 0;
        const devB = b.houses > 0 ? 1 : 0;
        return devA - devB || coreA - coreB
          || propertyValue(state, playerId, state.board.indexOf(a), mode) - propertyValue(state, playerId, state.board.indexOf(b), mode);
      });
      mortgageProperty(state, playerId, state.board.indexOf(mortgageable[0]));
      continue;
    }
    const sellable = properties.filter((tile) => {
      if (tile.houses <= 0) return false;
      const group = getGroupProperties(state, tile.group);
      return tile.houses === Math.max(...group.map((item) => item.houses));
    });
    if (sellable.length > 0) {
      sellable.sort((a, b) => {
        const lossA = a.rents[a.houses] - a.rents[a.houses - 1];
        const lossB = b.rents[b.houses] - b.rents[b.houses - 1];
        return lossA - lossB;
      });
      sellHouse(state, playerId, state.board.indexOf(sellable[0]));
      continue;
    }

    const fallbackMortgage = properties.filter((tile) => !tile.mortgaged);
    if (fallbackMortgage.length > 0) {
      mortgageProperty(state, playerId, state.board.indexOf(fallbackMortgage[0]));
      continue;
    }
    declareBankruptcy(state, playerId);
  }
  if (state.debt?.player === playerId) declareBankruptcy(state, playerId);
}

function createSmartTradeProposal(state, aiId, { includeHuman = false } = {}) {
  const ai = state.players[aiId];
  const reserve = hardReserve(state, aiId);
  const ownTiles = getPlayerProperties(state, aiId)
    .filter((tile) => tile.houses === 0 && getGroupProperties(state, tile.group).every((item) => item.houses === 0))
    .sort((a, b) => propertyValue(state, aiId, state.board.indexOf(a), 'hard') - propertyValue(state, aiId, state.board.indexOf(b), 'hard'))
    .slice(0, 2);

  const offers = [];
  for (const tile of state.board) {
    const owner = tile.owner !== null && tile.owner !== undefined ? state.players[tile.owner] : null;
    if (!owner || owner.id === aiId || owner.bankrupt || (!includeHuman && owner.id === 0)) continue;
    if (tile.type === 'street' && getGroupProperties(state, tile.group).some((item) => item.houses > 0)) continue;
    const tileIndex = state.board.indexOf(tile);
    const assessment = hardPropertyAssessment(state, aiId, tileIndex);
    if (assessment.value <= 0) continue;

    const makeOffer = (giveCash, giveTiles) => ({
      from: aiId,
      to: owner.id,
      give: { cash: giveCash, tiles: giveTiles, jailCards: 0 },
      receive: { cash: 0, tiles: [tileIndex], jailCards: 0 }
    });
    const cash = Math.max(10, Math.ceil((assessment.value * 0.72 + 20) / 10) * 10);
    const candidates = [makeOffer(Math.min(cash, assessment.cap), [])];
    if (ownTiles.length) {
      const swapCash = Math.max(0, Math.ceil((assessment.value - propertyValue(state, aiId, state.board.indexOf(ownTiles[0]), 'hard') + 25) / 10) * 10);
      candidates.push(makeOffer(swapCash, [state.board.indexOf(ownTiles[0])]));
    }

    for (const offer of candidates) {
      const evaluation = evaluateHardTrade(state, offer, owner.id);
      if (!evaluation.accept) continue;
      if (ai.cash - offer.give.cash < Math.round(reserve * 0.5)) continue;
      offers.push({ offer, score: evaluation.score });
    }
  }
  offers.sort((a, b) => b.score - a.score);
  return offers[0]?.offer ?? null;
}

export function createAiTradeProposal(state, aiId, level = 'normal') {
  const mode = normalizeAiLevel(level);
  if (mode === 'hard') {
    const smart = createSmartTradeProposal(state, aiId, { includeHuman: true });
    if (smart) return smart;
  }
  if (!['roll', 'end'].includes(state.phase) || state.debt || state.round < 3) return null;
  const human = state.players[0];
  const ai = state.players[aiId];
  if (!human || human.bankrupt || ai.bankrupt) return null;
  const reserve = reserveFor(state, aiId, mode);

  const candidates = getPlayerProperties(state, 0).filter((tile) => {
    if (tile.type !== 'street' || tile.houses > 0) return false;
    const group = getGroupProperties(state, tile.group);
    if (group.some((item) => item.houses > 0)) return false;
    return group.filter((item) => item.owner === aiId).length === group.length - 1;
  });
  candidates.sort((a, b) => {
    return propertyValue(state, aiId, state.board.indexOf(b), mode) - propertyValue(state, aiId, state.board.indexOf(a), mode);
  });
  const tile = candidates[0];
  if (!tile) return null;
  const tileIndex = state.board.indexOf(tile);
  const assessment = mode === 'hard' ? hardPropertyAssessment(state, aiId, tileIndex) : null;
  const value = assessment?.value ?? propertyValue(state, aiId, tileIndex, mode);
  const cash = mode === 'hard'
    ? Math.floor(Math.min(assessment.cap, Math.max(tile.price * 1.15, value * 0.72)) / 10) * 10
    : Math.ceil(tile.price * 1.3 + 25 + state.round * 2);
  if (cash < 10 || ai.cash - cash < (mode === 'hard' ? Math.round(reserve * 0.8) : reserve)) return null;
  if (mode === 'hard' && cash > assessment.cap) return null;
  const offer = { from: aiId, to: 0, give: { cash, tiles: [], jailCards: 0 }, receive: { cash: 0, tiles: [tileIndex], jailCards: 0 } };
  if (value < cash + 20) return null;
  return offer;
}

// AI ↔ AI 私下交易：用现金收购缺口物业完成成套
export function createAiToAiTrade(state, aiId, level = 'normal') {
  const mode = normalizeAiLevel(level);
  if (mode === 'hard') {
    const smart = createSmartTradeProposal(state, aiId, { includeHuman: false });
    if (smart) return smart;
  }
  if (!['roll', 'end'].includes(state.phase) || state.debt || state.round < 2) return null;
  const ai = state.players[aiId];
  if (!ai || ai.bankrupt) return null;
  const reserve = reserveFor(state, aiId, mode);

  const gaps = [];
  for (const [group, meta] of Object.entries(GROUPS)) {
    if (group === 'station' || group === 'utility') continue;
    const tiles = getGroupProperties(state, group);
    const mine = tiles.filter((tile) => tile.owner === aiId);
    if (mine.length !== tiles.length - 1 || tiles.some((tile) => tile.houses > 0)) continue;
    const missing = tiles.find((tile) => tile.owner !== aiId);
    if (missing.owner === null || missing.owner === 0) continue;
    const holder = state.players[missing.owner];
    if (!holder || holder.bankrupt) continue;
    gaps.push({ tile: missing, tileIndex: state.board.indexOf(missing), holder });
  }
  gaps.sort((a, b) => propertyValue(state, aiId, b.tileIndex, mode) - propertyValue(state, aiId, a.tileIndex, mode));

  for (const gap of gaps) {
    if (mode === 'hard') {
      const assessment = hardPropertyAssessment(state, aiId, gap.tileIndex);
      const withoutCash = {
        from: aiId,
        to: gap.holder.id,
        give: { cash: 0, tiles: [], jailCards: 0 },
        receive: { cash: 0, tiles: [gap.tileIndex], jailCards: 0 }
      };
      const holderLoss = portfolioValue(state, gap.holder.id) - portfolioValue(projectTrade(state, withoutCash), gap.holder.id);
      const firstCash = Math.max(10, Math.ceil((holderLoss + 25) / 10) * 10);
      const lastCash = Math.min(assessment.cap, Math.floor(assessment.value - 15));
      for (let cash = firstCash; cash <= lastCash; cash += 20) {
        const offer = {
          from: aiId,
          to: gap.holder.id,
          give: { cash, tiles: [], jailCards: 0 },
          receive: { cash: 0, tiles: [gap.tileIndex], jailCards: 0 }
        };
        if (evaluateHardTrade(state, offer, gap.holder.id).accept) return offer;
      }
      continue;
    }
    const valueForMe = propertyValue(state, aiId, gap.tileIndex, mode);
    const valueForHolder = propertyValue(state, gap.holder.id, gap.tileIndex, mode);
    const cash = Math.ceil((valueForHolder * 1.25 + 20) / 10) * 10;
    if (cash + 15 > valueForMe) continue;
    if (ai.cash - cash < reserve) continue;
    if (cash < valueForHolder + 25) continue;
    return {
      from: aiId,
      to: gap.holder.id,
      give: { cash, tiles: [], jailCards: 0 },
      receive: { cash: 0, tiles: [gap.tileIndex], jailCards: 0 }
    };
  }
  return null;
}

export function executeAiToAiTrade(state, offer, level = 'normal') {
  const mode = normalizeAiLevel(level);
  if (mode === 'hard') {
    const evaluation = evaluateHardTrade(state, offer, offer.to);
    return evaluation.accept ? executeTrade(state, offer) : { ok: false, error: '对方不愿出售' };
  }
  const holder = state.players[offer.to];
  const tileIndex = offer.receive.tiles[0];
  const valueForHolder = propertyValue(state, holder.id, tileIndex, mode);
  if (offer.give.cash < valueForHolder + 25) return { ok: false, error: '对方不愿出售' };
  return executeTrade(state, offer);
}

// ---- 股票交易 ----

export function aiTradeStocks(state, playerId, level = 'normal') {
  const mode = normalizeAiLevel(level);
  const player = state.players[playerId];
  const reserve = reserveFor(state, playerId, mode);
  for (const stock of state.stocks) {
    const holding = player.holdings[stock.id];
    if (holding?.shares > 0 && stock.price >= stock.anchor * 1.12) {
      sellStock(state, playerId, stock.id, Math.ceil(holding.shares / 2));
    } else if (holding?.shares > 0 && player.cash < reserve * 0.55) {
      sellStock(state, playerId, stock.id, holding.shares);
    } else if (player.cash - stock.price * 3 >= reserve * (mode === 'easy' ? 2 : 1.6) && stock.price <= stock.anchor * 0.92 && (holding?.shares ?? 0) < 20) {
      buyStock(state, playerId, stock.id, mode === 'easy' ? 1 : 3);
    }
  }
}

// ---- 道具使用 ----

function strongestOpponent(state, playerId) {
  return state.players
    .filter((player) => player.id !== playerId && !player.bankrupt)
    .sort((a, b) => netWorth(state, b.id) - netWorth(state, a.id))[0] ?? null;
}

function trapTileAhead(state, fromPosition, distance) {
  for (let step = distance; step <= distance + 6; step += 1) {
    const index = (fromPosition + step) % state.board.length;
    const tile = state.board[index];
    if (['go', 'jail', 'parking', 'go-jail'].includes(tile.type)) continue;
    if (tile.roadblock || tile.mine !== undefined) continue;
    return index;
  }
  return null;
}

export function chooseRemoteSteps(state, playerId, level = 'normal') {
  const mode = normalizeAiLevel(level);
  const player = state.players[playerId];
  let best = null;
  let bestScore = -Infinity;
  for (let steps = 1; steps <= 6; steps += 1) {
    const index = (player.position + steps) % state.board.length;
    const tile = state.board[index];
    let score = 5;
    if (tile.type === 'go-jail') score = -10000;
    else if (tile.mine !== undefined && tile.mine !== playerId) score -= 400;
    else if (tile.type === 'tax') score -= tile.amount;
    else if (['street', 'station', 'utility'].includes(tile.type)) {
      if (tile.owner === null) score += propertyValue(state, playerId, index, mode) * 0.55;
      else if (tile.owner === playerId) score += 25;
      else if (!tile.mortgaged && player.rentShields <= 0) score -= getRent(state, index, 7);
    }
    if (player.position + steps >= state.board.length) score += 120;
    if (score > bestScore) {
      bestScore = score;
      best = steps;
    }
  }
  const dangerAhead = player.rentShields <= 0 && [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].some((steps) => {
    const tile = state.board[(player.position + steps) % state.board.length];
    return tile && tile.owner !== null && tile.owner !== undefined && tile.owner !== playerId && !tile.mortgaged && getRent(state, (player.position + steps) % state.board.length, 7) >= 260;
  });
  if (bestScore >= 60 || dangerAhead) return best;
  return null;
}

export function aiUseItems(state, playerId, level = 'normal') {
  const mode = normalizeAiLevel(level);
  const player = state.players[playerId];
  if (player.hospitalTurns > 0 || state.debt) return null;
  if (mode === 'easy' && strategyRandom(state, playerId, 'items', level) < 0.18) return null;
  const items = [...player.items];
  const has = (id) => items.includes(id);
  const leader = strongestOpponent(state, playerId);
  const myWorth = netWorth(state, playerId);

  if (has('rentShield') && player.rentShields === 0) {
    const exposure = rentExposure(state, playerId);
    const cashTight = mode === 'hard' && player.cash < hardReserve(state, playerId) * 0.75;
    if (exposure >= 100 || cashTight) useItem(state, playerId, 'rentShield');
  }

  if (has('fortune') && player.fortuneRounds === 0) {
    const hotGroup = Object.keys(GROUPS).find((group) => {
      if (group === 'station' || group === 'utility') return false;
      return ownsFullGroup(state, playerId, group)
        && getGroupProperties(state, group).reduce((total, tile) => total + tile.houses, 0) >= 3;
    });
    if (hotGroup) useItem(state, playerId, 'fortune');
  }
  if (has('equalize')) {
    const alive = state.players.filter((p) => !p.bankrupt);
    const average = alive.reduce((total, p) => total + p.cash, 0) / alive.length;
    if (player.cash < average * 0.55) useItem(state, playerId, 'equalize');
  }
  if (leader) {
    const leadWorth = netWorth(state, leader.id);
    if (has('missile') && leadWorth > myWorth * 1.2) useItem(state, playerId, 'missile', { player: leader.id });
    else if (has('taxAudit') && leader.cash >= 500) useItem(state, playerId, 'taxAudit', { player: leader.id });
    else if (has('rob') && leader.items.length > 0 && player.items.length < 5) useItem(state, playerId, 'rob', { player: leader.id });
  }
  if (has('demon')) {
    const target = state.board
      .filter((tile) => tile.type === 'street' && tile.owner !== null && tile.owner !== undefined && tile.owner !== playerId && tile.houses >= 2)
      .sort((a, b) => b.houses - a.houses)[0];
    if (target) useItem(state, playerId, 'demon', { tile: state.board.indexOf(target) });
  }
  if (leader) {
    if (has('mine')) {
      const tileIndex = trapTileAhead(state, leader.position, 6);
      if (tileIndex !== null) useItem(state, playerId, 'mine', { tile: tileIndex });
    }
    if (has('roadblock')) {
      const tileIndex = trapTileAhead(state, leader.position, 4);
      if (tileIndex !== null) useItem(state, playerId, 'roadblock', { tile: tileIndex });
    }
  }
  if (has('angel')) {
    const group = Object.keys(GROUPS).find((key) => {
      if (key === 'station' || key === 'utility') return false;
      const tiles = getGroupProperties(state, key);
      return ownsFullGroup(state, playerId, key)
        && tiles.some((tile) => tile.houses > 0)
        && tiles.some((tile) => tile.houses < 5);
    });
    if (group) useItem(state, playerId, 'angel', { group });
  }
  if (has('stockPump')) {
    const held = state.stocks.filter((stock) => (player.holdings[stock.id]?.shares ?? 0) > 0)
      .sort((a, b) => player.holdings[b.id].shares * b.price - player.holdings[a.id].shares * a.price)[0];
    if (held && held.price < held.anchor * 1.05) useItem(state, playerId, 'stockPump', { stock: held.id });
  }
  if (has('stockDump')) {
    const target = state.stocks
      .filter((stock) => (player.holdings[stock.id]?.shares ?? 0) === 0)
      .map((stock) => ({
        stock,
        enemyValue: state.players.reduce((total, p) => total + (p.id === playerId || p.bankrupt ? 0 : (p.holdings[stock.id]?.shares ?? 0) * stock.price), 0)
      }))
      .filter((entry) => entry.enemyValue > 0)
      .sort((a, b) => b.enemyValue - a.enemyValue)[0];
    if (target) useItem(state, playerId, 'stockDump', { stock: target.stock.id });
  }
  if (has('remoteDice') && !player.inJail) {
    const steps = chooseRemoteSteps(state, playerId, level);
    if (steps !== null) {
      useItem(state, playerId, 'remoteDice');
      return steps;
    }
  }
  return null;
}

export function describeRentPotential(state, tileIndex, _level = 'normal') {
  const tile = state.board[tileIndex];
  if (tile.type !== 'street') return getRent(state, tileIndex);
  return tile.rents[5];
}
