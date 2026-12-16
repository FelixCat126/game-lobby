/**
 * 蜘蛛纸牌 Spider Solitaire
 * - 10 列 × 2 副牌（104 张），同花色 K→A 成组即收走，集满 8 组通关。
 * - 默认「入门」难度：单花色 + 任意同数位递降牌组可整体移动 + 落点高亮 + 提示 + 无限撤销，
 *   发牌不再要求所有列非空，整体难度显著低于经典规则。
 */

const SUITS = [
  { key: 'S', symbol: '♠', red: false },
  { key: 'H', symbol: '♥', red: true },
  { key: 'D', symbol: '♦', red: true },
  { key: 'C', symbol: '♣', red: false }
];

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

const DIFFICULTIES = [
  { key: 'easy', label: '入门 · 单花色', suitCount: 1, strictRun: false },
  { key: 'normal', label: '进阶 · 双花色', suitCount: 2, strictRun: true },
  { key: 'hard', label: '大师 · 四花色', suitCount: 4, strictRun: true }
];

const COLUMN_COUNT = 10;
const SET_TARGET = 8;
const STORAGE_KEY = 'lobby:spider-difficulty';

/** 经典蜘蛛纸牌：所有列非空才能发下一轮 */
export function canDealSpiderRow(columns, stockLength) {
  return stockLength > 0 && columns.every((column) => column.length > 0);
}

/** 经典计分：500 起步，每次移动 -1，每完成一套 +100 */
export function spiderScore(moves, completed) {
  return 500 - moves + completed * 100;
}

