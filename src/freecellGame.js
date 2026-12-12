/**
 * 空当接龙（FreeCell）
 * - 52 张牌，4 个初始花色堆（每堆 7 张，4 个花色）+ 4 个回收堆（空位）。
 * - 4 个花色堆从 A 开始同花色升序堆叠（A→K）。
 * - 移动规则：单个牌 → 大 1 小 1 不同色（典型纸牌接龙规则）。
 * - 自由堆：每堆最多 1 张（接龙起点）；回收堆：可放任意单张。
 * - 终极目标：把 4 个花色堆都堆到 K 即获胜；用 undo 跟一手。
 */

const SUITS = [
  { key: 'S', symbol: '♠', red: false, order: 0 },
  { key: 'H', symbol: '♥', red: true, order: 1 },
  { key: 'D', symbol: '♦', red: true, order: 2 },
  { key: 'C', symbol: '♣', red: false, order: 3 }
];

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function buildDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (let i = 0; i < RANKS.length; i += 1) {
      deck.push({ suit: suit.key, rank: RANKS[i], rankValue: i + 1, red: suit.red, id: `${suit.key}-${RANKS[i]}` });
    }
  }
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function cardHTML(card) {
  if (!card) {
    return '<div class="fc-cell placeholder"></div>';
  }
  return `
    <div class="fc-card ${card.red ? 'red' : ''}" data-card-id="${card.id}" data-suit="${card.suit}" data-rank="${card.rank}">
      <span class="fc-rank">${card.rank}</span>
      <span class="fc-suit">${SUITS.find((s) => s.key === card.suit).symbol}</span>
    </div>
  `;
}

function rankValue(card) {
  return card.rankValue;
}

function canPlaceOnTableau(topCard, movingCard) {
  if (!topCard) return true;
  return rankValue(topCard) === rankValue(movingCard) + 1 && topCard.red !== movingCard.red;
}

function canPlaceOnFoundation(topCard, movingCard) {
  if (!topCard) return movingCard.rank === 'A';
  return topCard.suit === movingCard.suit && rankValue(movingCard) === rankValue(topCard) + 1;
}

function isValidRun(cards) {
  for (let i = 0; i < cards.length - 1; i += 1) {
    if (cards[i].red === cards[i + 1].red) return false;
    if (rankValue(cards[i]) !== rankValue(cards[i + 1]) + 1) return false;
  }
  return true;
}

/** 计算可移动到空闲区/空列的最长 run（不带头空位检查的简化版） */
function findSequenceAt(table, col, row) {
  const cards = table.tableau[col];
  if (row >= cards.length) return null;
  const slice = cards.slice(row);
  if (!isValidRun(slice)) return null;
  return { col, row, cards: slice };
}

function findLongestRunInCol(table, col) {
  const cards = table.tableau[col];
  if (cards.length === 0) return null;
  // 从末端往前找最长的合法 run
  for (let row = cards.length - 1; row >= 0; row -= 1) {
    const slice = cards.slice(row);
    if (isValidRun(slice)) {
      return { col, row, cards: slice };
    }
  }
  return null;
}

function freeCellCount(table) {
  return table.freeCells.filter((cell) => cell === null).length;
}

function emptyTableauCount(table) {
  return table.tableau.filter((col) => col.length === 0).length;
}

function isAutoSolvableNow(table) {
  // 简化 auto-move：能直接到花色堆的就自动走
  for (let col = 0; col < 8; col += 1) {
    const top = table.tableau[col].slice(-1)[0];
    if (top && canPlaceOnFoundation(table.foundations[top.suit], top)) return true;
  }
  for (let i = 0; i < 4; i += 1) {
    const top = table.freeCells[i];
    if (top && canPlaceOnFoundation(table.foundations[top.suit], top)) return true;
  }
  return false;
}

