import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialState,
  randomFood,
  setDirection,
  stepGame
} from '../src/gameLogic.js';

test('snake moves one cell per tick', () => {
  const state = createInitialState({ gridWidth: 10, gridHeight: 10, rng: () => 0 });
  const next = stepGame(state, () => 0);

  assert.deepEqual(next.snake[0], { x: state.snake[0].x + 1, y: state.snake[0].y });
  assert.equal(next.score, 0);
  assert.equal(next.status, 'running');
});

test('snake grows and scores when eating food', () => {
  const state = {
    gridWidth: 8,
    gridHeight: 8,
    snake: [
      { x: 3, y: 3 },
      { x: 2, y: 3 },
      { x: 1, y: 3 }
    ],
    direction: 'right',
    nextDirection: 'right',
    food: { x: 4, y: 3 },
    score: 0,
    status: 'running'
  };

  const next = stepGame(state, () => 0);

  assert.equal(next.snake.length, 4);
  assert.equal(next.score, 1);
  assert.equal(next.snake[0].x, 4);
  assert.equal(next.snake[0].y, 3);
  assert.notDeepEqual(next.food, { x: 4, y: 3 });
});

test('wall collision ends game', () => {
  const state = {
    gridWidth: 5,
    gridHeight: 5,
    snake: [{ x: 4, y: 2 }],
    direction: 'right',
    nextDirection: 'right',
    food: { x: 0, y: 0 },
    score: 0,
    status: 'running'
  };

  const next = stepGame(state);
  assert.equal(next.status, 'gameover');
});

test('self collision ends game', () => {
  const state = {
    gridWidth: 6,
    gridHeight: 6,
    snake: [
      { x: 2, y: 2 },
      { x: 2, y: 3 },
      { x: 3, y: 3 },
      { x: 3, y: 2 }
    ],
    direction: 'right',
    nextDirection: 'down',
    food: { x: 0, y: 0 },
    score: 0,
    status: 'running'
  };

  const next = stepGame(state);
  assert.equal(next.status, 'gameover');
});

test('food generation never overlaps snake', () => {
  const snake = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 }
  ];

  const food = randomFood(snake, { gridWidth: 4, gridHeight: 4 }, () => 0);
  assert.notDeepEqual(food, { x: 0, y: 0 });
  assert.notDeepEqual(food, { x: 1, y: 0 });
  assert.notDeepEqual(food, { x: 2, y: 0 });
});

test('cannot reverse direction instantly', () => {
  const state = createInitialState();
  const next = setDirection(state, 'left');
  assert.equal(next.nextDirection, 'right');
});
