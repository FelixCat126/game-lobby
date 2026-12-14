import { CHANCE_CARDS, COMMUNITY_CARDS, CHARACTERS, EVENTS, GROUPS, ITEMS, ITEM_CAP, LOAN_AMOUNT, LOAN_INSTALLMENT, LOAN_INSTALLMENTS, STOCKS, createBoard } from './data.js?v=1051a77dd1e0';
import { getMap } from './maps.js?v=715ba55b1574';

export const START_CASH = 1500;
export const GO_SALARY = 200;
export const JAIL_INDEX = 10;
export const HOSPITAL_INDEX = 20;
export const HOSPITAL_FEE = 100;
export const JAIL_FINE = 50;
export const LAWYER_JAIL_FINE = 25;
export const AUCTION_MIN_INCREMENT = 10;
export const AUCTION_MIN_BID = 10;
export const EVENT_DRAW_CHANCE = 0.35;
export { LOAN_AMOUNT, LOAN_INSTALLMENT, LOAN_INSTALLMENTS, ITEM_CAP };

const PLAYER_NAMES = ['你', '电脑·青', '电脑·金', '电脑·紫'];
const PLAYER_COLORS = ['#35e2c5', '#ff7a7a', '#ffd166', '#b18cff'];

function shuffled(values, rng) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function log(state, text, tone = 'info') {
  state.log.push({ id: ++state.logId, round: state.round, text, tone });
  if (state.log.length > 160) state.log.splice(0, state.log.length - 160);
}

function currentPlayer(state) {
  return state.players[state.current];
}

function activePlayers(state) {
  return state.players.filter((player) => !player.bankrupt);
}

export function groupName(state, group) {
  return state.groupNames?.[group] ?? GROUPS[group]?.name ?? group;
}

export function characterOf(state, playerId) {
  const player = state.players[playerId];
  return CHARACTERS.find((item) => item.id === player?.character) ?? null;
}

export function isOwnable(tile) {
  return tile && ['street', 'station', 'utility'].includes(tile.type);
}

export function getPlayerProperties(state, playerId) {
  return state.board.filter((tile) => isOwnable(tile) && tile.owner === playerId);
}

export function getGroupProperties(state, group) {
  return state.board.filter((tile) => tile.group === group);
}

export function ownsFullGroup(state, playerId, group) {
  const tiles = getGroupProperties(state, group);
  return tiles.length > 0 && tiles.every((tile) => tile.owner === playerId);
}

export function netWorth(state, playerId) {
  const player = state.players[playerId];
  if (!player || player.bankrupt) return 0;
  const propertyWorth = getPlayerProperties(state, playerId).reduce((total, tile) => {
    const propertyValue = tile.mortgaged ? Math.floor(tile.price / 2) : tile.price;
    const buildingValue = tile.type === 'street' ? tile.houses * tile.houseCost : 0;
    return total + propertyValue + buildingValue;
  }, 0);
  return player.cash + propertyWorth + stockValue(state, playerId);
}

export function stockValue(state, playerId) {
  const holdings = state.players[playerId]?.holdings ?? {};
  return state.stocks.reduce((total, stock) => total + (holdings[stock.id]?.shares ?? 0) * stock.price, 0);
}

// ---- 修正器：事件 × 角色的统一结算点 ----

export function getSalary(state, playerId) {
  const base = state.event?.mods.salary ?? GO_SALARY;
  const bonus = state.players[playerId]?.character === 'traveler' ? 80 : 0;
  return base + bonus;
}

export function getPurchasePrice(state, tile, buyerId = state.current) {
  let price = tile.price;
  if (state.event?.mods.purchase) price *= state.event.mods.purchase;
  if (state.players[buyerId]?.character === 'chain') price *= 0.85;
  return Math.round(price);
}

export function getHouseCost(state, playerId, tile) {
  let cost = tile.houseCost;
  if (state.event?.mods.houseCost) cost *= state.event.mods.houseCost;
  const character = state.players[playerId]?.character;
  if (character === 'architect') cost *= 0.8;
  if (character === 'chain') cost *= 1.1;
  return Math.max(1, Math.round(cost));
}

export function getTaxAmount(state, playerId, tile) {
  let amount = tile.amount;
  if (state.event?.mods.tax) amount *= state.event.mods.tax;
  if (state.players[playerId]?.character === 'lawyer') amount *= 0.5;
  return Math.round(amount);
}

export function getJailFine(state, playerId) {
  return state.players[playerId]?.character === 'lawyer' ? LAWYER_JAIL_FINE : JAIL_FINE;
}

export function getMortgageProceeds(state, playerId, tile) {
  // 银行家只保留“免息赎回”，抵押所得不提高：否则 抵押→赎回 可无限刷钱
  let proceeds = Math.floor(tile.price / 2);
  if (state.event?.mods.mortgage) proceeds *= state.event.mods.mortgage;
  return Math.round(proceeds);
}

export function getRedeemCost(state, playerId, tile) {
  const half = Math.floor(tile.price / 2);
  if (state.players[playerId]?.character === 'banker') return half;
  const rate = state.event?.mods.redeemRate ?? 0.1;
  return Math.ceil(half * (1 + rate));
}

export function getRent(state, tileIndex, diceSum = 7) {
  const tile = state.board[tileIndex];
  if (!isOwnable(tile) || tile.owner === null || tile.mortgaged) return 0;
  let base;
  if (tile.type === 'station') {
    const count = getGroupProperties(state, 'station').filter((item) => item.owner === tile.owner).length;
    base = tile.rents[Math.max(0, count - 1)];
  } else if (tile.type === 'utility') {
    const count = getGroupProperties(state, 'utility').filter((item) => item.owner === tile.owner).length;
    base = diceSum * tile.rents[Math.max(0, count - 1)];
  } else if (tile.houses > 0) {
    base = tile.rents[tile.houses];
  } else {
    base = tile.rents[0] * (ownsFullGroup(state, tile.owner, tile.group) ? 2 : 1);
  }
  let multiplier = 1;
  if (state.event?.mods.rent) multiplier *= state.event.mods.rent;
  if (tile.type === 'station' && state.event?.mods.stationRent) multiplier *= state.event.mods.stationRent;
  if (state.players[tile.owner]?.character === 'landlady') multiplier *= 1.15;
  if ((state.players[tile.owner]?.fortuneRounds ?? 0) > 0) multiplier *= 1.5;
  return Math.round(base * multiplier);
}

function hasLiquidableAssets(state, playerId) {
  const player = state.players[playerId];
  if (state.stocks.some((stock) => (player.holdings[stock.id]?.shares ?? 0) > 0)) return true;
  return getPlayerProperties(state, playerId).some((tile) => tile.houses > 0 || !tile.mortgaged);
}

function finishGame(state, winner, reason) {
  state.phase = 'gameover';
  state.winner = winner;
  state.pendingPurchase = null;
  state.pendingChoice = null;
  state.auction = null;
  state.debt = null;
  state.rollAgain = false;
  log(state, `${state.players[winner].name} 获胜！${reason}`, 'success');
}

// 单一排名比较器：破产垫底 → 总资产 → 现金 → 物业数 → 座位。终局冠军与展示排名共用
function rankCompare(state) {
  return (a, b) => {
    if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
    return netWorth(state, b.id) - netWorth(state, a.id)
      || b.cash - a.cash
      || getPlayerProperties(state, b.id).length - getPlayerProperties(state, a.id).length
      || a.id - b.id;
  };
}

function finishByNetWorth(state) {
  const ranking = activePlayers(state).sort(rankCompare(state));
  const winner = ranking[0];
  finishGame(state, winner.id, `${state.maxRounds} 轮结算，总资产 $${netWorth(state, winner.id)}`);
}

