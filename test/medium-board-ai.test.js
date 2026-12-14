import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ROWS,
  COLS,
  createInitialBoard,
  getValidMoves,
  allMovesFor,
  aiPickMove,
  applyMove,
  effectiveRank
} from '../src/jungleGame.js';
import {
  N,
  HOME,
  createState,
  nextTurn,
  tryMove,
  simulateMove,
  getLegalActions,
  playerCanMove,
  aiChooseAction,
  aiSelectMove,
  runAiRoll,
  shouldRollAgain,
  estimateCaptureRisk
} from '../src/ludoGame.js';

const emptyJungle = () => Array.from({ length: ROWS }, () => Array(COLS).fill(null));
const snapshot = (value) => JSON.stringify(value);
const hasTarget = (moves, r, c) => moves.some(([tr, tc]) => tr === r && tc === c);

function assertLegalJungleMove(board, side, move) {
  assert.ok(move, 'AI 应返回走法');
  assert.ok(allMovesFor(board, side).some((candidate) =>
    candidate.from[0] === move.from[0] && candidate.from[1] === move.from[1]
    && candidate.to[0] === move.to[0] && candidate.to[1] === move.to[1]
  ), `AI 走法必须合法：${JSON.stringify(move)}`);
}

test('斗兽棋标准初始布局为每方 8 子，红方是蓝方 180° 镜像', () => {
  const board = createInitialBoard();
  const pieces = board.flat().filter(Boolean);
  assert.equal(pieces.length, 16);
  assert.equal(pieces.filter((piece) => piece.side === 'blue').length, 8);
  assert.equal(pieces.filter((piece) => piece.side === 'red').length, 8);
  assert.deepEqual(board[0][0], { side: 'blue', type: 'lion' });
  assert.deepEqual(board[0][6], { side: 'blue', type: 'tiger' });
  assert.deepEqual(board[1][1], { side: 'blue', type: 'dog' });
  assert.deepEqual(board[1][5], { side: 'blue', type: 'cat' });
  assert.deepEqual(board[2][0], { side: 'blue', type: 'mouse' });
  assert.deepEqual(board[2][2], { side: 'blue', type: 'leopard' });
  assert.deepEqual(board[2][4], { side: 'blue', type: 'wolf' });
  assert.deepEqual(board[2][6], { side: 'blue', type: 'elephant' });

  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const blue = board[r][c];
      if (blue?.side !== 'blue') continue;
      assert.deepEqual(board[8 - r][6 - c], { side: 'red', type: blue.type });
    }
  }
  assert.equal(new Set(pieces.map((piece) => piece.type)).has('rat'), false);
});

test('斗兽棋鼠可游泳，鼠吃陆上象而象不吃鼠，水中鼠不能吃岸上象', () => {
  const board = emptyJungle();
  board[3][1] = { side: 'blue', type: 'mouse' };
  board[8][6] = { side: 'red', type: 'lion' };
  assert.ok(hasTarget(getValidMoves(board, 3, 1), 4, 1));

  board[2][2] = { side: 'blue', type: 'mouse' };
  board[2][3] = { side: 'red', type: 'elephant' };
  assert.ok(hasTarget(getValidMoves(board, 2, 2), 2, 3));
  assert.equal(hasTarget(getValidMoves(board, 2, 3), 2, 2), false);

  board[4][1] = { side: 'blue', type: 'mouse' };
  board[4][0] = { side: 'red', type: 'elephant' };
  assert.equal(hasTarget(getValidMoves(board, 4, 1), 4, 0), false);
});

test('斗兽棋狮虎跳河仍受任意一方河中鼠阻挡', () => {
  const board = emptyJungle();
  board[3][0] = { side: 'blue', type: 'lion' };
  board[8][6] = { side: 'red', type: 'elephant' };
  assert.ok(hasTarget(getValidMoves(board, 3, 0), 3, 3));
  board[3][2] = { side: 'red', type: 'mouse' };
  assert.equal(hasTarget(getValidMoves(board, 3, 0), 3, 3), false);
});

