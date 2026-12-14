/**
 * 中国象棋 — 人机对战
 * - 完整规则：蹩马腿、塞象眼、炮翻山、兵过河横走、九宫限制、白脸将（双王照面）判定。
 * - AI：入门=贪心吃子，进阶=原有固定深度；大师=有预算 anytime 迭代加深 negamax/alpha-beta。
 * - 大师搜索：TT、PV/MVV-LVA/killer/history 排序、上限吃子静态搜索与应将扩展。
 * - 走子/还原 + 定向将军检测；大师只搜索棋盘副本，完整还原后再提交走法。
 * - 操作：点选棋子（自动显示合法落点）→ 点落点走子；支持悔棋（一次撤销一对着法）。
 */

import {
  COLS,
  ROWS,
  RED,
  BLACK,
  PIECE_CHARS,
  VALUES,
  other,
  createBoard,
  isInCheck,
  makeMoveOn,
  unmakeMoveOn,
  legalMoves,
  evaluateBoard,
  chooseMasterMove
} from './xiangqiSearch.js';
import { createSearchClient, SEARCH_CANCELLED } from './shared/searchClient.js?v=06122d5ea79a';

export {
  createBoard,
  findKing,
  pseudoMovesFrom,
  isInCheck,
  makeMoveOn,
  unmakeMoveOn,
  legalMoves,
  evaluateBoard
} from './xiangqiSearch.js';

