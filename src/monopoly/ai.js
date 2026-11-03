import {
  AUCTION_MIN_INCREMENT,
  LOAN_AMOUNT,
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
} from './engine.js?v=f10fbc8cd39d';
import { GROUPS, STOCKS } from './data.js?v=587fe2107c58';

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

function reserveFor(state, playerId = state.current) {
  return Math.min(240, 90 + state.round * 5) + dangerBonus(state, playerId);
}

export function propertyValue(state, playerId, tileIndex) {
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

export function shouldBuy(state, playerId, tileIndex) {
  const player = state.players[playerId];
  const tile = state.board[tileIndex];
  if (!tile) return false;
  const price = getPurchasePrice(state, tile);
  if (player.cash < price) return false;
  const after = player.cash - price;
  const value = propertyValue(state, playerId, tileIndex);
  const reserve = reserveFor(state, playerId);
  if (value >= price * 1.8 && after >= 35) return true;
  if (after >= reserve) return true;
  return price <= 120 && after >= reserve * 0.45;
}

// ---- 拍卖 ----

export function aiBid(state, playerId) {
  const auction = state.auction;
  if (!auction || getAuctionBidder(state) !== playerId) return { pass: true };
  const player = state.players[playerId];
  const tileIndex = auction.tile;
  const tile = state.board[tileIndex];
  const cap = propertyValue(state, playerId, tileIndex) * 0.92;
  const minBid = Math.max(10, auction.currentBid + AUCTION_MIN_INCREMENT);
  const reserve = reserveFor(state, playerId);
  if (minBid > cap) return { pass: true };
  if (player.cash - minBid < Math.round(reserve * 0.6)) return { pass: true };
  if (player.cash < minBid) return { pass: true };
  const completesGroup = tile.group && getGroupProperties(state, tile.group).every((item) => item.owner === playerId || item === tile);
  const bid = completesGroup && auction.currentBid === 0 ? Math.min(Math.floor(cap), minBid + 30) : minBid;
  return { pass: false, bid: Math.min(bid, player.cash) };
}

// ---- 抉择卡 ----

export function aiChooseCardOption(state, playerId) {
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
    else if (option.effect === 'venture') score = -option.cost + option.win * 0.5 - (player.cash - option.cost < reserveFor(state, playerId) ? 90 : 0);
    else if (option.effect === 'buyJailCard') score = JAIL_CARD_VALUE + 35 - option.cost + (player.cash > 600 ? 40 : 0);
    else if (option.effect === 'institutionLoan') score = player.cash < 650 ? 190 : 35;
    else if (option.effect === 'institutionRepay') score = 80 - option.cost;
    else if (option.effect === 'institutionStockBuy') score = 125 - option.cost * 0.35;
    else if (option.effect === 'institutionStockSell') score = 95;
    else if (option.effect === 'institutionCourse') score = 125 - option.cost;
    else if (option.effect === 'institutionItem') score = 135 - option.cost;
    else if (option.effect === 'institutionBuild') score = 230 - option.cost * 0.5;
    else if (option.effect === 'advanceNearest') score = 48;
    else if (option.effect === 'drawCommunity') score = 45;
    else if (option.effect === 'move') score = option.steps > 0 ? 30 : 10;
    else if (option.effect === 'moveMoney') score = option.amount + (player.cash < 180 ? 60 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  });
  return best;
}

// ---- 交易 ----