export function declareBankruptcy(state, playerId) {
  const player = state.players[playerId];
  if (!player || player.bankrupt) return { ok: false, error: '玩家已出局' };
  const debt = state.debt?.player === playerId ? state.debt : null;
  const creditor = debt?.creditor;
  const creditorActive = creditor !== null && creditor !== undefined && !state.players[creditor]?.bankrupt;

  for (const tile of getPlayerProperties(state, playerId)) {
    tile.owner = creditorActive ? creditor : null;
    tile.houses = 0;
    if (!creditorActive) tile.mortgaged = false;
  }
  if (creditorActive) {
    state.players[creditor].jailCards += player.jailCards;
  }
  player.cash = 0;
  player.jailCards = 0;
  player.inJail = false;
  player.bankrupt = true;
  player.loan = 0;
  player.items = [];
  player.holdings = {};
  player.hospitalTurns = 0;
  player.rentShields = 0;
  player.fortuneRounds = 0;
  player.remoteDice = false;
  for (const tile of state.board) {
    if (tile.mine === playerId) delete tile.mine;
    if (tile.roadblock?.by === playerId) delete tile.roadblock;
  }
  state.debt = null;
  state.pendingPurchase = null;
  state.pendingChoice = null;
  if (state.auction) {
    const auction = state.auction;
    auction.order = auction.order.filter((id) => id !== playerId);
    auction.passed = auction.passed.filter((id) => id !== playerId);
    if (auction.leader === playerId) {
      auction.leader = null;
      auction.currentBid = 0;
    }
    if (auction.order.length === 0) state.auction = null;
  }
  state.rollAgain = false;
  log(state, `${player.name} 破产出局${creditorActive ? `，剩余资产归 ${state.players[creditor].name}` : '，物业由银行收回'}`, 'danger');

  const remaining = activePlayers(state);
  if (remaining.length === 1) {
    finishGame(state, remaining[0].id, '其他玩家均已破产');
  } else if (state.current === playerId) {
    state.phase = state.auction ? 'auction' : 'end';
  }
  return { ok: true };
}

function completeLanding(state) {
  if (state.phase === 'gameover') return;
  state.pendingPurchase = null;
  if (currentPlayer(state).bankrupt) {
    state.phase = 'end';
    return;
  }
  state.phase = state.rollAgain ? 'roll' : 'end';
}

function resumeAfterDebt(state, debt) {
  if (debt.resume.type === 'roll') {
    state.phase = 'roll';
    return;
  }
  if (debt.resume.type === 'move') {
    state.phase = 'roll';
    moveAndResolve(state, debt.resume.steps);
    return;
  }
  completeLanding(state);
}

function credit(state, playerId, amount) {
  let remainingCash = amount;
  const debt = state.debt?.player === playerId ? state.debt : null;
  if (debt) {
    const payment = Math.min(debt.remaining, remainingCash);
    debt.remaining -= payment;
    remainingCash -= payment;
    if (debt.creditor !== null && debt.creditor !== undefined) {
      state.players[debt.creditor].cash += payment;
    }
    log(state, `${state.players[playerId].name} 清偿债务 $${payment}${debt.remaining > 0 ? `，还差 $${debt.remaining}` : ''}`, 'money');
    if (debt.remaining === 0) {
      state.debt = null;
      state.players[playerId].cash += remainingCash;
      resumeAfterDebt(state, debt);
      return;
    }
  }
  state.players[playerId].cash += remainingCash;
}

function charge(state, playerId, amount, creditor = null, resume = { type: 'landing' }) {
  const player = state.players[playerId];
  const paid = Math.min(player.cash, amount);
  player.cash -= paid;
  if (creditor !== null && creditor !== undefined) {
    state.players[creditor].cash += paid;
  }
  const remaining = amount - paid;
  if (remaining <= 0) return;
  state.debt = { player: playerId, remaining, creditor, resume };
  state.phase = 'debt';
  log(state, `${player.name} 现金不足，还需支付 $${remaining}；请卖房或抵押`, 'danger');
  if (!hasLiquidableAssets(state, playerId)) declareBankruptcy(state, playerId);
}

function afterLiquidation(state, playerId) {
  if (state.debt?.player === playerId && !hasLiquidableAssets(state, playerId)) {
    declareBankruptcy(state, playerId);
  }
}

// ---- 市场风云事件 ----

function drawEvent(state) {
  const event = EVENTS[Math.floor(state.rng() * EVENTS.length)];
  state.event = { ...event, mods: { ...event.mods }, remaining: event.duration };
  log(state, `市场风云：${event.icon} ${event.name} —— ${event.text}（持续 ${event.duration} 轮）`, 'event');
}

function tickEvent(state) {
  if (state.event) {
    state.event.remaining -= 1;
    if (state.event.remaining <= 0) {
      log(state, `市场风云平息：${state.event.name} 结束`, 'event');
      state.event = null;
    }
    return;
  }
  if (state.eventless) return;
  if (state.rng() < EVENT_DRAW_CHANCE) drawEvent(state);
}

// ---- 股票 ----

function tickStocks(state) {
  const bias = state.event?.id === 'boom' ? 0.04 : state.event?.id === 'recession' ? -0.04 : 0;
  for (const stock of state.stocks) {
    const reversion = ((stock.anchor - stock.price) / stock.anchor) * 0.04;
    const change = (state.rng() - 0.5) * 2 * stock.vol + reversion + bias;
    stock.prev = stock.price;
    stock.price = Math.max(5, Math.min(999, Math.round(stock.price * (1 + change))));
  }
}

export function buyStock(state, playerId, stockId, count = 1) {
  if (!canManage(state, playerId)) return { ok: false, error: '当前不能买入股票' };
  const stock = state.stocks.find((item) => item.id === stockId);
  // 非有限数值（NaN/Infinity）在取整前就拦截，避免污染现金与持股
  const amount = Number.isFinite(count) ? Math.floor(count) : NaN;
  if (!stock || !Number.isFinite(amount) || amount < 1 || amount > 10) return { ok: false, error: '股票或数量无效' };
  const cost = stock.price * amount;
  const player = state.players[playerId];
  if (player.cash < cost) return { ok: false, error: `买入 ${amount} 股需要 $${cost}` };
  player.cash -= cost;
  const holding = player.holdings[stockId] ?? { shares: 0, cost: 0 };
  holding.shares += amount;
  holding.cost += cost;
  player.holdings[stockId] = holding;
  log(state, `${player.name} 以 $${stock.price}/股 买入 ${stock.icon}${stock.name} ${amount} 股`, 'money');
  return { ok: true };
}

export function sellStock(state, playerId, stockId, count = 1) {
  const isDebtSell = state.debt?.player === playerId;
  if (!canManage(state, playerId) && !isDebtSell) return { ok: false, error: '当前不能卖出股票' };
  const stock = state.stocks.find((item) => item.id === stockId);
  const player = state.players[playerId];
  const holding = player.holdings[stockId];
  const amount = Number.isFinite(count) ? Math.floor(count) : NaN;
  if (!stock || !holding || !Number.isFinite(amount) || amount < 1 || holding.shares < amount) return { ok: false, error: '持股不足' };
  const proceeds = stock.price * amount;
  holding.cost = Math.round(holding.cost * (1 - amount / holding.shares));
  holding.shares -= amount;
  if (holding.shares === 0) delete player.holdings[stockId];
  credit(state, playerId, proceeds);
  log(state, `${player.name} 以 $${stock.price}/股 卖出 ${stock.icon}${stock.name} ${amount} 股，回笼 $${proceeds}`, 'money');
  afterLiquidation(state, playerId);
  return { ok: true };
}

// ---- 道具卡 ----

export function giveItem(state, playerId, itemId = null) {
  const player = state.players[playerId];
  if (player.items.length >= ITEM_CAP) {
    log(state, `${player.name} 的道具卡已满，本次奖励作废`, 'warn');
    return { ok: false, error: '道具卡已满' };
  }
  const item = itemId ?? ITEMS[Math.floor(state.rng() * ITEMS.length)].id;
  player.items.push(item);
  const meta = ITEMS.find((entry) => entry.id === item);
  log(state, `${player.name} 获得道具卡 ${meta.icon} ${meta.name}`, 'card');
  return { ok: true, item };
}

export function hospitalize(state, playerId, turns, reason) {
  const player = state.players[playerId];
  player.position = HOSPITAL_INDEX;
  player.hospitalTurns = turns;
  player.inJail = false;
  player.jailAttempts = 0;
  player.remoteDice = false;
  if (playerId === state.current) state.rollAgain = false;
  log(state, `${player.name} ${reason}，住院 ${turns} 回合`, 'danger');
}

export function hospitalRest(state) {
  const player = currentPlayer(state);
  if (state.phase !== 'roll' || player.hospitalTurns <= 0) return { ok: false, error: '你不在住院' };
  player.hospitalTurns -= 1;
  log(state, `${player.name} 在医院静养${player.hospitalTurns > 0 ? `，还需 ${player.hospitalTurns} 回合` : '，明天就能出院'}`);
  state.phase = 'end';
  return { ok: true };
}

export function payDischarge(state) {
  const player = currentPlayer(state);
  if (state.phase !== 'roll' || player.hospitalTurns <= 0) return { ok: false, error: '你不在住院' };
  player.hospitalTurns = 0;
  log(state, `${player.name} 缴纳 $${HOSPITAL_FEE} 医药费提前出院`);
  charge(state, player.id, HOSPITAL_FEE, null, { type: 'roll' });
  if (!state.debt && !player.bankrupt) state.phase = 'roll';
  return { ok: true };
}

