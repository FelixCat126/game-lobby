/**
 * 华容道 Klotski（经典「横刀立马」开局）
 * - 4×5 棋盘，把曹操移动到底部中央出口即通关。
 * - 支持点选 + 点空位滑动、拖拽、方向键，带撤销与步数/最佳纪录。
 */

const COLS = 4;
const ROWS = 5;
const BEST_KEY = 'lobby:klotski-best';

const START_PIECES = [
  { id: 'caocao', name: '曹操', x: 1, y: 0, w: 2, h: 2, kind: 'cao' },
  { id: 'guanyu', name: '关羽', x: 1, y: 2, w: 2, h: 1, kind: 'guan' },
  { id: 'zhangfei', name: '张飞', x: 0, y: 0, w: 1, h: 2, kind: 'general' },
  { id: 'zhaoyun', name: '赵云', x: 3, y: 0, w: 1, h: 2, kind: 'general' },
  { id: 'machao', name: '马超', x: 0, y: 3, w: 1, h: 2, kind: 'general' },
  { id: 'huangzhong', name: '黄忠', x: 3, y: 3, w: 1, h: 2, kind: 'general' },
  { id: 'zu1', name: '卒', x: 1, y: 3, w: 1, h: 1, kind: 'soldier' },
  { id: 'zu2', name: '卒', x: 2, y: 3, w: 1, h: 1, kind: 'soldier' },
  { id: 'zu3', name: '卒', x: 1, y: 4, w: 1, h: 1, kind: 'soldier' },
  { id: 'zu4', name: '卒', x: 2, y: 4, w: 1, h: 1, kind: 'soldier' }
];

const mirrorPieces = (source) => source.map((piece) => ({ ...piece, x: COLS - piece.w - piece.x }));

// 另两套开局都能从经典局面合法走到，因此一定可解（反向走回去即可）
const GUANYU_DOWN = START_PIECES.map((piece) => {
  const next = { ...piece };
  // 经典局面先把关羽左移，再让一个卒上移到关羽原位置，必可逆解
  if (next.id === 'guanyu') { next.x = 0; next.y = 2; }
  if (next.id === 'zu2') { next.x = 2; next.y = 2; }
  return next;
});

export const KLOTSKI_LAYOUTS = [
  { key: 'classic', label: '横刀立马', pieces: START_PIECES },
  { key: 'mirror', label: '镜像开局', pieces: mirrorPieces(START_PIECES) },
  { key: 'guanyu-down', label: '关羽让路', pieces: GUANYU_DOWN }
];
const LAYOUT_KEY = 'lobby:klotski-layout';

const STEP_VECTORS = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 }
};

function occupiedCells(pieces, ignoreId = null) {
  const cells = new Set();
  pieces.forEach((piece) => {
    if (piece.id === ignoreId) {
      return;
    }
    for (let dy = 0; dy < piece.h; dy += 1) {
      for (let dx = 0; dx < piece.w; dx += 1) {
        cells.add(`${piece.x + dx},${piece.y + dy}`);
      }
    }
  });
  return cells;
}

function canSlide(pieces, piece, direction) {
  const vector = STEP_VECTORS[direction];
  if (!vector) {
    return false;
  }
  const nextX = piece.x + vector.dx;
  const nextY = piece.y + vector.dy;
  if (nextX < 0 || nextY < 0 || nextX + piece.w > COLS || nextY + piece.h > ROWS) {
    return false;
  }
  const occupied = occupiedCells(pieces, piece.id);
  for (let dy = 0; dy < piece.h; dy += 1) {
    for (let dx = 0; dx < piece.w; dx += 1) {
      if (occupied.has(`${nextX + dx},${nextY + dy}`)) {
        return false;
      }
    }
  }
  return true;
}

function isSolved(pieces) {
  const cao = pieces.find((piece) => piece.id === 'caocao');
  return Boolean(cao && cao.x === 1 && cao.y === 3);
}

