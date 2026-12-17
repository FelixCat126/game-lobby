import test from 'node:test';
import assert from 'node:assert/strict';
import {
  JAIL_FINE,
  giveItem,
  buildHouse,
  buyCurrent,
  buyStock,
  chooseCardOption,
  createGame,
  endTurn,
  executeTrade,
  getHouseCost,
  getPurchasePrice,
  getRedeemCost,
  getRent,
  getTaxAmount,
  hospitalRest,
  hospitalize,
  mortgageProperty,
  movePlayer,
  netWorth,
  passBid,
  payDischarge,
  payJailFine,
  placeBid,
  resolveCurrentTile,
  roll,
  sellHouse,
  sellStock,
  skipPurchase,
  takeLoan,
  unmortgageProperty,
  useItem,
  useJailCard as useJailCardRef
} from '../src/monopoly/engine.js';
import { BOARD } from '../src/monopoly/data.js';
import { aiBid, aiChooseCardOption, aiResolveDebt, aiUseItems, createAiToAiTrade, evaluateTrade, executeAiToAiTrade, shouldBuy } from '../src/monopoly/ai.js';

function diceSequence(values) {
  let index = 0;
  return () => {
    const value = values[Math.min(index++, values.length - 1)];
    return (value - 1) / 6 + 0.001;
  };
}

function game(options = {}) {
  return createGame({ boardSize: 40, rng: () => 0.42, ...options });
}

function own(state, player, ...indices) {
  for (const index of indices) state.board[index].owner = player;
}

function allPassAuction(state) {
  let guard = 0;
  while (state.phase === 'auction' && guard < 20) {
    guard += 1;
    passBid(state, state.auction.order[state.auction.pointer]);
  }
}

test('board has 40 tiles and all classic property types', () => {
  assert.equal(BOARD.length, 40);
  assert.equal(BOARD.filter((tile) => tile.type === 'street').length, 22);
  assert.equal(BOARD.filter((tile) => tile.type === 'station').length, 4);
  assert.equal(BOARD.filter((tile) => tile.type === 'utility').length, 2);
});

test('new game supports two to four players', () => {
  assert.equal(game().players.length, 2);
  assert.equal(game({ playerCount: 4 }).players.length, 4);
  assert.equal(game({ playerCount: 4 }).players[0].cash, 1500);
});

test('movement collects salary exactly when passing start', () => {
  const state = game();
  state.players[0].position = 38;
  const path = movePlayer(state, 0, 5);
  assert.equal(state.players[0].position, 3);
  assert.deepEqual(path, [39, 0, 1, 2, 3]);
  assert.equal(state.players[0].cash, 1700);
  movePlayer(state, 0, -3);
  assert.equal(state.players[0].position, 0);
  assert.equal(state.players[0].cash, 1700);
});

test('landing on unowned property offers purchase and buy transfers ownership', () => {
  const state = game();
  state.players[0].position = 1;
  resolveCurrentTile(state);
  assert.equal(state.phase, 'purchase');
  assert.equal(state.pendingPurchase, 1);
  assert.equal(buyCurrent(state).ok, true);
  assert.equal(state.board[1].owner, 0);
  assert.equal(state.players[0].cash, 1440);
  assert.equal(state.phase, 'end');
});

test('declining a purchase starts an auction that can pass back to the bank', () => {
  const state = game();
  state.players[0].position = 6;
  resolveCurrentTile(state);
  skipPurchase(state);
  assert.equal(state.phase, 'auction');
  allPassAuction(state);
  assert.equal(state.board[6].owner, null);
  assert.equal(state.players[0].cash, 1500);
  assert.equal(state.phase, 'end');
});

test('complete color group doubles unimproved street rent', () => {
  const state = game();
  own(state, 1, 1);
  assert.equal(getRent(state, 1), 2);
  own(state, 1, 3);
  assert.equal(getRent(state, 1), 4);
});

test('building requires a full group and follows even-build rule', () => {
  const state = game();
  own(state, 0, 1);
  assert.equal(buildHouse(state, 0, 1).ok, false);
  own(state, 0, 3);
  assert.equal(buildHouse(state, 0, 1).ok, true);
  assert.equal(state.board[1].houses, 1);
  assert.equal(buildHouse(state, 0, 1).ok, false);
  assert.equal(buildHouse(state, 0, 3).ok, true);
  assert.equal(getRent(state, 1), 10);
});

test('hotel uses highest rent tier and even selling is enforced', () => {
  const state = game();
  own(state, 0, 1, 3);
  state.board[1].houses = 4;
  state.board[3].houses = 4;
  buildHouse(state, 0, 1);
  assert.equal(state.board[1].houses, 5);
  assert.equal(getRent(state, 1), 250);
  assert.equal(sellHouse(state, 0, 3).ok, false);
  assert.equal(sellHouse(state, 0, 1).ok, true);
});