function tryAutoMoveToFoundation(table) {
  // 1) tableau 顶端
  for (let col = 0; col < 8; col += 1) {
    const cards = table.tableau[col];
    if (cards.length === 0) continue;
    const top = cards[cards.length - 1];
    const foundation = table.foundations[top.suit];
    if (canPlaceOnFoundation(foundation, top)) {
      cards.pop();
      table.foundations[top.suit] = top;
      return { col, type: 'tableau' };
    }
  }
  // 2) free cells
  for (let i = 0; i < 4; i += 1) {
    const card = table.freeCells[i];
    if (!card) continue;
    const foundation = table.foundations[card.suit];
    if (canPlaceOnFoundation(foundation, card)) {
      table.freeCells[i] = null;
      table.foundations[card.suit] = card;
      return { from: i, type: 'cell' };
    }
  }
  return null;
}

function dealGame() {
  const deck = buildDeck();
  const tableau = [[], [], [], [], [], [], [], []];
  // 前 4 列每列 7 张，5-7 列每列 6 张
  for (let i = 0; i < 52; i += 1) {
    tableau[i % 8].push(deck[i]);
  }
  return {
    tableau,
    foundations: { S: null, H: null, D: null, C: null },
    freeCells: [null, null, null, null],
    selected: null, // { col, row } 或 { cell }
    moves: 0,
    startTime: performance.now(),
    won: false
  };
}

export function totalFoundation(table) {
  // foundations 存每个花色的顶牌（rankValue 1..13），不是数组
  return Object.values(table.foundations).reduce((sum, card) => sum + (card?.rankValue ?? 0), 0);
}

/** 超级移动上限：(空当 + 1) × 2^空列（目标列本身是空列时不能当跳板） */
function maxMovable(table, targetCol) {
  const emptyCells = table.freeCells.filter((cell) => cell === null).length;
  const emptyCols = table.tableau.filter((col, index) => col.length === 0 && index !== targetCol).length;
  return (emptyCells + 1) * 2 ** emptyCols;
}

