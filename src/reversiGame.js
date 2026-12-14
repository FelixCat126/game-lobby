/**
 * 黑白棋 / 奥赛罗（Othello）
 * - 8×8 棋盘，4 子开局（黑白交叉）。无合法步时自动跳过。
 * - AI：位置权重表（角>边>中央）+ 翻子数 + 终局子数；大师迭代加深 alpha-beta。
 * - 大师搜索走 Worker 后台执行，思考期间界面保持可交互；失败回退同步搜索。
 * - 模式：人机对战（黑/白可选）/ 本地双人。
 */

import { createSearchClient, SEARCH_CANCELLED } from './shared/searchClient.js?v=06122d5ea79a';

const SIZE = 8;
const DIRECTIONS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1]
];

// 位置权重（角 > 边 > 危险 C 位 > 中央空地）
const POSITION_WEIGHTS = [
  [100, -20, 10,  5,  5, 10, -20, 100],
  [-20, -50, -2, -2, -2, -2, -50, -20],
  [ 10,  -2,  8,  1,  1,  8,  -2,  10],
  [  5,  -2,  1,  1,  1,  1,  -2,   5],
  [  5,  -2,  1,  1,  1,  1,  -2,   5],
  [ 10,  -2,  8,  1,  1,  8,  -2,  10],
  [-20, -50, -2, -2, -2, -2, -50, -20],
  [100, -20, 10,  5,  5, 10, -20, 100]
];

export function createBoard() {
  const board = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  board[3][3] = 'white';
  board[3][4] = 'black';
  board[4][3] = 'black';
  board[4][4] = 'white';
  return board;
}

function inBounds(row, col) {
  return row >= 0 && row < SIZE && col >= 0 && col < SIZE;
}

function opponent(player) {
  return player === 'black' ? 'white' : 'black';
}

function getFlips(board, row, col, player) {
  if (!inBounds(row, col) || board[row][col]) {
    return [];
  }
  const flips = [];
  for (const [dy, dx] of DIRECTIONS) {
    const line = [];
    let nextRow = row + dy;
    let nextCol = col + dx;
    while (inBounds(nextRow, nextCol) && board[nextRow][nextCol] === opponent(player)) {
      line.push([nextRow, nextCol]);
      nextRow += dy;
      nextCol += dx;
    }
    if (line.length > 0 && inBounds(nextRow, nextCol) && board[nextRow][nextCol] === player) {
      flips.push(...line);
    }
  }
  return flips;
}

export function getValidMoves(board, player) {
  const moves = [];
  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) {
      const flips = getFlips(board, row, col, player);
      if (flips.length > 0) {
        moves.push({ row, col, flips });
      }
    }
  }
  return moves;
}

export function applyMove(board, move) {
  // 落子与被夹住的棋子全部变成走子方颜色；此前翻子误写成 opponent()，等于没有翻子
  board[move.row][move.col] = move.player;
  for (const [r, c] of move.flips) {
    board[r][c] = move.player;
  }
}

function cloneBoard(board) {
  return board.map((row) => row.slice());
}

export function evaluate(board, player) {
  const opp = opponent(player);
  let myScore = 0;
  let oppScore = 0;
  let myMobility = 0;
  let oppMobility = 0;
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[r][c] === player) {
        myScore += POSITION_WEIGHTS[r][c];
        if (isCorner(r, c)) myScore += 30; // 角额外加权
      } else if (board[r][c] === opp) {
        oppScore += POSITION_WEIGHTS[r][c];
        if (isCorner(r, c)) oppScore += 30;
      }
    }
  }
  myMobility = getValidMoves(board, player).length;
  oppMobility = getValidMoves(board, opp).length;
  // 终局
  if (myMobility === 0 && oppMobility === 0) {
    const myCount = countPieces(board, player);
    const oppCount = countPieces(board, opp);
    if (myCount === oppCount) return 0;
    return myCount > oppCount ? 10000 + (myCount - oppCount) : -10000 - (oppCount - myCount);
  }
  return (myScore - oppScore) + (myMobility - oppMobility) * 2;
}

export function countPieces(board, player) {
  let n = 0;
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[r][c] === player) n += 1;
    }
  }
  return n;
}

function isCorner(r, c) {
  return (r === 0 || r === SIZE - 1) && (c === 0 || c === SIZE - 1);
}