test('mortgage pays half price, blocks rent, and redemption adds ten percent', () => {
  const state = game();
  own(state, 0, 1);
  const before = state.players[0].cash;
  assert.equal(mortgageProperty(state, 0, 1).ok, true);
  assert.equal(state.players[0].cash, before + 30);
  assert.equal(getRent(state, 1), 0);
  assert.equal(unmortgageProperty(state, 0, 1).ok, true);
  assert.equal(state.players[0].cash, before + 30 - 33);
});

test('cannot mortgage a group while any building remains', () => {
  const state = game();
  own(state, 0, 1, 3);
  state.board[3].houses = 1;
  assert.equal(mortgageProperty(state, 0, 1).ok, false);
  state.board[3].houses = 0;
  assert.equal(mortgageProperty(state, 0, 1).ok, true);
});

test('station rent scales with the number owned', () => {
  const state = game();
  own(state, 1, 5);
  assert.equal(getRent(state, 5), 25);
  own(state, 1, 15, 25);
  assert.equal(getRent(state, 5), 100);
  own(state, 1, 35);
  assert.equal(getRent(state, 5), 200);
});

test('utility rent uses dice and utility count', () => {
  const state = game();
  own(state, 1, 12);
  assert.equal(getRent(state, 12, 8), 32);
  own(state, 1, 28);
  assert.equal(getRent(state, 12, 8), 80);
});

test('paying jail fine releases player and allows a normal roll', () => {
  const state = game();
  state.players[0].inJail = true;
  state.players[0].position = 10;
  assert.equal(payJailFine(state).ok, true);
  assert.equal(state.players[0].cash, 1500 - JAIL_FINE);
  assert.equal(state.players[0].inJail, false);
  assert.equal(state.phase, 'roll');
});

test('jail doubles releases and moves without an extra roll', () => {
  const state = game({ rng: diceSequence([2, 2]) });
  state.players[0].inJail = true;
  state.players[0].position = 10;
  const result = roll(state);
  assert.equal(result.ok, true);
  assert.equal(state.players[0].position, 14);
  assert.equal(state.players[0].inJail, false);
  assert.equal(state.rollAgain, false);
});

test('three consecutive doubles sends player directly to jail', () => {
  const state = game({ rng: diceSequence([3, 3, 3, 3, 3, 3]) });
  roll(state);
  skipPurchase(state);
  allPassAuction(state);
  roll(state);
  skipPurchase(state);
  allPassAuction(state);
  const result = roll(state);
  assert.equal(result.tripleDouble, true);
  assert.equal(state.players[0].position, 10);
  assert.equal(state.players[0].inJail, true);
  assert.equal(state.phase, 'end');
});

test('chance deck can award a get-out-of-jail card', () => {
  const state = game();
  state.players[0].position = 7;
  state.chanceDeck = ['chance-jail-card'];
  state.chancePointer = 0;
  resolveCurrentTile(state);
  assert.equal(state.players[0].jailCards, 1);
  assert.equal(state.lastCard.id, 'chance-jail-card');
});

test('rent shortfall creates debt and liquidation pays the creditor first', () => {
  const state = game();
  state.players[0].cash = 0;
  own(state, 0, 1);
  own(state, 1, 3);
  state.players[1].cash = 100;
  state.players[0].position = 3;
  resolveCurrentTile(state);
  assert.equal(state.phase, 'debt');
  assert.equal(state.debt.remaining, 4);
  mortgageProperty(state, 0, 1);
  assert.equal(state.debt, null);
  assert.equal(state.players[1].cash, 104);
  assert.equal(state.players[0].cash, 26);
});

test('bankruptcy without assets ends a two-player game', () => {
  const state = game();
  state.players[0].cash = 10;
  state.players[0].position = 4;
  resolveCurrentTile(state);
  assert.equal(state.players[0].bankrupt, true);
  assert.equal(state.phase, 'gameover');
  assert.equal(state.winner, 1);
});

test('trade swaps cash and properties atomically', () => {
  const state = game();
  own(state, 0, 1);
  own(state, 1, 6);
  const offer = { from: 0, to: 1, give: { cash: 50, tiles: [1] }, receive: { cash: 20, tiles: [6] } };
  assert.equal(executeTrade(state, offer).ok, true);
  assert.equal(state.board[1].owner, 1);
  assert.equal(state.board[6].owner, 0);
  assert.equal(state.players[0].cash, 1470);
  assert.equal(state.players[1].cash, 1530);
});

test('trade rejects buildings and insufficient cash', () => {
  const state = game();
  own(state, 0, 1, 3);
  state.board[1].houses = 1;
  const blocked = { from: 0, to: 1, give: { cash: 0, tiles: [1] }, receive: { cash: 0, tiles: [] } };
  assert.equal(executeTrade(state, blocked).ok, false);
  state.board[1].houses = 0;
  const poor = { from: 0, to: 1, give: { cash: 9999, tiles: [] }, receive: { cash: 0, tiles: [] } };
  assert.equal(executeTrade(state, poor).ok, false);
});

