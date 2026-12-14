// 大富翁规则加固回归：建设资格共用、落点结算链、数值防线、排名比较器
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, useItem, buildHouse, buyStock, sellStock, executeTrade,
  getRanking, chooseCardOption, getGroupProperties, getPlayerProperties, netWorth
} from '../src/monopoly/engine.js';

function game(options = {}) {
  return createGame({ boardSize: 40, rng: () => 0.5, ...options });
}

function findTile(state, predicate) {
  return state.board.findIndex((tile) => predicate(tile));
}

test('天使卡受同组抵押约束：抵押街区不能用天使卡升级', () => {
  const state = game({ playerCount: 2 });
  const groupKey = Object.keys(state.groupNames)[0];
  const tiles = getGroupProperties(state, groupKey);
  for (const tile of tiles) {
    tile.owner = 0;
    tile.mortgaged = false;
    tile.houses = 0;
  }
  state.players[0].items.push('angel');
  tiles[1].mortgaged = true;
  const blocked = useItem(state, 0, 'angel', { group: groupKey });
  assert.equal(blocked.ok, false, '成套但有抵押时天使卡必须被拒');
  assert.match(blocked.error, /抵押/);
  // 解除抵押但房数不均衡 → 仍被拒
  tiles[1].mortgaged = false;
  tiles[0].houses = 1;
  const uneven = useItem(state, 0, 'angel', { group: groupKey });
  assert.equal(uneven.ok, false, '房数不均衡（恶魔袭击后）不能用天使卡');
  assert.match(uneven.error, /均衡/);
  tiles[0].houses = 0;
  const ok = useItem(state, 0, 'angel', { group: groupKey });
  assert.equal(ok.ok, true);
  assert.ok(tiles.every((tile) => tile.houses === 1), '均衡时全组各升一级');
});

test('建设局快速审批同样受抵押与均衡建设约束', () => {
  const state = game({ playerCount: 2 });
  const tileIndex = findTile(state, (tile) => tile.type === 'street');
  const tile = state.board[tileIndex];
  const groupTiles = getGroupProperties(state, tile.group);
  for (const item of groupTiles) {
    item.owner = 0;
    item.mortgaged = false;
    item.houses = 0;
  }
  state.players[0].cash = 5000;
  const other = groupTiles.find((item) => item !== tile);
  other.mortgaged = true;
  state.phase = 'choice';
  state.pendingChoice = { type: 'institution', kind: 'institution', card: { text: '建设局', options: [{ label: '快速审批', effect: 'institutionBuild', tile: tileIndex, cost: 100 }] } };
  const blocked = chooseCardOption(state, 0);
  assert.equal(blocked.ok, false, '同组抵押时建设局不能快速审批');
  assert.match(blocked.error, /抵押/);
});

test('卡牌移动后正常结算落点：前进到机会格会抽卡（结算链限深）', () => {
  const state = game({ playerCount: 2 });
  const chanceIndex = findTile(state, (tile) => tile.type === 'chance');
  const start = (chanceIndex - 3 + state.board.length) % state.board.length;
  state.players[0].position = start;
  state.players[0].cash = 2000;
  state.phase = 'choice';
  state.pendingChoice = { type: 'choice', kind: 'chance', card: { text: '前进 3 格', options: [{ label: '前进 3 格', effect: 'move', steps: 3 }] } };
  const result = chooseCardOption(state, 0);
  assert.equal(result.ok, true, '卡牌移动应成功');
  assert.equal(state.players[0].position, chanceIndex, '玩家停在机会格');
  // 落点机会效果已进入正常结算：抽到新卡（lastCard）或进入 purchase/choice 等落点状态
  assert.ok(state.lastCard || state.pendingChoice || state.pendingPurchase !== null,
    '卡牌移动后落点效果不应被跳过');
});

test('股票买卖拦截非有限数值，现金与持股不被污染', () => {
  const state = game({ playerCount: 2 });
  state.players[0].cash = 2000;
  const stockId = state.stocks[0].id;
  const bad = buyStock(state, 0, stockId, Number.NaN);
  assert.equal(bad.ok, false);
  const inf = buyStock(state, 0, stockId, Number.POSITIVE_INFINITY);
  assert.equal(inf.ok, false);
  assert.equal(state.players[0].cash, 2000, '现金未被修改');
  assert.equal(state.players[0].holdings[stockId]?.shares ?? 0, 0, '持股未被修改');
  // 先正常买入再卖 NaN → 拒绝且持股不变
  assert.equal(buyStock(state, 0, stockId, 2).ok, true);
  const badSell = sellStock(state, 0, stockId, Number.NaN);
  assert.equal(badSell.ok, false);
  assert.equal(state.players[0].holdings[stockId].shares, 2);
});

test('交易报价携带非有限数值时整体拒绝，状态不变', () => {
  const state = game({ playerCount: 2 });
  const tileIndex = findTile(state, (tile) => tile.type === 'street');
  state.board[tileIndex].owner = 1;
  const before = { cash0: state.players[0].cash, cash1: state.players[1].cash };
  const bad = executeTrade(state, {
    from: 0, to: 1,
    give: { cash: Number.NaN, tiles: [], jailCards: 0 },
    receive: { cash: 0, tiles: [tileIndex], jailCards: 0 }
  });
  assert.equal(bad.ok, false);
  assert.equal(state.players[0].cash, before.cash0);
  assert.equal(state.players[1].cash, before.cash1);
  assert.equal(state.board[tileIndex].owner, 1, '物业归属未变');
});

test('终局排名与冠军共用同分比较器：总资产同则现金高者在前', () => {
  const state = game({ playerCount: 2 });
  // 找最便宜的物业给玩家 0，并让双方总资产恰好相等（现金不同）
  const ownable = state.board
    .map((tile, index) => ({ tile, index }))
    .filter((entry) => entry.tile.type === 'street' || entry.tile.type === 'station')
    .sort((a, b) => a.tile.price - b.tile.price)[0];
  const price = ownable.tile.price;
  state.board[ownable.index].owner = 0;
  state.players[0].cash = 1300 - price;
  state.players[1].cash = 1300;
  assert.equal(netWorth(state, 0), netWorth(state, 1), '前置条件：总资产相等');
  const ranking = getRanking(state);
  assert.equal(ranking[0].id, 1, '总资产相同时现金高者排前');
});
