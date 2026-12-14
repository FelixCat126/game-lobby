/**
 * 斗兽棋（Animal Chess / Jungle）
 * - 7 列 × 9 行，每方标准 8 子；红方先行，蓝方由 AI 操作。
 * - 鼠可入河并阻挡狮虎跳河；鼠吃岸上的象，象不吃鼠。
 * - 棋子位于对方陷阱时等级为 0；进入对方兽穴或吃光对方获胜。
 *
 * 规则与 AI 均为不依赖 DOM 的纯函数，搜索始终在棋盘副本上进行。
 */

export const ROWS = 9;
export const COLS = 7;

export const PIECE_RANK = Object.freeze({
  elephant: 8, lion: 7, tiger: 6, leopard: 5, wolf: 4, dog: 3, cat: 2, mouse: 1
});
const RANK_LABEL = { 8: '象', 7: '狮', 6: '虎', 5: '豹', 4: '狼', 3: '狗', 2: '猫', 1: '鼠' };
const MATERIAL = { elephant: 1000, lion: 880, tiger: 820, leopard: 640, wolf: 570, dog: 470, cat: 400, mouse: 520 };
const WIN_SCORE = 1_000_000;

export const DENS = Object.freeze({ blue: Object.freeze([0, 3]), red: Object.freeze([8, 3]) });
export const TRAPS = new Set(['0,2', '0,4', '1,3', '8,2', '8,4', '7,3']);
export const RIVERS = new Set([
  '3,1', '3,2', '3,4', '3,5',
  '4,1', '4,2', '4,4', '4,5',
  '5,1', '5,2', '5,4', '5,5'
]);
const TRAP_OWNER = new Map([
  ['0,2', 'blue'], ['0,4', 'blue'], ['1,3', 'blue'],
  ['8,2', 'red'], ['8,4', 'red'], ['7,3', 'red']
]);
const DIRECTIONS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

const otherSide = (side) => side === 'blue' ? 'red' : 'blue';
const inBounds = (r, c) => r >= 0 && r < ROWS && c >= 0 && c < COLS;

export function isInRiver(r, c) {
  return RIVERS.has(`${r},${c}`);
}

export function isOwnDen(side, r, c) {
  const den = DENS[side];
  return Boolean(den && den[0] === r && den[1] === c);
}

/** 陷阱属于靠近它的那一方；只有身处对方陷阱才降级。 */
export function effectiveRank(piece, r, c) {
  if (!piece) return 0;
  const owner = TRAP_OWNER.get(`${r},${c}`);
  return owner && owner !== piece.side ? 0 : PIECE_RANK[piece.type];
}

export function createInitialBoard() {
  const board = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  const place = (side, list) => {
    for (const [r, c, type] of list) board[r][c] = { type, side };
  };
  // 蓝（上）标准布局；红（下）严格旋转 180°。
  place('blue', [
    [0, 0, 'lion'], [0, 6, 'tiger'],
    [1, 1, 'dog'], [1, 5, 'cat'],
    [2, 0, 'mouse'], [2, 2, 'leopard'], [2, 4, 'wolf'], [2, 6, 'elephant']
  ]);
  place('red', [
    [8, 6, 'lion'], [8, 0, 'tiger'],
    [7, 5, 'dog'], [7, 1, 'cat'],
    [6, 6, 'mouse'], [6, 4, 'leopard'], [6, 2, 'wolf'], [6, 0, 'elephant']
  ]);
  return board;
}

export function cloneBoard(board) {
  return board.map((row) => row.map((piece) => piece ? { ...piece } : null));
}

export function canSwim(type) {
  return type === 'mouse';
}

