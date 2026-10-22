/**
 * 飞行棋 — 经典 4 色环形赛道
 * - 4 名玩家，红黄绿蓝，4 架飞机。
 * - 52 格主跑道（环形）+ 各色独立家路径（中央 4 根彩条）。
 * - 骰出 6 才能起飞；落点撞飞对手（返回起点）；精确落入家路径终点。
 */

const PLAYER = { RED: 0, YELLOW: 1, GREEN: 2, BLUE: 3 };
const NAMES = ['红', '黄', '绿', '蓝'];
const COLORS = ['#ff5d6c', '#ffd24a', '#46d697', '#4aa8ff'];
const N = 52; // 主跑道
const HOME = 6; // 家路径长度
const ENTRY = [50, 11, 24, 37]; // 各色进入家路径的入口绝对位置

function createState() {
  const pieces = [];
  for (let p = 0; p < 4; p += 1) {
    for (let i = 0; i < 4; i += 1) {
      pieces.push({ player: p, idx: -1, home: -1, finished: false, id: `${p}-${i}` });
    }
  }
  return { pieces, current: PLAYER.RED, lastRoll: 0, winner: -1, phase: 'idle' };
}

function absIndex(player, rel) {
  return (ENTRY[player] + rel) % N;
}

function rollDice() {
  return 1 + Math.floor(Math.random() * 6);
}

function isAtHome(player, rel) {
  return rel >= N;
}

function canEnterHome(player, rel, steps) {
  return rel + steps === N;
}

function getCellPosition(player, idx) {
  // idx: -1 (起点), 0..N-1 (主跑道), N..N+HOME-1 (家路径)
  if (idx === -1) return { type: 'base', player };
  if (idx >= N) {
    const home = idx - N;
    return { type: 'home', player, home };
  }
  const abs = absIndex(player, idx);
  return { type: 'track', abs, player };
}

function tryMove(state, piece, steps) {
  if (piece.finished) return { ok: false, reason: '已归巢' };
  if (piece.idx === -1) {
    if (steps === 6) {
      piece.idx = 0;
      return { ok: true, tookOff: true };
    }
    return { ok: false, reason: '需骰出 6 才能起飞' };
  }
  if (ENTRY.includes(absIndex(piece.player, piece.idx))) {
    if (canEnterHome(piece.player, piece.idx, steps)) {
      piece.idx = N; // 家路径位置 0
      piece.finished = true;
      return { ok: true, home: true };
    }
    if (piece.idx + steps - N > HOME - 1) {
      return { ok: false, reason: '超出家路径' };
    }
  }
  piece.idx += steps;
  // 检查重叠（撞飞）
  if (piece.idx < N) {
    const here = absIndex(piece.player, piece.idx);
    const blocker = state.pieces.find(
      (p) => p !== piece && !p.finished && p.player !== piece.player && p.idx >= 0 && p.idx < N
        && absIndex(p.player, p.idx) === here
    );
    if (blocker) {
      blocker.idx = -1;
      blocker.home = -1;
      blocker.finished = false;
      return { ok: true, captured: true };
    }
  }
  return { ok: true };
}

function countFinished(state, player) {
  return state.pieces.filter((p) => p.player === player && p.finished).length;
}

function playerHasWon(state, player) {
  return countFinished(state, player) === 4;
}

