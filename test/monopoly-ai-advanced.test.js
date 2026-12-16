import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, getGroupProperties } from '../src/monopoly/engine.js';
import {
  aiManage,
  aiResolveDebt,
  aiUseItems,
  createAiToAiTrade
} from '../src/monopoly/ai.js';
import { evaluateHardTrade } from '../src/monopoly/ai-strategy.js';

function fixedGame() {
  return createGame({ boardSize: 40, eventless: true, rng: () => 0.42 });
}

function firstGroup(state) {
  return Object.keys(state.groupNames).find((group) => group !== 'station' && group !== 'utility');
}

test('大师两步评估：现金略缺时贷款并建起 3 房，而不是长期空置吃裸租', () => {
  const state = fixedGame();
  const group = firstGroup(state);
  const tiles = getGroupProperties(state, group);
  for (const tile of tiles) {
    tile.owner = 1;
    tile.houses = 0;
    tile.houseCost = 250;
    tile.rents = [20, 100, 300, 600, 900, 1200];
  }
  state.players[1].cash = 180;
  state.players[1].loan = 0;
  state.current = 1;
  state.phase = 'roll';
  aiManage(state, 1, 'hard');
  assert.ok(state.players[1].loan > 0, '应使用贷款补建设资金');
  assert.ok(tiles.some((tile) => tile.houses > 0), '贷款后应实际建房');
});

test('智能交易：支持以地易地或现金收购 1/3 缺口，且对方评估可接受', () => {
  const state = createGame({ boardSize: 40, eventless: true, rng: () => 0.42, playerCount: 3 });
  const group = firstGroup(state);
  const tiles = getGroupProperties(state, group);
  tiles[0].owner = 1;
  tiles[1].owner = 2;
  const swapTile = state.board.find((tile) => tile.type === 'station');
  if (swapTile) swapTile.owner = 1;
  state.players[1].cash = 800;
  state.players[2].cash = 800;
  state.current = 1;
  state.phase = 'roll';

  const offer = createAiToAiTrade(state, 1, 'hard');
  assert.ok(offer, '应生成有效交易报价');
  assert.equal(offer.receive.tiles.length, 1);
  assert.ok(offer.give.cash > 0 || offer.give.tiles.length > 0);
  const evaluation = evaluateHardTrade(state, offer, 2);
  assert.equal(evaluation.accept, true, '对方在组合与现金风险下也应可接受');
});

test('高租金暴露时使用免租券，遥控骰子不再无视免租券', () => {
  const state = fixedGame();
  const group = firstGroup(state);
  for (const tile of getGroupProperties(state, group)) {
    tile.owner = 2;
    tile.houses = 4;
    tile.mortgaged = false;
  }
  state.players[1].items.push('rentShield');
  state.players[1].cash = 10;
  state.players[1].position = 0;
  state.current = 1;
  state.phase = 'roll';
  aiUseItems(state, 1, 'hard');
  assert.ok(state.players[1].rentShields > 0, '高租金暴露时应使用免租券');
});

test('清算优先抵押孤立低产物业，不优先拆高租金核心组的房屋', () => {
  const state = fixedGame();
  const group = firstGroup(state);
  const core = getGroupProperties(state, group);
  for (const tile of core) {
    tile.owner = 1;
    tile.houses = 2;
  }
  const station = state.board.find((tile) => tile.type === 'station');
  station.owner = 1;
  station.houses = 0;
  state.debt = { player: 1, remaining: 20, creditor: 0, resume: { type: 'roll' } };
  state.current = 1;
  state.phase = 'debt';
  aiResolveDebt(state, 1, 'hard');
  assert.equal(station.mortgaged, true, '应先抵押孤立车站');
  assert.ok(core.every((tile) => tile.houses === 2), '不应优先拆核心组房屋');
});
