import test from 'node:test';
import assert from 'node:assert/strict';
import { createBoard, getValidMoves, applyMove, evaluate, countPieces } from '../src/reversiGame.js';

test('黑白棋落子会真正翻转八方向被夹棋子', () => {
  const board = createBoard();
  const move = getValidMoves(board, 'black').find((m) => m.row === 2 && m.col === 3);
  assert.ok(move);
  applyMove(board, { ...move, player: 'black' });
  assert.equal(board[2][3], 'black');
  assert.equal(board[3][3], 'black', '被夹白子必须变黑');
  assert.equal(countPieces(board, 'black'), 4);
  assert.equal(countPieces(board, 'white'), 1);
});

test('黑白棋连续三颗被夹棋子全部翻转', () => {
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));
  board[3][1] = 'white'; board[3][2] = 'white'; board[3][3] = 'white'; board[3][4] = 'black';
  const move = getValidMoves(board, 'black').find((m) => m.row === 3 && m.col === 0);
  assert.ok(move);
  applyMove(board, { ...move, player: 'black' });
  for (let c = 0; c <= 4; c += 1) assert.equal(board[3][c], 'black');
});

test('黑白棋双方无步且平局时评估为 0', () => {
  const board = Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => ((r + c) % 2 ? 'white' : 'black')));
  assert.equal(countPieces(board, 'black'), 32);
  assert.equal(countPieces(board, 'white'), 32);
  assert.equal(evaluate(board, 'black'), 0);
});
