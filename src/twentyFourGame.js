/**
 * 24 点 — 4 张牌凑 24
 * - 系统发 4 张 1-13 的牌（A=1，J=11，Q=12，K=13）。
 * - 用 +、-、×、÷ 和括号组合，使结果恰好等于 24。
 * - 提示按钮：DFS 搜索所有可能解；计时 / 至少 / 最多完成。
 */

import { solve24, isSolvable24 } from './twentyFourSolver.js?v=73aa3bc4c8c1';

function generateDeal() {
  return Array.from({ length: 4 }, () => 1 + Math.floor(Math.random() * 13));
}

export function createTwentyFourGame(root) {
  root.innerHTML = `
    <section class="panel twentyfour-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">已解题</span>
          <strong data-role="solved">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">尝试</span>
          <strong data-role="tries">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">用时</span>
          <strong data-role="time">00:00</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">出题</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="new" type="button">换一题</button>
        <button data-action="hint" type="button">提示解法</button>
        <button data-action="submit" type="button">确认</button>
      </div>

      <div class="tf-cards" data-role="cards"></div>

      <div class="tf-input">
        <input class="guess-input" data-role="input" type="text" placeholder="例: (3+5)*(4-1) = 24" enterkeyhint="done" />
      </div>

      <p class="help" data-role="message">4 张牌用 + - × ÷ 和括号凑 24，结果等于 24 即成功。点击「提示」可看一组解法。</p>
    </section>
  `;

  const cardsEl = root.querySelector('[data-role="cards"]');
  const inputEl = root.querySelector('[data-role="input"]');
  const solvedEl = root.querySelector('[data-role="solved"]');
  const triesEl = root.querySelector('[data-role="tries"]');
  const timeEl = root.querySelector('[data-role="time"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const messageEl = root.querySelector('[data-role="message"]');

  let nums = [];
  let expression = '';
  let solved = 0;
  let tries = 0;
  let startTime = 0;
  let lastSolveMs = 0;
  let timerId = 0;

  function formatTime(ms) {
    const total = Math.floor(ms / 1000);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  function render() {
    cardsEl.innerHTML = nums.map((n, i) => `
      <button type="button" class="tf-card ${n === 1 ? 'ace' : ''}" data-num="${n}" data-index="${i}">${n}</button>
    `).join('');
    triesEl.textContent = String(tries);
    solvedEl.textContent = String(solved);
    timeEl.textContent = formatTime(performance.now() - startTime);
  }

  function ensureSolvable() {
    let attempts = 0;
    while (!isSolvable24(nums) && attempts < 50) {
      nums = generateDeal();
      attempts += 1;
    }
  }

  function startNew() {
    nums = generateDeal();
    ensureSolvable();
    expression = '';
    inputEl.value = '';
    startTime = performance.now();
    statusEl.textContent = '出题';
    document.body.dataset.status = 'running';
    messageEl.textContent = '用 + - × ÷ 和括号凑 24。';
    render();
  }

  function onCardClick(event) {
    const btn = event.target.closest('.tf-card');
    if (!(btn instanceof HTMLElement)) return;
    const val = btn.dataset.num;
    const cursor = inputEl.selectionStart ?? inputEl.value.length;
    expression = expression.slice(0, cursor) + val + expression.slice(cursor);
    inputEl.value = expression;
    inputEl.focus();
    inputEl.selectionStart = inputEl.selectionEnd = cursor + val.length;
  }

  function onInput(event) {
    expression = event.target.value;
  }

  function onSubmit() {
    if (!expression.trim()) {
      messageEl.textContent = '请输入一个算式';
      return;
    }
    tries += 1;
    try {
      // 安全求值：仅允许数字和 + - * / ( ) 空格
      if (!/^[\d+\-*/()\s]+$/.test(expression)) {
        throw new Error('仅支持数字和运算符');
      }
      // 必须把发到的 4 张牌各用一次（否则直接输入 24 或 12+12 就能过关）
      const used = (expression.match(/\d+/g) || []).map(Number).sort((a, b) => a - b);
      const dealt = [...nums].sort((a, b) => a - b);
      if (used.length !== dealt.length || used.some((n, i) => n !== dealt[i])) {
        throw new Error(`必须把 4 张牌各用一次（${nums.join('、')}）`);
      }
      // eslint-disable-next-line no-new-func
      const result = Function(`"use strict"; return (${expression});`)();
      if (Math.abs(result - 24) < 1e-6) {
        solved += 1;
        lastSolveMs = performance.now() - startTime;
        statusEl.textContent = '已解';
        document.body.dataset.status = 'gameover';
        messageEl.textContent = `🎉 正确！${expression} = 24`;
        if (timerId) clearInterval(timerId);
        setTimeout(startNew, 1800);
      } else {
        statusEl.textContent = '未凑出';
        messageEl.textContent = `计算结果 = ${result}，不是 24。再想想？`;
      }
    } catch (err) {
      messageEl.textContent = `算式有误：${err.message}`;
    }
    render();
  }

  function onHint() {
    const solution = solve24(nums);
    if (solution) {
      messageEl.textContent = `一组解法：${solution} = 24`;
      inputEl.value = solution;
      expression = solution;
    } else {
      messageEl.textContent = '此组无解。';
    }
  }

  function onKeyDown(event) {
    if (event.key === 'Enter') onSubmit();
  }

  cardsEl.addEventListener('click', onCardClick);
  inputEl.addEventListener('input', onInput);
  inputEl.addEventListener('keydown', onKeyDown);
  root.querySelector('[data-action="new"]').addEventListener('click', startNew);
  root.querySelector('[data-action="hint"]').addEventListener('click', onHint);
  root.querySelector('[data-action="submit"]').addEventListener('click', onSubmit);

  if (timerId) clearInterval(timerId);
  timerId = window.setInterval(render, 1000);

  startNew();

  return {
    destroy() {
      if (timerId) clearInterval(timerId);
      cardsEl.removeEventListener('click', onCardClick);
      inputEl.removeEventListener('input', onInput);
      inputEl.removeEventListener('keydown', onKeyDown);
      root.querySelector('[data-action="new"]')?.removeEventListener('click', startNew);
      root.querySelector('[data-action="hint"]')?.removeEventListener('click', onHint);
      root.querySelector('[data-action="submit"]')?.removeEventListener('click', onSubmit);
      root.innerHTML = '';
    },
    resize() {},
    getResultStats() {
      return { won: solved > 0, timeMs: lastSolveMs || undefined };
    }
  };
}