export function getValidMoves(board, r, c) {
  if (!inBounds(r, c) || !board[r] || !board[r][c]) return [];
  const piece = board[r][c];
  const { type, side } = piece;
  const moves = [];

  for (const [dr, dc] of DIRECTIONS) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(nr, nc)) continue;

    let tr = nr;
    let tc = nc;
    if (isInRiver(nr, nc) && !canSwim(type)) {
      if (type !== 'lion' && type !== 'tiger') continue;
      let blocked = false;
      while (inBounds(tr, tc) && isInRiver(tr, tc)) {
        const occupant = board[tr][tc];
        if (occupant?.type === 'mouse') blocked = true;
        tr += dr;
        tc += dc;
      }
      if (blocked || !inBounds(tr, tc)) continue;
    }

    if (isOwnDen(side, tr, tc)) continue;
    const occupant = board[tr][tc];
    if (occupant) {
      if (occupant.side === side) continue;
      const targetInWater = isInRiver(tr, tc);
      const sourceInWater = isInRiver(r, c);
      if (targetInWater !== sourceInWater) continue; // 水陆不能互吃。
      if (type === 'elephant' && occupant.type === 'mouse') continue;
      const mouseBeatsElephant = type === 'mouse' && occupant.type === 'elephant' && !sourceInWater;
      if (type === 'mouse' && occupant.type === 'elephant' && sourceInWater) continue;
      if (!mouseBeatsElephant && effectiveRank(piece, r, c) < effectiveRank(occupant, tr, tc)) continue;
    }
    moves.push([tr, tc]);
  }
  return moves;
}

export function countSide(board, side) {
  let count = 0;
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      if (board[r][c]?.side === side) count += 1;
    }
  }
  return count;
}

export function allMovesFor(board, side) {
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

// 简短别名便于其他纯逻辑测试/调用方使用。
export const allMoves = allMovesFor;

/** 返回新棋盘，不改动传入棋盘或棋子对象。 */
export function applyMove(board, move) {
  const next = cloneBoard(board);
  const [fr, fc] = move.from;
  const [tr, tc] = move.to;
  next[tr][tc] = next[fr][fc];
  next[fr][fc] = null;
  return next;
}

export function getWinner(board) {
  for (const [side, [r, c]] of Object.entries(DENS)) {
    const occupant = board[r][c];
    if (occupant && occupant.side !== side) return occupant.side;
  }
  if (countSide(board, 'blue') === 0) return 'red';
  if (countSide(board, 'red') === 0) return 'blue';
  return null;
}

export function hasImmediateDenWin(board, side) {
  const [dr, dc] = DENS[otherSide(side)];
  return allMovesFor(board, side).some((move) => move.to[0] === dr && move.to[1] === dc);
}

function denDistance(r, c, side) {
  const [dr, dc] = DENS[otherSide(side)];
  return Math.abs(dr - r) + Math.abs(dc - c);
}

function sideEvaluation(board, side) {
  const enemy = otherSide(side);
  let score = 0;
  let enemyMouse = false;
  let enemyElephant = false;
  let nearestAttacker = 99;
  const [ownDenR, ownDenC] = DENS[side];

  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const piece = board[r][c];
      if (!piece) continue;
      if (piece.side === side) continue;
      if (piece.type === 'mouse') enemyMouse = true;
      if (piece.type === 'elephant') enemyElephant = true;
      nearestAttacker = Math.min(nearestAttacker, Math.abs(r - ownDenR) + Math.abs(c - ownDenC));
    }
  }

  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const piece = board[r][c];
      if (!piece || piece.side !== side) continue;
      score += MATERIAL[piece.type];
      const distance = denDistance(r, c, side);
      score += (10 - distance) * (piece.type === 'lion' || piece.type === 'tiger' ? 18 : 11);
      if (TRAP_OWNER.get(`${r},${c}`) === enemy) score -= MATERIAL[piece.type] * 0.35;
      if (Math.abs(r - ownDenR) + Math.abs(c - ownDenC) === 1) score += 28;
      if (piece.type === 'mouse' && enemyElephant) score += 150;
      if (piece.type === 'elephant' && enemyMouse) score -= 90;
    }
  }

  // 对方越接近兽穴惩罚越重，一步进穴是显著危险。
  if (nearestAttacker < 99) score -= Math.max(0, 6 - nearestAttacker) * 42;
  if (nearestAttacker === 1) score -= 650;
  return score;
}

