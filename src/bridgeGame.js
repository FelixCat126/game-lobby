const SUITS = [
  { key: 'S', symbol: '♠', label: '黑桃', red: false },
  { key: 'H', symbol: '♥', label: '红桃', red: true },
  { key: 'D', symbol: '♦', label: '方块', red: true },
  { key: 'C', symbol: '♣', label: '梅花', red: false }
];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

function wait(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function shuffle(deck) {
  const next = [...deck];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function createDeck() {
  return shuffle(SUITS.flatMap((suit) => RANKS.map((rank) => ({ suit, rank }))));
}

function rankValue(rank) {
  if (rank === 'A') return 14;
  if (rank === 'K') return 13;
  if (rank === 'Q') return 12;
  if (rank === 'J') return 11;
  return Number(rank);
}

function sortValuesDesc(values) {
  return [...values].sort((a, b) => b - a);
}

function getStraightHigh(values) {
  const unique = [...new Set(values)].sort((a, b) => a - b);
  if (unique.length !== 5) {
    return 0;
  }

  const isWheel = unique.join(',') === '2,3,4,5,14';
  if (isWheel) {
    return 5;
  }

  for (let i = 1; i < unique.length; i += 1) {
    if (unique[i] !== unique[0] + i) {
      return 0;
    }
  }

  return unique[4];
}

function analyzeHand(hand) {
  const values = hand.map((card) => rankValue(card.rank));
  const sortedDesc = sortValuesDesc(values);
  const flush = hand.every((card) => card.suit.key === hand[0].suit.key);
  const straightHigh = getStraightHigh(values);
  const counts = new Map();

  values.forEach((value) => counts.set(value, (counts.get(value) || 0) + 1));

  const groups = [...counts.entries()].sort((a, b) => {
    if (b[1] !== a[1]) {
      return b[1] - a[1];
    }
    return b[0] - a[0];
  });

  if (flush && straightHigh === 14 && Math.min(...values) === 10) {
    return { rank: 9, label: '皇家同花顺', tiebreak: [14] };
  }

  if (flush && straightHigh) {
    return { rank: 8, label: '同花顺', tiebreak: [straightHigh] };
  }

  if (groups[0][1] === 4) {
    return { rank: 7, label: '四条', tiebreak: [groups[0][0], groups[1][0]] };
  }

  if (groups[0][1] === 3 && groups[1][1] === 2) {
    return { rank: 6, label: '葫芦', tiebreak: [groups[0][0], groups[1][0]] };
  }

  if (flush) {
    return { rank: 5, label: '同花', tiebreak: sortedDesc };
  }

  if (straightHigh) {
    return { rank: 4, label: '顺子', tiebreak: [straightHigh] };
  }

  if (groups[0][1] === 3) {
    const kickers = groups.slice(1).map((group) => group[0]).sort((a, b) => b - a);
    return { rank: 3, label: '三条', tiebreak: [groups[0][0], ...kickers] };
  }

  if (groups[0][1] === 2 && groups[1][1] === 2) {
    const pairs = [groups[0][0], groups[1][0]].sort((a, b) => b - a);
    return { rank: 2, label: '两对', tiebreak: [...pairs, groups[2][0]] };
  }

  if (groups[0][1] === 2) {
    const kickers = groups.slice(1).map((group) => group[0]).sort((a, b) => b - a);
    return { rank: 1, label: '一对', tiebreak: [groups[0][0], ...kickers] };
  }

  return { rank: 0, label: '高牌', tiebreak: sortedDesc };
}

function compareHands(left, right) {
  if (left.rank !== right.rank) {
    return left.rank - right.rank;
  }

  const length = Math.max(left.tiebreak.length, right.tiebreak.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (left.tiebreak[i] || 0) - (right.tiebreak[i] || 0);
    if (diff !== 0) {
      return diff;
    }
  }

  return 0;
}

function renderCard(card, options = {}) {
  const { entering = false, faceDown = false, selected = false, selectable = false } = options;

  if (!card || faceDown) {
    return '<div class="blackjack-card card-back"></div>';
  }

  return `
    <div class="blackjack-card ${card.suit.red ? 'red' : ''} ${entering ? 'enter' : ''} ${selected ? 'selected-card' : ''} ${selectable ? 'poker-selectable' : ''}">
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

function chooseDealerDiscards(hand) {
  const analysis = analyzeHand(hand);
  const counts = new Map();
  hand.forEach((card) => {
    const value = rankValue(card.rank);
    counts.set(value, (counts.get(value) || 0) + 1);
  });

  if (analysis.rank >= 4) {
    return [];
  }

  if (analysis.rank === 3 || analysis.rank === 2 || analysis.rank === 1) {
    const keepValues = new Set(
      [...counts.entries()]
        .filter(([, count]) => count >= 2)
        .map(([value]) => value)
    );
    return hand
      .map((card, index) => ({ card, index }))
      .filter(({ card }) => !keepValues.has(rankValue(card.rank)))
      .slice(0, 3)
      .map(({ index }) => index);
  }

  const suited = hand.reduce((map, card, index) => {
    const list = map.get(card.suit.key) || [];
    list.push(index);
    map.set(card.suit.key, list);
    return map;
  }, new Map());

  const flushDraw = [...suited.values()].find((indexes) => indexes.length === 4);
  if (flushDraw) {
    return hand.map((_, index) => index).filter((index) => !flushDraw.includes(index));
  }

  const highCards = hand
    .map((card, index) => ({ index, value: rankValue(card.rank) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 2)
    .map((entry) => entry.index);

  return hand.map((_, index) => index).filter((index) => !highCards.includes(index)).slice(0, 3);
}

export function createBridgeGame(root) {
  root.innerHTML = `
    <section class="panel poker-showdown-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">你的牌型</span>
          <strong data-role="player-kind">-</strong>
        </div>
        <div class="stat-card">
          <span class="label">对手牌型</span>
          <strong data-role="dealer-kind">-</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">待开始</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="deal" type="button">发牌</button>
        <button data-action="swap" type="button">换牌</button>
        <button data-action="showdown" type="button">开牌</button>
        <button data-action="reset" type="button">重开</button>
      </div>

      <div class="blackjack-table poker-showdown-table">
        <section class="blackjack-hand">
          <h3>对手</h3>
          <div class="blackjack-cards poker-opponent-row" data-role="dealer-cards"></div>
        </section>
        <section class="blackjack-hand">
          <h3>你</h3>
          <div class="blackjack-cards poker-player-row" data-role="player-cards"></div>
          <p class="help poker-inline-help">发牌后可勾选最多 3 张手牌换牌，然后开牌比大小。</p>
        </section>
      </div>

      <p class="help">牌型从高到低：皇家同花顺、同花顺、四条、葫芦、同花、顺子、三条、两对、一对、高牌。</p>
    </section>
  `;

  const playerKindEl = root.querySelector('[data-role="player-kind"]');
  const dealerKindEl = root.querySelector('[data-role="dealer-kind"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const dealerCardsEl = root.querySelector('[data-role="dealer-cards"]');
  const playerCardsEl = root.querySelector('[data-role="player-cards"]');
  const dealButton = root.querySelector('[data-action="deal"]');
  const swapButton = root.querySelector('[data-action="swap"]');
  const showdownButton = root.querySelector('[data-action="showdown"]');
  const resetButton = root.querySelector('[data-action="reset"]');

  let deck = [];
  let player = [];
  let dealer = [];
  let selected = new Set();
  let phase = 'idle';
  let busy = false;
  let epoch = 0;
  let revealDealer = false;
  let animatePlayerIndex = -1;
  let animateDealerIndex = -1;

  function setStatus(label, pageStatus) {
    statusEl.textContent = label;
    document.body.dataset.status = pageStatus;
  }

  function syncButtons() {
    if (dealButton) {
      dealButton.disabled = busy || phase === 'draw' || phase === 'swap';
    }
    if (swapButton) {
      swapButton.disabled = busy || phase !== 'draw' || selected.size === 0;
    }
    if (showdownButton) {
      showdownButton.disabled = busy || (phase !== 'draw' && phase !== 'swap');
    }
  }

  function render() {
    const playerAnalysis = player.length === 5 ? analyzeHand(player) : null;
    const dealerAnalysis = revealDealer && dealer.length === 5 ? analyzeHand(dealer) : null;

    playerKindEl.textContent = playerAnalysis ? playerAnalysis.label : '-';
    dealerKindEl.textContent = dealerAnalysis ? dealerAnalysis.label : revealDealer ? '-' : '未开牌';

    dealerCardsEl.innerHTML = dealer.map((card, index) => renderCard(card, {
      entering: animateDealerIndex === index,
      faceDown: !revealDealer
    })).join('');

    playerCardsEl.innerHTML = player.map((card, index) => `
      <button class="bridge-play-card poker-pick-card" type="button" data-index="${index}">
        ${renderCard(card, {
          entering: animatePlayerIndex === index,
          selected: selected.has(index),
          selectable: phase === 'draw'
        })}
      </button>
    `).join('');

    syncButtons();
  }

  async function dealAnimated(target, count) {
    for (let i = 0; i < count; i += 1) {
      const card = deck.pop();
      if (!card) {
        return;
      }

      if (target === 'player') {
        player.push(card);
        animatePlayerIndex = player.length - 1;
        animateDealerIndex = -1;
      } else {
        dealer.push(card);
        animateDealerIndex = dealer.length - 1;
        animatePlayerIndex = -1;
      }

      render();
      await wait(220);
      animatePlayerIndex = -1;
      animateDealerIndex = -1;
      render();
      await wait(60);
    }
  }

  async function replaceCards(target, indexes) {
    const sorted = [...indexes].sort((a, b) => a - b);
    for (const index of sorted) {
      const card = deck.pop();
      if (!card) {
        return;
      }
      target[index] = card;
      if (target === player) {
        animatePlayerIndex = index;
        animateDealerIndex = -1;
      } else {
        animateDealerIndex = index;
        animatePlayerIndex = -1;
      }
      render();
      await wait(220);
      animatePlayerIndex = -1;
      animateDealerIndex = -1;
      render();
      await wait(60);
    }
  }

  async function startRound() {
    if (busy) {
      return;
    }

    busy = true;
    epoch += 1;
    const myEpoch = epoch;
    deck = createDeck();
    player = [];
    dealer = [];
    selected = new Set();
    phase = 'dealing';
    revealDealer = false;
    setStatus('发牌中', 'paused');
    render();

    for (let i = 0; i < 5; i += 1) {
      await dealAnimated('player', 1);
      await dealAnimated('dealer', 1);
      if (myEpoch !== epoch) return; // 中途重开：丢弃旧续体
    }

    phase = 'draw';
    setStatus('请选择要换的牌', 'running');
    busy = false;
    render();
  }

  async function swapSelected() {
    if (busy || phase !== 'draw' || selected.size === 0) {
      return;
    }

    busy = true;
    phase = 'swapping';
    setStatus('换牌中', 'paused');

    const playerIndexes = [...selected].sort((a, b) => a - b).slice(0, 3);
    const dealerIndexes = chooseDealerDiscards(dealer);

    await replaceCards(player, playerIndexes);
    await replaceCards(dealer, dealerIndexes);

    selected = new Set();
    phase = 'swap';
    setStatus('换牌完成，可以开牌', 'running');
    busy = false;
    render();
  }

  async function showdown() {
    if (player.length === 0 || dealer.length === 0) return;
    if (busy || (phase !== 'draw' && phase !== 'swap')) {
      return;
    }

    busy = true;
    revealDealer = true;
    setStatus('开牌中', 'paused');
    render();
    await wait(320);

    const playerAnalysis = analyzeHand(player);
    const dealerAnalysis = analyzeHand(dealer);
    const result = compareHands(playerAnalysis, dealerAnalysis);

    if (result > 0) {
      setStatus(`你赢了：${playerAnalysis.label}`, 'gameover');
    } else if (result < 0) {
      setStatus(`对手获胜：${dealerAnalysis.label}`, 'gameover');
    } else {
      setStatus(`平局：${playerAnalysis.label}`, 'paused');
    }

    phase = 'done';
    busy = false;
    render();
  }

  function resetGame() {
    epoch += 1;
    deck = [];
    player = [];
    dealer = [];
    selected = new Set();
    phase = 'idle';
    busy = false;
    revealDealer = false;
    animatePlayerIndex = -1;
    animateDealerIndex = -1;
    setStatus('待开始', 'paused');
    render();
  }

  function onPlayerCardsClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement) || phase !== 'draw' || busy) {
      return;
    }

    const button = target.closest('.poker-pick-card');
    if (!(button instanceof HTMLButtonElement)) {
      return;
    }

    const index = Number(button.dataset.index);
    if (Number.isNaN(index)) {
      return;
    }

    if (selected.has(index)) {
      selected.delete(index);
    } else {
      if (selected.size >= 3) {
        return;
      }
      selected.add(index);
    }

    render();
  }

  function onDeal() {
    startRound();
  }

  function onSwap() {
    swapSelected();
  }

  function onShowdown() {
    showdown();
  }

  function onReset() {
    resetGame();
  }

  playerCardsEl?.addEventListener('click', onPlayerCardsClick);
  dealButton?.addEventListener('click', onDeal);
  swapButton?.addEventListener('click', onSwap);
  showdownButton?.addEventListener('click', onShowdown);
  resetButton?.addEventListener('click', onReset);

  resetGame();

  return {
    destroy() {
      playerCardsEl?.removeEventListener('click', onPlayerCardsClick);
      dealButton?.removeEventListener('click', onDeal);
      swapButton?.removeEventListener('click', onSwap);
      showdownButton?.removeEventListener('click', onShowdown);
      resetButton?.removeEventListener('click', onReset);
      root.innerHTML = '';
    },
    resize() {}
  };
}