export function useItem(state, playerId, itemId, target = {}) {
  const player = state.players[playerId];
  if (!canManage(state, playerId)) return { ok: false, error: '当前不能使用道具' };
  const itemIndex = player.items.indexOf(itemId);
  if (itemIndex === -1) return { ok: false, error: '你没有这张道具卡' };
  const meta = ITEMS.find((entry) => entry.id === itemId);

  if (itemId === 'remoteDice') {
    if (player.inJail || player.hospitalTurns > 0) return { ok: false, error: '狱中或住院时无法遥控骰子' };
    player.remoteDice = true;
  } else if (itemId === 'rentShield') {
    player.rentShields += 1;
  } else if (itemId === 'fortune') {
    player.fortuneRounds = 2;
  } else if (itemId === 'equalize') {
    const alive = activePlayers(state);
    const average = Math.floor(alive.reduce((total, p) => total + p.cash, 0) / alive.length);
    for (const p of alive) p.cash = average;
    log(state, `均富卡生效：每人现金变为 $${average}`, 'card');
  } else if (itemId === 'heal') {
    if (player.hospitalTurns <= 0) return { ok: false, error: '你没有住院' };
    player.hospitalTurns = 0;
  } else if (itemId === 'angel') {
    const group = target.group;
    if (!group || !ownsFullGroup(state, playerId, group)) return { ok: false, error: '请选择自己成套的街区' };
    const tiles = getGroupProperties(state, group);
    if (tiles.some((tile) => tile.type !== 'street')) return { ok: false, error: '该组不能建设' };
    // 与普通建房同一资格：同组无抵押；均衡建设规则同样约束天使卡（恶魔拆房后需先人工重建）
    if (tiles.some((tile) => tile.mortgaged)) return { ok: false, error: '同组有物业抵押中，不能使用天使卡' };
    const houses = tiles.map((tile) => tile.houses);
    if (Math.min(...houses) !== Math.max(...houses)) return { ok: false, error: '同组房数不均衡，天使卡要求先恢复均衡建设' };
    if (!tiles.some((tile) => tile.houses < 5)) return { ok: false, error: '该街区已全部建成酒店' };
    for (const tile of tiles) if (tile.houses < 5) tile.houses += 1;
    log(state, `天使降临「${GROUPS[group].name}」：每条街道升一级`, 'success');
  } else if (itemId === 'demon') {
    const tile = state.board[target.tile];
    if (!tile || tile.type !== 'street' || tile.owner === null || tile.owner === playerId || tile.houses <= 0) {
      return { ok: false, error: '请选择对手有房屋的街道' };
    }
    log(state, `恶魔袭击 ${tile.name}：${tile.houses === 5 ? '酒店' : `${tile.houses} 间房`}被夷为平地`, 'danger');
    tile.houses = 0;
  } else if (itemId === 'roadblock' || itemId === 'mine') {
    const tile = state.board[target.tile];
    if (!tile || [0, JAIL_INDEX, HOSPITAL_INDEX, 30].includes(target.tile)) return { ok: false, error: '角落格不能放置' };
    if (tile.roadblock || tile.mine !== undefined) return { ok: false, error: '该格已有机关' };
    if (itemId === 'roadblock') tile.roadblock = { by: playerId };
    else tile.mine = playerId;
  } else if (itemId === 'missile') {
    const victim = state.players[target.player];
    if (!victim || victim.id === playerId || victim.bankrupt) return { ok: false, error: '请选择一名在场对手' };
    hospitalize(state, victim.id, 2, `被 ${player.name} 的飞弹击中`);
  } else if (itemId === 'taxAudit') {
    const victim = state.players[target.player];
    if (!victim || victim.id === playerId || victim.bankrupt) return { ok: false, error: '请选择一名在场对手' };
    const amount = Math.ceil(victim.cash * 0.1);
    victim.cash -= amount;
    log(state, `${victim.name} 被查税，缴纳 $${amount}`, 'danger');
  } else if (itemId === 'rob') {
    const victim = state.players[target.player];
    if (!victim || victim.id === playerId || victim.bankrupt) return { ok: false, error: '请选择一名在场对手' };
    if (victim.items.length === 0) return { ok: false, error: '对方没有道具卡可抢' };
    if (player.items.length >= ITEM_CAP) return { ok: false, error: '你的道具卡已满' };
    const stolen = victim.items.splice(Math.floor(state.rng() * victim.items.length), 1)[0];
    player.items.push(stolen);
    const stolenMeta = ITEMS.find((entry) => entry.id === stolen);
    log(state, `${player.name} 从 ${victim.name} 手中抢到 ${stolenMeta.icon} ${stolenMeta.name}`, 'card');
  } else if (itemId === 'stockPump' || itemId === 'stockDump') {
    const stock = state.stocks.find((entry) => entry.id === target.stock);
    if (!stock) return { ok: false, error: '请选择一支股票' };
    const factor = itemId === 'stockPump' ? 1.15 : 0.85;
    stock.prev = stock.price;
    stock.price = Math.max(5, Math.min(999, Math.round(stock.price * factor)));
    log(state, `${itemId === 'stockPump' ? '利好内幕' : '利空传闻'}：${stock.icon}${stock.name} ${itemId === 'stockPump' ? '涨至' : '跌至'} $${stock.price}`, 'card');
  } else {
    return { ok: false, error: '未知道具' };
  }

  player.items.splice(itemIndex, 1);
  log(state, `${player.name} 使用了 ${meta.icon} ${meta.name}`, 'card');
  return { ok: true };
}

// ---- 开局 ----

export function createGame(options = {}) {
  const playerCount = Math.max(2, Math.min(4, options.playerCount ?? 2));
  const rng = options.rng ?? Math.random;
  let characterIds = options.characters ? [...options.characters].slice(0, playerCount) : null;
  if (characterIds && characterIds.length < playerCount) {
    const rest = shuffled(CHARACTERS.map((item) => item.id).filter((id) => !characterIds.includes(id)), rng);
    while (characterIds.length < playerCount) characterIds.push(rest.pop());
  }
  const pack = getMap(options.mapId ?? 'world');
  const state = {
    mapId: pack.id,
    groupNames: pack.groups,
    board: createBoard(pack.id, options.boardSize ?? 100),
    players: Array.from({ length: playerCount }, (_, id) => ({
      id,
      name: id === 0 ? '你' : PLAYER_NAMES[id],
      color: PLAYER_COLORS[id],
      isHuman: id === 0,
      character: characterIds?.[id] ?? null,
      cash: options.startCash ?? START_CASH,
      position: 0,
      inJail: false,
      jailAttempts: 0,
      jailCards: 0,
      bankrupt: false,
      loan: 0,
      rerolls: characterIds?.[id] === 'insurer' ? 2 : 0,
      items: [],
      holdings: {},
      hospitalTurns: 0,
      rentShields: 0,
      fortuneRounds: 0,
      remoteDice: false
    })),
    stocks: STOCKS.map((stock) => ({ ...stock, price: stock.anchor, prev: stock.anchor })),
    current: 0,
    phase: 'roll',
    dice: [1, 1],
    doublesCount: 0,
    rollAgain: false,
    round: 1,
    maxRounds: options.maxRounds ?? 30,
    pendingPurchase: null,
    pendingChoice: null,
    auction: null,
    event: options.startEvent ? { ...EVENTS.find((item) => item.id === options.startEvent), mods: { ...EVENTS.find((item) => item.id === options.startEvent).mods }, remaining: EVENTS.find((item) => item.id === options.startEvent).duration } : null,
    eventless: options.eventless ?? false,
    debt: null,
    winner: null,
    lastCard: null,
    chanceDeck: shuffled(CHANCE_CARDS.map((card) => card.id), rng),
    chancePointer: 0,
    communityDeck: shuffled(COMMUNITY_CARDS.map((card) => card.id), rng),
    communityPointer: 0,
    rng,
    log: [],
    logId: 0
  };
  log(state, `新一局开始：${playerCount} 人，${state.maxRounds} 轮后按总资产结算`, 'success');
  for (const player of state.players) {
    const character = characterOf(state, player.id);
    if (character) {
      log(state, `${player.name} 的大亨身份：${character.icon} ${character.name} · ${character.title}（${character.skill}）`, 'info');
    }
    giveItem(state, player.id);
  }
  return state;
}

