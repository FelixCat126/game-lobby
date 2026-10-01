function shuffle(items) {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function countInversions(tiles) {
  const values = tiles.filter((value) => value !== 0);
  let inversions = 0;
  for (let i = 0; i < values.length; i += 1) {
    for (let j = i + 1; j < values.length; j += 1) {
      if (values[i] > values[j]) {
        inversions += 1;
      }
    }
  }
  return inversions;
}

function isSolvable(tiles) {
  const blankIndex = tiles.indexOf(0);
  const blankRowFromBottom = 4 - Math.floor(blankIndex / 4);
  const inversions = countInversions(tiles);
  if (4 % 2 === 1) {
    return inversions % 2 === 0;
  }
  return (blankRowFromBottom % 2 === 0) !== (inversions % 2 === 0);
}

function isSolved(tiles) {
  return tiles.every((value, index) => value === (index + 1) % 16);
}

function createBoard() {
  let tiles = [];
  do {
    tiles = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0]);
  } while (!isSolvable(tiles) || isSolved(tiles));
  return tiles;
}

function canSwap(blankIndex, tileIndex) {
  const blankRow = Math.floor(blankIndex / 4);
  const blankCol = blankIndex % 4;
  const tileRow = Math.floor(tileIndex / 4);
  const tileCol = tileIndex % 4;
  return Math.abs(blankRow - tileRow) + Math.abs(blankCol - tileCol) === 1;
}

export function createPuzzle15Game(root) {
  root.innerHTML = `
    <section class="panel puzzle15-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">步数</span>
          <strong data-role="moves">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">完成度</span>
          <strong data-role="progress">0/15</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="reset" type="button">重新打乱</button>
      </div>

      <div class="puzzle15-board" data-role="board"></div>

      <p class="help">将数字按 1 到 15 的顺序排好，空格留在右下角即可通关。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const movesEl = root.querySelector('[data-role="moves"]');
  const progressEl = root.querySelector('[data-role="progress"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const resetButton = root.querySelector('[data-action="reset"]');

  let tiles = createBoard();
  let moves = 0;

  function solvedCount() {
    return tiles.filter((value, index) => value !== 0 && value === index + 1).length;
  }

  function render() {
    movesEl.textContent = String(moves);
    progressEl.textContent = `${solvedCount()}/15`;

    if (isSolved(tiles)) {
      statusEl.textContent = '已完成';
      document.body.dataset.status = 'gameover';
    } else {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }

    boardEl.innerHTML = tiles.map((value, index) => `
      <button class="puzzle15-tile ${value === 0 ? 'blank' : ''}" type="button" data-index="${index}">
        ${value === 0 ? '' : value}
      </button>
    `).join('');
  }

  function resetGame() {
    tiles = createBoard();
    moves = 0;
    render();
  }

  function moveTile(index) {
    if (isSolved(tiles)) {
      return;
    }
    const blankIndex = tiles.indexOf(0);
    if (!canSwap(blankIndex, index)) {
      return;
    }
    [tiles[blankIndex], tiles[index]] = [tiles[index], tiles[blankIndex]];
    moves += 1;
    render();
  }

  function onBoardClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    const tile = target.closest('.puzzle15-tile');
    if (!(tile instanceof HTMLButtonElement)) {
      return;
    }
    const index = Number(tile.dataset.index);
    if (!Number.isNaN(index)) {
      moveTile(index);
    }
  }

  function onReset() {
    resetGame();
  }

  boardEl?.addEventListener('click', onBoardClick);
  resetButton?.addEventListener('click', onReset);
  render();

  return {
    destroy() {
      boardEl?.removeEventListener('click', onBoardClick);
      resetButton?.removeEventListener('click', onReset);
      root.innerHTML = '';
    },
    resize() {}
  };
}
