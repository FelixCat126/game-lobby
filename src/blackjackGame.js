/**
 * 二十一点 — 6 副牌牌靴 · S17 · 庄家 peek · 3:2 · 加倍/分牌
 * - 筹码下注（5/25/100），破产可重整；战绩与连胜跨局累计。
 * - 内置基本策略教练：可开「策略提示」实时推荐，局末复盘吻合度与分歧点。
 */
import {
  createShoe,
  cardValue,
  handValue,
  isNatural,
  isPair,
  dealerShouldHit,
  settleHand,
  basicStrategy,
  ACTION_LABELS,
  SHOE_TOTAL,
  RESHUFFLE_LEFT
} from './blackjackEngine.js?v=33cd29b871a6';
import { play as playSfx, createMuteButton } from './shared/sfx.js?v=20b42081e181';

const BANKROLL_KEY = 'lobby:blackjack-bankroll';
const HINT_KEY = 'lobby:blackjack-hint';
const START_BANKROLL = 1000;
const MIN_BET = 5;
const MAX_BET = 500;
const CHIP_DENOMS = [5, 25, 100];
const MAX_HANDS = 4;

const OUTCOME_META = {
  blackjack: { label: 'Blackjack', cls: 'bj' },
  win: { label: '胜', cls: 'win' },
  push: { label: '平', cls: 'push' },
  lose: { label: '负', cls: 'lose' },
  bust: { label: '爆', cls: 'bust' }
};

