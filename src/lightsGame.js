const GRID_SIZE = 5;

function keyFor(row, col) {
  return `${row}-${col}`;
}

function toggleSet(lit, row, col) {
  const cellKey = keyFor(row, col);
  if (lit.has(cellKey)) lit.delete(cellKey);
  else lit.add(cellKey);
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const nr = row + dr;
    const nc = col + dc;
    if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) continue;
    const k = keyFor(nr, nc);
    if (lit.has(k)) lit.delete(k);
    else lit.add(k);
  }
}

function createGrid() {
  // 从全灭状态随机施加点击生成：保证必然可解
  const lit = new Set();
  const clicks = 3 + Math.floor(Math.random() * 5); // 3~7 次
  for (let i = 0; i < clicks; i += 1) {
    const row = Math.floor(Math.random() * GRID_SIZE);
    const col = Math.floor(Math.random() * GRID_SIZE);
    toggleSet(lit, row, col);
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
    toggleSet(lit, row, col);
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
