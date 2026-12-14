/**
 * 点格棋 Dots & Boxes
 * - 6×6 个点构成 5×5=25 个格子，轮流在相邻两点间连线。
 * - 谁补上格子的第 4 条边就占下该格并额外获得一次行动。
 * - 支持人机对战与双人同屏；AI 会优先补格、避免送格，但不算深，适合休闲对局。
 */

const DOTS = 6; // 每边点数
const BOXES = DOTS - 1;
const AI_DELAY_MS = 520;

// hEdges[y][x]：点 (x,y)-(x+1,y) 之间的横线，y∈[0,BOXES]，x∈[0,BOXES-1]
// vEdges[y][x]：点 (x,y)-(x,y+1) 之间的竖线，y∈[0,BOXES-1]，x∈[0,BOXES]
function createEdges(rows, cols) {
  return Array.from({ length: rows }, () => Array(cols).fill(null));
}

function availableEdgesFor(state, side) {
  return availableEdges(state);
}

function availableEdges(state) {
  const result = [];
  for (let y = 0; y <= BOXES; y += 1) {
    for (let x = 0; x < BOXES; x += 1) {
      if (!state.hEdges[y][x]) {
        result.push({ type: 'h', x, y });
      }
    }
  }
  for (let y = 0; y < BOXES; y += 1) {
    for (let x = 0; x <= BOXES; x += 1) {
      if (!state.vEdges[y][x]) {
        result.push({ type: 'v', x, y });
      }
    }
  }
  return result;
}

function boxEdgeCount(state, x, y) {
  let count = 0;
  if (state.hEdges[y][x]) count += 1;
  if (state.hEdges[y + 1][x]) count += 1;
  if (state.vEdges[y][x]) count += 1;
  if (state.vEdges[y][x + 1]) count += 1;
  return count;
}

function edgeNeighborBoxes(edge) {
  return edge.type === 'h'
    ? [[edge.x, edge.y - 1], [edge.x, edge.y]]
    : [[edge.x - 1, edge.y], [edge.x, edge.y]];
}

function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < BOXES && y < BOXES;
}

function completesBox(state, edge) {
  return edgeNeighborBoxes(edge).some(([x, y]) => inBounds(x, y) && boxEdgeCount(state, x, y) === 3);
}

/** 走后是否让对手立刻有格可补；与“这一手自己补格”不是一回事 */
export function givesAwayBox(state, edge, owner = state.current ?? 'two') {
  const test = cloneState(state);
  const claimed = applyEdge(test, edge, owner);
  if (claimed.length > 0) return false;
  return availableEdges(test).some((next) => completesBox(test, next));
}

function countSafeEdges(state) {
  return availableEdges(state).filter((edge) => !givesAwayBox(state, edge)).length;
}

export function other(side) {
  return side === 'one' ? 'two' : 'one';
}

export const DOTS_DIAGNOSTICS = { nodes: 0, completedDepth: 0, exact: false };

function boxDiff(state, owner) {
  let mine = 0;
  let theirs = 0;
  for (const row of state.boxes) for (const side of row) {
    if (side === owner) mine += 1;
    else if (side) theirs += 1;
  }
  return mine - theirs;
}

function orderedDotEdges(state) {
  return availableEdges(state).map((edge) => {
    const test = cloneState(state);
    const claimed = applyEdge(test, edge, state.current);
    return { edge, order: claimed.length * 100 - (givesAwayBox(state, edge, state.current) ? 10 : 0) };
  }).sort((a, b) => b.order - a.order).map((entry) => entry.edge);
}

function dotsSearch(state, rootOwner, depth, alpha, beta, context) {
  context.nodes += 1;
  if (context.nodes > context.maxNodes) throw context.timeout;
  if (dotsFinished(state)) return boxDiff(state, rootOwner) * 1000;
  if (depth <= 0) {
    const diff = boxDiff(state, rootOwner);
    const turnBonus = state.current === rootOwner ? 2 : -2;
    return diff * 100 + turnBonus;
  }
  const key = `${depth}:${state.current}:${rootOwner}:` + state.hEdges.flat().map((v) => v?.[0] || '.').join('') + '/' + state.vEdges.flat().map((v) => v?.[0] || '.').join('') + '/' + state.boxes.flat().map((v) => v?.[0] || '.').join('');
  const cached = context.tt.get(key);
  if (cached !== undefined) return cached;
  const maximizing = state.current === rootOwner;
  let best = maximizing ? -Infinity : Infinity;
  for (const edge of orderedDotEdges(state)) {
    const next = cloneState(state);
    applyEdge(next, edge, state.current);
    const value = dotsSearch(next, rootOwner, depth - 1, alpha, beta, context);
    if (maximizing) { best = Math.max(best, value); alpha = Math.max(alpha, best); }
    else { best = Math.min(best, value); beta = Math.min(beta, best); }
    if (alpha >= beta) break;
  }
  context.tt.set(key, best);
  return best;
}