export function evaluateTrade(state, offer, aiId) {
  if (offer.to !== aiId || offer.from === aiId) return { accept: false, score: -Infinity, reason: '报价方向无效' };
  const incoming = { cash: 0, tiles: [], jailCards: 0, ...offer.give };
  const outgoing = { cash: 0, tiles: [], jailCards: 0, ...offer.receive };
  const ai = state.players[aiId];
  if (!ai || ai.bankrupt) return { accept: false, score: -Infinity, reason: '对手已出局' };
  if (ai.cash - outgoing.cash < 40) return { accept: false, score: -1000, reason: '电脑需要保留现金' };

  let score = incoming.cash - outgoing.cash;
  score += (incoming.jailCards - outgoing.jailCards) * JAIL_CARD_VALUE;
  for (const index of incoming.tiles) score += propertyValue(state, aiId, index);
  for (const index of outgoing.tiles) score -= propertyValue(state, aiId, index);

  const threshold = 25 + Math.max(0, outgoing.tiles.length - incoming.tiles.length) * 20;
  const accept = score >= threshold;
  const result = {
    accept,
    score,
    reason: accept ? '电脑认为这笔交易划算' : `电脑觉得回报不够（估值差 ${Math.round(score)}，至少需要 ${threshold}）`
  };
  if (!accept && Number.isFinite(score)) {
    const gap = threshold - score;
    if (gap <= 150) {
      result.counter = { extraCash: Math.ceil(gap / 10) * 10 };
      result.reason = `还差一些：你再追加 $${result.counter.extraCash} 现金即可成交`;
    }
  }
  return result;
}

export function aiManage(state, playerId) {
  const player = state.players[playerId];
  const reserve = reserveFor(state, playerId);

  for (const tile of getPlayerProperties(state, playerId)) {
    if (!tile.mortgaged || !ownsFullGroup(state, playerId, tile.group)) continue;
    const cost = getRedeemCost(state, playerId, tile);
    if (player.cash - cost >= reserve + 100) unmortgageProperty(state, playerId, state.board.indexOf(tile));
  }

  aiTradeStocks(state, playerId);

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

  for (let step = 0; step < 8; step += 1) {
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
    const chosen = candidates[0];
    const result = buildHouse(state, playerId, state.board.indexOf(chosen));
    if (!result.ok) break;
  }
}

export function aiResolveDebt(state, playerId) {
  for (let step = 0; step < 60 && state.debt?.player === playerId; step += 1) {
    const player = state.players[playerId];
    // 股票全额变现无损耗，优先卖出
    const holding = state.stocks.find((stock) => (player.holdings[stock.id]?.shares ?? 0) > 0);
    if (holding) {
      sellStock(state, playerId, holding.id, player.holdings[holding.id].shares);
      continue;
    }
    const properties = getPlayerProperties(state, playerId);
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

    const mortgageable = properties.filter((tile) => {
      if (tile.mortgaged) return false;
      return tile.type !== 'street' || getGroupProperties(state, tile.group).every((item) => item.houses === 0);
    });
    if (mortgageable.length > 0) {
      mortgageable.sort((a, b) => {
        const fullA = ownsFullGroup(state, playerId, a.group) ? 1 : 0;
        const fullB = ownsFullGroup(state, playerId, b.group) ? 1 : 0;
        return fullA - fullB || propertyValue(state, playerId, state.board.indexOf(a)) - propertyValue(state, playerId, state.board.indexOf(b));
      });
      mortgageProperty(state, playerId, state.board.indexOf(mortgageable[0]));
      continue;
    }
    declareBankruptcy(state, playerId);
  }
  if (state.debt?.player === playerId) declareBankruptcy(state, playerId);
}

export function createAiTradeProposal(state, aiId) {
  if (!['roll', 'end'].includes(state.phase) || state.debt || state.round < 3) return null;
  const human = state.players[0];
  const ai = state.players[aiId];
  if (!human || human.bankrupt || ai.bankrupt) return null;
  const reserve = reserveFor(state, aiId);

  const candidates = getPlayerProperties(state, 0).filter((tile) => {
    if (tile.type !== 'street' || tile.houses > 0) return false;
    const group = getGroupProperties(state, tile.group);
    if (group.some((item) => item.houses > 0)) return false;
    return group.filter((item) => item.owner === aiId).length === group.length - 1;
  });
  candidates.sort((a, b) => {
    return propertyValue(state, aiId, state.board.indexOf(b)) - propertyValue(state, aiId, state.board.indexOf(a));
  });
  const tile = candidates[0];
  if (!tile) return null;
  const tileIndex = state.board.indexOf(tile);
  const cash = Math.ceil(tile.price * 1.3 + 25 + state.round * 2);
  if (ai.cash - cash < reserve) return null;
  const offer = { from: aiId, to: 0, give: { cash, tiles: [], jailCards: 0 }, receive: { cash: 0, tiles: [tileIndex], jailCards: 0 } };
  const value = propertyValue(state, aiId, tileIndex);
  if (value < cash + 20) return null;
  return offer;
}

