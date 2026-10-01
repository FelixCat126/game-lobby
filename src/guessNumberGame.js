function randomTarget() {
  return Math.floor(Math.random() * 100) + 1;
}

export function createGuessNumberGame(root) {
  root.innerHTML = `
    <section class="panel guess-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">范围</span>
          <strong>1-100</strong>
        </div>
        <div class="stat-card">
          <span class="label">尝试</span>
          <strong data-role="tries">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <input class="guess-input" data-role="input" type="number" min="1" max="100" placeholder="输入数字" />
        <button data-action="submit" type="button">确认</button>
        <button data-action="reset" type="button">换一题</button>
      </div>

      <div class="guess-panel">
        <p class="guess-message" data-role="message">猜一个 1 到 100 之间的数字。</p>
        <div class="guess-history" data-role="history"></div>
      </div>
    </section>
  `;

  const triesEl = root.querySelector('[data-role="tries"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const input = root.querySelector('[data-role="input"]');
  const message = root.querySelector('[data-role="message"]');
  const history = root.querySelector('[data-role="history"]');
  const submitButton = root.querySelector('[data-action="submit"]');
  const resetButton = root.querySelector('[data-action="reset"]');

  let target = randomTarget();
  let tries = 0;
  let done = false;
  let logs = [];

  function render() {
    triesEl.textContent = String(tries);
    history.innerHTML = logs.map((item) => `<span class="guess-log">${item}</span>`).join('');

    if (done) {
      statusEl.textContent = '猜中了';
      document.body.dataset.status = 'gameover';
    } else {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }
  }

  function submitGuess() {
    if (done) {
      return;
    }
    const value = Number(input.value);
    if (!Number.isInteger(value) || value < 1 || value > 100) {
      message.textContent = '请输入 1 到 100 之间的整数。';
      document.body.dataset.status = 'paused';
      return;
    }

    tries += 1;
    if (value === target) {
      done = true;
      logs.unshift(`${value}：正确`);
      message.textContent = `恭喜，答案就是 ${target}。`;
    } else if (value < target) {
      logs.unshift(`${value}：偏小`);
      message.textContent = '再大一点。';
    } else {
      logs.unshift(`${value}：偏大`);
      message.textContent = '再小一点。';
    }
    input.value = '';
    render();
  }

  function resetGame() {
    target = randomTarget();
    tries = 0;
    done = false;
    logs = [];
    input.value = '';
    message.textContent = '猜一个 1 到 100 之间的数字。';
    render();
  }

  function onSubmit() {
    submitGuess();
  }

  function onKeyDown(event) {
    if (event.key === 'Enter') {
      submitGuess();
    }
  }

  function onReset() {
    resetGame();
  }

  input?.addEventListener('keydown', onKeyDown);
  submitButton?.addEventListener('click', onSubmit);
  resetButton?.addEventListener('click', onReset);
  render();

  return {
    destroy() {
      input?.removeEventListener('keydown', onKeyDown);
      submitButton?.removeEventListener('click', onSubmit);
      resetButton?.removeEventListener('click', onReset);
      root.innerHTML = '';
    },
    resize() {}
  };
}
