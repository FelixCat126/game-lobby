/**
 * 中国跳棋（6 角星·六边形晶格重写版）
 * - 标准 121 格六角星：中央六边形 61 格 + 6 个 10 格角营。
 * - 轴向坐标 (q, r)；移动为 6 个六边方向；跳吃可 BFS 连跳。
 * - 6 名玩家各 10 子，率先全部进入对面角营即胜。
 */

// ---- 六边形几何 ----

const HEX_DIRS = [
  [1, 0],   // +q
  [1, -1],
  [0, -1],
  [-1, 0],  // -q
  [-1, 1],
  [0, 1]
];

const key = (q, r) => `${q},${r}`;

function buildStarCells() {
  const cells = new Set();
  // 中央六边形 |q|,|r|,|s| ≤ 4
  for (let q = -4; q <= 4; q += 1) {
    for (let r = Math.max(-4, -q - 4); r <= Math.min(4, -q + 4); r += 1) {
      cells.add(key(q, r));
    }
  }
  // 6 个角营：4d + i*d + k*p，i=1..4, k=0..i-1（向外张开的三角）
  for (let idx = 0; idx < 6; idx += 1) {
    const [dq, dr] = HEX_DIRS[idx];
    const [pq, pr] = HEX_DIRS[(idx + 2) % 6];
    for (let i = 1; i <= 4; i += 1) {
      for (let k = 0; k < i; k += 1) {
        cells.add(key(4 * dq + i * dq + k * pq, 4 * dr + i * dr + k * pr));
      }
    }
  }
  return cells;
}

const STAR_CELLS = buildStarCells();

// 每名玩家的角营（player i 的营在 HEX_DIRS[i] 方向），目标是正对面玩家的营
function campCells(player) {
  const [dq, dr] = HEX_DIRS[player];
  const [pq, pr] = HEX_DIRS[(player + 2) % 6];
  const cells = [];
  for (let i = 1; i <= 4; i += 1) {
    for (let k = 0; k < i; k += 1) {
      cells.push([4 * dq + i * dq + k * pq, 4 * dr + i * dr + k * pr]);
    }
  }
  return cells;
}

const CAMPS = Array.from({ length: 6 }, (_, player) => campCells(player));
const TARGET_SETS = CAMPS.map((_, player) => new Set(CAMPS[(player + 3) % 6].map(([q, r]) => key(q, r))));

// 渲染映射：错行排布到 17×19 网格
const ROWS = 17;
const COLS = 19;
function toGrid(q, r) {
  return [r + 8, q + 8 + Math.floor((r + 8) / 2)];
}
const GRID_TO_CELL = new Map();
for (const cellKey of STAR_CELLS) {
  const [q, r] = cellKey.split(',').map(Number);
  const [row, col] = toGrid(q, r);
  GRID_TO_CELL.set(`${row}-${col}`, [q, r]);
}

const NAMES = ['绿', '黄', '蓝', '红', '紫', '橙'];
const COLORS = ['#46d697', '#ffd24a', '#4aa8ff', '#ff5d6c', '#b18cff', '#ffb05a'];

function initState() {
  const board = new Map();
  for (const cellKey of STAR_CELLS) board.set(cellKey, null);
  const pieces = [];
  let id = 0;
  for (let player = 0; player < 6; player += 1) {
    for (const [q, r] of CAMPS[player]) {
      const piece = { player, id, q, r, done: false };
      board.set(key(q, r), piece);
      pieces.push(piece);
      id += 1;
    }
  }
  return { board, pieces, current: 0, winner: -1, selected: null };
}

function inBoard(q, r) {
  return STAR_CELLS.has(key(q, r));
}

function isTarget(player, q, r) {
  return TARGET_SETS[player].has(key(q, r));
}

// BFS 连跳：返回从起点可达的所有跳部落点（不含原地）
function jumpReach(state, fromQ, fromR) {
  const visited = new Set([key(fromQ, fromR)]);
  const reachable = new Map();
  const queue = [[fromQ, fromR]];
  while (queue.length > 0) {
    const [q, r] = queue.shift();
    for (const [dq, dr] of HEX_DIRS) {
      const mq = q + dq;
      const mr = r + dr;
      const jq = q + dq * 2;
      const jr = r + dr * 2;
      if (!inBoard(jq, jr)) continue;
      if (state.board.get(key(mq, mr)) === null || state.board.get(key(mq, mr)) === undefined) continue;
      if (!state.board.has(key(jq, jr)) || state.board.get(key(jq, jr)) !== null) continue;
      const landing = key(jq, jr);
      if (visited.has(landing)) continue;
      visited.add(landing);
      reachable.set(landing, { kind: 'jump', to: [jq, jr] });
      queue.push([jq, jr]);
    }
  }
  return [...reachable.values()];
}