test('斗兽棋陷阱按陷阱拥有者降级，而不是按攻击者敌我降级', () => {
  const ownTrap = emptyJungle();
  ownTrap[1][3] = { side: 'blue', type: 'elephant' }; // 蓝方自己的陷阱
  ownTrap[1][2] = { side: 'red', type: 'cat' };
  assert.equal(effectiveRank(ownTrap[1][3], 1, 3), 8);
  assert.equal(hasTarget(getValidMoves(ownTrap, 1, 2), 1, 3), false);

  const enemyTrap = emptyJungle();
  enemyTrap[1][3] = { side: 'red', type: 'elephant' }; // 红方身处蓝方陷阱
  enemyTrap[1][2] = { side: 'blue', type: 'cat' };
  assert.equal(effectiveRank(enemyTrap[1][3], 1, 3), 0);
  assert.ok(hasTarget(getValidMoves(enemyTrap, 1, 2), 1, 3));

  const bottomTrap = emptyJungle();
  bottomTrap[7][3] = { side: 'blue', type: 'elephant' }; // 蓝方身处红方陷阱
  bottomTrap[7][2] = { side: 'red', type: 'cat' };
  assert.equal(effectiveRank(bottomTrap[7][3], 7, 3), 0);
  assert.ok(hasTarget(getValidMoves(bottomTrap, 7, 2), 7, 3));
});

test('斗兽棋大师 AI 识别一步进穴，且搜索不修改原棋盘', () => {
  const board = emptyJungle();
  board[7][3] = { side: 'blue', type: 'lion' };
  board[2][0] = { side: 'blue', type: 'dog' };
  board[0][0] = { side: 'red', type: 'elephant' };
  const before = snapshot(board);
  const move = aiPickMove(board, 3, 'blue', { timeLimitMs: 0, nodeBudget: 8_000, maxDepth: 3 });
  assertLegalJungleMove(board, 'blue', move);
  assert.deepEqual(move.to, [8, 3]);
  assert.equal(snapshot(board), before);
});

test('斗兽棋进阶与大师 AI 必须先解对手下一手进穴', () => {
  const board = emptyJungle();
  board[1][3] = { side: 'red', type: 'lion' }; // 下一手可进蓝穴 (0,3)
  board[8][6] = { side: 'red', type: 'elephant' };
  board[1][2] = { side: 'blue', type: 'lion' }; // 可吃掉威胁子
  board[2][0] = { side: 'blue', type: 'dog' };
  const before = snapshot(board);

  for (const level of [2, 3]) {
    const move = aiPickMove(board, level, 'blue', { timeLimitMs: 0, nodeBudget: 12_000, maxDepth: 3 });
    assertLegalJungleMove(board, 'blue', move);
    assert.deepEqual(move, { from: [1, 2], to: [1, 3], capture: true });
    assert.equal(snapshot(board), before, `level ${level} 搜索不得修改输入`);
  }
});

test('斗兽棋所有 AI 档返回合法步或 null，applyMove 保持输入不变', () => {
  const board = createInitialBoard();
  const before = snapshot(board);
  for (const level of [1, 2, 3]) {
    const move = aiPickMove(board, level, 'blue', {
      rng: () => 0.25,
      timeLimitMs: 0,
      nodeBudget: 5_000,
      maxDepth: 2
    });
    assertLegalJungleMove(board, 'blue', move);
    const next = applyMove(board, move);
    assert.notStrictEqual(next, board);
    assert.equal(snapshot(board), before);
  }
  assert.equal(aiPickMove(emptyJungle(), 3, 'blue', { timeLimitMs: 0 }), null);
});

test('飞行棋固定骰序下每次结算只推进一家，不因 AI 链跳座', () => {
  let state = createState();
  const originalPieces = snapshot(state.pieces);
  const seats = [];
  for (const die of [1, 2, 3, 4, 5]) {
    const turn = runAiRoll(state, die, 2);
    assert.equal(turn.result.ok, false);
    assert.equal(turn.extraRoll, false);
    state = turn.state;
    seats.push(state.current);
  }
  assert.deepEqual(seats, [1, 2, 3, 0, 1]);
  assert.equal(snapshot(state.pieces), originalPieces, '无合法行动不应改变任何飞机');
});

test('飞行棋只有起飞加掷，AI 连续掷骰后人机规则一致', () => {
  const first = runAiRoll(createState(), 6, 2);
  assert.equal(first.result.tookOff, true);
  assert.equal(shouldRollAgain(first.result), true);
  assert.equal(first.extraRoll, true);
  assert.equal(first.state.current, 0);
  assert.equal(first.state.pieces.find((piece) => piece.id === first.action.pieceId).idx, 0);

  const second = runAiRoll(first.state, 1, 2);
  assert.equal(second.result.ok, true);
  assert.equal(second.extraRoll, false);
  assert.equal(second.state.current, 1, '加掷后的普通行动只换边一次');
  assert.equal(shouldRollAgain({ ok: true, captured: true }), false);
  assert.equal(shouldRollAgain({ ok: true, home: true }), false);
});