export function createFreecellGame(root) {
  root.innerHTML = `
    <section class="panel freecell-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">已收集</span>
          <strong data-role="collected">0/52</strong>
        </div>
        <div class="stat-card">
          <span class="label">步数</span>
          <strong data-role="moves">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">空闲</span>
          <strong data-role="free">4</strong>
        </div>
        <div class="stat-card">
          <span class="label">用时</span>
          <strong data-role="time">00:00</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="auto" type="button">自动收集（到 A）</button>
        <button data-action="undo" type="button">悔一步</button>
        <button data-action="restart" type="button">重新发牌</button>
      </div>

      <div class="fc-foundations" data-role="foundations">
        <div class="fc-foundation" data-foundation="S"><span class="fc-foundation-suit">♠</span><span class="fc-foundation-label">A 处</span></div>
        <div class="fc-foundation" data-foundation="H"><span class="fc-foundation-suit">♥</span><span class="fc-foundation-label">A 处</span></div>
        <div class="fc-foundation" data-foundation="D"><span class="fc-foundation-suit">♦</span><span class="fc-foundation-label">A 处</span></div>
        <div class="fc-foundation" data-foundation="C"><span class="fc-foundation-suit">♣</span><span class="fc-foundation-label">A 处</span></div>
      </div>

      <div class="fc-freecells" data-role="freecells">
        <div class="fc-freecell" data-cell="0"></div>
        <div class="fc-freecell" data-cell="1"></div>
        <div class="fc-freecell" data-cell="2"></div>
        <div class="fc-freecell" data-cell="3"></div>
      </div>

      <div class="fc-tableau" data-role="tableau"></div>

      <p class="help" data-role="message">点选牌再点目标位：大 1 小 1 不同色（接龙列）、同色升序（花色堆）、空位任意单张。蓝色 = 已选，绿色 = 可放置。</p>
    </section>
  `;

  const collectedEl = root.querySelector('[data-role="collected"]');
  const movesEl = root.querySelector('[data-role="moves"]');
  const freeEl = root.querySelector('[data-role="free"]');
  const timeEl = root.querySelector('[data-role="time"]');
  const messageEl = root.querySelector('[data-role="message"]');
  const tableauEl = root.querySelector('[data-role="tableau"]');
  const freecellEl = root.querySelector('[data-role="freecells"]');

  let table = null;
  let won = false;
  let history = [];
  let timerId = 0;

  function formatTime(ms) {
    const total = Math.floor(ms / 1000);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  function render() {
    if (!table) return;
    collectedEl.textContent = `${totalFoundation(table)}/52`;
    movesEl.textContent = String(table.moves);
    freeEl.textContent = String(freeCellCount(table));
    timeEl.textContent = formatTime(performance.now() - table.startTime);
    if (table.won) {
      won = true;
      statusEl && (statusEl.textContent = '通关');
    }

    // Foundations
    table.foundations && (() => {
      for (const suit of ['S', 'H', 'D', 'C']) {
        const el = root.querySelector(`[data-foundation="${suit}"]`);
        const top = table.foundations[suit];
        el.innerHTML = top
          ? cardHTML(top)
          : `<span class="fc-foundation-suit">${SUITS.find((s) => s.key === suit).symbol}</span><span class="fc-foundation-label">${RANKS[0]} 处</span>`;
      }
    })();

    // Free cells
    freecellEl.innerHTML = table.freeCells.map((cell, i) => `
      <div class="fc-freecell ${table.selected?.cell === i ? 'selected' : ''} ${canDropToCell(table, i) ? 'valid-target' : ''}" data-cell="${i}">
        ${cell ? cardHTML(cell) : '<span class="fc-freecell-hint">空</span>'}
      </div>
    `).join('');

    // Tableau
    tableauEl.innerHTML = table.tableau.map((col, ci) => {
      const cards = col.map((card, ri) => {
        const inRun = table.selected && table.selected.col === ci && ri >= table.selected.row;
        return cardHTML(card);
      }).join('');
      const dropTarget = canDropToTableau(table, ci) ? 'valid-target' : '';
      return `<div class="fc-col ${dropTarget} ${table.selected?.col === ci ? 'selected-col' : ''}" data-col="${ci}">${cards}</div>`;
    }).join('');
  }

  function isSelected(card) {
    if (!table.selected) return false;
    if (table.selected.cell !== undefined) {
      return table.freeCells[table.selected.cell]?.id === card.id;
    }
    const cards = table.tableau[table.selected.col];
    return cards[table.selected.row]?.id === card.id;
  }

  function canDropToCell(table, cellIndex) {
    if (!table.selected) return false;
    if (table.selected.cell !== undefined) return false;
    if (table.freeCells[cellIndex] !== null) return false;
    const cards = table.selected.cards;
    // 自由堆只能放 1 张
    if (cards.length > 1) return false;
    return true;
  }

  function canDropToTableau(table, colIndex) {
    if (!table.selected) return false;
    const col = table.tableau[colIndex];
    const top = col.slice(-1)[0];
    const cards = table.selected.cards ?? (table.selected.cell !== undefined ? [table.freeCells[table.selected.cell]].filter(Boolean) : []);
    if (cards.length === 0) return false;
    if (cards.length === 1) {
      // 单张：可去花色堆或接龙位或空列
      return canPlaceOnTableau(top, cards[0]);
    }
    // 多张：作为整组 run 移动，且受超级移动上限约束（空当/空列不够时搬不动整串）
    if (!isValidRun(cards)) return false;
    if (cards.length > maxMovable(table, colIndex)) return false;
    return canPlaceOnTableau(top, cards[0]);
  }

  function canDropToFoundation(card) {
    return canPlaceOnFoundation(table.foundations[card.suit], card);
  }

  function getSelectedCards() {
    if (!table.selected) return null;
    if (table.selected.cell !== undefined) {
      return { cards: [table.freeCells[table.selected.cell]], from: { cell: table.selected.cell } };
    }
    return { cards: table.selected.cards, from: { col: table.selected.col, row: table.selected.row } };
  }

  function moveTo(target) {
    if (!table.selected) return;
    const { cards, from } = getSelectedCards();
    if (cards.length === 0) return;
    const snapshot = JSON.parse(JSON.stringify({
      tableau: table.tableau,
      foundations: table.foundations,
      freeCells: table.freeCells
    }));
    if (from.cell !== undefined) {
      table.freeCells[from.cell] = null;
    } else {
      table.tableau[from.col].splice(from.row);
    }
    if (target.foundation !== undefined) {
      table.foundations[target.foundation] = cards[0];
    } else if (target.cell !== undefined) {
      table.freeCells[target.cell] = cards[0];
    } else if (target.col !== undefined) {
      table.tableau[target.col].push(...cards);
    }
    history.push(snapshot);
    table.moves += 1;
    table.selected = null;
    checkWin();
    render();
  }

  function checkWin() {
    if (Object.values(table.foundations).every((c) => c && c.rank === 'K')) {
      table.won = true;
      clearInterval(timerId);
      messageEl.textContent = '🎉 通关！';
    }
  }

  function onTableClick(event) {
    const target = event.target.closest('[data-col], [data-foundation], [data-cell]');
    if (!target) {
      table.selected = null;
      render();
      return;
    }
    const cardEl = event.target.closest('.fc-card');
    if (cardEl) {
      // 点选
      const col = target.dataset.col;
      if (col !== undefined) {
        const colIndex = Number(col);
        const cardId = cardEl.dataset.cardId;
        const row = table.tableau[colIndex].findIndex((c) => c.id === cardId);
        if (row < 0) return;
        // 选中时优先选可移动的最长 run
        const sequence = findLongestRunInCol(table, colIndex);
        if (sequence && sequence.row === row) {
          table.selected = sequence;
        } else {
          // 选中单张
          table.selected = { col: colIndex, row, cards: [table.tableau[colIndex][row]] };
        }
        render();
        return;
      }
      const cell = target.dataset.cell;
      if (cell !== undefined) {
        const cellIndex = Number(cell);
        if (table.freeCells[cellIndex]) {
          table.selected = { cell: cellIndex };
          render();
          return;
        }
      }
    }
    // 落点
    if (target.dataset.foundation) {
      const suit = target.dataset.foundation;
      const card = getSelectedCards()[0];
      if (card && canPlaceOnFoundation(table.foundations[suit], card)) {
        moveTo({ foundation: suit });
        return;
      }
    }
    if (target.dataset.cell !== undefined) {
      const cellIndex = Number(target.dataset.cell);
      if (canDropToCell(table, cellIndex)) {
        moveTo({ cell: cellIndex });
        return;
      }
    }
    if (target.dataset.col !== undefined) {
      const colIndex = Number(target.dataset.col);
      if (canDropToTableau(table, colIndex)) {
        moveTo({ col: colIndex });
        return;
      }
    }
  }

  function onAuto() {
    let count = 0;
    let moved;
    do {
      moved = tryAutoMoveToFoundation(table);
      if (moved) count += 1;
    } while (moved);
    if (count > 0) {
      table.moves += count;
      checkWin();
    } else {
      messageEl.textContent = '没有可直接收集到 A 的牌';
    }
    render();
  }

  function onUndo() {
    if (history.length === 0) return;
    const last = history.pop();
    table.tableau = last.tableau;
    table.foundations = last.foundations;
    table.freeCells = last.freeCells;
    table.moves = Math.max(0, table.moves - 1);
    table.selected = null;
    render();
  }

  function onRestart() {
    table = dealGame();
    history = [];
    messageEl.textContent = '已重新发牌，加油。';
    if (timerId) clearInterval(timerId);
    timerId = window.setInterval(render, 1000);
    render();
  }

  root.addEventListener('click', onTableClick);
  root.querySelector('[data-action="auto"]').addEventListener('click', onAuto);
  root.querySelector('[data-action="undo"]').addEventListener('click', onUndo);
  root.querySelector('[data-action="restart"]').addEventListener('click', onRestart);

  // 暴露 statusEl 给 win 状态用
  const statusEl = root.querySelector('[data-role="status"]') || null;

  onRestart();

  return {
    destroy() {
      if (timerId) clearInterval(timerId);
      root.removeEventListener('click', onTableClick);
      root.querySelector('[data-action="auto"]')?.removeEventListener('click', onAuto);
      root.querySelector('[data-action="undo"]')?.removeEventListener('click', onUndo);
      root.querySelector('[data-action="restart"]')?.removeEventListener('click', onRestart);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return { won };
    }
  };
}