function alphaBeta(board, player, depth, alpha, beta, maxPlayer, startTime) {
  // 超时保护
  if (performance.now() - startTime > 800) {
    return evaluate(board, maxPlayer);
  }
  const moves = getValidMoves(board, player);
  if (depth === 0 || moves.length === 0) {
    const oppMoves = getValidMoves(board, opponent(player));
    if (oppMoves.length === 0 || depth === 0) {
      return evaluate(board, maxPlayer);
    }
    return alphaBeta(board, opponent(player), depth - 1, alpha, beta, maxPlayer, startTime);
  }

  let best;
  if (player === maxPlayer) {
    best = -Infinity;
    for (const move of moves) {
      const next = cloneBoard(board);
      applyMove(next, { ...move, player });
      const score = alphaBeta(next, opponent(player), depth - 1, alpha, beta, maxPlayer, startTime);
      best = Math.max(best, score);
      alpha = Math.max(alpha, score);
      if (beta <= alpha) break;
    }
  } else {
    best = Infinity;
    for (const move of moves) {
      const next = cloneBoard(board);
      applyMove(next, { ...move, player });
      const score = alphaBeta(next, opponent(player), depth - 1, alpha, beta, maxPlayer, startTime);
      best = Math.min(best, score);
      beta = Math.min(beta, score);
      if (beta <= alpha) break;
    }
  }
  return best;
}

export const REVERSI_DIAGNOSTICS = { nodes: 0, completedDepth: 0, elapsedMs: 0, timedOut: false };

function frontierCount(board, player) {
  let count = 0;
  for (let r = 0; r < SIZE; r += 1) for (let c = 0; c < SIZE; c += 1) {
    if (board[r][c] !== player) continue;
    if (DIRECTIONS.some(([dr, dc]) => inBounds(r + dr, c + dc) && !board[r + dr][c + dc])) count += 1;
  }
  return count;
}

function evaluateStage(board, player) {
  const empty = SIZE * SIZE - countPieces(board, 'black') - countPieces(board, 'white');
  const opp = opponent(player);
  const discDiff = countPieces(board, player) - countPieces(board, opp);
  const frontier = frontierCount(board, opp) - frontierCount(board, player);
  const weight = empty <= 14 ? 18 : empty <= 24 ? 4 : 0.4;
  return evaluate(board, player) + discDiff * weight + frontier * (empty > 14 ? 2 : 0);
}

function orderedMoves(board, player) {
  const moves = getValidMoves(board, player);
  return moves.map((move) => {
    const next = cloneBoard(board);
    applyMove(next, { ...move, player });
    const corner = isCorner(move.row, move.col) ? 100000 : 0;
    return { ...move, order: corner + evaluateStage(next, player) };
  }).sort((a, b) => b.order - a.order);
}

// 置换表三态：截断节点的值只是上下界，不能当精确值复用（与象棋/五子棋同一方案）
const TT_EXACT = 0;
const TT_LOWER = 1;
const TT_UPPER = 2;

function hardSearch(board, side, depth, alpha, beta, maxPlayer, context) {
  context.nodes += 1;
  if ((context.nodes & 63) === 0 && (performance.now() >= context.deadline || context.nodes > context.maxNodes)) throw context.timeout;
  const moves = getValidMoves(board, side);
  if (!moves.length) {
    if (!getValidMoves(board, opponent(side)).length) {
      const diff = countPieces(board, maxPlayer) - countPieces(board, opponent(maxPlayer));
      return diff === 0 ? 0 : (diff > 0 ? 100000 + diff : -100000 + diff);
    }
    return hardSearch(board, opponent(side), depth, alpha, beta, maxPlayer, context);
  }
  if (depth <= 0) return evaluateStage(board, maxPlayer);
  const key = `${side}:${depth}:` + board.map((row) => row.map((v) => v?.[0] || '.').join('')).join('/');
  const cached = context.tt.get(key);
  if (cached) {
    if (cached.flag === TT_EXACT) return cached.score;
    if (cached.flag === TT_LOWER && cached.score > alpha) alpha = cached.score;
    else if (cached.flag === TT_UPPER && cached.score < beta) beta = cached.score;
    if (alpha >= beta) return cached.score;
  }
  const maximizing = side === maxPlayer;
  const originalAlpha = alpha;
  let best = maximizing ? -Infinity : Infinity;
  for (const move of orderedMoves(board, side)) {
    const next = cloneBoard(board);
    applyMove(next, { ...move, player: side });
    const value = hardSearch(next, opponent(side), depth - 1, alpha, beta, maxPlayer, context);
    if (maximizing) { best = Math.max(best, value); alpha = Math.max(alpha, best); }
    else { best = Math.min(best, value); beta = Math.min(beta, best); }
    if (alpha >= beta) break;
  }
  const flag = best <= originalAlpha ? TT_UPPER : best >= beta ? TT_LOWER : TT_EXACT;
  context.tt.set(key, { score: best, flag });
  return best;
}

