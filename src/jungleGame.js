/**
 * 斗兽棋（Animal Chess / Jungle）— 标准规则重写版
 * - 7 列 × 9 行：中央河道（2 行×2 片），兽穴 + 陷阱。
 * - 每方 8 件：象8 狮7 虎6 豹5 狼4 狗3 猫2 鼠1。
 * - 等级高或同级可吃；鼠吃象（鼠须在陆上）；象不吃鼠。
 * - 狮虎可直线越河（对岸或路径上有鼠阻挡则不能）；鼠可入河，入河后不可吃岸上象。
 * - 胜负：进入对方兽穴，或吃光对方全部棋子。
 */

const ROWS = 9;
const COLS = 7;

const PIECE_RANK = { elephant: 8, lion: 7, tiger: 6, leopard: 5, wolf: 4, dog: 3, cat: 2, mouse: 1 };
const RANK_LABEL = { 8: '象', 7: '狮', 6: '虎', 5: '豹', 4: '狼', 3: '狗', 2: '猫', 1: '鼠' };

const DENS = { blue: [0, 3], red: [8, 3] };
const TRAPS = new Set(['0,2', '0,4', '1,3', '8,2', '8,4', '7,3']);
const RIVERS = new Set(['3,1', '3,2', '3,4', '3,5', '4,1', '4,2', '4,4', '4,5', '5,1', '5,2', '5,4', '5,5']);

function isInRiver(r, c) {
  return RIVERS.has(`${r},${c}`);
}

function isOwnDen(side, r, c) {
  return DENS[side][0] === r && DENS[side][1] === c;
}

function createInitialBoard() {
  const board = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  const place = (side, list) => {
    for (const [r, c, type] of list) board[r][c] = { type, side };
  };
  // 蓝（上）：标准布局；红（下）：180° 镜像
  place('blue', [
    [0, 1, 'lion'], [0, 5, 'tiger'],
    [1, 1, 'dog'], [1, 3, 'cat'], [1, 5, 'leopard'],
    [2, 0, 'rat'], [2, 2, 'wolf'], [2, 4, 'leopard'], [2, 6, 'elephant']
  ]);
  place('red', [
    [8, 5, 'lion'], [8, 1, 'tiger'],
    [7, 5, 'dog'], [7, 3, 'cat'], [7, 1, 'leopard'],
    [6, 6, 'rat'], [6, 4, 'wolf'], [6, 2, 'leopard'], [6, 0, 'elephant']
  ]);
  return board;
}

function canSwim(type) {
  return type === 'mouse';
}

function getValidMoves(board, r, c) {
  const piece = board[r][c];
  if (!piece) return [];
  const { type, side } = piece;
  const rank = PIECE_RANK[type];
  const moves = [];
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const targets = [];
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
    if (isInRiver(nr, nc)) {
      if (!canSwim(type)) {
        // 狮虎跳河：沿方向越过连续河格，落在对岸
        if (type !== 'lion' && type !== 'tiger') continue;
        let jr = nr;
        let jc = nc;
        let blocked = false;
        while (jr >= 0 && jr < ROWS && jc >= 0 && jc < COLS && isInRiver(jr, jc)) {
          const occupant = board[jr][jc];
          if (occupant && occupant.type === 'mouse') blocked = true;
          jr += dr;
          jc += dc;
        }
        if (blocked || jr < 0 || jr >= ROWS || jc < 0 || jc >= COLS) continue;
        targets.push([jr, jc]);
      } else {
        targets.push([nr, nc]);
      }
    } else {
      targets.push([nr, nc]);
    }
    for (const [tr, tc] of targets) {
      if (isOwnDen(side, tr, tc)) continue; // 不能进自家兽穴
      const occupant = board[tr][tc];
      if (occupant) {
        if (occupant.side === side) continue;
        const inWater = isInRiver(tr, tc);
        const selfInWater = isInRiver(r, c);
        if (inWater !== selfInWater) continue; // 水陆不能互吃
        if (type === 'elephant' && occupant.type === 'mouse') continue;
        if (type === 'mouse' && occupant.type === 'elephant' && selfInWater) continue;
        const defenderRank = PIECE_RANK[occupant.type];
        // 陷阱：对方陷阱中的棋子等级视为 0，任何己方棋子可捕食
        const defenderEffective = TRAPS.has(`${tr},${tc}`) && occupant.side !== side ? 0 : defenderRank;
        if (rank < defenderEffective) continue;
        moves.push([tr, tc]);
      } else {
        moves.push([tr, tc]);
      }
    }
  }
  return moves;
}

