/**
 * 掼蛋 — 人机对战 UI
 * 玩家坐南（下），AI 坐西/北/东；2v2 队伍（青=0/2，橙=1/3）。
 */

import { createMatch, deal, settleRound, applyTribute, applyReturn } from './guandan/match.js';
import { playCards, passTurn, legalPlays, SEAT_NAMES, TEAM_NAMES, teamOf, isTeammate, tableResult } from './guandan/table.js';
import { decide } from './guandan/ai.js';
import { sortHand, enumerateMoves } from './guandan/moves.js';
import { isWildcard, RANK_LABELS, SUIT_BY_KEY, cardLabel } from './guandan/cards.js';

const AI_DELAY_MS = 720;

function cardHTML(card, levelRank, selectable = false) {
  const wild = isWildcard(card, levelRank);
  const suit = SUIT_BY_KEY[card.suit];
  const label = RANK_LABELS[card.rank];
  return `
    <button
      type="button"
      class="gd-card ${suit?.red ? 'red' : ''} ${wild ? 'wildcard' : ''} ${selectable ? 'selectable' : ''}"
      data-card-id="${card.id}"
      aria-label="${suit?.symbol ?? ''}${label}${wild ? '（逢人配）' : ''}"
    >
      <span class="gd-card-rank">${label}</span>
      <span class="gd-card-suit">${suit?.symbol ?? ''}</span>
    </button>
  `;
}

function comboLabel(combo) {
  if (!combo) return '';
  const labels = {
    single: '单张', pair: '对子', triple: '三张', triplePair: '三带二',
    straight: '顺子', pairRun: '连对', tripleRun: '钢板',
    flush: '同花顺', bomb: `${combo.count}炸`, superBomb: '天王炸'
  };
  return labels[combo.type] ?? '';
}

