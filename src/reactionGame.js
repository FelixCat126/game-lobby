const ROUND_MS = 20000;
const TARGET_SIZE = 72;
const EDGE_MARGIN = 18;

export function createReactionGame(root) {
  root.innerHTML = `
    <section class="panel reaction-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">命中</span>
          <strong data-role="score">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">剩余</span>
          <strong data-role="time">20.0s</strong>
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

      <div class="reaction-stage" data-role="stage">
        <button class="reaction-target hidden" data-role="target" type="button">点</button>
        <div class="reaction-overlay" data-role="overlay">
          <strong>反应挑战</strong>
          <span>点击“开始挑战”，在 20 秒内尽量多命中目标。</span>
        </div>
      </div>

    </section>
  `;

  const scoreEl = root.querySelector('[data-role="score"]');
  const timeEl = root.querySelector('[data-role="time"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const stage = root.querySelector('[data-role="stage"]');
  const target = root.querySelector('[data-role="target"]');
  const overlay = root.querySelector('[data-role="overlay"]');
  const startButton = root.querySelector('[data-action="start"]');
  const resetButton = root.querySelector('[data-action="reset"]');

  let score = 0;
  let status = 'idle';
  let startTime = 0;
  let rafId = 0;

  function setStatus(nextStatus) {
    status = nextStatus;

    if (status === 'running') {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    } else if (status === 'finished') {
      statusEl.textContent = '已结束';
      document.body.dataset.status = 'gameover';
    } else {
      statusEl.textContent = '待开始';
      document.body.dataset.status = 'paused';
    }
  }

  function updateTime(remainingMs) {
    timeEl.textContent = `${Math.max(0, remainingMs / 1000).toFixed(1)}s`;
  }

  function placeTarget() {
    if (!stage || !target) {
      return;
    }

    const width = stage.clientWidth;
    const height = stage.clientHeight;
    const maxX = Math.max(EDGE_MARGIN, width - TARGET_SIZE - EDGE_MARGIN);
    const maxY = Math.max(EDGE_MARGIN, height - TARGET_SIZE - EDGE_MARGIN);
    const x = EDGE_MARGIN + (Math.random() * (maxX - EDGE_MARGIN));
    const y = EDGE_MARGIN + (Math.random() * (maxY - EDGE_MARGIN));

    target.style.left = `${Math.floor(x)}px`;
    target.style.top = `${Math.floor(y)}px`;
  }

  function finishGame() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }

    setStatus('finished');
    target?.classList.add('hidden');
    overlay?.classList.remove('hidden');
    overlay?.replaceChildren();

    const title = document.createElement('strong');
    title.textContent = '挑战结束';

    const detail = document.createElement('span');
    detail.textContent = `本轮命中 ${score} 次，点击“开始挑战”再来一局。`;

    overlay?.append(title, detail);
  }

  function frame(now) {
    const elapsed = now - startTime;
    const remaining = ROUND_MS - elapsed;
    updateTime(remaining);

    if (remaining <= 0) {
      finishGame();
      return;
    }

    rafId = requestAnimationFrame(frame);
  }

  function startGame() {
    score = 0;
    scoreEl.textContent = '0';
    startTime = performance.now();
    setStatus('running');
    updateTime(ROUND_MS);
    overlay?.classList.add('hidden');
    target?.classList.remove('hidden');
    placeTarget();

    if (rafId) {
      cancelAnimationFrame(rafId);
    }

    rafId = requestAnimationFrame(frame);
  }

  function resetGame() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }

    score = 0;
    scoreEl.textContent = '0';
    updateTime(ROUND_MS);
    setStatus('idle');
    target?.classList.add('hidden');
    overlay?.classList.remove('hidden');
    overlay?.replaceChildren();

    const title = document.createElement('strong');
    title.textContent = '反应挑战';

    const detail = document.createElement('span');
    detail.textContent = '点击“开始挑战”，在 20 秒内尽量多命中目标。';

    overlay?.append(title, detail);
  }

  function onTargetClick() {
    if (status !== 'running') {
      return;
    }

    score += 1;
    scoreEl.textContent = String(score);
    placeTarget();
  }

  function onStart() {
    startGame();
  }

  function onReset() {
    resetGame();
  }

  target?.addEventListener('click', onTargetClick);
  startButton?.addEventListener('click', onStart);
  resetButton?.addEventListener('click', onReset);

  resetGame();

  return {
    destroy() {
      if (rafId) {
        cancelAnimationFrame(rafId);
      }

      target?.removeEventListener('click', onTargetClick);
      startButton?.removeEventListener('click', onStart);
      resetButton?.removeEventListener('click', onReset);
      root.innerHTML = '';
    },
    resize() {
      if (status === 'running') {
        placeTarget();
      }
    }
  };
}
