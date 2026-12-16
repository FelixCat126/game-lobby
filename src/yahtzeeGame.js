/**
 * 快艇骰子（类 Yahtzee）
 * - 5 颗骰子 × 13 轮：每轮最多掷 3 次，掷骰间隙可锁定任意骰子。
 * - 计分卡：上半区 1-6 点（累计 ≥63 额外 +35），下半区三条/四条/葫芦/小顺/大顺/快艇/杂点。
 * - 每轮结束必须选一格计分（可主动放弃记 0），13 轮后结算总分，挑战本地最高分。
 */

const BEST_KEY = 'lobby:yahtzee-best';

import { CATEGORIES, scoreCategory, scoreWithJoker, totalScore as computeTotalScore } from './yahtzeeCore.js?v=cea356fde805';
import { playAiRound } from './yahtzeeAi.js?v=5da1dc8ff55e';

const PIP_LAYOUT = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8]
};

function loadBest() {
  try {
    const saved = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(saved) && saved > 0 ? saved : 0;
  } catch {
    return 0;
  }
}

export function createYahtzeeGame(root) {
  root.innerHTML = `
    <section class="panel yahtzee-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">总分</span>
          <strong data-role="total">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">轮次</span>
          <strong data-role="round">1/13</strong>
        </div>
        <div class="stat-card">
          <span class="label">剩余掷骰</span>
          <strong data-role="rolls">3</strong>
        </div>
        <div class="stat-card">
          <span class="label">最高分</span>
          <strong data-role="best">${loadBest()}</strong>
        </div>
        <div class="stat-card" data-role="ai-stat" hidden>
          <span class="label">电脑总分</span>
          <strong data-role="ai-total">0</strong>
        </div>
      </section>

      <div class="dice-row" data-role="dice"></div>

      <div class="actions">
        <div class="difficulty-chips" data-role="modes" role="radiogroup" aria-label="模式"></div>
        <div class="difficulty-chips" data-role="levels" role="radiogroup" aria-label="电脑强度"></div>
        <button data-action="roll" type="button">掷骰</button>
        <span class="actions-spacer"></span>
        <span class="label" data-role="hint">点击骰子可锁定 / 解锁</span>
      </div>

      <div class="scorecard" data-role="scorecard"></div>

      <p class="help" data-role="ai-summary" hidden></p>
      <p class="help">每轮最多掷 3 次：先掷骰，再点骰子锁定想保留的，继续掷或直接选一格计分；每轮必须选一格（没有合适组合可以记 0）。</p>

      <div class="klotski-overlay hidden" data-role="overlay">
        <strong data-role="overlay-title">结算！</strong>
        <span data-role="overlay-detail"></span>
        <button type="button" data-action="overlay-reset">再来一局</button>
      </div>
    </section>
  `;

  const diceEl = root.querySelector('[data-role="dice"]');
  const rollButton = root.querySelector('[data-action="roll"]');
  const rollsEl = root.querySelector('[data-role="rolls"]');
  const roundEl = root.querySelector('[data-role="round"]');
  const totalEl = root.querySelector('[data-role="total"]');
  const bestEl = root.querySelector('[data-role="best"]');
  const hintEl = root.querySelector('[data-role="hint"]');
  const scorecardEl = root.querySelector('[data-role="scorecard"]');
  const overlayEl = root.querySelector('[data-role="overlay"]');
  const overlayTitleEl = root.querySelector('[data-role="overlay-title"]');
  const overlayDetailEl = root.querySelector('[data-role="overlay-detail"]');
  const modesEl = root.querySelector('[data-role="modes"]');
  const levelsEl = root.querySelector('[data-role="levels"]');
  const aiStatEl = root.querySelector('[data-role="ai-stat"]');
  const aiTotalEl = root.querySelector('[data-role="ai-total"]');
  const aiSummaryEl = root.querySelector('[data-role="ai-summary"]');

  let mode = localStorage.getItem('lobby:yahtzee-mode') === 'duel' ? 'duel' : 'solo';
  let level = [1, 2, 3].includes(Number(localStorage.getItem('lobby:yahtzee-level'))) ? Number(localStorage.getItem('lobby:yahtzee-level')) : 2;
  let aiScores = {};
  let aiSummary = '';
  let dice = [1, 2, 3, 4, 5];
  let held = [false, false, false, false, false];
  let rollsLeft = 3;
  let round = 1;
  let scores = {}; // key -> number
  let best = loadBest();
  let rolling = false;
  let shakeTimer = 0;

  function upperSubtotal() {
    return CATEGORIES
      .filter((c) => c.group === 'upper')
      .reduce((sum, c) => sum + (scores[c.key] ?? 0), 0);
  }

  function bonus() {
    return upperSubtotal() >= 63 ? 35 : 0;
  }

  function totalScore() {
    return CATEGORIES.reduce((sum, c) => sum + (scores[c.key] ?? 0), 0) + bonus();
  }

  function rollDice() {
    if (rollsLeft <= 0 || rolling) return;
    rolling = true;
    diceEl.classList.add('rolling');
    let ticks = 0;
    shakeTimer = window.setInterval(() => {
      dice = dice.map((v, i) => (held[i] ? v : 1 + Math.floor(Math.random() * 6)));
      renderDice();
      ticks += 1;
      if (ticks >= 6) {
        clearInterval(shakeTimer);
        shakeTimer = 0;
        diceEl.classList.remove('rolling');
        rolling = false;
        rollsLeft -= 1;
        render();
      }
    }, 70);
  }

  function finishGame() {
    const total = totalScore();
    let recordNote = '';
    if (total > best) {
      best = total;
      try {
        localStorage.setItem(BEST_KEY, String(best));
      } catch {
        /* 忽略 */
      }
      recordNote = '，刷新最高纪录！';
    }
    overlayTitleEl.textContent = `总分 ${total}${recordNote}`;
    const duelText = mode === 'duel' ? `；电脑 ${computeTotalScore(aiScores)} 分，${total > computeTotalScore(aiScores) ? '你赢了！' : total < computeTotalScore(aiScores) ? '电脑获胜' : '平局'}` : '';
    overlayDetailEl.textContent = `上半区 ${upperSubtotal()} + 奖励 ${bonus()}，历史最高 ${best}${duelText}`;
    overlayEl.classList.remove('hidden');
    document.body.dataset.status = 'gameover';
    render();
  }

  function chooseCategory(key) {
    if (rollsLeft === 3 || scores[key] !== undefined || rolling) return;
    const result = scoreWithJoker(dice, key, scores);
    scores[key] = result.score;
    const bonusNote = result.extraBonus ? `额外快艇 +${result.extraBonus}；` : '';
    if (result.extraBonus) {
      scores.extraYahtzee = (scores.extraYahtzee ?? 0) + result.extraBonus;
    }
    if (mode === 'duel') {
      const aiResult = playAiRound(aiScores, level);
      aiScores[aiResult.key] = aiResult.score;
      if (aiResult.extraBonus) aiScores.extraYahtzee = (aiScores.extraYahtzee ?? 0) + aiResult.extraBonus;
      const label = CATEGORIES.find((item) => item.key === aiResult.key)?.label ?? aiResult.key;
      aiSummary = `${bonusNote}电脑本轮骰出 ${aiResult.dice.join(' / ')}，在「${label}」记 ${aiResult.score} 分；当前 ${computeTotalScore(aiScores)} 分。`;
    }
    if (round >= 13) {
      render();
      finishGame();
      return;
    }
    round += 1;
    rollsLeft = 3;
    held = [false, false, false, false, false];
    render();
  }

  function renderDice() {
    diceEl.innerHTML = dice.map((value, index) => `
      <button
        type="button"
        class="die ${held[index] ? 'held' : ''}"
        data-index="${index}"
        aria-label="骰子 ${index + 1}：${value} 点${held[index] ? '（已锁定）' : ''}"
      >
        <span class="die-face">
          ${Array.from({ length: 9 }, (_, cell) =>
            PIP_LAYOUT[value].includes(cell) ? '<i class="pip"></i>' : '<i></i>').join('')}
        </span>
      </button>
    `).join('');
  }

  function renderChips() {
    modesEl.innerHTML = [['solo', '单人挑战'], ['duel', '人机比分']].map(([key, label]) => `<button type="button" role="radio" aria-checked="${key === mode}" class="difficulty-chip ${key === mode ? 'active' : ''}" data-mode="${key}">${label}</button>`).join('');
    levelsEl.hidden = mode !== 'duel';
    levelsEl.innerHTML = [[1, '入门'], [2, '进阶'], [3, '大师']].map(([value, label]) => `<button type="button" role="radio" aria-checked="${value === level}" class="difficulty-chip ${value === level ? 'active' : ''}" data-level="${value}">${label}</button>`).join('');
  }

  function render() {
    renderChips();
    aiStatEl.hidden = mode !== 'duel';
    aiTotalEl.textContent = String(computeTotalScore(aiScores));
    aiSummaryEl.hidden = mode !== 'duel' || !aiSummary;
    aiSummaryEl.textContent = aiSummary;
    renderDice();
    rollsEl.textContent = String(rollsLeft);
    roundEl.textContent = `${round}/13`;
    totalEl.textContent = String(totalScore());
    bestEl.textContent = String(best);
    rollButton.disabled = rollsLeft <= 0 || rolling;
    rollButton.textContent = rollsLeft >= 3 ? '开始掷骰' : `再掷一次（${rollsLeft}）`;
    hintEl.textContent = rollsLeft === 3
      ? '点击「开始掷骰」开始本轮'
      : '点击骰子可锁定 / 解锁，选一格计分结束本轮';

    const groups = [
      { title: '上半区', items: CATEGORIES.filter((c) => c.group === 'upper') },
      { title: '下半区', items: CATEGORIES.filter((c) => c.group === 'lower') }
    ];

    scorecardEl.innerHTML = `
      <div class="scorecard-grid">
        ${groups.map((group) => `
          <section class="scorecard-group">
            <header>${group.title}</header>
            ${group.items.map((c) => {
              const filled = scores[c.key] !== undefined;
              const pickable = !filled && rollsLeft < 3 && !rolling;
              return `
                <button
                  type="button"
                  class="score-row ${filled ? 'filled' : ''} ${pickable ? 'pickable' : ''}"
                  data-category="${c.key}"
                  ${pickable ? '' : 'disabled'}
                >
                  <span class="score-name">${c.label}<small>${c.hint}</small></span>
                  <strong>${filled ? scores[c.key] : pickable ? scoreWithJoker(dice, c.key, scores).score : '·'}</strong>
                </button>
              `;
            }).join('')}
          </section>
        `).join('')}
      </div>
      <div class="scorecard-summary">
        <span>上半区小计 <strong>${upperSubtotal()}</strong> / 63</span>
        <span>奖励 <strong>+${bonus()}</strong></span>
        <span>额外快艇 <strong>+${scores.extraYahtzee ?? 0}</strong></span>
        <span>当前总分 <strong>${totalScore()}</strong></span>
      </div>
    `;
  }

  function onDiceClick(event) {
    const button = event.target.closest('.die');
    if (!(button instanceof HTMLElement) || rollsLeft <= 0 || rollsLeft >= 3 || rolling) return;
    const index = Number(button.dataset.index);
    held[index] = !held[index];
    renderDice();
  }

  function onScorecardClick(event) {
    const button = event.target.closest('[data-category]');
    if (!(button instanceof HTMLElement)) return;
    chooseCategory(button.dataset.category);
  }

  function resetGame() {
    if (shakeTimer) {
      clearInterval(shakeTimer);
      shakeTimer = 0;
    }
    rolling = false;
    dice = [1, 2, 3, 4, 5];
    held = [false, false, false, false, false];
    rollsLeft = 3;
    round = 1;
    scores = {};
    aiScores = {};
    aiSummary = '';
    overlayEl.classList.add('hidden');
    document.body.dataset.status = 'running';
    render();
  }

  function onOptionClick(event) {
    const modeChip = event.target instanceof Element ? event.target.closest('[data-mode]') : null;
    const levelChip = event.target instanceof Element ? event.target.closest('[data-level]') : null;
    if (modeChip) {
      mode = modeChip.dataset.mode;
      localStorage.setItem('lobby:yahtzee-mode', mode);
      resetGame();
    } else if (levelChip) {
      level = Number(levelChip.dataset.level);
      localStorage.setItem('lobby:yahtzee-level', String(level));
      renderChips();
    }
  }

  modesEl.addEventListener('click', onOptionClick);
  levelsEl.addEventListener('click', onOptionClick);
  diceEl.addEventListener('click', onDiceClick);
  scorecardEl.addEventListener('click', onScorecardClick);
  rollButton.addEventListener('click', rollDice);
  root.querySelector('[data-action="overlay-reset"]')?.addEventListener('click', resetGame);

  render();

  return {
    destroy() {
      if (shakeTimer) clearInterval(shakeTimer);
      modesEl.removeEventListener('click', onOptionClick);
      levelsEl.removeEventListener('click', onOptionClick);
      diceEl.removeEventListener('click', onDiceClick);
      scorecardEl.removeEventListener('click', onScorecardClick);
      rollButton.removeEventListener('click', rollDice);
      root.querySelector('[data-action="overlay-reset"]')?.removeEventListener('click', resetGame);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return {
        won: Object.keys(scores).length >= CATEGORIES.length && (mode !== 'duel' || totalScore() > computeTotalScore(aiScores)),
        perfect: scores.yahtzee === 50,
        score: totalScore(),
        extraYahtzee: scores.extraYahtzee ?? 0,
        opponentScore: mode === 'duel' ? computeTotalScore(aiScores) : null,
        mode,
        level
      };
    }
  };
}