function aiMoveHard(board, player) {
  const started = performance.now();
  const empty = SIZE * SIZE - countPieces(board, 'black') - countPieces(board, 'white');
  const context = { nodes: 0, deadline: started + 320, maxNodes: 180000, tt: new Map(), timeout: {} };
  let best = orderedMoves(board, player)[0] ?? null;
  const maxDepth = empty <= 12 ? 18 : 8;
  for (let depth = 4; depth <= maxDepth; depth += 1) {
    let candidate = best;
    let value = -Infinity;
    let complete = true;
    try {
      for (const move of orderedMoves(board, player)) {
        const next = cloneBoard(board);
        applyMove(next, { ...move, player });
        const score = hardSearch(next, opponent(player), depth - 1, -Infinity, Infinity, player, context);
        if (score > value) { value = score; candidate = move; }
      }
    } catch (error) {
      if (error !== context.timeout) throw error;
      complete = false;
    }
    if (!complete) break;
    best = candidate;
    Object.assign(REVERSI_DIAGNOSTICS, { completedDepth: depth });
    if (empty <= 12 && depth >= empty) break;
  }
  Object.assign(REVERSI_DIAGNOSTICS, {
    nodes: context.nodes,
    elapsedMs: performance.now() - started,
    timedOut: performance.now() >= context.deadline || context.nodes > context.maxNodes
  });
  return best;
}

export function aiMove(board, player, level = 2) {
  const startTime = performance.now();
  const moves = getValidMoves(board, player);
  if (moves.length === 0) return null;
  if (level === 3) return aiMoveHard(board, player);

  if (level === 1) {
    // 入门：按位置与翻子粗评，在前几名中随机，给新手机会
    const ranked = moves.map((move) => {
      const next = cloneBoard(board);
      applyMove(next, { ...move, player });
      return { move, value: evaluate(next, player) };
    }).sort((a, b) => b.value - a.value);
    return ranked[Math.floor(Math.random() * Math.min(4, ranked.length))].move;
  }

  const emptyCount = SIZE * SIZE - countPieces(board, 'black') - countPieces(board, 'white');
  const depth = emptyCount <= 12 ? 8 : 4;
  let best = -Infinity;
  let bestMove = null;
  for (const move of moves) {
    const next = cloneBoard(board);
    applyMove(next, { ...move, player });
    const score = alphaBeta(next, opponent(player), depth - 1, -Infinity, Infinity, player, startTime);
    if (score > best) {
      best = score;
      bestMove = move;
    }
    if (performance.now() - startTime > 1000) break;
  }
  return bestMove;
}

