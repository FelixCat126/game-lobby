/**
 * 多米诺牌（Dominoes）
 * - 双 6：28 张牌（0-0 到 6-6）。
 * - 经典玩法：4 名玩家每人 7 张，中心留底牌；首家用最大双牌出（或随机）。
 * - 跟牌：只能出与桌面末端数字相同的牌；双牌横放、视为双向。
 * - 跳过：3 家都过 → 本轮收牌（按规则：last winner 收回，缺牌时从底牌补）。
 * - 出完手牌即胜。AI：贪心出最大点数牌。
 * - 简化：4 玩家改成 2 玩家（人 vs AI），更易上手。
 */

const MAX = 6; // 0..6
const HAND_SIZE = 7;
const NUM_PLAYERS = 2;

function createSet() {
  const set = [];
  for (let a = 0; a <= MAX; a += 1) {
    for (let b = a; b <= MAX; b += 1) {
      set.push({ a, b, id: `${a}-${b}` });
    }
  }
  return set;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function deal() {
  const stock = shuffle(createSet());
  const hands = [[], []];
  for (let i = 0; i < HAND_SIZE; i += 1) {
    for (let p = 0; p < NUM_PLAYERS; p += 1) {
      hands[p].push(stock.pop());
    }
  }
  return { hands, stock, board: [], leftEnd: -1, rightEnd: -1, current: 0, passCount: 0, winner: -1 };
}

function canPlayPiece(piece, leftEnd, rightEnd) {
  if (leftEnd === -1) return true; // 首出
  return piece.a === leftEnd || piece.b === leftEnd || piece.a === rightEnd || piece.b === rightEnd;
}

function playPiece(state, player, piece, side) {
  // side: 'left' / 'right' / 'auto'
  const board = state.board;
  let { leftEnd, rightEnd } = state;
  if (leftEnd === -1) {
    // 首出
    board.push({ piece, side: 'first' });
    leftEnd = piece.a;
    rightEnd = piece.b;
    if (leftEnd === rightEnd) {
      // double 横放
    }
  } else {
    if (side === 'left' || (side === 'auto' && (piece.a === leftEnd || piece.b === leftEnd))) {
      if (piece.a !== leftEnd && piece.b !== leftEnd) {
        return false; // 与左端不匹配，拒绝
      }
      const newLeft = piece.a === leftEnd ? piece.b : piece.a;
      board.unshift({ piece, side: 'left' });
      leftEnd = newLeft;
    } else {
      if (side === 'right' && piece.a !== rightEnd && piece.b !== rightEnd) {
        return false; // 与右端不匹配，拒绝
      }
      const newRight = piece.a === rightEnd ? piece.b : piece.a;
      board.push({ piece, side: 'right' });
      rightEnd = newRight;
    }
  }
  state.leftEnd = leftEnd;
  state.rightEnd = rightEnd;

  // 从手牌移除
  const idx = state.hands[player].findIndex((p) => p.id === piece.id);
  if (idx >= 0) state.hands[player].splice(idx, 1);
  state.passCount = 0;
  return true;
}

function canPlay(state, player) {
  return state.hands[player].some((p) => canPlayPiece(p, state.leftEnd, state.rightEnd));
}

function aiPlay(state) {
  const hand = state.hands[state.current];
  const candidates = hand.filter((p) => canPlayPiece(p, state.leftEnd, state.rightEnd));
  if (candidates.length === 0) return null;
  // 贪心：先出能出的最大点数牌
  candidates.sort((a, b) => (b.a + b.b) - (a.a + a.b));
  return candidates[0];
}

function checkWin(state) {
  for (let p = 0; p < NUM_PLAYERS; p += 1) {
    if (state.hands[p].length === 0) {
      return p;
    }
  }
  return -1;
}

export function createDominoGame(root) {
  root.innerHTML = `
    <section class="panel domino-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">你剩余</span>
          <strong data-role="player-hand">7</strong>
        </div>
        <div class="stat-card">
          <span class="label">电脑剩余</span>
          <strong data-role="ai-hand">7</strong>
        </div>
        <div class="stat-card">
          <span class="label">底牌</span>
          <strong data-role="stock">14</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">你的回合</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="pass" type="button">过</button>
        <button data-action="draw" type="button">摸底牌</button>
        <button data-action="restart" type="button">重新开始</button>
      </div>

      <div class="domino-board" data-role="board"></div>

      <div class="domino-hand" data-role="hand"></div>

      <p class="help" data-role="message">点选手中可接的牌（绿点为合法接点），再点「出牌」；若没有合法牌可点「过」或「摸底牌」。</p>
    </section>
  `;

  const playerHandEl = root.querySelector('[data-role="player-hand"]');
  const aiHandEl = root.querySelector('[data-role="ai-hand"]');
  const stockEl = root.querySelector('[data-role="stock"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const boardEl = root.querySelector('[data-role="board"]');
  const handEl = root.querySelector('[data-role="hand"]');
  const messageEl = root.querySelector('[data-role="message"]');

  let state = deal();
  let selectedPiece = null;
  let selectedSide = 'auto';
  let busy = false;
  let aiTimerId = 0;

  function render() {
    playerHandEl.textContent = String(state.hands[0].length);
    aiHandEl.textContent = String(state.hands[1].length);
    stockEl.textContent = String(state.stock.length);
    if (state.winner >= 0) {
      statusEl.textContent = state.winner === 0 ? '你赢了！' : '电脑赢了';
      document.body.dataset.status = 'gameover';
    } else if (busy) {
      statusEl.textContent = '电脑思考中…';
      document.body.dataset.status = 'running';
    } else {
      statusEl.textContent = state.current === 0 ? '你的回合' : '电脑回合';
      document.body.dataset.status = 'running';
    }

    // 桌面：左侧端 / 中间链 / 右侧端
    boardEl.innerHTML = `
      <div class="domino-board-track">
        <div class="domino-end" data-side="left">${state.leftEnd === -1 ? '<span class="domino-end-placeholder">起</span>' : renderDomino({ a: state.leftEnd, b: state.leftEnd, id: 'lend' })}</div>
        <div class="domino-chain" data-role="chain">
          ${state.board.map((b) => renderDomino(b.piece, b.side)).join('')}
        </div>
        <div class="domino-end" data-side="right">${state.rightEnd === -1 ? '' : renderDomino({ a: state.rightEnd, b: state.rightEnd, id: 'rend' })}</div>
      </div>
    `;

    // 玩家手牌
    handEl.innerHTML = state.hands[0].map((piece) => {
      const valid = canPlayPiece(piece, state.leftEnd, state.rightEnd);
      const sel = selectedPiece && selectedPiece.id === piece.id ? 'selected' : '';
      return `<button type="button" class="domino-tile ${sel} ${valid ? 'valid' : 'invalid'}" data-piece-id="${piece.id}" ${valid ? '' : 'disabled'}>
        ${renderDomino(piece)}
      </button>`;
    }).join('');
  }

  function renderDomino(piece, side) {
    const horizontal = side === 'left' || side === 'right';
    return `<span class="domino ${horizontal ? 'horizontal' : ''}"><i>${piece.a}</i><i>${piece.b}</i></span>`;
  }

  function onHandClick(event) {
    if (state.winner >= 0 || busy) return;
    const btn = event.target.closest('.domino-tile');
    if (!(btn instanceof HTMLElement)) return;
    const id = btn.dataset.pieceId;
    const piece = state.hands[0].find((p) => p.id === id);
    if (!piece) return;
    if (!canPlayPiece(piece, state.leftEnd, state.rightEnd)) return;
    selectedPiece = piece;
    selectedSide = 'auto';
    messageEl.textContent = `已选 [${piece.a}|${piece.b}]，点「出牌」确认（点「左侧端」或「右侧端」可指定接点）`;
    render();
  }

  function onBoardClick(event) {
    if (state.winner >= 0 || busy) return;
    const endEl = event.target.closest('.domino-end');
    if (endEl && state.leftEnd !== -1) {
      if (selectedPiece) {
        // 强制指定接点
        const side = endEl.dataset.side;
        const result = tryPlaySelected(side);
        if (result) return;
      }
    }
  }

  function tryPlaySelected(forcedSide) {
    if (!selectedPiece) return false;
    const side = forcedSide || selectedSide;
    const snapshot = JSON.parse(JSON.stringify(state));
    const before = { left: state.leftEnd, right: state.rightEnd };
    const ok = playPiece(state, 0, selectedPiece, side);
    if (!ok) {
      Object.assign(state, snapshot);
      messageEl.textContent = '无法在该端接牌';
      return false;
    }
    messageEl.textContent = `你出了 [${selectedPiece.a}|${selectedPiece.b}]`;
    selectedPiece = null;
    const win = checkWin(state);
    if (win >= 0) {
      state.winner = win;
      render();
      return true;
    }
    nextTurn();
    return true;
  }

  function onSubmitClick() {
    if (state.winner >= 0 || busy) return;
    if (selectedPiece) tryPlaySelected();
  }

  function onPass() {
    if (state.winner >= 0 || busy) return;
    if (state.current !== 0) return;
    if (canPlay(state, 0)) {
      messageEl.textContent = '你还有可出的牌，不能跳过';
      render();
      return;
    }
    state.passCount += 1;
    if (settleLockedBoard()) return;
    state.current = (state.current + 1) % NUM_PLAYERS;
    messageEl.textContent = '你跳过';
    render();
    if (state.passCount < 2 && state.current === 1) {
      aiTurn();
    }
  }

  // 双方连续 pass（且底牌已空）→ 锁定局：手牌点数少者胜
  function settleLockedBoard() {
    if (state.passCount < 2 || state.stock.length > 0) return false;
    const pip = (hand) => hand.reduce((sum, p) => sum + p.a + p.b, 0);
    const humanPips = pip(state.hands[0]);
    const aiPips = pip(state.hands[1]);
    state.winner = humanPips <= aiPips ? 0 : 1;
    busy = false;
    messageEl.textContent = `锁定局：你 ${humanPips} 点，电脑 ${aiPips} 点，${state.winner === 0 ? '你胜' : '电脑胜'}`;
    document.body.dataset.status = 'gameover';
    render();
    return true;
  }

  function onDraw() {
    if (state.winner >= 0 || busy) return;
    if (canPlay(state, 0)) {
      messageEl.textContent = '你手里还有能出的牌，不能摸底牌';
      return;
    }
    if (state.stock.length === 0) {
      messageEl.textContent = '底牌已空';
      return;
    }
    const card = state.stock.pop();
    state.hands[0].push(card);
    messageEl.textContent = `摸了 [${card.a}|${card.b}]`;
    render();
  }

  function aiTurn() {
    busy = true;
    render();
    aiTimerId = window.setTimeout(() => {
      const pick = aiPlay(state);
      if (pick) {
        const side = pick.a === state.leftEnd || pick.b === state.leftEnd ? 'left'
          : pick.a === state.rightEnd || pick.b === state.rightEnd ? 'right'
          : 'left';
        const before = { left: state.leftEnd, right: state.rightEnd };
        playPiece(state, 1, pick, side);
        messageEl.textContent = `电脑出了 [${pick.a}|${pick.b}]`;
      } else {
        if (state.stock.length > 0) {
          const card = state.stock.pop();
          state.hands[1].push(card);
          messageEl.textContent = `电脑摸底牌`;
          state.passCount = 0;
          busy = false;
          state.current = 1; // 摸牌后继续电脑回合
          render();
          window.setTimeout(() => aiTurn(), 400);
          return;
        }
        messageEl.textContent = '电脑跳过';
        state.passCount += 1;
        if (settleLockedBoard()) { busy = false; return; }
        state.current = 0;
      }
      if (checkWin(state) >= 0) {
        state.winner = checkWin(state);
        busy = false;
        render();
        return;
      }
      state.current = 0;
      busy = false;
      render();
    }, 600);
  }

  function nextTurn() {
    state.current = (state.current + 1) % NUM_PLAYERS;
    render();
    if (state.current === 1) {
      aiTurn();
    }
  }

  function onRestart() {
    state = deal();
    selectedPiece = null;
    busy = false;
    document.body.dataset.status = 'running';
    messageEl.textContent = '新一局，红色先走。';
    render();
  }

  // 提交按钮（动态创建）
  const submitBtn = document.createElement('button');
  submitBtn.textContent = '出牌';
  submitBtn.addEventListener('click', onSubmitClick);
  root.querySelector('.actions').appendChild(submitBtn);

  handEl.addEventListener('click', onHandClick);
  boardEl.addEventListener('click', onBoardClick);
  root.querySelector('[data-action="pass"]').addEventListener('click', onPass);
  root.querySelector('[data-action="draw"]').addEventListener('click', onDraw);
  root.querySelector('[data-action="restart"]').addEventListener('click', onRestart);

  render();

  return {
    destroy() {
      handEl.removeEventListener('click', onHandClick);
      boardEl.removeEventListener('click', onBoardClick);
      root.querySelector('[data-action="pass"]')?.removeEventListener('click', onPass);
      root.querySelector('[data-action="draw"]')?.removeEventListener('click', onDraw);
      root.querySelector('[data-action="restart"]')?.removeEventListener('click', onRestart);
      submitBtn.removeEventListener('click', onSubmitClick);
      if (aiTimerId) clearTimeout(aiTimerId);
      root.innerHTML = '';
    },
    resize() {}
  };
}
