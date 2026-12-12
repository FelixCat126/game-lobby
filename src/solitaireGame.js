const SUITS = [
  { key: 'S', symbol: '♠', red: false },
  { key: 'H', symbol: '♥', red: true },
  { key: 'D', symbol: '♦', red: true },
  { key: 'C', symbol: '♣', red: false }
];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function shuffle(deck) {
  const next = [...deck];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function createDeck() {
  return shuffle(SUITS.flatMap((suit) => RANKS.map((rank) => ({ suit, rank, faceUp: false }))));
}

function rankValue(rank) {
  if (rank === 'A') return 1;
  if (rank === 'J') return 11;
  if (rank === 'Q') return 12;
  if (rank === 'K') return 13;
  return Number(rank);
}

function renderCard(card, selectable = false) {
  if (!card) {
    return '<div class="blackjack-card card-back placeholder-card"></div>';
  }
  if (!card.faceUp) {
    return '<div class="blackjack-card card-back"></div>';
  }
  return `
    <div class="blackjack-card ${card.suit.red ? 'red' : ''} ${selectable ? 'selected-card' : ''}">
      <div class="blackjack-card-corner">
        <span class="blackjack-card-rank">${card.rank}</span>
        <span class="blackjack-card-suit">${card.suit.symbol}</span>
      </div>
      <div class="blackjack-card-face">
        <span class="blackjack-card-face-rank">${card.rank}</span>
        <span class="blackjack-card-face-suit">${card.suit.symbol}</span>
      </div>
      <div class="blackjack-card-corner bottom">
        <span class="blackjack-card-rank">${card.rank}</span>
        <span class="blackjack-card-suit">${card.suit.symbol}</span>
      </div>
    </div>
  `;
}

function oppositeColor(a, b) {
  return a.suit.red !== b.suit.red;
}

export function createSolitaireGame(root) {
  root.innerHTML = `
    <section class="panel solitaire-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">库存</span>
          <strong data-role="stock">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">基础堆</span>
          <strong data-role="foundation">0/52</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="undo" type="button">↶ 撤销</button>
        <button data-action="reset" type="button">重新发牌</button>
      </div>

      <div class="solitaire-top">
        <button class="solitaire-stock" data-action="draw" type="button">抽牌</button>
        <div class="solitaire-waste" data-role="waste"></div>
        <div class="solitaire-foundations" data-role="foundations"></div>
      </div>

      <div class="solitaire-tableau" data-role="tableau"></div>

      <p class="help">点击抽牌区翻牌；双击可自动送基础堆；支持从中间任意合法牌组拖拽，非法落点会自动回弹。「撤销」可回退上一步（Ctrl/⌘+Z）。</p>
    </section>
  `;

  const stockEl = root.querySelector('[data-role="stock"]');
  const foundationEl = root.querySelector('[data-role="foundation"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const wasteEl = root.querySelector('[data-role="waste"]');
  const foundationsEl = root.querySelector('[data-role="foundations"]');
  const tableauEl = root.querySelector('[data-role="tableau"]');
  const drawButton = root.querySelector('[data-action="draw"]');
  const resetButton = root.querySelector('[data-action="reset"]');
  const undoButton = root.querySelector('[data-action="undo"]');

  let stock = [];
  let waste = [];
  let foundations = [[], [], [], []];
  let tableau = [];
  let selected = null;
  let dragSource = null;
  let activeDropTarget = null;
  const history = []; // 撤销栈：每次改变牌局前存一份快照
  const cloneCards = (cards) => cards.map((card) => ({ ...card }));

  function snapshot() {
    history.push({
      stock: cloneCards(stock),
      waste: cloneCards(waste),
      foundations: foundations.map(cloneCards),
      tableau: tableau.map(cloneCards)
    });
    if (history.length > 200) history.shift();
  }

  function undo() {
    const prev = history.pop();
    if (!prev) return;
    stock = prev.stock;
    waste = prev.waste;
    foundations = prev.foundations;
    tableau = prev.tableau;
    selected = null;
    dragSource = null;
    render();
  }

  function syncStatus() {
    stockEl.textContent = String(stock.length);
    foundationEl.textContent = `${foundations.reduce((sum, pile) => sum + pile.length, 0)}/52`;
    if (foundations.every((pile) => pile.length === 13)) {
      statusEl.textContent = '已完成';
      document.body.dataset.status = 'gameover';
    } else {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }
  }

  function revealTop(column) {
    const top = column[column.length - 1];
    if (top) {
      top.faceUp = true;
    }
  }

  function resetGame() {
    const deck = createDeck();
    tableau = [];
    for (let col = 0; col < 7; col += 1) {
      const column = [];
      for (let row = 0; row <= col; row += 1) {
        const card = deck.pop();
        if (row === col) {
          card.faceUp = true;
        }
        column.push(card);
      }
      tableau.push(column);
    }
    stock = deck;
    waste = [];
    foundations = [[], [], [], []];
    selected = null;
    history.length = 0;
    render();
  }

  function canPlaceOnFoundation(card, foundationIndex) {
    const pile = foundations[foundationIndex];
    if (pile.length === 0) {
      return card.rank === 'A';
    }
    const top = pile[pile.length - 1];
    return top.suit.key === card.suit.key && rankValue(card.rank) === rankValue(top.rank) + 1;
  }

  function canPlaceOnTableau(card, columnIndex) {
    const column = tableau[columnIndex];
    if (column.length === 0) {
      return card.rank === 'K';
    }
    const top = column[column.length - 1];
    return top.faceUp && oppositeColor(card, top) && rankValue(card.rank) === rankValue(top.rank) - 1;
  }

  function isMovableRun(col, index) {
    const column = tableau[col];
    if (!column[index]?.faceUp) {
      return false;
    }

    for (let i = index; i < column.length - 1; i += 1) {
      const current = column[i];
      const next = column[i + 1];
      if (!current.faceUp || !next.faceUp) {
        return false;
      }
      if (!oppositeColor(current, next)) {
        return false;
      }
      if (rankValue(current.rank) !== rankValue(next.rank) + 1) {
        return false;
      }
    }

    return true;
  }

  function render() {
    wasteEl.innerHTML = waste.length
      ? `<button class="solitaire-waste-card" type="button" data-draggable-waste="true" draggable="true">${renderCard(waste[waste.length - 1], selected?.type === 'waste')}</button>`
      : renderCard(null);

    foundationsEl.innerHTML = foundations.map((pile, index) => `
      <button class="solitaire-foundation" type="button" data-foundation="${index}">
        ${pile.length ? renderCard(pile[pile.length - 1]) : '<div class="blackjack-card placeholder-card"></div>'}
      </button>
    `).join('');

    tableauEl.innerHTML = tableau.map((column, colIndex) => `
      <div class="solitaire-column">
        <button class="solitaire-column-hit" type="button" data-column="${colIndex}">
          ${column.map((card, index) => `
            <span
              class="solitaire-card-wrap ${isMovableRun(colIndex, index) ? 'movable' : ''}"
              data-col="${colIndex}"
              data-index="${index}"
              ${isMovableRun(colIndex, index) ? 'draggable="true"' : ''}
            >
              ${renderCard(card, selected?.type === 'tableau' && selected.col === colIndex && selected.index === index)}
            </span>
          `).join('')}
        </button>
      </div>
    `).join('');

    syncStatus();
  }

  function clearDropHighlight() {
    if (!activeDropTarget) {
      return;
    }
    activeDropTarget.classList.remove('drag-target');
    activeDropTarget = null;
  }

  function setDropHighlight(element) {
    if (activeDropTarget === element) {
      return;
    }
    clearDropHighlight();
    if (element) {
      element.classList.add('drag-target');
      activeDropTarget = element;
    }
  }

  function drawFromStock() {
    snapshot();
    if (stock.length === 0) {
      stock = waste.reverse().map((card) => ({ ...card, faceUp: false }));
      waste = [];
    } else {
      const card = stock.pop();
      card.faceUp = true;
      waste.push(card);
    }
    selected = null;
    render();
  }

  function firstFoundationIndex(card) {
    for (let i = 0; i < foundations.length; i += 1) {
      if (canPlaceOnFoundation(card, i)) {
        return i;
      }
    }
    return -1;
  }

  function selectWaste() {
    if (waste.length === 0) return;
    if (selected?.type === 'waste') {
      selected = null;
    } else {
      selected = { type: 'waste' };
    }
    render();
  }

  function selectTableau(col, index) {
    const card = tableau[col][index];
    if (!card?.faceUp || !isMovableRun(col, index)) {
      return;
    }
    if (selected?.type === 'tableau' && selected.col === col && selected.index === index) {
      selected = null;
    } else {
      selected = { type: 'tableau', col, index };
    }
    render();
  }

  function selectedCard() {
    if (!selected) return null;
    if (selected.type === 'waste') {
      return waste[waste.length - 1];
    }
    return tableau[selected.col][selected.index];
  }

  function moveSelectedToFoundation(index) {
    const card = selectedCard();
    if (
      !card ||
      !canPlaceOnFoundation(card, index) ||
      (selected.type === 'tableau' && selected.index !== tableau[selected.col].length - 1)
    ) {
      return;
    }
    snapshot();
    if (selected.type === 'waste') {
      waste.pop();
    } else {
      tableau[selected.col].pop();
      revealTop(tableau[selected.col]);
    }
    foundations[index].push(card);
    selected = null;
    render();
  }

  function moveSelectedToColumn(col) {
    const card = selectedCard();
    if (!card || !canPlaceOnTableau(card, col)) {
      return;
    }
    if (selected.type === 'tableau' && selected.col === col) {
      return;
    }

    snapshot();
    let movingCards = [];
    if (selected.type === 'waste') {
      movingCards = [waste[waste.length - 1]];
      waste.pop();
    } else {
      movingCards = tableau[selected.col].splice(selected.index);
      revealTop(tableau[selected.col]);
    }
    tableau[col].push(...movingCards);
    selected = null;
    render();
  }

  function autoMoveSelectedToFoundation() {
    const card = selectedCard();
    if (!card) {
      return;
    }
    const foundationIndex = firstFoundationIndex(card);
    if (foundationIndex >= 0) {
      moveSelectedToFoundation(foundationIndex);
    }
  }

  function tryAutoMoveCardToFoundation(source) {
    if (source.type === 'waste') {
      const card = waste[waste.length - 1];
      if (!card) {
        return;
      }
      const foundationIndex = firstFoundationIndex(card);
      if (foundationIndex >= 0) {
        selected = { type: 'waste' };
        moveSelectedToFoundation(foundationIndex);
      }
      return;
    }

    const column = tableau[source.col];
    const card = column[source.index];
    if (!card?.faceUp || source.index !== column.length - 1) {
      return;
    }

    const foundationIndex = firstFoundationIndex(card);
    if (foundationIndex >= 0) {
      selected = { type: 'tableau', col: source.col, index: source.index };
      moveSelectedToFoundation(foundationIndex);
    }
  }

  function onClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    if (event.detail >= 2) {
      const wasteCard = target.closest('.solitaire-waste-card');
      if (wasteCard instanceof HTMLButtonElement) {
        tryAutoMoveCardToFoundation({ type: 'waste' });
        return;
      }

      const doubleCardNode = target.closest('.solitaire-card-wrap');
      if (doubleCardNode instanceof HTMLElement) {
        const col = Number(doubleCardNode.dataset.col);
        const index = Number(doubleCardNode.dataset.index);
        if (!Number.isNaN(col) && !Number.isNaN(index) && tableau[col][index]?.faceUp) {
          tryAutoMoveCardToFoundation({ type: 'tableau', col, index });
          return;
        }
      }
    }

    const wasteNode = target.closest('.solitaire-waste');
    if (wasteNode) {
      selectWaste();
      return;
    }

    const foundationNode = target.closest('.solitaire-foundation');
    if (foundationNode instanceof HTMLButtonElement) {
      const index = Number(foundationNode.dataset.foundation);
      if (!Number.isNaN(index)) {
        moveSelectedToFoundation(index);
      }
      return;
    }

    const cardNode = target.closest('.solitaire-card-wrap');
    if (cardNode instanceof HTMLElement) {
      const col = Number(cardNode.dataset.col);
      const index = Number(cardNode.dataset.index);
      if (!Number.isNaN(col) && !Number.isNaN(index)) {
        const isTopCard = index === tableau[col].length - 1;
        const canSwitchSelection = Boolean(tableau[col][index]?.faceUp) && isMovableRun(col, index);

        if (selected) {
          if (selected.type === 'tableau' && selected.col === col && selected.index === index) {
            selected = null;
            render();
            return;
          }

          if (
            isTopCard &&
            !(selected.type === 'tableau' && selected.col === col) &&
            canPlaceOnTableau(selectedCard(), col)
          ) {
            moveSelectedToColumn(col);
            return;
          }

          if (canSwitchSelection) {
            selectTableau(col, index);
          }
        } else {
          selectTableau(col, index);
        }
      }
      return;
    }

    const columnNode = target.closest('.solitaire-column-hit');
    if (columnNode instanceof HTMLButtonElement && selected) {
      const col = Number(columnNode.dataset.column);
      if (!Number.isNaN(col)) {
        moveSelectedToColumn(col);
      }
    }
  }

  function onDragStart(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !(event.dataTransfer instanceof DataTransfer)) {
      return;
    }

    const wasteCard = target.closest('[data-draggable-waste="true"]');
    if (wasteCard instanceof HTMLElement && waste.length > 0) {
      dragSource = { type: 'waste' };
      selected = { type: 'waste' };
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', 'waste');
      return;
    }

    const cardNode = target.closest('.solitaire-card-wrap');
    if (!(cardNode instanceof HTMLElement)) {
      return;
    }

    const col = Number(cardNode.dataset.col);
    const index = Number(cardNode.dataset.index);
    if (Number.isNaN(col) || Number.isNaN(index) || !isMovableRun(col, index)) {
      event.preventDefault();
      return;
    }

    dragSource = { type: 'tableau', col, index };
    selected = { type: 'tableau', col, index };
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', `${col}:${index}`);
  }

  function onDragOver(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !dragSource) {
      return;
    }

    const foundationNode = target.closest('.solitaire-foundation');
    if (foundationNode instanceof HTMLButtonElement) {
      const foundationIndex = Number(foundationNode.dataset.foundation);
      const card = selectedCard();
      if (!Number.isNaN(foundationIndex) && card && canPlaceOnFoundation(card, foundationIndex)) {
        event.preventDefault();
        setDropHighlight(foundationNode);
      } else {
        clearDropHighlight();
      }
      return;
    }

    const columnNode = target.closest('.solitaire-column-hit');
    if (columnNode instanceof HTMLButtonElement) {
      const col = Number(columnNode.dataset.column);
      const card = selectedCard();
      if (!Number.isNaN(col) && card && canPlaceOnTableau(card, col)) {
        event.preventDefault();
        setDropHighlight(columnNode);
      } else {
        clearDropHighlight();
      }
      return;
    }

    clearDropHighlight();
  }

  function onDrop(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !dragSource) {
      return;
    }

    const foundationNode = target.closest('.solitaire-foundation');
    if (foundationNode instanceof HTMLButtonElement) {
      const foundationIndex = Number(foundationNode.dataset.foundation);
      if (!Number.isNaN(foundationIndex)) {
        event.preventDefault();
        moveSelectedToFoundation(foundationIndex);
      }
      clearDropHighlight();
      dragSource = null;
      return;
    }

    const columnNode = target.closest('.solitaire-column-hit');
    if (columnNode instanceof HTMLButtonElement) {
      const col = Number(columnNode.dataset.column);
      if (!Number.isNaN(col)) {
        event.preventDefault();
        moveSelectedToColumn(col);
      }
      clearDropHighlight();
      dragSource = null;
      return;
    }

    clearDropHighlight();
    dragSource = null;
  }

  function onDragEnd() {
    clearDropHighlight();
    dragSource = null;
    selected = null;
    render();
  }

  function onDraw() {
    drawFromStock();
  }

  function onReset() {
    resetGame();
  }

  function onUndo() {
    undo();
  }

  function onKeyDown(event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      undo();
    }
  }

  root.addEventListener('click', onClick);
  root.addEventListener('dragstart', onDragStart);
  root.addEventListener('dragover', onDragOver);
  root.addEventListener('drop', onDrop);
  root.addEventListener('dragend', onDragEnd);
  drawButton?.addEventListener('click', onDraw);
  resetButton?.addEventListener('click', onReset);
  undoButton?.addEventListener('click', onUndo);
  document.addEventListener('keydown', onKeyDown);
  resetGame();

  return {
    destroy() {
      root.removeEventListener('click', onClick);
      root.removeEventListener('dragstart', onDragStart);
      root.removeEventListener('dragover', onDragOver);
      root.removeEventListener('drop', onDrop);
      root.removeEventListener('dragend', onDragEnd);
      drawButton?.removeEventListener('click', onDraw);
      resetButton?.removeEventListener('click', onReset);
      undoButton?.removeEventListener('click', onUndo);
      document.removeEventListener('keydown', onKeyDown);
      root.innerHTML = '';
    },
    resize() {}
  };
}
