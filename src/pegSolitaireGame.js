/**
 * 孔明棋（独立钻石棋 Peg Solitaire）
 * - 英式十字棋盘 33 孔，初始只留中心空位。
 * - 棋子沿横竖方向跳过相邻一颗棋子落到空孔，被跳过的棋子移除。
 * - 目标：只剩 1 颗棋子；停在中心为完美通关。无子可跳即失败。
 */

const SIZE = 7;

const isValidCell = (x, y) =>
  x >= 0 && x < SIZE && y >= 0 && y < SIZE && ((x >= 2 && x <= 4) || (y >= 2 && y <= 4));
const CENTER = { x: 3, y: 3 };
const LAYOUT_KEY = 'lobby:peg-layout';

export const PEG_LAYOUTS = [
  { key: 'classic', label: '经典中空', holes: [[3, 3]] },
  // 该开局已由求解器验证可解（中心 + 上方中点两个空孔）
  { key: 'twin', label: '双空开局', holes: [[3, 3], [3, 1]] }
];

export function createPegsForLayout(layout = 'classic') {
  const holes = (PEG_LAYOUTS.find((item) => item.key === layout) ?? PEG_LAYOUTS[0]).holes;
  const grid = [];
  for (let y = 0; y < SIZE; y += 1) {
    const row = [];
    for (let x = 0; x < SIZE; x += 1) {
      row.push(isValidCell(x, y) && !holes.some(([hx, hy]) => hx === x && hy === y));
    }
    grid.push(row);
  }
  return grid;
}

function clonePegs(grid) {
  return grid.map((row) => [...row]);
}

const DIRECTIONS = [
  { dx: 0, dy: -1 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
  { dx: 1, dy: 0 }
];

function jumpsFrom(grid, x, y) {
  if (!grid[y][x]) return [];
  const targets = [];
  DIRECTIONS.forEach(({ dx, dy }) => {
    const mx = x + dx;
    const my = y + dy;
    const tx = x + dx * 2;
    const ty = y + dy * 2;
    if (!isValidCell(tx, ty) || !isValidCell(mx, my)) return;
    if (grid[my][mx] && !grid[ty][tx]) {
      targets.push({ x: tx, y: ty, mid: { x: mx, y: my } });
    }
  });
  return targets;
}

function hasAnyMove(grid) {
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      if (jumpsFrom(grid, x, y).length > 0) return true;
    }
  }
  return false;
}

function countPegs(grid) {
  return grid.flat().filter(Boolean).length;
}