function countSide(board, side) {
  let count = 0;
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const piece = board[r][c];
      if (piece && piece.side === side) count += 1;
    }
  }
  return count;
}

function allMovesFor(board, side) {
  const moves = [];
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const piece = board[r][c];
      if (!piece || piece.side !== side) continue;
      for (const to of getValidMoves(board, r, c)) {
        moves.push({ from: [r, c], to, capture: board[to[0]][to[1]] !== null });
      }
    }
  }
  return moves;
}

function aiPickMove(board) {
  const moves = allMovesFor(board, 'blue');
  if (moves.length === 0) return null;
  const scored = moves.map((move) => {
    const [tr, tc] = move.to;
    const target = board[tr][tc];
    const [fr, fc] = move.from;
    let score = Math.random();
    if (target) score += 5 + PIECE_RANK[target.type];
    // 优先逼近红方兽穴
    score += (8 - Math.abs(tr - DENS.red[0])) * 0.1 + Math.abs(tc - DENS.red[1]) * -0.05;
    // 避免送入对方陷阱旁的高等级子被白吃：轻量启发，略过
    void fr; void fc;
    return { move, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].move;
}

export function createJungleGame(root) {
  root.innerHTML = `
    <section class="panel jungle-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">蓝方被吃</span>
          <strong data-role="blue-lost">0/8</strong>
        </div>
        <div class="stat-card">
          <span class="label">红方被吃</span>
          <strong data-role="red-lost">0/8</strong>
        </div>
        <div class="stat-card">
          <span class="label">回合</span>
          <strong data-role="turn">红</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">红方</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="restart" type="button">重新开局</button>
      </div>

      <div class="jungle-board" data-role="board"></div>

      <p class="help">红方先行。等级高或同级可吃；鼠吃象、象不吃鼠；鼠可入河并阻挡狮虎跳河；进入对方兽穴或吃光对方即胜。</p>
    </section>
  `;

  const blueLostEl = root.querySelector('[data-role="blue-lost"]');
  const redLostEl = root.querySelector('[data-role="red-lost"]');
  const turnEl = root.querySelector('[data-role="turn"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const boardEl = root.querySelector('[data-role="board"]');

  let board = createInitialBoard();
  let selected = null;
  let legalMoves = [];
  let blueLost = 0;
  let redLost = 0;
  let isRedTurn = true;
  let gameOver = false;
  let busy = false;
  let aiTimerId = 0;

  function checkGameEnd() {
    if (blueLost >= 8) return 'red';
    if (redLost >= 8) return 'blue';
    for (const [side, [dr, dc]] of Object.entries(DENS)) {
      const occupant = board[dr][dc];
      if (occupant && occupant.side !== side) return occupant.side;
    }
    if (allMovesFor(board, 'blue').length === 0 && isRedTurn === false) return 'red';
    if (allMovesFor(board, 'red').length === 0 && isRedTurn === true) return 'blue';
    return null;
  }

  function render() {
    const redCount = countSide(board, 'red');
    const blueCount = countSide(board, 'blue');
    blueLostEl.textContent = `${8 - blueCount}/8`;
    redLostEl.textContent = `${8 - redCount}/8`;

    if (gameOver) {
      turnEl.textContent = isRedTurn ? '红' : '蓝';
      statusEl.textContent = isRedTurn ? '红方胜！' : '蓝方胜！';
      document.body.dataset.status = 'gameover';
    } else if (busy) {
      turnEl.textContent = '蓝';
      statusEl.textContent = 'AI 思考中…';
      document.body.dataset.status = 'running';
    } else {
      turnEl.textContent = isRedTurn ? '红' : '蓝';
      statusEl.textContent = isRedTurn ? '红方落子' : '蓝方落子';
      document.body.dataset.status = 'running';
    }

    const rows = [];
    for (let r = 0; r < ROWS; r += 1) {
      const cells = [];
      for (let c = 0; c < COLS; c += 1) {
        const p = board[r][c];
        const classes = ['jungle-cell'];
        if (isInRiver(r, c)) classes.push('river');
        if (DENS.blue[0] === r && DENS.blue[1] === c) classes.push('den');
        if (DENS.red[0] === r && DENS.red[1] === c) classes.push('den');
        if (TRAPS.has(`${r},${c}`)) classes.push('trap');
        if (selected && selected[0] === r && selected[1] === c) classes.push('selected');
        if (legalMoves.some((m) => m[0] === r && m[1] === c)) classes.push('legal');
        const pieceLabel = p ? RANK_LABEL[PIECE_RANK[p.type]] : '';
        const sideClass = p ? p.side : '';
        cells.push(`<button type="button" class="${classes.join(' ')}" data-r="${r}" data-c="${c}" ${p || legalMoves.some((m) => m[0] === r && m[1] === c) ? '' : 'disabled'}>
          <span class="jungle-piece ${sideClass}">${pieceLabel}</span>
        </button>`);
      }
      rows.push(`<div class="jungle-row" data-row="${r}">${cells.join('')}</div>`);
    }
    boardEl.innerHTML = rows.join('');
  }

  let winner = null;

  function finishGame(winSide) {
    gameOver = true;
    winner = winSide;
    isRedTurn = winner === 'red'; // 结束后用「轮到谁」的位置显示胜方
    render();
  }

  function doMove(from, to) {
    const [fr, fc] = from;
    const [tr, tc] = to;
    const piece = board[fr][fc];
    const captured = board[tr][tc];
    board[tr][tc] = piece;
    board[fr][fc] = null;
    if (captured) {
      if (captured.side === 'red') redLost += 1;
      else blueLost += 1;
    }
    selected = null;
    legalMoves = [];
    render();

    const result = checkGameEnd();
    if (result) {
      finishGame(result);
      return;
    }

    isRedTurn = !isRedTurn;
    render();
    if (!isRedTurn) aiTurnLoop();
  }

  function aiTurnLoop() {
    busy = true;
    render();
    aiTimerId = window.setTimeout(() => {
      aiTimerId = 0;
      if (gameOver) { busy = false; return; }
      const move = aiPickMove(board);
      if (!move) {
        busy = false;
        finishGame('red');
        return;
      }
      busy = false;
      doMove(move.from, move.to);
    }, 600);
  }

  function onCellClick(event) {
    if (gameOver || busy || !isRedTurn) return;
    const btn = event.target.closest('.jungle-cell');
    if (!(btn instanceof HTMLElement)) return;
    const r = Number(btn.dataset.r);
    const c = Number(btn.dataset.c);
    if (Number.isNaN(r) || Number.isNaN(c)) return;

    if (selected) {
      const move = legalMoves.find((m) => m[0] === r && m[1] === c);
      if (move) {
        doMove(selected, move);
        return;
      }
      selected = null;
      legalMoves = [];
    }

    const p = board[r][c];
    if (p && p.side === 'red') {
      selected = [r, c];
      legalMoves = getValidMoves(board, r, c);
    } else {
      selected = null;
      legalMoves = [];
    }
    render();
  }

  function onRestart() {
    if (aiTimerId) clearTimeout(aiTimerId);
    aiTimerId = 0;
    board = createInitialBoard();
    selected = null;
    legalMoves = [];
    blueLost = 0;
    redLost = 0;
    isRedTurn = true;
    gameOver = false;
    busy = false;
    document.body.dataset.status = 'running';
    render();
  }

  boardEl.addEventListener('click', onCellClick);
  root.querySelector('[data-action="restart"]').addEventListener('click', onRestart);

  render();

  return {
    destroy() {
      if (aiTimerId) clearTimeout(aiTimerId);
      boardEl.removeEventListener('click', onCellClick);
      root.querySelector('[data-action="restart"]')?.removeEventListener('click', onRestart);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return { won: gameOver && winner === 'red' }; // 玩家执红
    }
  };
}
