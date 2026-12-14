/**
 * 五子棋（15×15）— 人机 / 本地双人
 * - 人机模式带三档 AI（入门贪心 / 进阶两层 / 大师三层 alpha-beta），AI 逻辑在 gomokuAi.js
 * - 落子后高亮最后一手；胜负按连成 5 子判定
 */
import { SIZE, chooseMove, isWinningMove } from './gomokuAi.js?v=26f3f5636d7a';

const PLAYERS = {
  sun: { symbol: '●', label: '黑子' },
  moon: { symbol: '○', label: '白子' }
};

const MODES = [
  { key: 'ai-black', label: '人机（你黑）' },
  { key: 'ai-white', label: '人机（你白）' },
  { key: 'pvp', label: '本地双人' }
];
const LEVELS = [
  { level: 1, label: '入门' },
  { level: 2, label: '进阶' },
  { level: 3, label: '大师' }
];
const MODE_KEY = 'lobby:gomoku-mode';
const LEVEL_KEY = 'lobby:gomoku-level';
const RECORD_KEY = 'lobby:gomoku-record';
const AI_DELAY_MS = 320;

function emptyBoard() {
  return Array.from({ length: SIZE }, () => Array(SIZE).fill(''));
}

function winnerOf(board) {
  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) {
      if (board[row][col] && isWinningMove(board, row, col, board[row][col])) {
        return board[row][col];
      }
    }
  }
  return null;
}

function loadKey(key, fallback, valid) {
  try {
    const saved = localStorage.getItem(key);
    return valid(saved) ? saved : fallback;
  } catch {
    return fallback;
  }
}

function loadRecord() {
  try {
    const raw = JSON.parse(localStorage.getItem(RECORD_KEY) || '{}');
    return { wins: Number(raw.wins) || 0, losses: Number(raw.losses) || 0 };
  } catch {
    return { wins: 0, losses: 0 };
  }
}

