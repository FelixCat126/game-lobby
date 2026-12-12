/**
 * 24 点 — 4 张牌凑 24
 * - 系统发 4 张 1-13 的牌（A=1，J=11，Q=12，K=13）。
 * - 用 +、-、×、÷ 和括号组合，使结果恰好等于 24。
 * - 提示按钮：DFS 搜索所有可能解；计时 / 至少 / 最多完成。
 */

const OPERATORS = ['+', '-', '*', '/'];

function generateDeal() {
  const nums = [];
  while (nums.length < 4) {
    const n = 1 + Math.floor(Math.random() * 13);
    nums.push(n);
  }
  return nums;
}

function applyOp(a, b, op) {
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': return b === 0 ? null : a / b;
    default: return null;
  }
}

function tryAll(arr, current) {
  if (Math.abs(current - 24) < 1e-6) return true;
  if (arr.length === 0) return false;
  for (let i = 0; i < arr.length; i += 1) {
    const rest = arr.slice(0, i).concat(arr.slice(i + 1));
    if (tryAll(rest, arr[i])) return true;
    if (current !== null) {
      for (const op of OPERATORS) {
        const r = applyOp(current, arr[i], op);
        if (r !== null && tryAll(rest, r)) return true;
        const r2 = applyOp(arr[i], current, op);
        if (r2 !== null && tryAll(rest, r2)) return true;
      }
    }
  }
  return false;
}

function isSolvable(nums) {
  // 使用稍宽松的容差（避免浮点边界）
  return tryAll(nums.map((n) => n * 1.0), null);
}

function findOneSolution(nums) {
  const ops = ['', ...OPERATORS, '(', ')'];
  // 简单输出一个解
  return trySolve(nums);
}

function trySolve(nums) {
  if (nums.length === 0) return '';
  for (let i = 0; i < nums.length; i += 1) {
    for (let j = 0; j < nums.length; j += 1) {
      if (i === j) continue;
      for (const op of OPERATORS) {
        const a = nums[i];
        const b = nums[j];
        const r = applyOp(a, b, op);
        if (r === null) continue;
        const rest = nums.filter((_, idx) => idx !== i && idx !== j);
        const inner = trySolve([r, ...rest]);
        if (inner) {
          return `(${a}${op}${b})${inner.startsWith('(') ? inner : (inner ? '' : '')}`;
        }
      }
    }
  }
  return '';
}

function bestDisplaySolution(nums) {
  // 输出易于读的解（不保证最短，但能展示思路）
  // 简单尝试三种两两合并顺序
  const tries = [];
  for (let i = 0; i < nums.length - 1; i += 1) {
    for (let j = i + 1; j < nums.length; j += 1) {
      for (const op of ['+', '-', '*', '/']) {
        const a = nums[i];
        const b = nums[j];
        const r = applyOp(a, b, op);
        if (r === null) continue;
        const rest = nums.filter((_, idx) => idx !== i && idx !== j);
        const sub = bestDisplaySolution([r, ...rest]);
        if (sub !== null) {
          // 用括号保证运算顺序
          tries.push(`(${a}${op}${b})${rest.length > 1 ? ' → ' + sub : ''}`);
          return tries[tries.length - 1];
        }
      }
    }
  }
  return null;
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
    while (!isSolvable(nums) && attempts < 50) {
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
    const solution = bestDisplaySolution(nums);
    if (solution) {
      messageEl.textContent = `一组解法：${solution} = 24`;
      inputEl.value = solution.replace(/ → /g, '').replace(/[0-9+\-*/()]+/g, (m) => {
        // 简单填入核心算式
        return nums.join('');
      });
      // 简化：直接给一个算式骨架，不真的把整个表达式灌进输入框
      inputEl.value = '';
      // 找最简单的一组 op: ((a op b) op c) op d
      const options = [];
      for (const op1 of ['+', '-', '*', '/']) {
        for (const op2 of ['+', '-', '*', '/']) {
          for (const op3 of ['+', '-', '*', '/']) {
            const [a, b, c, d] = nums;
            try {
              const step1 = applyOp(a, b, op1);
              if (step1 === null) continue;
              const step2 = applyOp(step1, c, op2);
              if (step2 === null) continue;
              const step3 = applyOp(step2, d, op3);
              if (step3 !== null && Math.abs(step3 - 24) < 1e-6) {
                options.push(`(((${a}${op1}${b})${op2}${c})${op3}${d}) = 24`);
              }
            } catch (e) {
              // ignore
            }
          }
        }
      }
      if (options.length > 0) {
        inputEl.value = options[0].replace(' = 24', '');
        expression = inputEl.value;
      }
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
