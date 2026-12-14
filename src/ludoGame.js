/**
 * 飞行棋 — 经典 4 色环形赛道
 * - 4 名玩家各 4 架飞机；骰出 6 才能起飞，只有起飞额外再掷一次。
 * - 主跑道可撞飞一架对手飞机；家路径安全，必须精确到达终点。
 *
 * 所有 AI 试走都基于 cloneState；playerCanMove、选子和评分不会修改原 state。
 */

export const PLAYER = Object.freeze({ RED: 0, YELLOW: 1, GREEN: 2, BLUE: 3 });
const NAMES = ['红', '黄', '绿', '蓝'];
const COLORS = ['#ff5d6c', '#ffd24a', '#46d697', '#4aa8ff'];
export const N = 48;
export const HOME = 5;
export const STARTS = Object.freeze([5, 41, 29, 17]);
export const SAFE_TRACK_CELLS = new Set(STARTS);
const FINISH_AT = N + HOME - 1;
const RING = [
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((x) => [x, 0]),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((y) => [12, y]),
  ...[11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((x) => [x, 12]),
  ...[11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((y) => [0, y])
];
const RING_LOOKUP = new Map(RING.map(([x, y], abs) => [`${x},${y}`, abs]));
const HOME_BARS = [
  { player: PLAYER.RED, cells: [[6, 1], [6, 2], [6, 3], [6, 4], [6, 5]] },
  { player: PLAYER.YELLOW, cells: [[1, 6], [2, 6], [3, 6], [4, 6], [5, 6]] },
  { player: PLAYER.GREEN, cells: [[6, 11], [6, 10], [6, 9], [6, 8], [6, 7]] },
  { player: PLAYER.BLUE, cells: [[11, 6], [10, 6], [9, 6], [8, 6], [7, 6]] }
];

export function createState() {
  const pieces = [];
  for (let player = 0; player < 4; player += 1) {
    for (let i = 0; i < 4; i += 1) {
      pieces.push({ player, idx: -1, home: -1, finished: false, id: `${player}-${i}` });
    }
  }
  return { pieces, current: PLAYER.RED, lastRoll: 0, winner: -1, phase: 'idle' };
}

export function cloneState(state) {
  return { ...state, pieces: state.pieces.map((piece) => ({ ...piece })) };
}

export function absIndex(player, rel) {
  return (STARTS[player] + rel) % N;
}

function rollDice() {
  return 1 + Math.floor(Math.random() * 6);
}

export function getCellPosition(player, idx) {
  if (idx === -1) return { type: 'base', player };
  if (idx >= N) return { type: 'home', player, home: idx - N };
  return { type: 'track', abs: absIndex(player, idx), player };
}

/** 飞机的公开局势价值：越接近终点，被撞飞的损失越高。 */
export function pieceValue(piece) {
  if (piece.finished) return 5_000;
  if (piece.idx < 0) return 60;
  return 100 + piece.idx * 25 + (piece.idx >= N ? 500 : 0);
}

/** 实际落子会修改 state；所有试算请使用 simulateMove。 */
export function tryMove(state, piece, steps) {
  const moving = state.pieces.find((candidate) => candidate === piece || candidate.id === piece?.id);
  if (!moving) return { ok: false, reason: '棋子不在当前状态' };
  if (!Number.isInteger(steps) || steps < 1 || steps > 6) return { ok: false, reason: '骰面必须为 1–6' };
  if (moving.finished) return { ok: false, reason: '已归巢' };
  if (moving.idx === -1) {
    if (steps !== 6) return { ok: false, reason: '需骰出 6 才能起飞' };
    moving.idx = 0;
    moving.home = -1;
    return { ok: true, tookOff: true };
  }

  const target = moving.idx + steps;
  if (target > FINISH_AT) return { ok: false, reason: '超出家路径' };
  moving.idx = target;
  if (target === FINISH_AT) {
    moving.finished = true;
    return { ok: true, home: true };
  }

  // 保留原变体：仅主跑道撞飞，且一次落点撞飞一架对手。
  if (moving.idx < N) {
    const here = absIndex(moving.player, moving.idx);
    const blocker = state.pieces.find((candidate) =>
      candidate !== moving && !candidate.finished && candidate.player !== moving.player
      && candidate.idx >= 0 && candidate.idx < N
      && absIndex(candidate.player, candidate.idx) === here
    );
    if (blocker) {
      const capturedId = blocker.id;
      const capturedValue = pieceValue(blocker);
      blocker.idx = -1;
      blocker.home = -1;
      blocker.finished = false;
      return { ok: true, captured: true, capturedId, capturedIds: [capturedId], capturedValue };
    }
  }
  return { ok: true };
}

/** 在完整副本上试走，返回的新棋子也属于新 state。 */
export function simulateMove(state, piece, steps) {
  const next = cloneState(state);
  const moving = next.pieces.find((candidate) => candidate.id === piece?.id);
  if (!moving) return { state: next, piece: null, result: { ok: false, reason: '棋子不在当前状态' } };
  const result = tryMove(next, moving, steps);
  return { state: next, piece: moving, result };
}

/** 枚举公开状态下的全部合法 { piece, steps } 行动。 */
export function getLegalActions(state, player, steps) {
  const actions = [];
  for (const piece of state.pieces) {
    if (piece.player !== player || piece.finished) continue;
    const simulation = simulateMove(state, piece, steps);
    if (!simulation.result.ok) continue;
    actions.push({
      piece,
      pieceId: piece.id,
      steps,
      fromIdx: piece.idx,
      toIdx: simulation.piece.idx,
      result: simulation.result,
      capturedValue: simulation.result.capturedValue ?? 0
    });
  }
  return actions;
}

export function playerCanMove(state, player, steps) {
  return getLegalActions(state, player, steps).length > 0;
}

export function countFinished(state, player) {
  return state.pieces.filter((piece) => piece.player === player && piece.finished).length;
}

export function playerHasWon(state, player) {
  return countFinished(state, player) === 4;
}

/** 纯换边：恰好推进一个座位，并清除本回合骰面。 */
export function nextTurn(state) {
  const next = cloneState(state);
  next.current = (next.current + 1) % 4;
  next.lastRoll = 0;
  return next;
}

export function shouldRollAgain(result) {
  return Boolean(result?.ok && result.tookOff);
}

function getCellAt(x, y) {
  for (const bar of HOME_BARS) {
    const home = bar.cells.findIndex(([cx, cy]) => cx === x && cy === y);
    if (home >= 0) return { type: 'home', player: bar.player, home };
  }
  const key = `${x},${y}`;
  if (RING_LOOKUP.has(key)) return { type: 'track', abs: RING_LOOKUP.get(key), x, y };
  return null;
}

function findPiecesAt(state, x, y) {
  const cell = getCellAt(x, y);
  if (!cell) return [];
  return state.pieces.filter((piece) => {
    if (piece.finished || piece.idx === -1) return false;
    const pos = getCellPosition(piece.player, piece.idx);
    if (cell.type === 'home') return pos.type === 'home' && pos.player === cell.player && pos.home === cell.home;
    return pos.type === 'track' && pos.abs === cell.abs;
  });
}

export function absToCoord(abs) {
  const [x, y] = RING[abs % N];
  return { x, y };
}

export function computeTargets(piece, steps) {
  if (piece.finished) return null;
  if (piece.idx === -1) return steps === 6 ? [absToCoord(STARTS[piece.player])] : null;
  const target = piece.idx + steps;
  if (target > FINISH_AT) return null;
  if (target >= N) {
    const cell = HOME_BARS[piece.player].cells[target - N];
    return [{ x: cell[0], y: cell[1] }];
  }
  return [absToCoord(absIndex(piece.player, target))];
}

function normalizeLevel(level) {
  return [1, 2, 3].includes(Number(level)) ? Number(level) : 2;
}

function randomAction(actions, rng) {
  const value = Number(rng());
  const normalized = Number.isFinite(value) ? Math.max(0, Math.min(0.999999999, value)) : 0;
  return actions[Math.floor(normalized * actions.length)];
}

/**
 * 估计三家对手下一轮用 1–6 骰面撞飞己方飞机的期望损失。
 * 每个对手的一种骰面只计一次，避免同一骰面多架飞机重复累计概率。
 */
export function estimateCaptureRisk(state, player) {
  let expectedLoss = 0;
  const targets = state.pieces.filter((piece) =>
    piece.player === player && !piece.finished && piece.idx >= 0 && piece.idx < N
  );

  for (const target of targets) {
    const targetAbs = absIndex(target.player, target.idx);
    for (let opponent = 0; opponent < 4; opponent += 1) {
      if (opponent === player) continue;
      const threateningFaces = new Set();
      for (let die = 1; die <= 6; die += 1) {
        for (const attacker of state.pieces) {
          if (attacker.player !== opponent || attacker.finished || attacker.idx < 0 || attacker.idx >= N) continue;
          const landing = attacker.idx + die;
          if (landing < N && absIndex(opponent, landing) === targetAbs) {
            threateningFaces.add(die);
            break;
          }
        }
      }
      expectedLoss += (threateningFaces.size / 6) * pieceValue(target);
    }
  }
  return expectedLoss;
}

function levelTwoAction(actions) {
  const home = actions.filter((action) => action.result.home);
  if (home.length) return home.sort((a, b) => b.toIdx - a.toIdx)[0];

  const captures = actions.filter((action) => action.result.captured);
  if (captures.length) {
    return captures.sort((a, b) => b.capturedValue - a.capturedValue || b.toIdx - a.toIdx)[0];
  }

  const takeoffs = actions.filter((action) => action.result.tookOff);
  if (takeoffs.length) return takeoffs[0];

  return [...actions].sort((a, b) => {
    const aHomePath = a.toIdx >= N ? 1 : 0;
    const bHomePath = b.toIdx >= N ? 1 : 0;
    return bHomePath - aHomePath || b.toIdx - a.toIdx || a.pieceId.localeCompare(b.pieceId);
  })[0];
}

function masterScore(state, player, action) {
  const simulation = simulateMove(state, action.piece, action.steps);
  const moved = simulation.piece;
  let score = moved.idx * 10 + action.steps * 18;

  // 精确归巢始终优先；高价值吃子其次，再吃普通推进与起飞收益。
  if (action.result.home) score += 100_000 + pieceValue(moved);
  if (action.result.captured) score += 9_000 + action.capturedValue * 12;
  if (action.result.tookOff) score += 1_800;

  if (moved.idx >= N && !moved.finished) {
    score += 1_400 + (moved.idx - N) * 150; // 家路径不会被撞飞。
  } else if (moved.idx >= 0 && moved.idx < N && SAFE_TRACK_CELLS.has(absIndex(player, moved.idx))) {
    score += 120; // 传统安全格的位置奖励；实际风险仍按本游戏公开碰撞规则计算。
  }

  score -= estimateCaptureRisk(simulation.state, player) * 0.55;
  return score;
}

/** 返回完整行动；piece 始终引用原 state，试走副本不会泄露给调用方。 */
export function aiChooseAction(state, player, steps, level = 2, rng = Math.random) {
  const actions = getLegalActions(state, player, steps);
  if (actions.length === 0) return null;
  level = normalizeLevel(level);
  if (level === 1) return randomAction(actions, rng);
  if (level === 2) return levelTwoAction(actions);

  let best = actions[0];
  let bestScore = -Infinity;
  for (const action of actions) {
    const score = masterScore(state, player, action);
    if (score > bestScore) {
      bestScore = score;
      best = action;
    }
  }
  return best;
}

/** 兼容原选子接口：只返回原 state 中的棋子，绝不通过试走修改它。 */
export function aiSelectMove(state, player, steps, level = 2, rng = Math.random) {
  const action = aiChooseAction(state, player, steps, level, rng);
  return action ? state.pieces.find((piece) => piece.id === action.pieceId) ?? null : null;
}

/**
 * 纯 AI 掷骰结算。非起飞行动/无合法行动恰好换一家；起飞保持原座位，
 * 由调用方安排下一次掷骰。固定 steps 序列即可确定性地测试整条座位链。
 */
export function runAiRoll(state, steps, level = 2, rng = Math.random) {
  const player = state.current;
  if (state.winner >= 0) {
    return { state: cloneState(state), player, action: null, result: { ok: false, reason: '对局已结束' }, extraRoll: false };
  }

  const working = cloneState(state);
  working.lastRoll = steps;
  const action = aiChooseAction(working, player, steps, level, rng);
  let result = { ok: false, reason: '无合法行动' };
  if (action) {
    const piece = working.pieces.find((candidate) => candidate.id === action.pieceId);
    result = tryMove(working, piece, steps);
  }
  if (result.ok && playerHasWon(working, player)) working.winner = player;
  const extraRoll = working.winner < 0 && shouldRollAgain(result);
  let next = working;
  if (working.winner < 0 && !extraRoll) next = nextTurn(working);
  next.lastRoll = 0;
  return {
    state: next,
    player,
    action: action ? { pieceId: action.pieceId, steps } : null,
    result,
    extraRoll
  };
}

export function createLudoGame(root) {
  root.innerHTML = `
    <section class="panel ludo-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card"><span class="label">当前</span><strong data-role="turn">红</strong></div>
        <div class="stat-card"><span class="label">骰子</span><strong data-role="dice">—</strong></div>
        <div class="stat-card"><span class="label">已归巢</span><strong data-role="homed">0/4</strong></div>
        <div class="stat-card"><span class="label">状态</span><strong data-role="status" class="status-badge">进行中</strong></div>
      </section>

      <div class="actions">
        <div class="difficulty-chips" data-role="level" role="radiogroup" aria-label="AI 强度"></div>
        <button data-action="roll" type="button">掷骰</button>
        <button data-action="restart" type="button">重新开始</button>
      </div>

      <div class="ludo-board" data-role="board"></div>
      <p class="help" data-role="message">骰出 6 起飞，起飞后再掷一次；撞飞对手返回起点；需精确归巢。</p>
    </section>
  `;

  const turnEl = root.querySelector('[data-role="turn"]');
  const diceEl = root.querySelector('[data-role="dice"]');
  const homedEl = root.querySelector('[data-role="homed"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const boardEl = root.querySelector('[data-role="board"]');
  const messageEl = root.querySelector('[data-role="message"]');
  const levelEl = root.querySelector('[data-role="level"]');
  const rollButton = root.querySelector('[data-action="roll"]');
  const LEVEL_KEY = 'lobby:ludo-level';
  let level = (() => {
    try {
      const saved = Number(localStorage.getItem(LEVEL_KEY));
      return [1, 2, 3].includes(saved) ? saved : 2;
    } catch {
      return 2;
    }
  })();

  let state = createState();
  let lastRoll = 0;
  let selectedPieceId = null;
  let legalTargets = [];
  let busy = false;
  let aiTimerId = 0;

  function renderLevelChips() {
    levelEl.innerHTML = [[1, '入门'], [2, '进阶'], [3, '大师']].map(([value, label]) => `
      <button type="button" role="radio" aria-checked="${value === level}" class="difficulty-chip ${value === level ? 'active' : ''}" data-level="${value}">${label}</button>
    `).join('');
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

  function renderPiece(piece) {
    const selected = selectedPieceId === piece.id ? 'selected' : '';
    return `<span class="ludo-plane ${selected}" style="background: ${COLORS[piece.player]}" data-piece-id="${piece.id}"></span>`;
  }

  function render() {
    turnEl.textContent = NAMES[state.current];
    diceEl.textContent = lastRoll ? String(lastRoll) : '—';
    homedEl.textContent = `${countFinished(state, state.current)}/4`;
    statusEl.textContent = state.winner >= 0
      ? `${NAMES[state.winner]} 胜！`
      : busy ? (state.current === PLAYER.RED ? '等待换方…' : 'AI 思考中…') : '进行中';
    document.body.dataset.status = state.winner >= 0 ? 'gameover' : 'running';
    rollButton.disabled = state.winner >= 0 || busy || state.current !== PLAYER.RED || lastRoll > 0;

    const cells = [];
    for (let y = 0; y < 13; y += 1) {
      for (let x = 0; x < 13; x += 1) {
        const pieces = findPiecesAt(state, x, y);
        const isLegal = legalTargets.some((target) => target.x === x && target.y === y);
        const isSelected = selectedPieceId && pieces.some((piece) => piece.id === selectedPieceId);
        const classes = ['ludo-cell', getCellClass(x, y)];
        if (isLegal) classes.push('legal-target');
        if (isSelected) classes.push('selected');
        cells.push(`<div class="${classes.join(' ')}" data-x="${x}" data-y="${y}">${pieces.map(renderPiece).join('')}</div>`);
      }
    }
    boardEl.innerHTML = cells.join('');
  }

  function clearSelection() {
    selectedPieceId = null;
    legalTargets = [];
  }

  function selectPiece(piece) {
    const actual = state.pieces.find((candidate) => candidate.id === piece?.id && candidate.player === state.current);
    if (!actual || lastRoll === 0) {
      messageEl.textContent = '请先掷骰';
      return;
    }
    const action = getLegalActions(state, state.current, lastRoll).find((candidate) => candidate.pieceId === actual.id);
    const targets = action ? computeTargets(actual, lastRoll) : null;
    if (!targets) {
      messageEl.textContent = '这架飞机没有合法走法';
      return;
    }
    selectedPieceId = actual.id;
    legalTargets = targets;
    render();
  }

  function selectablePieceAt(x, y) {
    const ownStart = absToCoord(STARTS[state.current]);
    if (lastRoll === 6 && ownStart.x === x && ownStart.y === y) {
      const waiting = state.pieces.find((piece) => piece.player === state.current && !piece.finished && piece.idx === -1);
      if (waiting) return waiting;
    }
    return findPiecesAt(state, x, y).find((piece) => piece.player === state.current && !piece.finished) ?? null;
  }

  function moveSelectedPiece() {
    const piece = state.pieces.find((candidate) => candidate.id === selectedPieceId && candidate.player === state.current);
    const action = piece
      ? getLegalActions(state, state.current, lastRoll).find((candidate) => candidate.pieceId === piece.id)
      : null;
    if (!piece || !action) {
      clearSelection();
      messageEl.textContent = '该行动已失效，请重新选择';
      render();
      return;
    }

    const result = tryMove(state, piece, lastRoll);
    const tookOff = shouldRollAgain(result);
    lastRoll = 0;
    state.lastRoll = 0;
    clearSelection();
    if (result.tookOff) messageEl.textContent = '起飞！再掷一次';
    else if (result.captured) messageEl.textContent = '撞飞了对手！';
    else if (result.home) messageEl.textContent = '一架飞机精确归巢！';
    else messageEl.textContent = `红方前进 ${action.steps} 格`;

    if (playerHasWon(state, state.current)) {
      state.winner = state.current;
      busy = false;
      render();
      return;
    }
    if (tookOff) {
      // 人机共用 shouldRollAgain：仅起飞加掷，座位保持不变。
      busy = false;
      render();
    } else {
      advanceTurn();
    }
  }

  function onBoardClick(event) {
    if (state.winner >= 0 || busy || state.current !== PLAYER.RED) return;
    const cell = event.target.closest('.ludo-cell');
    if (!(cell instanceof HTMLElement)) return;
    const x = Number(cell.dataset.x);
    const y = Number(cell.dataset.y);

    if (selectedPieceId) {
      if (legalTargets.some((target) => target.x === x && target.y === y)) {
        moveSelectedPiece();
        return;
      }
      const other = selectablePieceAt(x, y);
      if (other) selectPiece(other);
      else {
        clearSelection();
        render();
      }
      return;
    }

    const piece = selectablePieceAt(x, y);
    if (piece && lastRoll > 0) selectPiece(piece);
    else {
      messageEl.textContent = lastRoll === 0 ? '请先掷骰' : '点击自己的飞机选择';
      render();
    }
  }

  function cancelTimer() {
    if (aiTimerId) clearTimeout(aiTimerId);
    aiTimerId = 0;
  }

  function advanceTurn() {
    cancelTimer();
    if (state.winner >= 0) return;
    state = nextTurn(state);
    lastRoll = 0;
    clearSelection();
    busy = false;
    render();
    if (state.current !== PLAYER.RED) scheduleAiTurn();
  }

  function scheduleAiTurn() {
    if (state.winner >= 0 || state.current === PLAYER.RED || aiTimerId) return;
    busy = true;
    render();
    aiTimerId = window.setTimeout(() => {
      aiTimerId = 0;
      if (state.winner >= 0 || state.current === PLAYER.RED) {
        busy = false;
        render();
        return;
      }

      const value = rollDice();
      let turn;
      try {
        turn = runAiRoll(state, value, level);
      } catch {
        // 任何异常都安全换边一次，避免定时器链卡死或跳座。
        turn = {
          state: nextTurn(state),
          player: state.current,
          action: null,
          result: { ok: false, reason: 'AI 无法行动' },
          extraRoll: false
        };
      }
      state = turn.state;
      lastRoll = 0;
      clearSelection();
      messageEl.textContent = `${NAMES[turn.player]} 掷出 ${value}`;
      if (turn.result.ok) {
        if (turn.result.tookOff) messageEl.textContent += '，起飞，再掷一次';
        else if (turn.result.captured) messageEl.textContent += '，撞飞对手';
        else if (turn.result.home) messageEl.textContent += '，精确归巢';
        else messageEl.textContent += '，推进';
      } else {
        messageEl.textContent += '，无子可走，跳过';
      }

      busy = false;
      render();
      if (state.winner < 0 && state.current !== PLAYER.RED) scheduleAiTurn();
    }, 700);
  }

  function onRoll() {
    if (state.winner >= 0 || busy || state.current !== PLAYER.RED || lastRoll > 0) return;
    const value = rollDice();
    lastRoll = value;
    state.lastRoll = value;
    clearSelection();
    const actions = getLegalActions(state, state.current, value);
    messageEl.textContent = `你掷出 ${value}，点选一架可走的飞机`;

    if (actions.length > 0) {
      // 默认给出起飞目标，玩家仍可改选其他 active 飞机。
      const preferred = actions.find((action) => action.result.tookOff) ?? actions[0];
      selectPiece(preferred.piece);
      return;
    }

    messageEl.textContent = `你掷出 ${value}，无子可走，自动跳过`;
    busy = true;
    render();
    aiTimerId = window.setTimeout(() => {
      aiTimerId = 0;
      if (state.winner < 0 && state.current === PLAYER.RED) advanceTurn();
      else {
        busy = false;
        render();
      }
    }, 700);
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
    cancelTimer();
    state = createState();
    lastRoll = 0;
    clearSelection();
    busy = false;
    document.body.dataset.status = 'running';
    messageEl.textContent = '新一局，红色先走。';
    render();
  }

  boardEl.addEventListener('click', onBoardClick);
  levelEl.addEventListener('click', onLevelClick);
  rollButton.addEventListener('click', onRoll);
  root.querySelector('[data-action="restart"]').addEventListener('click', onRestart);
  renderLevelChips();
  render();

  return {
    destroy() {
      cancelTimer();
      boardEl.removeEventListener('click', onBoardClick);
      levelEl.removeEventListener('click', onLevelClick);
      rollButton.removeEventListener('click', onRoll);
      root.querySelector('[data-action="restart"]')?.removeEventListener('click', onRestart);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return { won: state.winner === PLAYER.RED, level };
    }
  };
}
