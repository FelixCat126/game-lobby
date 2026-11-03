/**
 * 蛇梯棋（Snakes & Ladders）
 * - 经典 100 格棋盘：踩梯子直冲上层，遇蛇滑回低处。
 * - 你 vs 电脑轮流掷骰；必须恰好落在第 100 格，超出部分回弹。
 * - 掷骰与走子均有动画，事件栏播报梯子 / 蛇 / 回弹。
 */

const SIZE = 10;

const LADDERS = new Map([
  [4, 14], [9, 31], [20, 38], [28, 84], [35, 44], [40, 59], [51, 67], [63, 81], [71, 91]
]);

const SNAKES = new Map([
  [17, 7], [54, 34], [62, 19], [64, 60], [87, 24], [93, 73], [95, 75], [98, 79]
]);

/** 格子序号（1-100）→ 显示行列。返回 {row, col}，row 0 为最上一行。 */
function cellCoords(num) {
  const rank = Math.floor((num - 1) / SIZE); // 0 = 最底行
  const offset = (num - 1) % SIZE;
  const col = rank % 2 === 0 ? offset : SIZE - 1 - offset;
  const row = SIZE - 1 - rank;
  return { row, col };
}

const DICE_PIPS = {
  1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8]
};

function animateDie(el, finalValue, onDone) {
  el.classList.add('rolling');
  let ticks = 0;
  const timer = window.setInterval(() => {
    ticks += 1;
    const value = ticks < 6 ? 1 + Math.floor(Math.random() * 6) : finalValue;
    el.innerHTML = Array.from({ length: 9 }, (_, cell) =>
      DICE_PIPS[value].includes(cell) ? '<i class="pip"></i>' : '<i></i>').join('');
    if (ticks >= 6) {
      clearInterval(timer);
      el.classList.remove('rolling');
      onDone(finalValue);
    }
  }, 70);
}

