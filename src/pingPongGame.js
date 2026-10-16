/**
 * 乒乓球（Pong）— 经典 2D 电子游戏
 * - 左侧玩家（可上/下移动）vs 右侧 AI
 * - 球拍 80×10，球场 600×400，球 14×14
 * - 球拍击球角度基于击球点位置；AI 难度随球速递增
 * - 先到 7 分胜
 */

const W = 600;
const H = 400;
const PADDLE_W = 10;
const PADDLE_H = 80;
const BALL_SIZE = 14;
const PADDLE_SPEED = 8;
const WIN_SCORE = 7;
const AI_BASE_REACT = 0.78; // AI 命中率
const ACCEL = 1.04; // 每回合球速

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function createPingPongGame(root) {
  root.innerHTML = `
    <section class="panel pong-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">你（蓝）</span>
          <strong data-role="player-score">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">电脑（红）</span>
          <strong data-role="ai-score">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">局速</span>
          <strong data-role="speed">1.00x</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">待开始</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="start" type="button">开始 / 重新开始</button>
        <button data-action="pause" type="button">暂停</button>
      </div>

      <div class="pong-stage">
        <canvas class="pong-canvas" data-role="canvas" width="${W}" height="${H}"></canvas>
      </div>

      <p class="help" data-role="message">鼠标在球拍区上下移动控制左侧球拍。先得 ${WIN_SCORE} 分胜出。球速随回合递增。</p>
    </section>
  `;

  const playerScoreEl = root.querySelector('[data-role="player-score"]');
  const aiScoreEl = root.querySelector('[data-role="ai-score"]');
  const speedEl = root.querySelector('[data-role="speed"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const canvas = root.querySelector('[data-role="canvas"]');
  const ctx = canvas.getContext('2d');
  const messageEl = root.querySelector('[data-role="message"]');
  const startButton = root.querySelector('[data-action="start"]');
  const pauseButton = root.querySelector('[data-action="pause"]');

  let playerY = H / 2 - PADDLE_H / 2;
  let aiY = H / 2 - PADDLE_H / 2;
  let ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, speed: 5 };
  let playerScore = 0;
  let aiScore = 0;
  let hitCount = 0;
  let phase = 'idle'; // idle | playing | paused | over
  let mouseInside = false;
  let rafId = 0;
  let lastFrame = 0;
  let serving = true; // 发球准备

  function reset() {
    ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, speed: 5 };
    serving = true;
  }

  function serveBall(toRight) {
    const angle = (Math.random() * 0.4 - 0.2) * Math.PI; // ±36°
    const dir = toRight ? 1 : -1;
    ball.vx = dir * ball.speed * Math.cos(angle);
    ball.vy = ball.speed * Math.sin(angle);
    ball.x = toRight ? 60 : W - 60;
    ball.y = H / 2;
    serving = false;
  }

  function start() {
    playerScore = 0;
    aiScore = 0;
    hitCount = 0;
    ball.speed = 5;
    phase = 'playing';
    reset();
    serveBall(Math.random() < 0.5);
    render();
    cancelAnimationFrame(rafId);
    lastFrame = performance.now();
    rafId = requestAnimationFrame(loop);
    messageEl.textContent = '开始！';
  }

  function loop(now) {
    if (phase === 'playing') {
      const dt = (now - lastFrame) / 1000 * 60; // 60 帧基准
      lastFrame = now;
      step(Math.min(dt, 2));
      draw();
    }
    rafId = requestAnimationFrame(loop);
  }

  function step(dt) {
    if (serving) return;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (ball.y < 0) {
      ball.y = 0;
      ball.vy = -ball.vy;
    } else if (ball.y + BALL_SIZE > H) {
      ball.y = H - BALL_SIZE;
      ball.vy = -ball.vy;
    }
    // 左球拍
    if (ball.x <= 20 + PADDLE_W && ball.x + BALL_SIZE >= 20) {
      if (ball.y + BALL_SIZE >= playerY && ball.y <= playerY + PADDLE_H) {
        const offset = (ball.y + BALL_SIZE / 2 - playerY - PADDLE_H / 2) / (PADDLE_H / 2);
        const angle = offset * (Math.PI / 3.5);
        ball.speed *= ACCEL;
        ball.vx = ball.speed * Math.cos(angle);
        ball.vy = ball.speed * Math.sin(angle);
        if (ball.vx < 0) ball.vx = -ball.vx;
        ball.x = 20 + PADDLE_W + 0.1;
        hitCount += 1;
      }
    }
    // 右球拍
    if (ball.x + BALL_SIZE >= W - 20 - PADDLE_W && ball.x <= W - 20) {
      if (ball.y + BALL_SIZE >= aiY && ball.y <= aiY + PADDLE_H) {
        const offset = (ball.y + BALL_SIZE / 2 - aiY - PADDLE_H / 2) / (PADDLE_H / 2);
        const angle = offset * (Math.PI / 3.5);
        ball.speed *= ACCEL;
        ball.vx = -ball.speed * Math.cos(angle);
        ball.vy = ball.speed * Math.sin(angle);
        if (ball.vx > 0) ball.vx = -ball.vx;
        ball.x = W - 20 - PADDLE_W - BALL_SIZE - 0.1;
      }
    }
    // AI 跟踪
    const aiTarget = ball.y - PADDLE_H / 2;
    const reaction = AI_BASE_REACT + (hitCount > 12 ? -0.1 : 0);
    const aiTargetAdjusted = aiY + (aiTarget - aiY) * reaction;
    aiY = clamp(aiTargetAdjusted + (Math.random() - 0.5) * 12, 0, H - PADDLE_H);
    // 出界
    if (ball.x + BALL_SIZE < 0) {
      aiScore += 1;
      ball.speed = 5 + hitCount * 0.15;
      if (aiScore >= WIN_SCORE) {
        phase = 'over';
        reset();
        return;
      }
      reset();
      serveBall(false);
    } else if (ball.x > W) {
      playerScore += 1;
      ball.speed = 5 + hitCount * 0.15;
      if (playerScore >= WIN_SCORE) {
        phase = 'over';
        reset();
        return;
      }
      reset();
      serveBall(true);
    }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    // 中线
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    for (let y = 8; y < H; y += 24) {
      ctx.fillRect(W / 2 - 2, y, 4, 14);
    }
    // 河
    ctx.fillStyle = 'rgba(74, 168, 255, 0.12)';
    ctx.fillRect(0, H * 0.4, W, H * 0.2);
    // 球拍
    ctx.fillStyle = '#4aa8ff';
    ctx.fillRect(20, playerY, PADDLE_W, PADDLE_H);
    ctx.fillStyle = '#ff8a6b';
    ctx.fillRect(W - 20 - PADDLE_W, aiY, PADDLE_W, PADDLE_H);
    // 球
    if (!serving) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ball.x + BALL_SIZE / 2, ball.y + BALL_SIZE / 2, BALL_SIZE / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('点击「开始 / 重新开始」', W / 2, H / 2 - 10);
    }
    // 比分
    ctx.font = '32px sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.textAlign = 'center';
    ctx.fillText(String(playerScore), W * 0.25, 50);
    ctx.fillText(String(aiScore), W * 0.75, 50);
  }

  function render() {
    playerScoreEl.textContent = String(playerScore);
    aiScoreEl.textContent = String(aiScore);
    speedEl.textContent = `${(ball.speed / 5).toFixed(2)}x`;
    if (phase === 'over') {
      statusEl.textContent = aiScore > playerScore ? '电脑获胜' : '你赢了！';
      document.body.dataset.status = 'gameover';
    } else if (phase === 'paused') {
      statusEl.textContent = '暂停';
      document.body.dataset.status = 'paused';
    } else if (phase === 'playing') {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    } else {
      statusEl.textContent = '待开始';
      document.body.dataset.status = 'paused';
    }
    draw();
  }

  function onMouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleY = H / rect.height;
    const y = (event.clientY - rect.top) * scaleY;
    if (y >= 0 && y <= H) {
      mouseInside = true;
      playerY = clamp(y - PADDLE_H / 2, 0, H - PADDLE_H);
    }
  }

  function onMouseLeave() {
    mouseInside = false;
  }

  function onTouchMove(event) {
    if (event.touches.length > 0) {
      const rect = canvas.getBoundingClientRect();
      const y = event.touches[0].clientY - rect.top;
      const scaleY = H / rect.height;
      playerY = clamp(y * scaleY - PADDLE_H / 2, 0, H - PADDLE_H);
    }
  }

  function onStart() {
    start();
  }

  function onPause() {
    if (phase === 'playing') {
      phase = 'paused';
      render();
    } else if (phase === 'paused') {
      phase = 'playing';
      lastFrame = performance.now();
      render();
    }
  }

  startButton.addEventListener('click', onStart);
  pauseButton.addEventListener('click', onPause);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mouseleave', onMouseLeave);
  canvas.addEventListener('touchmove', onTouchMove, { passive: true });
  render();

  return {
    destroy() {
      cancelAnimationFrame(rafId);
      startButton.removeEventListener('click', onStart);
      pauseButton.removeEventListener('click', onPause);
      canvas.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('mouseleave', onMouseLeave);
      canvas.removeEventListener('touchmove', onTouchMove);
      root.innerHTML = '';
    },
    resize() {
      draw();
    }
  };
}