function getCellAt(x, y, state) {
  // 棋盘为环形跑道，13×13 含中央 4 个家路径彩条
  // 主跑道：周长 52 格，每边 13 格
  // 上边：y=0, x 1..12
  // 右边：x=12, y 1..12
  // 下边：y=12, x 11..1
  // 左边：x=0, y 11..1
  // 中央：x=6 或 y=6 是家路径
  // 4 角：(0,0), (12,0), (12,12), (0,12) 是大本营标记
  if (x === 6 && y >= 1 && y <= 5) return { type: 'home', player: PLAYER.RED, home: y - 1 };
  if (y === 6 && x >= 1 && x <= 5) return { type: 'home', player: PLAYER.YELLOW, home: x - 1 };
  if (x === 6 && y >= 7 && y <= 11) return { type: 'home', player: PLAYER.GREEN, home: 5 - (y - 7) };
  if (y === 6 && x >= 7 && x <= 11) return { type: 'home', player: PLAYER.BLUE, home: x - 7 };

  if (y === 0 && x >= 1 && x <= 12) {
    const abs = absIndex(PLAYER.RED, 6 - x);
    return { type: 'track', abs, x, y };
  }
  if (x === 12 && y >= 1 && y <= 12) {
    const abs = absIndex(PLAYER.RED, 6 + y);
    return { type: 'track', abs, x, y };
  }
  if (y === 12 && x >= 1 && x <= 12) {
    const abs = absIndex(PLAYER.RED, 32 - x);
    return { type: 'track', abs, x, y };
  }
  if (x === 0 && y >= 1 && y <= 12) {
    const abs = absIndex(PLAYER.RED, 44 - y);
    return { type: 'track', abs, x, y };
  }
  return null;
}

function findPiecesAt(state, x, y) {
  const cell = getCellAt(x, y, state);
  if (!cell) return [];
  return state.pieces.filter((p) => {
    if (p.finished) return false;
    if (p.idx === -1) return false;
    const pos = getCellPosition(p.player, p.idx);
    if (cell.type === 'home' && pos.type === 'home' && pos.player === cell.player && pos.home === cell.home) return true;
    if (cell.type === 'track' && pos.type === 'track' && pos.abs === cell.abs) return true;
    return false;
  });
}

function playerCanMove(state, player, steps) {
  return state.pieces.some((p) => {
    if (p.player !== player || p.finished) return false;
    const snapshot = JSON.parse(JSON.stringify(state));
    const result = tryMove(state, p, steps);
    Object.assign(state, snapshot);
    return result.ok;
  });
}

function aiSelectMove(state, player, steps) {
  // 优先级：能起飞 > 能吃子 > 能进家 > 其余
  const pieces = state.pieces.filter((p) => p.player === player && !p.finished);
  // 1) 6 出起飞
  if (steps === 6) {
    const waiting = pieces.find((p) => p.idx === -1);
    if (waiting) return waiting;
  }
  // 2) 能吃子
  for (const p of pieces) {
    if (p.idx === -1) continue;
    const here = absIndex(p.player, p.idx);
    const target = p.idx + steps;
    let tgtAbs = null;
    if (ENTRY.includes(here) && canEnterHome(p.player, p.idx, steps)) continue;
    if (target < N) {
      tgtAbs = absIndex(p.player, target);
    }
    if (tgtAbs === null) continue;
    const hasEnemy = state.pieces.some(
      (q) => q !== p && q.player !== player && !q.finished && q.idx >= 0 && q.idx < N
        && absIndex(q.player, q.idx) === tgtAbs
    );
    if (hasEnemy) return p;
  }
  // 3) 任何能动
  for (const p of pieces) {
    const snapshot = JSON.parse(JSON.stringify(state));
    const result = tryMove(state, p, steps);
    Object.assign(state, snapshot);
    if (result.ok) return p;
  }
  return null;
}

