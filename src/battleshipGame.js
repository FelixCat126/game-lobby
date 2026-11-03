/**
 * 海战棋（Battleship）
 * - 10×10 海域，双方各 5 艘战舰（航母5 / 战列4 / 巡洋3 / 潜艇3 / 驱逐2），随机布阵可重摆。
 * - 轮流开火，命中不加分但会提示「击沉」；先击沉对方全部战舰者胜。
 * - AI 采用跳格搜索 + 命中追击策略，有一定推理能力但可被击败。
 */

const SIZE = 10;
const FLEET = [
  { name: '航母', size: 5 },
  { name: '战列舰', size: 4 },
  { name: '巡洋舰', size: 3 },
  { name: '潜艇', size: 3 },
  { name: '驱逐舰', size: 2 }
];

const COL_LABELS = 'ABCDEFGHIJ'.split('');

function emptyBoard() {
  return Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => ({ ship: -1, hit: false })));
}

function placeFleet() {
  const board = emptyBoard();
  const ships = [];

  FLEET.forEach((spec, index) => {
    let placed = false;
    while (!placed) {
      const horizontal = Math.random() < 0.5;
      const x = Math.floor(Math.random() * (horizontal ? SIZE - spec.size + 1 : SIZE));
      const y = Math.floor(Math.random() * (horizontal ? SIZE : SIZE - spec.size + 1));
      const cells = [];
      let ok = true;
      for (let i = 0; i < spec.size; i += 1) {
        const cx = horizontal ? x + i : x;
        const cy = horizontal ? y : y + i;
        if (board[cy][cx].ship !== -1) {
          ok = false;
          break;
        }
        cells.push({ x: cx, y: cy });
      }
      if (!ok) continue;
      cells.forEach((cell) => {
        board[cell.y][cell.x].ship = index;
      });
      ships.push({ name: spec.name, size: spec.size, cells, hits: 0, sunk: false });
      placed = true;
    }
  });

  return { board, ships };
}

