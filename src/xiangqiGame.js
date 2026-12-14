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

  function capturedSummary() {
    const captured = history.map((entry) => entry.captured).filter(Boolean);
    if (captured.length === 0) return '—';
    return captured.map((p) => PIECE_CHARS[p.s][p.t]).join(' ');
  }

  function render() {
    boardEl.style.setProperty('--xq-cols', String(COLS));

    const cells = [];
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        const piece = board[y][x];
        const isMoveTarget = legalForSelected.some((m) => m.tx === x && m.ty === y);
        const isCapture = isMoveTarget && Boolean(piece);
        const isSelected = selected && selected.x === x && selected.y === y;
        const isLast = lastMove
          && ((lastMove.fx === x && lastMove.fy === y) || (lastMove.tx === x && lastMove.ty === y));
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

    turnEl.textContent = gameOver ? '对局结束' : turn === RED ? '红方（你）' : '黑方（AI）';
    captureEl.textContent = capturedSummary();
    const check = !gameOver && isInCheck(board, turn);
    if (gameOver) {
      statusEl.textContent = lastMove?.winner === RED ? '红方胜' : '黑方胜';
      document.body.dataset.status = 'gameover';
    } else if (check) {
      statusEl.textContent = turn === RED ? '红方被将军！' : '黑方被将军';
      document.body.dataset.status = 'running';
    } else {
      statusEl.textContent = aiThinking ? 'AI 思考中…' : '进行中';
      document.body.dataset.status = 'running';
    }
    statusEl.classList.toggle('flash', check && !gameOver);
    undoButton.disabled = history.length === 0 || aiThinking;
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
    history.push({ move, captured });
    makeMoveOn(board, move);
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
    aiTimerId = window.setTimeout(() => {
      aiTimerId = 0;
      aiThinking = false;
      if (gameOver || turn !== BLACK) {
        render();
        return;
      }
      const move = chooseAiMove(board, difficulty);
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
    if (gameOver || aiThinking || turn !== RED) return;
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
    if (aiThinking || history.length === 0) return;
    const steps = turn === RED ? 2 : 1;
    for (let i = 0; i < steps && history.length > 0; i += 1) {
      const entry = history.pop();
      unmakeMoveOn(board, entry.move, entry.captured);
    }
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
    board = createBoard();
    turn = RED;
    selected = null;
    legalForSelected = [];
    history = [];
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
  difficultyEl.addEventListener('click', onDifficultyClick);
  undoButton.addEventListener('click', onUndo);
  restartButton.addEventListener('click', onRestart);

  syncDifficultyChips();
  render();

  return {
    destroy() {
      if (aiTimerId) clearTimeout(aiTimerId);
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
