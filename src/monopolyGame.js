/**
 * 大富翁（Monopoly 简化版）— 2 玩家（人 vs AI）
 * - 16 格环形跑道（简化）：起点 → 几块地 → 机会/命运 → 监狱 → 税 → 终点。
 * - 投骰走格，落在无人地可购买、落在对方地付租金、落在功能格触发事件。
 * - 破产或连过 3 轮=胜。
 */

const PLAYER = { HUMAN: 0, AI: 1 };

const NAMES = ['你', '电脑'];

function createTiles() {
  return [
    { id: 'start', name: '起点', color: '#3a9b6a', type: 'start' },
    { id: 'p1', name: '中山路', price: 60, rent: 30, owner: -1, type: 'street' },
    { id: 'p2', name: '南京路', price: 80, rent: 40, owner: -1, type: 'street' },
    { id: 'chance1', name: '机会', type: 'chance' },
    { id: 'p3', name: '北京路', price: 100, rent: 50, owner: -1, type: 'street' },
    { id: 'p4', name: '淮海路', price: 120, rent: 60, owner: -1, type: 'street' },
    { id: 'tax', name: '所得税', type: 'tax', amount: 100 },
    { id: 'p5', name: '陆家嘴', price: 200, rent: 100, owner: -1, type: 'street' },
    { id: 'p6', name: '世纪大道', price: 220, rent: 110, owner: -1, type: 'street' },
    { id: 'chance2', name: '命运', type: 'chance' },
    { id: 'p7', name: '徐家汇', price: 260, rent: 130, owner: -1, type: 'street' },
    { id: 'p8', name: '静安寺', price: 280, rent: 140, owner: -1, type: 'street' },
    { id: 'jail', name: '监狱', type: 'jail' },
    { id: 'p9', name: '人民广场', price: 300, rent: 150, owner: -1, type: 'street' },
    { id: 'p10', name: '外滩', price: 320, rent: 160, owner: -1, type: 'street' },
    { id: 'park', name: '免费停车', type: 'park' }
  ];
}

const CHANCE_CARDS = [
  { text: '银行股息 +50', effect: (s) => { s.money[s.current] += 50; } },
  { text: '交通罚单 -30', effect: (s) => { s.money[s.current] -= 30; } },
  { text: '直接进监狱！', effect: (s) => { s.positions[s.current] = 12; s.jailTurns[s.current] = 1; } },
  { text: '生日收礼 +100', effect: (s) => { s.money[s.current] += 100; } },
  { text: '过路费全免 1 轮', effect: (s) => { s.freeNext[s.current] = true; } }
];

function newGame() {
  return {
    tiles: createTiles(),
    money: [1500, 1500],
    positions: [0, 0],
    current: PLAYER.HUMAN,
    jailTurns: [0, 0],
    freeNext: [false, false],
    log: ['游戏开始！每人 $1500'],
    over: false,
    winner: -1
  };
}

