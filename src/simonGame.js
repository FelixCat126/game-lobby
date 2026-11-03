const BOARD_SIZE = 5;
const PAD_COUNT = BOARD_SIZE * BOARD_SIZE;
const FLASH_MS = 320;
const GAP_MS = 120;

function wait(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function buildPads() {
  return Array.from({ length: PAD_COUNT }, (_, index) => ({
    key: `pad-${index}`,
    hue: Math.round((index / PAD_COUNT) * 360)
  }));
}

const PADS = buildPads();

export function createSimonGame(root) {
  root.innerHTML = `
    <section class="panel simon-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">回合</span>
          <strong data-role="round">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">进度</span>
          <strong data-role="progress">0/0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">待开始</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="start" type="button">开始记忆</button>
        <button data-action="reset" type="button">重置</button>
      </div>

      <div class="simon-board simon-board-large" data-role="board">
        ${PADS.map((item, index) => `
          <button class="simon-pad" style="--pad-hue:${item.hue}" type="button" data-pad="${item.key}">
            <span>${String(index + 1).padStart(2, '0')}</span>
          </button>
        `).join('')}
      </div>

      <p class="help">5x5 记忆阵列。观察系统闪烁顺序，再按同样顺序点击色块。</p>
    </section>
  `;

  const board = root.querySelector('[data-role="board"]');
  const roundEl = root.querySelector('[data-role="round"]');
  const progressEl = root.querySelector('[data-role="progress"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const startButton = root.querySelector('[data-action="start"]');
  const resetButton = root.querySelector('[data-action="reset"]');

  let sequence = [];
  let playerIndex = 0;
  let locked = true;
  let runId = 0;

  function syncStatus(label, pageStatus) {
    statusEl.textContent = label;
    document.body.dataset.status = pageStatus;
    roundEl.textContent = String(sequence.length);
    progressEl.textContent = `${playerIndex}/${sequence.length}`;
  }

  function padButton(key) {
    return root.querySelector(`[data-pad="${key}"]`);
  }

  async function flashPad(key) {
    const button = padButton(key);
    if (!button) {
      return;
    }
    button.classList.add('active');
    await wait(FLASH_MS);
    button.classList.remove('active');
  }

  async function playSequence(token) {
    locked = true;
    playerIndex = 0;
    syncStatus('记忆中', 'paused');

    for (const key of sequence) {
      if (token !== runId) {
        return;
      }
      await flashPad(key);
      await wait(GAP_MS);
    }

    if (token !== runId) {
      return;
    }
    locked = false;
    syncStatus('作答中', 'running');
  }

  function extendSequence() {
    const next = PADS[Math.floor(Math.random() * PADS.length)];
    sequence.push(next.key);
  }

  async function startRound() {
    extendSequence();
    const token = ++runId;
    await playSequence(token);
  }

  function resetGame() {
    runId += 1;
    sequence = [];
    playerIndex = 0;
    locked = true;
    root.querySelectorAll('.simon-pad').forEach((button) => {
      button.classList.remove('active');
    });
    syncStatus('待开始', 'paused');
  }

  async function handlePad(key) {
    if (locked || sequence.length === 0) {
      return;
    }

    // 先同步校验并推进，再播放闪烁：快速连点不会并发读到旧 playerIndex
    if (sequence[playerIndex] !== key) {
      locked = true;
      syncStatus('失败', 'gameover');
      flashPad(key);
      return;
    }

    playerIndex += 1;
    syncStatus('作答中', 'running');
    flashPad(key);

    if (playerIndex === sequence.length) {
      locked = true;
      syncStatus('完成本轮', 'running');
      await wait(320);
      startRound();
    }
  }

  function onBoardClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    const button = target.closest('.simon-pad');
    if (!(button instanceof HTMLButtonElement)) {
      return;
    }
    const { pad } = button.dataset;
    if (pad) {
      handlePad(pad);
    }
  }

  function onStart() {
    if (sequence.length === 0) {
      startRound();
    }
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
      runId += 1;
      board?.removeEventListener('click', onBoardClick);
      startButton?.removeEventListener('click', onStart);
      resetButton?.removeEventListener('click', onReset);
      root.innerHTML = '';
    },
    resize() {}
  };
}
