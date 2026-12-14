import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

import {
  ROWS,
  COLS,
  RED,
  BLACK,
  MATE_SCORE,
  createBoard,
  pseudoMovesFrom,
  isInCheck,
  legalMoves,
  makeMoveOn,
  unmakeMoveOn,
  search
} from '../src/xiangqiSearch.js';
import { chooseAiMove } from '../src/xiangqiGame.js';

const emptyBoard = () => Array.from({ length: ROWS }, () => Array(COLS).fill(null));
const snapshot = (board) => JSON.stringify(board);
const sameMove = (a, b) => a && b
  && a.fx === b.fx && a.fy === b.fy && a.tx === b.tx && a.ty === b.ty;
const hasMove = (moves, expected) => moves.some((move) => sameMove(move, expected));

function assertLegal(board, side, move) {
  assert.ok(move, '应返回走法');
  assert.ok(hasMove(legalMoves(board, side), move), `非法走法：${JSON.stringify(move)}`);
}

test('初始棋盘与合法步生成完整且不修改棋盘', () => {
  const board = createBoard();
  const before = snapshot(board);
  assert.equal(board.flat().filter(Boolean).length, 32);
  assert.equal(legalMoves(board, RED).length, 44);
  assert.equal(legalMoves(board, BLACK).length, 44);
  assert.equal(snapshot(board), before);
});

test('典型吃子 make/unmake 完全还原棋子与引用布局', () => {
  const board = createBoard();
  const before = snapshot(board);
  const move = { fx: 1, fy: 2, tx: 1, ty: 9 };
  assertLegal(board, BLACK, move);
  const moving = board[move.fy][move.fx];
  const target = board[move.ty][move.tx];
  assert.equal(target.t, 'N');

  const captured = makeMoveOn(board, move);
  assert.strictEqual(captured, target);
  assert.strictEqual(board[move.ty][move.tx], moving);
  assert.equal(board[move.fy][move.fx], null);
  unmakeMoveOn(board, move, captured);

  assert.strictEqual(board[move.fy][move.fx], moving);
  assert.strictEqual(board[move.ty][move.tx], target);
  assert.equal(snapshot(board), before);
});

test('蹩马腿与塞象眼阻止对应伪合法步', () => {
  const board = emptyBoard();
  board[4][4] = { t: 'N', s: BLACK };
  board[3][4] = { t: 'P', s: RED };
  const horseMoves = pseudoMovesFrom(board, 4, 4);
  assert.equal(hasMove(horseMoves, { fx: 4, fy: 4, tx: 3, ty: 2 }), false);
  assert.equal(hasMove(horseMoves, { fx: 4, fy: 4, tx: 5, ty: 2 }), false);
  assert.ok(hasMove(horseMoves, { fx: 4, fy: 4, tx: 6, ty: 3 }));

  board[0][2] = { t: 'B', s: BLACK };
  assert.ok(hasMove(pseudoMovesFrom(board, 2, 0), { fx: 2, fy: 0, tx: 4, ty: 2 }));
  board[1][3] = { t: 'P', s: RED };
  assert.equal(hasMove(pseudoMovesFrom(board, 2, 0), { fx: 2, fy: 0, tx: 4, ty: 2 }), false);
});

test('炮必须恰有一个炮架才能吃子', () => {
  const board = emptyBoard();
  board[0][0] = { t: 'C', s: BLACK };
  board[8][0] = { t: 'R', s: RED };
  assert.equal(hasMove(pseudoMovesFrom(board, 0, 0), { fx: 0, fy: 0, tx: 0, ty: 8 }), false);

  board[4][0] = { t: 'P', s: RED };
  const moves = pseudoMovesFrom(board, 0, 0);
  assert.ok(hasMove(moves, { fx: 0, fy: 0, tx: 0, ty: 8 }));
  assert.equal(hasMove(moves, { fx: 0, fy: 0, tx: 0, ty: 5 }), false);
});

test('白脸将相互攻击，隔开将帅后解除', () => {
  const board = emptyBoard();
  board[0][4] = { t: 'K', s: BLACK };
  board[9][4] = { t: 'K', s: RED };
  assert.equal(isInCheck(board, BLACK), true);
  assert.equal(isInCheck(board, RED), true);
  board[5][4] = { t: 'P', s: BLACK };
  assert.equal(isInCheck(board, BLACK), false);
  assert.equal(isInCheck(board, RED), false);
});

