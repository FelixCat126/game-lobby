/**
 * 斗兽棋（Animal Chess / Jungle）
 * - 8×7 棋盘，中间两行是河；象不能入水，鼠可入水并可阻止象过河。
 * - 8 件：象 8 / 狮 7 / 虎 6 / 豹 5 / 狼 4 / 狗 3 / 猫 2 / 鼠 1。
 * - 吃子规则：等级高吃低 + 鼠能吃象（特殊）；不能跨河（鼠例外）。
 * - 跳河：狮虎可横/竖越河（中间有鼠阻挡则不能跳）。
 * - 入门级 AI：随机合法着。
 */

const ROWS = 7;
const COLS = 9;

const PIECE_RANK = { elephant: 8, lion: 7, tiger: 6, leopard: 5, wolf: 4, dog: 3, cat: 2, mouse: 1 };
const RANK_LABEL = { 8: '象', 7: '狮', 6: '虎', 5: '豹', 4: '狼', 3: '狗', 2: '猫', 1: '鼠' };
const PIECE_NAMES = { elephant: '大象', lion: '狮子', tiger: '老虎', leopard: '花豹', wolf: '狼', dog: '狗', cat: '猫', mouse: '鼠' };

function createInitialBoard() {
  const board = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  // 红方（下方）：8 列 [狮, 虎, 豹, 狼, 狗, 猫, 鼠] 不放象，岸 4 个空
  // 布局：红方底线 = 鼠 猫 狼 豹 虎 狮 （6 件），前 1 行 = 狗 / 象 / 鼠
  // 为简化：红方底线 [狮, 虎, 豹, 狼, 狗, 猫, 鼠] + 前行 [狗] 跳过
  // 标准开局（红方坐下方）：
  board[6] = [null, 'lion', 'tiger', 'leopard', 'wolf', 'dog', 'cat', 'mouse', null];
  board[5] = ['elephant', null, null, null, null, null, null, null, 'elephant'];
  // 蓝方（上方）：镜像
  board[0] = [null, 'mouse', 'cat', 'dog', 'wolf', 'leopard', 'tiger', 'lion', null];
  board[1] = ['elephant', null, null, null, null, null, null, null, 'elephant'];
  return board;
}

function isInRiver(r, c) {
  // 河在 row 2, 3
  return r === 2 || r === 3;
}

function canEnterWater(piece) {
  return piece === 'mouse';
}

function getOpponentAt(target) {
  // 简易 AI：吃最高等级的对方
  const enemies = target.filter((p) => p && PIECE_RANK[p] !== undefined);
  if (enemies.length === 0) return null;
  // 鼠能吃象
  if (enemies.includes('mouse') && !enemies.includes('elephant')) return 'mouse';
  return enemies.sort((a, b) => PIECE_RANK[b] - PIECE_RANK[a])[0];
}

function getValidMoves(board, r, c) {
  const piece = board[r][c];
  if (!piece) return [];
  const rank = PIECE_RANK[piece];
  const moves = [];
  // 普通 4 向
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of dirs) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
    if (isInRiver(nr, nc) && !canEnterWater(piece)) continue;
    // 狮虎可跳河
    if ((piece === 'lion' || piece === 'tiger') && isInRiver(nr, nc)) {
      // 河对岸有鼠阻挡则不能跳
      const betweenR = r + dr / 2;
      const betweenC = c + dc / 2;
      if (isInRiver(betweenR, betweenC) && board[betweenR][betweenC]) {
        continue;
      }
    }
    const target = board[nr][nc];
    if (!target) {
      moves.push([nr, nc]);
    } else {
      // 鼠在水中，象不能吃
      if (isInRiver(nr, nc) && piece === 'elephant') continue;
      // 等级比较
      if (PIECE_RANK[target] < rank) {
        // 特殊：象不能吃鼠（鼠能吃象，但象等级高不能吃鼠）
        if (piece === 'elephant' && target === 'mouse') continue;
        // 鼠不能吃象除非鼠在陆上（鼠可入水）
        if (piece === 'mouse' && target === 'elephant' && isInRiver(r, c)) continue;
        moves.push([nr, nc]);
      }
    }
  }
  return moves;
}

function isGameOver(board) {
  for (let c = 0; c < COLS; c += 1) {
    if (board[6][c] === 'mouse') return 'red'; // 蓝方鼠入红方底 = 红方胜（红方阻止）
    if (board[0][c] === 'mouse') return 'blue';
  }
  return null;
}

function aiTurn(board) {
  // 简易：枚举蓝方所有合法着，挑一个吃子的
  const moves = [];
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const piece = board[r][c];
      if (!piece) continue;
      const isBlue = (r === 0 || r === 1) || (r === 0 || r === 1);
      if (!(r === 0 || r === 1)) continue;
      const vm = getValidMoves(board, r, c);
      for (const [nr, nc] of vm) {
        const isCapture = board[nr][nc] !== null;
        moves.push({ from: [r, c], to: [nr, nc], capture: isCapture });
      }
    }
  }
  if (moves.length === 0) return null;
  // 优先吃子
  moves.sort((a, b) => (b.capture ? 1 : 0) - (a.capture ? 1 : 0));
  return moves[Math.floor(Math.random() * Math.min(3, moves.length))];
}

