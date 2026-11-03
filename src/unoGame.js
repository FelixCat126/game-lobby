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
        <div class="stat-card">
          <span class="label">电脑 1</span>
          <strong data-role="ai1-count">7</strong>
        </div>
        <div class="stat-card">
          <span class="label">电脑 2</span>
          <strong data-role="ai2-count">7</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">你的回合</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="play" type="button">出牌</button>
        <button data-action="draw" type="button">抽牌</button>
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

      <p class="help" data-role="message">跟牌：同色、同数字或同功能；万能可配任意；剩 1 张时会喊「UNO！」</p>
    </section>
  `;

  const handCountEl = root.querySelector('[data-role="hand-count"]');
  const ai1CountEl = root.querySelector('[data-role="ai1-count"]');
  const ai2CountEl = root.querySelector('[data-role="ai2-count"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const discardEl = root.querySelector('[data-role="discard"]');
  const handEl = root.querySelector('[data-role="hand"]');
  const colorsEl = root.querySelector('[data-role="colors"]');
  const playButton = root.querySelector('[data-action="play"]');
  const drawButton = root.querySelector('[data-action="draw"]');
  const restartButton = root.querySelector('[data-action="restart"]');
  const messageEl = root.querySelector('[data-role="message"]');

  let deck = [];
  let discard = [];
  let hands = [[], [], []]; // [玩家, AI1, AI2]
  let current = 0; // 0 玩家, 1/2 AI
  let direction = 1; // 1=顺, -1=逆
  let selected = null;
  let pendingColor = null;
  let drawn = 0; // 当前轮因 +2 / +4 累积抽牌
  let busy = false;
  let winner = -1;
  let skipNext = false;
  let aiTimerId = 0;
  let destroyed = false;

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

  function newGame() {
    if (aiTimerId) clearTimeout(aiTimerId);
    aiTimerId = 0;
    deck = makeDeck();
    hands = [[], [], []];
    for (let p = 0; p < 3; p += 1) {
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
    pendingColor = null;
    selected = null;
    busy = false;
    winner = -1;
    messageEl.textContent = '已开局。你先出。';
    render();
  }

  function render() {
    if (winner >= 0) {
      const names = ['你', '电脑 1', '电脑 2'];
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
    handCountEl.textContent = String(hands[0].length);
    ai1CountEl.textContent = String(hands[1].length);
    ai2CountEl.textContent = String(hands[2].length);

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
    if (!canPlay(card, top)) {
      messageEl.textContent = '这张牌不能跟当前色/数字';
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

    if (hands[player].length === 0) {
      winner = player;
      render();
      return;
    }

    // 触发效果
    let extraSkip = 0;
    if (card.type === TYPE.SKIP) {
      extraSkip = 1;
    } else if (card.type === TYPE.REVERSE) {
      direction = -direction;
    } else if (card.type === TYPE.DRAW2) {
      drawn = 2;
    } else if (card.type === TYPE.WILD4) {
      drawn = 4;
    }

    advanceTurn(player, extraSkip);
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
      const target = ((next % 3) + 3) % 3;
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
    current = ((next % 3) + 3) % 3;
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
    const hand = hands[player];
    const top = discard[discard.length - 1];
    const playable = hand.filter((c) => canPlay(c, top));
    if (playable.length === 0) {
      // 抽牌
      if (deck.length === 0) {
        const t = discard.pop();
        deck = shuffle(discard);
        discard = [t];
      }
      hand.push(deck.pop());
      advanceTurn(player);
      return;
    }
    // 优先出万能 +4，再出 +2/功能，最后普通
    const scoreCard = (c) => {
      if (c.type === TYPE.WILD4) return 100;
      if (c.type === TYPE.WILD) return 50;
      if (c.type === TYPE.DRAW2 || c.type === TYPE.SKIP || c.type === TYPE.REVERSE) return 30;
      if (c.type === TYPE.NUMBER) return c.value;
      return 0;
    };
    playable.sort((a, b) => scoreCard(b) - scoreCard(a));
    const card = playable[0];
    if (card.type === TYPE.WILD || card.type === TYPE.WILD4) {
      // 选 AI 手中颜色最多的
      const colorCount = {};
      for (const c of hand) {
        if (c.color === 'black') continue;
        colorCount[c.color] = (colorCount[c.color] || 0) + 1;
      }
      const best = Object.entries(colorCount).sort((a, b) => b[1] - a[1])[0]?.[0] || 'red';
      card.chosenColor = best;
    }
    playCard(player, card);
  }

  function onDraw() {
    if (busy || winner >= 0 || current !== 0) return;
    if (deck.length === 0) {
      const t = discard.pop();
      deck = shuffle(discard);
      discard = [t];
    }
    hands[0].push(deck.pop());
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
      root.innerHTML = '';
    },
    resize() {}
  };
}
