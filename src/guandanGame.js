/**
 * 掼蛋 — 人机对战 UI（江苏规则，规则集见 docs/guandan-design.md）
 * 玩家坐南（下），AI 坐西/北/东；2v2 队伍（青=0/2，橙=1/3）。
 *
 * 交互要点：
 * - 选牌：点选 / 按住拖拽连选 / 双击选同点整组；「提示」循环可出牌型并自动选中
 * - 实时校验：选中即显示牌型与能否管上，非法时出牌按钮禁用并给原因
 * - 「要不起」状态：手里没有能压的牌时，「过」变成主按钮
 * - 四家最近出牌同屏；炸弹/天王炸有震屏与横幅；还贡由玩家自选
 */
import { createMatch, deal, settleRound, applyTribute, applyReturn } from './guandan/match.js?v=cfb87352fb8d';
import { playCards, passTurn, legalPlays, mustPlay, SEAT_NAMES, TEAM_NAMES, teamOf, isTeammate, tableResult, isTableOver } from './guandan/table.js?v=3027ebb17b70';
import { decide, estimateTurns } from './guandan/ai.js?v=fb8cfa783086';
import { sortHand } from './guandan/moves.js?v=e084c6d870ab';
import { identify, typeOrder } from './guandan/combos.js?v=dd13925f8ce6';
import { canBeat } from './guandan/beats.js?v=c71c1eece229';
import { isWildcard, effectiveRank, RANK_LABELS, SUIT_BY_KEY, cardLabel } from './guandan/cards.js?v=9fe3b69cc76e';
import { play as playSfx, createMuteButton } from './shared/sfx.js?v=eb2e254f6d21';

const AI_DELAY_MS = 760;
const PLACE_NAMES = ['头游', '二游', '三游', '末游'];
const TYPE_NAMES = {
  single: '单张', pair: '对子', triple: '三张', triplePair: '三带二',
  straight: '顺子', pairRun: '连对', tripleRun: '钢板',
  flush: '同花顺', bomb: '炸弹', superBomb: '天王炸'
};
const SORT_MODES = [
  { key: 'rank', label: '按点数' },
  { key: 'group', label: '按牌型' },
  { key: 'suit', label: '按花色' }
];

function rankLabel(value) {
  if (value === 15.5) return '级牌';
  return RANK_LABELS[value] ?? String(value);
}

function comboLabel(combo) {
  if (!combo) return '';
  if (combo.type === 'bomb') return `${combo.count} 炸`;
  return TYPE_NAMES[combo.type] ?? '';
}

/** 带点数的牌型描述，如「顺子 6-10」「对 9」「4 炸 K」 */
function comboDetail(combo) {
  if (!combo) return '';
  switch (combo.type) {
    case 'single': return `单张 ${rankLabel(combo.key)}`;
    case 'pair': return `对 ${rankLabel(combo.key)}`;
    case 'triple': return `三张 ${rankLabel(combo.key)}`;
    case 'triplePair': return `三带二 ${rankLabel(combo.key)}`;
    case 'straight': return `顺子 ${rankLabel(combo.key - 4)}-${rankLabel(combo.key)}`;
    case 'flush': return `同花顺 ${rankLabel(combo.key - 4)}-${rankLabel(combo.key)}`;
    case 'pairRun': return `连对 ${rankLabel(combo.key - combo.count / 2 + 1)}-${rankLabel(combo.key)}`;
    case 'tripleRun': return `钢板 ${rankLabel(combo.key - combo.count / 3 + 1)}-${rankLabel(combo.key)}`;
    case 'bomb': return `${combo.count} 炸 ${rankLabel(combo.rank)}`;
    case 'superBomb': return '天王炸';
    default: return comboLabel(combo);
  }
}

function cardHTML(card, levelRank, { selectable = false, order = 0 } = {}) {
  const wild = isWildcard(card, levelRank);
  const level = !wild && effectiveRank(card, levelRank) === 15.5;
  const suit = SUIT_BY_KEY[card.suit];
  const label = RANK_LABELS[card.rank];
  return `
    <button
      type="button"
      class="gd-card ${suit?.red ? 'red' : ''} ${wild ? 'wildcard' : ''} ${level ? 'level-card' : ''} ${selectable ? 'selectable' : ''}"
      data-card-id="${card.id}"
      style="--i:${order}"
      aria-label="${suit?.symbol ?? ''}${label}${wild ? '（逢人配）' : level ? '（级牌）' : ''}"
    >
      <span class="gd-card-rank">${label}</span>
      <span class="gd-card-suit">${suit?.symbol ?? ''}</span>
    </button>
  `;
}

/** 提示排序：先普通牌型（按单/对/三…与点数升序），炸弹最后 */
function hintRank(combo) {
  return (combo.isBomb ? 1000 : 0) + typeOrder(combo.type) * 100 + (combo.key ?? 0);
}

