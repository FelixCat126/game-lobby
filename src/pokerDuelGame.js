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

function renderCard(card, entering = false) {
  if (!card) {
    return '<div class="blackjack-card card-back"></div>';
  }

  return `
    <div class="blackjack-card ${card.suit.red ? 'red' : ''} ${entering ? 'enter' : ''}">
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

export function createPokerDuelGame(root) {
  root.innerHTML = `
    <section class="panel poker-duel-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">你</span>
          <strong data-role="player-score">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">对手</span>
          <strong data-role="dealer-score">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">待开始</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="draw" type="button">抽一轮</button>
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

      <p class="help">双方各抽一张牌，比点数大小；A 最大。平局则本轮不计分。</p>
    </section>
  `;

  const playerScoreEl = root.querySelector('[data-role="player-score"]');
  const dealerScoreEl = root.querySelector('[data-role="dealer-score"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const dealerCardsEl = root.querySelector('[data-role="dealer-cards"]');
  const playerCardsEl = root.querySelector('[data-role="player-cards"]');
  const drawButton = root.querySelector('[data-action="draw"]');
  const resetButton = root.querySelector('[data-action="reset"]');

  let deck = createDeck();
  let playerWins = 0;
  let dealerWins = 0;
  let playerCard = null;
  let dealerCard = null;

  function render(message = '待开始') {
    playerScoreEl.textContent = String(playerWins);
    dealerScoreEl.textContent = String(dealerWins);
    statusEl.textContent = message;
    document.body.dataset.status = message === '待开始' ? 'paused' : 'running';
    playerCardsEl.innerHTML = renderCard(playerCard, true);
    dealerCardsEl.innerHTML = renderCard(dealerCard, true);
  }

  function resetGame() {
    deck = createDeck();
    playerWins = 0;
    dealerWins = 0;
    playerCard = null;
    dealerCard = null;
    render('待开始');
  }

  function drawRound() {
    if (deck.length < 2) {
      deck = createDeck();
    }

    playerCard = deck.pop();
    dealerCard = deck.pop();
    const playerValue = rankValue(playerCard.rank);
    const dealerValue = rankValue(dealerCard.rank);

    if (playerValue > dealerValue) {
      playerWins += 1;
      render('你赢了这轮');
    } else if (playerValue < dealerValue) {
      dealerWins += 1;
      render('对手赢了这轮');
    } else {
      render('这轮平局');
    }
  }

  function onDraw() {
    drawRound();
  }

  function onReset() {
    resetGame();
  }

  drawButton?.addEventListener('click', onDraw);
  resetButton?.addEventListener('click', onReset);
  resetGame();

  return {
    destroy() {
      drawButton?.removeEventListener('click', onDraw);
      resetButton?.removeEventListener('click', onReset);
      root.innerHTML = '';
    },
    resize() {}
  };
}