test('大师找到一步将死，将死后红方无合法步', () => {
  const board = emptyBoard();
  board[0][4] = { t: 'K', s: BLACK };
  board[9][4] = { t: 'K', s: RED };
  board[8][0] = { t: 'R', s: BLACK };
  board[7][1] = { t: 'R', s: BLACK };
  board[5][4] = { t: 'P', s: BLACK };
  const before = snapshot(board);
  const mateMove = { fx: 1, fy: 7, tx: 1, ty: 9 };

  const result = search(board, { maxDepth: 2, timeBudgetMs: 0, maxNodes: 10000 });
  assert.ok(sameMove(result.move, mateMove), JSON.stringify(result));
  assert.ok(result.score > MATE_SCORE - 1000);
  assert.equal(snapshot(board), before);

  const captured = makeMoveOn(board, result.move);
  assert.equal(isInCheck(board, RED), true);
  assert.equal(legalMoves(board, RED).length, 0);
  unmakeMoveOn(board, result.move, captured);
  assert.equal(snapshot(board), before);
});

test('上限吃子静态搜索避免固定深度贪兵丢车', () => {
  const board = emptyBoard();
  board[0][4] = { t: 'K', s: BLACK };
  board[9][4] = { t: 'K', s: RED };
  board[4][0] = { t: 'R', s: BLACK };
  board[5][0] = { t: 'P', s: RED };
  board[8][0] = { t: 'R', s: RED };
  board[5][4] = { t: 'P', s: BLACK };
  const before = snapshot(board);
  const poisonedPawn = { fx: 0, fy: 4, tx: 0, ty: 5 };
  const options = { maxDepth: 1, timeBudgetMs: 0, maxNodes: 10000 };

  const withoutQuiescence = search(board, { ...options, quiescenceDepth: 0 });
  assert.ok(sameMove(withoutQuiescence.move, poisonedPawn), '对照局面应能暴露一层搜索的地平线问题');
  const withQuiescence = search(board, { ...options, quiescenceDepth: 4 });
  assert.equal(sameMove(withQuiescence.move, poisonedPawn), false);
  assertLegal(board, BLACK, withQuiescence.move);
  assert.equal(snapshot(board), before);
});

test('搜索返回合法步，超时中断也不修改输入或混入半深结果', () => {
  const board = createBoard();
  const before = snapshot(board);
  const first = search(board, {
    maxDepth: 1,
    timeBudgetMs: 0,
    maxNodes: 100000,
    now: () => 0
  });
  assert.equal(first.completedDepth, 1);

  const interrupted = search(board, {
    maxDepth: 4,
    timeBudgetMs: 0,
    maxNodes: first.nodes + 1,
    now: () => 0
  });
  assert.equal(interrupted.aborted, true);
  assert.equal(interrupted.completedDepth, 1);
  assert.deepEqual(interrupted.move, first.move);
  assert.equal(interrupted.score, first.score);
  assert.ok(interrupted.nodes <= first.nodes + 1);
  assertLegal(board, BLACK, interrupted.move);
  assert.equal(snapshot(board), before);
});

test('节点预算和注入时钟均可确定性地停止迭代', () => {
  const board = createBoard();
  const before = snapshot(board);
  let clock = 0;
  const result = search(board, {
    maxDepth: 8,
    timeBudgetMs: 200,
    maxNodes: 1000000,
    now: () => clock++
  });
  assert.equal(result.aborted, true);
  assert.ok(result.completedDepth < 8);
  assert.ok(result.elapsedMs >= 200);
  assert.ok(result.nodes > 0);
  assertLegal(board, BLACK, result.move);
  assert.equal(snapshot(board), before);

  const nodeLimited = search(board, { maxDepth: 8, timeBudgetMs: 0, maxNodes: 20, now: () => 0 });
  assert.equal(nodeLimited.aborted, true);
  assert.ok(nodeLimited.nodes <= 20);
  assertLegal(board, BLACK, nodeLimited.move);
  assert.equal(snapshot(board), before);
});

test('chooseAiMove 三档均返回合法步，大师默认预算保持原棋盘不变', () => {
  for (const difficulty of ['easy', 'normal']) {
    const board = createBoard();
    const before = snapshot(board);
    assertLegal(board, BLACK, chooseAiMove(board, difficulty));
    assert.equal(snapshot(board), before);
  }

  const board = createBoard();
  const before = snapshot(board);
  const started = performance.now();
  const move = chooseAiMove(board, 'hard');
  const elapsed = performance.now() - started;
  assertLegal(board, BLACK, move);
  assert.equal(snapshot(board), before);
  // 预算为 280ms；上限留出 CI 调度余量，不用脆弱的单次严格耗时下限。
  assert.ok(elapsed < 1200, `大师默认搜索耗时异常：${elapsed.toFixed(1)}ms`);
});