export function movePlayer(state, playerId, steps) {
  const player = state.players[playerId];
  const oldPosition = player.position;
  const direction = steps >= 0 ? 1 : -1;
  const path = [];
  let blockedAt = null;
  for (let i = 1; i <= Math.abs(steps); i += 1) {
    const index = (oldPosition + direction * i + state.board.length * 2) % state.board.length;
    path.push(index);
    if (direction === 1 && state.board[index].roadblock) {
      delete state.board[index].roadblock;
      blockedAt = index;
      log(state, `${player.name} 踩中路障，被迫停在 ${state.board[index].name}`, 'danger');
      break;
    }
  }
  const actualSteps = direction * path.length;
  player.position = (oldPosition + actualSteps + state.board.length * 2) % state.board.length;
  if (direction === 1 && oldPosition + path.length >= state.board.length) {
    const salary = getSalary(state, playerId);
    player.cash += salary;
    log(state, `${player.name} 经过起点，领取 $${salary}`, 'money');
  }
  if (direction === 1 && oldPosition + path.length >= state.board.length) {
    giveItem(state, playerId);
  }
  return path;
}

function goToJail(state, playerId) {
  const player = state.players[playerId];
  player.position = JAIL_INDEX;
  player.inJail = true;
  player.jailAttempts = 0;
  player.remoteDice = false;
  state.rollAgain = false;
  state.doublesCount = 0;
  log(state, `${player.name} 被送进监狱`, 'danger');
}

function drawCard(state, kind) {
  const deckKey = kind === 'chance' ? 'chanceDeck' : 'communityDeck';
  const pointerKey = kind === 'chance' ? 'chancePointer' : 'communityPointer';
  const cards = kind === 'chance' ? CHANCE_CARDS : COMMUNITY_CARDS;
  if (state[pointerKey] >= state[deckKey].length) {
    state[deckKey] = shuffled(state[deckKey], state.rng);
    state[pointerKey] = 0;
  }
  const id = state[deckKey][state[pointerKey]++];
  return cards.find((card) => card.id === id);
}

function cardIsHarmful(state, playerId, card) {
  if (card.effect === 'jail' || card.effect === 'hospital') return true;
  if (card.effect === 'money' && card.amount < 0) return true;
  if (card.effect === 'repairs') {
    if (state.players[playerId]?.character === 'insurer') return false;
    return getPlayerProperties(state, playerId).some((tile) => tile.houses > 0);
  }
  return false;
}

function applyCard(state, kind, card) {
  const player = currentPlayer(state);
  state.lastCard = { ...card, kind };
  log(state, `${player.name} 抽到${kind === 'chance' ? '机会' : '社区基金'}：${card.text}`, 'card');

  if (card.effect === 'choice') {
    state.pendingChoice = { type: 'choice', card, kind };
    state.phase = 'choice';
    return;
  }
  if (card.effect === 'money') {
    let amount = card.amount;
    if (kind === 'community' && player.character === 'charity') {
      amount = amount >= 0 ? amount * 2 : Math.ceil(amount / 2);
    }
    if (amount >= 0) {
      player.cash += amount;
    } else {
      charge(state, player.id, -amount);
    }
    if (!state.debt && state.phase !== 'gameover') completeLanding(state);
    return;
  }
  if (card.effect === 'jailCard') {
    player.jailCards += 1;
    completeLanding(state);
    return;
  }
  if (card.effect === 'jail') {
    goToJail(state, player.id);
    completeLanding(state);
    return;
  }
  if (card.effect === 'hospital') {
    hospitalize(state, player.id, 2, '突发意外');
    completeLanding(state);
    return;
  }
  if (card.effect === 'item') {
    giveItem(state, player.id);
    completeLanding(state);
    return;
  }
  if (card.effect === 'repairs') {
    let houses = 0;
    let hotels = 0;
    for (const tile of getPlayerProperties(state, player.id)) {
      if (tile.houses === 5) hotels += 1;
      else houses += tile.houses;
    }
    let amount = houses * card.house + hotels * card.hotel;
    if (player.character === 'insurer' && amount > 0) {
      log(state, `${player.name} 的保险覆盖了全部维修费（原价 $${amount}）`, 'success');
      amount = 0;
    }
    if (amount > 0) {
      log(state, `${player.name} 共有 ${houses} 间房、${hotels} 座酒店，维修费 $${amount}`);
      charge(state, player.id, amount);
    }
    if (!state.debt && state.phase !== 'gameover') completeLanding(state);
    return;
  }
  if (card.effect === 'advanceTo') {
    const distance = (card.index - player.position + state.board.length) % state.board.length;
    movePlayer(state, player.id, distance);
    resolveAfterCardMove(state);
    return;
  }
  if (card.effect === 'advanceNearest') {
    let target = player.position;
    for (let step = 1; step <= state.board.length; step += 1) {
      const index = (player.position + step) % state.board.length;
      if (state.board[index].type === card.targetType) {
        target = index;
        break;
      }
    }
    movePlayer(state, player.id, (target - player.position + state.board.length) % state.board.length);
    resolveAfterCardMove(state);
    return;
  }
  if (card.effect === 'back') {
    movePlayer(state, player.id, -card.steps);
    resolveAfterCardMove(state);
  }
}

// 卡牌/机构移动后统一进入正常落点结算：用结算深度只防无限连锁（深度 ≥2 不再抽新卡/办机构）
function resolveAfterCardMove(state) {
  state.landingDepth = (state.landingDepth ?? 0) + 1;
  try {
    resolveCurrentTile(state);
  } finally {
    state.landingDepth = Math.max(0, (state.landingDepth ?? 1) - 1);
  }
}

