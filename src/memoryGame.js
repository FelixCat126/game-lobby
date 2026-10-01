const CARD_SET = [
  { symbol: '✦', tone: 'aurora' },
  { symbol: '◈', tone: 'ember' },
  { symbol: '✺', tone: 'tidal' },
  { symbol: '⬢', tone: 'violet' },
  { symbol: '✧', tone: 'aurora' },
  { symbol: '❂', tone: 'ember' },
  { symbol: '✢', tone: 'tidal' },
  { symbol: '⬡', tone: 'violet' },
  { symbol: '✥', tone: 'aurora' },
  { symbol: '❉', tone: 'ember' }
];

function shuffle(items) {
  const next = [...items];

  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }

  return next;
}

export function createMemoryGame(root) {
  root.innerHTML = `
    <section class="panel memory-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">步数</span>
          <strong data-role="moves">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">配对</span>
          <strong data-role="pairs">0/4</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="reset" type="button">重新洗牌</button>
      </div>

      <div class="memory-board" data-role="board"></div>

      <p class="help">翻开两张相同纹章即可消除，尽量用更少步数完成。</p>
    </section>
  `;

  const board = root.querySelector('[data-role="board"]');
  const movesEl = root.querySelector('[data-role="moves"]');
  const pairsEl = root.querySelector('[data-role="pairs"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const resetButton = root.querySelector('[data-action="reset"]');

  let cards = [];
  let openIndexes = [];
  let matchedPairs = 0;
  let moves = 0;
  let lockBoard = false;
  let mismatchTimer = null;

  function syncStatus() {
    movesEl.textContent = String(moves);
    pairsEl.textContent = `${matchedPairs}/${CARD_SET.length}`;

    if (matchedPairs === CARD_SET.length) {
      statusEl.textContent = '已完成';
      document.body.dataset.status = 'gameover';
    } else {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }
  }

  function renderBoard() {
    if (!board) {
      return;
    }

    board.innerHTML = '';
    const fragment = document.createDocumentFragment();

    cards.forEach((card, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'memory-card';
      button.dataset.index = String(index);
      button.dataset.tone = card.tone;

      if (card.matched) {
        button.classList.add('matched');
      }

      if (card.revealed || card.matched) {
        button.classList.add('revealed');
      }

      button.innerHTML = `
        <span class="memory-card-face memory-card-front">?</span>
        <span class="memory-card-face memory-card-back">${card.symbol}</span>
      `;

      fragment.appendChild(button);
    });

    board.appendChild(fragment);
  }

  function resetGame() {
    if (mismatchTimer) {
      clearTimeout(mismatchTimer);
      mismatchTimer = null;
    }

    cards = shuffle(CARD_SET.flatMap((card) => [card, card])).map((card) => ({
      symbol: card.symbol,
      tone: card.tone,
      revealed: false,
      matched: false
    }));
    openIndexes = [];
    matchedPairs = 0;
    moves = 0;
    lockBoard = false;
    syncStatus();
    renderBoard();
  }

  function closeOpenCards() {
    openIndexes.forEach((index) => {
      cards[index].revealed = false;
    });
    openIndexes = [];
    lockBoard = false;
    renderBoard();
  }

  function onCardPick(index) {
    if (lockBoard || cards[index].matched || cards[index].revealed) {
      return;
    }

    cards[index].revealed = true;
    openIndexes.push(index);
    renderBoard();

    if (openIndexes.length < 2) {
      return;
    }

    moves += 1;
    const [firstIndex, secondIndex] = openIndexes;
    const first = cards[firstIndex];
    const second = cards[secondIndex];

    if (first.symbol === second.symbol) {
      first.matched = true;
      second.matched = true;
      openIndexes = [];
      matchedPairs += 1;
      syncStatus();
      renderBoard();
      return;
    }

    lockBoard = true;
    syncStatus();
    mismatchTimer = setTimeout(() => {
      mismatchTimer = null;
      closeOpenCards();
    }, 650);
  }

  function onBoardClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    const card = target.closest('.memory-card');
    if (!(card instanceof HTMLButtonElement)) {
      return;
    }

    const index = Number(card.dataset.index);
    if (Number.isNaN(index)) {
      return;
    }

    onCardPick(index);
  }

  function onReset() {
    resetGame();
  }

  board?.addEventListener('click', onBoardClick);
  resetButton?.addEventListener('click', onReset);

  resetGame();

  return {
    destroy() {
      if (mismatchTimer) {
        clearTimeout(mismatchTimer);
      }

      board?.removeEventListener('click', onBoardClick);
      resetButton?.removeEventListener('click', onReset);
      root.innerHTML = '';
    },
    resize() {}
  };
}
