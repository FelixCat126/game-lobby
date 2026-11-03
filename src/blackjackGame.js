const SUITS = [
  { key: 'S', symbol: '♠', label: '黑桃', red: false },
  { key: 'H', symbol: '♥', label: '红桃', red: true },
  { key: 'D', symbol: '♦', label: '方块', red: true },
  { key: 'C', symbol: '♣', label: '梅花', red: false }
];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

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

function handValue(hand) {
  let total = 0;
  let aces = 0;

  for (const card of hand) {
    if (card.rank === 'A') {
      aces += 1;
      total += 11;
    } else if (['J', 'Q', 'K'].includes(card.rank)) {
      total += 10;
    } else {
      total += Number(card.rank);
    }
  }

  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }

  return total;
}

function draw(deck, hand) {
  const card = deck.pop();
  if (card) {
    hand.push(card);
  }
}

function cardCenterMarkup(card) {
  return `
    <div class="blackjack-card-face">
      <span class="blackjack-card-face-rank">${card.rank}</span>
      <span class="blackjack-card-face-suit">${card.suit.symbol}</span>
    </div>
  `;
}

export function createBlackjackGame(root) {
  root.innerHTML = `
    <section class="panel blackjack-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">玩家</span>
          <strong data-role="player-score">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">庄家</span>
          <strong data-role="dealer-score">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">待开始</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="deal" type="button">发牌</button>
        <button data-action="hit" type="button">要牌</button>
        <button data-action="stand" type="button">停牌</button>
      </div>

      <div class="blackjack-table">
        <section class="blackjack-hand">
          <h3>庄家</h3>
          <div class="blackjack-cards" data-role="dealer-cards"></div>
        </section>
        <section class="blackjack-hand">
          <h3>玩家</h3>
          <div class="blackjack-cards" data-role="player-cards"></div>
        </section>
      </div>

      <p class="help">尽量接近 21 点但不要爆牌，和庄家比大小。</p>
    </section>
  `;

  const playerScoreEl = root.querySelector('[data-role="player-score"]');
  const dealerScoreEl = root.querySelector('[data-role="dealer-score"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const dealerCardsEl = root.querySelector('[data-role="dealer-cards"]');
  const playerCardsEl = root.querySelector('[data-role="player-cards"]');
  const dealButton = root.querySelector('[data-action="deal"]');
  const hitButton = root.querySelector('[data-action="hit"]');
  const standButton = root.querySelector('[data-action="stand"]');

  let deck = [];
  let dealer = [];
  let player = [];
  let phase = 'idle';
  let busy = false;
  let animateDealerIndex = -1;
  let animatePlayerIndex = -1;

  function setStatus(label, pageStatus) {
    statusEl.textContent = label;
    document.body.dataset.status = pageStatus;
    dealButton.textContent = phase === 'done' ? '再来一局' : '发牌';
  }

  function renderHand(target, hand, animateIndex) {
    target.innerHTML = hand.map((card, index) => `
      <div class="blackjack-card ${card.suit.red ? 'red' : ''} ${animateIndex === index ? 'enter' : ''}">
        <div class="blackjack-card-corner">
          <span class="blackjack-card-rank">${card.rank}</span>
          <span class="blackjack-card-suit">${card.suit.symbol}</span>
        </div>
        ${cardCenterMarkup(card)}
        <div class="blackjack-card-corner bottom">
          <span class="blackjack-card-rank">${card.rank}</span>
          <span class="blackjack-card-suit">${card.suit.symbol}</span>
        </div>
      </div>
    `).join('');
  }

  function render() {
    renderHand(dealerCardsEl, dealer, animateDealerIndex);
    renderHand(playerCardsEl, player, animatePlayerIndex);
    playerScoreEl.textContent = String(handValue(player));
    dealerScoreEl.textContent = String(handValue(dealer));
  }

  async function drawAnimated(toWhom) {
    if (toWhom === 'player') {
      draw(deck, player);
      animatePlayerIndex = player.length - 1;
      animateDealerIndex = -1;
    } else {
      draw(deck, dealer);
      animateDealerIndex = dealer.length - 1;
      animatePlayerIndex = -1;
    }

    render();
    await wait(260);
    animateDealerIndex = -1;
    animatePlayerIndex = -1;
    render();
    await wait(80);
  }

  function settleRound() {
    const playerScore = handValue(player);
    const dealerScore = handValue(dealer);

    if (playerScore > 21) {
      setStatus('玩家爆牌', 'gameover');
    } else if (dealerScore > 21 || playerScore > dealerScore) {
      setStatus('玩家获胜', 'gameover');
    } else if (playerScore < dealerScore) {
      setStatus('庄家获胜', 'gameover');
    } else {
      setStatus('平局', 'paused');
    }

    phase = 'done';
    render();
  }

  async function deal() {
    if (busy) {
      return;
    }

    busy = true;
    deck = createDeck();
    dealer = [];
    player = [];
    phase = 'dealing';
    setStatus('发牌中', 'paused');
    render();

    await drawAnimated('player');
    await drawAnimated('dealer');
    await drawAnimated('player');
    await drawAnimated('dealer');

    phase = 'player';
    setStatus('玩家回合', 'running');
    busy = false;
  }

  async function hit() {
    if (phase !== 'player' || busy) {
      return;
    }

    busy = true;
    setStatus('要牌中', 'paused');
    await drawAnimated('player');

    if (handValue(player) > 21) {
      settleRound();
    } else {
      setStatus('玩家回合', 'running');
    }

    busy = false;
  }

  async function stand() {
    if (phase !== 'player' || busy) {
      return;
    }

    busy = true;
    phase = 'dealer';
    setStatus('庄家回合', 'paused');

    while (handValue(dealer) < 17) {
      await drawAnimated('dealer');
    }

    settleRound();
    busy = false;
  }

  function onDeal() {
    deal();
  }

  function onHit() {
    hit();
  }

  function onStand() {
    stand();
  }

  dealButton?.addEventListener('click', onDeal);
  hitButton?.addEventListener('click', onHit);
  standButton?.addEventListener('click', onStand);

  setStatus('待开始', 'paused');
  render();

  return {
    destroy() {
      dealButton?.removeEventListener('click', onDeal);
      hitButton?.removeEventListener('click', onHit);
      standButton?.removeEventListener('click', onStand);
      root.innerHTML = '';
    },
    resize() {}
  };
}