function institutionCard(state, tile) {
  const player = currentPlayer(state);
  let options;
  switch (tile.institution) {
    case 'airport':
      options = [
        { label: '搭乘枢纽航线：前往最近车站', effect: 'advanceNearest', targetType: 'station' },
        { label: '公务出行：前进 4 格', effect: 'move', steps: 4 }
      ];
      break;
    case 'bank':
      options = [
        player.loan === 0
          ? { label: `申请经营贷款 $${LOAN_AMOUNT}（${LOAN_INSTALLMENTS} 期，每期 $${LOAN_INSTALLMENT}）`, effect: 'institutionLoan' }
          : { label: `提前偿还一期贷款 $${LOAN_INSTALLMENT}（剩余 ${player.loan} 期）`, effect: 'institutionRepay', cost: LOAN_INSTALLMENT },
        { label: '办理稳健理财：获得 $30', effect: 'money', amount: 30 }
      ];
      break;
    case 'stock': {
      const stock = [...state.stocks].sort((a, b) => a.price - b.price)[0];
      const cost = Math.max(10, Math.round(stock.price * 2 * 0.9));
      const held = Object.entries(player.holdings).filter(([, holding]) => holding.shares > 0).sort((a, b) => b[1].shares - a[1].shares)[0];
      options = [
        { label: `九折买入 ${stock.icon}${stock.name} 2 股（$${cost}）`, effect: 'institutionStockBuy', stock: stock.id, shares: 2, cost },
        held
          ? { label: `按市价卖出 ${state.stocks.find((item) => item.id === held[0]).name} ${Math.ceil(held[1].shares / 2)} 股`, effect: 'institutionStockSell', stock: held[0], shares: Math.ceil(held[1].shares / 2) }
          : { label: '参加投研讲座：获得 $35', effect: 'money', amount: 35 }
      ];
      break;
    }
    case 'university':
      options = [
        player.items.length < ITEM_CAP
          ? { label: '进修商业课程：付 $70 获得一张随机道具', effect: 'institutionCourse', cost: 70 }
          : { label: '参加公开答辩：获得 $50', effect: 'money', amount: 50 },
        { label: '领取研究补贴：获得 $30', effect: 'money', amount: 30 }
      ];
      break;
    case 'cityhall':
      options = [
        player.items.length < ITEM_CAP
          ? { label: '缴纳 $40 城市维护费，获得财神卡', effect: 'institutionItem', item: 'fortune', cost: 40 }
          : { label: '领取市政退税：获得 $50', effect: 'money', amount: 50 },
        { label: '领取公共服务补贴：获得 $30', effect: 'money', amount: 30 }
      ];
      break;
    case 'construction': {
      const candidates = getPlayerProperties(state, player.id).filter((item) => {
        if (item.type !== 'street' || item.houses >= 5 || !ownsFullGroup(state, player.id, item.group)) return false;
        const group = getGroupProperties(state, item.group);
        return !group.some((entry) => entry.mortgaged) && item.houses === Math.min(...group.map((entry) => entry.houses));
      }).sort((a, b) => getHouseCost(state, player.id, a) - getHouseCost(state, player.id, b));
      const target = candidates[0];
      const cost = target ? Math.max(30, Math.round(getHouseCost(state, player.id, target) * 0.65)) : 0;
      options = [
        target
          ? { label: `快速审批：${target.name} 升一级（$${cost}）`, effect: 'institutionBuild', tile: state.board.indexOf(target), cost }
          : { label: '规划踏勘：前进 3 格', effect: 'move', steps: 3 },
        { label: '出售剩余建材：获得 $40', effect: 'money', amount: 40 }
      ];
      break;
    }
    case 'clinic':
      options = [
        player.items.length < ITEM_CAP
          ? { label: '购买急救包：付 $40 获得急救卡', effect: 'institutionItem', item: 'heal', cost: 40 }
          : { label: '领取医疗补助：获得 $50', effect: 'money', amount: 50 },
        { label: '参加健康讲座：获得 $25', effect: 'money', amount: 25 }
      ];
      break;
    case 'court':
      options = [
        { label: '申请法律援助：付 $50 获得一张免狱卡', effect: 'buyJailCard', cost: 50 },
        { label: '接受仲裁调解：获得 $25', effect: 'money', amount: 25 }
      ];
      break;
    case 'port':
      options = [
        { label: '搭乘港口联运：前往最近车站', effect: 'advanceNearest', targetType: 'station' },
        { label: '领取联运补贴 $20 并前进 4 格', effect: 'moveMoney', steps: 4, amount: 20 }
      ];
      break;
    case 'customs':
      options = [
        player.items.length < ITEM_CAP
          ? { label: '办理通行许可：付 $45 获得路障卡', effect: 'institutionItem', item: 'roadblock', cost: 45 }
          : { label: '领取关税退税：获得 $50', effect: 'money', amount: 50 },
        { label: '快速清关：获得 $30', effect: 'money', amount: 30 }
      ];
      break;
    case 'library':
      options = [
        { label: '研读城市档案：抽取一张社区基金卡', effect: 'drawCommunity' },
        { label: '领取文献补贴：获得 $25', effect: 'money', amount: 25 }
      ];
      break;
    case 'museum':
      options = [
        player.items.length < ITEM_CAP
          ? { label: '参加文化策展：付 $35 获得免租券', effect: 'institutionItem', item: 'rentShield', cost: 35 }
          : { label: '领取文化补贴：获得 $50', effect: 'money', amount: 50 },
        { label: '参观公共展览：获得 $25', effect: 'money', amount: 25 }
      ];
      break;
    case 'tv':
      options = [
        player.items.length < ITEM_CAP
          ? { label: '发布利好报道：付 $45 获得利好内幕', effect: 'institutionItem', item: 'stockPump', cost: 45 }
          : { label: '领取媒体合作费：获得 $50', effect: 'money', amount: 50 },
        player.items.length < ITEM_CAP
          ? { label: '发布利空评论：付 $45 获得利空传闻', effect: 'institutionItem', item: 'stockDump', cost: 45 }
          : { label: '领取广告分红：获得 $40', effect: 'money', amount: 40 },
        { label: '暂不办理，离开电视台', effect: 'money', amount: 0 }
      ];
      break;
    case 'sports':
      options = [
        { label: '参加城市马拉松：前进 5 格', effect: 'move', steps: 5 },
        { label: '健身休整：后退 2 格并领取 $25', effect: 'moveMoney', steps: -2, amount: 25 }
      ];
      break;
    case 'expo':
      options = [
        player.items.length < ITEM_CAP
          ? { label: '举办商业会展：付 $55 获得财神卡', effect: 'institutionItem', item: 'fortune', cost: 55 }
          : { label: '领取会展分红：获得 $50', effect: 'money', amount: 50 },
        { label: '领取参展补贴：获得 $35', effect: 'money', amount: 35 }
      ];
      break;
    case 'lab':
      options = [
        player.items.length < ITEM_CAP
          ? { label: '参与导航实验：付 $55 获得遥控骰子', effect: 'institutionItem', item: 'remoteDice', cost: 55 }
          : { label: '领取科研补助：获得 $50', effect: 'money', amount: 50 },
        player.items.length < ITEM_CAP
          ? { label: '参与市场实验：付 $45 获得利好内幕', effect: 'institutionItem', item: 'stockPump', cost: 45 }
          : { label: '领取数据补贴：获得 $40', effect: 'money', amount: 40 },
        { label: '暂不参与，离开实验室', effect: 'money', amount: 0 }
      ];
      break;
    case 'charity':
      options = [
        player.items.length < ITEM_CAP
          ? { label: '参与公益募捐：付 $40 获得均富卡', effect: 'institutionItem', item: 'equalize', cost: 40 }
          : { label: '领取公益配捐：获得 $50', effect: 'money', amount: 50 },
        { label: '参加志愿活动：获得 $30', effect: 'money', amount: 30 }
      ];
      break;
    case 'tradeCenter':
      options = [
        player.items.length < ITEM_CAP
          ? { label: '布置商业防线：付 $50 获得地雷卡', effect: 'institutionItem', item: 'mine', cost: 50 }
          : { label: '领取商贸分红：获得 $50', effect: 'money', amount: 50 },
        player.items.length < ITEM_CAP
          ? { label: '设置交通疏导：付 $40 获得路障卡', effect: 'institutionItem', item: 'roadblock', cost: 40 }
          : { label: '领取物流补贴：获得 $40', effect: 'money', amount: 40 },
        { label: '暂不布置，离开商贸中心', effect: 'money', amount: 0 }
      ];
      break;
    case 'taxBureau':
      options = [
        player.items.length < ITEM_CAP
          ? { label: '申请稽查协助：付 $45 获得查税卡', effect: 'institutionItem', item: 'taxAudit', cost: 45 }
          : { label: '领取税务返还：获得 $50', effect: 'money', amount: 50 },
        { label: '办理税务减免：获得 $25', effect: 'money', amount: 25 }
      ];
      break;
    case 'mint':
      options = [
        { label: '付 $100 参与纪念币投资（50% 概率得 $300）', effect: 'venture', cost: 100, win: 300 },
        { label: '领取铸币分红：获得 $20', effect: 'money', amount: 20 }
      ];
      break;
    default:
      options = [
        { label: '休闲露营：后退 2 格并领取 $20', effect: 'moveMoney', steps: -2, amount: 20 },
        { label: '健身步道：前进 3 格', effect: 'move', steps: 3 }
      ];
  }
  return { id: `institution-${tile.id}`, text: `${tile.name}：请选择要办理的业务`, options };
}

