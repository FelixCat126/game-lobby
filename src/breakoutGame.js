const COLS = 8;
const ROWS = 5;
const WIDTH = 540;
const HEIGHT = 360;
const PADDLE_WIDTH = 92;
const PADDLE_HEIGHT = 12;
const BALL_SIZE = 12;
const BRICK_HEIGHT = 20;
const BRICK_GAP = 6;
const BRICK_TOP = 44;
const PADDLE_Y = HEIGHT - 34;
const SPEED = 3.6;

function createBricks() {
  const bricks = [];
  const brickWidth = (WIDTH - 32 - (COLS - 1) * BRICK_GAP) / COLS;
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      bricks.push({
        x: 16 + col * (brickWidth + BRICK_GAP),
        y: BRICK_TOP + row * (BRICK_HEIGHT + BRICK_GAP),
        width: brickWidth,
        height: BRICK_HEIGHT,
        alive: true,
        tone: row
      });
    }
  }
  return bricks;
}

export function createBreakoutGame(root) {
  root.innerHTML = `
    <section class="panel breakout-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">得分</span>
          <strong data-role="score">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">剩余</span>
          <strong data-role="bricks">40</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">待开始</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="start" type="button">开始</button>
        <button data-action="reset" type="button">重开</button>
      </div>

      <canvas class="breakout-canvas" data-role="canvas" width="540" height="360"></canvas>

      <div class="controls breakout-controls">
        <button data-move="left" type="button">◀ 左移</button>
        <button data-action="tap-start" type="button">发球</button>
        <button data-move="right" type="button">右移 ▶</button>
      </div>

      <p class="help">左右方向键 / A D 控板，空格发球；手机上直接在画布内拖动控板，松手即发球。</p>
    </section>
  `;

  const canvas = root.querySelector('[data-role="canvas"]');
  const scoreEl = root.querySelector('[data-role="score"]');
  const bricksEl = root.querySelector('[data-role="bricks"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const startButton = root.querySelector('[data-action="start"]');
  const resetButton = root.querySelector('[data-action="reset"]');
  const controlsEl = root.querySelector('.breakout-controls');
  const ctx = canvas?.getContext('2d');

  let paddleX = (WIDTH - PADDLE_WIDTH) / 2;
  let ballX = WIDTH / 2;
  let ballY = PADDLE_Y - BALL_SIZE - 2;
  let velocityX = SPEED;
  let velocityY = -SPEED;
  let score = 0;
  let bricks = createBricks();
  let running = false;
  let rafId = 0;
  let moveDir = 0;

  function syncStatus(text, pageStatus) {
    statusEl.textContent = text;
    document.body.dataset.status = pageStatus;
    scoreEl.textContent = String(score);
    bricksEl.textContent = String(bricks.filter((brick) => brick.alive).length);
  }

  function resetBall() {
    ballX = paddleX + PADDLE_WIDTH / 2 - BALL_SIZE / 2;
    ballY = PADDLE_Y - BALL_SIZE - 2;
    velocityX = SPEED * (Math.random() > 0.5 ? 1 : -1);
    velocityY = -SPEED;
  }

  function resetGame() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    paddleX = (WIDTH - PADDLE_WIDTH) / 2;
    score = 0;
    bricks = createBricks();
    resetBall();
    syncStatus('待开始', 'paused');
    draw();
  }

  function drawRoundedRect(x, y, width, height, radius) {
    if (!ctx) return;
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + width, y, x + width, y + height, radius);
    ctx.arcTo(x + width, y + height, x, y + height, radius);
    ctx.arcTo(x, y + height, x, y, radius);
    ctx.arcTo(x, y, x + width, y, radius);
    ctx.closePath();
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);

    const bg = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    bg.addColorStop(0, '#10283a');
    bg.addColorStop(1, '#08131f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    bricks.forEach((brick) => {
      if (!brick.alive) return;
      const tones = [
        ['#76d7ff', '#1f7dab'],
        ['#6df0c7', '#1d8a67'],
        ['#f8d66b', '#b47a1f'],
        ['#ff9f75', '#b6522a'],
        ['#e39bff', '#7b3fa2']
      ];
      const [top, bottom] = tones[brick.tone];
      const grad = ctx.createLinearGradient(brick.x, brick.y, brick.x, brick.y + brick.height);
      grad.addColorStop(0, top);
      grad.addColorStop(1, bottom);
      ctx.fillStyle = grad;
      drawRoundedRect(brick.x, brick.y, brick.width, brick.height, 8);
      ctx.fill();
    });

    const paddleGrad = ctx.createLinearGradient(paddleX, PADDLE_Y, paddleX, PADDLE_Y + PADDLE_HEIGHT);
    paddleGrad.addColorStop(0, '#dff7ff');
    paddleGrad.addColorStop(1, '#66b8d8');
    ctx.fillStyle = paddleGrad;
    drawRoundedRect(paddleX, PADDLE_Y, PADDLE_WIDTH, PADDLE_HEIGHT, 8);
    ctx.fill();

    const ballGrad = ctx.createRadialGradient(ballX + 4, ballY + 4, 2, ballX + 6, ballY + 6, BALL_SIZE / 2);
    ballGrad.addColorStop(0, '#ffffff');
    ballGrad.addColorStop(1, '#73ffd0');
    ctx.fillStyle = ballGrad;
    ctx.beginPath();
    ctx.arc(ballX + BALL_SIZE / 2, ballY + BALL_SIZE / 2, BALL_SIZE / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  function bounceFromPaddle() {
    const relative = (ballX + BALL_SIZE / 2 - paddleX) / PADDLE_WIDTH;
    velocityX = (relative - 0.5) * 7.5;
    velocityY = -Math.abs(velocityY);
  }

  function finish(label, pageStatus) {
    running = false;
    syncStatus(label, pageStatus);
  }

  function step() {
    paddleX = Math.max(8, Math.min(WIDTH - PADDLE_WIDTH - 8, paddleX + moveDir * 6));

    ballX += velocityX;
    ballY += velocityY;

    if (ballX <= 0 || ballX + BALL_SIZE >= WIDTH) {
      velocityX *= -1;
      ballX = Math.max(0, Math.min(WIDTH - BALL_SIZE, ballX));
    }
    if (ballY <= 0) {
      velocityY *= -1;
      ballY = 0;
    }

    if (
      ballY + BALL_SIZE >= PADDLE_Y &&
      ballY <= PADDLE_Y + PADDLE_HEIGHT &&
      ballX + BALL_SIZE >= paddleX &&
      ballX <= paddleX + PADDLE_WIDTH &&
      velocityY > 0
    ) {
      ballY = PADDLE_Y - BALL_SIZE;
      bounceFromPaddle();
    }

    for (const brick of bricks) {
      if (!brick.alive) continue;
      const hit =
        ballX + BALL_SIZE >= brick.x &&
        ballX <= brick.x + brick.width &&
        ballY + BALL_SIZE >= brick.y &&
        ballY <= brick.y + brick.height;
      if (hit) {
        brick.alive = false;
        velocityY *= -1;
        score += 10;
        break;
      }
    }

    if (bricks.every((brick) => !brick.alive)) {
      draw();
      finish('通关', 'gameover');
      return;
    }

    if (ballY > HEIGHT) {
      draw();
      finish('失败', 'gameover');
      return;
    }

    syncStatus('进行中', 'running');
    draw();
    rafId = requestAnimationFrame(step);
  }

  function startGame() {
    if (running) return;
    running = true;
    syncStatus('进行中', 'running');
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(step);
  }

  function onKeydown(event) {
    if (event.key === 'ArrowLeft' || event.key === 'a') moveDir = -1;
    if (event.key === 'ArrowRight' || event.key === 'd') moveDir = 1;
    if ((event.key === ' ' || event.key === 'Enter') && !running) {
      event.preventDefault();
      startGame();
    }
  }

  function onKeyup(event) {
    if ((event.key === 'ArrowLeft' || event.key === 'a') && moveDir < 0) moveDir = 0;
    if ((event.key === 'ArrowRight' || event.key === 'd') && moveDir > 0) moveDir = 0;
  }

  function onControlsClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const moveButton = target.closest('[data-move]');
    if (moveButton instanceof HTMLButtonElement) {
      const direction = moveButton.dataset.move;
      if (direction === 'left') paddleX = Math.max(8, paddleX - 28);
      if (direction === 'right') paddleX = Math.min(WIDTH - PADDLE_WIDTH - 8, paddleX + 28);
      if (!running) resetBall();
      draw();
      return;
    }
    const start = target.closest('[data-action="tap-start"]');
    if (start instanceof HTMLButtonElement) {
      startGame();
    }
  }

  // 触屏 / 鼠标直接在画布上拖动控板，松开发球
  function movePaddleTo(event) {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0) return;
    const x = (event.clientX - rect.left) * (WIDTH / rect.width);
    paddleX = Math.max(8, Math.min(WIDTH - PADDLE_WIDTH - 8, x - PADDLE_WIDTH / 2));
    if (!running) resetBall();
    draw();
  }

  function onCanvasPointerDown(event) {
    if (canvas?.setPointerCapture) {
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        /* 忽略 */
      }
    }
    movePaddleTo(event);
  }

  function onCanvasPointerUp() {
    if (!running) {
      startGame();
    }
  }

  canvas?.addEventListener('pointerdown', onCanvasPointerDown);
  canvas?.addEventListener('pointermove', (event) => {
    if (event.buttons > 0 || event.pointerType !== 'mouse') {
      movePaddleTo(event);
    }
  });
  canvas?.addEventListener('pointerup', onCanvasPointerUp);

  startButton?.addEventListener('click', startGame);
  resetButton?.addEventListener('click', resetGame);
  controlsEl?.addEventListener('click', onControlsClick);
  window.addEventListener('keydown', onKeydown);
  window.addEventListener('keyup', onKeyup);
  resetGame();

  return {
    destroy() {
      if (rafId) cancelAnimationFrame(rafId);
      canvas?.removeEventListener('pointerdown', onCanvasPointerDown);
      canvas?.removeEventListener('pointerup', onCanvasPointerUp);
      startButton?.removeEventListener('click', startGame);
      resetButton?.removeEventListener('click', resetGame);
      controlsEl?.removeEventListener('click', onControlsClick);
      window.removeEventListener('keydown', onKeydown);
      window.removeEventListener('keyup', onKeyup);
      root.innerHTML = '';
    },
    resize() {}
  };
}
