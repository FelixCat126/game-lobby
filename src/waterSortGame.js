const COLORS = ['rose', 'amber', 'mint', 'sky', 'violet'];
const COLOR_NAMES = {
  rose: '玫红',
  amber: '琥珀',
  mint: '薄荷',
  sky: '天蓝',
  violet: '紫晶'
};

function shuffle(items) {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function createTubes() {
  const units = shuffle(COLORS.flatMap((color) => [color, color, color, color]));
  const tubes = [];
  for (let i = 0; i < 5; i += 1) {
    tubes.push(units.slice(i * 4, (i + 1) * 4));
  }
  tubes.push([]);
  tubes.push([]);
  return tubes;
}

function isUniform(tube) {
  return tube.length > 0 && tube.every((color) => color === tube[0]);
}

function isSolved(tubes) {
  return tubes.every((tube) => tube.length === 0 || (tube.length === 4 && isUniform(tube)));
}

function cloneTubes(tubes) {
  return tubes.map((tube) => [...tube]);
}

function getTopColor(tube) {
  return tube[tube.length - 1] || null;
}

function getMovableCount(tube) {
  if (tube.length === 0) return 0;
  const top = getTopColor(tube);
  let count = 0;
  for (let i = tube.length - 1; i >= 0; i -= 1) {
    if (tube[i] === top) count += 1;
    else break;
  }
  return count;
}

export function createWaterSortGame(root) {
  root.innerHTML = `
    <section class="panel water-sort-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">瓶数</span>
          <strong data-role="tubes">7</strong>
        </div>
        <div class="stat-card">
          <span class="label">操作</span>
          <strong data-role="moves">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="reset" type="button">重新洗牌</button>
      </div>

      <div class="water-sort-board" data-role="board"></div>
      <p class="help">先选一个试管，再选目标试管。只能倒入相同颜色，且目标试管必须有空间。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const movesEl = root.querySelector('[data-role="moves"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const resetButton = root.querySelector('[data-action="reset"]');

  let tubes = createTubes();
  let selected = -1;
  let moves = 0;

  function render() {
    movesEl.textContent = String(moves);
    statusEl.textContent = isSolved(tubes) ? '已完成' : '进行中';
    document.body.dataset.status = isSolved(tubes) ? 'gameover' : 'running';

    boardEl.innerHTML = tubes.map((tube, index) => `
      <button class="tube ${selected === index ? 'selected' : ''}" type="button" data-index="${index}" aria-label="试管 ${index + 1}">
        <span class="tube-inner">
          ${Array.from({ length: 4 }, (_, slot) => {
            const color = tube[slot];
            return `<span class="liquid ${color ? color : 'empty'}" data-color-name="${color ? COLOR_NAMES[color] : ''}"></span>`;
          }).join('')}
        </span>
      </button>
    `).join('');
  }

  function resetGame() {
    tubes = createTubes();
    selected = -1;
    moves = 0;
    render();
  }

  function pour(fromIndex, toIndex) {
    if (fromIndex === toIndex) return false;
    const next = cloneTubes(tubes);
    const from = next[fromIndex];
    const to = next[toIndex];
    if (from.length === 0 || to.length === 4) return false;

    const movingColor = getTopColor(from);
    const targetColor = getTopColor(to);
    if (targetColor && targetColor !== movingColor) return false;

    const movable = getMovableCount(from);
    const space = 4 - to.length;
    const count = Math.min(movable, space);
    for (let i = 0; i < count; i += 1) {
      to.push(from.pop());
    }

    tubes = next;
    moves += 1;
    return true;
  }

  function onBoardClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const tube = target.closest('.tube');
    if (!(tube instanceof HTMLButtonElement)) return;
    const index = Number(tube.dataset.index);
    if (Number.isNaN(index)) return;

    if (selected === index) {
      selected = -1;
      render();
      return;
    }

    if (selected < 0) {
      if (tubes[index].length === 0) return;
      selected = index;
      render();
      return;
    }

    if (!pour(selected, index)) {
      selected = tubes[index].length > 0 ? index : selected;
    } else {
      selected = -1;
    }
    render();
  }

  resetButton?.addEventListener('click', resetGame);
  boardEl?.addEventListener('click', onBoardClick);
  render();

  return {
    destroy() {
      resetButton?.removeEventListener('click', resetGame);
      boardEl?.removeEventListener('click', onBoardClick);
      root.innerHTML = '';
    },
    resize() {}
  };
}
