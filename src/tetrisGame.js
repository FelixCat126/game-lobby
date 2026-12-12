import { scoreLock, detectTSpin } from './tetrisScoring.js?v=85a18c1e687d';

/**
 * 俄罗斯方块（Tetris）
 * - 7 套标准 S/Z/I/O/J/L/T 方块；7-bag 出牌规则（每 7 块打乱一次）。
 * - SRS 标准旋转（含 kick 偏移）+ 软降/硬降/锁定延迟。
 * - Hold（暂存）+ 下一个预览 + 得分/等级/行数。
 */

const COLS = 10;
const ROWS = 20;
const HIDDEN_ROWS = 2;
const TOTAL_ROWS = ROWS + HIDDEN_ROWS;

const SHAPES = {
  I: [
    [[0,0],[1,0],[2,0],[3,0]],
    [[2,0],[2,1],[2,2],[2,3]]
  ],
  O: [
    [[1,0],[2,0],[1,1],[2,1]]
  ],
  T: [
    [[1,0],[0,1],[1,1],[2,1]],
    [[1,0],[1,1],[2,1],[1,2]],
    [[0,1],[1,1],[2,1],[1,2]],
    [[1,0],[0,1],[1,1],[1,2]]
  ],
  S: [
    [[1,0],[2,0],[0,1],[1,1]],
    [[1,0],[1,1],[2,1],[2,2]]
  ],
  Z: [
    [[0,0],[1,0],[1,1],[2,1]],
    [[2,0],[1,1],[2,1],[1,2]]
  ],
  J: [
    [[0,0],[0,1],[1,1],[2,1]],
    [[1,0],[2,0],[1,1],[1,2]],
    [[0,1],[1,1],[2,1],[2,2]],
    [[1,0],[1,1],[0,1],[1,2]]
  ],
  L: [
    [[2,0],[0,1],[1,1],[2,1]],
    [[1,0],[1,1],[1,2],[2,2]],
    [[0,1],[1,1],[2,1],[0,2]],
    [[0,0],[1,0],[1,1],[1,2]]
  ]
};

