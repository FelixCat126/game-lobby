const ROUND_MS = 18000;
const HOLE_COUNT = 9;

function randomIndex(max) {
  return Math.floor(Math.random() * max);
}

export function createWhackGame(root) {
  root.innerHTML = `
    <section class="panel whack-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">得分</span>
          <strong data-role="score">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">剩余</span>
          <strong data-role="time">18.0s</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">待开始</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="start" type="button">开始挑战</button>
        <button data-action="reset" type="button">重置</button>
      </div>

      <div class="whack-board" data-role="board">
        ${Array.from({ length: HOLE_COUNT }, (_, index) => `
          <button class="whack-hole" type="button" data-index="${index}">
            <span class="whack-hole-inner">打</span>
          </button>
        `).join('')}
      </div>

      <p class="help">在时间结束前尽量多点击冒出的目标。</p>
    </section>
  `;

  const board = root.querySelector('[data-role="board"]');
  const scoreEl = root.querySelector('[data-role="score"]');
  const timeEl = root.querySelector('[data-role="time"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const startButton = root.querySelector('[data-action="start"]');
  const resetButton = root.querySelector('[data-action="reset"]');

  let score = 0;
  let activeIndex = -1;
  let running = false;
  let endTime = 0;
  let rafId = 0;
  let popTimer = 0;

  function updateBoard() {
    root.querySelectorAll('.whack-hole').forEach((button, index) => {
      button.classList.toggle('active', index === activeIndex);
    });
  }

  function syncStatus(label, pageStatus) {
    scoreEl.textContent = String(score);
    statusEl.textContent = label;
    document.body.dataset.status = pageStatus;
  }

  function schedulePop() {
    window.clearTimeout(popTimer);
    popTimer = window.setTimeout(() => {
      if (!running) {
        return;
      }
      activeIndex = randomIndex(HOLE_COUNT);
      updateBoard();
      schedulePop();
    }, 360 + Math.random() * 420);
  }

  function stopGame(label) {
    running = false;
    activeIndex = -1;
    updateBoard();
    window.clearTimeout(popTimer);
    cancelAnimationFrame(rafId);
    syncStatus(label, label === '已结束' ? 'gameover' : 'paused');
  }

  function frame(now) {
    const remaining = Math.max(0, endTime - now);
    timeEl.textContent = `${(remaining / 1000).toFixed(1)}s`;

    if (remaining <= 0) {
      stopGame('已结束');
      return;
    }

    rafId = requestAnimationFrame(frame);
  }

  function startGame() {
    score = 0;
    endTime = performance.now() + ROUND_MS;
    running = true;
    syncStatus('进行中', 'running');
    timeEl.textContent = `${(ROUND_MS / 1000).toFixed(1)}s`;
    schedulePop();
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(frame);
  }

  function resetGame() {
    score = 0;
    timeEl.textContent = `${(ROUND_MS / 1000).toFixed(1)}s`;
    stopGame('待开始');
  }

  function onBoardClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    const button = target.closest('.whack-hole');
    if (!(button instanceof HTMLButtonElement) || !running) {
      return;
    }
    const index = Number(button.dataset.index);
    if (index === activeIndex) {
      score += 1;
      activeIndex = -1;
      updateBoard();
      syncStatus('进行中', 'running');
    }
  }

  function onStart() {
    startGame();
  }

  function onReset() {
    resetGame();
  }

  board?.addEventListener('click', onBoardClick);
  startButton?.addEventListener('click', onStart);
  resetButton?.addEventListener('click', onReset);

  resetGame();

  return {
    destroy() {
      window.clearTimeout(popTimer);
      cancelAnimationFrame(rafId);
      board?.removeEventListener('click', onBoardClick);
      startButton?.removeEventListener('click', onStart);
      resetButton?.removeEventListener('click', onReset);
      root.innerHTML = '';
    },
    resize() {}
  };
}
