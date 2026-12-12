import test from 'node:test';
import assert from 'node:assert/strict';
import { boardSpecFor, MINE_DIFFICULTIES } from '../src/minesweeperGame.js';
import { tickMsForScore } from '../src/snakeGame.js';
import { stepGame } from '../src/gameLogic.js';

test('扫雷三档尺寸与雷数递增，手机棋盘可控', () => {
  assert.deepEqual(MINE_DIFFICULTIES.map((item) => item.key), ['easy', 'normal', 'hard']);
  const easy = boardSpecFor('easy', false);
  const normal = boardSpecFor('normal', false);
  const hard = boardSpecFor('hard', false);
  assert.ok(easy.rows * easy.cols < normal.rows * normal.cols);
  assert.ok(normal.rows * normal.cols < hard.rows * hard.cols);
  assert.ok(easy.mines < normal.mines && normal.mines < hard.mines);
  for (const key of ['easy', 'normal', 'hard']) {
    const mobile = boardSpecFor(key, true);
    assert.ok(mobile.rows <= 15 && mobile.cols <= 15, `${key} 手机棋盘不应超过 15 列`);
    assert.ok(mobile.mines < mobile.rows * mobile.cols);
  }
  assert.deepEqual(boardSpecFor('unknown', false), boardSpecFor('normal', false));
});

test('贪吃蛇每 5 分提速，且有最低间隔', () => {
  assert.equal(tickMsForScore(0), 140);
  assert.equal(tickMsForScore(4), 140);
  assert.equal(tickMsForScore(5), 132);
  assert.equal(tickMsForScore(10), 124);
  assert.equal(tickMsForScore(50), 60);
  assert.equal(tickMsForScore(500), 60);
  assert.ok(tickMsForScore(20) < tickMsForScore(10));
});

test('贪吃蛇填满棋盘判胜', () => {
  const state = {
    gridWidth: 2,
    gridHeight: 2,
    snake: [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }],
    direction: 'right',
    nextDirection: 'right',
    food: { x: 1, y: 0 },
    score: 3,
    status: 'running'
  };
  const next = stepGame(state, () => 0);
  assert.equal(next.snake.length, 4);
  assert.equal(next.score, 4);
  assert.equal(next.status, 'won');
  assert.equal(next.food, null);
});

import { KLOTSKI_LAYOUTS } from '../src/klotskiGame.js';
import { PEG_LAYOUTS, createPegsForLayout } from '../src/pegSolitaireGame.js';

test('华容道三种开局都无重叠且保留两个空格', () => {
  for (const layout of KLOTSKI_LAYOUTS) {
    const occupied = new Set();
    for (const piece of layout.pieces) {
      for (let dy = 0; dy < piece.h; dy += 1) {
        for (let dx = 0; dx < piece.w; dx += 1) {
          const x = piece.x + dx;
          const y = piece.y + dy;
          assert.ok(x >= 0 && x < 4 && y >= 0 && y < 5, `${layout.key} 越界 ${piece.id}`);
          const key = `${x},${y}`;
          assert.ok(!occupied.has(key), `${layout.key} 重叠 ${key}`);
          occupied.add(key);
        }
      }
    }
    assert.equal(occupied.size, 18, `${layout.key} 应有 18 个占用格，留 2 个空格`);
    assert.ok(layout.pieces.some((piece) => piece.id === 'caocao'));
  }
});

test('孔明棋两种开局的空孔正确且初始有合法跳法', () => {
  for (const layout of PEG_LAYOUTS) {
    const grid = createPegsForLayout(layout.key);
    const pegs = grid.flat().filter(Boolean).length;
    assert.equal(pegs, 32 - (layout.holes.length - 1), `${layout.key} 棋子数`);
    for (const [x, y] of layout.holes) assert.equal(grid[y][x], false, `${layout.key} 空孔 (${x},${y})`);
    let hasMove = false;
    for (let y = 0; y < 7 && !hasMove; y += 1) {
      for (let x = 0; x < 7 && !hasMove; x += 1) {
        if (!grid[y][x]) continue;
        for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const mx = x + dx;
          const my = y + dy;
          const tx = x + dx * 2;
          const ty = y + dy * 2;
          if (mx < 0 || mx >= 7 || my < 0 || my >= 7 || tx < 0 || tx >= 7 || ty < 0 || ty >= 7) continue;
          if (!grid[my]?.[mx] || grid[ty]?.[tx] !== false) continue;
          if (grid[my][mx] && !grid[ty][tx]) hasMove = true;
        }
      }
    }
    assert.ok(hasMove, `${layout.key} 开局应至少有一步可跳`);
  }
});

import { totalFoundation } from '../src/freecellGame.js';

test('空当接龙基础堆计数按顶牌 rankValue 求和', () => {
  assert.equal(totalFoundation({ foundations: { S: null, H: null, D: null, C: null } }), 0);
  assert.equal(totalFoundation({ foundations: {
    S: { rank: 'A', rankValue: 1 },
    H: { rank: '7', rankValue: 7 },
    D: null,
    C: { rank: 'K', rankValue: 13 }
  } }), 21);
});