export function evaluateBoard(board, side) {
  return sideEvaluation(board, side) - sideEvaluation(board, otherSide(side));
}

function moveOrderScore(board, move, side) {
  const [fr, fc] = move.from;
  const [tr, tc] = move.to;
  const piece = board[fr][fc];
  const target = board[tr][tc];
  const [enemyDenR, enemyDenC] = DENS[otherSide(side)];
  let score = 0;
  if (tr === enemyDenR && tc === enemyDenC) score += 10_000_000;
  if (target) {
    score += 100_000 + MATERIAL[target.type] * 20 - MATERIAL[piece.type];
    if (piece.type === 'mouse' && target.type === 'elephant') score += 30_000;
  }
  score += (denDistance(fr, fc, side) - denDistance(tr, tc, side)) * 45;
  if (TRAP_OWNER.get(`${tr},${tc}`) === otherSide(side)) score -= 900;
  if (TRAP_OWNER.get(`${fr},${fc}`) === otherSide(side)) score += 180;
  return score;
}

function orderedMoves(board, side, moves = allMovesFor(board, side)) {
  return moves.map((move, index) => ({ move, index, score: moveOrderScore(board, move, side) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.move);
}

function createSearchContext(options, level) {
  const defaultNodes = level === 3 ? 60_000 : 12_000;
  const requestedNodes = Number(options.nodeBudget);
  const nodeBudget = Number.isFinite(requestedNodes) && requestedNodes > 0
    ? Math.floor(requestedNodes)
    : defaultNodes;
  const requestedTime = Number(options.timeLimitMs);
  const timeLimitMs = level === 3
    ? (Number.isFinite(requestedTime) && requestedTime >= 0 ? requestedTime : 280)
    : 0;
  const now = typeof options.now === 'function' ? options.now : Date.now;
  const started = now();
  return {
    nodes: 0,
    nodeBudget,
    deadline: timeLimitMs > 0 ? started + timeLimitMs : Infinity,
    now,
    aborted: false,
    stop() {
      if (this.nodes >= this.nodeBudget) {
        this.aborted = true;
        return true;
      }
      if (this.deadline !== Infinity && (this.nodes & 15) === 0 && this.now() >= this.deadline) {
        this.aborted = true;
        return true;
      }
      return false;
    }
  };
}

function minimax(board, turn, depth, alpha, beta, perspective, context, ply) {
  const winner = getWinner(board);
  if (winner) return winner === perspective ? WIN_SCORE - ply : -WIN_SCORE + ply;
  if (depth <= 0) return evaluateBoard(board, perspective);
  if (context.stop()) return evaluateBoard(board, perspective);
  context.nodes += 1;

  const moves = orderedMoves(board, turn);
  if (moves.length === 0) return turn === perspective ? -WIN_SCORE + ply : WIN_SCORE - ply;
  const maximizing = turn === perspective;
  let best = maximizing ? -Infinity : Infinity;

  for (const move of moves) {
    const child = applyMove(board, move);
    const value = minimax(child, otherSide(turn), depth - 1, alpha, beta, perspective, context, ply + 1);
    if (context.aborted) return value;
    if (maximizing) {
      best = Math.max(best, value);
      alpha = Math.max(alpha, best);
    } else {
      best = Math.min(best, value);
      beta = Math.min(beta, best);
    }
    if (alpha >= beta) break;
  }
  return best;
}

function searchRoot(board, side, depth, moves, context) {
  let bestMove = null;
  let bestValue = -Infinity;
  let alpha = -Infinity;
  for (const move of moves) {
    const child = applyMove(board, move);
    const value = minimax(child, otherSide(side), depth - 1, alpha, Infinity, side, context, 1);
    if (context.aborted) break;
    if (value > bestValue) {
      bestValue = value;
      bestMove = move;
    }
    alpha = Math.max(alpha, bestValue);
  }
  return { move: bestMove, completed: !context.aborted };
}

function normalizeLevel(level) {
  return [1, 2, 3].includes(Number(level)) ? Number(level) : 2;
}

/**
 * 为指定方选步。level 1 为轻量随机启发，level 2 为预算内 2–3 ply，
 * level 3 为限时迭代加深 alpha-beta。options 支持 rng、nodeBudget、
 * timeLimitMs、maxDepth、now；timeLimitMs: 0 可用于纯节点预算的确定性测试。
 */
export function aiPickMove(board, level = 2, side = 'blue', options = {}) {
  if (side && typeof side === 'object') {
    options = side;
    side = options.side ?? 'blue';
  }
  level = normalizeLevel(level);
  if (side !== 'blue' && side !== 'red') side = 'blue';
  const legal = allMovesFor(board, side);
  if (legal.length === 0) return null;
  const ordered = orderedMoves(board, side, legal);

  // 所有档位都不会错过已经摆在眼前的进穴胜着。
  const [denR, denC] = DENS[otherSide(side)];
  const immediate = ordered.find((move) => move.to[0] === denR && move.to[1] === denC);
  if (immediate) return immediate;

  if (level === 1) {
    const rng = typeof options.rng === 'function' ? options.rng : Math.random;
    const scored = ordered.map((move) => ({
      move,
      score: moveOrderScore(board, move, side) * 0.01 + rng() * 5
    })).sort((a, b) => b.score - a.score);
    return scored[0].move;
  }

  // 若存在能避免对手下一手直接进穴的走法，搜索只在这些走法中选择。
  // 这既保证浅层/超时安全，也让守穴优先于普通吃子和推进。
  const enemy = otherSide(side);
  const safe = ordered.filter((move) => {
    const child = applyMove(board, move);
    return getWinner(child) === side || !hasImmediateDenWin(child, enemy);
  });
  const candidates = safe.length > 0 ? safe : ordered;

  if (level === 2) {
    const context = createSearchContext(options, level);
    const depth = candidates.length <= 16 ? 3 : 2;
    const result = searchRoot(board, side, depth, candidates, context);
    return result.move ?? candidates[0] ?? null;
  }

  const context = createSearchContext(options, level);
  const requestedDepth = Number(options.maxDepth);
  const maxDepth = Number.isInteger(requestedDepth) && requestedDepth > 0
    ? Math.min(6, requestedDepth)
    : 4;
  let best = candidates[0] ?? null;
  for (let depth = 1; depth <= maxDepth; depth += 1) {
    const result = searchRoot(board, side, depth, candidates, context);
    if (!result.completed) break;
    if (result.move) best = result.move;
    if (context.stop()) break;
  }
  return best;
}

export function createJungleGame(root) {
  root.innerHTML = `
    <section class="panel jungle-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card"><span class="label">蓝方被吃</span><strong data-role="blue-lost">0/8</strong></div>
        <div class="stat-card"><span class="label">红方被吃</span><strong data-role="red-lost">0/8</strong></div>
        <div class="stat-card"><span class="label">回合</span><strong data-role="turn">红</strong></div>
        <div class="stat-card"><span class="label">状态</span><strong data-role="status" class="status-badge">红方</strong></div>
      </section>

      <div class="actions">
        <div class="difficulty-chips" data-role="level" role="radiogroup" aria-label="AI 强度"></div>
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
  const levelEl = root.querySelector('[data-role="level"]');
  const LEVEL_KEY = 'lobby:jungle-level';
  let level = (() => {
    try {
      const saved = Number(localStorage.getItem(LEVEL_KEY));
      return [1, 2, 3].includes(saved) ? saved : 2;
    } catch {
      return 2;
    }
  })();

  let board = createInitialBoard();
  let selected = null;
  let legalMoves = [];
  let isRedTurn = true;
  let gameOver = false;
  let winner = null;
  let busy = false;
  let aiTimerId = 0;

  function renderLevelChips() {
    levelEl.innerHTML = [[1, '入门'], [2, '进阶'], [3, '大师']].map(([value, label]) => `
      <button type="button" role="radio" aria-checked="${value === level}" class="difficulty-chip ${value === level ? 'active' : ''}" data-level="${value}">${label}</button>
    `).join('');
  }

  function checkGameEnd() {
    const result = getWinner(board);
    if (result) return result;
    const side = isRedTurn ? 'red' : 'blue';
    return allMovesFor(board, side).length === 0 ? otherSide(side) : null;
  }

  function render() {
    blueLostEl.textContent = `${8 - countSide(board, 'blue')}/8`;
    redLostEl.textContent = `${8 - countSide(board, 'red')}/8`;

    if (gameOver) {
      turnEl.textContent = winner === 'red' ? '红' : '蓝';
      statusEl.textContent = winner === 'red' ? '红方胜！' : '蓝方胜！';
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
        const piece = board[r][c];
        const classes = ['jungle-cell'];
        if (isInRiver(r, c)) classes.push('river');
        if (isOwnDen('blue', r, c) || isOwnDen('red', r, c)) classes.push('den');
        if (TRAPS.has(`${r},${c}`)) classes.push('trap');
        if (selected?.[0] === r && selected?.[1] === c) classes.push('selected');
        const isLegal = legalMoves.some((move) => move[0] === r && move[1] === c);
        if (isLegal) classes.push('legal');
        cells.push(`<button type="button" class="${classes.join(' ')}" data-r="${r}" data-c="${c}" ${piece || isLegal ? '' : 'disabled'}>
          <span class="jungle-piece ${piece ? piece.side : ''}">${piece ? RANK_LABEL[PIECE_RANK[piece.type]] : ''}</span>
        </button>`);
      }
      rows.push(`<div class="jungle-row" data-row="${r}">${cells.join('')}</div>`);
    }
    boardEl.innerHTML = rows.join('');
  }

  function finishGame(winSide) {
    gameOver = true;
    winner = winSide;
    isRedTurn = winner === 'red';
    busy = false;
    render();
  }

  function doMove(from, to) {
    board = applyMove(board, { from, to });
    selected = null;
    legalMoves = [];
    isRedTurn = !isRedTurn;

    const result = checkGameEnd();
    if (result) {
      finishGame(result);
      return;
    }
    render();
    if (!isRedTurn) aiTurnLoop();
  }

  function aiTurnLoop() {
    if (aiTimerId || gameOver || isRedTurn) return;
    busy = true;
    render();
    aiTimerId = window.setTimeout(() => {
      aiTimerId = 0;
      if (gameOver || isRedTurn) {
        busy = false;
        render();
        return;
      }
      let move = null;
      try {
        move = aiPickMove(board, level, 'blue');
      } catch {
        // 搜索异常或超时仍有合法兜底，不让对局卡在思考状态。
        move = orderedMoves(board, 'blue')[0] ?? null;
      }
      if (!move) {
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
    if (!inBounds(r, c)) return;

    if (selected) {
      const move = legalMoves.find((target) => target[0] === r && target[1] === c);
      if (move) {
        doMove(selected, move);
        return;
      }
      selected = null;
      legalMoves = [];
    }

    const piece = board[r][c];
    if (piece?.side === 'red') {
      selected = [r, c];
      legalMoves = getValidMoves(board, r, c);
    }
    render();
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
      /* localStorage 不可用时只保留本局设置。 */
    }
    renderLevelChips();
  }

  function onRestart() {
    if (aiTimerId) clearTimeout(aiTimerId);
    aiTimerId = 0;
    board = createInitialBoard();
    selected = null;
    legalMoves = [];
    isRedTurn = true;
    gameOver = false;
    winner = null;
    busy = false;
    document.body.dataset.status = 'running';
    render();
  }

  boardEl.addEventListener('click', onCellClick);
  levelEl.addEventListener('click', onLevelClick);
  root.querySelector('[data-action="restart"]').addEventListener('click', onRestart);
  renderLevelChips();
  render();

  return {
    destroy() {
      if (aiTimerId) clearTimeout(aiTimerId);
      boardEl.removeEventListener('click', onCellClick);
      levelEl.removeEventListener('click', onLevelClick);
      root.querySelector('[data-action="restart"]')?.removeEventListener('click', onRestart);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return { won: gameOver && winner === 'red', level };
    }
  };
}
