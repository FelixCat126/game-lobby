/**
 * 中国跳棋进阶版（6 人飞行跳棋）
 * - 6 角星形棋盘，跨 6 行；每方 10 颗棋子。
 * - 普通走：相邻 1 格；跳走：跳过 1 颗己方或对方棋子落到空位（可连跳）。
 * - 全部 10 颗入到对角终点区即胜。
 */

const ROWS = 19; // 6 边星形尺寸
const COLS = 13;

const STAR = (() => {
  // 6 角星形状：6 个三角各 4 行
  const cells = [];
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      if (isStarCell(r, c)) cells.push([r, c]);
    }
  }
  return cells;
})();

function isStarCell(r, c) {
  // 六角星 6 角各 4 行：内框 1..3 列 + 中线 + 三角扩散
  if (r < 4) {
    if (c < 4 - r || c > 8 + r) return false;
  } else if (r < 10) {
    if (c < r - 9 || c > 21 - r) return false;
  } else if (r < 15) {
    if (c < 4 - (r - 18) || c > 8 + (r - 18)) return false;
  } else {
    if (c < r - 9 || c > 21 - r) return false;
  }
  return true;
}

const CORNER_BASE = {
  0: [[0, 0], [0, 1], [0, 2], [0, 3], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [3, 0]],
  1: [[0, 9], [0, 10], [0, 11], [0, 12], [1, 10], [1, 11], [1, 12], [2, 11], [2, 12], [3, 12]],
  2: [[15, 0], [16, 0], [17, 0], [18, 0], [15, 1], [16, 1], [16, 2], [15, 3], [16, 3], [15, 4]],
  3: [[15, 12], [16, 12], [17, 12], [18, 12], [15, 11], [16, 11], [16, 10], [15, 9], [16, 9], [15, 8]],
  4: [[4, 0], [4, 1], [5, 0], [5, 1], [6, 0], [6, 1], [7, 0], [7, 1], [8, 0], [8, 1]],
  5: [[10, 12], [10, 11], [11, 12], [11, 11], [12, 12], [12, 11], [13, 12], [13, 11], [14, 12], [14, 11]]
};

const TARGETS = {
  0: CORNER_BASE[3],
  1: CORNER_BASE[2],
  2: CORNER_BASE[1],
  3: CORNER_BASE[0],
  4: CORNER_BASE[5],
  5: CORNER_BASE[4]
};

const DIRS = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
  [-1, -1], [-1, 1], [1, -1], [1, 1]
];

function initState() {
  const board = {};
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      board[`${r}-${c}`] = null;
    }
  }
  const pieces = [];
  let id = 0;
  for (let player = 0; player < 6; player += 1) {
    for (const [r, c] of CORNER_BASE[player]) {
      board[`${r}-${c}`] = { player, id: id++ };
      pieces.push({ player, id, r, c, done: false });
    }
  }
  return { board, pieces, current: 0, winner: -1, selected: null };
}

function isTarget(player, r, c) {
  for (const [tr, tc] of TARGETS[player]) {
    if (tr === r && tc === c) return true;
  }
  return false;
}

function inBoard(r, c) {
  return r >= 0 && r < ROWS && c >= 0 && c < COLS && isStarCell(r, c);
}

function getMoves(state, piece) {
  const moves = [];
  // 普通走
  for (const [dr, dc] of DIRS) {
    const nr = piece.r + dr;
    const nc = piece.c + dc;
    if (!inBoard(nr, nc)) continue;
    if (state.board[`${nr}-${nc}`] !== null) continue;
    moves.push({ kind: 'step', to: [nr, nc] });
  }
  // 跳走
  for (const [dr, dc] of DIRS) {
    const mr = piece.r + dr;
    const mc = piece.c + dc;
    const jr = piece.r + dr * 2;
    const jc = piece.c + dc * 2;
    if (!inBoard(mr, mc)) continue;
    if (state.board[`${mr}-${mc}`] === null) continue;
    if (!inBoard(jr, jc)) continue;
    if (state.board[`${jr}-${jc}`] !== null) continue;
    moves.push({ kind: 'jump', to: [jr, nc === undefined ? jc : jc] });
  }
  // 连跳省略
  return moves;
}

function applyMove(state, piece, move) {
  state.board[`${piece.r}-${piece.c}`] = null;
  piece.r = move.to[0];
  piece.c = move.to[1];
  state.board[`${piece.r}-${piece.c}`] = piece;
}

function aiMove(state) {
  const movable = state.pieces.filter((p) => p.player === state.current && !p.done);
  for (const piece of movable) {
    const moves = getMoves(state, piece);
    if (moves.length > 0) {
      // 优先走到自己目标
      const targetMove = moves.find((m) => isTarget(state.current, m.to[0], m.to[1]));
      if (targetMove) return { piece, move: targetMove };
      return { piece, move: moves[0] };
    }
  }
  return null;
}

function checkWin(state) {
  for (let p = 0; p < 6; p += 1) {
    if (state.pieces.filter((piece) => piece.player === p).every((piece) => isTarget(p, piece.r, piece.c))) {
      return p;
    }
  }
  return -1;
}

const NAMES = ['绿', '黄', '蓝', '红', '紫', '橙'];
const COLORS = ['#46d697', '#ffd24a', '#4aa8ff', '#ff5d6c', '#b18cff', '#ffb05a'];

