import { chooseUnoMove, canPlayUnoCard } from './unoAi.js';

/**
 * UNO 牌 — 经典 2-4 人
 * - 108 张：76 数字牌（4 色 × 19 张：0×1 + 1-9×2）、24 功能牌（每色：跳过/反转/+2 各 2 张）、8 黑色万能（变色 4 + +4 4 张）
 * - 玩家 vs 2 个 AI
 * - 跟牌规则：同色、同数字、同功能（万能+4 只能配 +4 防守 + 抽 4 张）
 * - 跳过（Skip）→ 下一家停一轮；反转（Reverse）→ 2 人时等同跳过；+2 → 下一家抽 2 张并停牌
 * - 玩家剩 1 张牌时系统提示"UNO!"
 */

const COLORS = ['red', 'yellow', 'green', 'blue'];
const COLOR_LABEL = { red: '红', yellow: '黄', green: '绿', blue: '蓝' };
const SYMBOL = { red: '🟥', yellow: '🟨', green: '🟩', blue: '🟦' };

const TYPE = { NUMBER: 'N', SKIP: 'S', REVERSE: 'R', DRAW2: 'D2', WILD: 'W', WILD4: 'W4' };

function makeDeck() {
  const deck = [];
  for (const color of COLORS) {
    deck.push({ id: `${color}-0-${Date.now()}-${deck.length}`, color, type: TYPE.NUMBER, value: 0 });
    for (let v = 1; v <= 9; v += 1) {
      deck.push({ id: `${color}-${v}-${Date.now()}-${deck.length}-a`, color, type: TYPE.NUMBER, value: v });
      deck.push({ id: `${color}-${v}-${Date.now()}-${deck.length}-b`, color, type: TYPE.NUMBER, value: v });
    }
    for (const type of [TYPE.SKIP, TYPE.REVERSE, TYPE.DRAW2]) {
      for (let i = 0; i < 2; i += 1) {
        deck.push({ id: `${color}-${type}-${Date.now()}-${deck.length}-${i}`, color, type });
      }
    }
  }
  for (let i = 0; i < 4; i += 1) {
    deck.push({ id: `wild-${Date.now()}-${i}-W`, color: 'black', type: TYPE.WILD });
    deck.push({ id: `wild-${Date.now()}-${i}-W4`, color: 'black', type: TYPE.WILD4 });
  }
  return shuffle(deck);
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function canPlay(card, top) {
  if (!top) return true;
  if (card.color === 'black') return true;
  if (card.type === TYPE.NUMBER && top.type === TYPE.NUMBER) {
    return card.color === top.color || card.value === top.value;
  }
  if (card.type === TYPE.NUMBER && (top.type === TYPE.SKIP || top.type === TYPE.REVERSE || top.type === TYPE.DRAW2)) {
    return card.color === top.color;
  }
  if (top.type === TYPE.WILD || top.type === TYPE.WILD4) {
    return card.color === top.chosenColor;
  }
  if (card.type === TYPE.SKIP || card.type === TYPE.REVERSE || card.type === TYPE.DRAW2) {
    return card.color === top.color || card.type === top.type;
  }
  return false;
}

export function createUnoGame(root) {
  root.innerHTML = `
    <section class="panel uno-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">你的牌</span>
          <strong data-role="hand-count">7</strong>
        </div>
        <div class="stat-card" data-role="ai-card" hidden>
          <span class="label">电脑</span>
          <strong data-role="ai-counts">7 · 7</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">你的回合</strong>
        </div>
      </section>

      <div class="actions">
        <div class="difficulty-chips" data-role="players" role="radiogroup" aria-label="人数"></div>
        <div class="difficulty-chips" data-role="levels" role="radiogroup" aria-label="AI 强度"></div>
        <button data-action="play" type="button">出牌</button>
        <button data-action="draw" type="button">抽牌</button>
        <button data-action="uno" type="button" hidden>喊 UNO</button>
        <button data-action="report" type="button" hidden>举报未报</button>
        <button data-action="pass" type="button">不出</button>
        <button data-action="restart" type="button">重新开始</button>
      </div>

      <div class="uno-discard" data-role="discard"></div>

      <div class="uno-hand" data-role="hand"></div>

      <div class="uno-colors" data-role="colors" hidden>
        <p>选择颜色：</p>
        <button class="uno-color-btn red" data-color="red" type="button">🔴</button>
        <button class="uno-color-btn yellow" data-color="yellow" type="button">🟡</button>
        <button class="uno-color-btn green" data-color="green" type="button">🟢</button>
        <button class="uno-color-btn blue" data-color="blue" type="button">🔵</button>
      </div>

      <p class="help" data-role="message">跟牌：同色、同数字或同功能；万能可配任意；抽到的牌能出可以立刻出。2–4 人可选。</p>
    </section>
  `;

  const handCountEl = root.querySelector('[data-role="hand-count"]');
  const aiCardEl = root.querySelector('[data-role="ai-card"]');
  const aiCountsEl = root.querySelector('[data-role="ai-counts"]');
  const playersEl = root.querySelector('[data-role="players"]');
  const levelEl = root.querySelector('[data-role="levels"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const discardEl = root.querySelector('[data-role="discard"]');
  const handEl = root.querySelector('[data-role="hand"]');
  const colorsEl = root.querySelector('[data-role="colors"]');
  const playButton = root.querySelector('[data-action="play"]');
  const drawButton = root.querySelector('[data-action="draw"]');
  const restartButton = root.querySelector('[data-action="restart"]');
  const passButton = root.querySelector('[data-action="pass"]');
  const unoButton = root.querySelector('[data-action="uno"]');
  const reportButton = root.querySelector('[data-action="report"]');
  const messageEl = root.querySelector('[data-role="message"]');

  const PLAYER_OPTIONS = [2, 3, 4];
  const PLAYERS_KEY = 'lobby:uno-players';
  const LEVEL_KEY = 'lobby:uno-level';
  const names = ['你', '电脑 1', '电脑 2', '电脑 3'];
  let playerCount = (() => {
    try {
      const saved = Number(localStorage.getItem(PLAYERS_KEY));
      return PLAYER_OPTIONS.includes(saved) ? saved : 3;
    } catch {
      return 3;
    }
  })();
  let level = (() => {
    try {
      const saved = Number(localStorage.getItem(LEVEL_KEY));
      return [1, 2, 3].includes(saved) ? saved : 2;
    } catch {
      return 2;
    }
  })();
  let deck = [];
  let discard = [];
  let hands = []; // [玩家, 电脑…]
  let current = 0; // 0 玩家
  let direction = 1; // 1=顺, -1=逆
  let selected = null;
  let pendingColor = null;
  let drawn = 0; // 当前轮因 +2 / +4 累积抽牌
  let busy = false;
  let winner = -1;
  let skipNext = false;
  let justDrew = false; // 刚抽到的牌可以立刻打出
  let aiTimerId = 0;
  let destroyed = false;
  let unoCalled = new Set();
  let pendingUnoReport = null; // 有玩家只剩 1 张但未喊 UNO，等待下家举报

  function cardLabel(card) {
    if (card.type === TYPE.NUMBER) return String(card.value);
    if (card.type === TYPE.SKIP) return '禁';
    if (card.type === TYPE.REVERSE) return '反';
    if (card.type === TYPE.DRAW2) return '+2';
    if (card.type === TYPE.WILD) return '⨂';
    if (card.type === TYPE.WILD4) return '+4';
    return '?';
  }

  function cardSymbol(card) {
    const label = cardLabel(card);
    return { label, symbol: card.color === 'black' ? '⬛' : SYMBOL[card.color] };
  }

  function effectiveColor(card) {
    return card.type === TYPE.WILD || card.type === TYPE.WILD4 ? card.chosenColor : card.color;
  }

  function renderPlayerChips() {
    playersEl.innerHTML = PLAYER_OPTIONS.map((n) => `
      <button type="button" role="radio" aria-checked="${n === playerCount}" class="difficulty-chip ${n === playerCount ? 'active' : ''}" data-players="${n}">${n} 人</button>
    `).join('');
  }

  function renderLevelChips() {
    levelEl.innerHTML = [[1, '入门'], [2, '进阶'], [3, '大师']].map(([value, label]) => `
      <button type="button" role="radio" aria-checked="${value === level}" class="difficulty-chip ${value === level ? 'active' : ''}" data-level="${value}">${label}</button>
    `).join('');
  }

  function newGame() {
    if (aiTimerId) clearTimeout(aiTimerId);
    aiTimerId = 0;
    deck = makeDeck();
    hands = Array.from({ length: playerCount }, () => []);
    for (let p = 0; p < playerCount; p += 1) {
      for (let i = 0; i < 7; i += 1) {
        hands[p].push(deck.pop());
      }
    }
    let top = deck.pop();
    while (top.type !== TYPE.NUMBER) {
      deck.unshift(top);
      top = deck.pop();
    }
    discard = [top];
    current = 0;
    direction = 1;
    drawn = 0;
    skipNext = false;
    justDrew = false;
    pendingColor = null;
    selected = null;
    busy = false;
    winner = -1;
    unoCalled = new Set();
    pendingUnoReport = null;
    messageEl.textContent = `已开局（${playerCount} 人）。你先出。`;
    renderPlayerChips();
    renderLevelChips();
    render();
  }

  function render() {
    if (winner >= 0) {
      statusEl.textContent = `${names[winner]} 出完手牌获胜！`;
      document.body.dataset.status = 'gameover';
    } else if (busy) {
      statusEl.textContent = `${current === 0 ? '你' : `电脑 ${current}`} 操作中...`;
      document.body.dataset.status = 'running';
    } else if (current === 0) {
      statusEl.textContent = '你的回合';
      document.body.dataset.status = 'running';
    } else {
      statusEl.textContent = `电脑 ${current} 的回合`;
      document.body.dataset.status = 'running';
    }
    passButton.hidden = !justDrew;
    unoButton.hidden = !(current === 0 && hands[0]?.length === 1 && !unoCalled.has(0));
    reportButton.hidden = !(current === 0 && pendingUnoReport && pendingUnoReport.player !== 0);
    handCountEl.textContent = String(hands[0].length);
    aiCardEl.hidden = playerCount < 2;
    aiCountsEl.textContent = hands.slice(1).map((hand) => hand.length).join(' · ');

    const top = discard[discard.length - 1];
    const topColor = effectiveColor(top);
    discardEl.innerHTML = `<div class="uno-card top ${topColor}" data-id="${top.id}">${cardSymbol(top).symbol}<span class="uno-card-label">${cardLabel(top)}</span></div>`;
    if (drawn > 0) {
      discardEl.innerHTML += `<div class="uno-draw-penalty">+${drawn}</div>`;
    }
    handEl.innerHTML = hands[0].map((card) => {
      const sel = selected && selected.id === card.id ? 'selected' : '';
      return `<button class="uno-card ${card.color === 'black' ? 'black' : card.color} ${sel}" data-id="${card.id}" type="button">${cardSymbol(card).symbol}<span class="uno-card-label">${cardLabel(card)}</span></button>`;
    }).join('');
  }

  function onCardClick(event) {
    if (busy || winner >= 0 || current !== 0) return;
    const btn = event.target.closest('.uno-card');
    if (!(btn instanceof HTMLElement)) return;
    const id = btn.dataset.id;
    const card = hands[0].find((c) => c.id === id);
    if (!card) return;
    const top = discard[discard.length - 1];
    if (!canPlayUnoCard(card, top, hands[0])) {
      messageEl.textContent = card.type === TYPE.WILD4 && hands[0].some((c) => c.id !== card.id && c.color === (top.chosenColor || top.color))
        ? '手里还有其他同色牌，不能出 +4'
        : '这张牌不能跟当前色/数字';
      return;
    }
    if (card.type === TYPE.WILD || card.type === TYPE.WILD4) {
      // 等用户选颜色
      selected = card;
      colorsEl.hidden = false;
      render();
      return;
    }
    playCard(0, card);
  }

  function playCard(player, card) {
    // 抽 2/4 牌之前允许堆叠（但本期未启用）
    const idx = hands[player].findIndex((c) => c.id === card.id);
    if (idx < 0) return;
    hands[player].splice(idx, 1);
    discard.push({ ...card, chosenColor: card.color === 'black' ? card.chosenColor : card.color });
    colorsEl.hidden = true;
    if (player === 0) selected = null;
    justDrew = false;

    if (hands[player].length === 0) {
      winner = player;
      render();
      return;
    }
    if (hands[player].length === 1) {
      if (player === 0) {
        messageEl.textContent = '你只剩 1 张牌，快喊 UNO！';
      } else if (level >= 2 || Math.random() < 0.8) {
        unoCalled.add(player);
      } else {
        pendingUnoReport = { player };
      }
    }

    // 触发效果
    let extraSkip = 0;
    if (card.type === TYPE.SKIP) {
      extraSkip = 1;
    } else if (card.type === TYPE.REVERSE) {
      direction = -direction;
      if (playerCount === 2) extraSkip = 1; // 两人局反转等同跳过
    } else if (card.type === TYPE.DRAW2) {
      drawn = 2;
    } else if (card.type === TYPE.WILD4) {
      drawn = 4;
    }

    advanceTurn(player, extraSkip);
  }

  function drawCards(player, count) {
    for (let i = 0; i < count; i += 1) {
      if (deck.length === 0) {
        const top = discard.pop();
        deck = shuffle(discard);
        discard = [top];
      }
      hands[player].push(deck.pop());
    }
  }

  function applyUnoPenalty(player) {
    drawCards(player, 2);
    pendingUnoReport = null;
    messageEl.textContent = `${names[player]} 未喊 UNO，被举报罚抽 2 张！`;
  }

  function advanceTurn(from, extraSkip = 0) {
    if (winner >= 0) {
      render();
      return;
    }
    let next = from + direction * (1 + (skipNext ? 1 : 0) + extraSkip);
    skipNext = false;
    // 处理 抽 2 / 4：受害者抽牌并被跳过
    if (drawn > 0) {
      const target = ((next % playerCount) + playerCount) % playerCount;
      for (let i = 0; i < drawn; i += 1) {
        if (deck.length === 0) {
          const top = discard.pop();
          deck = shuffle(discard);
          discard = [top];
        }
        hands[target].push(deck.pop());
      }
      drawn = 0;
      next += direction; // 受害者被跳过
    }
    current = ((next % playerCount) + playerCount) % playerCount;
    if (current === 0) {
      render();
    } else {
      busy = true;
      render();
      aiTimerId = window.setTimeout(() => {
        aiTimerId = 0;
        if (destroyed || winner >= 0) { busy = false; return; }
        busy = false;
        aiTurn(current);
        render();
      }, 700);
    }
  }

  function aiTurn(player) {
    if (winner >= 0) return;
    if (pendingUnoReport?.player === 0 && (level >= 2 || Math.random() < 0.6)) {
      applyUnoPenalty(0);
    }
    const hand = hands[player];
    const top = discard[discard.length - 1];
    const publicState = () => ({
      hand,
      handCounts: hands.map((entries) => entries.length),
      current: player,
      playerCount,
      direction,
      top,
      discard
    });
    let decision = chooseUnoMove(publicState(), player, level);
    if (!decision) {
      // 抽牌
      if (deck.length === 0) {
        const t = discard.pop();
        deck = shuffle(discard);
        discard = [t];
      }
      const drawnCard = deck.pop();
      hand.push(drawnCard);
      // 抽到的牌能出就立刻出；选择逻辑与正常回合一致（包括万能选色）。
      if (canPlayUnoCard(drawnCard, top, hand)) {
        decision = chooseUnoMove({ ...publicState(), top }, player, level);
        if (decision) {
          playCard(player, { ...decision.card, chosenColor: decision.chosenColor });
          return;
        }
      }
      advanceTurn(player);
      return;
    }
    playCard(player, { ...decision.card, chosenColor: decision.chosenColor });
  }

  function onDraw() {
    if (busy || winner >= 0 || current !== 0) return;
    if (justDrew) {
      messageEl.textContent = '这回合已经抽过牌了：出牌，或点「不出」结束回合。';
      return;
    }
    if (deck.length === 0) {
      const t = discard.pop();
      deck = shuffle(discard);
      discard = [t];
    }
    const card = deck.pop();
    hands[0].push(card);
    if (canPlayUnoCard(card, discard[discard.length - 1], hands[0])) {
      // 抽到的牌可以立刻打出：这一轮先不换人
      justDrew = true;
      messageEl.textContent = '抽到的牌可以打出；不出则点「抽牌」结束回合。';
      render();
      return;
    }
    advanceTurn(0);
  }

  function onColorPick(event) {
    if (current !== 0) return;
    const btn = event.target.closest('[data-color]');
    if (!(btn instanceof HTMLElement) || !selected) return;
    const color = btn.dataset.color;
    const card = { ...selected, chosenColor: color };
    colorsEl.hidden = true;
    // 从手牌移除
    const idx = hands[0].findIndex((c) => c.id === card.id);
    if (idx >= 0) hands[0].splice(idx, 1);
    discard.push(card);
    selected = null;
    if (hands[0].length === 1) messageEl.textContent = 'UNO!';
    if (hands[0].length === 0) {
      winner = 0;
      render();
      return;
    }
    if (card.type === TYPE.WILD4) drawn += 4;
    advanceTurn(0);
  }

  function onRestart() {
    newGame();
  }

  function onPlayersClick(event) {
    const chip = event.target instanceof Element ? event.target.closest('[data-players]') : null;
    if (!chip) return;
    const next = Number(chip.dataset.players);
    if (!PLAYER_OPTIONS.includes(next) || next === playerCount) return;
    playerCount = next;
    try {
      localStorage.setItem(PLAYERS_KEY, String(playerCount));
    } catch {
      /* 忽略隐私模式 */
    }
    newGame();
  }

  function onLevelClick(event) {
    const chip = event.target instanceof Element ? event.target.closest('[data-level]') : null;
    if (!chip) return;
    const next = Number(chip.dataset.level);
    if (![1, 2, 3].includes(next) || next === level) return;
    level = next;
    try {
      localStorage.setItem(LEVEL_KEY, String(level));
    } catch {
      /* 忽略隐私模式 */
    }
    newGame();
  }

  function onUno() {
    if (current !== 0 || hands[0].length !== 1) return;
    unoCalled.add(0);
    messageEl.textContent = 'UNO！你已成功报牌。';
    render();
  }

  function onReport() {
    if (current !== 0 || !pendingUnoReport || pendingUnoReport.player === 0) return;
    applyUnoPenalty(pendingUnoReport.player);
    render();
  }

  function onPass() {
    // 抽到可出的牌但选择不出：结束本回合
    if (!justDrew || busy || winner >= 0 || current !== 0) return;
    justDrew = false;
    advanceTurn(0);
  }

  function onPlayClick() {
    if (current !== 0 || busy || winner >= 0) return;
    if (!selected) return;
    if ((selected.type === TYPE.WILD || selected.type === TYPE.WILD4) && !selected.chosenColor) {
      messageEl.textContent = '请先选择颜色';
      return;
    }
    playCard(0, selected);
  }
  discardEl.addEventListener('click', onCardClick);
  handEl.addEventListener('click', onCardClick);
  drawButton.addEventListener('click', onDraw);
  restartButton.addEventListener('click', onRestart);
  playButton.addEventListener('click', onPlayClick);
  colorsEl.addEventListener('click', onColorPick);
  unoButton.addEventListener('click', onUno);
  reportButton.addEventListener('click', onReport);
  playersEl.addEventListener('click', onPlayersClick);
  levelEl.addEventListener('click', onLevelClick);
  root.querySelector('[data-action="pass"]')?.addEventListener('click', onPass);

  newGame();

  return {
    destroy() {
      destroyed = true;
      if (aiTimerId) clearTimeout(aiTimerId);
      discardEl.removeEventListener('click', onCardClick);
      handEl.removeEventListener('click', onCardClick);
      drawButton.removeEventListener('click', onDraw);
      restartButton.removeEventListener('click', onRestart);
      playButton?.removeEventListener('click', onPlayClick);
      colorsEl.removeEventListener('click', onColorPick);
      unoButton.removeEventListener('click', onUno);
      reportButton.removeEventListener('click', onReport);
      playersEl.removeEventListener('click', onPlayersClick);
      levelEl.removeEventListener('click', onLevelClick);
      root.querySelector('[data-action="pass"]')?.removeEventListener('click', onPass);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return { won: winner === 0, playerCount, level };
    }
  };
}