function getMoves(state, piece) {
  const moves = [];
  for (const [dq, dr] of HEX_DIRS) {
    const nq = piece.q + dq;
    const nr = piece.r + dr;
    if (!inBoard(nq, nr)) continue;
    if (state.board.get(key(nq, nr)) !== null) continue;
    moves.push({ kind: 'step', to: [nq, nr] });
  }
  moves.push(...jumpReach(state, piece.q, piece.r));
  return moves;
}

function applyMove(state, piece, move) {
  state.board.set(key(piece.q, piece.r), null);
  piece.q = move.to[0];
  piece.r = move.to[1];
  state.board.set(key(piece.q, piece.r), piece);
}

function hexDistance(q1, r1, q2, r2) {
  const dq = q1 - q2;
  const dr = r1 - r2;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
}

function distanceToGoal(player, q, r) {
  return Math.min(...CAMPS[(player + 3) % 6].map(([tq, tr]) => hexDistance(q, r, tq, tr)));
}

function teamDistance(state, player) {
  return state.pieces.filter((piece) => piece.player === player)
    .reduce((sum, piece) => sum + distanceToGoal(player, piece.q, piece.r), 0);
}

function followUpImprovement(state, player) {
  let best = 0;
  const before = teamDistance(state, player);
  for (const piece of state.pieces.filter((p) => p.player === player)) {
    for (const move of getMoves(state, piece)) {
      const from = [piece.q, piece.r];
      applyMove(state, piece, move);
      const gain = before - teamDistance(state, player);
      applyMove(state, piece, { to: from });
      best = Math.max(best, gain);
    }
  }
  return best;
}

export function aiMove(state, level = 2, rng = Math.random) {
  const candidates = state.pieces.filter((p) => p.player === state.current);
  const options = [];
  for (const piece of candidates) {
    for (const move of getMoves(state, piece)) {
      const [tq, tr] = move.to;
      const [sq, sr] = [piece.q, piece.r];
      if (isTarget(state.current, sq, sr) && !isTarget(state.current, tq, tr)) continue;
      const goal = HEX_DIRS[(state.current + 3) % 6];
      const progress = (tq - sq) * goal[0] + (tr - sr) * goal[1];
      options.push({ piece, move, progress });
    }
  }
  if (options.length === 0) return null;

  if (level === 1) {
    // 入门：只考虑不后退的走法，随机挑一个，给玩家追赶空间
    const forward = options.filter((option) => option.progress >= 0);
    const pool = forward.length ? forward : options;
    return pool[Math.floor(rng() * pool.length)];
  }

  let best = null;
  let bestScore = -Infinity;
  for (const option of options) {
    const { piece, move } = option;
    let score;
    if (level === 3) {
      const before = teamDistance(state, state.current);
      const from = [piece.q, piece.r];
      applyMove(state, piece, move);
      const after = teamDistance(state, state.current);
      applyMove(state, piece, { to: from });
      const ownBefore = distanceToGoal(state.current, piece.q, piece.r);
      const ownAfter = distanceToGoal(state.current, move.to[0], move.to[1]);
      score = (before - after) * 5 + (ownBefore - ownAfter) * 8 + (move.kind === 'jump' ? 4 : 0)
        + (isTarget(state.current, move.to[0], move.to[1]) ? 45 : 0) + rng() * 0.05;
    } else {
      score = option.progress + (move.kind === 'jump' ? 0.5 : 0) + rng() * 0.1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = option;
    }
  }
  if (level === 3 && best) {
    const ranked = options.map((option) => {
      const before = teamDistance(state, state.current);
      const from = [option.piece.q, option.piece.r];
      applyMove(state, option.piece, option.move);
      const gain = before - teamDistance(state, state.current);
      applyMove(state, option.piece, { to: from });
      return { option, gain };
    }).sort((a, b) => b.gain - a.gain).slice(0, 6);
    let bestRoute = -Infinity;
    for (const { option, gain } of ranked) {
      const from = [option.piece.q, option.piece.r];
      applyMove(state, option.piece, option.move);
      const follow = followUpImprovement(state, state.current);
      applyMove(state, option.piece, { to: from });
      const route = gain * 5 + follow * 1.2 + (option.move.kind === 'jump' ? 4 : 0);
      if (route > bestRoute) { bestRoute = route; best = option; }
    }
  }
  return best;
}