// AI ↔ AI 私下交易：用现金收购缺口物业完成成套
export function createAiToAiTrade(state, aiId) {
  if (!['roll', 'end'].includes(state.phase) || state.debt || state.round < 2) return null;
  const ai = state.players[aiId];
  if (!ai || ai.bankrupt) return null;
  const reserve = reserveFor(state, aiId);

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
  gaps.sort((a, b) => propertyValue(state, aiId, b.tileIndex) - propertyValue(state, aiId, a.tileIndex));

  for (const gap of gaps) {
    const valueForMe = propertyValue(state, aiId, gap.tileIndex);
    const valueForHolder = propertyValue(state, gap.holder.id, gap.tileIndex);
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

export function executeAiToAiTrade(state, offer) {
  const holder = state.players[offer.to];
  const tileIndex = offer.receive.tiles[0];
  const valueForHolder = propertyValue(state, holder.id, tileIndex);
  if (offer.give.cash < valueForHolder + 25) return { ok: false, error: '对方不愿出售' };
  return executeTrade(state, offer);
}

// ---- 股票交易 ----

export function aiTradeStocks(state, playerId) {
  const player = state.players[playerId];
  const reserve = reserveFor(state, playerId);
  for (const stock of state.stocks) {
    const holding = player.holdings[stock.id];
    if (holding?.shares > 0 && stock.price >= stock.anchor * 1.12) {
      sellStock(state, playerId, stock.id, Math.ceil(holding.shares / 2));
    } else if (holding?.shares > 0 && player.cash < reserve * 0.55) {
      sellStock(state, playerId, stock.id, holding.shares);
    } else if (player.cash - stock.price * 3 >= reserve * 1.6 && stock.price <= stock.anchor * 0.92 && (holding?.shares ?? 0) < 20) {
      buyStock(state, playerId, stock.id, 3);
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

export function chooseRemoteSteps(state, playerId) {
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
      if (tile.owner === null) score += propertyValue(state, playerId, index) * 0.55;
      else if (tile.owner === playerId) score += 25;
      else if (!tile.mortgaged) score -= getRent(state, index, 7);
    }
    if (player.position + steps >= state.board.length) score += 120;
    if (score > bestScore) {
      bestScore = score;
      best = steps;
    }
  }
  const dangerAhead = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].some((steps) => {
    const tile = state.board[(player.position + steps) % state.board.length];
    return tile && tile.owner !== null && tile.owner !== undefined && tile.owner !== playerId && !tile.mortgaged && getRent(state, (player.position + steps) % state.board.length, 7) >= 260;
  });
  if (bestScore >= 60 || dangerAhead) return best;
  return null;
}

export function aiUseItems(state, playerId) {
  const player = state.players[playerId];
  if (player.hospitalTurns > 0 || state.debt) return null;
  const items = [...player.items];
  const has = (id) => items.includes(id);
  const leader = strongestOpponent(state, playerId);
  const myWorth = netWorth(state, playerId);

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
    const steps = chooseRemoteSteps(state, playerId);
    if (steps !== null) {
      useItem(state, playerId, 'remoteDice');
      return steps;
    }
  }
  return null;
}

export function describeRentPotential(state, tileIndex) {
  const tile = state.board[tileIndex];
  if (tile.type !== 'street') return getRent(state, tileIndex);
  return tile.rents[5];
}