export function createPegSolitaireGame(root) {
  root.innerHTML = `
    <section class="panel peg-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">剩余棋子</span>
          <strong data-role="count">32</strong>
        </div>
        <div class="stat-card">
          <span class="label">已走步数</span>
          <strong data-role="steps">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <div class="difficulty-chips" data-role="layouts" role="radiogroup" aria-label="开局"></div>
        <button data-action="undo" type="button" disabled>悔一步</button>
        <button data-action="restart" type="button">重新开始</button>
      </div>

      <div class="board-area peg-area">
        <div class="peg-board" data-role="board"></div>
      </div>

      <p class="help">点选一颗棋子（绿色圆点为可落点），再点目标空孔完成跳跃；被跳过的棋子会移除。目标：只剩 1 颗，且最好留在中心。</p>

      <div class="klotski-overlay hidden" data-role="overlay">
        <strong data-role="overlay-title">通关！</strong>
        <span data-role="overlay-detail"></span>
        <button type="button" data-action="overlay-reset">再来一局</button>
      </div>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const countEl = root.querySelector('[data-role="count"]');
  const stepsEl = root.querySelector('[data-role="steps"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const undoButton = root.querySelector('[data-action="undo"]');
  const restartButton = root.querySelector('[data-action="restart"]');
  const overlayEl = root.querySelector('[data-role="overlay"]');
  const overlayTitleEl = root.querySelector('[data-role="overlay-title"]');
  const overlayDetailEl = root.querySelector('[data-role="overlay-detail"]');
  const layoutsEl = root.querySelector('[data-role="layouts"]');
  let layout = (() => {
    try {
      const saved = localStorage.getItem(LAYOUT_KEY);
      return PEG_LAYOUTS.some((item) => item.key === saved) ? saved : 'classic';
    } catch {
      return 'classic';
    }
  })();

  let grid = createPegsForLayout(layout);
  let selected = null;
  let targets = [];
  let steps = 0;
  let history = [];
  let finished = false;

  function pushHistory() {
    history.push({ grid: clonePegs(grid), steps });
  }

  function finish(outcome) {
    finished = true;
    const pegs = countPegs(grid);
    if (outcome === 'win') {
      const perfect = grid[CENTER.y][CENTER.x];
      overlayTitleEl.textContent = perfect ? '完美通关！' : '通关！';
      overlayDetailEl.textContent = `剩余 1 颗棋子${perfect ? '，正中靶心！' : ''}，共 ${steps} 步`;
      statusEl.textContent = '通关！';
    } else {
      overlayTitleEl.textContent = '无路可跳';
      overlayDetailEl.textContent = `剩 ${pegs} 颗棋子时被卡住，点「悔一步」或重新开始。`;
      statusEl.textContent = '卡住了';
    }
    overlayEl.classList.remove('hidden');
    document.body.dataset.status = 'gameover';
    render();
  }

  function applyJump(from, target) {
    pushHistory();
    grid[target.y][target.x] = true;
    grid[target.mid.y][target.mid.x] = false;
    grid[from.y][from.x] = false;
    steps += 1;
    selected = null;
    targets = [];
    render();

    const pegs = countPegs(grid);
    if (pegs === 1) {
      finish('win');
      return;
    }
    if (!hasAnyMove(grid)) {
      finish('stuck');
    }
  }

  function render() {
    const cells = [];
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        if (!isValidCell(x, y)) {
          cells.push('<span class="peg-cell void"></span>');
          continue;
        }
        const isTarget = targets.some((t) => t.x === x && t.y === y);
        const isSelected = selected && selected.x === x && selected.y === y;
        cells.push(`
          <button
            type="button"
            class="peg-cell ${grid[y][x] ? 'peg' : 'empty'} ${isSelected ? 'selected' : ''} ${isTarget ? 'target' : ''}"
            data-x="${x}" data-y="${y}"
            aria-label="孔 ${x + 1}-${y + 1}${grid[y][x] ? '（有棋子）' : '（空）'}"
          ></button>
        `);
      }
    }
    boardEl.innerHTML = cells.join('');
    countEl.textContent = String(countPegs(grid));
    stepsEl.textContent = String(steps);
    undoButton.disabled = history.length === 0;
    if (!finished) {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }
  }

  function onBoardClick(event) {
    if (finished) return;
    const cell = event.target.closest('.peg-cell');
    if (!(cell instanceof HTMLButtonElement)) return;
    const x = Number(cell.dataset.x);
    const y = Number(cell.dataset.y);
    if (!isValidCell(x, y)) return;

    const jump = targets.find((t) => t.x === x && t.y === y);
    if (jump && selected) {
      applyJump(selected, jump);
      return;
    }

    if (grid[y][x]) {
      if (selected && selected.x === x && selected.y === y) {
        selected = null;
        targets = [];
      } else {
        selected = { x, y };
        targets = jumpsFrom(grid, x, y);
        if (targets.length === 0) {
          selected = null;
        }
      }
      render();
      return;
    }

    if (selected) {
      selected = null;
      targets = [];
      render();
    }
  }

  function undo() {
    const snapshot = history.pop();
    if (!snapshot) return;
    grid = snapshot.grid;
    steps = snapshot.steps;
    selected = null;
    targets = [];
    finished = false;
    overlayEl.classList.add('hidden');
    render();
  }

  function restart() {
    grid = createPegsForLayout(layout);
    selected = null;
    targets = [];
    steps = 0;
    history = [];
    finished = false;
    overlayEl.classList.add('hidden');
    render();
  }

  function renderLayoutChips() {
    layoutsEl.innerHTML = PEG_LAYOUTS.map((item) => `
      <button type="button" role="radio" aria-checked="${item.key === layout}" class="difficulty-chip ${item.key === layout ? 'active' : ''}" data-layout="${item.key}">${item.label}</button>
    `).join('');
  }

  function onLayoutClick(event) {
    const chip = event.target instanceof Element ? event.target.closest('[data-layout]') : null;
    if (!chip) return;
    const next = chip.dataset.layout;
    if (!PEG_LAYOUTS.some((item) => item.key === next) || next === layout) return;
    layout = next;
    try {
      localStorage.setItem(LAYOUT_KEY, layout);
    } catch {
      /* 忽略 */
    }
    renderLayoutChips();
    restart();
  }

  boardEl.addEventListener('click', onBoardClick);
  layoutsEl.addEventListener('click', onLayoutClick);
  undoButton.addEventListener('click', undo);
  restartButton.addEventListener('click', restart);
  root.querySelector('[data-action="overlay-reset"]')?.addEventListener('click', restart);

  renderLayoutChips();
  render();

  return {
    destroy() {
      boardEl.removeEventListener('click', onBoardClick);
      layoutsEl.removeEventListener('click', onLayoutClick);
      undoButton.removeEventListener('click', undo);
      restartButton.removeEventListener('click', restart);
      root.querySelector('[data-action="overlay-reset"]')?.removeEventListener('click', restart);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return {
        won: finished && countPegs(grid) === 1,
        perfect: finished && countPegs(grid) === 1 && grid[CENTER.y][CENTER.x],
        steps,
        layout
      };
    }
  };
}