function checkWin(state) {
  for (let p = 0; p < 6; p += 1) {
    const own = state.pieces.filter((piece) => piece.player === p);
    if (own.every((piece) => isTarget(p, piece.q, piece.r))) return p;
  }
  return -1;
}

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
        <div class="difficulty-chips" data-role="level" role="radiogroup" aria-label="AI 强度"></div>
        <button data-action="end" type="button">跳过/结束</button>
        <button data-action="restart" type="button">重新开始</button>
      </div>

      <div class="cc-board" data-role="board"></div>

      <p class="help" data-role="message">点选自己的棋子再点合法落点；可跳过相邻棋子并连跳；率先 10 子全部进入对面角营即胜。</p>
    </section>
  `;

  const turnEl = root.querySelector('[data-role="turn"]');
  const homeEl = root.querySelector('[data-role="home"]');
  const movesEl = root.querySelector('[data-role="moves"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const boardEl = root.querySelector('[data-role="board"]');
  const messageEl = root.querySelector('[data-role="message"]');
  const levelEl = root.querySelector('[data-role="level"]');
  const LEVEL_KEY = 'lobby:chinese-checkers-level';
  let level = (() => {
    try {
      const saved = Number(localStorage.getItem(LEVEL_KEY));
      return [1, 2, 3].includes(saved) ? saved : 2;
    } catch {
      return 2;
    }
  })();

  let state = initState();
  let moves = 0;
  let busy = false;
  let aiTimerId = 0;
  const HUMAN = 0;

  function renderLevelChips() {
    levelEl.innerHTML = [[1, '入门'], [2, '进阶'], [3, '大师']].map(([value, label]) => `
      <button type="button" role="radio" aria-checked="${value === level}" class="difficulty-chip ${value === level ? 'active' : ''}" data-level="${value}">${label}</button>
    `).join('');
  }

  function render() {
    turnEl.textContent = NAMES[state.current];
    const home = state.pieces.filter((p) => p.player === HUMAN && isTarget(HUMAN, p.q, p.r)).length;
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
    for (let row = 0; row < ROWS; row += 1) {
      for (let col = 0; col < COLS; col += 1) {
        const cell = GRID_TO_CELL.get(`${row}-${col}`);
        if (!cell) {
          cells.push('<div class="cc-cell void"></div>');
          continue;
        }
        const [q, r] = cell;
        const piece = state.board.get(key(q, r));
        const target = state.selected !== null && state.current === HUMAN
          ? getMoves(state, state.pieces.find((p) => p.id === state.selected) ?? { q: 99, r: 99 })
            .some((m) => m.to[0] === q && m.to[1] === r)
          : false;
        const classes = ['cc-cell'];
        if (target) classes.push('target');
        if (piece) {
          const isSelected = state.selected === piece.id;
          if (isSelected) classes.push('selected');
          cells.push(`
            <button type="button" class="cc-cell-piece ${classes.join(' ')}"
              data-r="${r}" data-q="${q}"
              style="background: ${COLORS[piece.player]}"
              aria-label="${NAMES[piece.player]} 棋子"
            >${piece.id + 1}</button>
          `);
        } else {
          cells.push(`<div class="cc-cell ${classes.join(' ')}" data-r="${r}" data-q="${q}"></div>`);
        }
      }
    }
    boardEl.innerHTML = cells.join('');
  }

  function onBoardClick(event) {
    if (state.winner >= 0 || busy || state.current !== HUMAN) return;
    const pieceEl = event.target.closest('.cc-cell-piece');
    if (pieceEl instanceof HTMLElement) {
      const q = Number(pieceEl.dataset.q);
      const r = Number(pieceEl.dataset.r);
      const piece = state.pieces.find((p) => p.q === q && p.r === r);
      if (piece && piece.player === HUMAN) {
        state.selected = state.selected === piece.id ? null : piece.id;
        render();
        return;
      }
    }
    const cellEl = event.target.closest('.cc-cell:not(.cc-cell-piece)');
    if (cellEl instanceof HTMLElement && state.selected !== null) {
      const q = Number(cellEl.dataset.q);
      const r = Number(cellEl.dataset.r);
      const piece = state.pieces.find((p) => p.id === state.selected);
      if (!piece) return;
      const move = getMoves(state, piece).find((mv) => mv.to[0] === q && mv.to[1] === r);
      if (move) {
        applyMove(state, piece, move);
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
      aiTimerId = window.setTimeout(() => {
        aiTimerId = 0;
        if (state.winner >= 0) { busy = false; return; }
        const move = aiMove(state, level);
        if (move) {
          applyMove(state, move.piece, move.move);
          moves += 1;
          const win = checkWin(state);
          if (win >= 0) state.winner = win;
          else nextTurn();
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
    if (aiTimerId) clearTimeout(aiTimerId);
    aiTimerId = 0;
    state = initState();
    moves = 0;
    busy = false;
    messageEl.textContent = '新一局，绿色先走。';
    render();
  }

  function onEnd() {
    if (state.current === HUMAN && state.winner < 0) {
      nextTurn();
    }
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
      /* 忽略 */
    }
    renderLevelChips();
  }

  boardEl.addEventListener('click', onBoardClick);
  levelEl.addEventListener('click', onLevelClick);
  root.querySelector('[data-action="restart"]').addEventListener('click', onRestart);
  root.querySelector('[data-action="end"]').addEventListener('click', onEnd);

  renderLevelChips();
  render();

  return {
    destroy() {
      if (aiTimerId) clearTimeout(aiTimerId);
      boardEl.removeEventListener('click', onBoardClick);
      levelEl.removeEventListener('click', onLevelClick);
      root.querySelector('[data-action="restart"]')?.removeEventListener('click', onRestart);
      root.querySelector('[data-action="end"]')?.removeEventListener('click', onEnd);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return { won: state.winner === 0, moves, level };
    }
  };
}