export function chooseCardOption(state, optionIndex) {
  const pending = state.pendingChoice;
  if (state.phase !== 'choice' || !pending) return { ok: false, error: '当前没有待抉择的卡牌' };
  const player = currentPlayer(state);

  if (pending.type === 'reroll') {
    if (optionIndex === 0) {
      player.rerolls -= 1;
      const replacement = drawCard(state, pending.kind);
      state.pendingChoice = null;
      log(state, `${player.name} 动用保险重抽了一张${pending.kind === 'chance' ? '机会' : '社区基金'}（剩余 ${player.rerolls} 次）`, 'success');
      state.phase = 'roll';
      applyCard(state, pending.kind, replacement);
      return { ok: true, rerolled: true };
    }
    const card = pending.card;
    state.pendingChoice = null;
    state.phase = 'roll';
    applyCard(state, pending.kind, card);
    return { ok: true, rerolled: false };
  }

  const option = pending.card.options[optionIndex];
  if (!option) return { ok: false, error: '选项无效' };
  const cost = option.cost ?? 0;
  if (player.cash < cost) return { ok: false, error: `现金不足，该选项需要 $${cost}` };
  state.pendingChoice = null;
  state.phase = 'roll';
  log(state, `${player.name} 选择：${option.label}`, 'card');

  if (option.effect === 'money') {
    player.cash += option.amount;
    completeLanding(state);
    return { ok: true };
  }
  if (option.effect === 'venture') {
    player.cash -= option.cost;
    if (state.rng() < 0.5) {
      player.cash += option.win;
      log(state, `投资成功！${player.name} 获得 $${option.win}`, 'success');
    } else {
      log(state, `投资打了水漂，${player.name} 损失 $${option.cost}`, 'danger');
    }
    completeLanding(state);
    return { ok: true };
  }
  if (option.effect === 'buyJailCard') {
    player.cash -= option.cost;
    player.jailCards += 1;
    log(state, `${player.name} 认购成功，获得一张免狱卡`, 'success');
    completeLanding(state);
    return { ok: true };
  }
  if (option.effect === 'institutionLoan') {
    player.loan = LOAN_INSTALLMENTS;
    player.cash += LOAN_AMOUNT;
    log(state, `${player.name} 在银行办理贷款 $${LOAN_AMOUNT}，之后 ${LOAN_INSTALLMENTS} 期还款`, 'money');
    completeLanding(state);
    return { ok: true };
  }
  if (option.effect === 'institutionRepay') {
    player.cash -= option.cost;
    player.loan = Math.max(0, player.loan - 1);
    log(state, `${player.name} 提前偿还一期贷款（剩余 ${player.loan} 期）`, 'money');
    completeLanding(state);
    return { ok: true };
  }
  if (option.effect === 'institutionStockBuy') {
    const stock = state.stocks.find((item) => item.id === option.stock);
    player.cash -= option.cost;
    const holding = player.holdings[stock.id] ?? { shares: 0, cost: 0 };
    holding.shares += option.shares;
    holding.cost += option.cost;
    player.holdings[stock.id] = holding;
    log(state, `${player.name} 通过证券交易所九折买入 ${stock.icon}${stock.name} ${option.shares} 股`, 'money');
    completeLanding(state);
    return { ok: true };
  }
  if (option.effect === 'institutionStockSell') {
    const stock = state.stocks.find((item) => item.id === option.stock);
    const holding = player.holdings[stock.id];
    const amount = Math.min(option.shares, holding?.shares ?? 0);
    if (amount < 1) return { ok: false, error: '没有可卖出的持仓' };
    const proceeds = stock.price * amount;
    holding.cost = Math.round(holding.cost * (1 - amount / holding.shares));
    holding.shares -= amount;
    if (holding.shares === 0) delete player.holdings[stock.id];
    player.cash += proceeds;
    log(state, `${player.name} 通过证券交易所卖出 ${stock.name} ${amount} 股，回笼 $${proceeds}`, 'money');
    completeLanding(state);
    return { ok: true };
  }
  if (option.effect === 'institutionCourse' || option.effect === 'institutionItem') {
    player.cash -= option.cost;
    giveItem(state, player.id, option.item ?? null);
    completeLanding(state);
    return { ok: true };
  }
  if (option.effect === 'institutionBuild') {
    const tile = state.board[option.tile];
    if (!tile || tile.owner !== player.id || tile.houses >= 5) return { ok: false, error: '该物业当前不能升级' };
    // 建设局快速审批与普通建房同一资格：同组无抵押、均衡建设
    const blocked = assertGroupBuildable(state, tile.group);
    if (blocked) return blocked;
    const group = getGroupProperties(state, tile.group);
    if (tile.houses > Math.min(...group.map((item) => item.houses))) {
      return { ok: false, error: '必须均衡建设：先给同组房屋较少的街道建房' };
    }
    player.cash -= option.cost;
    tile.houses += 1;
    log(state, `${player.name} 通过建设局快速审批，在 ${tile.name} ${tile.houses === 5 ? '建成酒店' : '升一级'}（$${option.cost}）`, 'success');
    completeLanding(state);
    return { ok: true };
  }
  if (option.effect === 'drawCommunity') {
    applyCard(state, 'community', drawCard(state, 'community'));
    return { ok: true };
  }
  if (option.effect === 'advanceNearest') {
    let target = player.position;
    for (let step = 1; step <= state.board.length; step += 1) {
      const index = (player.position + step) % state.board.length;
      if (state.board[index].type === option.targetType) {
        target = index;
        break;
      }
    }
    movePlayer(state, player.id, (target - player.position + state.board.length) % state.board.length);
    resolveAfterCardMove(state);
    return { ok: true };
  }
  if (option.effect === 'move') {
    movePlayer(state, player.id, option.steps);
    resolveAfterCardMove(state);
    return { ok: true };
  }
  if (option.effect === 'moveMoney') {
    player.cash += option.amount;
    movePlayer(state, player.id, option.steps);
    resolveAfterCardMove(state);
    return { ok: true };
  }
  completeLanding(state);
  return { ok: true };
}

export function resolveCurrentTile(state, options = {}) {
  const player = currentPlayer(state);
  const tileIndex = player.position;
  const tile = state.board[tileIndex];
  const depth = Math.max(0, Number(options.depth) || state.landingDepth || 0);

  if (tile.mine !== undefined && tile.mine !== player.id) {
    const mineOwner = tile.mine;
    delete tile.mine;
    hospitalize(state, player.id, 2, `踩中 ${state.players[mineOwner].name} 埋的地雷`);
    completeLanding(state);
    return;
  }

  if (isOwnable(tile)) {
    if (tile.owner === null) {
      state.pendingPurchase = tileIndex;
      state.phase = 'purchase';
      log(state, `${player.name} 来到 ${tile.name}，售价 $${getPurchasePrice(state, tile)}`);
      return;
    }
    if (tile.owner !== player.id) {
      const rent = getRent(state, tileIndex, state.dice[0] + state.dice[1]);
      const owner = state.players[tile.owner];
      if (rent === 0) {
        log(state, `${tile.name} 已抵押，${player.name} 本次免租`);
      } else if (player.rentShields > 0) {
        player.rentShields -= 1;
        log(state, `${player.name} 用免租券抵掉了 ${tile.name} 的租金 $${rent}`, 'success');
      } else {
        log(state, `${player.name} 在 ${tile.name} 向 ${owner.name} 支付租金 $${rent}`, 'money');
        charge(state, player.id, rent, tile.owner);
      }
      if (!state.debt && state.phase !== 'gameover') completeLanding(state);
      return;
    }
    log(state, `${player.name} 回到自己的 ${tile.name}`);
    completeLanding(state);
    return;
  }

  if (tile.type === 'institution' && depth < 2) {
    const card = institutionCard(state, tile);
    state.pendingChoice = { type: 'institution', kind: 'institution', tileIndex, card };
    state.phase = 'choice';
    log(state, `${player.name} 来到 ${tile.name}，可以办理机构业务`, 'info');
    return;
  }

  if ((tile.type === 'chance' || tile.type === 'community') && depth < 2) {
    const card = drawCard(state, tile.type);
    if (player.rerolls > 0 && cardIsHarmful(state, player.id, card)) {
      state.lastCard = { ...card, kind: tile.type };
      state.pendingChoice = { type: 'reroll', card, kind: tile.type };
      state.phase = 'choice';
      log(state, `${player.name} 抽到不利卡牌，可动用保险重抽（剩余 ${player.rerolls} 次）`, 'card');
      return;
    }
    applyCard(state, tile.type, card);
    return;
  }
  if (tile.type === 'institution' || tile.type === 'chance' || tile.type === 'community') {
    // depth ≥ 2 才会走到这里：连锁移动到此为止，明确提示而不是静默跳过
    log(state, `${player.name} 连锁移动到 ${tile.name}：本条结算链不再触发新效果`, 'info');
  }
  if (tile.type === 'tax') {
    const amount = getTaxAmount(state, player.id, tile);
    log(state, `${player.name} 缴纳${tile.name} $${amount}`, 'money');
    charge(state, player.id, amount);
    if (!state.debt && state.phase !== 'gameover') completeLanding(state);
    return;
  }
  if (tile.type === 'go-jail') {
    goToJail(state, player.id);
    completeLanding(state);
    return;
  }
  if (tile.type === 'jail') log(state, `${player.name} 只是来探监`);
  if (tile.type === 'parking') log(state, `${player.name} 在免费停车区休整`);
  completeLanding(state);
}

function moveAndResolve(state, steps) {
  const player = currentPlayer(state);
  const path = movePlayer(state, player.id, steps);
  state.landingDepth = 0; // 骰子移动开启新的结算链
  resolveCurrentTile(state);
  return {
    ok: true,
    dice: [...state.dice],
    steps,
    path,
    tileIndex: player.position,
    card: state.lastCard
  };
}

function twoDice(state) {
  return [1 + Math.floor(state.rng() * 6), 1 + Math.floor(state.rng() * 6)];
}