export function createGuandanGame(root) {
  root.innerHTML = `
    <section class="panel guandan-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">级数</span>
          <strong data-role="level">2</strong>
        </div>
        <div class="stat-card">
          <span class="label">青队</span>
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

      <div class="gd-table" data-role="table">
        <div class="gd-seat gd-seat-north" data-seat="2">
          <header>${SEAT_NAMES[2]} <small>青队</small></header>
          <div class="gd-played" data-role="played-2"></div>
          <footer class="gd-count" data-role="count-2">27</footer>
        </div>
        <div class="gd-seat gd-seat-west" data-seat="1">
          <header>${SEAT_NAMES[1]} <small>橙队</small></header>
          <div class="gd-played" data-role="played-1"></div>
          <footer class="gd-count" data-role="count-1">27</footer>
        </div>
        <div class="gd-center" data-role="center">
          <div class="gd-center-info" data-role="center-info">发牌中…</div>
        </div>
        <div class="gd-seat gd-seat-east" data-seat="3">
          <header>${SEAT_NAMES[3]} <small>橙队</small></header>
          <div class="gd-played" data-role="played-3"></div>
          <footer class="gd-count" data-role="count-3">27</footer>
        </div>
        <div class="gd-seat gd-seat-south" data-seat="0">
          <header>${SEAT_NAMES[0]} <small>青队（你）</small></header>
          <div class="gd-played" data-role="played-0"></div>
          <footer class="gd-count" data-role="count-0">27</footer>
        </div>
      </div>

      <div class="gd-hand-area">
        <div class="gd-hand" data-role="hand"></div>
        <div class="gd-controls">
          <button data-action="play" type="button" disabled>出牌</button>
          <button data-action="pass" type="button" disabled>过</button>
          <button data-action="restart" type="button">重新开始</button>
        </div>
      </div>

      <p class="help" data-role="log">按江苏休闲规则：能压可不压，队友的牌可自由过。点选手牌后点「出牌」。</p>
    </section>
  `;

  const handEl = root.querySelector('[data-role="hand"]');
  const logEl = root.querySelector('[data-role="log"]');
  const levelEl = root.querySelector('[data-role="level"]');
  const team0El = root.querySelector('[data-role="team-0"]');
  const team1El = root.querySelector('[data-role="team-1"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const playButton = root.querySelector('[data-action="play"]');
  const passButton = root.querySelector('[data-action="pass"]');
  const restartButton = root.querySelector('[data-action="restart"]');
  const centerInfoEl = root.querySelector('[data-role="center-info"]');

  let match = null;
  let table = null;
  let selected = new Set(); // 选中的牌 id
  let busy = false;
  let destroyed = false;
  let aiTimerId = 0;
  let pendingSettle = null; // { result, settle } 待处理的局结算

  function log(text) {
    logEl.textContent = text;
  }

  function opponentsRemaining(seat) {
    // 返回两个对手的剩余牌数（用于 AI 报牌判断）
    const opponents = [0, 1, 2, 3].filter((s) => s !== seat && !isTeammate(seat, s));
    return opponents.map((s) => table.hands[s].length);
  }

  function render() {
    if (!table) return;
    const label = (team) => RANK_LABELS[match.levels[team]] ?? String(match.levels[team]);
    levelEl.textContent = `${label(0)} : ${label(1)}`;
    team0El.textContent = label(0);
    team1El.textContent = label(1);

    // 各座位出牌区与剩余数
    for (let seat = 0; seat < 4; seat += 1) {
      const seatEl = root.querySelector(`[data-seat="${seat}"]`);
      const playedEl = root.querySelector(`[data-role="played-${seat}"]`);
      const countEl = root.querySelector(`[data-role="count-${seat}"]`);
      if (seatEl) {
        seatEl.classList.toggle('active-turn', table.turn === seat && table.finishedSeats.length < 3);
      }
      if (playedEl) {
        const played = table.lastPlay && table.lastPlay.seat === seat ? table.lastPlay.combo : null;
        playedEl.innerHTML = played
          ? played.cards.map((card) => cardHTML(card, table.levelRank)).join('')
          : '';
      }
      if (countEl) {
        countEl.textContent = table.hands[seat].length === 0 ? '已出完' : String(table.hands[seat].length);
        countEl.classList.toggle('report', table.hands[seat].length <= 10 && table.hands[seat].length > 0);
      }
    }

    // 中央信息
    if (table.current) {
      centerInfoEl.innerHTML = `${SEAT_NAMES[table.lastPlay.seat]} 出 ${comboLabel(table.lastPlay.combo)}`;
    } else {
      centerInfoEl.innerHTML = table.round === 1 ? '青队先出' : `第 ${table.round} 轮`;
    }

    // 手牌（南）
    const hand = sortHand(table.hands[0], table.levelRank);
    handEl.innerHTML = hand.map((card) => cardHTML(card, table.levelRank, true)).join('');
    handEl.querySelectorAll('.gd-card').forEach((el) => {
      const id = Number(el.dataset.cardId);
      el.classList.toggle('selected', selected.has(id));
      el.classList.toggle('wildcard', isWildcard(hand.find((c) => c.id === id), table.levelRank));
    });

    // 控制按钮
    const myTurn = table.turn === 0 && table.hands[0].length > 0;
    playButton.disabled = !myTurn || selected.size === 0 || busy;
    passButton.disabled = !myTurn || !table.current || busy;

    statusEl.textContent = table.finishedSeats.includes(0) ? '已出完' : '进行中';
    document.body.dataset.status = table.finishedSeats.length >= 3 ? 'gameover' : 'running';
  }

  /** 局结束：结算并提示进贡/升级，然后开新局 */
  function settleAndAdvance() {
    if (!table || table.finishedSeats.length < 3) return;
    const result = tableResult(table);
    const settle = settleRound(match, result);
    pendingSettle = { result, settle };

    const placeNames = ['头游', '二游', '三游', '末游'];
    const placeText = result.places.map((seat, i) => `${placeNames[i]}${SEAT_NAMES[seat]}`).join(' ');
    let message = `本局结束：${placeText}。${TEAM_NAMES[result.winnerTeam]} 升 ${result.levelUp} 级`;

    if (settle.champion !== null) {
      message = `🎉 ${TEAM_NAMES[settle.champion]} 打 A 通关，整场获胜！`;
    } else if (settle.tribute) {
      const card = settle.tribute.card;
      message += `。${SEAT_NAMES[settle.tribute.from]} 向 ${SEAT_NAMES[settle.tribute.to]} 进贡 ${cardLabel(card)}`;
    } else if (settle.doubleDown) {
      message += `（双下革命免贡）`;
    }

    log(message);
    document.body.dataset.status = 'gameover';
    render();

    // 延迟开新局，让玩家看到结算
    window.setTimeout(() => {
      if (settle.champion !== null) {
        startRound();
        return;
      }
      nextRound(settle);
    }, 2600);
  }

  function nextRound(settle) {
    deal(match);
    table = match.table;
    selected = new Set();

    // 执行进贡
    if (settle?.tribute) {
      const card = applyTribute(match);
      if (card) {
        log(`进贡：${SEAT_NAMES[settle.tribute.from]} 把 ${cardLabel(card)} 交给 ${SEAT_NAMES[settle.tribute.to]}`);
        // 还贡：胜方自动回一张 ≤10 的最小牌
        const toHand = table.hands[settle.tribute.to];
        const returnCard = toHand.filter((c) => c.rank <= 10).sort((a, b) => a.rank - b.rank)[0];
        if (returnCard) {
          applyReturn(match, returnCard);
          log(`还贡：${SEAT_NAMES[settle.tribute.to]} 回 ${cardLabel(returnCard)} 给 ${SEAT_NAMES[settle.tribute.from]}`);
        }
      }
    }

    log(`第 ${match.round} 局开始，级数 ${RANK_LABELS[match.levelRank]}。`);
    render();
    aiLoop();
  }

  function aiLoop() {
    if (!table) return;
    if (table.finishedSeats.length >= 3) {
      settleAndAdvance();
      return;
    }
    if (table.turn === 0) {
      render();
      return;
    }

    busy = true;
    render();
    aiTimerId = window.setTimeout(() => {
      if (destroyed) return;
      const seat = table.turn;
      const decision = decide(table, seat, opponentsRemaining(seat));
      if (decision === 'pass') {
        const result = passTurn(table, seat);
        if (!result.ok) {
          const beats = legalPlays(table, seat);
          if (beats.length > 0) {
            playCards(table, seat, beats[0].cards);
            log(`${SEAT_NAMES[seat]} 出 ${comboLabel(beats[0])}`);
          }
        } else {
          // 过牌气泡
          const seatEl = root.querySelector(`[data-seat="${seat}"]`);
          if (seatEl && !seatEl.querySelector(".gd-pass-badge")) {
            const badge = document.createElement("span");
            badge.className = "gd-pass-badge";
            badge.textContent = "过";
            seatEl.querySelector("header").appendChild(badge);
            window.setTimeout(() => badge.remove(), 1600);
          }
          log(`${SEAT_NAMES[seat]} 过`);
        }
      } else {
        const result = playCards(table, seat, decision.cards);
        if (result.ok) {
          log(`${SEAT_NAMES[seat]} 出 ${comboLabel(table.lastPlay?.combo)}`);
          if (result.finished) {
            log(`${SEAT_NAMES[seat]} 出完，第 ${result.place} 名`);
          }
        }
      }
      busy = false;
      render();
      aiLoop();
    }, AI_DELAY_MS);
  }

  function startRound() {
    match = createMatch({ startLevel: 2 });
    deal(match);
    table = match.table;
    selected = new Set();
    busy = false;
    log('发牌完成，青队先出。');
    render();
    aiLoop();
  }

  function onHandClick(event) {
    const cardEl = event.target.closest('.gd-card');
    if (!(cardEl instanceof HTMLElement)) return;
    if (table.turn !== 0 || busy) return;
    const id = Number(cardEl.dataset.cardId);
    if (selected.has(id)) {
      selected.delete(id);
    } else {
      selected.add(id);
    }
    cardEl.classList.toggle('selected', selected.has(id));
    playButton.disabled = selected.size === 0 || busy;
  }

  function onPlay() {
    if (selected.size === 0 || busy) return;
    const cards = table.hands[0].filter((card) => selected.has(card.id));
    const result = playCards(table, 0, cards);
    if (!result.ok) {
      log(`出牌失败：${result.reason}`);
      return;
    }
    selected = new Set();
    log(`你 出 ${comboLabel(table.lastPlay?.combo)}`);
    if (result.finished) {
      log(`你出完了！第 ${result.place} 名`);
    }
    render();
    if (table.finishedSeats.length >= 3) {
      settleAndAdvance();
      return;
    }
    aiLoop();
  }

  function onPass() {
    if (busy) return;
    const result = passTurn(table, 0);
    if (!result.ok) {
      log(`过牌失败：${result.reason}`);
      return;
    }
    selected = new Set();
    log('你 过');
    render();
    aiLoop();
  }

  function onRestart() {
    startRound();
  }

  handEl.addEventListener('click', onHandClick);
  playButton.addEventListener('click', onPlay);
  passButton.addEventListener('click', onPass);
  restartButton.addEventListener('click', onRestart);

  startRound();

  return {
    destroy() {
      destroyed = true;
      if (aiTimerId) clearTimeout(aiTimerId);
      handEl.removeEventListener('click', onHandClick);
      playButton.removeEventListener('click', onPlay);
      passButton.removeEventListener('click', onPass);
      restartButton.removeEventListener('click', onRestart);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return { won: pendingSettle?.settle?.champion === 0 };
    }
  };
}
