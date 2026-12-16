// 大富翁商用级不变量模糊测试：
// 随机种子驱动整局 AI 自对弈，每一步后校验核心不变量。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame,
  endTurn,
  roll,
  buyCurrent,
  skipPurchase,
  passBid,
  placeBid,
  chooseCardOption,
  hospitalRest,
  payDischarge,
  payJailFine,
  useJailCard,
  useItem,
  getPlayerProperties
} from '../src/monopoly/engine.js';
import { aiBid, aiChooseCardOption, aiManage, aiResolveDebt, aiUseItems, shouldBuy } from '../src/monopoly/ai.js';
import { MAPS } from '../src/monopoly/maps.js';
import { ITEM_CAP } from '../src/monopoly/data.js';

const PHASES = new Set(['roll', 'purchase', 'auction', 'choice', 'end', 'debt', 'gameover']);

function rngFor(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function checkInvariants(state, context) {
  assert.ok(PHASES.has(state.phase), `${context}: 非法阶段 ${state.phase}`);
  for (const player of state.players) {
    assert.ok(Number.isFinite(player.cash), `${context}: 玩家 ${player.id} 现金非有限数`);
    assert.ok(player.cash >= 0, `${context}: 玩家 ${player.id} 现金为负 ${player.cash}`);
    assert.ok(Number.isInteger(player.position) && player.position >= 0 && player.position < state.board.length,
      `${context}: 玩家 ${player.id} 位置越界 ${player.position}`);
    assert.ok(player.items.length <= ITEM_CAP, `${context}: 玩家 ${player.id} 道具超上限`);
    assert.ok(player.jailCards >= 0 && player.jailAttempts >= 0 && player.jailAttempts <= 2 || player.inJail === false,
      `${context}: 玩家 ${player.id} 监狱状态异常`);
    for (const holding of Object.values(player.holdings)) {
      assert.ok(holding.shares > 0 && Number.isFinite(holding.shares), `${context}: 持股异常`);
    }
  }
  const ownership = new Set();
  for (const tile of state.board) {
    if (tile.owner !== null && tile.owner !== undefined) {
      assert.ok(!ownership.has(tile), `${context}: ${tile.name} 重复持有`);
      assert.ok(!state.players[tile.owner].bankrupt, `${context}: 破产者仍持有 ${tile.name}`);
      ownership.add(tile);
      assert.ok(Number.isInteger(tile.houses) && tile.houses >= 0 && tile.houses <= 5,
        `${context}: ${tile.name} 房屋数越界 ${tile.houses}`);
    }
  }
  for (const stock of state.stocks) {
    assert.ok(Number.isInteger(stock.price) && stock.price >= 5 && stock.price <= 999,
      `${context}: 股价越界 ${stock.id}=${stock.price}`);
  }
  if (state.auction) {
    assert.ok(state.phase === 'auction', `${context}: 拍卖状态不一致`);
    const alive = state.auction.order.filter((id) => !state.players[id].bankrupt);
    assert.ok(alive.length >= 1, `${context}: 拍卖无存活竞标者`);
    if (state.auction.leader !== null) {
      assert.ok(state.auction.currentBid > 0, `${context}: 有领先者但无出价`);
    }
  }
  if (state.event) {
    assert.ok(state.event.remaining >= 1, `${context}: 事件剩余轮数异常`);
  }
}

function playGame(seed, mapId, maxRounds = 14, level = 'normal') {
  const rng = rngFor(seed);
  const characters = ['banker', 'landlady', 'architect', 'insurer'];
  const state = createGame({ playerCount: 4, maxRounds, rng, characters, mapId });
  let steps = 0;
  while (state.phase !== 'gameover' && steps < 6000) {
    steps += 1;
    const player = state.players[state.current];
    if (state.phase === 'debt') {
      aiResolveDebt(state, player.id, level);
    } else if (state.phase === 'roll') {
      aiManage(state, player.id, level);
      if (player.hospitalTurns > 0) {
        if (player.items.includes('heal') && rng() < 0.5) useItem(state, player.id, 'heal');
        else if (player.cash > 600 && rng() < 0.4) payDischarge(state);
        else hospitalRest(state);
      } else if (player.inJail) {
        if (player.jailCards > 0 && rng() < 0.7) useJailCard(state);
        else if (player.cash > 220 || player.jailAttempts >= 2) payJailFine(state);
      }
      const fixed = state.phase === 'roll' ? aiUseItems(state, player.id, level) : null;
      if (state.phase === 'roll') roll(state, fixed ? { fixedSteps: fixed } : undefined);
    } else if (state.phase === 'purchase') {
      if (shouldBuy(state, player.id, state.pendingPurchase, level) && rng() > 0.15) buyCurrent(state);
      else skipPurchase(state);
    } else if (state.phase === 'auction') {
      const bidder = state.auction.order[state.auction.pointer];
      const decision = aiBid(state, bidder, level);
      if (decision.pass) passBid(state, bidder);
      else placeBid(state, bidder, decision.bid);
    } else if (state.phase === 'choice') {
      chooseCardOption(state, aiChooseCardOption(state, player.id, level));
    } else if (state.phase === 'end') {
      aiManage(state, player.id, level);
      endTurn(state);
    }
    checkInvariants(state, `seed=${seed} map=${mapId} step=${steps} round=${state.round}`);
  }
  assert.ok(steps < 6000, `seed=${seed} map=${mapId}: 未能在步数上限内结算`);
  assert.equal(state.phase, 'gameover');
  assert.notEqual(state.winner, null);
  return state;
}

test('fuzz: 60 局全 AI 对弈不变量（世界巡回图）', () => {
  for (let seed = 1; seed <= 60; seed += 1) playGame(seed, 'world');
});

test('fuzz: 大师档对弈不变量（4 局）', () => {
  for (let seed = 1; seed <= 4; seed += 1) playGame(seed, 'world', 14, 'hard');
});

test('fuzz: 每张文本地图 20 局不变量', () => {
  const maps = MAPS.map((pack) => pack.id).filter((id) => id !== 'world');
  for (const mapId of maps) {
    for (let seed = 100; seed < 120; seed += 1) playGame(seed, mapId, 10);
  }
});

test('fuzz: 破产/清算压力（低现金开局）', () => {
  for (let seed = 300; seed < 320; seed += 1) {
    const rng = rngFor(seed);
    const state = createGame({ playerCount: 4, maxRounds: 8, rng, startCash: 260 });
    let steps = 0;
    while (state.phase !== 'gameover' && steps < 4000) {
      steps += 1;
      const player = state.players[state.current];
      if (state.phase === 'debt') aiResolveDebt(state, player.id);
      else if (state.phase === 'roll') {
        if (player.hospitalTurns > 0) hospitalRest(state);
        else if (player.inJail) {
          if (player.jailCards > 0) useJailCard(state);
          else if (player.cash > 60 || player.jailAttempts >= 2) payJailFine(state);
        }
        if (state.phase === 'roll') roll(state);
      } else if (state.phase === 'purchase') {
        if (shouldBuy(state, player.id, state.pendingPurchase)) buyCurrent(state);
        else skipPurchase(state);
      } else if (state.phase === 'auction') {
        const bidder = state.auction.order[state.auction.pointer];
        const decision = aiBid(state, bidder);
        if (decision.pass) passBid(state, bidder);
        else placeBid(state, bidder, decision.bid);
      } else if (state.phase === 'choice') {
        chooseCardOption(state, aiChooseCardOption(state, player.id));
      } else if (state.phase === 'end') {
        aiManage(state, player.id);
        endTurn(state);
      }
      checkInvariants(state, `poor-seed=${seed} step=${steps}`);
    }
    assert.equal(state.phase, 'gameover');
  }
});