function orderMoves(board, moves) {
  return moves
    .map((move) => {
      const target = board[move.ty][move.tx];
      return { move, score: target ? VALUES[target.t] : 0 };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.move);
}

function search(board, depth, alpha, beta, sideToMove) {
  if (depth === 0) {
    return evaluateBoard(board);
  }

  const moves = orderMoves(board, legalMoves(board, sideToMove));
  if (moves.length === 0) {
    return sideToMove === BLACK ? -99999 + depth : 99999 - depth;
  }

  if (sideToMove === BLACK) {
    let best = -Infinity;
    for (const move of moves) {
      const captured = makeMoveOn(board, move);
      const score = search(board, depth - 1, alpha, beta, RED);
      unmakeMoveOn(board, move, captured);
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (beta <= alpha) break;
    }
    return best;
  }

  let best = Infinity;
  for (const move of moves) {
    const captured = makeMoveOn(board, move);
    const score = search(board, depth - 1, alpha, beta, BLACK);
    unmakeMoveOn(board, move, captured);
    if (score < best) best = score;
    if (score < beta) beta = score;
    if (beta <= alpha) break;
  }
  return best;
}

export function chooseAiMove(board, difficulty) {
  const moves = orderMoves(board, legalMoves(board, BLACK));
  if (moves.length === 0) return null;

  if (difficulty === 'hard') return chooseMasterMove(board);

  if (difficulty === 'easy') {
    const scored = moves.map((move) => {
      const target = board[move.ty][move.tx];
      const captured = makeMoveOn(board, move);
      const unsafe = isInCheck(board, BLACK);
      unmakeMoveOn(board, move, captured);
      return { move, score: (target ? VALUES[target.t] : 0) - (unsafe ? 30 : 0) + Math.random() * 8 };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0].move;
  }

  const depth = 2;
  const candidates = moves;
  let bestScore = -Infinity;
  let bestMoves = [];
  for (const move of candidates) {
    const captured = makeMoveOn(board, move);
    const score = search(board, depth, -Infinity, Infinity, RED);
    unmakeMoveOn(board, move, captured);
    if (score > bestScore + 0.001) {
      bestScore = score;
      bestMoves = [move];
    } else if (Math.abs(score - bestScore) < 0.001) {
      bestMoves.push(move);
    }
  }
  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

export function createXiangqiGame(root) {
  root.innerHTML = `
    <section class="panel xiangqi-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">回合</span>
          <strong data-role="turn">红方</strong>
        </div>
        <div class="stat-card">
          <span class="label">吃子</span>
          <strong data-role="capture">—</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <div class="difficulty-chips" data-role="difficulty" role="radiogroup" aria-label="AI 棋力">
          <button type="button" role="radio" aria-checked="false" class="difficulty-chip" data-ai="easy">入门 AI</button>
          <button type="button" role="radio" aria-checked="true" class="difficulty-chip active" data-ai="normal">进阶 AI</button>
          <button type="button" role="radio" aria-checked="false" class="difficulty-chip" data-ai="hard">大师 AI</button>
        </div>
        <span class="actions-spacer"></span>
        <button data-action="undo" type="button">悔棋</button>
        <button data-action="restart" type="button">重新开局</button>
      </div>

      <div class="board-area xiangqi-area">
        <div class="xiangqi-board" data-role="board"></div>
      </div>

      <details class="xq-moves">
        <summary>着法列表 · 点击任意手数复盘</summary>
        <div class="xq-moves-list" data-role="moves"></div>
        <button type="button" data-action="live">回到最新</button>
      </details>

      <p class="help">红方先行：点选己方棋子（绿点为合法落位，红圈为可吃子），再点目标位置走子。将死或困毙对方即获胜。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const turnEl = root.querySelector('[data-role="turn"]');
  const captureEl = root.querySelector('[data-role="capture"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const difficultyEl = root.querySelector('[data-role="difficulty"]');
  const undoButton = root.querySelector('[data-action="undo"]');
  const restartButton = root.querySelector('[data-action="restart"]');
  const movesEl = root.querySelector('[data-role="moves"]');
  const liveButton = root.querySelector('[data-action="live"]');

  let board = createBoard();
  let turn = RED;
  let selected = null;
  let legalForSelected = [];
  let history = [];
  let gameOver = false;
  let aiThinking = false;
  let difficulty = (() => {
    try {
      const saved = localStorage.getItem('lobby:xiangqi-level');
      return ['easy', 'normal', 'hard'].includes(saved) ? saved : 'normal';
    } catch {
      return 'normal';
    }
  })();
  let aiTimerId = 0;
  let lastMove = null;
  let replayCursor = null; // null=对局最新；数字=复盘到前 N 手

  function notation(entry, index) {
    const { move } = entry;
    const side = index % 2 === 0 ? '红' : '黑';
    const label = entry.piece ? PIECE_CHARS[entry.piece.s][entry.piece.t] : '子';
    return `${side} ${label}（${move.fx + 1},${move.fy + 1}→${move.tx + 1},${move.ty + 1}）`;
  }

  // 大师搜索走 Worker：anytime 预算不再阻塞主线程；Worker 不可用时回退同步搜索
  const searchClient = createSearchClient('../workers/xiangqiWorker.js');

  function viewState() {
    const count = replayCursor ?? history.length;
    const viewBoard = createBoard();
    for (let i = 0; i < count; i += 1) makeMoveOn(viewBoard, history[i].move);
    return {
      viewBoard,
      viewHistory: history.slice(0, count),
      viewTurn: count % 2 === 0 ? RED : BLACK,
      viewLast: count > 0 ? history[count - 1].move : null
    };
  }

  function capturedSummary(entries) {
    const captured = entries.map((entry) => entry.captured).filter(Boolean);
    if (captured.length === 0) return '—';
    return captured.map((p) => PIECE_CHARS[p.s][p.t]).join(' ');
  }

  function render() {
    const { viewBoard, viewHistory, viewTurn, viewLast } = viewState();
    const shownLast = replayCursor === null ? lastMove : viewLast;
    boardEl.style.setProperty('--xq-cols', String(COLS));

    const cells = [];
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        const piece = viewBoard[y][x];
        const isMoveTarget = legalForSelected.some((m) => m.tx === x && m.ty === y);
        const isCapture = isMoveTarget && Boolean(piece);
        const isSelected = selected && selected.x === x && selected.y === y;
        const isLast = shownLast
          && ((shownLast.fx === x && shownLast.fy === y) || (shownLast.tx === x && shownLast.ty === y));
        const river = y === 4 || y === 5;
        cells.push(`
          <button
            type="button"
            class="xq-cell ${river ? 'river-band' : ''} ${isSelected ? 'selected' : ''} ${isLast ? 'last-move' : ''}"
            data-x="${x}" data-y="${y}"
            aria-label="第${y + 1}行第${x + 1}列${piece ? ' ' + PIECE_CHARS[piece.s][piece.t] : ''}"
          >
            ${piece ? `<span class="xq-piece ${piece.s} ${piece.t === 'K' ? 'king' : ''}">${PIECE_CHARS[piece.s][piece.t]}</span>` : ''}
            ${isMoveTarget ? `<span class="xq-dot ${isCapture ? 'capture' : ''}"></span>` : ''}
          </button>
        `);
      }
    }
    boardEl.innerHTML = cells.join('');

    turnEl.textContent = replayCursor !== null
      ? `复盘 ${replayCursor}/${history.length}`
      : gameOver ? '对局结束' : turn === RED ? '红方（你）' : '黑方（AI）';
    captureEl.textContent = capturedSummary(viewHistory);
    const check = replayCursor === null && !gameOver && isInCheck(viewBoard, viewTurn);
    if (replayCursor !== null) {
      statusEl.textContent = '复盘模式（只读）';
      document.body.dataset.status = 'running';
    } else if (gameOver) {
      statusEl.textContent = lastMove?.winner === RED ? '红方胜' : '黑方胜';
      document.body.dataset.status = 'gameover';
    } else if (check) {
      statusEl.textContent = viewTurn === RED ? '红方被将军！' : '黑方被将军';
      document.body.dataset.status = 'running';
    } else {
      statusEl.textContent = aiThinking ? 'AI 思考中…' : '进行中';
      document.body.dataset.status = 'running';
    }
    statusEl.classList.toggle('flash', check && !gameOver);
    undoButton.disabled = history.length === 0 || aiThinking || replayCursor !== null;
    liveButton.disabled = replayCursor === null;
    movesEl.innerHTML = history.length
      ? history.map((entry, index) => `<button type="button" class="xq-move ${replayCursor === index + 1 ? 'active' : ''}" data-replay="${index}">${index + 1}. ${notation(entry, index)}</button>`).join('')
      : '<span>尚无着法。</span>';
  }

  function checkGameEnd() {
    if (legalMoves(board, turn).length === 0) {
      gameOver = true;
      lastMove = { ...(lastMove || {}), winner: turn === RED ? BLACK : RED };
      render();
      return true;
    }
    return false;
  }

  function makeMove(move) {
    const captured = board[move.ty][move.tx];
    const piece = board[move.fy][move.fx];
    history.push({ move, captured, piece });
    makeMoveOn(board, move);
    replayCursor = null;
    lastMove = move;
    selected = null;
    legalForSelected = [];
    turn = other(turn);
    render();

    if (captured && captured.t === 'K') {
      gameOver = true;
      lastMove = { ...move, winner: other(captured.s) };
      render();
      return true;
    }
    if (checkGameEnd()) return true;
    return false;
  }

  function scheduleAi() {
    if (gameOver || turn !== BLACK) return;
    aiThinking = true;
    render();
    aiTimerId = window.setTimeout(async () => {
      aiTimerId = 0;
      if (gameOver || turn !== BLACK) {
        aiThinking = false;
        render();
        return;
      }
      let move = null;
      if (difficulty === 'hard') {
        const result = await searchClient.request({ board, options: {} });
        if (result === SEARCH_CANCELLED || gameOver || turn !== BLACK) {
          aiThinking = false;
          render();
          return;
        }
        move = result ?? chooseAiMove(board, difficulty);
      } else {
        move = chooseAiMove(board, difficulty);
      }
      aiThinking = false;
      if (!move) {
        gameOver = true;
        lastMove = { ...(lastMove || {}), winner: RED };
        render();
        return;
      }
      makeMove(move);
    }, 260);
  }

  function onBoardClick(event) {
    if (gameOver || aiThinking || turn !== RED || replayCursor !== null) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    const cell = target?.closest('.xq-cell');
    if (!(cell instanceof HTMLElement)) return;
    const x = Number(cell.dataset.x);
    const y = Number(cell.dataset.y);

    const chosen = legalForSelected.find((m) => m.tx === x && m.ty === y);
    if (chosen) {
      makeMove(chosen);
      if (!gameOver) scheduleAi();
      return;
    }

    const piece = board[y][x];
    if (piece && piece.s === RED) {
      if (selected && selected.x === x && selected.y === y) {
        selected = null;
        legalForSelected = [];
      } else {
        selected = { x, y };
        legalForSelected = legalMoves(board, RED).filter((m) => m.fx === x && m.fy === y);
      }
      render();
      return;
    }

    if (selected) {
      selected = null;
      legalForSelected = [];
      render();
    }
  }

  function syncDifficultyChips() {
    difficultyEl.querySelectorAll('.difficulty-chip').forEach((el) => {
      if (!(el instanceof HTMLElement)) return;
      const active = el.dataset.ai === difficulty;
      el.classList.toggle('active', active);
      el.setAttribute('aria-checked', String(active));
    });
  }

  function onDifficultyClick(event) {
    const chip = event.target.closest('[data-ai]');
    if (!(chip instanceof HTMLElement)) return;
    const next = chip.dataset.ai;
    if (next === difficulty) return;
    difficulty = next;
    try {
      localStorage.setItem('lobby:xiangqi-level', difficulty);
    } catch {
      /* 忽略 */
    }
    syncDifficultyChips();
  }

  function undo() {
    if (aiThinking || history.length === 0 || replayCursor !== null) return;
    const steps = turn === RED ? 2 : 1;
    for (let i = 0; i < steps && history.length > 0; i += 1) {
      const entry = history.pop();
      unmakeMoveOn(board, entry.move, entry.captured);
    }
    replayCursor = null;
    turn = RED;
    gameOver = false;
    lastMove = history.length ? history[history.length - 1].move : null;
    selected = null;
    legalForSelected = [];
    render();
  }

  function restart() {
    if (aiTimerId) {
      clearTimeout(aiTimerId);
      aiTimerId = 0;
    }
    searchClient.cancel();
    board = createBoard();
    turn = RED;
    selected = null;
    legalForSelected = [];
    history = [];
    replayCursor = null;
    gameOver = false;
    aiThinking = false;
    lastMove = null;
    render();
  }

  function onUndo() {
    undo();
  }

  function onRestart() {
    restart();
  }

  boardEl.addEventListener('click', onBoardClick);
  movesEl.addEventListener('click', (event) => {
    if (aiThinking) return;
    const button = event.target.closest('[data-replay]');
    if (!button) return;
    replayCursor = Number(button.dataset.replay) + 1;
    selected = null;
    legalForSelected = [];
    render();
  });
  liveButton.addEventListener('click', () => {
    replayCursor = null;
    selected = null;
    legalForSelected = [];
    render();
  });
  difficultyEl.addEventListener('click', onDifficultyClick);
  undoButton.addEventListener('click', onUndo);
  restartButton.addEventListener('click', onRestart);

  syncDifficultyChips();
  render();

  return {
    destroy() {
      if (aiTimerId) clearTimeout(aiTimerId);
      searchClient.destroy();
      boardEl.removeEventListener('click', onBoardClick);
      difficultyEl.removeEventListener('click', onDifficultyClick);
      undoButton.removeEventListener('click', onUndo);
      restartButton.removeEventListener('click', onRestart);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return { won: gameOver && lastMove?.winner === RED, difficulty };
    }
  };
}