export function createChineseCheckersGame(root) {
  root.innerHTML = `
    <section class="panel cc-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">当前</span>
          <strong data-role="turn">绿</strong>
        </div>
        <div class="stat-card">
          <span class="label">已归位</span>
          <strong data-role="home">0/10</strong>
        </div>
        <div class="stat-card">
          <span class="label">步数</span>
          <strong data-role="moves">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">你的回合</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="end" type="button">跳过/结束</button>
        <button data-action="restart" type="button">重新开始</button>
      </div>

      <div class="cc-board" data-role="board"></div>

      <p class="help" data-role="message">点选自己的棋子再点合法落点；可跳过相邻棋子（任意颜色）实现连跳；率先全部归位即胜。</p>
    </section>
  `;

  const turnEl = root.querySelector('[data-role="turn"]');
  const homeEl = root.querySelector('[data-role="home"]');
  const movesEl = root.querySelector('[data-role="moves"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const boardEl = root.querySelector('[data-role="board"]');
  const messageEl = root.querySelector('[data-role="message"]');

  let state = initState();
  let moves = 0;
  let busy = false;
  const HUMAN = 0; // 玩家是绿队

  function render() {
    turnEl.textContent = NAMES[state.current];
    const home = state.pieces.filter((p) => p.player === HUMAN && isTarget(HUMAN, p.r, p.c)).length;
    homeEl.textContent = `${home}/10`;
    movesEl.textContent = String(moves);
    if (state.winner >= 0) {
      statusEl.textContent = `${NAMES[state.winner]} 胜！`;
      document.body.dataset.status = 'gameover';
    } else if (busy) {
      statusEl.textContent = 'AI 思考中…';
    } else if (state.current === HUMAN) {
      statusEl.textContent = '你的回合';
    } else {
      statusEl.textContent = '对手回合';
    }

    boardEl.style.setProperty('--cc-cols', String(COLS));
    const cells = [];
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        if (!inBoard(r, c)) {
          cells.push(`<div class="cc-cell void"></div>`);
          continue;
        }
        const piece = state.board[`${r}-${c}`];
        const target = isTarget(state.current, r, c);
        const classes = ['cc-cell'];
        if (target) classes.push('target');
        if (piece) {
          const isSelected = state.selected === piece.id;
          if (isSelected) classes.push('selected');
          cells.push(`
            <button type="button" class="cc-cell-piece ${classes.join(' ')}"
              data-r="${r}" data-c="${c}" data-piece-id="${piece.id}"
              style="background: ${COLORS[piece.player]}"
              aria-label="${NAMES[piece.player]} 棋子"
            >${piece.id + 1}</button>
          `);
        } else {
          cells.push(`<div class="cc-cell ${classes.join(' ')}" data-r="${r}" data-c="${c}"></div>`);
        }
      }
    }
    boardEl.innerHTML = cells.join('');
  }

  function onBoardClick(event) {
    if (state.winner >= 0 || busy || state.current !== HUMAN) return;
    const pieceEl = event.target.closest('.cc-cell-piece');
    if (pieceEl instanceof HTMLElement) {
      const id = Number(pieceEl.dataset.pieceId);
      const piece = state.pieces.find((p) => p.id === id);
      if (piece && piece.player === HUMAN) {
        state.selected = id;
        render();
        return;
      }
    }
    const cellEl = event.target.closest('.cc-cell:not(.cc-cell-piece)');
    if (cellEl instanceof HTMLElement && state.selected !== null) {
      const r = Number(cellEl.dataset.r);
      const c = Number(cellEl.dataset.c);
      const piece = state.pieces.find((p) => p.id === state.selected);
      if (!piece) return;
      const moves = getMoves(state, piece);
      const m = moves.find((mv) => mv.to[0] === r && mv.to[1] === c);
      if (m) {
        applyMove(state, piece, m);
        moves += 1;
        const win = checkWin(state);
        if (win >= 0) {
          state.winner = win;
        } else {
          nextTurn();
        }
        state.selected = null;
        render();
      }
    }
  }

  function nextTurn() {
    state.current = (state.current + 1) % 6;
    state.selected = null;
    if (state.current !== HUMAN) {
      busy = true;
      render();
      window.setTimeout(() => {
        // AI 走一步
        const move = aiMove(state);
        if (move) {
          applyMove(state, move.piece, move.move);
          moves += 1;
          const win = checkWin(state);
          if (win >= 0) {
            state.winner = win;
          } else {
            nextTurn();
          }
        } else {
          nextTurn();
        }
        busy = false;
        render();
      }, 600);
    } else {
      render();
    }
  }

  function onRestart() {
    state = initState();
    moves = 0;
    busy = false;
    messageEl.textContent = '新一局，绿色先走。';
    render();
  }

  function onEnd() {
    if (state.current === HUMAN) {
      nextTurn();
    }
  }

  boardEl.addEventListener('click', onBoardClick);
  root.querySelector('[data-action="restart"]').addEventListener('click', onRestart);
  root.querySelector('[data-action="end"]').addEventListener('click', onEnd);

  render();

  return {
    destroy() {
      boardEl.removeEventListener('click', onBoardClick);
      root.querySelector('[data-action="restart"]')?.removeEventListener('click', onRestart);
      root.querySelector('[data-action="end"]')?.removeEventListener('click', onEnd);
      root.innerHTML = '';
    },
    resize() {}
  };
}
