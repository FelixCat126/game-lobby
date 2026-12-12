export const GRID_WIDTH = 40;
export const GRID_HEIGHT = 20;

const OFFSETS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 }
};

const OPPOSITE = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left'
};

function serialize({ x, y }) {
  return `${x},${y}`;
}

function normalizeGrid({ gridSize, gridWidth, gridHeight } = {}) {
  const width = gridWidth ?? gridSize ?? GRID_WIDTH;
  const height = gridHeight ?? gridSize ?? GRID_HEIGHT;
  return { width, height };
}

export function randomFood(
  snake,
  { gridSize, gridWidth, gridHeight } = {},
  rng = Math.random
) {
  const { width, height } = normalizeGrid({ gridSize, gridWidth, gridHeight });
  const blocked = new Set(snake.map(serialize));
  const free = [];

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const key = `${x},${y}`;
      if (!blocked.has(key)) {
        free.push({ x, y });
      }
    }
  }

  if (free.length === 0) {
    return null;
  }

  const idx = Math.floor(rng() * free.length);
  return free[idx];
}

export function createInitialState({
  gridSize,
  gridWidth,
  gridHeight,
  rng = Math.random
} = {}) {
  const { width, height } = normalizeGrid({ gridSize, gridWidth, gridHeight });
  const centerX = Math.floor(width / 2);
  const centerY = Math.floor(height / 2);
  const snake = [
    { x: centerX, y: centerY },
    { x: centerX - 1, y: centerY },
    { x: centerX - 2, y: centerY }
  ];

  return {
    gridWidth: width,
    gridHeight: height,
    snake,
    direction: 'right',
    nextDirection: 'right',
    food: randomFood(snake, { gridWidth: width, gridHeight: height }, rng),
    score: 0,
    status: 'running'
  };
}

export function setDirection(state, direction) {
  if (!OFFSETS[direction]) {
    return state;
  }

  if (OPPOSITE[state.direction] === direction) {
    return state;
  }

  return {
    ...state,
    nextDirection: direction
  };
}

export function togglePause(state) {
  if (state.status === 'gameover') {
    return state;
  }

  return {
    ...state,
    status: state.status === 'paused' ? 'running' : 'paused'
  };
}

export function restartGame(state, rng = Math.random) {
  return createInitialState({
    gridWidth: state.gridWidth,
    gridHeight: state.gridHeight,
    rng
  });
}

export function stepGame(state, rng = Math.random) {
  if (state.status !== 'running') {
    return state;
  }

  const direction = state.nextDirection;
  const offset = OFFSETS[direction];
  const currentHead = state.snake[0];
  const nextHead = { x: currentHead.x + offset.x, y: currentHead.y + offset.y };

  const outOfBounds = (
    nextHead.x < 0
    || nextHead.y < 0
    || nextHead.x >= state.gridWidth
    || nextHead.y >= state.gridHeight
  );

  if (outOfBounds) {
    return {
      ...state,
      direction,
      status: 'gameover'
    };
  }

  const willEat = state.food && nextHead.x === state.food.x && nextHead.y === state.food.y;
  const nextBody = willEat ? state.snake : state.snake.slice(0, -1);
  const bodySet = new Set(nextBody.map(serialize));

  if (bodySet.has(serialize(nextHead))) {
    return {
      ...state,
      direction,
      status: 'gameover'
    };
  }

  const nextSnake = [nextHead, ...nextBody];

  if (willEat) {
    return {
      ...state,
      snake: nextSnake,
      direction,
      food: randomFood(
        nextSnake,
        { gridWidth: state.gridWidth, gridHeight: state.gridHeight },
        rng
      ),
      score: state.score + 1,
      status: nextSnake.length >= state.gridWidth * state.gridHeight ? 'won' : 'running'
    };
  }

  return {
    ...state,
    snake: nextSnake,
    direction
  };
}