export function createBattleshipGame(root) {
  root.innerHTML = `
    <section class="panel battleship-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">敌方残舰</span>
          <strong data-role="enemy-left">5</strong>
        </div>
        <div class="stat-card">
          <span class="label">我方残舰</span>
          <strong data-role="player-left">5</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">布阵中</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="redeploy" type="button">重新布阵</button>
        <button data-action="restart" type="button">重开战局</button>
      </div>

      <div class="sea-grids">
        <section class="sea-side">
          <h3>敌 方 海 域 <small>点击开火</small></h3>
          <div class="sea-board" data-role="enemy"></div>
        </section>
        <section class="sea-side">
          <h3>我 方 海 域 <small>敌方会进攻这里</small></h3>
          <div class="sea-board" data-role="player"></div>
        </section>
      </div>

      <p class="help" data-role="log">部署你的舰队，满意后点击敌区任意格子打响第一炮。</p>
    </section>
  `;

  const enemyGridEl = root.querySelector('[data-role="enemy"]');
  const playerGridEl = root.querySelector('[data-role="player"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const enemyLeftEl = root.querySelector('[data-role="enemy-left"]');
  const playerLeftEl = root.querySelector('[data-role="player-left"]');
  const logEl = root.querySelector('[data-role="log"]');
  const redeployButton = root.querySelector('[data-action="redeploy"]');
  const restartButton = root.querySelector('[data-action="restart"]');

  let player = null;
  let enemy = null;
  let phase = 'deploy'; // deploy | player-turn | enemy-turn | over
  let aiQueue = []; // AI 命中后的追击候选
  let aiParity = Math.random() < 0.5 ? 0 : 1;
  let turnCount = 0;

  function shipsLeft(side) {
    const { ships } = side;
    return ships.filter((ship) => !ship.sunk).length;
  }

  function log(text) {
    logEl.textContent = text;
  }

  function deploy() {
    player = placeFleet();
    enemy = placeFleet();
    phase = 'deploy';
    aiQueue = [];
    turnCount = 0;
    aiParity = Math.random() < 0.5 ? 0 : 1;
    log('部署你的舰队，满意后点击敌区任意格子打响第一炮。');
    render();
  }

  function startBattle() {
    phase = 'player-turn';
    log('战斗开始！点击敌方海域开火。');
    render();
  }

  function shipAt(side, x, y) {
    const idx = side.board[y][x].ship;
    return idx >= 0 ? side.ships[idx] : null;
  }

  function fire(defender, x, y) {
    const cell = defender.board[y][x];
    if (cell.hit) return null;
    cell.hit = true;
    if (cell.ship >= 0) {
      const ship = defender.ships[cell.ship];
      ship.hits += 1;
      if (ship.hits >= ship.size && !ship.sunk) {
        ship.sunk = true;
        return { result: 'sunk', ship };
      }
      return { result: 'hit', ship };
    }
    return { result: 'miss' };
  }

  function playerFire(x, y) {
    if (phase !== 'player-turn') return;
    if (enemy.board[y][x].hit) {
      log('这一格已经打过，换一个位置。');
      return;
    }
    if (phase === 'deploy') startBattle();
    turnCount += 1;
    const outcome = fire(enemy, x, y);
    if (outcome?.result === 'sunk') {
      log(`命中！击沉敌方「${outcome.ship.name}」！`);
    } else if (outcome?.result === 'hit') {
      log('命中敌舰！继续火力压制。');
    } else {
      log('未命中，轮到敌方开火…');
    }
    render();

    if (shipsLeft(enemy) === 0) {
      phase = 'over';
      log(`全歼敌方舰队！你用了 ${turnCount} 发炮弹取得胜利。`);
      statusEl.textContent = '大获全胜';
      document.body.dataset.status = 'gameover';
      render();
      return;
    }

    if (outcome?.result === 'miss') {
      phase = 'enemy-turn';
      render();
      aiTimerId = window.setTimeout(enemyFire, 700);
    }
  }

  function enemyCandidates() {
    // 追击队列优先
    const queued = aiQueue.filter(({ x, y }) => !player.board[y][x].hit);
    if (queued.length > 0) return [queued[0]];
    const pool = [];
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        if (player.board[y][x].hit) continue;
        if ((x + y) % 2 !== aiParity) continue; // 跳格搜索
        pool.push({ x, y });
      }
    }
    if (pool.length === 0) {
      for (let y = 0; y < SIZE; y += 1) {
        for (let x = 0; x < SIZE; x += 1) {
          if (!player.board[y][x].hit) pool.push({ x, y });
        }
      }
    }
    return pool;
  }

  function enemyFire() {
    if (phase !== 'enemy-turn') return;
    const candidates = enemyCandidates();
    if (candidates.length === 0) return;
    const target = candidates[Math.floor(Math.random() * candidates.length)];
    const outcome = fire(player, target.x, target.y);

    if (outcome?.result === 'sunk') {
      log(`我方「${outcome.ship.name}」被击沉！`);
      aiQueue = [];
    } else if (outcome?.result === 'hit') {
      log(`我方舰队在 ${COL_LABELS[target.x]}${target.y + 1} 被命中！`);
      // 将命中点四周加入追击队列
      const around = [
        { x: target.x + 1, y: target.y },
        { x: target.x - 1, y: target.y },
        { x: target.x, y: target.y + 1 },
        { x: target.x, y: target.y - 1 }
      ].filter(({ x, y }) => x >= 0 && x < SIZE && y >= 0 && y < SIZE && !player.board[y][x].hit);
      aiQueue = [...around, ...aiQueue];
    } else {
      log(`敌方炮弹 ${COL_LABELS[target.x]}${target.y + 1} 落空。`);
    }

    render();

    if (shipsLeft(player) === 0) {
      phase = 'over';
      log('我方舰队全军覆没…点击「重开战局」卷土重来。');
      statusEl.textContent = '战败';
      document.body.dataset.status = 'gameover';
      render();
      return;
    }

    phase = 'player-turn';
    render();
  }

  function renderGrid(container, side, isEnemyView) {
    const head = `<span class="sea-corner"></span>${COL_LABELS.map((l) => `<span class="sea-label">${l}</span>`).join('')}`;
    const rows = [head];
    for (let y = 0; y < SIZE; y += 1) {
      let row = `<span class="sea-label">${y + 1}</span>`;
      for (let x = 0; x < SIZE; x += 1) {
        const cell = side.board[y][x];
        const ship = cell.ship >= 0 ? side.ships[cell.ship] : null;
        const showShip = !isEnemyView || (ship && ship.sunk);
        const classes = ['sea-cell'];
        if (showShip && cell.ship >= 0) classes.push('ship');
        if (cell.hit) classes.push(cell.ship >= 0 ? 'hit' : 'miss');
        if (ship && ship.sunk) classes.add('sunk');
        const actionable = isEnemyView && (phase === 'player-turn' || phase === 'deploy') && !cell.hit;
        if (actionable) classes.push('targetable');
        row += `
          <button
            type="button"
            class="${classes.join(' ')}"
            data-x="${x}" data-y="${y}"
            ${actionable || !isEnemyView ? '' : 'disabled'}
            aria-label="${COL_LABELS[x]}${y + 1}"
          ></button>
        `;
      }
      rows.push(`<span class="sea-row">${row}</span>`);
    }
    container.innerHTML = rows.join('');
    void shipAt;
  }

  function render() {
    renderGrid(enemyGridEl, enemy, true);
    renderGrid(playerGridEl, player, false);
    enemyLeftEl.textContent = String(shipsLeft(enemy));
    playerLeftEl.textContent = String(shipsLeft(player));
    if (phase !== 'over') {
      statusEl.textContent = phase === 'deploy' ? '布阵中' : phase === 'player-turn' ? '轮到你开火' : '敌方开火中…';
      document.body.dataset.status = 'running';
    }
    redeployButton.disabled = phase !== 'deploy';
  }

  function onEnemyClick(event) {
    const cell = event.target.closest('.sea-cell');
    if (!(cell instanceof HTMLButtonElement)) return;
    if (phase === 'deploy') startBattle();
    playerFire(Number(cell.dataset.x), Number(cell.dataset.y));
  }

  let aiTimerId = 0;

  function onRestart() {
    if (aiTimerId) clearTimeout(aiTimerId);
    aiTimerId = 0;
    deploy();
  }

  enemyGridEl.addEventListener('click', onEnemyClick);
  redeployButton.addEventListener('click', deploy);
  restartButton.addEventListener('click', onRestart);

  deploy();

  return {
    destroy() {
      enemyGridEl.removeEventListener('click', onEnemyClick);
      redeployButton.removeEventListener('click', deploy);
      restartButton.removeEventListener('click', onRestart);
      if (aiTimerId) clearTimeout(aiTimerId);
      root.innerHTML = '';
    },
    resize() {}
  };
}