test('飞行棋合法行动枚举、playerCanMove 与三档选子均不修改原 state', () => {
  const state = createState();
  state.pieces[0].idx = 10;
  state.pieces[1].idx = N + HOME - 2;
  state.pieces[4].idx = 20;
  const before = snapshot(state);

  for (let die = 1; die <= 6; die += 1) {
    getLegalActions(state, 0, die);
    playerCanMove(state, 0, die);
    for (const level of [1, 2, 3]) aiSelectMove(state, 0, die, level, () => 0.4);
  }
  assert.equal(snapshot(state), before);

  const picked = aiSelectMove(state, 0, 1, 3);
  assert.ok(state.pieces.includes(picked), '选子必须返回原 state 中的新鲜引用');
  const result = tryMove(state, picked, 1);
  assert.equal(result.ok, true, '试走后返回的棋子引用应可直接落子');
});

test('飞行棋 simulateMove 撞飞只发生在副本，基础数量和 id 守恒', () => {
  const state = createState();
  const red = state.pieces[0];
  const yellow = state.pieces[4];
  red.idx = 0;
  yellow.idx = 13; // 黄相对 13 与红相对 1 的绝对格相同。
  const before = snapshot(state);
  const simulation = simulateMove(state, red, 1);
  assert.equal(simulation.result.captured, true);
  assert.equal(simulation.state.pieces[4].idx, -1);
  assert.equal(snapshot(state), before);
  assert.equal(simulation.state.pieces.length, 16);
  assert.equal(new Set(simulation.state.pieces.map((piece) => piece.id)).size, 16);

  const next = nextTurn(state);
  assert.notStrictEqual(next.pieces[0], state.pieces[0]);
  assert.equal(next.current, 1);
  assert.equal(snapshot(state), before);
});

test('飞行棋进阶与大师优先精确归巢，超出终点不算合法行动', () => {
  const state = createState();
  state.pieces[0].idx = N + HOME - 3;
  state.pieces[1].idx = 10;
  const before = snapshot(state);
  for (const level of [2, 3]) {
    const action = aiChooseAction(state, 0, 2, level);
    assert.equal(action.pieceId, '0-0');
    assert.equal(action.result.home, true);
  }
  assert.equal(snapshot(state), before);

  const overshoot = createState();
  overshoot.pieces[0].idx = N + HOME - 2;
  assert.equal(playerCanMove(overshoot, 0, 2), false);
});

test('飞行棋进阶与大师在多个吃子点中优先高价值目标', () => {
  const state = createState();
  state.pieces[0].idx = 0;  // 走 1 到红相对 1，可吃黄相对 13
  state.pieces[1].idx = 10; // 走 1 到红相对 11，可吃黄相对 23
  state.pieces[4].idx = 13;
  state.pieces[5].idx = 23;
  const before = snapshot(state);

  for (const level of [2, 3]) {
    const action = aiChooseAction(state, 0, 1, level);
    assert.equal(action.result.captured, true);
    assert.equal(action.pieceId, '0-1', `level ${level} 应吃进度更高的飞机`);
    assert.equal(action.result.capturedId, '1-1');
  }
  assert.equal(snapshot(state), before);
});

test('飞行棋入门档只在合法行动中按注入随机数选择', () => {
  const state = createState();
  const before = snapshot(state);
  const actions = getLegalActions(state, 0, 6);
  assert.equal(actions.length, 4);
  assert.equal(aiChooseAction(state, 0, 6, 1, () => 0).pieceId, actions[0].pieceId);
  assert.equal(aiChooseAction(state, 0, 6, 1, () => 0.99999).pieceId, actions.at(-1).pieceId);
  assert.equal(snapshot(state), before);
});

test('飞行棋大师风险计算覆盖三家骰面，家路径无撞飞风险', () => {
  const state = createState();
  state.pieces[0].idx = 10;
  // 三家各有一架飞机可用某一骰面落到红方同一绝对格。
  state.pieces[4].idx = 21;
  state.pieces[8].idx = 33;
  state.pieces[12].idx = 45;
  const risk = estimateCaptureRisk(state, 0);
  assert.ok(risk > 0);

  const safe = createState();
  safe.pieces[0].idx = N;
  assert.equal(estimateCaptureRisk(safe, 0), 0);
});