export function createReversiGame(root) {
  root.innerHTML = `
    <section class="panel reversi-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">黑子</span>
          <strong data-role="black-count">2</strong>
        </div>
        <div class="stat-card">
          <span class="label">白子</span>
          <strong data-role="white-count">2</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">黑方</strong>
        </div>
      </section>

      <div class="actions">
        <div class="difficulty-chips" data-role="mode" role="radiogroup" aria-label="游戏模式">
          <button type="button" role="radio" aria-checked="true" class="difficulty-chip active" data-mode="ai-black">人 vs AI（你黑）</button>
          <button type="button" role="radio" aria-checked="false" class="difficulty-chip" data-mode="ai-white">人 vs AI（你白）</button>
          <button type="button" role="radio" aria-checked="false" class="difficulty-chip" data-mode="pvp">本地双人</button>
        </div>
        <div class="difficulty-chips" data-role="level" role="radiogroup" aria-label="AI 强度"></div>
        <span class="actions-spacer"></span>
        <button data-action="undo" type="button">悔棋</button>
        <button data-action="reset" type="button">重新开局</button>
      </div>

      <div class="reversi-board" data-role="board"></div>

      <p class="help">点空位落子翻转被夹住的对方棋子；4 角 > 边 > 中央，无合法步自动跳过。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const blackCountEl = root.querySelector('[data-role="black-count"]');
  const whiteCountEl = root.querySelector('[data-role="white-count"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const resetButton = root.querySelector('[data-action="reset"]');
  const undoButton = root.querySelector('[data-action="undo"]');
  const modeEl = root.querySelector('[data-role="mode"]');
  const levelEl = root.querySelector('[data-role="level"]');
  const LEVEL_KEY = 'lobby:reversi-level';

  let level = (() => {
    try {
      const saved = Number(localStorage.getItem(LEVEL_KEY));
      return [1, 2, 3].includes(saved) ? saved : 2;
    } catch {
      return 2;
    }
  })();
  let board = createBoard();
  let mode = 'ai-black';
  let current = 'black';
  let ended = false;
  let skipped = false;
  let busy = false;
  let aiTimerId = 0;
  let aiEpoch = 0;
  let destroyed = false;
  let history = [];
  let lastMove = null;
  const searchClient = createSearchClient('../workers/reversiWorker.js');

  function renderLevelChips() {
    levelEl.hidden = mode === 'pvp';
    levelEl.innerHTML = [[1, '入门'], [2, '进阶'], [3, '大师']].map(([value, label]) => `
      <button type="button" role="radio" aria-checked="${value === level}" class="difficulty-chip ${value === level ? 'active' : ''}" data-level="${value}">${label}</button>
    `).join('');
  }

  function currentHuman() {
    if (mode === 'pvp') return true;
    if (mode === 'ai-black') return current === 'black';
    if (mode === 'ai-white') return current === 'white';
    return true;
  }

  function render() {
    const moves = getValidMoves(board, current);
    const blackCount = countPieces(board, 'black');
    const whiteCount = countPieces(board, 'white');
    blackCountEl.textContent = String(blackCount);
    whiteCountEl.textContent = String(whiteCount);
    if (ended) {
      const winner = blackCount > whiteCount ? '黑方胜！' : blackCount < whiteCount ? '白方胜！' : '平局';
      statusEl.textContent = winner;
      document.body.dataset.status = 'gameover';
    } else if (busy) {
      statusEl.textContent = 'AI 思考中…';
      document.body.dataset.status = 'running';
    } else if (moves.length === 0) {
      statusEl.textContent = `${current === 'black' ? '黑方' : '白方'} 无子可走，自动跳过`;
      document.body.dataset.status = 'running';
    } else {
      const last = lastMove ? ` · 上步翻转 ${lastMove.flips} 子` : '';
      statusEl.textContent = `${current === 'black' ? '黑方' : '白方'} 落子${last}`;
      document.body.dataset.status = 'running';
    }
    undoButton.disabled = history.length === 0;

    const cells = [];
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const isPlayerValid = moves.some((m) => m.row === r && m.col === c) && currentHuman();
        const isPlayerHint = isPlayerValid && (isCorner(r, c) || true);
        const cellClass = `reversi-cell ${isCorner(r, c) ? 'corner' : ''} ${lastMove?.row === r && lastMove?.col === c ? 'last-move' : ''}`;
        const isHint = isPlayerValid ? 'valid-hint' : '';
        cells.push(`
          <button
            type="button"
            class="${cellClass} ${isHint}"
            data-row="${r}" data-col="${c}"
            ${isPlayerValid ? '' : 'disabled'}
            aria-label="第${r + 1}行第${c + 1}列${board[r][c] ? ' ' + (board[r][c] === 'black' ? '黑' : '白') : ''}"
          >
            ${board[r][c] ? `<span class="reversi-piece ${board[r][c]}"></span>` : ''}
          </button>
        `);
      }
    }
    boardEl.innerHTML = cells.join('');
  }

  function recordMove(move) {
    history.push({ board: board.map((row) => [...row]), current, ended, move });
    applyMove(board, { ...move, player: current });
    lastMove = { row: move.row, col: move.col, flips: move.flips.length };
  }

  function applyAiMoveAndAdvance(move) {
    busy = false;
    if (!move) {
      // 跳过
      current = opponent(current);
      if (getValidMoves(board, current).length === 0) {
        ended = true;
      }
      render();
      return;
    }
    recordMove(move);
    current = opponent(current);
    if (getValidMoves(board, current).length === 0) {
      // 对面也跳过
      if (getValidMoves(board, opponent(current)).length === 0) {
        ended = true;
      } else {
        current = opponent(current);
      }
    }
    if (getValidMoves(board, current).length === 0) ended = true;
    render();
    if (!ended) aiLoop();
  }

  function aiLoop() {
    if (ended || mode === 'pvp') return;
    if (currentHuman()) {
      render();
      return;
    }
    busy = true;
    render();
    const myEpoch = aiEpoch;
    aiTimerId = window.setTimeout(async () => {
      if (myEpoch !== aiEpoch) { busy = false; return; }
      // 重搜索走 Worker，思考期间主线程保持可交互；Worker 不可用/被取消时同步回退
      const workerResult = await searchClient.request({ board: board.map((row) => [...row]), player: current, level });
      if (workerResult === SEARCH_CANCELLED || myEpoch !== aiEpoch || destroyed) return; // 结果已过期：丢弃
      const move = workerResult ? { row: workerResult.row, col: workerResult.col } : aiMove(board, current, level);
      applyAiMoveAndAdvance(move);
    }, 120);
  }

  function onBoardClick(event) {
    if (ended || busy) return;
    if (!currentHuman()) return;
    const cell = event.target.closest('.reversi-cell');
    if (!(cell instanceof HTMLElement)) return;
    const r = Number(cell.dataset.row);
    const c = Number(cell.dataset.col);
    if (Number.isNaN(r) || Number.isNaN(c)) return;
    const moves = getValidMoves(board, current);
    const move = moves.find((m) => m.row === r && m.col === c);
    if (!move) return;
    recordMove(move);
    current = opponent(current);
    let passCount = 0;
    while (getValidMoves(board, current).length === 0) {
      passCount += 1;
      if (passCount > 1) {
        ended = true;
        break;
      }
      current = opponent(current);
    }
    if (!ended) aiLoop();
    render();
  }

  function onReset() {
    aiEpoch += 1;
    searchClient.cancel();
    if (aiTimerId) clearTimeout(aiTimerId);
    aiTimerId = 0;
    board = createBoard();
    current = 'black';
    ended = false;
    busy = false;
    history = [];
    lastMove = null;
    document.body.dataset.status = 'running';
    render();
    aiLoop();
  }

  function onUndo() {
    if (!history.length) return;
    // AI 思考中也允许悔棋：先作废旧 Worker 结果，再回退到人类最近一次决策点
    aiEpoch += 1;
    searchClient.cancel();
    if (aiTimerId) clearTimeout(aiTimerId);
    aiTimerId = 0;
    busy = false;
    const steps = mode === 'pvp' ? 1 : Math.min(2, history.length);
    for (let i = 0; i < steps && history.length; i += 1) {
      const entry = history.pop();
      board = entry.board.map((row) => [...row]);
      current = entry.current;
      ended = entry.ended;
      lastMove = entry.move ? { row: entry.move.row, col: entry.move.col, flips: entry.move.flips.length } : null;
    }
    render();
    if (!ended && !currentHuman()) aiLoop();
  }

  function onModeClick(event) {
    const chip = event.target.closest('[data-mode]');
    if (!(chip instanceof HTMLElement)) return;
    const next = chip.dataset.mode;
    if (next === mode) return;
    mode = next;
    modeEl.querySelectorAll('.difficulty-chip').forEach((el) => {
      if (el instanceof HTMLElement) {
        el.classList.toggle('active', el.dataset.mode === mode);
        el.setAttribute('aria-checked', String(el.dataset.mode === mode));
      }
    });
    renderLevelChips();
    onReset();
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
  resetButton.addEventListener('click', onReset);
  undoButton.addEventListener('click', onUndo);
  modeEl.addEventListener('click', onModeClick);
  levelEl.addEventListener('click', onLevelClick);

  renderLevelChips();
  render();
  aiLoop();

  return {
    destroy() {
      destroyed = true;
      boardEl.removeEventListener('click', onBoardClick);
      resetButton.removeEventListener('click', onReset);
      undoButton.removeEventListener('click', onUndo);
      modeEl.removeEventListener('click', onModeClick);
      levelEl.removeEventListener('click', onLevelClick);
      aiEpoch += 1;
      searchClient.destroy();
      if (aiTimerId) clearTimeout(aiTimerId);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      if (!ended) return { won: false };
      const black = countPieces(board, 'black');
      const white = countPieces(board, 'white');
      if (mode === 'pvp') return { won: false }; // 本地双人没有「我方」
      // ai-black = 人 vs AI（你黑）；ai-white = 你白
      const humanColor = mode === 'ai-black' ? 'black' : 'white';
      return { won: humanColor === 'black' ? black > white : white > black, score: humanColor === 'black' ? black : white, level };
    }
  };
}