test('round limit settles by net worth', () => {
  const state = game({ maxRounds: 1 });
  state.current = 1;
  state.phase = 'end';
  state.players[1].cash = 1400;
  own(state, 0, 39);
  assert.equal(endTurn(state).gameover, true);
  assert.equal(state.phase, 'gameover');
  assert.equal(state.winner, 0);
  assert.ok(netWorth(state, 0) > netWorth(state, 1));
});

test('AI values completing a group and rejects a bad trade', () => {
  const state = game();
  own(state, 1, 1);
  state.players[1].cash = 140;
  assert.equal(shouldBuy(state, 1, 3), true);
  const bad = { from: 0, to: 1, give: { cash: 0, tiles: [] }, receive: { cash: 0, tiles: [1] } };
  assert.equal(evaluateTrade(state, bad, 1).accept, false);
});

test('AI liquidates buildings and mortgages until debt is resolved', () => {
  const state = game();
  state.players[0].cash = 0;
  state.current = 0;
  own(state, 0, 1, 3);
  own(state, 1, 6);
  state.board[1].houses = 1;
  state.players[0].position = 6;
  state.dice = [3, 4];
  resolveCurrentTile(state);
  assert.equal(state.phase, 'debt');
  // 临时让 AI 接管人类席位，验证清算逻辑本身
  state.players[0].isHuman = false;
  aiResolveDebt(state, 0);
  assert.equal(state.debt, null);
  assert.ok(state.players[1].cash > 1500);
});

