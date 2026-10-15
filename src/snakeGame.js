import {
  GRID_WIDTH,
  GRID_HEIGHT,
  createInitialState,
  restartGame,
  setDirection,
  stepGame,
  togglePause
} from './gameLogic.js';
import { onSwipe } from './touchUtils.js';

const TICK_MS = 140;
const BEST_KEY = 'lobby:snake-best';

const keyToDir = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  a: 'left',
  s: 'down',
  d: 'right',
  W: 'up',
  A: 'left',
  S: 'down',
  D: 'right'
};

function isCompactScreen() {
  return typeof window !== 'undefined' && window.innerWidth < 700;
}

function gridSpec() {
  // 手机竖屏改用窄高棋盘，保证格子足够大
  return isCompactScreen()
    ? { gridWidth: 18, gridHeight: 24 }
    : { gridWidth: GRID_WIDTH, gridHeight: GRID_HEIGHT };
}

function loadBest() {
  try {
    const saved = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(saved) && saved > 0 ? saved : 0;
  } catch {
    return 0;
  }
}

export function createSnakeGame(root) {
  root.innerHTML = `
    <section class="panel snake-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">分数</span>
          <strong data-role="score">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">最高分</span>
          <strong data-role="best">${loadBest()}</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="restart" type="button">重新开始</button>
        <button data-action="pause" type="button">暂停</button>
      </div>

      <div class="board-area">
        <section class="board snake-board" data-role="board" aria-label="贪吃蛇棋盘"></section>
      </div>

      <div class="controls" data-role="controls">
        <span class="empty">.</span>
        <button type="button" data-dir="up">上</button>
        <span class="empty">.</span>
        <button type="button" data-dir="left">左</button>
        <button type="button" data-dir="down">下</button>
        <button type="button" data-dir="right">右</button>
      </div>

      <p class="help">方向键/WASD 控制，Space 暂停/继续，R 重新开始；手机上直接在棋盘上滑动即可转向。</p>
    </section>
  `;

  const board = root.querySelector('[data-role="board"]');
  const boardArea = root.querySelector('.board-area');
  const scoreEl = root.querySelector('[data-role="score"]');
  const bestEl = root.querySelector('[data-role="best"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const pauseButton = root.querySelector('[data-action="pause"]');
  const restartButton = root.querySelector('[data-action="restart"]');
  const controls = root.querySelector('[data-role="controls"]');

  let state = createInitialState(gridSpec());
  let best = loadBest();
  let timerId = null;
  let cells = [];

  function buildGrid() {
    if (!board) {
      return;
    }

    board.innerHTML = '';
    board.style.setProperty('--grid-width', String(state.gridWidth));
    board.style.setProperty('--grid-height', String(state.gridHeight));
    cells = [];
    const fragment = document.createDocumentFragment();

    for (let y = 0; y < state.gridHeight; y += 1) {
      for (let x = 0; x < state.gridWidth; x += 1) {
        const cell = document.createElement('div');
        cell.className = 'cell';
        cells.push(cell);
        fragment.appendChild(cell);
      }
    }

    board.appendChild(fragment);
  }

  function drawGrid() {
    if (!board) {
      return;
    }

    if (cells.length !== state.gridWidth * state.gridHeight) {
      buildGrid();
    }

    const snakeCells = new Set(state.snake.map((part) => `${part.x},${part.y}`));
    const foodCell = state.food ? `${state.food.x},${state.food.y}` : '';

    for (let y = 0; y < state.gridHeight; y += 1) {
      for (let x = 0; x < state.gridWidth; x += 1) {
        const key = `${x},${y}`;
        const cell = cells[(y * state.gridWidth) + x];
        cell.className = 'cell';

        if (key === foodCell) {
          cell.classList.add('food');
        }

        if (snakeCells.has(key)) {
          cell.classList.add('snake');
        }

        if (state.snake[0].x === x && state.snake[0].y === y) {
          cell.classList.add('head');
        }
      }
    }
  }

  function sizeBoard() {
    if (!board || !boardArea) {
      return;
    }

    const areaWidth = boardArea.clientWidth;
    const areaHeight = boardArea.clientHeight;
    const ratio = state.gridWidth / state.gridHeight;

    let width = areaWidth;
    let height = width / ratio;

    if (height > areaHeight) {
      height = areaHeight;
      width = height * ratio;
    }

    board.style.width = `${Math.floor(width)}px`;
    board.style.height = `${Math.floor(height)}px`;
  }

  function render() {
    drawGrid();
    sizeBoard();
    scoreEl.textContent = String(state.score);
    bestEl.textContent = String(best);
    document.body.dataset.status = state.status;

    if (state.status === 'gameover') {
      statusEl.textContent = '游戏结束';
    } else if (state.status === 'paused') {
      statusEl.textContent = '暂停中';
    } else {
      statusEl.textContent = '进行中';
    }

    pauseButton.textContent = state.status === 'paused' ? '继续' : '暂停';
  }

  function tick() {
    state = stepGame(state);
    if (state.score > best) {
      best = state.score;
      try {
        localStorage.setItem(BEST_KEY, String(best));
      } catch {
        /* 忽略隐私模式 */
      }
    }
    render();

    if (state.status === 'gameover' && timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function ensureTimer() {
    if (!timerId) {
      timerId = setInterval(tick, TICK_MS);
    }
  }

  function onDirection(dir) {
    state = setDirection(state, dir);
  }

  function onKeyDown(event) {
    if (event.key === ' ') {
      event.preventDefault();
      state = togglePause(state);
      render();
      return;
    }

    if (event.key === 'r' || event.key === 'R') {
      state = restartGame(state);
      ensureTimer();
      render();
      return;
    }

    const dir = keyToDir[event.key];
    if (dir) {
      event.preventDefault();
      onDirection(dir);
    }
  }

  function onControlsClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLButtonElement)) {
      return;
    }

    const dir = target.dataset.dir;
    if (dir) {
      onDirection(dir);
    }
  }

  function onRestart() {
    state = restartGame(state);
    ensureTimer();
    render();
  }

  function onPause() {
    state = togglePause(state);
    render();
  }

  document.addEventListener('keydown', onKeyDown);
  controls?.addEventListener('click', onControlsClick);
  restartButton?.addEventListener('click', onRestart);
  pauseButton?.addEventListener('click', onPause);
  const detachSwipe = onSwipe(boardArea, onDirection);

  render();
  ensureTimer();

  return {
    destroy() {
      if (timerId) {
        clearInterval(timerId);
      }

      detachSwipe();
      document.removeEventListener('keydown', onKeyDown);
      controls?.removeEventListener('click', onControlsClick);
      restartButton?.removeEventListener('click', onRestart);
      pauseButton?.removeEventListener('click', onPause);
      root.innerHTML = '';
    },
    resize() {
      sizeBoard();
    },
    getResultStats() {
      return {
        won: state.status === 'gameover',
        score: state.score,
        perfect: false,
        timeMs: state.startTime ? performance.now() - state.startTime : 0
      };
    }
  };
}