// SRS 踢墙偏移（JLSTZ 通用，I 单独）
// 标准 SRS（y 向上约定，tryRotate 里用 piece.y - ky 应用）
const KICKS_JLSTZ = {
  '0>1': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
  '1>0': [[0,0],[1,0],[1,-1],[0,2],[1,2]],
  '1>2': [[0,0],[1,0],[1,-1],[0,2],[1,2]],
  '2>1': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
  '2>3': [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
  '3>2': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
  '3>0': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
  '0>3': [[0,0],[1,0],[1,1],[0,-2],[1,-2]]
};

const KICKS_I = {
  '0>1': [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
  '1>0': [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
  '1>2': [[0,0],[-1,0],[2,0],[-1,2],[2,-1]],
  '2>1': [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],
  '2>3': [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
  '3>2': [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
  '3>0': [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],
  '0>3': [[0,0],[-1,0],[2,0],[-1,2],[2,-1]]
};

const TETROMINO_TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
const LEVEL_LINES = [0, 10, 25, 50, 90, 150, 250];
const BEST_KEY = 'lobby:tetris-best';

function loadBest() {
  try {
    const saved = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(saved) && saved > 0 ? saved : 0;
  } catch {
    return 0;
  }
}

function emptyBoard() {
  return Array.from({ length: TOTAL_ROWS }, () => Array(COLS).fill(0));
}

function makeBag() {
  const types = [...TETROMINO_TYPES];
  for (let i = types.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [types[i], types[j]] = [types[j], types[i]];
  }
  return types;
}

function makePiece(type) {
  const shapes = SHAPES[type];
  const rot = 0;
  return {
    type,
    rot,
    cells: shapes[rot].map(([x, y]) => ({ x, y })),
    x: Math.floor(COLS / 2) - 2,
    y: HIDDEN_ROWS - (type === 'I' ? 1 : 0)
  };
}

function tryMove(board, piece, dx, dy) {
  const cells = piece.cells.map((c) => ({ x: c.x + piece.x + dx, y: c.y + piece.y + dy }));
  if (cells.some((c) => c.x < 0 || c.x >= COLS || c.y < 0 || c.y >= TOTAL_ROWS)) return false;
  if (cells.some((c) => board[c.y][c.x] !== 0)) return false;
  return true;
}

function movePiece(piece, dx, dy) {
  return { ...piece, x: piece.x + dx, y: piece.y + dy };
}

function tryRotate(board, piece, dir) {
  const from = piece.rot;
  const to = (from + dir + 4) % 4;
  const shapeStates = SHAPES[piece.type];
  if (shapeStates.length === 1) return piece; // O 块旋转无效
  const newCells = (shapeStates[to] ?? shapeStates[from]).map(([x, y]) => ({ x, y }));
  const kicks = piece.type === 'I' ? KICKS_I : KICKS_JLSTZ;
  const list = kicks[`${from}>${to}`] || [[0, 0]];
  for (const [kx, ky] of list) {
    const candidate = { ...piece, rot: to, cells: newCells };
    const newX = piece.x + kx;
    const newY = piece.y - ky;
    if (tryMove(board, { ...candidate, x: newX, y: newY }, 0, 0)) {
      return { ...candidate, x: newX, y: newY };
    }
  }
  return piece;
}

function lockPiece(board, piece) {
  for (const c of piece.cells) {
    const x = c.x + piece.x;
    const y = c.y + piece.y;
    if (y < 0) continue;
    if (y >= TOTAL_ROWS || x < 0 || x >= COLS) continue;
    board[y][x] = piece.type;
  }
}

function clearLines(board) {
  let cleared = 0;
  for (let y = TOTAL_ROWS - 1; y >= 0; y -= 1) {
    if (board[y].every((c) => c !== 0)) {
      board.splice(y, 1);
      board.unshift(Array(COLS).fill(0));
      cleared += 1;
      y += 1;
    }
  }
  return cleared;
}

function pieceAt(board, piece) {
  for (const c of piece.cells) {
    const x = c.x + piece.x;
    const y = c.y + piece.y;
    if (y < 0 || y >= TOTAL_ROWS) continue;
    if (board[y][x] !== 0) return true;
  }
  return false;
}

function ghostPosition(board, piece) {
  let p = piece;
  while (true) {
    const next = movePiece(p, 0, 1);
    if (tryMove(board, next, 0, 0)) {
      p = next;
    } else {
      return p;
    }
  }
}

const COLOR_BY_TYPE = {
  I: '#4aa8ff', O: '#ffd24a', T: '#b18cff', S: '#46d697', Z: '#ff8a6b', J: '#6c8eff', L: '#ffb05a'
};

function cellColor(type) {
  return COLOR_BY_TYPE[type] || '#aaa';
}

export function createTetrisGame(root) {
  root.innerHTML = `
    <section class="panel tetris-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">分数</span>
          <strong data-role="score">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">行数</span>
          <strong data-role="lines">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">等级</span>
          <strong data-role="level">1</strong>
        </div>
        <div class="stat-card">
          <span class="label">连击</span>
          <strong data-role="combo">—</strong>
        </div>
        <div class="stat-card">
          <span class="label">最高分</span>
          <strong data-role="best">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="start" type="button">开始 / 重新开始</button>
        <button data-action="hold" type="button">暂存 (C)</button>
        <button data-action="pause" type="button">暂停</button>
      </div>

      <div class="ts-stage">
        <div class="ts-board" data-role="board"></div>
        <aside class="ts-side">
          <div class="ts-box">
            <header>暂存</header>
            <div class="ts-mini" data-role="hold"></div>
          </div>
          <div class="ts-box">
            <header>下一个</header>
            <div class="ts-mini" data-role="next"></div>
          </div>
        </aside>
      </div>

      <div class="ts-controls">
        <button data-move="left" type="button">◀</button>
        <button data-rotate="ccw" type="button">↶</button>
        <button data-action="drop" type="button">硬降</button>
        <button data-rotate="cw" type="button">↷</button>
        <button data-move="right" type="button">▶</button>
        <button data-action="soft" type="button">软降</button>
      </div>

      <p class="help" data-role="message">方向键移动/旋转，↓ 软降，空格硬降，C 暂存。消 1/2/3/4 行 = 100/300/500/800 分。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const scoreEl = root.querySelector('[data-role="score"]');
  const linesEl = root.querySelector('[data-role="lines"]');
  const levelEl = root.querySelector('[data-role="level"]');
  const comboEl = root.querySelector('[data-role="combo"]');
  const bestEl = root.querySelector('[data-role="best"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const holdEl = root.querySelector('[data-role="hold"]');
  const nextEl = root.querySelector('[data-role="next"]');
  const messageEl = root.querySelector('[data-role="message"]');

  let board = emptyBoard();
  let piece = null;
  let nextType = null;
  let nextQueue = [];
  let holdType = null;
  let canHold = true;
  let score = 0;
  let totalLines = 0;
  let level = 1;
  let combo = -1;
  let b2b = false;
  let bestCombo = 0;
  let tetrisCount = 0;
  let tSpinCount = 0;
  let best = loadBest();
  let startedAt = performance.now();
  let lastAction = 'spawn';
  let lastEvent = '';
  let phase = 'idle'; // idle | playing | paused | over
  let dropTimer = 0;
  let lastDrop = 0;

  function currentSpeed() {
    return Math.max(80, 600 - (level - 1) * 90);
  }

  function drawMiniBox(el, type) {
    if (!el) return;
    if (!type) {
      el.innerHTML = '<span class="ts-mini-empty">—</span>';
      return;
    }
    const shape = SHAPES[type][0];
    const xs = shape.map(([x]) => x);
    const ys = shape.map(([, y]) => y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    const cells = [];
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const inside = shape.some(([sx, sy]) => (sx - minX) === x && (sy - minY) === y);
        cells.push(`<span class="ts-mini-cell${inside ? ' on' : ''}" style="${inside ? `background:${cellColor(type)}` : ''}"></span>`);
      }
    }
    el.innerHTML = `<div class="ts-mini-grid" style="grid-template: repeat(${h}, 12px) / repeat(${w}, 12px)">${cells.join('')}</div>`;
  }

  function drawBoard() {
    // 二维网格统一合成：锁定格 + 影子 + 活动块，避免字符串手术错位
    const grid = [];
    for (let y = HIDDEN_ROWS; y < TOTAL_ROWS; y += 1) {
      const rowCells = [];
      for (let x = 0; x < COLS; x += 1) {
        const v = board[y][x];
        rowCells.push(v ? { cls: 'locked', color: cellColor(v) } : { cls: 'empty', color: '' });
      }
      grid.push(rowCells);
    }
    if (piece) {
      const ghost = ghostPosition(board, piece);
      for (const c of ghost.cells) {
        const x = c.x + ghost.x;
        const y = c.y + ghost.y;
        if (y < HIDDEN_ROWS || y >= TOTAL_ROWS) continue;
        if (x < 0 || x >= COLS) continue;
        if (grid[y - HIDDEN_ROWS][x].cls === 'empty') {
          grid[y - HIDDEN_ROWS][x] = { cls: 'ghost', color: '' };
        }
      }
      for (const c of piece.cells) {
        const x = c.x + piece.x;
        const y = c.y + piece.y;
        if (y < HIDDEN_ROWS || y >= TOTAL_ROWS) continue;
        if (x < 0 || x >= COLS) continue;
        grid[y - HIDDEN_ROWS][x] = { cls: 'active', color: cellColor(piece.type) };
      }
    }
    boardEl.innerHTML = grid.map((row) => row.map((cell) => {
      if (cell.cls === 'locked') return `<div class="ts-cell locked" style="background:${cell.color}"></div>`;
      if (cell.cls === 'active') return `<div class="ts-cell active" style="background:${cell.color}"></div>`;
      return `<div class="ts-cell ${cell.cls}"></div>`;
    }).join('')).join('');
  }

  function render() {
    scoreEl.textContent = String(score);
    linesEl.textContent = String(totalLines);
    levelEl.textContent = String(level);
    comboEl.textContent = combo > 0 ? `${combo + 1} 连` : '—';
    bestEl.textContent = String(Math.max(best, score));
    messageEl.textContent = lastEvent || '方向键移动/旋转，↓ 软降，空格硬降，C 暂存。四消与 T-spin 可接 B2B。';
    if (phase === 'over') {
      statusEl.textContent = 'Game Over';
      document.body.dataset.status = 'gameover';
    } else if (phase === 'paused') {
      statusEl.textContent = '暂停';
      document.body.dataset.status = 'paused';
    } else if (phase === 'idle') {
      statusEl.textContent = '待开始';
      document.body.dataset.status = 'paused';
    } else {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }
    drawMiniBox(holdEl, holdType);
    drawMiniBox(nextEl, nextType);
    drawBoard();
  }

  function nextFromQueue() {
    if (nextQueue.length <= 7) {
      nextQueue = nextQueue.concat(makeBag());
    }
    return nextQueue.shift();
  }

  function spawn() {
    if (nextType === null) {
      nextType = nextFromQueue();
    }
    const type = nextType;
    nextType = nextFromQueue();
    const fresh = makePiece(type);
    if (!tryMove(board, fresh, 0, 0)) {
      phase = 'over';
      return;
    }
    piece = fresh;
    canHold = true;
  }

  function startGame() {
    board = emptyBoard();
    nextQueue = [];
    nextType = null;
    holdType = null;
    piece = null;
    score = 0;
    totalLines = 0;
    level = 1;
    combo = -1;
    b2b = false;
    bestCombo = 0;
    tetrisCount = 0;
    tSpinCount = 0;
    startedAt = performance.now();
    lastAction = 'spawn';
    lastEvent = '';
    phase = 'playing';
    spawn();
    lastDrop = performance.now();
    if (dropTimer) cancelAnimationFrame(dropTimer);
    gameLoop();
    render();
  }

  function softDrop() {
    if (phase !== 'playing' || !piece) return;
    const next = movePiece(piece, 0, 1);
    if (tryMove(board, next, 0, 0)) {
      piece = next;
      score += 1; // 软降每格 1 分
      lastAction = 'drop';
    } else {
      lockAndAdvance();
    }
    render();
  }

  function hardDrop() {
    if (phase !== 'playing' || !piece) return;
    const ghost = ghostPosition(board, piece);
    const dropDistance = (ghost.y + piece.cells[0].y) - (piece.y + piece.cells[0].y);
    score += dropDistance * 2;
    piece = ghost;
    lastAction = 'drop';
    lockAndAdvance();
    render();
  }

  function lockAndAdvance() {
    if (!piece) return;
    const tSpin = detectTSpin(board, piece, lastAction, TOTAL_ROWS, COLS);
    lockPiece(board, piece);
    const cleared = clearLines(board);
    const result = scoreLock({ cleared, level, combo, b2b, tSpin });
    score += result.score;
    combo = result.combo;
    b2b = result.b2b;
    bestCombo = Math.max(bestCombo, combo);
    if (cleared === 4) tetrisCount += 1;
    if (tSpin) tSpinCount += 1;
    lastEvent = result.label ? `${result.label}  +${result.score}` : '';
    if (score > best) {
      best = score;
      try {
        localStorage.setItem(BEST_KEY, String(best));
      } catch {
        /* 忽略隐私模式 */
      }
    }
    if (cleared > 0) {
      totalLines += cleared;
      // 升级
      for (let i = LEVEL_LINES.length - 1; i >= 0; i -= 1) {
        if (totalLines >= LEVEL_LINES[i]) {
          level = i + 1;
          break;
        }
      }
    }
    spawn();
    lastAction = 'spawn';
    render();
  }

  function move(dx) {
    if (phase !== 'playing' || !piece) return;
    if (tryMove(board, piece, dx, 0)) {
      piece = { ...piece, x: piece.x + dx };
      lastAction = 'move';
      render();
    }
  }

  function rotate(dir) {
    if (phase !== 'playing' || !piece) return;
    const rotated = tryRotate(board, piece, dir);
    if (rotated !== piece) {
      piece = rotated;
      lastAction = 'rotate';
      render();
    }
  }

  function hold() {
    if (phase !== 'playing' || !piece || !canHold) return;
    const current = piece.type;
    if (holdType === null) {
      holdType = current;
      spawn();
    } else {
      const swap = holdType;
      holdType = current;
      const fresh = makePiece(swap);
      if (!tryMove(board, fresh, 0, 0)) {
        phase = 'over';
        return;
      }
      piece = fresh;
    }
    canHold = false;
    lastAction = 'hold';
    render();
  }

  function tick(now) {
    if (phase === 'playing' && piece) {
      if (now - lastDrop > currentSpeed()) {
        const next = movePiece(piece, 0, 1);
        if (tryMove(board, next, 0, 0)) {
          piece = next;
        } else {
          lockAndAdvance();
        }
        lastDrop = now;
        render();
      }
    }
    if (phase !== 'over') {
      dropTimer = requestAnimationFrame(tick);
    }
  }

  function onKeyDown(event) {
    if (event.key === ' ') {
      event.preventDefault();
      if (phase === 'idle') startGame();
      else if (phase === 'paused') {
        phase = 'playing';
        lastDrop = performance.now();
        render();
      } else if (phase === 'playing') {
        hardDrop();
      } else if (phase === 'over') {
        startGame();
      }
      return;
    }
    if (phase !== 'playing') return;
    switch (event.key) {
      case 'ArrowLeft': event.preventDefault(); move(-1); break;
      case 'ArrowRight': event.preventDefault(); move(1); break;
      case 'ArrowDown': event.preventDefault(); softDrop(); break;
      case 'ArrowUp':
      case 'x':
      case 'X': event.preventDefault(); rotate(1); break;
      case 'z':
      case 'Z':
      case 'Control': event.preventDefault(); rotate(-1); break;
      case 'c':
      case 'C':
      case 'Shift': event.preventDefault(); hold(); break;
      case 'p':
      case 'P':
        if (phase === 'playing') {
          phase = 'paused';
          render();
        } else if (phase === 'paused') {
          phase = 'playing';
          lastDrop = performance.now();
          render();
        }
        break;
    }
  }

  function onControlClick(event) {
    const btn = event.target.closest('button');
    if (!(btn instanceof HTMLElement)) return;
    const action = btn.dataset.action;
    if (action === 'start') {
      startGame();
      return;
    }
    if (action === 'hold') { hold(); return; }
    if (action === 'pause') {
      if (phase === 'playing') {
        phase = 'paused';
        render();
      } else if (phase === 'paused') {
        phase = 'playing';
        lastDrop = performance.now();
        render();
      }
      return;
    }
    if (action === 'drop') { hardDrop(); return; }
    if (action === 'soft') { softDrop(); return; }
    if (btn.dataset.move === 'left') move(-1);
    else if (btn.dataset.move === 'right') move(1);
    else if (btn.dataset.rotate === 'cw') rotate(1);
    else if (btn.dataset.rotate === 'ccw') rotate(-1);
  }

  function gameLoop() {
    dropTimer = requestAnimationFrame(tick);
  }

  document.addEventListener('keydown', onKeyDown);
  root.addEventListener('click', onControlClick);
  gameLoop();

  return {
    destroy() {
      if (dropTimer) cancelAnimationFrame(dropTimer);
      document.removeEventListener('keydown', onKeyDown);
      root.removeEventListener('click', onControlClick);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return {
        won: false,
        score,
        lines: totalLines,
        level,
        best: Math.max(best, score),
        combo: bestCombo + 1,
        tetrises: tetrisCount,
        tSpins: tSpinCount,
        timeMs: performance.now() - startedAt
      };
    }
  };
}