test('a full four-player AI game always reaches a valid settlement', async () => {
  const { aiManage } = await import('../src/monopoly/ai.js');
  const { payJailFine: payFine, useJailCard: useCard } = await import('../src/monopoly/engine.js');
  let seed = 20261019;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const state = game({ playerCount: 4, maxRounds: 8, rng });
  let steps = 0;
  while (state.phase !== 'gameover' && steps < 1000) {
    steps += 1;
    const player = state.players[state.current];
    if (state.phase === 'debt') {
      aiResolveDebt(state, player.id);
    } else if (state.phase === 'roll') {
      aiManage(state, player.id);
      if (player.hospitalTurns > 0) {
        if (player.items.includes('heal')) useItem(state, player.id, 'heal');
        else if (player.cash > 600) payDischarge(state);
        else hospitalRest(state);
      } else if (player.inJail) {
        if (player.jailCards > 0) useCard(state);
        else if (player.cash > 220 || player.jailAttempts >= 2) payFine(state);
      }
      const fixedSteps = state.phase === 'roll' ? aiUseItems(state, player.id) : null;
      if (state.phase === 'roll') roll(state, fixedSteps ? { fixedSteps } : undefined);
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
  }
  assert.ok(steps < 1000, 'game should not get stuck in a phase');
  assert.equal(state.phase, 'gameover');
  assert.notEqual(state.winner, null);
});

// ---- 大富翁 2.0：拍卖 / 事件 / 角色 / 抉择 / 贷款 ----

test('auction runs in turn order and the highest bidder pays and owns', () => {
  const state = game();
  state.players[0].position = 6;
  resolveCurrentTile(state);
  skipPurchase(state);
  assert.equal(state.phase, 'auction');
  assert.equal(placeBid(state, 0, 10).ok, false); // 还没轮到放弃者
  assert.equal(placeBid(state, 1, 10).ok, true);
  assert.equal(state.auction.currentBid, 10);
  assert.equal(passBid(state, 0).ok, true);
  assert.equal(state.phase, 'end');
  assert.equal(state.board[6].owner, 1);
  assert.equal(state.players[1].cash, 1490);
});

test('auction rejects bids below the minimum increment', () => {
  const state = game();
  state.players[0].position = 6;
  resolveCurrentTile(state);
  skipPurchase(state);
  placeBid(state, 1, 50);
  assert.equal(placeBid(state, 0, 55).ok, false);
  assert.equal(placeBid(state, 0, 60).ok, true);
});

test('AI bids within valuation and passes when the price exceeds the cap', () => {
  const state = game();
  state.players[0].position = 6;
  resolveCurrentTile(state);
  skipPurchase(state);
  const first = aiBid(state, 1);
  assert.equal(first.pass, false);
  placeBid(state, 1, first.bid);
  placeBid(state, 0, 100);
  const second = aiBid(state, 1);
  assert.equal(second.pass, true); // 110 超过青云街估值上限
});

test('market event modifies rent and expires after its duration', () => {
  const state = game({ startEvent: 'boom' });
  own(state, 1, 1, 3);
  state.board[1].houses = 1;
  assert.equal(getRent(state, 1), 12); // 10 × 1.2
  state.current = 1;
  state.phase = 'end';
  endTurn(state); // round 2
  assert.equal(state.event.id, 'boom');
  assert.equal(state.event.remaining, 1);
  state.current = 1;
  state.phase = 'end';
  endTurn(state); // round 3，boom 结束
  assert.equal(state.event, null);
  assert.equal(getRent(state, 1), 10);
});

test('tourism event doubles station rent and tax event doubles tax', () => {
  const state = game({ startEvent: 'tourism' });
  own(state, 1, 5);
  assert.equal(getRent(state, 5), 50);
  const taxState = game({ startEvent: 'tax-up' });
  assert.equal(getTaxAmount(taxState, 0, taxState.board[4]), 400);
});

test('landlady collects fifteen percent more rent', () => {
  const state = game({ characters: ['banker', 'landlady'] });
  own(state, 1, 1);
  assert.equal(getRent(state, 1), 2); // 包租婆尚未成套：2 × 1.15 = 2.3 → 2
  own(state, 1, 3);
  assert.equal(getRent(state, 1), 5); // 成套 4 × 1.15 = 4.6 → 5
});

test('architect builds at a discount while chain pays extra', () => {
  const architect = game({ characters: ['architect', 'banker'] });
  own(architect, 0, 1, 3);
  assert.equal(getHouseCost(architect, 0, architect.board[1]), 40);
  const chain = game({ characters: ['chain', 'banker'] });
  assert.equal(getHouseCost(chain, 0, chain.board[1]), 55);
  assert.equal(getPurchasePrice(chain, chain.board[1]), 51); // 60 × 0.85
});

test('banker redeems interest-free and mortgage-redeem loops never profit', () => {
  const state = game({ characters: ['banker', 'landlady'] });
  own(state, 0, 1);
  const before = state.players[0].cash;
  mortgageProperty(state, 0, 1);
  assert.equal(state.players[0].cash, before + 30); // 抵押所得固定半价
  assert.equal(getRedeemCost(state, 0, state.board[1]), 30); // 免息赎回
  unmortgageProperty(state, 0, 1);
  assert.equal(state.players[0].cash, before); // 来回零收益
  // 反复抵押/赎回不得产出
  for (let i = 0; i < 5; i += 1) {
    mortgageProperty(state, 0, 1);
    unmortgageProperty(state, 0, 1);
  }
  assert.equal(state.players[0].cash, before);
});

test('remote dice is rejected while in jail', () => {
  const state = game();
  state.players[0].inJail = true;
  state.players[0].position = 10;
  state.players[0].remoteDice = true;
  const result = roll(state, { fixedSteps: 6 });
  assert.equal(result.ok, false);
  assert.equal(state.players[0].inJail, true);
  assert.equal(state.players[0].remoteDice, true);
});

test('traveler earns a travel bonus passing start and lawyer pays reduced fines and tax', () => {
  const state = game({ characters: ['traveler', 'lawyer'] });
  state.players[0].position = 38;
  movePlayer(state, 0, 5);
  assert.equal(state.players[0].cash, 1500 + 280);
  state.players[1].inJail = true;
  state.players[1].position = 10;
  state.current = 1;
  state.phase = 'roll';
  payJailFine(state);
  assert.equal(state.players[1].cash, 1500 - 25);
  assert.equal(getTaxAmount(state, 1, state.board[4]), 100);
});

test('insurer is immune to repair cards and can reroll a harmful card', () => {
  const state = game({ characters: ['insurer', 'banker'] });
  own(state, 0, 1, 3);
  state.board[1].houses = 1;
  state.players[0].position = 7;
  state.chanceDeck = ['chance-repairs'];
  state.chancePointer = 0;
  resolveCurrentTile(state);
  assert.equal(state.players[0].cash, 1500); // 保险全额覆盖
  assert.equal(state.phase, 'end');

  const state2 = game({ characters: ['insurer', 'banker'] });
  state2.players[0].position = 7;
  state2.chanceDeck = ['chance-fine', 'chance-dividend'];
  state2.chancePointer = 0;
  resolveCurrentTile(state2);
  assert.equal(state2.phase, 'choice');
  assert.equal(state2.pendingChoice.type, 'reroll');
  chooseCardOption(state2, 0); // 重抽
  assert.equal(state2.players[0].rerolls, 1);
  assert.equal(state2.players[0].cash, 1650); // 改抽银行股息 +150
});

test('charity doubles community income and halves community costs', () => {
  const state = game({ characters: ['charity', 'banker'] });
  state.players[0].position = 2;
  state.communityDeck = ['community-birthday'];
  state.communityPointer = 0;
  resolveCurrentTile(state);
  assert.equal(state.players[0].cash, 1700); // 100 × 2

  const state2 = game({ characters: ['charity', 'banker'] });
  state2.players[0].position = 2;
  state2.communityDeck = ['community-doctor'];
  state2.communityPointer = 0;
  resolveCurrentTile(state2);
  assert.equal(state2.players[0].cash, 1450); // 100 / 2
});

test('choice card presents options and applies the selected one', () => {
  const state = game();
  state.players[0].position = 7;
  state.chanceDeck = ['chance-venture'];
  state.chancePointer = 0;
  resolveCurrentTile(state);
  assert.equal(state.phase, 'choice');
  assert.equal(state.pendingChoice.card.options.length, 2);
  chooseCardOption(state, 0); // 投资：rng 0.42 < 0.5 → 得 $300
  assert.equal(state.players[0].cash, 1500 - 100 + 300);
  assert.equal(state.phase, 'end');

  const state2 = game();
  state2.players[0].position = 2;
  state2.communityDeck = ['community-trust'];
  state2.communityPointer = 0;
  resolveCurrentTile(state2);
  chooseCardOption(state2, 0); // 付 $90 买免狱卡
  assert.equal(state2.players[0].cash, 1410);
  assert.equal(state2.players[0].jailCards, 1);
});

test('bank loan pays installments on the next five turns', () => {
  const state = game();
  assert.equal(takeLoan(state, 0).ok, true);
  assert.equal(state.players[0].cash, 1800);
  assert.equal(state.players[0].loan, 5);
  assert.equal(takeLoan(state, 0).ok, false); // 同时只能持有一笔
  state.phase = 'end';
  endTurn(state); // → player 1
  state.phase = 'end';
  endTurn(state); // → player 0，round 2，扣第一期
  assert.equal(state.players[0].cash, 1730);
  assert.equal(state.players[0].loan, 4);
  for (let i = 0; i < 4; i += 1) {
    state.phase = 'end';
    endTurn(state);
    state.phase = 'end';
    endTurn(state);
  }
  assert.equal(state.players[0].loan, 0);
  assert.equal(state.players[0].cash, 1450); // 共还 $350
});

test('jail cards are tradable assets', () => {
  const state = game();
  state.players[1].jailCards = 2;
  const offer = { from: 0, to: 1, give: { cash: 60 }, receive: { jailCards: 1 } };
  assert.equal(executeTrade(state, offer).ok, true);
  assert.equal(state.players[0].jailCards, 1);
  assert.equal(state.players[1].jailCards, 1);
  const tooMany = { from: 0, to: 1, give: { jailCards: 5 }, receive: {} };
  assert.equal(executeTrade(state, tooMany).ok, false);
});

test('AI counter-offers when the gap is small', () => {
  const state = game();
  own(state, 1, 1);
  const low = { from: 0, to: 1, give: { cash: 100, tiles: [] }, receive: { cash: 0, tiles: [1] } };
  const rejected = evaluateTrade(state, low, 1);
  assert.equal(rejected.accept, false);
  assert.ok(rejected.counter.extraCash > 0);
  const improved = { from: 0, to: 1, give: { cash: 100 + rejected.counter.extraCash, tiles: [] }, receive: { cash: 0, tiles: [1] } };
  assert.equal(evaluateTrade(state, improved, 1).accept, true);
});

test('AI buys a gap tile from another AI to complete a group', () => {
  const state = game({ playerCount: 3 });
  state.round = 3;
  state.current = 1;
  state.phase = 'roll';
  state.players[1].cash = 2000;
  own(state, 1, 6, 8);
  own(state, 2, 9);
  const offer = createAiToAiTrade(state, 1);
  assert.ok(offer);
  assert.equal(offer.to, 2);
  assert.deepEqual(offer.receive.tiles, [9]);
  assert.equal(executeAiToAiTrade(state, offer).ok, true);
  assert.equal(state.board[9].owner, 1);
});

// ---- 大富翁4 扩展：股票 / 道具 / 住院 ----

test('buying and selling stock moves cash and counts toward net worth', () => {
  const state = game();
  assert.equal(buyStock(state, 0, 'tech', 5).ok, true);
  assert.equal(state.players[0].cash, 1000);
  assert.equal(state.players[0].holdings.tech.shares, 5);
  assert.equal(netWorth(state, 0), 1500); // 现金 1000 + 股票市值 500
  state.stocks[0].price = 120;
  assert.equal(netWorth(state, 0), 1600);
  assert.equal(sellStock(state, 0, 'tech', 5).ok, true);
  assert.equal(state.players[0].cash, 1600);
  assert.equal(state.players[0].holdings.tech, undefined);
});

test('stock prices tick at round wrap within bounds', () => {
  const state = game();
  state.current = 1;
  state.phase = 'end';
  endTurn(state);
  for (const stock of state.stocks) {
    assert.ok(stock.price >= 5 && stock.price <= 999);
    assert.notEqual(stock.prev, undefined);
  }
});

test('passing start grants an item card and respects the cap', () => {
  const state = game();
  state.players[0].items = [];
  state.players[0].position = 38;
  movePlayer(state, 0, 5);
  assert.equal(state.players[0].items.length, 1);
  state.players[0].items = ['mine', 'mine', 'mine', 'mine', 'mine'];
  state.players[0].position = 38;
  movePlayer(state, 0, 3);
  assert.equal(state.players[0].items.length, 5); // 已满不再获得
});

test('remote dice drives an exact number of steps without doubles', () => {
  const state = game();
  state.players[0].items = ['remoteDice'];
  assert.equal(useItem(state, 0, 'remoteDice').ok, true);
  assert.equal(state.players[0].remoteDice, true);
  const result = roll(state, { fixedSteps: 4 });
  assert.equal(result.ok, true);
  assert.equal(state.players[0].position, 4);
  assert.equal(state.rollAgain, false); // 固定步数不触发双骰奖励
  assert.equal(state.players[0].remoteDice, false);
});

test('rolling fixed steps without remote dice is rejected', () => {
  const state = game();
  state.players[0].items = [];
  assert.equal(roll(state, { fixedSteps: 3 }).ok, false);
});

test('mine hospitalizes an opponent who lands on it', () => {
  const state = game();
  state.players[0].items = ['mine'];
  assert.equal(useItem(state, 0, 'mine', { tile: 8 }).ok, true);
  state.current = 1;
  state.phase = 'roll';
  state.players[1].position = 8;
  resolveCurrentTile(state);
  assert.equal(state.players[1].hospitalTurns, 2);
  assert.equal(state.players[1].position, 20); // 医院
  assert.equal(state.board[8].mine, undefined); // 地雷已消耗
});

test('roadblock truncates movement at the blocked tile', () => {
  const state = game();
  state.players[0].items = ['roadblock'];
  useItem(state, 0, 'roadblock', { tile: 8 });
  state.players[0].position = 3;
  const path = movePlayer(state, 0, 10);
  assert.equal(state.players[0].position, 8);
  assert.equal(path[path.length - 1], 8);
  assert.equal(state.board[8].roadblock, undefined);
});

test('missile sends a rival to hospital; heal card discharges instantly', () => {
  const state = game();
  state.players[0].items = ['missile'];
  useItem(state, 0, 'missile', { player: 1 });
  assert.equal(state.players[1].hospitalTurns, 2);
  state.current = 1;
  state.phase = 'roll';
  assert.equal(roll(state).ok, false); // 住院不能掷骰
  state.players[1].items = ['heal'];
  assert.equal(useItem(state, 1, 'heal').ok, true);
  assert.equal(state.players[1].hospitalTurns, 0);
});

test('hospital rest takes two turns and early discharge costs $100', () => {
  const state = game();
  state.players[0].hospitalTurns = 2;
  state.players[0].position = 20;
  assert.equal(hospitalRest(state).ok, true);
  assert.equal(state.players[0].hospitalTurns, 1);
  assert.equal(state.phase, 'end');
  state.phase = 'roll';
  assert.equal(payDischarge(state).ok, true);
  assert.equal(state.players[0].hospitalTurns, 0);
  assert.equal(state.players[0].cash, 1500 - 100);
});

test('angel upgrades a full group while demon razes an enemy street', () => {
  const state = game();
  state.players[0].items = ['angel'];
  own(state, 0, 1, 3);
  state.board[1].houses = 1;
  state.board[3].houses = 1;
  assert.equal(useItem(state, 0, 'angel', { group: 'brown' }).ok, true);
  assert.equal(state.board[1].houses, 2);
  assert.equal(state.board[3].houses, 2);
  state.players[0].items = ['demon'];
  own(state, 1, 6);
  state.board[6].houses = 3;
  assert.equal(useItem(state, 0, 'demon', { tile: 6 }).ok, true);
  assert.equal(state.board[6].houses, 0);
});

test('equalize averages cash, tax audit takes ten percent, rob steals an item', () => {
  const state = game();
  state.players[0].items = ['equalize', 'taxAudit', 'rob'];
  state.players[0].cash = 100;
  state.players[1].cash = 500;
  useItem(state, 0, 'equalize');
  assert.equal(state.players[0].cash, 300);
  assert.equal(state.players[1].cash, 300);
  useItem(state, 0, 'taxAudit', { player: 1 });
  assert.equal(state.players[1].cash, 270);
  state.players[1].items = ['mine'];
  assert.equal(useItem(state, 0, 'rob', { player: 1 }).ok, true);
  assert.deepEqual(state.players[0].items, ['mine']);
  assert.deepEqual(state.players[1].items, []);
});

test('rent shield waives the next rent payment', () => {
  const state = game();
  state.players[0].items = ['rentShield'];
  useItem(state, 0, 'rentShield');
  own(state, 1, 1, 3);
  state.players[0].position = 1;
  resolveCurrentTile(state);
  assert.equal(state.players[0].cash, 1500); // 分文未付
  assert.equal(state.players[0].rentShields, 0);
  assert.equal(state.phase, 'end');
});

test('stock pump and dump cards move prices immediately', () => {
  const state = game();
  state.players[0].items = ['stockPump', 'stockDump'];
  useItem(state, 0, 'stockPump', { stock: 'tech' });
  assert.equal(state.stocks[0].price, 115);
  useItem(state, 0, 'stockDump', { stock: 'estate' });
  assert.equal(state.stocks[1].price, 68);
});

test('hospital chance card hospitalizes and insurer may reroll it', () => {
  const state = game();
  state.players[0].position = 7;
  state.chanceDeck = ['chance-hospital'];
  state.chancePointer = 0;
  resolveCurrentTile(state);
  assert.equal(state.players[0].hospitalTurns, 2);
  assert.equal(state.players[0].position, 20);

  const safe = game({ characters: ['insurer', 'banker'] });
  safe.players[0].position = 7;
  safe.chanceDeck = ['chance-hospital', 'chance-dividend'];
  safe.chancePointer = 0;
  resolveCurrentTile(safe);
  assert.equal(safe.phase, 'choice'); // 可重抽而非直接住院
  chooseCardOption(safe, 0);
  assert.equal(safe.players[0].hospitalTurns, 0);
});

test('AI uses items and stocks without breaking the game loop', () => {
  const state = game();
  state.players[1].items = ['missile'];
  state.players[1].cash = 100; // 玩家 0 是首富 → 成为目标
  aiUseItems(state, 1);
  assert.ok(state.players[0].hospitalTurns === 2 || state.players[1].items.length === 1);
});

// ---- 地图包 ----

test('map packs reskin tiles and groups without touching rules', async () => {
  const { MAPS, getMap } = await import('../src/monopoly/maps.js');
  const china = game({ mapId: 'china' });
  assert.equal(china.board[1].name, '成都');
  assert.equal(china.board[37].name, '北京');
  assert.equal(china.groupNames.brown, '成渝');
  assert.equal(china.board[1].price, 60); // 规则骨架不变
  const japan = game({ mapId: 'japan' });
  assert.equal(japan.board[39].name, '银座');
  for (const pack of MAPS) {
    const assembled = getMap(pack.id);
    assert.equal(assembled.coords.length, 100, `${pack.id} needs 100 coordinates`);
    for (const [x, y] of assembled.coords) {
      // 外环带半径起伏，贴边留出地块半宽即可（与 scripts/build-map-static.mjs 的出界检查一致）
      assert.ok(x >= 1.8 && x <= 98.2 && y >= 2.5 && y <= 97.5, `${pack.id} coordinate in bounds`);
    }
  }
  assert.equal(getMap('nope').id, 'world');
});

test('expanded board has 60 playable tiles and wraps through the new district', () => {
  const state = game({ boardSize: 60 });
  assert.equal(state.board.length, 60);
  assert.equal(state.board[40].name, '雅加达');
  assert.equal(state.board[59].name, '中央公园');
  assert.equal(state.board.filter((tile) => tile.type === 'institution').length, 9);
  state.players[0].position = 58;
  const path = movePlayer(state, 0, 5);
  assert.deepEqual(path, [59, 0, 1, 2, 3]);
  assert.equal(state.players[0].position, 3);
  assert.equal(state.players[0].cash, 1700);
});

test('fifth station uses the expanded rent tier', () => {
  const state = game({ boardSize: 60 });
  own(state, 1, 5, 15, 25, 35, 44);
  assert.equal(getRent(state, 5), 300);
});

test('all nine institutions offer real choices that AI can resolve', () => {
  for (const index of [41, 43, 46, 48, 51, 53, 55, 57, 59]) {
    const state = game({ boardSize: 60 });
    state.players[0].position = index;
    resolveCurrentTile(state);
    assert.equal(state.phase, 'choice', `${state.board[index].name} 应进入业务抉择`);
    assert.equal(state.pendingChoice.kind, 'institution');
    assert.equal(state.pendingChoice.card.options.length, 2);
    const choice = aiChooseCardOption(state, 0);
    assert.equal(chooseCardOption(state, choice).ok, true, `${state.board[index].name} 应可办结`);
    assert.notEqual(state.phase, 'choice');
  }
});

test('bank and stock exchange change actual loan and holdings', () => {
  const bank = game({ boardSize: 60 });
  bank.players[0].position = 43;
  resolveCurrentTile(bank);
  chooseCardOption(bank, 0);
  assert.equal(bank.players[0].loan, 5);
  assert.equal(bank.players[0].cash, 1800);

  const exchange = game({ boardSize: 60 });
  exchange.players[0].position = 46;
  resolveCurrentTile(exchange);
  const option = exchange.pendingChoice.card.options[0];
  chooseCardOption(exchange, 0);
  assert.equal(exchange.players[0].holdings[option.stock].shares, 2);
  assert.equal(exchange.players[0].cash, 1500 - option.cost);
});

test('construction bureau upgrades an eligible property at a discount', () => {
  const state = game({ boardSize: 60 });
  own(state, 0, 1, 3, 40);
  state.players[0].position = 53;
  resolveCurrentTile(state);
  const option = state.pendingChoice.card.options[0];
  assert.equal(option.effect, 'institutionBuild');
  assert.ok(option.cost < getHouseCost(state, 0, state.board[option.tile]));
  chooseCardOption(state, 0);
  assert.equal(state.board[option.tile].houses, 1);
});

test('super metropolis has 100 tiles, six new complete groups and a working wrap', () => {
  const state = game({ boardSize: 100 });
  assert.equal(state.board.length, 100);
  assert.equal(state.board.slice(60).filter((tile) => tile.type === 'street').length, 24);
  assert.equal(state.board.slice(60).filter((tile) => tile.type === 'institution').length, 12);
  for (const group of ['teal', 'violet', 'coral', 'lime', 'steel', 'gold']) {
    assert.equal(state.board.filter((tile) => tile.group === group).length, 4, `${group} 应为四城市街区`);
  }
  own(state, 0, 60, 62, 64, 66);
  assert.equal(getRent(state, 60), 16, '新颜色街区成套后空地租金翻倍');
  state.players[0].position = 97;
  const path = movePlayer(state, 0, 7);
  assert.deepEqual(path, [98, 99, 0, 1, 2, 3, 4]);
  assert.equal(state.players[0].cash, 1700);
});

test('all twelve outer institutions resolve including chained community choices', () => {
  for (const index of [61, 63, 67, 69, 71, 75, 77, 79, 83, 85, 87, 91]) {
    const state = game({ boardSize: 100 });
    state.players[0].position = index;
    resolveCurrentTile(state);
    assert.equal(state.phase, 'choice', `${state.board[index].name} 应进入业务抉择`);
    assert.equal(state.pendingChoice.kind, 'institution');
    let guard = 0;
    while (state.phase === 'choice' && guard < 5) {
      guard += 1;
      assert.equal(chooseCardOption(state, aiChooseCardOption(state, 0)).ok, true, `${state.board[index].name} 应可办结`);
    }
    assert.notEqual(state.phase, 'choice', `${state.board[index].name} 不应卡在连锁抉择`);
  }
});

test('outer institutions never trap a cash-poor player in a paid-only choice', () => {
  for (const index of [71, 79, 85]) {
    const state = game({ boardSize: 100, startCash: 0 });
    state.players[0].position = index;
    resolveCurrentTile(state);
    assert.ok(state.pendingChoice.card.options.some((option) => (option.cost ?? 0) === 0));
    assert.equal(chooseCardOption(state, aiChooseCardOption(state, 0)).ok, true);
    assert.notEqual(state.phase, 'choice');
  }
});

test('a full AI game settles on every map', async () => {
  const { aiManage } = await import('../src/monopoly/ai.js');
  const { MAPS } = await import('../src/monopoly/maps.js');
  for (const pack of MAPS) {
    let seed = 20261020;
    const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const state = game({ playerCount: 4, maxRounds: 10, rng, mapId: pack.id });
    let steps = 0;
    while (state.phase !== 'gameover' && steps < 2000) {
      steps += 1;
      const player = state.players[state.current];
      if (state.phase === 'debt') aiResolveDebt(state, player.id);
      else if (state.phase === 'roll') {
        aiManage(state, player.id);
        if (player.hospitalTurns > 0) hospitalRest(state);
        else if (player.inJail && player.jailCards > 0) useJailCardRef(state);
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
    }
    assert.equal(state.phase, 'gameover', `${pack.id} should settle`);
  }

});


test('roadblock stop still grants salary by actual path length', () => {
  const state = game();
  state.players[0].position = 38;
  state.board[2].roadblock = { by: 1 };
  state.dice = [3, 4];
  movePlayer(state, 0, 7);
  assert.equal(state.players[0].cash, 1500 + 200); // 路障在格 2，路径 [39,0,1,2] 已过起点
});

test('hospitalizing an opponent keeps the current player double-roll bonus', () => {
  const state = game();
  state.current = 0;
  state.rollAgain = true;
  hospitalize(state, 1, 2, '测试');
  assert.equal(state.rollAgain, true);
  hospitalize(state, 0, 2, '测试');
  assert.equal(state.rollAgain, false);
});

test('items cannot be granted when the holder is at cap', () => {
  const state = game();
  state.players[0].items = ['rob', 'rob', 'rob', 'rob', 'rob'];
  const before = state.players[0].items.length;
  giveItem(state, 0);
  assert.equal(state.players[0].items.length, before);
});
