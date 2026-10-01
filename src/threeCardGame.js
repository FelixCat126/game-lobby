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
  return shuffle(SUITS.flatMap((suit) => RANKS.map((rank) => ({ suit, rank }))));
}

function rankValue(rank) {
  if (rank === 'A') {
    return 14;
  }
  if (rank === 'K') {
    return 13;
  }
  if (rank === 'Q') {
    return 12;
  }
  if (rank === 'J') {
    return 11;
  }
  return Number(rank);
}

function scoreHand(hand) {
  const values = hand.map((card) => rankValue(card.rank)).sort((a, b) => b - a);
  const counts = new Map();
  values.forEach((value) => counts.set(value, (counts.get(value) || 0) + 1));
  const kinds = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);

  if (kinds[0][1] === 3) {
    return { kind: 3, label: '豹子', tie: [kinds[0][0]] };
  }

  if (kinds[0][1] === 2) {
    return { kind: 2, label: '对子', tie: [kinds[0][0], kinds[1][0]] };
  }

  return { kind: 1, label: '散牌', tie: values };
}

function compareHands(a, b) {
  if (a.kind !== b.kind) {
    return a.kind - b.kind;
  }

  for (let i = 0; i < Math.max(a.tie.length, b.tie.length); i += 1) {
    const diff = (a.tie[i] || 0) - (b.tie[i] || 0);
    if (diff !== 0) {
      return diff;
    }
  }

  return 0;
}

function renderCard(card) {
  return `
    <div class="blackjack-card ${card.suit.red ? 'red' : ''} enter">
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

export function createThreeCardGame(root) {
  root.innerHTML = `
    <section class="panel three-card-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">你</span>
          <strong data-role="player-kind">-</strong>
        </div>
        <div class="stat-card">
          <span class="label">对手</span>
          <strong data-role="dealer-kind">-</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">待开始</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="deal" type="button">发三张</button>
        <button data-action="reset" type="button">重开</button>
      </div>

      <div class="blackjack-table">
        <section class="blackjack-hand">
          <h3>对手</h3>
          <div class="blackjack-cards" data-role="dealer-cards"></div>
        </section>
        <section class="blackjack-hand">
          <h3>你</h3>
          <div class="blackjack-cards" data-role="player-cards"></div>
        </section>
      </div>

      <p class="help">双方各发三张，比牌型大小：豹子 &gt; 对子 &gt; 散牌。</p>
    </section>
  `;

  const playerKindEl = root.querySelector('[data-role="player-kind"]');
  const dealerKindEl = root.querySelector('[data-role="dealer-kind"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const dealerCardsEl = root.querySelector('[data-role="dealer-cards"]');
  const playerCardsEl = root.querySelector('[data-role="player-cards"]');
  const dealButton = root.querySelector('[data-action="deal"]');
  const resetButton = root.querySelector('[data-action="reset"]');

  let deck = createDeck();
  let dealer = [];
  let player = [];

  function render(message = '待开始') {
    const playerScore = player.length ? scoreHand(player) : null;
    const dealerScore = dealer.length ? scoreHand(dealer) : null;
    playerKindEl.textContent = playerScore ? playerScore.label : '-';
    dealerKindEl.textContent = dealerScore ? dealerScore.label : '-';
    statusEl.textContent = message;
    document.body.dataset.status = message === '待开始' ? 'paused' : 'running';
    dealerCardsEl.innerHTML = dealer.map(renderCard).join('');
    playerCardsEl.innerHTML = player.map(renderCard).join('');
  }

  function resetGame() {
    deck = createDeck();
    dealer = [];
    player = [];
    render('待开始');
  }

  function dealRound() {
    if (deck.length < 6) {
      deck = createDeck();
    }

    dealer = [deck.pop(), deck.pop(), deck.pop()];
    player = [deck.pop(), deck.pop(), deck.pop()];
    const result = compareHands(scoreHand(player), scoreHand(dealer));

    if (result > 0) {
      render('你赢了');
    } else if (result < 0) {
      render('对手赢了');
    } else {
      render('平局');
    }
  }

  function onDeal() {
    dealRound();
  }

  function onReset() {
    resetGame();
  }

  dealButton?.addEventListener('click', onDeal);
  resetButton?.addEventListener('click', onReset);
  resetGame();

  return {
    destroy() {
      dealButton?.removeEventListener('click', onDeal);
      resetButton?.removeEventListener('click', onReset);
      root.innerHTML = '';
    },
    resize() {}
  };
}