export function createLudoGame(root) {
  root.innerHTML = `
    <section class="panel ludo-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">当前</span>
          <strong data-role="turn">红</strong>
        </div>
        <div class="stat-card">
          <span class="label">骰子</span>
          <strong data-role="dice">—</strong>
        </div>
        <div class="stat-card">
          <span class="label">已归巢</span>
          <strong data-role="homed">0/4</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="roll" type="button">掷骰</button>
        <button data-action="restart" type="button">重新开始</button>
      </div>

      <div class="ludo-board" data-role="board"></div>

      <p class="help" data-role="message">骰出 6 起飞；飞机停在某格可被点选走子。撞飞对手返回起点；需精确落入家路径终点。</p>
    </section>
  `;

  const turnEl = root.querySelector('[data-role="turn"]');
  const diceEl = root.querySelector('[data-role="dice"]');
  const homedEl = root.querySelector('[data-role="homed"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const boardEl = root.querySelector('[data-role="board"]');
  const messageEl = root.querySelector('[data-role="message"]');

  let state = createState();
  let lastRoll = 0;
  let selectedPiece = null;
  let legalTargets = [];
  let busy = false;

  function render() {
    turnEl.textContent = NAMES[state.current];
    diceEl.textContent = lastRoll ? String(lastRoll) : '—';
    homedEl.textContent = `${countFinished(state, state.current)}/4`;
    statusEl.textContent = state.winner >= 0 ? `${NAMES[state.winner]} 胜！` : busy ? 'AI 思考中…' : '进行中';
    document.body.dataset.status = state.winner >= 0 ? 'gameover' : 'running';

    const cells = [];
    for (let y = 0; y < 13; y += 1) {
      for (let x = 0; x < 13; x += 1) {
        const cellClass = getCellClass(x, y);
        const pieces = findPiecesAt(state, x, y);
        const isLegal = legalTargets.some((t) => t.x === x && t.y === y);
        const isSelected = selectedPiece && pieces.some((p) => p.id === selectedPiece.id);
        const classes = ['ludo-cell', cellClass];
        if (isLegal) classes.push('legal-target');
        if (isSelected) classes.push('selected');
        cells.push(`
          <div class="${classes.join(' ')}" data-x="${x}" data-y="${y}">
            ${pieces.map(renderPiece).join('')}
          </div>
        `);
      }
    }
    boardEl.innerHTML = cells.join('');
  }

  function getCellClass(x, y) {
    if (x === 6 && y >= 1 && y <= 5) return 'home red-home';
    if (y === 6 && x >= 1 && x <= 5) return 'home yellow-home';
    if (x === 6 && y >= 7 && y <= 11) return 'home green-home';
    if (y === 6 && x >= 7 && x <= 11) return 'home blue-home';
    if (y === 0 && x >= 1 && x <= 12 && x !== 6) return 'track';
    if (x === 12 && y >= 1 && y <= 12 && y !== 6) return 'track';
    if (y === 12 && x >= 1 && x <= 12 && x !== 6) return 'track';
    if (x === 0 && y >= 1 && y <= 12 && y !== 6) return 'track';
    if (x === 6 && y === 0) return 'start red';
    if (x === 12 && y === 6) return 'start yellow';
    if (x === 6 && y === 12) return 'start green';
    if (x === 0 && y === 6) return 'start blue';
    if (x === 6 && y === 6) return 'center';
    return 'void';
  }

  function renderPiece(p) {
    const selected = selectedPiece && selectedPiece.id === p.id ? 'selected' : '';
    return `<span class="ludo-plane ${selected}" style="background: ${COLORS[p.player]}" data-piece-id="${p.id}"></span>`;
  }

  function getCellAtSimple(x, y) {
    if (x === 6 && y >= 1 && y <= 5) return { home: { player: PLAYER.RED, home: y - 1 } };
    if (y === 6 && x >= 1 && x <= 5) return { home: { player: PLAYER.YELLOW, home: x - 1 } };
    if (x === 6 && y >= 7 && y <= 11) return { home: { player: PLAYER.GREEN, home: 5 - (y - 7) } };
    if (y === 6 && x >= 7 && x <= 11) return { home: { player: PLAYER.BLUE, home: x - 7 } };
    return null;
  }

  function computeTargets(piece, steps) {
    if (piece.finished || piece.idx === -1) return null;
    if (ENTRY.includes(absIndex(piece.player, piece.idx))) {
      if (canEnterHome(piece.player, piece.idx, steps)) {
        return [{ x: 6, y: 1 }]; // 简化：固定家路径入口
      }
    }
    const target = piece.idx + steps;
    if (target >= N) return null; // 超家路径
    const abs = absIndex(piece.player, target);
    return [absToCoord(abs)];
  }

  function absToCoord(abs) {
    // 主跑道 52 格的 4×13 坐标
    if (abs < 13) {
      // 上边 0-12 对应 (6,0)→(-6,0)
      return { x: 6 - abs, y: 0 };
    }
    if (abs < 26) {
      // 右边 13-25 对应 (12,1)→(12,12)
      return { x: 12, y: abs - 12 };
    }
    if (abs < 39) {
      // 下边 26-38 对应 (11,12)→(-1,12)
      return { x: 38 - abs, y: 12 };
    }
    // 左边 39-51 对应 (0,11)→(0,0)
    return { x: 0, y: 51 - abs };
  }

  function onBoardClick(event) {
    if (state.winner >= 0 || busy) return;
    const cell = event.target.closest('.ludo-cell');
    if (!(cell instanceof HTMLElement)) return;
    const x = Number(cell.dataset.x);
    const y = Number(cell.dataset.y);

    // 选了飞机：点目标移动
    if (selectedPiece) {
      if (legalTargets.some((t) => t.x === x && t.y === y)) {
        const steps = lastRoll;
        const snapshot = JSON.parse(JSON.stringify(state));
        const result = tryMove(state, selectedPiece, steps);
        if (result.ok) {
          lastRoll = 0;
          selectedPiece = null;
          legalTargets = [];
          if (result.tookOff) {
            messageEl.textContent = '🎉 起飞！再掷一次';
          } else if (result.captured) {
            messageEl.textContent = '✈️ 撞飞了对手！';
          }
          if (playerHasWon(state, state.current)) {
            state.winner = state.current;
            render();
            return;
          }
          if (!result.tookOff) {
            nextTurn();
          } else {
            // 起飞后重掷，不换人
            render();
          }
        } else {
          // 回退
          Object.assign(state, snapshot);
          messageEl.textContent = result.reason || '无法移动';
          render();
        }
        return;
      }
      // 点到其他飞机的位置 → 重新选择
      const other = state.pieces.find((p) => {
        if (p.player !== state.current || p.finished || p.idx === -1) return false;
        const pos = getCellPosition(p.player, p.idx);
        if (pos.type === 'home' && x === 6 && (y >= 1 && y <= 5) && pos.player === PLAYER.RED && pos.home === y - 1) return true;
        if (pos.type === 'home' && x === 6 && (y >= 7 && y <= 11) && pos.player === PLAYER.GREEN && pos.home === 5 - (y - 7)) return true;
        if (pos.type === 'home' && y === 6 && (x >= 1 && x <= 5) && pos.player === PLAYER.YELLOW && pos.home === x - 1) return true;
        if (pos.type === 'home' && y === 6 && (x >= 7 && x <= 11) && pos.player === PLAYER.BLUE && pos.home === x - 7) return true;
        if (pos.type === 'track') {
          const c = absToCoord(pos.abs);
          return c.x === x && c.y === y;
        }
        return false;
      });
      if (other) {
        selectPiece(other);
      } else {
        selectedPiece = null;
        legalTargets = [];
        render();
      }
      return;
    }

    // 没选飞机：选一台自己的飞机
    const piece = state.pieces.find((p) => {
      if (p.player !== state.current || p.finished || p.idx === -1) return false;
      const pos = getCellPosition(p.player, p.idx);
      if (pos.type === 'home') {
        const cells = {
          [PLAYER.RED]: (pX, pY) => pX === 6 && pY >= 1 && pY <= 5 && pos.home === pY - 1,
          [PLAYER.GREEN]: (pX, pY) => pX === 6 && pY >= 7 && pY <= 11 && pos.home === 5 - (pY - 7),
          [PLAYER.YELLOW]: (pX, pY) => pY === 6 && pX >= 1 && pX <= 5 && pos.home === pX - 1,
          [PLAYER.BLUE]: (pX, pY) => pY === 6 && pX >= 7 && pX <= 11 && pos.home === pX - 7
        };
        return cells[pos.player] && cells[pos.player](x, y);
      }
      const c = absToCoord(pos.abs);
      return c.x === x && c.y === y;
    });
    if (piece && lastRoll > 0) {
      selectPiece(piece);
    } else {
      messageEl.textContent = lastRoll === 0 ? '请先掷骰' : '点击自己的飞机选择';
      render();
    }
  }

  function selectPiece(piece) {
    if (lastRoll === 0) {
      messageEl.textContent = '请先掷骰';
      return;
    }
    const targets = computeTargets(piece, lastRoll);
    if (!targets) {
      messageEl.textContent = '这架飞机没有合法走法';
      return;
    }
    selectedPiece = piece;
    legalTargets = targets;
    render();
  }

  function nextTurn() {
    state.current = (state.current + 1) % 4;
    selectedPiece = null;
    legalTargets = [];
    lastRoll = 0;
    if (playerHasWon(state, state.current)) {
      state.winner = state.current;
      render();
      return;
    }
    if (state.current !== PLAYER.RED) {
      busy = true;
      render();
      window.setTimeout(() => {
        const value = rollDice();
        lastRoll = value;
        const pick = aiSelectMove(state, state.current, value);
        messageEl.textContent = `${NAMES[state.current]} 掷出 ${value}`;
        if (pick) {
          const result = tryMove(state, pick, value);
          if (result.ok) {
            if (result.tookOff) messageEl.textContent += '，起飞！';
            else if (result.captured) messageEl.textContent += '，撞飞！';
          }
        } else {
          messageEl.textContent += '，跳过';
        }
        lastRoll = 0;
        if (playerHasWon(state, state.current)) {
          state.winner = state.current;
        } else {
          state.current = (state.current + 1) % 4;
        }
        busy = false;
        render();
        // 链式：下一个 AI
        if (state.winner < 0 && state.current !== PLAYER.RED) {
          nextTurn();
        }
      }, 700);
    } else {
      render();
    }
  }

  function onRoll() {
    if (state.winner >= 0 || busy) return;
    if (state.current !== PLAYER.RED) return;
    const value = rollDice();
    lastRoll = value;
    messageEl.textContent = `你掷出 ${value}，点选一架可走的飞机`;
    // 自动选择第一架可走的
    const movable = state.pieces.filter((p) => p.player === state.current && !p.finished);
    const canMove = movable.find((p) => {
      const snapshot = JSON.parse(JSON.stringify(state));
      const result = tryMove(state, p, value);
      Object.assign(state, snapshot);
      return result.ok;
    });
    if (canMove) {
      selectPiece(canMove);
    } else {
      messageEl.textContent = `你掷出 ${value}，无子可走，自动跳过`;
      window.setTimeout(() => {
        state.current = (state.current + 1) % 4;
        lastRoll = 0;
        render();
        if (state.current !== PLAYER.RED) nextTurn();
      }, 1000);
    }
  }

  function onRestart() {
    state = createState();
    lastRoll = 0;
    selectedPiece = null;
    legalTargets = [];
    busy = false;
    document.body.dataset.status = 'running';
    messageEl.textContent = '新一局，红色先走。';
    render();
  }

  boardEl.addEventListener('click', onBoardClick);
  root.querySelector('[data-action="roll"]').addEventListener('click', onRoll);
  root.querySelector('[data-action="restart"]').addEventListener('click', onRestart);

  render();

  return {
    destroy() {
      boardEl.removeEventListener('click', onBoardClick);
      root.querySelector('[data-action="roll"]')?.removeEventListener('click', onRoll);
      root.querySelector('[data-action="restart"]')?.removeEventListener('click', onRestart);
      root.innerHTML = '';
    },
    resize() {}
  };
}