function hasLegalMove(board, isRed) {
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const piece = board[r][c];
      if (!piece) continue;
      const inRed = (r === 5 || r === 6);
      if (isRed !== inRed) continue;
      if (getValidMoves(board, r, c).length > 0) return true;
    }
  }
  return false;
}

export function createJungleGame(root) {
  root.innerHTML = `
    <section class="panel jungle-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">红方被吃</span>
          <strong data-role="red-lost">0/8</strong>
        </div>
        <div class="stat-card">
          <span class="label">蓝方被吃</span>
          <strong data-role="blue-lost">0/8</strong>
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

      <p class="help">红方下蓝方上。点选己方棋子再点合法落点；河中不可入（鼠除外），狮虎可越河（中间无鼠阻挡）。</p>
    </section>
  `;

  const redLostEl = root.querySelector('[data-role="red-lost"]');
  const blueLostEl = root.querySelector('[data-role="blue-lost"]');
  const turnEl = root.querySelector('[data-role="turn"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const boardEl = root.querySelector('[data-role="board"]');

  let board = createInitialBoard();
  let selected = null;
  let legalMoves = [];
  let redLost = 0;
  let blueLost = 0;
  let isRedTurn = true;
  let gameOver = false;
  let busy = false;

  function pieceAt(r, c) {
    return board[r][c];
  }

  function isInRed(piece, r) {
    return r >= 5; // 红方在下方（行 5、6）
  }

  function render() {
    let redCount = 0, blueCount = 0;
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const p = board[r][c];
        if (!p) continue;
        if (isRed(p, r)) redCount += 1;
        else blueCount += 1;
      }
    }
    redLostEl.textContent = `${8 - redCount}/8`;
    blueLostEl.textContent = `${8 - blueCount}/8`;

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
        if (selected && selected[0] === r && selected[1] === c) classes.push('selected');
        const isLegal = legalMoves.some((m) => m[0] === r && m[1] === c);
        if (isLegal) classes.push('legal');
        const isInRedHalf = isRed(null, r) ? (r >= 5) : (r <= 1);
        if (r === 3 || r === 4) classes.push('river');
        const pieceLabel = p ? `${RANK_LABEL[PIECE_RANK[p]]}` : '';
        const redBlue = p ? (isInRed(p, r) ? 'red' : 'blue') : '';
        cells.push(`<button type="button" class="${classes.join(' ')}" data-r="${r}" data-c="${c}" ${p ? '' : (isLegal ? '' : 'disabled')}>
          <span class="jungle-piece ${redBlue}">${pieceLabel}</span>
        </button>`);
      }
      rows.push(`<div class="jungle-row" data-row="${r}">${cells.join('')}</div>`);
    }
    boardEl.innerHTML = rows.join('');
  }

  function onCellClick(event) {
    if (gameOver || busy || !isRedTurn) return;
    const btn = event.target.closest('.jungle-cell');
    if (!(btn instanceof HTMLElement)) return;
    const r = Number(btn.dataset.r);
    const c = Number(btn.dataset.c);
    if (Number.isNaN(r) || Number.isNaN(c)) return;

    if (selected) {
      const isLegal = legalMoves.some((m) => m[0] === r && m[1] === c);
      if (isLegal) {
        doMove(selected, [r, c]);
        return;
      }
      // 切换选择
      selected = null;
      legalMoves = [];
    }

    const p = pieceAt(r, c);
    if (p && isInRed(p, r)) {
      selected = [r, c];
      legalMoves = getValidMoves(board, r, c);
    } else {
      selected = null;
      legalMoves = [];
    }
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
      if (isInRed(captured, fr)) blueLost += 1;
      else redLost += 1;
    }
    selected = null;
    legalMoves = [];

    // 胜负：鼠入对方底
    if (board[0][tc] === 'mouse' && isInRed(piece, fr)) {
      gameOver = true;
      isRedTurn = false;
      render();
      return;
    }
    if (board[6][tc] === 'mouse' && !isInRed(piece, fr)) {
      gameOver = true;
      isRedTurn = true;
      render();
      return;
    }

    // 全灭
    if (redLost >= 8) {
      gameOver = true;
      isRedTurn = false;
      render();
      return;
    }
    if (blueLost >= 8) {
      gameOver = true;
      isRedTurn = true;
      render();
      return;
    }

    isRedTurn = !isRedTurn;
    render();
    if (!gameOver) aiTurnLoop();
  }

  function aiTurnLoop() {
    busy = true;
    render();
    window.setTimeout(() => {
      const move = aiTurn(board);
      if (!move) {
        // 蓝方无子可走 → 红方胜
        gameOver = true;
        isRedTurn = true;
        busy = false;
        render();
        return;
      }
      doMove(move.from, move.to);
      busy = false;
    }, 600);
  }

  function onRestart() {
    board = createInitialBoard();
    selected = null;
    legalMoves = [];
    redLost = 0;
    blueLost = 0;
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
      boardEl.removeEventListener('click', onCellClick);
      root.querySelector('[data-action="restart"]').removeEventListener('click', onRestart);
      root.innerHTML = '';
    },
    resize() {}
  };
}