function chooseDotsMaster(state) {
  const remaining = availableEdges(state);
  const exact = remaining.length <= 10;
  const depth = exact ? remaining.length * 2 + 2 : 3;
  const context = { nodes: 0, maxNodes: exact ? 80000 : 18000, tt: new Map(), timeout: {} };
  let best = remaining[0];
  let bestValue = -Infinity;
  let complete = true;
  try {
    for (const edge of orderedDotEdges(state)) {
      const next = cloneState(state);
      applyEdge(next, edge, state.current);
      const value = dotsSearch(next, state.current === 'two' ? 'two' : 'one', depth - 1, -Infinity, Infinity, context);
      if (value > bestValue) { bestValue = value; best = edge; }
    }
  } catch (error) {
    if (error !== context.timeout) throw error;
    complete = false;
  }
  Object.assign(DOTS_DIAGNOSTICS, { nodes: context.nodes, completedDepth: complete ? depth : 0, exact: exact && complete });
  return best;
}

export function chooseAiEdge(state, level = 2, rng = Math.random) {
  const edges = availableEdges(state);
  if (edges.length === 0) return null;
  if (level === 3) return chooseDotsMaster(state);

  // 1) 能直接补格 → 必下
  const completing = edges.filter((edge) => completesBox(state, edge));
  if (completing.length > 0) {
    return completing[0];
  }

  const safe = edges.filter((edge) => !givesAwayBox(state, edge));
  if (level === 1) {
    // 入门：安全边里随机走；必须送格时也随机，允许玩家抓连锁
    const pool = safe.length ? safe : edges;
    return pool[Math.floor(rng() * pool.length)];
  }
  const safe2 = safe;
  if (safe2.length === 0) {
    // 全要送格：选后续链路最短的（少送一格算一格）
    edges.sort((a, b) => {
      const scoreA = simulateGiveAwayChain(state, a);
      const scoreB = simulateGiveAwayChain(state, b);
      return scoreA - scoreB;
    });
    return edges[0];
  }

  // 2) 安全边中：选"对手后续被迫开第三条边"概率最低的
  // 启发：如果当前只剩 N 条安全边，对手很快会逼你送格
  //      选那条让对手选择最少的
  safe2.sort((a, b) => {
    const sA = countOpponentOptionsAfter(state, a);
    const sB = countOpponentOptionsAfter(state, b);
    return sA - sB;
  });
  return safe2[0];
}

export function applyEdge(stateArg, edge, owner) {
  // 与 playEdge 相同的状态变更，但作用于任意状态（AI 模拟用）
  if (edge.type === 'h') stateArg.hEdges[edge.y][edge.x] = owner;
  else stateArg.vEdges[edge.y][edge.x] = owner;
  const claimed = [];
  edgeNeighborBoxes(edge).forEach(([x, y]) => {
    if (inBounds(x, y) && !stateArg.boxes[y][x] && boxEdgeCount(stateArg, x, y) === 4) {
      stateArg.boxes[y][x] = owner;
      claimed.push({ x, y });
    }
  });
  // 补格后继续行动；否则换边。行动方必须进入模拟状态与搜索 key。
  stateArg.current = claimed.length > 0 ? owner : other(owner);
  return claimed;
}

function dotsFinished(state) {
  return state.boxes.every((row) => row.every(Boolean));
}

function simulateGiveAwayChain(state, edge) {
  const test = cloneState(state);
  const mover = state.current ?? 'two';
  const claimed = applyEdge(test, edge, mover);
  if (claimed.length > 0) return 0;
  let chain = 0;
  let guard = 0;
  while (!dotsFinished(test) && guard < 30) {
    const completing = availableEdges(test).filter((e) => completesBox(test, e));
    if (completing.length === 0) break;
    const taken = applyEdge(test, completing[0], test.current);
    chain += taken.length; // 补格后继续，由 applyEdge 保持同一行动方
  }
  return chain;
}

function countOpponentOptionsAfter(state, edge) {
  const test = cloneState(state);
  applyEdge(test, edge, state.current ?? 'two');
  return availableEdgesFor(test, test.current).length;
}

export function cloneState(state) {
  return {
    hEdges: state.hEdges.map((row) => row.slice()),
    vEdges: state.vEdges.map((row) => row.slice()),
    boxes: state.boxes.map((row) => row.slice()),
    current: state.current ?? 'two',
    pending: state.pending,
    turn: state.turn,
    pass: state.pass,
    winner: state.winner
  };
}

const PLAYERS = {
  one: { label: '青队', short: '青', className: 'one' },
  two: { label: '橙队', short: '橙', className: 'two' }
};

