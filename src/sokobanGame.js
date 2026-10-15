const LEVELS = [
  [
    '########',
    '#..T...#',
    '#..B...#',
    '#..P...#',
    '#..T...#',
    '#..B...#',
    '#......#',
    '########'
  ],
  [
    '#########',
    '#..T....#',
    '#..B.B..#',
    '#..##...#',
    '#.P..T..#',
    '#.......#',
    '#########'
  ],
  [
    '#########',
    '#...T...#',
    '#.B##B..#',
    '#...P...#',
    '#..##...#',
    '#...T...#',
    '#########'
  ]
];

const MOVES = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1]
};

function parseLevel(layout) {
  const walls = new Set();
  const targets = new Set();
  const boxes = new Set();
  let player = { row: 0, col: 0 };

  layout.forEach((line, row) => {
    [...line].forEach((cell, col) => {
      const key = `${row},${col}`;
      if (cell === '#') walls.add(key);
      if (cell === 'T') targets.add(key);
      if (cell === 'B') boxes.add(key);
      if (cell === 'P') player = { row, col };
    });
  });

  return {
    width: layout[0].length,
    height: layout.length,
    walls,
    targets,
    boxes,
    player
  };
}

function keyFor(row, col) {
  return `${row},${col}`;
}

function cloneState(state) {
  return {
    ...state,
    boxes: new Set(state.boxes),
    player: { ...state.player }
  };
}

function isSolved(state) {
  return [...state.targets].every((key) => state.boxes.has(key));
}

export function createSokobanGame(root) {
  root.innerHTML = `
    <section class="panel sokoban-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">关卡</span>
          <strong data-role="level">1</strong>
        </div>
        <div class="stat-card">
          <span class="label">步数</span>
          <strong data-role="moves">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="prev" type="button">上一关</button>
        <button data-action="reset" type="button">重置本关</button>
        <button data-action="undo" type="button">悔一步 (Z)</button>
        <button data-action="next" type="button">下一关</button>
      </div>

      <div class="sokoban-board" data-role="board"></div>

      <div class="controls">
        <span class="empty"></span>
        <button data-move="up" type="button">上</button>
        <span class="empty"></span>
        <button data-move="left" type="button">左</button>
        <button data-move="down" type="button">下</button>
        <button data-move="right" type="button">右</button>
      </div>

      <p class="help">把所有箱子推到目标点上。支持方向键/WASD 和屏幕按钮。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const levelEl = root.querySelector('[data-role="level"]');
  const movesEl = root.querySelector('[data-role="moves"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const prevButton = root.querySelector('[data-action="prev"]');
  const resetButton = root.querySelector('[data-action="reset"]');
  const undoButton = root.querySelector('[data-action="undo"]');
  const nextButton = root.querySelector('[data-action="next"]');
  const controlsEl = root.querySelector('.controls');

  let levelIndex = 0;
  let moves = 0;
  let state = parseLevel(LEVELS[levelIndex]);
  let history = [];

  function loadLevel(index) {
    levelIndex = (index + LEVELS.length) % LEVELS.length;
    moves = 0;
    state = parseLevel(LEVELS[levelIndex]);
    history = [];
    render();
  }

  function render() {
    levelEl.textContent = String(levelIndex + 1);
    movesEl.textContent = String(moves);
    statusEl.textContent = isSolved(state) ? '已完成' : '进行中';
    document.body.dataset.status = isSolved(state) ? 'gameover' : 'running';

    boardEl.style.setProperty('--sokoban-cols', String(state.width));
    boardEl.innerHTML = '';
    const fragment = document.createDocumentFragment();

    for (let row = 0; row < state.height; row += 1) {
      for (let col = 0; col < state.width; col += 1) {
        const key = keyFor(row, col);
        const cell = document.createElement('div');
        cell.className = 'sokoban-cell';
        if (state.walls.has(key)) cell.classList.add('wall');
        if (state.targets.has(key)) cell.classList.add('target');
        if (state.boxes.has(key)) cell.classList.add('box');
        if (state.targets.has(key) && state.boxes.has(key)) cell.classList.add('filled');
        if (state.player.row === row && state.player.col === col) cell.classList.add('player');
        fragment.appendChild(cell);
      }
    }

    boardEl.appendChild(fragment);
  }

  function attemptMove(direction) {
    if (isSolved(state) || !MOVES[direction]) return;
    const [dy, dx] = MOVES[direction];
    const nextRow = state.player.row + dy;
    const nextCol = state.player.col + dx;
    const nextKey = keyFor(nextRow, nextCol);

    if (state.walls.has(nextKey)) return;

    const nextState = cloneState(state);
    if (nextState.boxes.has(nextKey)) {
      const pushRow = nextRow + dy;
      const pushCol = nextCol + dx;
      const pushKey = keyFor(pushRow, pushCol);
      if (nextState.walls.has(pushKey) || nextState.boxes.has(pushKey)) {
        return;
      }
      nextState.boxes.delete(nextKey);
      nextState.boxes.add(pushKey);
    }

    nextState.player = { row: nextRow, col: nextCol };
    history.push(state);
    if (history.length > 200) history.shift();
    state = nextState;
    moves += 1;
    render();
  }

  function undo() {
    if (history.length === 0) return;
    state = history.pop();
    render();
  }

  function onKeydown(event) {
    const map = {
      ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
      w: 'up', s: 'down', a: 'left', d: 'right'
    };
    if (event.key === 'z' || event.key === 'Z') {
      event.preventDefault();
      undo();
      return;
    }
    const direction = map[event.key];
    if (!direction) return;
    event.preventDefault();
    attemptMove(direction);
  }

  function onControlsClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const button = target.closest('[data-move]');
    if (!(button instanceof HTMLButtonElement)) return;
    if (button.dataset.move) attemptMove(button.dataset.move);
  }

  function onPrev() {
    loadLevel(levelIndex - 1);
  }

  function onReset() {
    loadLevel(levelIndex);
  }

  function onNext() {
    loadLevel(levelIndex + 1);
  }

  prevButton?.addEventListener('click', onPrev);
  resetButton?.addEventListener('click', onReset);
  undoButton?.addEventListener('click', undo);
  nextButton?.addEventListener('click', onNext);
  controlsEl?.addEventListener('click', onControlsClick);
  window.addEventListener('keydown', onKeydown);
  render();

  return {
    destroy() {
      prevButton?.removeEventListener('click', onPrev);
      resetButton?.removeEventListener('click', onReset);
      undoButton?.removeEventListener('click', undo);
      nextButton?.removeEventListener('click', onNext);
      controlsEl?.removeEventListener('click', onControlsClick);
      window.removeEventListener('keydown', onKeydown);
      root.innerHTML = '';
    },
    resize() {}
  };
}
