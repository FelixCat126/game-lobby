import test from 'node:test';
import assert from 'node:assert/strict';
import { SIZE, chooseMove, candidateMoves, isWinningMove, scorePoint, evaluateBoard } from '../src/gomokuAi.js';

function empty() {
  return Array.from({ length: SIZE }, () => Array(SIZE).fill(''));
}

function place(board, list, player) {
  for (const [row, col] of list) board[row][col] = player;
}

test('空盘开局走天元', () => {
  const board = empty();
  assert.deepEqual(candidateMoves(board), [{ row: 7, col: 7 }]);
  assert.deepEqual(chooseMove(board, 'sun', 3), { row: 7, col: 7 });
});

test('能连五时直接赢', () => {
  const board = empty();
  place(board, [[7, 3], [7, 4], [7, 5], [7, 6]], 'sun');
  place(board, [[8, 3], [8, 4], [8, 5]], 'moon');
  for (const level of [1, 2, 3]) {
    const move = chooseMove(board, 'sun', level);
    assert.ok(move, `level ${level} 应有落点`);
    assert.ok(isWinningMove(board, move.row, move.col, 'sun') || move.col === 7 || move.col === 2, `level ${level} 应走成五的一端，实际 ${move.row},${move.col}`);
    board[move.row][move.col] = 'sun';
    assert.ok(isWinningMove(board, move.row, move.col, 'sun'));
    board[move.row][move.col] = '';
  }
});

test('对手下一步能连五时必须堵', () => {
  const board = empty();
  place(board, [[7, 3], [7, 4], [7, 5], [7, 6]], 'moon'); // 白棋冲四
  place(board, [[8, 3], [8, 4]], 'sun');
  for (const level of [1, 2, 3]) {
    const move = chooseMove(board, 'sun', level);
    const blocks = (move.row === 7 && (move.col === 2 || move.col === 7));
    assert.ok(blocks, `level ${level} 应堵在 (7,2) 或 (7,7)，实际 ${move.row},${move.col}`);
  }
});

test('对手活三时优先堵（进阶以上）', () => {
  const board = empty();
  place(board, [[7, 5], [7, 6], [7, 7]], 'moon'); // 白棋活三
  place(board, [[10, 10], [10, 11]], 'sun');
  const move = chooseMove(board, 'sun', 2);
  const blocks = move.row === 7 && (move.col === 4 || move.col === 8);
  assert.ok(blocks, `应堵活三两端，实际 ${move.row},${move.col}`);
});

test('落点始终合法且在已有棋子附近', () => {
  const board = empty();
  place(board, [[7, 7], [7, 8]], 'sun');
  place(board, [[8, 7]], 'moon');
  const move = chooseMove(board, 'sun', 3);
  assert.equal(board[move.row][move.col], '');
  assert.ok(Math.abs(move.row - 7) <= 2 && Math.abs(move.col - 7) <= 3);
});

test('棋型打分：连五 > 活四 > 冲四 > 活三', () => {
  const board = empty();
  place(board, [[7, 3], [7, 4], [7, 5], [7, 6], [7, 7]], 'sun');
  const five = scorePoint(board, 7, 5, 'sun');
  const b2 = empty();
  place(b2, [[7, 4], [7, 5], [7, 6], [7, 7]], 'sun');
  const openFour = scorePoint(b2, 7, 5, 'sun');
  const b3 = empty();
  place(b3, [[7, 3], [7, 4], [7, 5], [7, 6]], 'sun');
  place(b3, [[7, 2]], 'moon');
  const halfFour = scorePoint(b3, 7, 4, 'sun');
  const b4 = empty();
  place(b4, [[7, 5], [7, 6], [7, 7]], 'sun');
  const openThree = scorePoint(b4, 7, 6, 'sun');
  assert.ok(five > openFour && openFour > halfFour && halfFour > openThree, `${five} ${openFour} ${halfFour} ${openThree}`);
});

test('局面评估：占优方得分为正', () => {
  const board = empty();
  place(board, [[7, 5], [7, 6], [7, 7], [7, 8]], 'sun');
  place(board, [[10, 5]], 'moon');
  assert.ok(evaluateBoard(board, 'sun', 'moon') > 0);
  assert.ok(evaluateBoard(board, 'moon', 'sun') < 0);
});

test('大师档单步耗时可接受（< 400ms）', () => {
  const board = empty();
  place(board, [[7, 7], [7, 8], [8, 7], [6, 6], [9, 9]], 'sun');
  place(board, [[7, 9], [8, 8], [6, 7], [9, 8]], 'moon');
  const t0 = performance.now();
  const move = chooseMove(board, 'sun', 3);
  const ms = performance.now() - t0;
  assert.ok(move);
  assert.ok(ms < 400, `耗时 ${ms.toFixed(0)}ms`);
});

import { analyzeThreats, findVCF, AI_DIAGNOSTICS } from '../src/gomokuAi.js';

test('双活三被识别为双威胁', () => {
  const board = empty();
  place(board, [[7, 5], [7, 6], [5, 7], [6, 7]], 'sun');
  const threat = analyzeThreats(board, 7, 7, 'sun');
  assert.ok(threat.openThrees >= 2);
  assert.ok(threat.doubleThreat);
});

test('VCF 返回合法强制序列且搜索不修改原棋盘', () => {
  const board = empty();
  place(board, [[7, 3], [7, 4], [7, 5], [6, 4]], 'sun');
  place(board, [[8, 3], [8, 5], [9, 4]], 'moon');
  const before = JSON.stringify(board);
  const sequence = findVCF(board, 'sun', 8, 5000);
  if (sequence) {
    assert.equal(sequence.length % 2, 1);
    assert.equal(board[sequence[0].row][sequence[0].col], '');
  }
  assert.equal(JSON.stringify(board), before);
  const move = chooseMove(board, 'sun', 3);
  assert.ok(move);
  assert.equal(JSON.stringify(board), before);
  assert.ok(AI_DIAGNOSTICS.elapsedMs >= 0);
});
