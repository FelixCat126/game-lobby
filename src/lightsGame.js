const GRID_SIZE = 5;

function keyFor(row, col) {
  return `${row}-${col}`;
}

function createGrid() {
  const lit = new Set();

  for (let row = 0; row < GRID_SIZE; row += 1) {
    for (let col = 0; col < GRID_SIZE; col += 1) {
      if (Math.random() > 0.5) {
        lit.add(keyFor(row, col));
      }
    }
  }

  if (lit.size === 0) {
    lit.add(keyFor(2, 2));
  }

  return lit;
}

export function createLightsGame(root) {
  root.innerHTML = `
    <section class="panel lights-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">点击</span>
          <strong data-role="moves">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">亮灯</span>
          <strong data-role="lit">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="reset" type="button">新棋盘</button>
      </div>

      <div class="lights-wrap">
        <div class="lights-grid" data-role="grid"></div>
      </div>

      <p class="help">点击任意光点，会同时切换自己和上下左右。把全盘熄灭即可过关。</p>
    </section>
  `;

  const grid = root.querySelector('[data-role="grid"]');
  const movesEl = root.querySelector('[data-role="moves"]');
  const litEl = root.querySelector('[data-role="lit"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const resetButton = root.querySelector('[data-action="reset"]');

  let lit = createGrid();
  let moves = 0;

  function isLit(row, col) {
    return lit.has(keyFor(row, col));
  }

  function toggle(row, col) {
    if (row < 0 || row >= GRID_SIZE || col < 0 || col >= GRID_SIZE) {
      return;
    }

    const key = keyFor(row, col);
    if (lit.has(key)) {
      lit.delete(key);
    } else {
      lit.add(key);
    }
  }

  function syncStatus() {
    movesEl.textContent = String(moves);
    litEl.textContent = String(lit.size);

    if (lit.size === 0) {
      statusEl.textContent = '已完成';
      document.body.dataset.status = 'gameover';
    } else {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }
  }

  function renderGrid() {
    if (!grid) {
      return;
    }

    grid.innerHTML = '';
    const fragment = document.createDocumentFragment();

    for (let row = 0; row < GRID_SIZE; row += 1) {
      for (let col = 0; col < GRID_SIZE; col += 1) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'light-tile';
        button.dataset.row = String(row);
        button.dataset.col = String(col);

        if (isLit(row, col)) {
          button.classList.add('lit');
        }

        fragment.appendChild(button);
      }
    }

    grid.appendChild(fragment);
  }

  function resetGame() {
    lit = createGrid();
    moves = 0;
    syncStatus();
    renderGrid();
  }

  function onGridClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    const tile = target.closest('.light-tile');
    if (!(tile instanceof HTMLButtonElement)) {
      return;
    }

    const row = Number(tile.dataset.row);
    const col = Number(tile.dataset.col);

    if (Number.isNaN(row) || Number.isNaN(col) || lit.size === 0) {
      return;
    }

    moves += 1;
    toggle(row, col);
    toggle(row - 1, col);
    toggle(row + 1, col);
    toggle(row, col - 1);
    toggle(row, col + 1);
    syncStatus();
    renderGrid();
  }

  function onReset() {
    resetGame();
  }

  grid?.addEventListener('click', onGridClick);
  resetButton?.addEventListener('click', onReset);

  resetGame();

  return {
    destroy() {
      grid?.removeEventListener('click', onGridClick);
      resetButton?.removeEventListener('click', onReset);
      root.innerHTML = '';
    },
    resize() {}
  };
}