export function createSnakesLaddersGame(root) {
  root.innerHTML = `
    <section class="panel snake-ladder-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">你的位置</span>
          <strong data-role="player-pos">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">电脑位置</span>
          <strong data-role="ai-pos">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">你的回合</strong>
        </div>
      </section>

      <div class="actions">
        <button class="die-roll-button" data-action="roll" type="button">
          <span class="die" data-role="die">
            ${Array.from({ length: 9 }, (_, cell) => DICE_PIPS[1].includes(cell) ? '<i class="pip"></i>' : '<i></i>').join('')}
          </span>
          掷骰
        </button>
        <span class="actions-spacer"></span>
        <button data-action="restart" type="button">重新开始</button>
      </div>

      <div class="board-area sl-area">
        <div class="sl-board" data-role="board"></div>
      </div>

      <p class="help" data-role="log">掷骰前进；踏上梯子直达顶端，踩到蛇尾滑落。须恰好抵达第 100 格，超出的步数会往回走。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const dieEl = root.querySelector('[data-role="die"]');
  const rollButton = root.querySelector('[data-action="roll"]');
  const restartButton = root.querySelector('[data-action="restart"]');
  const playerPosEl = root.querySelector('[data-role="player-pos"]');
  const aiPosEl = root.querySelector('[data-role="ai-pos"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const logEl = root.querySelector('[data-role="log"]');

  let positions = { player: 0, ai: 0 };
  let busy = false;
  let over = false;

  function log(text) {
    logEl.textContent = text;
  }

  function renderBoard() {
    const cells = [];
    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        const rank = SIZE - 1 - row;
        const offset = rank % 2 === 0 ? col : SIZE - 1 - col;
        const num = rank * SIZE + offset + 1;
        const snake = SNAKES.get(num);
        const ladder = LADDERS.get(num);
        const marker = snake
          ? `<span class="sl-mark snake" title="蛇：滑到 ${snake}">🐍${snake}</span>`
          : ladder
            ? `<span class="sl-mark ladder" title="梯子：升到 ${ladder}">🪜${ladder}</span>`
            : '';
        const tokens = [
          positions.player === num ? '<i class="sl-token player"></i>' : '',
          positions.ai === num ? '<i class="sl-token ai"></i>' : ''
        ].join('');
        const isStart = num === 1;
        const isEnd = num === 100;
        cells.push(`
          <div class="sl-cell ${isStart ? 'start' : ''} ${isEnd ? 'end' : ''}" data-cell="${num}">
            <span class="sl-num">${num}</span>
            ${marker}
            <span class="sl-tokens">${tokens}</span>
          </div>
        `);
      }
    }
    boardEl.innerHTML = cells.join('');
  }

  function render() {
    renderBoard();
    playerPosEl.textContent = String(positions.player);
    aiPosEl.textContent = String(positions.ai);
    rollButton.disabled = busy || over;
  }

  function applySnakeLadder(side, from) {
    if (SNAKES.has(from)) {
      const to = SNAKES.get(from);
      positions[side] = to;
      log(`${side === 'player' ? '你' : '电脑'}踩到蛇了！从 ${from} 滑落到 ${to}。`);
      return true;
    }
    if (LADDERS.has(from)) {
      const to = LADDERS.get(from);
      positions[side] = to;
      log(`${side === 'player' ? '你' : '电脑'}踏上梯子！从 ${from} 升到 ${to}。`);
      return true;
    }
    return false;
  }

  function moveToken(side, steps, done) {
    const start = positions[side];
    let target = start + steps;
    if (target > 100) {
      target = 200 - target; // 回弹
    }
    const path = [];
    for (let p = start + 1; p <= Math.min(100, start + steps); p += 1) path.push(p);
    if (target < Math.min(100, start + steps)) {
      for (let p = 99; p >= target; p -= 1) path.push(p);
    }

    let i = 0;
    const timer = window.setInterval(() => {
      positions[side] = path[i];
      render();
      i += 1;
      if (i >= path.length) {
        clearInterval(timer);
        done(target);
      }
    }, 150);
  }

  function takeTurn(side) {
    busy = true;
    render();
    const value = 1 + Math.floor(Math.random() * 6);
    animateDie(dieEl, value, () => {
      const start = positions[side];
      const bounced = start + value > 100;
      moveToken(side, value, (landed) => {
        if (bounced) {
          log(`${side === 'player' ? '你' : '电脑'}掷出 ${value} 点，冲过终点回弹到 ${landed}。`);
        } else {
          log(`${side === 'player' ? '你' : '电脑'}掷出 ${value} 点，前进到 ${landed}。`);
        }
        applySnakeLadder(side, landed);
        render();
        if (positions[side] === 100) {
          over = true;
          busy = false;
          log(`${side === 'player' ? '你' : '电脑'}率先抵达终点${side === 'player' ? '，获胜！🎉' : '，你输了…'}。`);
          statusEl.textContent = side === 'player' ? '你赢了' : '电脑获胜';
          document.body.dataset.status = 'gameover';
          render();
          return;
        }
        endTurn(side);
      });
    });
  }

  function endTurn(side) {
    busy = false;
    if (!over) {
      statusEl.textContent = side === 'player' ? '电脑回合' : '你的回合';
    }
    render();
    if (!over && side === 'player') {
      aiTimerId = window.setTimeout(() => takeTurn('ai'), 650);
    }
  }

  let aiTimerId = 0;

  function restart() {
    if (aiTimerId) clearTimeout(aiTimerId);
    aiTimerId = 0;
    positions = { player: 0, ai: 0 };
    busy = false;
    over = false;
    statusEl.textContent = '你的回合';
    document.body.dataset.status = 'running';
    log('掷骰前进；踏上梯子直达顶端，踩到蛇尾滑落。');
    render();
  }

  function onRoll() {
    if (busy || over) return;
    takeTurn('player');
  }

  rollButton.addEventListener('click', onRoll);
  restartButton.addEventListener('click', restart);

  render();

  return {
    destroy() {
      rollButton.removeEventListener('click', onRoll);
      restartButton.removeEventListener('click', restart);
      if (aiTimerId) clearTimeout(aiTimerId);
      root.innerHTML = '';
    },
    resize() {}
  };
}