export function roll(state, options = {}) {
  if (state.phase !== 'roll') return { ok: false, error: '现在不能掷骰' };
  const player = currentPlayer(state);
  if (player.bankrupt) return { ok: false, error: '玩家已出局' };
  if (player.hospitalTurns > 0) return { ok: false, error: '住院中：请静养、缴费或急救出院' };
  state.lastCard = null;

  if (options.fixedSteps !== undefined) {
    // 狱中/住院一律不允许遥控骰子移动（只能正常掷骰或缴费/用卡离开）
    if (player.inJail || player.hospitalTurns > 0) return { ok: false, error: '狱中或住院时不能使用遥控骰子' };
    if (!player.remoteDice) return { ok: false, error: '需要先使用遥控骰子' };
    const steps = Math.max(1, Math.min(6, Math.floor(options.fixedSteps)));
    player.remoteDice = false;
    state.doublesCount = 0;
    state.rollAgain = false;
    const first = Math.min(6, Math.max(1, Math.ceil(steps / 2)));
    const dice = steps === 1 ? [1, 0] : [first, steps - first];
    state.dice = dice;
    log(state, `${player.name} 遥控骰子：直走 ${steps} 步`, 'card');
    return moveAndResolve(state, steps);
  }

  const dice = twoDice(state);
  const steps = dice[0] + dice[1];
  state.dice = dice;
  const isDouble = dice[0] === dice[1];

  if (player.inJail) {
    state.rollAgain = false;
    if (isDouble) {
      player.inJail = false;
      player.jailAttempts = 0;
      state.doublesCount = 0;
      log(state, `${player.name} 掷出双骰 ${dice[0]}+${dice[1]}，出狱并前进 ${steps} 格`, 'success');
      return moveAndResolve(state, steps);
    }
    player.jailAttempts += 1;
    if (player.jailAttempts < 3) {
      log(state, `${player.name} 未能掷出双骰，还需尝试 ${3 - player.jailAttempts} 次`);
      state.phase = 'end';
      return { ok: true, dice, steps, path: [], tileIndex: player.position, jailMiss: true };
    }
    player.inJail = false;
    player.jailAttempts = 0;
    const fine = getJailFine(state, player.id);
    log(state, `${player.name} 第三次仍未掷出双骰，缴纳 $${fine} 后前进`, 'danger');
    charge(state, player.id, fine, null, { type: 'move', steps });
    if (!state.debt && !player.bankrupt) return moveAndResolve(state, steps);
    return { ok: true, dice, steps, path: [], tileIndex: player.position, jailFine: true };
  }

  state.doublesCount = isDouble ? state.doublesCount + 1 : 0;
  if (state.doublesCount >= 3) {
    log(state, `${player.name} 连续三次双骰，立即入狱`, 'danger');
    goToJail(state, player.id);
    state.phase = 'end';
    return { ok: true, dice, steps, path: [], tileIndex: player.position, tripleDouble: true };
  }
  state.rollAgain = isDouble;
  return moveAndResolve(state, steps);
}

export function buyCurrent(state) {
  if (state.phase !== 'purchase' || state.pendingPurchase === null) {
    return { ok: false, error: '当前没有可购买的物业' };
  }
  const player = currentPlayer(state);
  const tile = state.board[state.pendingPurchase];
  const price = getPurchasePrice(state, tile);
  if (player.cash < price) return { ok: false, error: '现金不足' };
  player.cash -= price;
  tile.owner = player.id;
  state.pendingPurchase = null;
  log(state, `${player.name} 以 $${price} 购入 ${tile.name}`, 'success');
  completeLanding(state);
  return { ok: true, tileIndex: state.board.indexOf(tile) };
}

export function skipPurchase(state) {
  if (state.phase !== 'purchase' || state.pendingPurchase === null) {
    return { ok: false, error: '当前没有待决定的物业' };
  }
  const tileIndex = state.pendingPurchase;
  const tile = state.board[tileIndex];
  state.pendingPurchase = null;
  startAuction(state, tileIndex);
  return { ok: true, auction: true, tileIndex: state.board.indexOf(tile) };
}

// ---- 拍卖 ----

function auctionBidder(state) {
  return state.auction?.order[state.auction.pointer] ?? null;
}

export function getAuctionBidder(state) {
  return auctionBidder(state);
}

function advanceAuction(state) {
  const auction = state.auction;
  if (!auction) return;
  const alive = auction.order.filter((id) => !auction.passed.includes(id) && !state.players[id].bankrupt);
  const others = alive.filter((id) => id !== auction.leader);
  if (alive.length === 0 || (auction.leader !== null && others.length === 0)) {
    finishAuction(state);
    return;
  }
  for (let step = 1; step <= auction.order.length; step += 1) {
    const next = (auction.pointer + step) % auction.order.length;
    const id = auction.order[next];
    if (!auction.passed.includes(id) && !state.players[id].bankrupt) {
      auction.pointer = next;
      return;
    }
  }
}

function finishAuction(state) {
  const auction = state.auction;
  const tile = state.board[auction.tile];
  state.auction = null;
  if (auction.leader === null) {
    log(state, `${tile.name} 流拍，物业仍归银行`, 'auction');
  } else {
    const winner = state.players[auction.leader];
    winner.cash -= auction.currentBid;
    tile.owner = auction.leader;
    log(state, `拍卖成交：${winner.name} 以 $${auction.currentBid} 拍下 ${tile.name}`, 'auction');
  }
  completeLanding(state);
}

function startAuction(state, tileIndex) {
  const tile = state.board[tileIndex];
  const order = [];
  for (let step = 1; step <= state.players.length; step += 1) {
    const id = (state.current + step) % state.players.length;
    if (!state.players[id].bankrupt) order.push(id);
  }
  state.auction = { tile: tileIndex, currentBid: 0, leader: null, order, pointer: 0, passed: [] };
  state.phase = 'auction';
  log(state, `${currentPlayer(state).name} 放弃购买 ${tile.name}，全场拍卖开始（起拍 $${AUCTION_MIN_BID}）`, 'auction');
}

export function placeBid(state, playerId, amount) {
  const auction = state.auction;
  if (state.phase !== 'auction' || !auction) return { ok: false, error: '当前没有进行中的拍卖' };
  if (auctionBidder(state) !== playerId) return { ok: false, error: '还没轮到你出价' };
  const player = state.players[playerId];
  const minBid = Math.max(AUCTION_MIN_BID, auction.currentBid + AUCTION_MIN_INCREMENT);
  if (!Number.isFinite(amount) || amount < minBid) return { ok: false, error: `出价至少 $${minBid}` };
  amount = Math.floor(amount);
  if (player.cash < amount) return { ok: false, error: '现金不足' };
  auction.currentBid = amount;
  auction.leader = playerId;
  const tile = state.board[auction.tile];
  log(state, `${player.name} 出价 $${amount}（${tile.name}）`, 'auction');
  advanceAuction(state);
  return { ok: true, done: !state.auction };
}

export function passBid(state, playerId) {
  const auction = state.auction;
  if (state.phase !== 'auction' || !auction) return { ok: false, error: '当前没有进行中的拍卖' };
  if (auctionBidder(state) !== playerId) return { ok: false, error: '还没轮到你决定' };
  auction.passed.push(playerId);
  log(state, `${state.players[playerId].name} 放弃出价`, 'auction');
  advanceAuction(state);
  return { ok: true, done: !state.auction };
}

export function endTurn(state) {
  if (state.phase !== 'end') return { ok: false, error: '请先完成当前操作' };
  const previous = state.current;
  state.rollAgain = false;
  state.doublesCount = 0;
  state.lastCard = null;
  let next = previous;
  do {
    next = (next + 1) % state.players.length;
  } while (state.players[next].bankrupt && next !== previous);
  state.current = next;
  if (next <= previous) {
    state.round += 1;
    tickEvent(state);
    tickStocks(state);
  }
  if (state.round > state.maxRounds) {
    finishByNetWorth(state);
    return { ok: true, gameover: true };
  }
  state.phase = 'roll';
  const player = state.players[next];
  if (player.fortuneRounds > 0) player.fortuneRounds -= 1;
  if (player.loan > 0) {
    player.loan -= 1;
    log(state, `${player.name} 偿还银行贷款分期 $${LOAN_INSTALLMENT}${player.loan === 0 ? '，贷款已还清' : `（剩余 ${player.loan} 期）`}`, 'money');
    charge(state, next, LOAN_INSTALLMENT, null, { type: 'roll' });
  }
  return { ok: true, current: next };
}

function canManage(state, playerId, allowDebt = false) {
  if (state.current !== playerId || state.players[playerId].bankrupt) return false;
  if (allowDebt && state.debt?.player === playerId) return true;
  return ['roll', 'end'].includes(state.phase);
}

export function takeLoan(state, playerId) {
  const player = state.players[playerId];
  if (!canManage(state, playerId)) return { ok: false, error: '当前不能贷款' };
  if (player.loan > 0) return { ok: false, error: '你还有未还清的贷款' };
  if (state.debt) return { ok: false, error: '清算期间不能贷款' };
  player.loan = LOAN_INSTALLMENTS;
  player.cash += LOAN_AMOUNT;
  log(state, `${player.name} 向银行贷款 $${LOAN_AMOUNT}，之后 ${LOAN_INSTALLMENTS} 个回合各还 $${LOAN_INSTALLMENT}（共 $${LOAN_INSTALLMENT * LOAN_INSTALLMENTS}）`, 'money');
  return { ok: true };
}

/** 同组建设资格：全部为街道且无抵押。普通建房/建设局快速审批/天使卡共用。 */
function assertGroupBuildable(state, group) {
  const tiles = getGroupProperties(state, group);
  if (tiles.some((tile) => tile.type !== 'street')) return { ok: false, error: '该组不能建设' };
  if (tiles.some((tile) => tile.mortgaged)) return { ok: false, error: '同组有物业抵押中，不能建房' };
  return null;
}