export function createKlotskiGame(root) {
  root.innerHTML = `
    <section class="panel klotski-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">步数</span>
          <strong data-role="moves">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">最佳纪录</span>
          <strong data-role="best">—</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <div class="difficulty-chips" data-role="layouts" role="radiogroup" aria-label="开局"></div>
        <button data-action="undo" type="button">悔一步</button>
        <button data-action="reset" type="button">重新开始</button>
      </div>

      <div class="board-area klotski-area">
        <div class="klotski-board" data-role="board">
          <span class="klotski-exit" aria-hidden="true">出口</span>
        </div>
      </div>

      <p class="help">点选武将再点相邻空位即可滑动，也可以直接拖动或使用方向键；把曹操送到底部出口即通关。</p>

      <div class="klotski-overlay hidden" data-role="overlay">
        <strong>曹操逃出华容道！</strong>
        <span data-role="overlay-detail"></span>
        <button type="button" data-action="overlay-reset">再玩一次</button>
      </div>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const movesEl = root.querySelector('[data-role="moves"]');
  const bestEl = root.querySelector('[data-role="best"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const overlayEl = root.querySelector('[data-role="overlay"]');
  const overlayDetailEl = root.querySelector('[data-role="overlay-detail"]');
  const layoutsEl = root.querySelector('[data-role="layouts"]');

  let layout = (() => {
    try {
      const saved = localStorage.getItem(LAYOUT_KEY);
      return KLOTSKI_LAYOUTS.some((item) => item.key === saved) ? saved : 'classic';
    } catch {
      return 'classic';
    }
  })();
  let pieces = [];
  let moves = 0;
  let startedAt = performance.now();
  let selectedId = null;
  let undoStack = [];
  let solved = false;

  let best = (() => {
    try {
      const saved = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
      return saved && typeof saved === 'object' ? saved : {};
    } catch {
      return {};
    }
  })();
  // 旧版只有一个数字纪录，归入经典布局
  if (typeof best !== 'object' || best === null) best = {};
  try {
    const legacy = Number(localStorage.getItem(BEST_KEY));
    if (Number.isFinite(legacy) && legacy > 0 && !best.classic) best.classic = legacy;
  } catch {
    /* 忽略 */
  }

  function clonePieces(source) {
    return source.map((piece) => ({ ...piece }));
  }

  function renderLayoutChips() {
    layoutsEl.innerHTML = KLOTSKI_LAYOUTS.map((item) => `
      <button type="button" role="radio" aria-checked="${item.key === layout}" class="difficulty-chip ${item.key === layout ? 'active' : ''}" data-layout="${item.key}">${item.label}</button>
    `).join('');
  }

  function resetGame() {
    pieces = clonePieces(KLOTSKI_LAYOUTS.find((item) => item.key === layout).pieces);
    moves = 0;
    startedAt = performance.now();
    selectedId = null;
    undoStack = [];
    solved = false;
    overlayEl.classList.add('hidden');
    statusEl.textContent = '进行中';
    document.body.dataset.status = 'running';
    render();
  }

  function pushUndo() {
    undoStack.push({
      pieces: clonePieces(pieces),
      moves
    });
    if (undoStack.length > 500) {
      undoStack.shift();
    }
  }

  function undo() {
    if (solved) {
      solved = false;
      overlayEl.classList.add('hidden');
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }
    const snapshot = undoStack.pop();
    if (!snapshot) {
      return;
    }
    pieces = snapshot.pieces;
    moves = snapshot.moves;
    selectedId = null;
    render();
  }

  function slide(pieceId, direction) {
    if (solved) {
      return false;
    }
    const piece = pieces.find((entry) => entry.id === pieceId);
    if (!piece || !canSlide(pieces, piece, direction)) {
      return false;
    }
    pushUndo();
    const vector = STEP_VECTORS[direction];
    piece.x += vector.dx;
    piece.y += vector.dy;
    moves += 1;
    render();

    if (isSolved(pieces)) {
      solved = true;
      finish();
    }
    return true;
  }

  function finish() {
    statusEl.textContent = '通关！';
    document.body.dataset.status = 'gameover';
    if (!best[layout] || moves < best[layout]) {
      best[layout] = moves;
      try {
        localStorage.setItem(BEST_KEY, JSON.stringify(best));
      } catch {
        /* 忽略 */
      }
    }
    overlayDetailEl.textContent = `共用 ${moves} 步` + (best[layout] === moves ? '，刷新本布局最佳纪录！' : '');
    overlayEl.classList.remove('hidden');
  }

  function render() {
    const existing = new Map();
    boardEl.querySelectorAll('.klotski-piece').forEach((el) => {
      existing.set(el.dataset.pieceId, el);
    });

    pieces.forEach((piece) => {
      let el = existing.get(piece.id);
      if (!el) {
        el = document.createElement('button');
        el.type = 'button';
        el.className = `klotski-piece kind-${piece.kind}`;
        el.dataset.pieceId = piece.id;
        el.innerHTML = `<span>${piece.name}</span>`;
        boardEl.appendChild(el);
      } else {
        existing.delete(piece.id);
      }
      el.style.setProperty('--x', String(piece.x));
      el.style.setProperty('--y', String(piece.y));
      el.style.setProperty('--w', String(piece.w));
      el.style.setProperty('--h', String(piece.h));
      el.classList.toggle('selected', selectedId === piece.id);
      el.classList.toggle('selected-animatable', true);
    });

    existing.forEach((el) => el.remove());

    movesEl.textContent = String(moves);
    bestEl.textContent = best[layout] ? String(best[layout]) : '—';
    if (undoButton) {
      undoButton.disabled = undoStack.length === 0;
    }
  }

  function onBoardClick(event) {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    const target = event.target instanceof HTMLElement ? event.target : null;
    const pieceEl = target?.closest('.klotski-piece');
    if (!(pieceEl instanceof HTMLElement)) {
      // 点到空位：若已有选中武将，尝试朝空位方向滑动
      if (selectedId && target) {
        const cell = target.closest('.klotski-cell-hit');
        if (cell instanceof HTMLElement) {
          trySlideTowardCell(Number(cell.dataset.x), Number(cell.dataset.y));
        }
      }
      return;
    }

    const pieceId = pieceEl.dataset.pieceId;
    if (selectedId === pieceId) {
      selectedId = null;
    } else {
      selectedId = pieceId;
    }
    render();
  }

  function trySlideTowardCell(cellX, cellY) {
    const piece = pieces.find((entry) => entry.id === selectedId);
    if (!piece) {
      return;
    }
    const distanceTo = (candidate) =>
      Math.abs(cellX - (candidate.x + (candidate.w - 1) / 2))
      + Math.abs(cellY - (candidate.y + (candidate.h - 1) / 2));

    let bestDirection = null;
    let bestDistance = distanceTo(piece);
    Object.keys(STEP_VECTORS).forEach((direction) => {
      if (!canSlide(pieces, piece, direction)) {
        return;
      }
      const vector = STEP_VECTORS[direction];
      const simulated = { ...piece, x: piece.x + vector.dx, y: piece.y + vector.dy };
      const nextDistance = distanceTo(simulated);
      if (nextDistance < bestDistance) {
        bestDistance = nextDistance;
        bestDirection = direction;
      }
    });

    if (bestDirection && slide(selectedId, bestDirection)) {
      selectedId = null;
      render();
    }
  }

  function onKeydown(event) {
    const direction = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[event.key];
    if (!direction) {
      return;
    }
    event.preventDefault();

    if (selectedId && slide(selectedId, direction)) {
      selectedId = null;
      render();
      return;
    }

    // 未选中：若只有一个武将能朝该方向滑动，则移动它
    const movable = pieces.filter((piece) => canSlide(pieces, piece, direction));
    if (movable.length === 1) {
      slide(movable[0].id, direction);
    }
  }

  // 拖拽：按下记录起点，移动超过阈值后朝主方向滑动一格
  let dragStart = null;
  let suppressClick = false;
  function onPointerDown(event) {
    const pieceEl = event.target instanceof HTMLElement ? event.target.closest('.klotski-piece') : null;
    if (!(pieceEl instanceof HTMLElement)) {
      return;
    }
    dragStart = {
      id: pieceEl.dataset.pieceId,
      x: event.clientX,
      y: event.clientY,
      done: false
    };
  }

  function onPointerMove(event) {
    if (!dragStart || dragStart.done) {
      return;
    }
    const dx = event.clientX - dragStart.x;
    const dy = event.clientY - dragStart.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) {
      return;
    }
    const direction = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    dragStart.done = true;
    if (slide(dragStart.id, direction)) {
      suppressClick = true;
    }
  }

  function onPointerUp() {
    dragStart = null;
  }

  const undoButton = root.querySelector('[data-action="undo"]');
  const resetButton = root.querySelector('[data-action="reset"]');
  const overlayResetButton = root.querySelector('[data-action="overlay-reset"]');
  // 空位点击热区（覆盖整个棋盘，命中空白时用于“选中后点空位滑动”）
  const hitLayer = document.createElement('div');
  hitLayer.className = 'klotski-cells';
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      const cell = document.createElement('span');
      cell.className = 'klotski-cell-hit';
      cell.dataset.x = String(x);
      cell.dataset.y = String(y);
      hitLayer.appendChild(cell);
    }
  }
  boardEl.insertBefore(hitLayer, boardEl.firstChild);

  function onLayoutClick(event) {
    const chip = event.target instanceof Element ? event.target.closest('[data-layout]') : null;
    if (!chip) return;
    const next = chip.dataset.layout;
    if (!KLOTSKI_LAYOUTS.some((item) => item.key === next) || next === layout) return;
    layout = next;
    try {
      localStorage.setItem(LAYOUT_KEY, layout);
    } catch {
      /* 忽略 */
    }
    renderLayoutChips();
    resetGame();
  }

  boardEl.addEventListener('click', onBoardClick);
  layoutsEl.addEventListener('click', onLayoutClick);
  boardEl.addEventListener('pointerdown', onPointerDown);
  boardEl.addEventListener('pointermove', onPointerMove);
  boardEl.addEventListener('pointerup', onPointerUp);
  boardEl.addEventListener('pointercancel', onPointerUp);
  document.addEventListener('keydown', onKeydown);
  undoButton?.addEventListener('click', undo);
  resetButton?.addEventListener('click', resetGame);
  overlayResetButton?.addEventListener('click', resetGame);

  renderLayoutChips();
  resetGame();

  return {
    destroy() {
      document.removeEventListener('keydown', onKeydown);
      boardEl.removeEventListener('click', onBoardClick);
      layoutsEl.removeEventListener('click', onLayoutClick);
      boardEl.removeEventListener('pointerdown', onPointerDown);
      boardEl.removeEventListener('pointermove', onPointerMove);
      boardEl.removeEventListener('pointerup', onPointerUp);
      boardEl.removeEventListener('pointercancel', onPointerUp);
      undoButton?.removeEventListener('click', undo);
      resetButton?.removeEventListener('click', resetGame);
      overlayResetButton?.removeEventListener('click', resetGame);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return { won: solved, timeMs: solved ? performance.now() - startedAt : 0, layout };
    }
  };
}
