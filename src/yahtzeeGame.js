/**
 * 快艇骰子（类 Yahtzee）
 * - 5 颗骰子 × 13 轮：每轮最多掷 3 次，掷骰间隙可锁定任意骰子。
 * - 计分卡：上半区 1-6 点（累计 ≥63 额外 +35），下半区三条/四条/葫芦/小顺/大顺/快艇/杂点。
 * - 每轮结束必须选一格计分（可主动放弃记 0），13 轮后结算总分，挑战本地最高分。
 */

const BEST_KEY = 'lobby:yahtzee-best';

const CATEGORIES = [
  { key: 'ones', label: '1 点', group: 'upper', hint: '所有 1 的总和' },
  { key: 'twos', label: '2 点', group: 'upper', hint: '所有 2 的总和' },
  { key: 'threes', label: '3 点', group: 'upper', hint: '所有 3 的总和' },
  { key: 'fours', label: '4 点', group: 'upper', hint: '所有 4 的总和' },
  { key: 'fives', label: '5 点', group: 'upper', hint: '所有 5 的总和' },
  { key: 'sixes', label: '6 点', group: 'upper', hint: '所有 6 的总和' },
  { key: 'three-kind', label: '三条', group: 'lower', hint: '同一骰面至少 3 颗，计全部点数' },
  { key: 'four-kind', label: '四条', group: 'lower', hint: '同一骰面至少 4 颗，计全部点数' },
  { key: 'full-house', label: '葫芦', group: 'lower', hint: '三张 + 一对，固定 25 分' },
  { key: 'small-straight', label: '小顺', group: 'lower', hint: '四个连续骰面，固定 30 分' },
  { key: 'large-straight', label: '大顺', group: 'lower', hint: '五个连续骰面，固定 40 分' },
  { key: 'yahtzee', label: '快艇', group: 'lower', hint: '五颗相同，固定 50 分' },
  { key: 'chance', label: '杂点', group: 'lower', hint: '任意组合，计全部点数' }
];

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

function scoreCategory(dice, key) {
  const counts = new Map();
  dice.forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));
  const countList = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const total = dice.reduce((sum, v) => sum + v, 0);
  const faces = new Set(dice);

  const upperSum = (face) => dice.filter((v) => v === face).reduce((sum, v) => sum + v, 0);

  switch (key) {
    case 'ones': return upperSum(1);
    case 'twos': return upperSum(2);
    case 'threes': return upperSum(3);
    case 'fours': return upperSum(4);
    case 'fives': return upperSum(5);
    case 'sixes': return upperSum(6);
    case 'three-kind': return countList[0][1] >= 3 ? total : 0;
    case 'four-kind': return countList[0][1] >= 4 ? total : 0;
    case 'full-house': return countList[0][1] === 3 && countList[1]?.[1] === 2 ? 25 : 0;
    case 'small-straight': {
      const runs = [[1, 2, 3, 4], [2, 3, 4, 5], [3, 4, 5, 6]];
      return runs.some((run) => run.every((f) => faces.has(f))) ? 30 : 0;
    }
    case 'large-straight': {
      const runs = [[1, 2, 3, 4, 5], [2, 3, 4, 5, 6]];
      return runs.some((run) => run.every((f) => faces.has(f))) ? 40 : 0;
    }
    case 'yahtzee': return countList[0][1] === 5 ? 50 : 0;
    case 'chance': return total;
    default: return 0;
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
      </section>

      <div class="dice-row" data-role="dice"></div>

      <div class="actions">
        <button data-action="roll" type="button">掷骰</button>
        <span class="actions-spacer"></span>
        <span class="label" data-role="hint">点击骰子可锁定 / 解锁</span>
      </div>

      <div class="scorecard" data-role="scorecard"></div>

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

  let dice = [1, 2, 3, 4, 5];
  let held = [false, false, false, false, false];
  let rollsLeft = 3;
  let round = 1;
  let scores = {}; // key -> number
  let best = loadBest();
  let rolling = false;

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
    const shake = window.setInterval(() => {
      dice = dice.map((v, i) => (held[i] ? v : 1 + Math.floor(Math.random() * 6)));
      renderDice();
      ticks += 1;
      if (ticks >= 6) {
        clearInterval(shake);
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
    overlayDetailEl.textContent = `上半区 ${upperSubtotal()} + 奖励 ${bonus()}，历史最高 ${best}`;
    overlayEl.classList.remove('hidden');
    document.body.dataset.status = 'gameover';
    render();
  }

  function chooseCategory(key) {
    if (rollsLeft === 3 || scores[key] !== undefined || rolling) return;
    scores[key] = scoreCategory(dice, key);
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

  function render() {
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
                  <strong>${filled ? scores[c.key] : pickable ? scoreCategory(dice, c.key) : '·'}</strong>
                </button>
              `;
            }).join('')}
          </section>
        `).join('')}
      </div>
      <div class="scorecard-summary">
        <span>上半区小计 <strong>${upperSubtotal()}</strong> / 63</span>
        <span>奖励 <strong>+${bonus()}</strong></span>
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
    dice = [1, 2, 3, 4, 5];
    held = [false, false, false, false, false];
    rollsLeft = 3;
    round = 1;
    scores = {};
    overlayEl.classList.add('hidden');
    document.body.dataset.status = 'running';
    render();
  }

  diceEl.addEventListener('click', onDiceClick);
  scorecardEl.addEventListener('click', onScorecardClick);
  rollButton.addEventListener('click', rollDice);
  root.querySelector('[data-action="overlay-reset"]')?.addEventListener('click', resetGame);

  render();

  return {
    destroy() {
      diceEl.removeEventListener('click', onDiceClick);
      scorecardEl.removeEventListener('click', onScorecardClick);
      rollButton.removeEventListener('click', rollDice);
      root.querySelector('[data-action="overlay-reset"]')?.removeEventListener('click', resetGame);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return {
        won: Object.keys(scores).length >= CATEGORIES.length, // 13 轮打完
        perfect: scores.yahtzee === 50,
        score: totalScore()
      };
    }
  };
}