export function createGuandanGame(root) {
  root.innerHTML = `
    <section class="panel guandan-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">本局级数</span>
          <strong data-role="level">2</strong>
        </div>
        <div class="stat-card">
          <span class="label">青队（你）</span>
          <strong data-role="team-0">2</strong>
        </div>
        <div class="stat-card">
          <span class="label">橙队</span>
          <strong data-role="team-1">2</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions gd-top-actions">
        <div class="difficulty-chips" data-role="levels" role="radiogroup" aria-label="电脑强度"></div>
        <button data-action="rules" type="button">📖 规则</button>
        <button data-action="restart" type="button">重新开始</button>
        <span data-role="sound"></span>
      </div>

      <div class="gd-table" data-role="table">
        ${[2, 1, 3, 0].map((seat) => `
        <div class="gd-seat gd-seat-${['south', 'west', 'north', 'east'][seat]}" data-seat="${seat}">
          <header>
            <span>${SEAT_NAMES[seat]} <small>${TEAM_NAMES[teamOf(seat)]}${seat === 0 ? '（你）' : ''}</small></span>
            <span class="gd-place" data-role="place-${seat}" hidden></span>
          </header>
          <div class="gd-played" data-role="played-${seat}"></div>
          <footer class="gd-count" data-role="count-${seat}">27</footer>
        </div>`).join('')}
        <div class="gd-center" data-role="center">
          <div class="gd-center-info" data-role="center-info">发牌中…</div>
          <div class="gd-banner" data-role="banner" hidden></div>
        </div>
      </div>

      <div class="gd-hand-area">
        <p class="gd-hintline" data-role="hintline" aria-live="polite"></p>
        <div class="gd-hand" data-role="hand" tabindex="0" aria-label="你的手牌"></div>
        <div class="gd-controls">
          <button data-action="hint" type="button">💡 提示</button>
          <button data-action="clear" type="button">重选</button>
          <button data-action="sort" type="button">理牌：按点数</button>
          <button data-action="pass" type="button">过</button>
          <button data-action="play" type="button" class="gd-primary">出牌</button>
        </div>
      </div>

      <details class="gd-battle" data-role="battle" open>
        <summary>行动战报与首出说明</summary>
        <div class="gd-battle-list" data-role="battle-list"></div>
      </details>
      <p class="help" data-role="log"></p>
      <div class="gd-modal" data-role="modal" hidden></div>
    </section>
  `;

  const handEl = root.querySelector('[data-role="hand"]');
  const logEl = root.querySelector('[data-role="log"]');
  const levelEl = root.querySelector('[data-role="level"]');
  const teamEls = [root.querySelector('[data-role="team-0"]'), root.querySelector('[data-role="team-1"]')];
  const statusEl = root.querySelector('[data-role="status"]');
  const centerInfoEl = root.querySelector('[data-role="center-info"]');
  const bannerEl = root.querySelector('[data-role="banner"]');
  const hintlineEl = root.querySelector('[data-role="hintline"]');
  const battleListEl = root.querySelector('[data-role="battle-list"]');
  const tableEl = root.querySelector('[data-role="table"]');
  const modalEl = root.querySelector('[data-role="modal"]');
  const soundSlot = root.querySelector('[data-role="sound"]');
  const levelsEl = root.querySelector('[data-role="levels"]');
  const playButton = root.querySelector('[data-action="play"]');
  const passButton = root.querySelector('[data-action="pass"]');
  const hintButton = root.querySelector('[data-action="hint"]');
  const clearButton = root.querySelector('[data-action="clear"]');
  const sortButton = root.querySelector('[data-action="sort"]');
  const seatEls = [0, 1, 2, 3].map((seat) => root.querySelector(`[data-seat="${seat}"]`));
  const playedEls = [0, 1, 2, 3].map((seat) => root.querySelector(`[data-role="played-${seat}"]`));
  const countEls = [0, 1, 2, 3].map((seat) => root.querySelector(`[data-role="count-${seat}"]`));
  const placeEls = [0, 1, 2, 3].map((seat) => root.querySelector(`[data-role="place-${seat}"]`));

  let aiLevel = (() => {
    const saved = Number(localStorage.getItem('lobby:guandan-level'));
    return [1, 2, 3].includes(saved) ? saved : 2;
  })();
  let match = null;
  let table = null;
  let selected = new Set(); // 选中的牌 id
  let busy = false;
  let destroyed = false;
  let aiTimerId = 0;
  let settleTimerId = 0;
  let stall = 0;
  let bannerTimer = 0;
  let shakeTimer = 0;
  let pendingSettle = null; // { result, settle } 待处理的局结算
  let turnLegal = []; // 当前回合合法出牌（缓存）
  let hintIndex = -1;
  let sortMode = 'rank';
  let awaitingReturn = null; // { from } 等待玩家选还贡牌
  let seatAction = [null, null, null, null]; // 每家本轮最近一次行动
  let seatPlace = [null, null, null, null];
  let handKey = '';
  const playedKeys = ['', '', '', ''];
  let drag = null; // { startIndex, active }
  let suppressClick = false;

  const mute = createMuteButton();
  soundSlot?.append(mute.button);

  function renderLevelChips() {
    levelsEl.innerHTML = [[1, '入门'], [2, '进阶'], [3, '大师']].map(([value, label]) => `
      <button type="button" role="radio" aria-checked="${value === aiLevel}" class="difficulty-chip ${value === aiLevel ? 'active' : ''}" data-level="${value}">${label}</button>
    `).join('');
  }

  function log(text) {
    logEl.textContent = text;
  }

  function opponentsRemaining(seat) {
    const opponents = [0, 1, 2, 3].filter((s) => s !== seat && !isTeammate(seat, s));
    return opponents.map((s) => table.hands[s].length);
  }

  function myTurn() {
    return table && table.turn === 0 && table.hands[0].length > 0 && !isTableOver(table);
  }

  function selectedCards() {
    return table.hands[0].filter((card) => selected.has(card.id));
  }

  // ---------- 牌型与合法性 ----------

  function refreshTurnLegal() {
    turnLegal = myTurn() ? legalPlays(table, 0) : [];
    turnLegal.sort((a, b) => hintRank(a) - hintRank(b));
    hintIndex = -1;
  }

  function evaluateSelection() {
    const cards = selectedCards();
    if (cards.length === 0) return { empty: true };
    const combo = identify(cards, table.levelRank);
    if (!combo) return { valid: false, reason: '不是合法牌型' };
    // 与引擎一致的判定：识别成功且能压住当前牌即可出，不要求枚举器恰好生成同一组牌
    const following = Boolean(table.current && table.lastPlay);
    if (following && !canBeat(combo, table.lastPlay.combo, table.levelRank)) {
      return {
        valid: false,
        combo,
        reason: `管不上：需要更大的${comboLabel(table.lastPlay.combo)}或炸弹`
      };
    }
    const wild = cards.some((card) => isWildcard(card, table.levelRank));
    return { valid: true, combo, wild };
  }

  // ---------- 渲染（按 key 增量，避免每次重播入场动画） ----------

  function handOrder() {
    const hand = table.hands[0];
    const levelRank = table.levelRank;
    if (sortMode === 'suit') {
      const suitOrder = (card) => (card.suit === 'JOKER' ? 9 : ['S', 'H', 'D', 'C'].indexOf(card.suit));
      return [...hand].sort((a, b) => suitOrder(a) - suitOrder(b) || effectiveRank(a, levelRank) - effectiveRank(b, levelRank));
    }
    if (sortMode === 'group') {
      // 按牌型理牌：炸弹/三张/对子在前，单张在后，组内按点数
      const groups = new Map();
      for (const card of hand) {
        const key = effectiveRank(card, levelRank);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(card);
      }
      return [...groups.entries()]
        .sort((a, b) => b[1].length - a[1].length || a[0] - b[0])
        .flatMap(([, cards]) => cards);
    }
    return sortHand(hand, levelRank);
  }

  function renderHand() {
    const order = handOrder();
    const key = `${order.map((card) => card.id).join(',')}|${sortMode}|${table.levelRank}`;
    if (handKey !== key) {
      handKey = key;
      handEl.innerHTML = order.map((card, index) => cardHTML(card, table.levelRank, { selectable: true, order: index })).join('');
      handEl.scrollLeft = 0;
    }
    const playable = new Set();
    for (const combo of turnLegal) {
      for (const card of combo.cards) playable.add(card.id);
    }
    const following = Boolean(table.current && table.lastPlay);
    const returnIds = awaitingReturn ? new Set(table.hands[0].filter((card) => card.rank <= 10).map((card) => card.id)) : null;
    handEl.querySelectorAll('.gd-card').forEach((el) => {
      const id = Number(el.dataset.cardId);
      el.classList.toggle('selected', selected.has(id));
      if (awaitingReturn) {
        el.classList.toggle('dim', !returnIds.has(id));
        el.classList.remove('playable');
        return;
      }
      el.classList.toggle('playable', myTurn() && playable.has(id));
      el.classList.toggle('dim', myTurn() && following && !playable.has(id));
    });
  }

  function actionHTML(action) {
    if (!action) return '';
    if (action.type === 'pass') return '<span class="gd-pass-badge">过</span>';
    return `
      <span class="gd-played-cards">${action.combo.cards.map((card) => cardHTML(card, table.levelRank)).join('')}</span>
      <span class="gd-played-label">${comboDetail(action.combo)}</span>
    `;
  }

  function renderSeats() {
    for (let seat = 0; seat < 4; seat += 1) {
      const hand = table.hands[seat];
      seatEls[seat].classList.toggle('active-turn', table.turn === seat && !isTableOver(table));
      countEls[seat].textContent = hand.length === 0 ? '已出完' : `${hand.length} 张`;
      countEls[seat].classList.toggle('report', hand.length <= 10 && hand.length > 0);
      const place = seatPlace[seat];
      placeEls[seat].hidden = !place;
      placeEls[seat].textContent = place ?? '';
      placeEls[seat].dataset.place = place ? String(PLACE_NAMES.indexOf(place)) : '';
      const action = seatAction[seat];
      const key = action ? action.key : '';
      if (playedKeys[seat] !== key) {
        playedKeys[seat] = key;
        playedEls[seat].innerHTML = actionHTML(action);
      }
      playedEls[seat].classList.toggle('leading', Boolean(action && action.type === 'play' && table.lastPlay && table.lastPlay.seat === seat));
    }
  }

  function renderCenter() {
    let leadNote = '';
    if (awaitingReturn) {
      leadNote = '还贡完成后由进贡者首出';
    } else if (table.lastPlay) {
      const seat = table.lastPlay.seat;
      centerInfoEl.innerHTML = `<b>${SEAT_NAMES[seat]}</b> 出 <b>${comboDetail(table.lastPlay.combo)}</b><small>第 ${table.round} 轮</small>`;
      const remaining = table.pending?.length ?? 0;
      leadNote = table.hands[seat].length === 0
        ? `末手还需 ${remaining} 家响应；无人压制则由对家接风`
        : `本手还需 ${remaining} 家响应`;
      centerInfoEl.insertAdjacentHTML('beforeend', `<small class="gd-lead-note">${leadNote}</small>`);
      return;
    } else {
      centerInfoEl.innerHTML = `第 ${table.round} 轮 · <b>${SEAT_NAMES[table.turn]}</b> 首出`;
      leadNote = match?.tribute ? `进贡还贡完成，由进贡者 ${SEAT_NAMES[table.turn]} 首出` : `由 ${SEAT_NAMES[table.turn]} 首出`;
    }
    if (leadNote) centerInfoEl.insertAdjacentHTML('beforeend', `<small class="gd-lead-note">${leadNote}</small>`);
  }

  function renderControls() {
    const mine = myTurn() && !busy && !awaitingReturn;
    const check = evaluateSelection();
    const following = Boolean(table.current && table.lastPlay);
    const forced = mine && mustPlay(table, 0);

    playButton.disabled = !mine || !check.valid;
    playButton.classList.toggle('gd-primary', mine && check.valid);

    if (!following) {
      passButton.disabled = true;
      passButton.textContent = '过';
      passButton.classList.remove('gd-primary');
    } else if (forced) {
      passButton.disabled = true;
      passButton.textContent = '必须压';
      passButton.classList.remove('gd-primary');
    } else {
      passButton.disabled = !mine;
      passButton.textContent = turnLegal.length === 0 ? '要不起' : '过';
      passButton.classList.toggle('gd-primary', mine && turnLegal.length === 0);
    }

    hintButton.disabled = !mine || turnLegal.length === 0;
    hintButton.textContent = turnLegal.length > 0 && hintIndex >= 0
      ? `💡 提示 ${hintIndex + 1}/${turnLegal.length}`
      : '💡 提示';
    clearButton.disabled = !mine || selected.size === 0;
    sortButton.textContent = `理牌：${SORT_MODES.find((mode) => mode.key === sortMode).label}`;

    // 提示行：把「现在该做什么」写成人话
    let hint = '';
    if (awaitingReturn) {
      hint = `你收到了进贡，请点一张 ≤10 的牌还贡给 ${SEAT_NAMES[awaitingReturn.from]}。`;
    } else if (isTableOver(table)) {
      hint = '本局结束，正在结算…';
    } else if (!myTurn()) {
      hint = table.hands[0].length === 0 ? '你已出完，等待本局结束…' : `等待 ${SEAT_NAMES[table.turn]} 行动…`;
    } else if (check.empty) {
      if (!following) {
        hint = '轮到你首出：选牌后点「出牌」，或点「提示」看可出的牌型。';
      } else if (turnLegal.length === 0) {
        hint = `${SEAT_NAMES[table.lastPlay.seat]} 出了${comboDetail(table.lastPlay.combo)}，你手里没有能压的牌，点「要不起」。`;
      } else {
        hint = `${SEAT_NAMES[table.lastPlay.seat]} 出了${comboDetail(table.lastPlay.combo)}：选更大的同牌型或炸弹${forced ? '（能压必须压）' : ''}。`;
      }
    } else if (check.valid) {
      const reason = hintIndex >= 0 && turnLegal[hintIndex] ? ` · 提示：${recommendationReason(turnLegal[hintIndex].combo)}` : '';
      hint = `${comboDetail(check.combo)}${check.wild ? '（含逢人配）' : ''} · 可以出${reason}`;
    } else {
      hint = `${check.combo ? `${comboDetail(check.combo)} · ` : ''}${check.reason}`;
    }
    hintlineEl.textContent = hint;
    hintlineEl.classList.toggle('bad', Boolean(mine && !check.empty && !check.valid));
    hintlineEl.classList.toggle('good', Boolean(mine && check.valid));
  }

  function recommendationReason(combo) {
    const left = table.hands[0].length - combo.count;
    if (left === 0) return '一手出完，直接拿牌权';
    if (table.lastPlay && isTeammate(table.lastPlay.seat, 0)) return '队友放行可保留牌力，此处选择较小代价接管';
    const minOpponent = Math.min(...[1, 3].map((seat) => table.hands[seat].length));
    if (minOpponent <= 5) return '优先拦截报牌对手';
    if (!table.current) return '减少剩余手数，保留完整组合';
    return '较小代价接管牌权，避免拆散大组合';
  }

  function renderBattle() {
    const recent = table.log.slice(-18);
    if (!recent.length) {
      battleListEl.innerHTML = '<span>本局尚无行动。</span>';
      return;
    }
    battleListEl.innerHTML = recent.map((entry) => {
      const who = entry.seat === 0 ? '你' : SEAT_NAMES[entry.seat];
      if (entry.type === 'play') return `<span><b>${who}</b> 出 ${comboDetail(entry.combo)}</span>`;
      if (entry.type === 'pass') return `<span><b>${who}</b> 过</span>`;
      if (entry.type === 'report') return `<span><b>${who}</b> 报牌 ${entry.count} 张</span>`;
      if (entry.type === 'finish') return `<span><b>${who}</b> 出完 · ${PLACE_NAMES[(entry.place ?? 1) - 1]}</span>`;
      if (entry.type === 'tribute') return `<span><b>${who}</b> 进贡 ${cardLabel(entry.card)} 给 ${SEAT_NAMES[entry.to]}</span>`;
      if (entry.type === 'return') return `<span><b>${who}</b> 还贡 ${cardLabel(entry.card)} 给 ${SEAT_NAMES[entry.to]}</span>`;
      return '';
    }).join('');
  }

  function render() {
    if (!table) return;
    const label = (team) => RANK_LABELS[match.levels[team]] ?? String(match.levels[team]);
    levelEl.textContent = label(match.dealerTeam);
    teamEls[0].textContent = label(0);
    teamEls[1].textContent = label(1);
    renderSeats();
    renderCenter();
    renderHand();
    renderControls();
    renderBattle();

    const over = isTableOver(table);
    statusEl.textContent = match.champion !== null ? '整场胜利' : over ? '本局结束' : table.finishedSeats.includes(0) ? '已出完' : myTurn() ? '轮到你' : '进行中';
    document.body.dataset.status = over ? 'gameover' : 'running';
  }

  // ---------- 演出 ----------

  function showBanner(text, kind = 'info') {
    bannerEl.textContent = text;
    bannerEl.dataset.kind = kind;
    bannerEl.hidden = false;
    bannerEl.classList.remove('show');
    void bannerEl.offsetWidth;
    bannerEl.classList.add('show');
    window.clearTimeout(bannerTimer);
    bannerTimer = window.setTimeout(() => { bannerEl.hidden = true; }, 1500);
  }

  function shakeTable() {
    tableEl.classList.remove('gd-shake');
    void tableEl.offsetWidth;
    tableEl.classList.add('gd-shake');
    window.clearTimeout(shakeTimer);
    shakeTimer = window.setTimeout(() => tableEl.classList.remove('gd-shake'), 380);
  }

  function flashInvalid(reason) {
    handEl.classList.remove('gd-invalid');
    void handEl.offsetWidth;
    handEl.classList.add('gd-invalid');
    hintlineEl.textContent = reason;
    hintlineEl.classList.add('bad');
    playSfx('miss');
  }

  function recordAction(seat, type) {
    seatAction[seat] = {
      type,
      combo: type === 'play' && table.lastPlay && table.lastPlay.seat === seat ? table.lastPlay.combo : null,
      key: `${table.round}:${table.log.length}`
    };
  }

  function clearActions() {
    seatAction = [null, null, null, null];
  }

  function playEffects(seat, combo, result) {
    playSfx('card');
    if (combo && combo.isBomb) {
      playSfx('bomb');
      shakeTable();
      const text = combo.type === 'superBomb' ? '💥 天王炸！' : combo.type === 'flush' ? '🔥 同花顺！' : `💥 ${combo.count} 炸！`;
      showBanner(text, 'bomb');
    }
    if (result.finished) {
      showBanner(`${SEAT_NAMES[seat]} 出完 · ${PLACE_NAMES[result.place - 1]}`, 'finish');
      playSfx('win');
    }
  }

  // ---------- 流程 ----------

  function settleAndAdvance() {
    if (!table || !isTableOver(table)) return;
    const result = tableResult(table);
    const settle = settleRound(match, result);
    pendingSettle = { result, settle };
    result.places.forEach((seat, index) => { seatPlace[seat] = PLACE_NAMES[index]; });

    const placeText = result.places.map((seat, index) => `${PLACE_NAMES[index]}${SEAT_NAMES[seat]}`).join(' ');
    let message = `本局结束：${placeText}。${TEAM_NAMES[result.winnerTeam]} 升 ${result.levelUp} 级`;
    if (settle.champion !== null) {
      message = `🎉 ${TEAM_NAMES[settle.champion]} 打 A 通关，整场获胜！`;
    } else if (settle.tribute) {
      message += `。${SEAT_NAMES[settle.tribute.from]} 需向 ${SEAT_NAMES[settle.tribute.to]} 进贡`;
    } else if (settle.doubleDown) {
      message += '（双下革命免贡）';
    }
    log(message);
    showBanner(settle.champion !== null ? message : `${TEAM_NAMES[result.winnerTeam]} 升 ${result.levelUp} 级`, 'settle');
    playSfx(settle.champion !== null ? 'record' : 'finish');
    render();

    window.clearTimeout(settleTimerId);
    if (settle.champion !== null) {
      // 冠军结算停留，由玩家点击「重新开始」显式再开，避免自动清掉整场胜利
      return;
    }
    settleTimerId = window.setTimeout(() => {
      if (destroyed) return;
      nextRound(settle);
    }, 2600);
  }

  function pickReturnCard(hand) {
    // AI 还贡：在合法 ≤10 牌中，选择不拆对子、让剩余手数最少且有效点数较低的一张
    return hand.filter((card) => card.rank <= 10).map((card) => {
      const remaining = hand.filter((item) => item.id !== card.id);
      const sameRank = hand.filter((item) => item.rank === card.rank).length;
      const score = estimateTurns(remaining, table.levelRank) * 100
        + (sameRank > 1 ? 8 : 0)
        + effectiveRank(card, table.levelRank) * 0.2;
      return { card, score };
    }).sort((a, b) => a.score - b.score)[0]?.card ?? null;
  }

  function nextRound(settle) {
    deal(match);
    table = match.table;
    selected = new Set();
    clearActions();
    seatPlace = [null, null, null, null];
    handKey = '';
    playedKeys.fill('');
    awaitingReturn = null;
    tableEl.classList.remove('gd-dealing');
    void tableEl.offsetWidth;
    tableEl.classList.add('gd-dealing');
    playSfx('deal');

    if (settle?.tribute) {
      const card = applyTribute(match);
      if (card) {
        log(`进贡：${SEAT_NAMES[settle.tribute.from]} 把 ${cardLabel(card)} 交给 ${SEAT_NAMES[settle.tribute.to]}`);
        if (settle.tribute.to === 0 && table.hands[0].some((card) => card.rank <= 10)) {
          // 玩家是受贡方：还贡牌自己选
          awaitingReturn = { from: settle.tribute.from };
          render();
          return;
        }
        const returnCard = pickReturnCard(table.hands[settle.tribute.to]);
        if (returnCard) {
          applyReturn(match, returnCard);
          log(`还贡：${SEAT_NAMES[settle.tribute.to]} 回 ${cardLabel(returnCard)} 给 ${SEAT_NAMES[settle.tribute.from]}`);
        } else {
          // 冻结兜底：受贡方没有 ≤10 的牌，免还贡，不静默交换
          log(`${SEAT_NAMES[settle.tribute.to]} 没有 ≤10 的牌可还，免还贡。`);
        }
      }
    }

    log(`第 ${match.round} 局开始，本局级数 ${RANK_LABELS[match.levelRank]}。`);
    render();
    aiLoop();
  }

  function aiLoop() {
    if (!table) return;
    if (isTableOver(table)) {
      settleAndAdvance();
      return;
    }
    if (table.turn === 0) {
      busy = false;
      refreshTurnLegal();
      render();
      return;
    }

    busy = true;
    render();
    aiTimerId = window.setTimeout(() => {
      if (destroyed) return;
      const seat = table.turn;
      const decision = decide(table, seat, opponentsRemaining(seat), aiLevel);
      if (decision === 'pass') {
        const result = passTurn(table, seat);
        if (!result.ok) {
          // 能压必须压：AI 说过但引擎拦下 → 兜底出最小能压的牌
          const beats = legalPlays(table, seat);
          if (beats.length > 0) {
            const played = playCards(table, seat, beats[0].cards);
            if (played.ok) {
              recordAction(seat, 'play');
              playEffects(seat, table.lastPlay?.combo, played);
            }
          }
        } else {
          recordAction(seat, 'pass');
          playSfx('pass');
          if (result.roundEnd) clearActions();
        }
      } else {
        let result = playCards(table, seat, decision.cards);
        if (!result.ok) {
          const beats = legalPlays(table, seat);
          result = beats.length > 0 ? playCards(table, seat, beats[0].cards) : { ok: false };
        }
        if (result.ok) {
          recordAction(seat, 'play');
          playEffects(seat, table.lastPlay?.combo, result);
          log(`${SEAT_NAMES[seat]} 出 ${comboDetail(table.lastPlay?.combo)}`);
        }
      }
      // 连续多次既出不了也过不了：说明局面异常，停下来而不是空转
      stall = table.turn === seat ? stall + 1 : 0;
      if (stall >= 3) {
        busy = false;
        log('局面异常：AI 无法继续行动，请点「重新开始」。');
        render();
        return;
      }
      busy = false;
      render();
      aiLoop();
    }, AI_DELAY_MS);
  }

  function startRound() {
    window.clearTimeout(aiTimerId);
    window.clearTimeout(settleTimerId);
    stall = 0;
    match = createMatch({ startLevel: 2 });
    deal(match);
    table = match.table;
    selected = new Set();
    busy = false;
    clearActions();
    seatPlace = [null, null, null, null];
    handKey = '';
    playedKeys.fill('');
    awaitingReturn = null;
    pendingSettle = null;
    tableEl.classList.remove('gd-dealing');
    void tableEl.offsetWidth;
    tableEl.classList.add('gd-dealing');
    playSfx('deal');
    log(`发牌完成，本局级数 ${RANK_LABELS[match.levelRank]}，${SEAT_NAMES[table.turn]} 先出。`);
    render();
    aiLoop();
  }

  // ---------- 玩家操作 ----------

  function cardIndexFromEvent(event) {
    const el = event.target instanceof Element ? event.target.closest('.gd-card') : null;
    if (!el) return -1;
    return [...handEl.querySelectorAll('.gd-card')].indexOf(el);
  }

  function toggleCard(id) {
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
  }

  function onHandPointerDown(event) {
    if (awaitingReturn || !myTurn() || busy) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const index = cardIndexFromEvent(event);
    if (index < 0) return;
    drag = { startIndex: index, active: false };
  }

  function onHandPointerOver(event) {
    if (!drag || awaitingReturn || !myTurn() || busy) return;
    if (event.pointerType === 'mouse' && event.buttons === 0) { drag = null; return; }
    const index = cardIndexFromEvent(event);
    if (index < 0 || index === drag.startIndex) return;
    drag.active = true;
    const cards = [...handEl.querySelectorAll('.gd-card')];
    const from = Math.min(drag.startIndex, index);
    const to = Math.max(drag.startIndex, index);
    selected = new Set(cards.slice(from, to + 1).map((el) => Number(el.dataset.cardId)));
    suppressClick = true;
    renderHand();
    renderControls();
  }

  function onHandPointerUp() {
    if (drag && drag.active) {
      window.setTimeout(() => { suppressClick = false; }, 0);
    }
    drag = null;
  }

  function onHandClick(event) {
    const el = event.target instanceof Element ? event.target.closest('.gd-card') : null;
    if (!el) return;
    const id = Number(el.dataset.cardId);
    if (awaitingReturn) {
      const card = table.hands[0].find((c) => c.id === id);
      if (!card || card.rank > 10) {
        flashInvalid('还贡只能给 ≤10 的牌');
        return;
      }
      if (applyReturn(match, card)) {
        const from = awaitingReturn.from;
        awaitingReturn = null;
        selected = new Set();
        log(`还贡：你回 ${cardLabel(card)} 给 ${SEAT_NAMES[from]}`);
        playSfx('card');
        render();
        aiLoop();
      }
      return;
    }
    if (suppressClick || !myTurn() || busy) return;
    toggleCard(id);
    playSfx('tick');
    el.classList.toggle('selected', selected.has(id));
    renderControls();
  }

  function onHandDblClick(event) {
    if (awaitingReturn || !myTurn() || busy) return;
    const el = event.target instanceof Element ? event.target.closest('.gd-card') : null;
    if (!el) return;
    const id = Number(el.dataset.cardId);
    const target = table.hands[0].find((card) => card.id === id);
    if (!target) return;
    const rank = effectiveRank(target, table.levelRank);
    const group = table.hands[0].filter((card) => effectiveRank(card, table.levelRank) === rank);
    const allSelected = group.every((card) => selected.has(card.id));
    for (const card of group) {
      if (allSelected) selected.delete(card.id);
      else selected.add(card.id);
    }
    playSfx('tick');
    renderHand();
    renderControls();
  }

  function onPlay() {
    if (busy || awaitingReturn || !myTurn()) return;
    const check = evaluateSelection();
    if (!check.valid) {
      flashInvalid(check.reason ?? '这手牌不能出');
      return;
    }
    const cards = selectedCards();
    const result = playCards(table, 0, cards);
    if (!result.ok) {
      flashInvalid(result.reason);
      return;
    }
    selected = new Set();
    recordAction(0, 'play');
    playEffects(0, table.lastPlay?.combo, result);
    log(`你 出 ${comboDetail(table.lastPlay?.combo)}`);
    if (isTableOver(table)) {
      render();
      settleAndAdvance();
      return;
    }
    aiLoop();
  }

  function onPass() {
    if (busy || awaitingReturn || !myTurn()) return;
    const result = passTurn(table, 0);
    if (!result.ok) {
      flashInvalid(result.reason);
      return;
    }
    selected = new Set();
    recordAction(0, 'pass');
    playSfx('pass');
    log('你 过');
    if (result.roundEnd) clearActions();
    aiLoop();
  }

  function onHint() {
    if (busy || awaitingReturn || !myTurn() || turnLegal.length === 0) return;
    hintIndex = (hintIndex + 1) % turnLegal.length;
    selected = new Set(turnLegal[hintIndex].cards.map((card) => card.id));
    playSfx('tick');
    renderHand();
    renderControls();
  }

  function onClear() {
    if (selected.size === 0) return;
    selected = new Set();
    hintIndex = -1;
    renderHand();
    renderControls();
  }

  function onSort() {
    const index = SORT_MODES.findIndex((mode) => mode.key === sortMode);
    sortMode = SORT_MODES[(index + 1) % SORT_MODES.length].key;
    playSfx('tick');
    renderHand();
    renderControls();
  }

  function openRules() {
    modalEl.innerHTML = `
      <div class="gd-modal-panel" role="dialog" aria-label="掼蛋规则">
        <header><strong>掼蛋 · 江苏规则</strong><button type="button" data-action="close-rules" aria-label="关闭">×</button></header>
        <div class="gd-rules">
          <p><b>级牌与逢人配</b>：每局有级数（2→A），级牌大于 A、小于王；级牌里的<b>红桃</b>那张是「逢人配」，可替代任意牌参与顺子、连对、钢板、同花顺、三带二等组合，但<b>不能充当炸弹成员或王</b>。</p>
          <p><b>牌型</b>：单张 / 对子 / 三张 / 三带二 / 顺子（5 连，2 与王不参与）/ 连对（≥3 组）/ 钢板（≥2 组连续三张）/ 炸弹（≥4 张同点）/ 同花顺 / 天王炸（4 王，最大）。</p>
          <p><b>炸弹层级</b>：张数多者大；同花顺压 4–5 张炸弹，6 张及以上炸弹压同花顺；天王炸压一切。</p>
          <p><b>出牌</b>：跟牌必须同牌型更大，或出炸弹/同花顺/天王炸。<b>对手压场时能压必须压</b>；队友的牌可以自由过。其余在场玩家都过则本轮结束，最后出牌者首出。</p>
          <p><b>升级</b>：头游+二游同队升 3 级，头游+三游升 2 级，头游+末游升 1 级。打 A 时必须头游才能通关。</p>
          <p><b>进贡还贡</b>：上局末游向头游进贡最大单牌（逢人配除外），头游还一张 ≤10 的牌；双下（末两名同队）则革命免贡。</p>
          <p><b>操作</b>：点选 / 按住拖拽连选 / 双击选同点整组；「提示」循环可出的牌型；Enter 出牌、P 过、H 提示、Esc 重选。</p>
        </div>
      </div>`;
    modalEl.hidden = false;
  }

  function onClick(event) {
    const button = event.target instanceof Element ? event.target.closest('[data-action]') : null;
    if (!button || button.disabled) return;
    switch (button.dataset.action) {
      case 'play': onPlay(); break;
      case 'pass': onPass(); break;
      case 'hint': onHint(); break;
      case 'clear': onClear(); break;
      case 'sort': onSort(); break;
      case 'rules': openRules(); break;
      case 'close-rules': modalEl.hidden = true; break;
      case 'restart': startRound(); break;
      default: break;
    }
  }

  function onKeyDown(event) {
    if (!modalEl.hidden) {
      if (event.key === 'Escape') modalEl.hidden = true;
      return;
    }
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    const key = event.key.toLowerCase();
    if (key === 'enter') {
      if (event.target instanceof HTMLButtonElement) return; // 让聚焦的按钮自己响应
      event.preventDefault();
      onPlay();
    } else if (key === 'p') {
      onPass();
    } else if (key === 'h') {
      onHint();
    } else if (key === 'escape') {
      onClear();
    } else if (key === 's') {
      onSort();
    }
  }

  function onLevelClick(event) {
    const chip = event.target instanceof Element ? event.target.closest('[data-level]') : null;
    if (!chip) return;
    const next = Number(chip.dataset.level);
    if (![1, 2, 3].includes(next) || next === aiLevel) return;
    aiLevel = next;
    localStorage.setItem('lobby:guandan-level', String(aiLevel));
    renderLevelChips();
  }

  levelsEl.addEventListener('click', onLevelClick);
  root.addEventListener('click', onClick);
  handEl.addEventListener('pointerdown', onHandPointerDown);
  handEl.addEventListener('pointerover', onHandPointerOver);
  window.addEventListener('pointerup', onHandPointerUp);
  handEl.addEventListener('click', onHandClick);
  handEl.addEventListener('dblclick', onHandDblClick);
  document.addEventListener('keydown', onKeyDown);

  renderLevelChips();
  startRound();

  return {
    destroy() {
      destroyed = true;
      window.clearTimeout(aiTimerId);
      window.clearTimeout(settleTimerId);
      window.clearTimeout(bannerTimer);
      window.clearTimeout(shakeTimer);
      levelsEl.removeEventListener('click', onLevelClick);
      root.removeEventListener('click', onClick);
      handEl.removeEventListener('pointerdown', onHandPointerDown);
      handEl.removeEventListener('pointerover', onHandPointerOver);
      window.removeEventListener('pointerup', onHandPointerUp);
      handEl.removeEventListener('click', onHandClick);
      handEl.removeEventListener('dblclick', onHandDblClick);
      document.removeEventListener('keydown', onKeyDown);
      mute.dispose();
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return {
        won: pendingSettle?.settle?.champion === 0,
        rounds: match?.round ?? 0,
        level: match ? match.levels[0] : 2,
        aiLevel,
        head: pendingSettle?.result?.places?.[0] === 0
      };
    }
  };
}