export function buildHouse(state, playerId, tileIndex) {
  if (!canManage(state, playerId)) return { ok: false, error: '当前不能建房' };
  const tile = state.board[tileIndex];
  if (!tile || tile.type !== 'street' || tile.owner !== playerId) return { ok: false, error: '请选择自己的街道' };
  if (!ownsFullGroup(state, playerId, tile.group)) return { ok: false, error: `需要集齐「${GROUPS[tile.group].name}」全部街道` };
  const blocked = assertGroupBuildable(state, tile.group);
  if (blocked) return blocked;
  const group = getGroupProperties(state, tile.group);
  if (tile.houses >= 5) return { ok: false, error: '这里已经是酒店' };
  if (tile.houses > Math.min(...group.map((item) => item.houses))) {
    return { ok: false, error: '必须均衡建设：先给同组房屋较少的街道建房' };
  }
  const player = state.players[playerId];
  const cost = getHouseCost(state, playerId, tile);
  if (player.cash < cost) return { ok: false, error: '现金不足' };
  player.cash -= cost;
  tile.houses += 1;
  log(state, `${player.name} 在 ${tile.name} ${tile.houses === 5 ? '建成酒店' : `建到 ${tile.houses} 间房`}（$${cost}）`, 'success');
  return { ok: true };
}

export function sellHouse(state, playerId, tileIndex) {
  if (!canManage(state, playerId, true)) return { ok: false, error: '当前不能卖房' };
  const tile = state.board[tileIndex];
  if (!tile || tile.type !== 'street' || tile.owner !== playerId || tile.houses <= 0) {
    return { ok: false, error: '这里没有可出售的房屋' };
  }
  const group = getGroupProperties(state, tile.group);
  if (tile.houses < Math.max(...group.map((item) => item.houses))) {
    return { ok: false, error: '必须均衡出售：先卖同组房屋较多的街道' };
  }
  tile.houses -= 1;
  const proceeds = Math.floor(tile.houseCost / 2);
  credit(state, playerId, proceeds);
  log(state, `${state.players[playerId].name} 出售 ${tile.name} 的房屋，回笼 $${proceeds}`, 'money');
  afterLiquidation(state, playerId);
  return { ok: true };
}

export function mortgageProperty(state, playerId, tileIndex) {
  if (!canManage(state, playerId, true)) return { ok: false, error: '当前不能抵押' };
  const tile = state.board[tileIndex];
  if (!isOwnable(tile) || tile.owner !== playerId || tile.mortgaged) return { ok: false, error: '该物业不能抵押' };
  if (tile.type === 'street' && getGroupProperties(state, tile.group).some((item) => item.houses > 0)) {
    return { ok: false, error: '同组仍有房屋，需先全部出售' };
  }
  tile.mortgaged = true;
  const proceeds = getMortgageProceeds(state, playerId, tile);
  credit(state, playerId, proceeds);
  log(state, `${state.players[playerId].name} 抵押 ${tile.name}，获得 $${proceeds}`, 'money');
  afterLiquidation(state, playerId);
  return { ok: true };
}

export function unmortgageProperty(state, playerId, tileIndex) {
  if (!canManage(state, playerId)) return { ok: false, error: '当前不能赎回' };
  const tile = state.board[tileIndex];
  if (!isOwnable(tile) || tile.owner !== playerId || !tile.mortgaged) return { ok: false, error: '该物业不在抵押中' };
  const cost = getRedeemCost(state, playerId, tile);
  const player = state.players[playerId];
  if (player.cash < cost) return { ok: false, error: `赎回需要 $${cost}` };
  player.cash -= cost;
  tile.mortgaged = false;
  log(state, `${player.name} 以 $${cost} 赎回 ${tile.name}`, 'success');
  return { ok: true };
}

export function payJailFine(state) {
  const player = currentPlayer(state);
  if (state.phase !== 'roll' || !player.inJail) return { ok: false, error: '现在不需要缴纳罚金' };
  const fine = getJailFine(state, player.id);
  player.inJail = false;
  player.jailAttempts = 0;
  log(state, `${player.name} 缴纳 $${fine} 出狱`);
  charge(state, player.id, fine, null, { type: 'roll' });
  if (!state.debt && !player.bankrupt) state.phase = 'roll';
  return { ok: true };
}

export function useJailCard(state) {
  const player = currentPlayer(state);
  if (state.phase !== 'roll' || !player.inJail || player.jailCards <= 0) {
    return { ok: false, error: '没有可用的免狱卡' };
  }
  player.jailCards -= 1;
  player.inJail = false;
  player.jailAttempts = 0;
  log(state, `${player.name} 使用免狱卡出狱`, 'success');
  return { ok: true };
}

export function executeTrade(state, offer) {
  const { from, to } = offer;
  const give = { cash: 0, tiles: [], jailCards: 0, ...offer.give };
  const receive = { cash: 0, tiles: [], jailCards: 0, ...offer.receive };
  if (from === to || state.players[from]?.bankrupt || state.players[to]?.bankrupt) {
    return { ok: false, error: '交易对象无效' };
  }
  if (state.current !== from && state.current !== to) return { ok: false, error: '只能在任一方回合内交易' };
  if (state.debt || !['roll', 'end'].includes(state.phase)) return { ok: false, error: '当前状态不能交易' };
  // 非有限数值（NaN/Infinity）在取整前拦截，任何校验不过都不修改状态
  const finiteNonNegative = (value) => Number.isFinite(value) && value >= 0;
  if (!finiteNonNegative(give.cash) || !finiteNonNegative(receive.cash)
    || !finiteNonNegative(give.jailCards) || !finiteNonNegative(receive.jailCards)
    || !Array.isArray(give.tiles) || !Array.isArray(receive.tiles)) {
    return { ok: false, error: '交易数量无效' };
  }
  give.cash = Math.floor(give.cash);
  receive.cash = Math.floor(receive.cash);
  give.jailCards = Math.floor(give.jailCards);
  receive.jailCards = Math.floor(receive.jailCards);
  if (give.cash < 0 || receive.cash < 0 || give.jailCards < 0 || receive.jailCards < 0) {
    return { ok: false, error: '交易数量不能为负数' };
  }
  if (state.players[from].cash < give.cash || state.players[to].cash < receive.cash) {
    return { ok: false, error: '一方现金不足' };
  }
  if (state.players[from].jailCards < give.jailCards || state.players[to].jailCards < receive.jailCards) {
    return { ok: false, error: '一方免狱卡不足' };
  }
  const giveTiles = [...new Set(give.tiles)];
  const receiveTiles = [...new Set(receive.tiles)];
  for (const index of giveTiles) {
    const tile = state.board[index];
    if (!isOwnable(tile) || tile.owner !== from) return { ok: false, error: '报价中包含不属于你的物业' };
    if (tile.type === 'street' && getGroupProperties(state, tile.group).some((item) => item.houses > 0)) {
      return { ok: false, error: '有房屋的同组物业需先售房才能交易' };
    }
  }
  for (const index of receiveTiles) {
    const tile = state.board[index];
    if (!isOwnable(tile) || tile.owner !== to) return { ok: false, error: '要价中包含不属于对方的物业' };
    if (tile.type === 'street' && getGroupProperties(state, tile.group).some((item) => item.houses > 0)) {
      return { ok: false, error: '有房屋的同组物业需先售房才能交易' };
    }
  }
  state.players[from].cash += receive.cash - give.cash;
  state.players[to].cash += give.cash - receive.cash;
  state.players[from].jailCards += receive.jailCards - give.jailCards;
  state.players[to].jailCards += give.jailCards - receive.jailCards;
  for (const index of giveTiles) state.board[index].owner = to;
  for (const index of receiveTiles) state.board[index].owner = from;
  const parts = [];
  if (giveTiles.length) parts.push(`${giveTiles.length} 处物业`);
  if (give.cash) parts.push(`$${give.cash}`);
  if (give.jailCards) parts.push(`${give.jailCards} 张免狱卡`);
  const counter = [];
  if (receiveTiles.length) counter.push(`${receiveTiles.length} 处物业`);
  if (receive.cash) counter.push(`$${receive.cash}`);
  if (receive.jailCards) counter.push(`${receive.jailCards} 张免狱卡`);
  log(state, `${state.players[from].name} 与 ${state.players[to].name} 完成交易：${parts.join(' + ') || '无'} ⇄ ${counter.join(' + ') || '无'}`, 'success');
  return { ok: true };
}

export function forceDebtLiquidation(state, playerId) {
  if (state.debt?.player !== playerId) return { ok: false, error: '当前没有债务' };
  if (hasLiquidableAssets(state, playerId)) return { ok: false, error: '仍有可清算资产，不能跳过' };
  return declareBankruptcy(state, playerId);
}

export function getRanking(state) {
  return [...state.players].sort(rankCompare(state));
}