function rollDice() {
  return [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
}

function move(state, steps) {
  const p = state.current;
  const oldPos = state.positions[p];
  let newPos = (oldPos + steps) % state.tiles.length;
  state.positions[p] = newPos;
  if (newPos < oldPos) {
    state.money[p] += 200; // 经过起点
    state.log.push(`${NAMES[p]} 经过起点，+$200`);
  }
  return newPos;
}

function landOn(state, tileIndex) {
  const tile = state.tiles[tileIndex];
  const p = state.current;
  switch (tile.type) {
    case 'street': {
      if (tile.owner === -1) {
        // 可以购买
        if (state.money[p] >= tile.price) {
          // 玩家/AI 决策
          if (p === PLAYER.HUMAN) {
            state.log.push(`落在 ${tile.name}，$ ${tile.price} 可购买（点击 "购买"）`);
            state.pendingPurchase = tile;
          } else {
            // AI：余额充足就买
            if (state.money[p] >= tile.price + 100) {
              tile.owner = p;
              state.money[p] -= tile.price;
              state.log.push(`电脑 买了 ${tile.name}（$${tile.price}）`);
            } else {
              state.log.push(`电脑放弃购买 ${tile.name}`);
            }
          }
        } else {
          state.log.push(`落在 ${tile.name}，但钱不够买`);
        }
      } else if (tile.owner !== p) {
        // 付租
        const rent = tile.rent;
        if (state.freeNext[p]) {
          state.freeNext[p] = false;
          state.log.push(`${NAMES[p]} 落在 ${tile.name}，免租一次`);
        } else {
          state.money[p] -= rent;
          state.money[tile.owner] += rent;
          state.log.push(`${NAMES[p]} 付租金 $${rent} 给 ${NAMES[tile.owner]}（${tile.name}）`);
          if (state.money[p] <= 0) {
            state.over = true;
            state.winner = tile.owner;
            state.log.push(`${NAMES[p]} 破产！`);
          }
        }
      } else {
        state.log.push(`${NAMES[p]} 落在自己的 ${tile.name}`);
      }
      break;
    }
    case 'chance': {
      const card = CHANCE_CARDS[Math.floor(Math.random() * CHANCE_CARDS.length)];
      state.log.push(`${NAMES[p]} 抽牌: ${card.text}`);
      card.effect(state);
      if (state.money[p] <= 0) {
        state.over = true;
        state.winner = p === PLAYER.HUMAN ? PLAYER.AI : PLAYER.HUMAN;
        state.log.push(`${NAMES[p]} 破产！`);
      }
      break;
    }
    case 'tax': {
      state.money[p] -= tile.amount;
      state.log.push(`${NAMES[p]} 缴税 -$${tile.amount}`);
      if (state.money[p] <= 0) {
        state.over = true;
        state.winner = p === PLAYER.HUMAN ? PLAYER.AI : PLAYER.HUMAN;
      }
      break;
    }
    case 'jail': {
      if (state.jailTurns[p] === 0) {
        state.log.push(`${NAMES[p]} 探监`);
      } else {
        state.jailTurns[p] -= 1;
        state.log.push(`${NAMES[p]} 在监狱里 (剩余 ${state.jailTurns[p]} 轮)`);
        return false; // 跳过移动
      }
      break;
    }
    case 'park':
      state.log.push(`${NAMES[p]} 在免费停车休息`);
      break;
    case 'start':
      // 起点
      break;
  }
  return true;
}

function aiRoll(state) {
  // 简单 AI
  return rollDice();
}

export function createMonopolyGame(root) {
  root.innerHTML = `
    <section class="panel monopoly-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">你的钱</span>
          <strong data-role="player-money">$1500</strong>
        </div>
        <div class="stat-card">
          <span class="label">电脑的钱</span>
          <strong data-role="ai-money">$1500</strong>
        </div>
        <div class="stat-card">
          <span class="label">当前位置</span>
          <strong data-role="position">起点</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">你的回合</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="roll" type="button">掷骰</button>
        <button data-action="buy" type="button">购买</button>
        <button data-action="skip" type="button">不买了</button>
        <button data-action="restart" type="button">重新开始</button>
      </div>

      <div class="mn-board" data-role="board"></div>

      <p class="help" data-role="message">投骰前进。落在无人地可买，对方地要付租，破产出局。</p>
    </section>
  `;

  const playerMoneyEl = root.querySelector('[data-role="player-money"]');
  const aiMoneyEl = root.querySelector('[data-role="ai-money"]');
  const positionEl = root.querySelector('[data-role="position"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const boardEl = root.querySelector('[data-role="board"]');
  const messageEl = root.querySelector('[data-role="message"]');
  const logEl = document.createElement('div');
  logEl.className = 'mn-log';
  root.appendChild(logEl);

  let state = newGame();
  let lastDice = [0, 0];
  let busy = false;

  function render() {
    playerMoneyEl.textContent = `$${state.money[0]}`;
    aiMoneyEl.textContent = `$${state.money[1]}`;
    const tile = state.tiles[state.positions[state.current]];
    positionEl.textContent = tile.name;
    if (state.over) {
      statusEl.textContent = state.winner === 0 ? '你赢了！' : '电脑赢了';
      document.body.dataset.status = 'gameover';
    } else if (busy) {
      statusEl.textContent = '电脑回合…';
    } else {
      statusEl.textContent = state.current === 0 ? '你的回合' : '电脑回合';
      document.body.dataset.status = 'running';
    }

    boardEl.innerHTML = state.tiles.map((tile, i) => {
      const tokens = [0, 1].filter((p) => state.positions[p] === i).map((p) => {
        return `<span class="mn-token ${p === 0 ? 'player' : 'ai'}">${p === 0 ? '我' : '机'}</span>`;
      }).join('');
      const ownerTag = tile.type === 'street' && tile.owner >= 0
        ? `<span class="mn-owner">${NAMES[tile.owner]}</span>`
        : '';
      return `
        <div class="mn-cell mn-${tile.type}" data-tile="${i}">
          <div class="mn-name">${tile.name}</div>
          ${tile.type === 'street' ? `<div class="mn-price">$${tile.price}/$${tile.rent}</div>` : ''}
          ${ownerTag}
          <div class="mn-tokens">${tokens}</div>
        </div>
      `;
    }).join('');

    logEl.innerHTML = state.log.slice(-8).map((line) => `<div>${line}</div>`).join('');
  }

  function onRoll() {
    if (state.over || busy) return;
    if (state.current !== 0) return;
    if (state.pendingPurchase) {
      messageEl.textContent = '请先决定买不买';
      return;
    }
    doRoll(0);
  }

  function doRoll(player) {
    const dice = player === 0 ? rollDice() : aiRoll(state);
    lastDice = dice;
    const steps = dice[0] + dice[1];
    const startTile = state.positions[state.current];
    move(state, steps);
    const tile = state.tiles[state.positions[state.current]];
    messageEl.textContent = `${NAMES[player]} 投出 ${dice[0]}+${dice[1]}=${steps}，落在 ${tile.name}`;
    landOn(state, state.positions[state.current]);
    if (state.over) {
      render();
      return;
    }
    // 决定是否继续
    if (player === 0) {
      render();
    } else {
      busy = false;
      state.current = 0;
      render();
    }
  }

  function aiLoop() {
    if (state.over || busy) return;
    if (state.current !== 1) return;
    busy = true;
    render();
    window.setTimeout(() => {
      doRoll(1);
      if (!state.over) {
        state.current = 0;
        busy = false;
        render();
      }
    }, 800);
  }

  function onBuy() {
    if (state.over) return;
    if (state.current !== 0) return;
    const tile = state.pendingPurchase;
    if (!tile) {
      messageEl.textContent = '当前没有可购买的地';
      return;
    }
    if (state.money[0] < tile.price) {
      messageEl.textContent = '钱不够';
      return;
    }
    tile.owner = 0;
    state.money[0] -= tile.price;
    state.log.push(`你买了 ${tile.name}（$${tile.price}）`);
    state.pendingPurchase = null;
    render();
    // 切换回合
    state.current = 1;
    aiLoop();
  }

  function onSkip() {
    if (state.over) return;
    if (state.current !== 0) return;
    const tile = state.pendingPurchase;
    if (tile) {
      state.log.push(`你放弃购买 ${tile.name}`);
      state.pendingPurchase = null;
    }
    state.current = 1;
    render();
    aiLoop();
  }

  function onRestart() {
    state = newGame();
    busy = false;
    messageEl.textContent = '新一局，开局。';
    render();
  }

  // 监测 current 变化触发 AI
  function tick() {
    if (state.current === 1 && !state.over && !busy) {
      aiLoop();
    }
    if (state.over) {
      // 破产
    }
    requestAnimationFrame(tick);
  }

  boardEl.addEventListener('click', () => {
    // 不响应：仅显示用
  });
  root.querySelector('[data-action="roll"]').addEventListener('click', onRoll);
  root.querySelector('[data-action="buy"]').addEventListener('click', onBuy);
  root.querySelector('[data-action="skip"]').addEventListener('click', onSkip);
  root.querySelector('[data-action="restart"]').addEventListener('click', onRestart);

  render();

  // 监听 current 变化
  setInterval(() => {
    if (state.current === 1 && !state.over && !busy) {
      aiLoop();
    }
  }, 200);

  return {
    destroy() {
      root.querySelector('[data-action="roll"]').removeEventListener('click', onRoll);
      root.querySelector('[data-action="buy"]').removeEventListener('click', onBuy);
      root.querySelector('[data-action="skip"]').removeEventListener('click', onSkip);
      root.querySelector('[data-action="restart"]').removeEventListener('click', onRestart);
      root.innerHTML = '';
    },
    resize() {}
  };
}