export function createTicTacToeGame(root) {
  root.innerHTML = `
    <section class="panel tictactoe-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">当前</span>
          <strong data-role="turn">${PLAYERS.sun.label}</strong>
        </div>
        <div class="stat-card">
          <span class="label">步数</span>
          <strong data-role="moves">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">战绩（胜-负）</span>
          <strong data-role="record">0-0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <div class="difficulty-chips" data-role="modes" role="radiogroup" aria-label="模式"></div>
        <div class="difficulty-chips" data-role="levels" role="radiogroup" aria-label="AI 强度"></div>
        <button data-action="reset" type="button">再来一局</button>
      </div>

      <div class="gomoku-wrap">
        <div class="ttt-board ttt-board-gomoku" data-role="board"></div>
      </div>
      <p class="help" data-role="help"></p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const turnEl = root.querySelector('[data-role="turn"]');
  const movesEl = root.querySelector('[data-role="moves"]');
  const recordEl = root.querySelector('[data-role="record"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const modesEl = root.querySelector('[data-role="modes"]');
  const levelsEl = root.querySelector('[data-role="levels"]');
  const helpEl = root.querySelector('[data-role="help"]');
  const resetButton = root.querySelector('[data-action="reset"]');

  let board = emptyBoard();
  let lastWinner = '';
  let turn = 'sun';
  let moves = 0;
  let lastMove = null;
  let mode = loadKey(MODE_KEY, 'ai-black', (v) => MODES.some((m) => m.key === v));
  let level = Number(loadKey(LEVEL_KEY, '2', (v) => ['1', '2', '3'].includes(v)));
  let record = loadRecord();
  let busy = false;
  let aiTimerId = 0;
  let destroyed = false;

  const humanColor = () => (mode === 'ai-white' ? 'moon' : 'sun');
  const aiColor = () => (mode === 'ai-white' ? 'sun' : 'moon');
  const isAiMode = () => mode !== 'pvp';

  function saveRecord() {
    try {
      localStorage.setItem(RECORD_KEY, JSON.stringify(record));
    } catch {
      /* 忽略隐私模式 */
    }
  }

  function renderChips() {
    modesEl.innerHTML = MODES.map((item) => `
      <button type="button" role="radio" aria-checked="${item.key === mode}" class="difficulty-chip ${item.key === mode ? 'active' : ''}" data-mode="${item.key}">${item.label}</button>
    `).join('');
    levelsEl.innerHTML = LEVELS.map((item) => `
      <button type="button" role="radio" aria-checked="${item.level === level}" class="difficulty-chip ${item.level === level ? 'active' : ''}" data-level="${item.level}">${item.label}</button>
    `).join('');
    levelsEl.hidden = !isAiMode();
    helpEl.textContent = isAiMode()
      ? `标准五子棋棋盘，先连成 5 子获胜。你执${humanColor() === 'sun' ? '黑' : '白'}，AI 强度：${LEVELS.find((item) => item.level === level).label}。`
      : '标准五子棋棋盘，黑白双方轮流落子，先连成 5 子的一方获胜。';
  }

  function render() {
    boardEl.innerHTML = '';
    const fragment = document.createDocumentFragment();
    const winner = winnerOf(board);

    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'ttt-cell ttt-gomoku-cell';
        cell.dataset.row = String(row);
        cell.dataset.col = String(col);
        if ((row === 3 || row === 7 || row === 11) && (col === 3 || col === 7 || col === 11)) {
          cell.classList.add('star-point');
        }
        if (board[row][col]) {
          cell.textContent = PLAYERS[board[row][col]].symbol;
          cell.dataset.player = board[row][col];
        }
        if (lastMove && lastMove.row === row && lastMove.col === col) {
          cell.classList.add('last');
        }
        fragment.appendChild(cell);
      }
    }

    boardEl.appendChild(fragment);
    movesEl.textContent = String(moves);
    recordEl.textContent = `${record.wins}-${record.losses}`;
    turnEl.textContent = PLAYERS[turn].label;

    if (winner) {
      lastWinner = winner;
      statusEl.textContent = `${PLAYERS[winner].label}获胜`;
      document.body.dataset.status = 'gameover';
    } else if (moves === SIZE * SIZE) {
      statusEl.textContent = '平局';
      document.body.dataset.status = 'paused';
    } else {
      statusEl.textContent = busy ? '电脑思考中…' : isAiMode() && turn === aiColor() ? '电脑回合' : '进行中';
      document.body.dataset.status = 'running';
    }
  }

  function finishIfOver() {
    const winner = winnerOf(board);
    if (winner && isAiMode()) {
      if (winner === humanColor()) record.wins += 1;
      else record.losses += 1;
      saveRecord();
    }
    return winner;
  }

  function play(row, col) {
    if (board[row][col] || winnerOf(board) || moves === SIZE * SIZE) {
      return;
    }

    board[row][col] = turn;
    lastMove = { row, col };
    moves += 1;
    const winner = finishIfOver();
    if (!winner) {
      turn = turn === 'sun' ? 'moon' : 'sun';
    }
    render();
    if (!winner && isAiMode() && turn === aiColor()) {
      scheduleAi();
    }
  }

  function scheduleAi() {
    busy = true;
    render();
    window.clearTimeout(aiTimerId);
    aiTimerId = window.setTimeout(() => {
      aiTimerId = 0;
      busy = false;
      if (destroyed || winnerOf(board)) return;
      const move = chooseMove(board, aiColor(), level);
      if (move) play(move.row, move.col);
      else render();
    }, AI_DELAY_MS);
  }

  function onBoardClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLButtonElement) || busy) {
      return;
    }
    if (isAiMode() && turn !== humanColor()) return;
    const row = Number(target.dataset.row);
    const col = Number(target.dataset.col);
    if (!Number.isNaN(row) && !Number.isNaN(col)) {
      play(row, col);
    }
  }

  function resetGame() {
    window.clearTimeout(aiTimerId);
    aiTimerId = 0;
    busy = false;
    board = emptyBoard();
    turn = 'sun';
    moves = 0;
    lastMove = null;
    lastWinner = '';
    renderChips();
    render();
    if (isAiMode() && turn === aiColor()) {
      scheduleAi();
    }
  }

  function onChipsClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    const modeChip = target?.closest('[data-mode]');
    const levelChip = target?.closest('[data-level]');
    if (modeChip) {
      const next = modeChip.dataset.mode;
      if (MODES.some((item) => item.key === next) && next !== mode) {
        mode = next;
        try {
          localStorage.setItem(MODE_KEY, mode);
        } catch {
          /* 忽略 */
        }
        resetGame();
      }
      return;
    }
    if (levelChip) {
      const next = Number(levelChip.dataset.level);
      if (LEVELS.some((item) => item.level === next) && next !== level) {
        level = next;
        try {
          localStorage.setItem(LEVEL_KEY, String(level));
        } catch {
          /* 忽略 */
        }
        renderChips();
      }
    }
  }

  boardEl?.addEventListener('click', onBoardClick);
  resetButton?.addEventListener('click', resetGame);
  modesEl?.addEventListener('click', onChipsClick);
  levelsEl?.addEventListener('click', onChipsClick);
  resetGame();

  return {
    destroy() {
      destroyed = true;
      window.clearTimeout(aiTimerId);
      boardEl?.removeEventListener('click', onBoardClick);
      resetButton?.removeEventListener('click', resetGame);
      modesEl?.removeEventListener('click', onChipsClick);
      levelsEl?.removeEventListener('click', onChipsClick);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return {
        won: isAiMode() && lastWinner === humanColor(),
        moves,
        mode,
        level,
        wins: record.wins,
        losses: record.losses
      };
    }
  };
}