function wait(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function loadBankroll() {
  try {
    const raw = localStorage.getItem(BANKROLL_KEY);
    // key 不存在时 getItem 返回 null，Number(null) === 0 会被误判为破产；
    // 必须显式区分「没有存档」与「存了 0」
    if (raw === null || raw === '') {
      return START_BANKROLL;
    }
    const saved = Number(raw);
    return Number.isFinite(saved) && saved >= 0 ? saved : START_BANKROLL;
  } catch {
    return START_BANKROLL;
  }
}

function saveBankroll(value) {
  try {
    localStorage.setItem(BANKROLL_KEY, String(value));
  } catch {
    /* 忽略隐私模式 */
  }
}

function loadHint() {
  try {
    return localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function createBlackjackGame(root) {
  root.innerHTML = `
    <section class="panel blackjack-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">筹码</span>
          <strong data-role="bankroll">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">战绩（胜-负-平）</span>
          <strong data-role="record">0-0-0</strong>
        </div>
        <div class="stat-card">
          <span class="label">连胜</span>
          <strong data-role="streak">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">待下注</strong>
        </div>
      </section>

      <div class="actions" data-role="actions"></div>

      <div class="blackjack-table">
        <section class="blackjack-hand bj-dealer">
          <h3>庄家 <span class="bj-value" data-role="dealer-value"></span></h3>
          <div class="blackjack-cards" data-role="dealer-cards"></div>
        </section>
        <div class="bj-hands" data-role="hands"></div>
      </div>

      <p class="bj-coach" data-role="coach" aria-live="polite"></p>
      <p class="help">庄家软 17 停牌，Blackjack 赔 3:2；可加倍、分牌（至多 4 手，分 A 只补一张）。打开「策略提示」实时显示基本策略推荐，局末自动复盘你的每一次决策。</p>
    </section>
  `;

  const bankrollEl = root.querySelector('[data-role="bankroll"]');
  const recordEl = root.querySelector('[data-role="record"]');
  const streakEl = root.querySelector('[data-role="streak"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const actionsEl = root.querySelector('[data-role="actions"]');
  const dealerValueEl = root.querySelector('[data-role="dealer-value"]');
  const dealerCardsEl = root.querySelector('[data-role="dealer-cards"]');
  const handsEl = root.querySelector('[data-role="hands"]');
  const coachEl = root.querySelector('[data-role="coach"]');

  let bankroll = loadBankroll();
  let bet = 0;
  let lastBet = 0;
  let shoe = createShoe();
  let dealer = [];
  let holeHidden = true;
  let hands = []; // { cards, bet, doubled, done, busted, fromSplit, splitAces, outcome, delta }
  let active = 0;
  let phase = 'bet'; // bet | player | dealer | settle
  let busy = false;
  let runId = 0;
  let hintOn = loadHint();
  let lastDealt = null; // { who: 'dealer'|'hand', hand, card }
  let roundDecisions = 0;
  let roundMatched = 0;
  let roundMismatches = [];
  let sessDecisions = 0;
  let sessMatched = 0;
  const session = {
    rounds: 0,
    wins: 0,
    losses: 0,
    pushes: 0,
    blackjacks: 0,
    doublesWon: 0,
    splits: 0,
    streak: 0,
    bestStreak: 0,
    net: 0,
    rebuys: 0
  };

  const mute = createMuteButton();

  function draw() {
    if (shoe.length === 0) {
      shoe = createShoe();
    }
    return shoe.pop();
  }

  function needShuffle() {
    return shoe.length < RESHUFFLE_LEFT;
  }

  function newHand(betValue) {
    return { cards: [], bet: betValue, doubled: false, done: false, busted: false, fromSplit: false, splitAces: false, outcome: null, delta: 0 };
  }

  function setStatus(label, pageStatus) {
    statusEl.textContent = label;
    document.body.dataset.status = pageStatus;
  }

  function cardMarkup(card, enter) {
    return `
      <div class="blackjack-card ${card.suit.red ? 'red' : ''} ${enter ? 'enter' : ''}">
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

  const holeMarkup = (enter) => `<div class="blackjack-card card-back bj-hole ${enter ? 'enter' : ''}"></div>`;

  function renderStats() {
    bankrollEl.textContent = String(bankroll);
    recordEl.textContent = `${session.wins}-${session.losses}-${session.pushes}`;
    streakEl.textContent = String(session.streak);
  }

  function renderTable() {
    dealerCardsEl.innerHTML = dealer.map((card, index) => {
      if (index === 1 && holeHidden) {
        return holeMarkup(lastDealt?.who === 'dealer' && lastDealt?.card === index);
      }
      return cardMarkup(card, lastDealt?.who === 'dealer' && lastDealt?.card === index);
    }).join('');
    if (dealer.length === 0) {
      dealerCardsEl.innerHTML = holeMarkup(false);
    }

    const dealerValue = handValue(dealer);
    if (dealer.length === 0) {
      dealerValueEl.textContent = '';
    } else if (holeHidden) {
      dealerValueEl.textContent = `${dealer[0].rank === 'A' ? 'A' : cardValue(dealer[0].rank)} + ?`;
    } else {
      dealerValueEl.textContent = `${dealerValue.soft ? '软 ' : ''}${dealerValue.total}`;
    }

    const handsMarkup = hands.length
      ? hands.map((hand, index) => handSectionMarkup(hand, index)).join('')
      : `
        <section class="bj-player-hand">
          <header class="bj-hand-head">
            <span class="bj-hand-name">玩家</span>
            <span class="bj-hand-bet"></span>
            <span class="bj-value"></span>
          </header>
          <div class="blackjack-cards">${holeMarkup(false)}</div>
        </section>
      `;
    handsEl.innerHTML = handsMarkup;
  }

  function handSectionMarkup(hand, index) {
      const value = handValue(hand.cards);
      const valueText = hand.cards.length === 0
        ? ''
        : value.total > 21
          ? `${value.total} 爆`
          : isNatural(hand.cards) && !hand.fromSplit
            ? 'Blackjack!'
            : `${value.soft ? '软 ' : ''}${value.total}`;
      const outcome = hand.outcome ? OUTCOME_META[hand.outcome] : null;
      const cards = hand.cards.length
        ? hand.cards.map((card, cardIndex) => cardMarkup(card, lastDealt?.who === 'hand' && lastDealt?.hand === index && lastDealt?.card === cardIndex)).join('')
        : holeMarkup(false);
      return `
        <section class="bj-player-hand ${index === active && phase === 'player' ? 'active' : ''} ${hand.busted ? 'busted' : ''} ${outcome ? `settled ${outcome.cls}` : ''}">
          <header class="bj-hand-head">
            <span class="bj-hand-name">${hands.length > 1 ? `第 ${index + 1} 手` : '玩家'}</span>
            <span class="bj-hand-bet">注 ${hand.bet}${hand.doubled ? ' · 加倍' : ''}</span>
            <span class="bj-value">${valueText}</span>
            ${outcome ? `<span class="bj-outcome ${outcome.cls}">${outcome.label}${hand.delta ? ` ${hand.delta > 0 ? '+' : ''}${hand.delta}` : ''}</span>` : ''}
          </header>
          <div class="blackjack-cards">${cards}</div>
        </section>
      `;
  }

  function chipButton(denom) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `bj-chip denom-${denom}`;
    button.textContent = String(denom);
    button.disabled = bankroll < denom;
    button.setAttribute('aria-label', `加注 ${denom}`);
    button.addEventListener('click', () => {
      bet = Math.min(MAX_BET, bet + denom, bankroll);
      playSfx('chip');
      renderActions();
    });
    return button;
  }

  function quickButton(label, onPick, disabled = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.disabled = disabled;
    button.addEventListener('click', onPick);
    return button;
  }

  function renderHintChip(container) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `difficulty-chip ${hintOn ? 'active' : ''}`;
    chip.setAttribute('aria-pressed', String(hintOn));
    chip.textContent = `💡 策略提示：${hintOn ? '开' : '关'}`;
    chip.addEventListener('click', () => {
      hintOn = !hintOn;
      try {
        localStorage.setItem(HINT_KEY, hintOn ? '1' : '0');
      } catch {
        /* 忽略隐私模式 */
      }
      renderActions();
      renderCoach();
    });
    container.append(chip);
  }

  function renderActions() {
    actionsEl.replaceChildren();

    if (phase === 'bet') {
      if (bankroll < MIN_BET) {
        actionsEl.append(quickButton('💸 破产重整（+1000）', () => {
          bankroll += START_BANKROLL;
          session.rebuys += 1;
          saveBankroll(bankroll);
          playSfx('record');
          renderStats();
          renderActions();
          renderCoach();
        }));
        renderCoach('筹码输光了，重整 1000 筹码再战。本局破产次数已计入战绩。');
      } else {
        const chips = document.createElement('div');
        chips.className = 'bj-chips';
        CHIP_DENOMS.forEach((denom) => chips.append(chipButton(denom)));
        actionsEl.append(chips);
        const betLabel = document.createElement('span');
        betLabel.className = 'bj-bet';
        betLabel.textContent = `当前注 ${bet}`;
        actionsEl.append(betLabel);
        actionsEl.append(quickButton('清空', () => {
          bet = 0;
          renderActions();
        }, bet === 0));
        actionsEl.append(quickButton('上一注', () => {
          bet = Math.min(lastBet, bankroll, MAX_BET);
          renderActions();
        }, lastBet <= 0));
        actionsEl.append(quickButton('满注', () => {
          bet = Math.min(bankroll, MAX_BET);
          renderActions();
        }, bankroll <= 0));
        actionsEl.append(quickButton('发牌', () => deal(), bet < MIN_BET));
        if (needShuffle()) {
          const note = document.createElement('span');
          note.className = 'bj-shuffle-note';
          note.textContent = `🃏 牌靴剩 ${shoe.length} 张，下局重洗`;
          actionsEl.append(note);
        }
      }
    } else if (phase === 'player') {
      renderHintChip(actionsEl);
      const hand = hands[active];
      const canDouble = hand.cards.length === 2 && bankroll >= hand.bet && !hand.splitAces;
      const canSplit = isPair(hand.cards) && hands.length < MAX_HANDS && bankroll >= hand.bet && !hand.splitAces;
      actionsEl.append(quickButton('要牌', () => actHit(), busy));
      actionsEl.append(quickButton('停牌', () => actStand(), busy));
      actionsEl.append(quickButton('加倍', () => actDouble(), busy || !canDouble));
      actionsEl.append(quickButton('分牌', () => actSplit(), busy || !canSplit));
    } else if (phase === 'settle') {
      actionsEl.append(quickButton('再来一局', () => nextRound()));
    } else {
      const note = document.createElement('span');
      note.className = 'bj-shuffle-note';
      note.textContent = phase === 'dealer' ? '庄家行动中…' : '发牌中…';
      actionsEl.append(note);
    }

    // player 分支已在上方渲染提示 chip，这里只补 dealer/settle
    if (phase === 'dealer' || phase === 'settle') {
      renderHintChip(actionsEl);
    }
    actionsEl.append(mute.button);
  }

  function recommendationFor(hand) {
    const dealerUp = dealer.length ? cardValue(dealer[0].rank) : 10;
    const canDouble = hand.cards.length === 2 && bankroll >= hand.bet && !hand.splitAces;
    const canSplit = isPair(hand.cards) && hands.length < MAX_HANDS && bankroll >= hand.bet && !hand.splitAces;
    return basicStrategy({ cards: hand.cards, dealerUp, canDouble, canSplit, isSplitHand: hand.fromSplit });
  }

  function renderCoach(message) {
    if (message !== undefined) {
      coachEl.textContent = message;
      return;
    }
    if (phase === 'player' && hands[active]) {
      coachEl.textContent = hintOn
        ? `💡 基本策略建议：${ACTION_LABELS[recommendationFor(hands[active])]}（庄家明牌 ${dealer[0].rank}）`
        : `牌靴剩 ${shoe.length} / ${SHOE_TOTAL} 张`;
      return;
    }
    if (phase === 'bet') {
      coachEl.textContent = bankroll < MIN_BET
        ? '筹码输光了，点击「破产重整」补充 1000 筹码再战。'
        : `点筹码下注（${MIN_BET} 起步，上限 ${MAX_BET}），然后发牌。`;
      return;
    }
    if (phase === 'dealer') {
      coachEl.textContent = '';
      return;
    }
    // settle：局末复盘
    const dealerValue = handValue(dealer);
    const lines = [`庄家 ${dealerValue.soft ? '软 ' : ''}${dealerValue.total}。`];
    if (roundDecisions > 0) {
      const percent = Math.round((roundMatched / roundDecisions) * 100);
      lines.push(`本局 ${roundDecisions} 次决策，基本策略吻合 ${percent}%。`);
      if (roundMismatches.length) {
        const detail = roundMismatches.slice(0, 3).map((item) => `第 ${item.hand} 手 ${item.cards}：建议${item.rec}，你${item.taken}`).join('；');
        lines.push(`分歧：${detail}${roundMismatches.length > 3 ? ' 等' : ''}。`);
      }
    } else {
      lines.push('本局没有需要决策的分叉（天牌或自动停牌）。');
    }
    coachEl.textContent = lines.join(' ');
  }

  function countDecision(hand, taken) {
    const rec = recommendationFor(hand);
    roundDecisions += 1;
    sessDecisions += 1;
    const matched = rec === taken;
    if (matched) {
      roundMatched += 1;
      sessMatched += 1;
    } else {
      roundMismatches.push({
        hand: hands.indexOf(hand) + 1,
        cards: hand.cards.map((card) => card.rank).join(' '),
        rec: ACTION_LABELS[rec],
        taken: ACTION_LABELS[taken]
      });
    }
    return matched;
  }

  async function deal() {
    if (phase !== 'bet' || busy || bet < MIN_BET || bet > bankroll) {
      return;
    }
    busy = true;
    if (needShuffle()) {
      shoe = createShoe();
    }
    const token = ++runId;
    lastBet = bet;
    bankroll -= bet;
    saveBankroll(bankroll);
    dealer = [];
    holeHidden = true;
    hands = [newHand(bet)];
    active = 0;
    roundDecisions = 0;
    roundMatched = 0;
    roundMismatches = [];
    lastDealt = null;
    phase = 'deal';
    setStatus('发牌中', 'paused');
    renderStats();
    renderActions();
    renderTable();
    renderCoach('');

    const sequence = ['hand', 'dealer', 'hand', 'dealer'];
    for (let step = 0; step < sequence.length; step += 1) {
      if (token !== runId) {
        return;
      }
      if (sequence[step] === 'hand') {
        hands[0].cards.push(draw());
        lastDealt = { who: 'hand', hand: 0, card: hands[0].cards.length - 1 };
      } else {
        dealer.push(draw());
        lastDealt = { who: 'dealer', card: dealer.length - 1 };
      }
      playSfx('card');
      renderTable();
      await wait(240);
    }
    if (token !== runId) {
      return;
    }
    lastDealt = null;

    // 庄家 peek：双方天牌直接开牌结算
    if (isNatural(dealer) || isNatural(hands[0].cards)) {
      holeHidden = false;
      playSfx('flip');
      renderTable();
      await wait(360);
      if (token !== runId) {
        return;
      }
      busy = false;
      settle();
      return;
    }

    phase = 'player';
    busy = false;
    setStatus('玩家回合', 'running');
    renderActions();
    renderTable();
    renderCoach();
  }

  function advance() {
    const next = hands.findIndex((hand) => !hand.done);
    if (next === -1) {
      dealerTurn();
      return;
    }
    active = next;
    phase = 'player';
    setStatus('玩家回合', 'running');
    renderActions();
    renderTable();
    renderCoach();
  }

  async function actHit() {
    if (phase !== 'player' || busy) {
      return;
    }
    const hand = hands[active];
    busy = true;
    countDecision(hand, 'hit');
    hand.cards.push(draw());
    lastDealt = { who: 'hand', hand: active, card: hand.cards.length - 1 };
    playSfx('card');
    renderTable();
    renderActions();
    await wait(220);
    const total = handValue(hand.cards).total;
    if (total > 21) {
      hand.busted = true;
      hand.done = true;
      playSfx('miss');
    } else if (total === 21) {
      hand.done = true;
    }
    busy = false;
    advance();
  }

  function actStand() {
    if (phase !== 'player' || busy) {
      return;
    }
    const hand = hands[active];
    countDecision(hand, 'stand');
    hand.done = true;
    advance();
  }

  function actDouble() {
    if (phase !== 'player' || busy) {
      return;
    }
    const hand = hands[active];
    if (hand.cards.length !== 2 || bankroll < hand.bet || hand.splitAces) {
      return;
    }
    busy = true;
    countDecision(hand, 'double');
    bankroll -= hand.bet;
    hand.bet *= 2;
    hand.doubled = true;
    saveBankroll(bankroll);
    hand.cards.push(draw());
    lastDealt = { who: 'hand', hand: active, card: hand.cards.length - 1 };
    hand.done = true;
    hand.busted = handValue(hand.cards).total > 21;
    playSfx('chip');
    renderStats();
    renderTable();
    renderActions();
    window.setTimeout(() => {
      busy = false;
      advance();
    }, 320);
  }

  function actSplit() {
    if (phase !== 'player' || busy) {
      return;
    }
    const hand = hands[active];
    if (!isPair(hand.cards) || hands.length >= MAX_HANDS || bankroll < hand.bet || hand.splitAces) {
      return;
    }
    busy = true;
    countDecision(hand, 'split');
    bankroll -= hand.bet;
    saveBankroll(bankroll);
    const moved = hand.cards.pop();
    const splitHand = newHand(hand.bet);
    splitHand.cards = [moved];
    splitHand.fromSplit = true;
    splitHand.splitAces = moved.rank === 'A';
    hand.fromSplit = true;
    if (splitHand.splitAces) {
      hand.splitAces = true;
    }
    hands.splice(active + 1, 0, splitHand);
    hand.cards.push(draw());
    splitHand.cards.push(draw());
    lastDealt = { who: 'hand', hand: active, card: hand.cards.length - 1 };
    session.splits += 1;
    // 分 A 各补一张后强制停牌；普通分牌后 21 自动停牌
    if (hand.splitAces) {
      hand.done = true;
    } else if (handValue(hand.cards).total === 21) {
      hand.done = true;
    }
    if (splitHand.splitAces) {
      splitHand.done = true;
    } else if (handValue(splitHand.cards).total === 21) {
      splitHand.done = true;
    }
    playSfx('flip');
    renderStats();
    renderTable();
    renderActions();
    window.setTimeout(() => {
      busy = false;
      advance();
    }, 320);
  }

  async function dealerTurn() {
    const token = runId;
    phase = 'dealer';
    setStatus('庄家回合', 'paused');
    renderActions();
    renderCoach('');

    const allBusted = hands.every((hand) => hand.busted);
    holeHidden = false;
    lastDealt = null;
    playSfx('flip');
    renderTable();
    await wait(520);
    if (token !== runId) {
      return;
    }
    if (!allBusted) {
      while (dealerShouldHit(dealer)) {
        dealer.push(draw());
        lastDealt = { who: 'dealer', card: dealer.length - 1 };
        playSfx('card');
        renderTable();
        await wait(430);
        if (token !== runId) {
          return;
        }
      }
    }
    settle();
  }

  function settle() {
    let net = 0;
    for (const hand of hands) {
      const { outcome, net: multiple } = settleHand(hand.cards, dealer, { isSplitHand: hand.fromSplit });
      const delta = Math.round(hand.bet * multiple);
      hand.outcome = outcome;
      hand.delta = delta;
      net += delta;
      bankroll += hand.bet + delta;
      if (outcome === 'blackjack') {
        session.blackjacks += 1;
        session.wins += 1;
      } else if (outcome === 'win') {
        session.wins += 1;
      } else if (outcome === 'lose' || outcome === 'bust') {
        session.losses += 1;
      } else {
        session.pushes += 1;
      }
      if (hand.doubled && delta > 0) {
        session.doublesWon += 1;
      }
    }
    session.rounds += 1;
    session.net += net;
    if (net > 0) {
      session.streak += 1;
      session.bestStreak = Math.max(session.bestStreak, session.streak);
    } else if (net < 0) {
      session.streak = 0;
    }
    saveBankroll(bankroll);
    phase = 'settle';
    busy = false;
    setStatus(net > 0 ? '本局获胜' : net < 0 ? '本局落败' : '平局', net > 0 ? 'running' : net < 0 ? 'gameover' : 'paused');
    renderStats();
    renderTable();
    renderActions();
    renderCoach();
    playSfx(net > 0 ? 'win' : net < 0 ? 'lose' : 'chip');
  }

  function nextRound() {
    phase = 'bet';
    bet = Math.min(lastBet, bankroll, MAX_BET);
    if (bet < MIN_BET) {
      bet = 0;
    }
    dealer = [];
    hands = [];
    holeHidden = true;
    lastDealt = null;
    roundDecisions = 0;
    roundMatched = 0;
    roundMismatches = [];
    setStatus('待下注', 'paused');
    renderStats();
    renderTable();
    renderActions();
    renderCoach();
  }

  renderStats();
  renderTable();
  renderActions();
  renderCoach();
  setStatus('待下注', 'paused');

  return {
    destroy() {
      runId += 1;
      mute.dispose();
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return {
        won: session.rounds > 0 && session.net > 0,
        rounds: session.rounds,
        wins: session.wins,
        losses: session.losses,
        pushes: session.pushes,
        blackjacks: session.blackjacks,
        bestStreak: session.bestStreak,
        splits: session.splits,
        doublesWon: session.doublesWon,
        rebuys: session.rebuys,
        strategyMatch: sessDecisions > 0 ? sessMatched / sessDecisions : null,
        bankroll,
        net: session.net
      };
    }
  };
}
