import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUCTION_MIN_INCREMENT,
  buyCurrent,
  chooseCardOption,
  createGame,
  endTurn,
  getAuctionBidder,
  hospitalRest,
  passBid,
  payJailFine,
  placeBid,
  roll,
  skipPurchase,
  useItem,
  useJailCard
} from '../src/monopoly/engine.js';
import {
  aiBid,
  aiChooseCardOption,
  aiManage,
  aiResolveDebt,
  aiUseItems,
  createAiToAiTrade,
  evaluateTrade,
  executeAiToAiTrade,
  shouldBuy
} from '../src/monopoly/ai.js';
import {
  DICE_PROBABILITIES,
  hardPropertyAssessment,
  hardReserve,
  projectTrade,
  rentExposure
} from '../src/monopoly/ai-strategy.js';

function rngFor(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function fixedGame(options = {}) {
  return createGame({ boardSize: 40, eventless: true, rng: () => 0.42, ...options });
}

function own(state, playerId, ...indices) {
  for (const index of indices) state.board[index].owner = playerId;
}

function stateSnapshot(state) {
  return JSON.stringify(state, (key, value) => key === 'rng' ? undefined : value);
}

function checkLegalState(state, context) {
  for (const player of state.players) {
    assert.ok(Number.isFinite(player.cash) && player.cash >= 0, `${context}: 现金非法`);
    assert.ok(Number.isInteger(player.position) && player.position >= 0 && player.position < state.board.length, `${context}: 位置非法`);
    assert.ok(player.items.length <= 5, `${context}: 道具超上限`);
  }
  for (const tile of state.board) {
    assert.ok((tile.houses ?? 0) >= 0 && (tile.houses ?? 0) <= 5, `${context}: 房屋数非法`);
    if (tile.owner !== null && tile.owner !== undefined) assert.equal(state.players[tile.owner].bankrupt, false, `${context}: 破产者持有物业`);
  }
}

test('hard uses real two-dice probabilities: 7-step rent exposure exceeds 2/12-step exposure', () => {
  const state = fixedGame();
  own(state, 0, 14);
  state.board[14].houses = 4;
  const high = rentExposure(state, 1, 7);
  const two = rentExposure(state, 1, 12);
  const twelve = rentExposure(state, 1, 2);
  assert.equal(DICE_PROBABILITIES[7], 6 / 36);
  assert.equal(DICE_PROBABILITIES[6], 5 / 36);
  assert.equal(DICE_PROBABILITIES[2], 1 / 36);
  assert.equal(DICE_PROBABILITIES[12], 1 / 36);
  assert.ok(Math.abs(Object.values(DICE_PROBABILITIES).reduce((sum, probability) => sum + probability, 0) - 1) < 1e-12);
  assert.ok(high > two * 5.9, `${high} should be about six times ${two}`);
  assert.ok(high > twelve * 5.9, `${high} should be about six times ${twelve}`);

  state.players[1].position = 7;
  const highReserve = hardReserve(state, 1);
  state.players[1].position = 2;
  assert.ok(highReserve > hardReserve(state, 1), 'dynamic reserve should react to the high-probability landing');
});

test('hard gives a key opponent-block tile extra value without changing ownership', () => {
  const baseline = fixedGame();
  const blocked = fixedGame();
  own(blocked, 0, 37);
  const baseAssessment = hardPropertyAssessment(baseline, 1, 39);
  const blockAssessment = hardPropertyAssessment(blocked, 1, 39);
  assert.equal(baseAssessment.blocking, 0);
  assert.ok(blockAssessment.blocking > 0);
  assert.ok(blockAssessment.value > baseAssessment.value * 1.5);
  assert.equal(blocked.board[39].owner, null);
  assert.equal(blocked.board[37].owner, 0);

  const completesOwnGroup = fixedGame();
  own(completesOwnGroup, 1, 37);
  assert.ok(hardPropertyAssessment(completesOwnGroup, 1, 39).ownGain > baseAssessment.ownGain);
});

test('hard auction bids never exceed the risk-adjusted cap and pass an overpriced auction', () => {
  const state = fixedGame();
  state.phase = 'auction';
  state.auction = { tile: 39, currentBid: 100, leader: 0, order: [1, 0], pointer: 0, passed: [] };
  const cap = hardPropertyAssessment(state, 1, 39).cap;
  const legalBid = aiBid(state, 1, 'hard');
  assert.equal(legalBid.pass, false);
  assert.ok(legalBid.bid >= 100 + AUCTION_MIN_INCREMENT);
  assert.ok(legalBid.bid <= cap);
  assert.ok(legalBid.bid <= state.players[1].cash);

  state.auction.currentBid = Math.max(900, cap + 10);
  const decision = aiBid(state, 1, 'hard');
  assert.equal(decision.pass, true);
});

test('hard trade comparison is pure and rejects a small gain that enables a high-development group', () => {
  let rngCalls = 0;
  const state = fixedGame({
    rng: () => {
      rngCalls += 1;
      return 0.42;
    }
  });
  own(state, 1, 37);
  own(state, 0, 39);
  const offer = {
    from: 0,
    to: 1,
    give: { cash: 550, tiles: [], jailCards: 0 },
    receive: { cash: 0, tiles: [37], jailCards: 0 }
  };
  const before = stateSnapshot(state);
  const callsAfterSetup = rngCalls;
  const evaluation = evaluateTrade(state, offer, 1, 'hard');
  assert.ok(evaluation.ownDelta > 0, 'the offer has a small standalone book gain');
  assert.ok(evaluation.opponentThreat > 0, 'the opponent would complete the high-rent blue group');
  assert.equal(evaluation.accept, false);
  assert.match(evaluation.reason, /高开发套组/);

  const projected = projectTrade(state, offer);
  projected.board[37].owner = 99;
  projected.players[1].cash = -999;
  assert.equal(stateSnapshot(state), before, 'neither evaluation nor projection may mutate the real state');
  assert.equal(rngCalls, callsAfterSetup, 'pure strategy evaluation must not consume game RNG');
});

test('easy injected strategy randomness and all purchase levels leave game RNG untouched', () => {
  let rngCalls = 0;
  const rng = () => {
    rngCalls += 1;
    return 0.42;
  };
  const state = fixedGame({ rng });
  state.players[1].cash = 500;
  const callsAfterSetup = rngCalls;
  for (const level of ['easy', 'normal', 'hard']) assert.equal(typeof shouldBuy(state, 1, 3, level), 'boolean');
  assert.equal(typeof shouldBuy(state, 1, 3, { level: 'easy', random: () => 0 }), 'boolean');
  state.players[1].cash = 0;
  for (const level of ['easy', 'normal', 'hard']) assert.equal(shouldBuy(state, 1, 3, level), false);
  assert.equal(rngCalls, callsAfterSetup);
});

function playFixedSeed(level, seed) {
  const rng = rngFor(seed);
  const state = createGame({
    playerCount: 3,
    maxRounds: 5,
    boardSize: 40,
    eventless: true,
    rng,
    characters: ['banker', 'landlady', 'architect']
  });
  let steps = 0;
  while (state.phase !== 'gameover' && steps < 2000) {
    steps += 1;
    const player = state.players[state.current];
    const context = `${level}/${seed}/${steps}/${state.phase}`;
    if (state.phase === 'debt') {
      aiResolveDebt(state, player.id, level);
    } else if (state.phase === 'roll') {
      aiManage(state, player.id, level);
      if (player.hospitalTurns > 0) {
        if (player.items.includes('heal')) useItem(state, player.id, 'heal');
        else hospitalRest(state);
      } else if (player.inJail) {
        if (player.jailCards > 0) useJailCard(state);
        else if (player.cash >= 220 || player.jailAttempts >= 2) payJailFine(state);
      }
      if (state.phase === 'roll' && player.id > 0) {
        const offer = createAiToAiTrade(state, player.id, level);
        if (offer) {
          const result = executeAiToAiTrade(state, offer, level);
          assert.equal(typeof result.ok, 'boolean');
        }
      }
      const fixedSteps = state.phase === 'roll' ? aiUseItems(state, player.id, level) : null;
      assert.ok(fixedSteps === null || Number.isInteger(fixedSteps) && fixedSteps >= 1 && fixedSteps <= 6, `${context}: 遥控步数非法`);
      if (state.phase === 'roll') assert.equal(roll(state, fixedSteps ? { fixedSteps } : undefined).ok, true, context);
    } else if (state.phase === 'purchase') {
      const buy = shouldBuy(state, player.id, state.pendingPurchase, level);
      const result = buy ? buyCurrent(state) : skipPurchase(state);
      assert.equal(result.ok, true, context);
    } else if (state.phase === 'auction') {
      const bidder = getAuctionBidder(state);
      const decision = aiBid(state, bidder, level);
      if (decision.pass) {
        assert.equal(passBid(state, bidder).ok, true, context);
      } else {
        const minimum = Math.max(10, state.auction.currentBid + AUCTION_MIN_INCREMENT);
        assert.ok(Number.isInteger(decision.bid) && decision.bid >= minimum && decision.bid <= state.players[bidder].cash, `${context}: 出价非法`);
        if (level === 'hard') assert.ok(decision.bid <= hardPropertyAssessment(state, bidder, state.auction.tile).cap, `${context}: 超过风险上限`);
        assert.equal(placeBid(state, bidder, decision.bid).ok, true, context);
      }
    } else if (state.phase === 'choice') {
      const option = aiChooseCardOption(state, player.id, level);
      if (state.pendingChoice.type === 'reroll') {
        assert.ok(option === 0 || option === 1, `${context}: 保险选项非法`);
      } else {
        assert.ok(Number.isInteger(option) && option >= 0 && option < state.pendingChoice.card.options.length, `${context}: 选项非法`);
        assert.ok((state.pendingChoice.card.options[option].cost ?? 0) <= player.cash, `${context}: 选择付不起的选项`);
      }
      assert.equal(chooseCardOption(state, option).ok, true, context);
    } else if (state.phase === 'end') {
      aiManage(state, player.id, level);
      assert.equal(endTurn(state).ok, true, context);
    }
    checkLegalState(state, context);
  }
  assert.ok(steps < 2000, `${level}/${seed}: 游戏卡住`);
  assert.equal(state.phase, 'gameover');
  assert.notEqual(state.winner, null);
  return state;
}

test('easy, normal and hard all complete fixed-seed games with legal actions', () => {
  for (const level of ['easy', 'normal', 'hard']) {
    for (const seed of [17, 42]) playFixedSeed(level, seed);
  }
});