function shuffle(deck) {
  const next = [...deck];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function rankValue(rank) {
  if (rank === 'A') return 1;
  if (rank === 'J') return 11;
  if (rank === 'Q') return 12;
  if (rank === 'K') return 13;
  return Number(rank);
}

function createDeck(suitCount) {
  const suits = SUITS.slice(0, Math.max(1, Math.min(4, suitCount)));
  const decksPerSuit = 8 / suits.length; // 总共 8 套 13 张 = 104 张
  const cards = [];
  suits.forEach((suit) => {
    for (let d = 0; d < decksPerSuit; d += 1) {
      RANKS.forEach((rank) => {
        cards.push({ suit, rank, faceUp: false });
      });
    }
  });
  return shuffle(cards);
}

function serializeCard(card) {
  return { suitKey: card.suit.key, rank: card.rank, faceUp: card.faceUp };
}

function restoreCard(snapshot, suitByKey) {
  return { suit: suitByKey[snapshot.suitKey], rank: snapshot.rank, faceUp: snapshot.faceUp };
}

function snapshotState(state) {
  return JSON.stringify({
    columns: state.columns.map((column) => column.map(serializeCard)),
    stock: state.stock.map((pile) => pile.map(serializeCard)),
    completed: state.completed,
    moves: state.moves
  });
}

export function createSpiderGame(root) {
  root.innerHTML = `
    <section class="panel spider-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">剩余发牌</span>
          <strong data-role="stock">5</strong>
        </div>
        <div class="stat-card">
          <span class="label">已完成</span>
          <strong data-role="completed">0/8</strong>
        </div>
        <div class="stat-card">
          <span class="label">步数</span>
          <strong data-role="moves">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">得分</span>
          <strong data-role="score">500</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <div class="difficulty-chips" data-role="difficulty" role="radiogroup" aria-label="难度"></div>
        <span class="actions-spacer"></span>
        <button data-action="deal" type="button">发牌</button>
        <button data-action="hint" type="button">提示</button>
        <button data-action="undo" type="button">悔一步</button>
        <button data-action="restart" type="button">重新开始</button>
      </div>

      <div class="spider-table" data-role="table"></div>

      <p class="help">
        点选一张明牌及其上方连续递降的牌组，再点目标列即可移动；发牌堆点一次发一轮。
        入门难度下任意递降牌组都可整体移动，且移动后合法落点会自动亮起。同花色 K 到 A 齐了会自动收走。
      </p>
    </section>
  `;

  const tableEl = root.querySelector('[data-role="table"]');
  const stockEl = root.querySelector('[data-role="stock"]');
  const completedEl = root.querySelector('[data-role="completed"]');
  const movesEl = root.querySelector('[data-role="moves"]');
  const scoreEl = root.querySelector('[data-role="score"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const difficultyEl = root.querySelector('[data-role="difficulty"]');

  const actionButtons = new Map(
    ['deal', 'hint', 'undo', 'restart'].map((action) => [action, root.querySelector(`[data-action="${action}"]`)])
  );

  const suitByKey = Object.fromEntries(SUITS.map((suit) => [suit.key, suit]));

  let difficulty = DIFFICULTIES[0];
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    const found = DIFFICULTIES.find((entry) => entry.key === saved);
    if (found) {
      difficulty = found;
    }
  } catch {
    /* 忽略隐私模式下的读取失败 */
  }

  let columns = [];
  let stock = [];
  let completed = 0;
  let won = false;
  let moves = 0;
  let selected = null; // { col, index }
  let undoStack = [];
  let hintTimerId = 0;

  function pushUndo() {
    undoStack.push(snapshotState({ columns, stock, completed, moves }));
    if (undoStack.length > 300) {
      undoStack.shift();
    }
  }

  function startGame() {
    const deck = createDeck(difficulty.suitCount);
    columns = [];
    for (let i = 0; i < COLUMN_COUNT; i += 1) {
      const size = i < 4 ? 6 : 5;
      const column = [];
      for (let j = 0; j < size; j += 1) {
        const card = deck.pop();
        card.faceUp = j === size - 1;
        column.push(card);
      }
      columns.push(column);
    }
    stock = [];
    while (deck.length >= COLUMN_COUNT) {
      stock.push(deck.splice(0, COLUMN_COUNT));
    }
    completed = 0;
    moves = 0;
    selected = null;
    undoStack = [];
    render();
  }

  function canPickUp(col, index) {
    const column = columns[col];
    if (index < 0 || index >= column.length) {
      return false;
    }
    for (let i = index; i < column.length; i += 1) {
      if (!column[i].faceUp) {
        return false;
      }
      if (i > index) {
        if (rankValue(column[i].rank) !== rankValue(column[i - 1].rank) - 1) {
          return false;
        }
        if (difficulty.strictRun && column[i].suit.key !== column[i - 1].suit.key) {
          return false;
        }
      }
    }
    return true;
  }

  function canDropOn(col, movingTopRank, fromCol) {
    if (col === fromCol) {
      return false;
    }
    const column = columns[col];
    if (column.length === 0) {
      return true;
    }
    const top = column[column.length - 1];
    return top.faceUp && rankValue(top.rank) === rankValue(movingTopRank) + 1;
  }

  function validDropColumns(col, index) {
    const targets = [];
    if (!canPickUp(col, index)) {
      return targets;
    }
    const movingTop = columns[col][index];
    for (let target = 0; target < COLUMN_COUNT; target += 1) {
      if (canDropOn(target, movingTop.rank, col)) {
        targets.push(target);
      }
    }
    return targets;
  }

  function revealTops() {
    columns.forEach((column) => {
      const top = column[column.length - 1];
      if (top && !top.faceUp) {
        top.faceUp = true;
      }
    });
  }

  function collectCompletedSets() {
    let collected = false;
    let again = true;
    while (again) {
      again = false;
      for (const column of columns) {
        if (column.length < 13) {
          continue;
        }
        const tail = column.slice(-13);
        const suitKey = tail[0].suit.key;
        const allSameSuit = tail.every((card) => card.suit.key === suitKey);
        const descending = tail.every(
          (card, i) => i === 0 || rankValue(card.rank) === rankValue(tail[i - 1].rank) - 1
        );
        const fromKing = tail[0].rank === 'K';
        if (allSameSuit && descending && fromKing && tail.every((card) => card.faceUp)) {
          column.splice(-13);
          completed += 1;
          if (completed === 8) won = true;
          revealTops();
          collected = true;
          again = true;
        }
      }
    }
    return collected;
  }

  function moveRun(fromCol, index, toCol) {
    pushUndo();
    const moving = columns[fromCol].splice(index);
    columns[toCol].push(...moving);
    revealTops();
    moves += 1;
    selected = null;
    collectCompletedSets();
    render();
  }

  function canDealRow() {
    return canDealSpiderRow(columns, stock.length);
  }

  function dealRow() {
    if (!canDealRow()) {
      if (stock.length > 0) flashStatus('请先填满所有列，才能发下一轮牌');
      return;
    }
    pushUndo();
    const row = stock.pop();
    row.forEach((card, index) => {
      card.faceUp = true;
      columns[index].push(card);
    });
    moves += 1;
    selected = null;
    collectCompletedSets();
    render();
  }

  function undo() {
    const snapshot = undoStack.pop();
    if (!snapshot) {
      return;
    }
    const parsed = JSON.parse(snapshot);
    columns = parsed.columns.map((column) => column.map((card) => restoreCard(card, suitByKey)));
    stock = parsed.stock.map((pile) => pile.map((card) => restoreCard(card, suitByKey)));
    completed = parsed.completed;
    moves = parsed.moves;
    selected = null;
    render();
  }

  function findHint() {
    const options = [];
    for (let col = 0; col < COLUMN_COUNT; col += 1) {
      const column = columns[col];
      for (let index = 0; index < column.length; index += 1) {
        if (!canPickUp(col, index)) {
          continue;
        }
        for (const target of validDropColumns(col, index)) {
          let score = 0;
          const targetTop = columns[target][columns[target].length - 1];
          if (targetTop && targetTop.suit.key === column[index].suit.key) {
            score += 6; // 同花色衔接最有价值
          }
          if (index > 0 && !column[index - 1].faceUp) {
            score += 4; // 能翻开暗牌
          }
          if (index > 0 && column[index - 1].faceUp) {
            score -= 1; // 拆散明牌列轻微惩罚
          }
          if (columns[target].length === 0) {
            score -= 2; // 尽量少占用空列
          }
          options.push({ col, index, target, score });
        }
      }
    }
    if (options.length === 0) {
      if (stock.length > 0 && columns.some((column) => column.length === 0)) {
        return { emptyColumn: true };
      }
      return stock.length > 0 ? { deal: true } : null;
    }
    options.sort((a, b) => b.score - a.score);
    return options[0];
  }

  function showHint() {
    clearHint();
    const hint = findHint();
    if (!hint) {
      flashStatus('暂无可行移动');
      return;
    }
    if (hint.deal) {
      flashStatus('没有可行移动，点「发牌」翻新一轮');
      actionButtons.get('deal')?.classList.add('hint-flash');
      hintTimerId = window.setTimeout(clearHint, 1800);
      return;
    }
    if (hint.emptyColumn) {
      flashStatus('请先填满空列，才能发下一轮牌');
      return;
    }
    const sourceWrap = tableEl.querySelector(`[data-col="${hint.col}"][data-index="${hint.index}"]`);
    const targetColumn = tableEl.querySelector(`[data-column-hit="${hint.target}"]`);
    sourceWrap?.classList.add('hint-source');
    targetColumn?.classList.add('hint-target');
    hintTimerId = window.setTimeout(clearHint, 1800);
  }

  function clearHint() {
    if (hintTimerId) {
      clearTimeout(hintTimerId);
      hintTimerId = 0;
    }
    tableEl.querySelectorAll('.hint-source, .hint-target, .hint-flash').forEach((el) => {
      el.classList.remove('hint-source', 'hint-target', 'hint-flash');
    });
  }

  let flashTimerId = 0;
  function flashStatus(text) {
    const original = statusEl.dataset.locked === '1' ? statusEl.textContent : null;
    statusEl.textContent = text;
    statusEl.classList.add('flash');
    if (flashTimerId) {
      clearTimeout(flashTimerId);
    }
    flashTimerId = window.setTimeout(() => {
      statusEl.classList.remove('flash');
      if (original) {
        statusEl.textContent = original;
      }
      render();
    }, 1400);
  }

  function renderCard(card, extraClass = '') {
    if (!card.faceUp) {
      return '<div class="spider-card card-back"></div>';
    }
    return `
      <div class="spider-card ${card.suit.red ? 'red' : ''} ${extraClass}">
        <span class="spider-card-corner">${card.rank}<i>${card.suit.symbol}</i></span>
        <span class="spider-card-pip">${card.suit.symbol}</span>
      </div>
    `;
  }

  function render() {
    const dropTargets = selected ? validDropColumns(selected.col, selected.index) : [];

    tableEl.innerHTML = columns.map((column, colIndex) => {
      const cards = column.map((card, index) => {
        const isSelected = selected?.col === colIndex && selected.index === index;
        const pickable = card.faceUp && canPickUp(colIndex, index);
        return `
          <div
            class="spider-card-wrap ${pickable ? 'pickable' : ''} ${isSelected ? 'selected' : ''}"
            data-col="${colIndex}"
            data-index="${index}"
            draggable="${pickable ? 'true' : 'false'}"
          >
            ${renderCard(card)}
          </div>
        `;
      }).join('');

      const isDropOk = dropTargets.includes(colIndex);
      const isHintTarget = false;
      return `
        <div class="spider-column">
          <button
            type="button"
            class="spider-column-hit ${isDropOk ? 'drop-ok' : ''} ${isHintTarget ? 'hint-target' : ''}"
            data-column-hit="${colIndex}"
            aria-label="第 ${colIndex + 1} 列"
          >
            ${cards || '<span class="spider-empty-slot"></span>'}
          </button>
        </div>
      `;
    }).join('');

    stockEl.textContent = String(stock.length);
    completedEl.textContent = `${completed}/${SET_TARGET}`;
    movesEl.textContent = String(moves);
    scoreEl.textContent = String(spiderScore(moves, completed));

    if (completed >= SET_TARGET) {
      statusEl.textContent = '通关！';
      document.body.dataset.status = 'gameover';
    } else {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }

    actionButtons.get('deal').disabled = !canDealRow();
    actionButtons.get('deal').title = canDealRow() ? '发下一轮牌' : '请先填满所有列再发牌';
    actionButtons.get('undo').disabled = undoStack.length === 0;

    difficultyEl.innerHTML = DIFFICULTIES.map((entry) => `
      <button
        type="button"
        role="radio"
        aria-checked="${entry.key === difficulty.key}"
        class="difficulty-chip ${entry.key === difficulty.key ? 'active' : ''}"
        data-difficulty="${entry.key}"
      >${entry.label}</button>
    `).join('');
  }

  function onTableClick(event) {
    if (event.target.closest('[data-difficulty]')) {
      return;
    }
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (!target) {
      return;
    }

    clearHint();

    const columnHit = target.closest('[data-column-hit]');
    if (columnHit instanceof HTMLElement) {
      const colIndex = Number(columnHit.dataset.columnHit);
      if (Number.isNaN(colIndex)) {
        return;
      }

      const cardWrap = target.closest('.spider-card-wrap');
      if (cardWrap instanceof HTMLElement) {
        const col = Number(cardWrap.dataset.col);
        const index = Number(cardWrap.dataset.index);
        if (!Number.isNaN(col) && !Number.isNaN(index)) {
          handleCardTap(col, index);
          return;
        }
      }

      // 点空白处：若已有选择则尝试移动到该列
      if (selected) {
        const movingTop = columns[selected.col][selected.index];
        if (canDropOn(colIndex, movingTop.rank, selected.col)) {
          moveRun(selected.col, selected.index, colIndex);
          return;
        }
        selected = null;
        render();
      }
    }
  }

  function handleCardTap(col, index) {
    const card = columns[col][index];
    if (!card?.faceUp) {
      return;
    }

    if (selected && canDropOn(col, columns[selected.col][selected.index].rank, selected.col)) {
      // 点到合法目标列上的牌：执行移动（即使同时也可拾取，移动优先）
      moveRun(selected.col, selected.index, col);
      return;
    }

    if (selected?.col === col && selected.index === index) {
      selected = null;
      render();
      return;
    }

    if (canPickUp(col, index)) {
      selected = { col, index };
      render();
      return;
    }

    // 不可拾取：轻微反馈
    selected = null;
    render();
  }

  function onDifficultyClick(event) {
    const chip = event.target.closest('[data-difficulty]');
    if (!(chip instanceof HTMLElement)) {
      return;
    }
    const key = chip.dataset.difficulty;
    const next = DIFFICULTIES.find((entry) => entry.key === key);
    if (!next || next.key === difficulty.key) {
      return;
    }
    difficulty = next;
    try {
      localStorage.setItem(STORAGE_KEY, difficulty.key);
    } catch {
      /* 忽略 */
    }
    startGame();
  }

  tableEl.addEventListener('click', onTableClick);
  tableEl.addEventListener('dragstart', (event) => {
    const wrap = event.target.closest('.spider-card-wrap');
    if (!wrap) return;
    const col = Number(wrap.dataset.col);
    const index = Number(wrap.dataset.index);
    if (!canPickUp(col, index)) {
      event.preventDefault();
      return;
    }
    selected = { col, index };
    event.dataTransfer?.setData('text/plain', `${col}:${index}`);
    event.dataTransfer.effectAllowed = 'move';
  });
  tableEl.addEventListener('dragover', (event) => {
    const hit = event.target.closest('[data-column-hit]');
    if (!hit || !selected) return;
    const target = Number(hit.dataset.columnHit);
    const movingTop = columns[selected.col]?.[selected.index];
    if (movingTop && canDropOn(target, movingTop.rank, selected.col)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
    }
  });
  tableEl.addEventListener('drop', (event) => {
    const hit = event.target.closest('[data-column-hit]');
    if (!hit || !selected) return;
    event.preventDefault();
    const target = Number(hit.dataset.columnHit);
    const { col, index } = selected;
    const movingTop = columns[col]?.[index];
    if (movingTop && canDropOn(target, movingTop.rank, col)) {
      moveRun(col, index, target);
    }
    selected = null;
  });

  // 触屏滑动：选中明牌序列后，滑到目标列松手即可移动
  let touchDrag = null;
  let suppressClick = false;
  tableEl.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') return;
    const wrap = event.target.closest('.spider-card-wrap');
    if (!wrap) return;
    const col = Number(wrap.dataset.col);
    const index = Number(wrap.dataset.index);
    if (!canPickUp(col, index)) return;
    touchDrag = { col, index, x: event.clientX, y: event.clientY, moved: false };
  });
  tableEl.addEventListener('pointermove', (event) => {
    if (!touchDrag) return;
    if (Math.hypot(event.clientX - touchDrag.x, event.clientY - touchDrag.y) > 14) {
      touchDrag.moved = true;
    }
  });
  tableEl.addEventListener('pointerup', (event) => {
    if (!touchDrag) return;
    const { col, index, moved } = touchDrag;
    touchDrag = null;
    if (!moved) return;
    suppressClick = true;
    const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-column-hit]');
    if (!hit) return;
    const target = Number(hit.dataset.columnHit);
    const movingTop = columns[col]?.[index];
    if (movingTop && canDropOn(target, movingTop.rank, col)) {
      moveRun(col, index, target);
    }
  });
  tableEl.addEventListener('click', (event) => {
    if (suppressClick) {
      suppressClick = false;
      event.stopImmediatePropagation();
    }
  }, true);
  difficultyEl.addEventListener('click', onDifficultyClick);
  actionButtons.get('deal')?.addEventListener('click', () => {
    clearHint();
    dealRow();
  });
  actionButtons.get('hint')?.addEventListener('click', showHint);
  actionButtons.get('undo')?.addEventListener('click', undo);
  actionButtons.get('restart')?.addEventListener('click', startGame);

  startGame();

  return {
    destroy() {
      clearHint();
      if (flashTimerId) {
        clearTimeout(flashTimerId);
      }
      tableEl.removeEventListener('click', onTableClick);
      difficultyEl.removeEventListener('click', onDifficultyClick);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return { won, score: spiderScore(moves, completed) };
    }
  };
}