export function createDotsGame(root) {
  root.innerHTML = `
    <section class="panel dots-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">青队</span>
          <strong data-role="score-one">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">橙队</span>
          <strong data-role="score-two">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">当前行动</span>
          <strong data-role="turn" class="status-badge">青队</strong>
        </div>
      </section>

      <div class="actions">
        <div class="difficulty-chips" data-role="mode" role="radiogroup" aria-label="对战模式">
          <button type="button" role="radio" aria-checked="true" class="difficulty-chip active" data-mode="ai">人机对战</button>
          <button type="button" role="radio" aria-checked="false" class="difficulty-chip" data-mode="duo">双人同屏</button>
        </div>
        <div class="difficulty-chips" data-role="level" role="radiogroup" aria-label="AI 强度"></div>
        <span class="actions-spacer"></span>
        <button data-action="reset" type="button">重新开始</button>
      </div>

      <div class="board-area dots-area">
        <div class="dots-board" data-role="board"></div>
      </div>

      <p class="help">点击两点之间的空隙连线；补上某格第 4 条边即占领该格并可继续行动，占格多者获胜。</p>

      <div class="dots-overlay hidden" data-role="overlay">
        <strong data-role="overlay-title">青队获胜</strong>
        <span data-role="overlay-detail"></span>
        <button type="button" data-action="overlay-reset">再来一局</button>
      </div>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const scoreOneEl = root.querySelector('[data-role="score-one"]');
  const scoreTwoEl = root.querySelector('[data-role="score-two"]');
  const turnEl = root.querySelector('[data-role="turn"]');
  const modeEl = root.querySelector('[data-role="mode"]');
  const overlayEl = root.querySelector('[data-role="overlay"]');
  const overlayTitleEl = root.querySelector('[data-role="overlay-title"]');
  const overlayDetailEl = root.querySelector('[data-role="overlay-detail"]');
  const resetButton = root.querySelector('[data-action="reset"]');
  const overlayResetButton = root.querySelector('[data-action="overlay-reset"]');
  const levelEl = root.querySelector('[data-role="level"]');
  const LEVEL_KEY = 'lobby:dots-level';
  let level = (() => {
    try {
      const saved = Number(localStorage.getItem(LEVEL_KEY));
      return [1, 2, 3].includes(saved) ? saved : 2;
    } catch {
      return 2;
    }
  })();

  let state = null;
  let current = 'one';
  let mode = 'ai';
  let busy = false; // AI 思考中，屏蔽玩家输入
  let aiTimerId = 0;

  function renderLevelChips() {
    levelEl.hidden = mode !== 'ai';
    levelEl.innerHTML = [[1, '入门'], [2, '进阶'], [3, '大师']].map(([value, label]) => `
      <button type="button" role="radio" aria-checked="${value === level}" class="difficulty-chip ${value === level ? 'active' : ''}" data-level="${value}">${label}</button>
    `).join('');
  }

  function freshState() {
    return {
      hEdges: createEdges(BOXES + 1, BOXES),
      vEdges: createEdges(BOXES, BOXES + 1),
      boxes: Array.from({ length: BOXES }, () => Array(BOXES).fill(null)),
      current: 'one'
    };
  }

  function scores(stateArg) {
    let one = 0;
    let two = 0;
    stateArg.boxes.forEach((row) => row.forEach((owner) => {
      if (owner === 'one') one += 1;
      if (owner === 'two') two += 1;
    }));
    return { one, two };
  }

  function isFinished(stateArg) {
    return stateArg.boxes.every((row) => row.every(Boolean));
  }

  function claimBoxes(edge, owner) {
    const claimed = [];
    edgeNeighborBoxes(edge).forEach(([x, y]) => {
      if (inBounds(x, y) && !state.boxes[y][x] && boxEdgeCount(state, x, y) === 4) {
        state.boxes[y][x] = owner;
        claimed.push({ x, y });
      }
    });
    return claimed;
  }

  function playEdge(edge) {
    const owner = current;
    if (edge.type === 'h') {
      state.hEdges[edge.y][edge.x] = owner;
    } else {
      state.vEdges[edge.y][edge.x] = owner;
    }
    const claimed = claimBoxes(edge, owner);

    if (claimed.length === 0) current = other(owner);
    state.current = current;

    render();

    if (isFinished(state)) {
      finishGame();
      return;
    }

    if (mode === 'ai' && current === 'two') {
      scheduleAi();
    }
  }

  function scheduleAi() {
    if (aiTimerId) {
      return;
    }
    busy = true;
    render();
    aiTimerId = window.setTimeout(() => {
      aiTimerId = 0;
      busy = false;
      if (!state || isFinished(state) || current !== 'two') {
        render();
        return;
      }
      const edge = chooseAiEdge(state, level);
      if (!edge) {
        finishGame();
        return;
      }
      playEdge(edge);
    }, AI_DELAY_MS);
  }

  function finishGame() {
    const { one, two } = scores(state);
    overlayTitleEl.textContent = one === two ? '平局！' : one > two ? '青队获胜！' : '橙队获胜！';
    overlayDetailEl.textContent = `最终比分 青 ${one} : ${two} 橙`;
    overlayEl.classList.remove('hidden');
    document.body.dataset.status = 'gameover';
  }

  function resetGame() {
    if (aiTimerId) {
      clearTimeout(aiTimerId);
      aiTimerId = 0;
    }
    state = freshState();
    current = 'one';
    busy = false;
    overlayEl.classList.add('hidden');
    render();
  }

  function render() {
    const gridLines = DOTS * 2 - 1;
    boardEl.style.setProperty('--dots-lines', String(gridLines));

    const cells = [];
    for (let row = 0; row < gridLines; row += 1) {
      for (let col = 0; col < gridLines; col += 1) {
        if (row % 2 === 0 && col % 2 === 0) {
          cells.push('<span class="dots-dot"></span>');
          continue;
        }

        if (row % 2 === 0 && col % 2 === 1) {
          const x = (col - 1) / 2;
          const y = row / 2;
          const owner = state.hEdges[y][x];
          cells.push(`
            <button
              type="button"
              class="dots-edge h ${owner ? `owned ${PLAYERS[owner].className}` : ''}"
              data-edge="h" data-x="${x}" data-y="${y}"
              aria-label="横线 第${y + 1}行 第${x + 1}段"
            ></button>
          `);
          continue;
        }

        if (row % 2 === 1 && col % 2 === 0) {
          const x = col / 2;
          const y = (row - 1) / 2;
          const owner = state.vEdges[y][x];
          cells.push(`
            <button
              type="button"
              class="dots-edge v ${owner ? `owned ${PLAYERS[owner].className}` : ''}"
              data-edge="v" data-x="${x}" data-y="${y}"
              aria-label="竖线 第${y + 1}行 第${x + 1}列"
            ></button>
          `);
          continue;
        }

        const bx = (col - 1) / 2;
        const by = (row - 1) / 2;
        const owner = state.boxes[by][bx];
        cells.push(`
          <span class="dots-box ${owner ? `owned ${PLAYERS[owner].className}` : ''}">
            ${owner ? `<i>${PLAYERS[owner].short}</i>` : ''}
          </span>
        `);
      }
    }
    boardEl.innerHTML = cells.join('');

    const { one, two } = scores(state);
    scoreOneEl.textContent = String(one);
    scoreTwoEl.textContent = String(two);
    turnEl.textContent = busy ? '橙队思考中…' : PLAYERS[current].label;
    if (!isFinished(state)) {
      document.body.dataset.status = 'running';
    }
  }

  function onBoardClick(event) {
    if (busy) {
      return;
    }
    const target = event.target instanceof HTMLElement ? event.target : null;
    const edgeButton = target?.closest('.dots-edge');
    if (!(edgeButton instanceof HTMLButtonElement) || edgeButton.classList.contains('owned')) {
      return;
    }
    if (mode === 'ai' && current === 'two') {
      return;
    }
    playEdge({
      type: edgeButton.dataset.edge,
      x: Number(edgeButton.dataset.x),
      y: Number(edgeButton.dataset.y)
    });
  }

  function onModeClick(event) {
    const chip = event.target.closest('[data-mode]');
    if (!(chip instanceof HTMLElement)) {
      return;
    }
    const next = chip.dataset.mode;
    if (next !== mode) {
      mode = next;
      modeEl.querySelectorAll('.difficulty-chip').forEach((el) => {
        if (!(el instanceof HTMLElement)) {
          return;
        }
        const active = el.dataset.mode === mode;
        el.classList.toggle('active', active);
        el.setAttribute('aria-checked', String(active));
      });
      resetGame();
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
  modeEl.addEventListener('click', onModeClick);
  levelEl.addEventListener('click', onLevelClick);
  resetButton?.addEventListener('click', resetGame);
  overlayResetButton?.addEventListener('click', resetGame);

  renderLevelChips();
  resetGame();

  return {
    destroy() {
      if (aiTimerId) {
        clearTimeout(aiTimerId);
      }
      boardEl.removeEventListener('click', onBoardClick);
      modeEl.removeEventListener('click', onModeClick);
      levelEl.removeEventListener('click', onLevelClick);
      resetButton?.removeEventListener('click', resetGame);
      overlayResetButton?.removeEventListener('click', resetGame);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      if (!state || !isFinished(state) || mode !== 'ai') return { won: false };
      const result = scores(state);
      return { won: result.one > result.two, score: result.one, opponentScore: result.two, level };
    }
  };
}
