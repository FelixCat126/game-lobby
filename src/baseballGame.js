/**
 * 九人棒球（9 Innings 简化版）
 * - 两队轮流进攻 3 outs；总积分高者胜。
 * - 跑垒：打者击中 1 垒；打者击中 2 垒（双）；3 垒（三）；HR 跑全垒。
 * - 简化：每次投球随机生成 hit/single/double/triple/HR/ball/strike；
 *         3 球三振（K）算 1 out；4 坏球保送；
 *         hit 推进所有跑垒员 + 自己 + 跨过去的人得分；
 *         HR 清空所有垒包 + 1 分。
 */

const OUTS_TO_END_HALF = 3;
const INNINGS = 9;

function roll() {
  const r = Math.random();
  if (r < 0.05) return { kind: 'HR' };
  if (r < 0.15) return { kind: '3B' };
  if (r < 0.32) return { kind: '2B' };
  if (r < 0.62) return { kind: '1B' };
  if (r < 0.78) return { kind: 'ball' };
  return { kind: 'strike' };
}

function newHalfInning() {
  return { outs: 0, bases: [null, null, null], runs: 0, log: [] };
}

function startGame() {
  return {
    halfInnings: [newHalfInning()], // 18 个半局按需填充
    current: { idx: 0, side: 'away' },
    home: { score: 0, hits: 0 },
    away: { score: 0, hits: 0 },
    over: false
  };
}

function applyPitch(state) {
  const inning = state.halfInnings[state.current.idx];
  const { kind } = roll();
  switch (kind) {
    case 'HR':
      inning.runs += 1 + inning.bases.filter(Boolean).length;
      inning.bases = [null, null, null];
      state[state.current.side].hits += 1;
      inning.log.push('HR');
      break;
    case '3B':
      inning.runs += inning.bases[2] ? 1 : 0;
      inning.runs += inning.bases[1] ? 1 : 0;
      inning.runs += inning.bases[0] ? 1 : 0;
      inning.bases = [null, null, 'batter'];
      state[state.current.side].hits += 1;
      inning.log.push('3B');
      break;
    case '2B':
      // 推进所有跑垒员 2 垒
      const newBases2B = [null, null, null];
      const pushed2B = inning.bases.map((b, i) => {
        if (!b) return null;
        const next = i + 2;
        if (next >= 3) {
          inning.runs += 1;
          return null;
        }
        return { player: b, cameFrom: i };
      });
      pushed2B.forEach((b, i) => { if (b) newBases2B[i] = b.player; });
      // batter 到 2 垒
      newBases2B[1] = 'batter';
      inning.bases = newBases2B;
      state[state.current.side].hits += 1;
      inning.log.push('2B');
      break;
    case '1B':
      const newBases1B = [null, null, null];
      // 推进 1 垒
      inning.bases.forEach((b, i) => {
        if (!b) return;
        const next = i + 1;
        if (next >= 3) {
          inning.runs += 1;
        } else {
          newBases1B[next] = b;
        }
      });
      newBases1B[0] = 'batter';
      inning.bases = newBases1B;
      state[state.current.side].hits += 1;
      inning.log.push('1B');
      break;
    case 'ball':
      // 保送：打者上一垒，链式强制推进（满垒得 1 分）
      if (inning.bases[0] && inning.bases[1] && inning.bases[2]) {
        inning.runs += 1;
      } else if (inning.bases[0]) {
        if (inning.bases[1]) {
          // 一二垒有人：二垒→三垒（三垒回本垒）
          if (inning.bases[2]) inning.runs += 1;
          inning.bases[2] = inning.bases[1];
          inning.bases[1] = 'batter';
        } else {
          // 仅一垒有人：一垒→二垒
          inning.bases[1] = inning.bases[0];
          inning.bases[0] = 'batter';
        }
      } else {
        inning.bases[0] = 'batter';
      }
      inning.log.push('BB');
      break;
    case 'strike':
      inning.log.push('K');
      inning.outs += 1;
      break;
  }
  if (inning.outs >= OUTS_TO_END_HALF) {
    endHalfInning(state);
  }
}

function endHalfInning(state) {
  // 把当前半局得分计入对应队
  if (state.current.side === 'home') {
    state.home.score += state.halfInnings[state.current.idx].runs;
  } else {
    state.away.score += state.halfInnings[state.current.idx].runs;
  }
  // 下一半局：idx 为扁平半局索引（0=1上,1=1下,…,17=9下）
  const nextIdx = state.current.idx + 1;
  if (nextIdx >= INNINGS * 2) {
    state.over = true;
    return;
  }
  state.halfInnings[nextIdx] = newHalfInning();
  state.current = { idx: nextIdx, side: nextIdx % 2 === 0 ? 'away' : 'home' };
}

function rollMultiple(n) {
  const results = [];
  for (let i = 0; i < n; i += 1) results.push(roll());
  return results;
}

export function createBaseballGame(root) {
  root.innerHTML = `
    <section class="panel baseball-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">客队</span>
          <strong data-role="away">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">主队</span>
          <strong data-role="home">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">局数</span>
          <strong data-role="inning">1 上</strong>
        </div>
        <div class="stat-card">
          <span class="label">出局</span>
          <strong data-role="outs">0/3</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="auto" type="button">自动一局</button>
        <button data-action="auto-game" type="button">自动整场</button>
        <button data-action="pitch" type="button">投一球</button>
        <button data-action="restart" type="button">重新开始</button>
      </div>

      <div class="bs-field" data-role="field">
        <div class="bs-diamond"><span class="bs-2b" data-base="2">2</span><span class="bs-3b" data-base="3">3</span><span class="bs-hp" data-base="H">本</span><span class="bs-1b" data-base="1">1</span></div>
      </div>

      <div class="bs-inning-info">
        <div class="bs-runs" data-role="inning-runs"></div>
        <p class="help" data-role="message">投一球 = 一次随机投球；自动一局 = 跑完 3 出局。比赛 9 局，主场后攻，先到 9 局分数高者胜。</p>
      </div>
    </section>
  `;

  const awayEl = root.querySelector('[data-role="away"]');
  const homeEl = root.querySelector('[data-role="home"]');
  const inningEl = root.querySelector('[data-role="inning"]');
  const outsEl = root.querySelector('[data-role="outs"]');
  const fieldEl = root.querySelector('[data-role="field"]');
  const inningRunsEl = root.querySelector('[data-role="inning-runs"]');
  const messageEl = root.querySelector('[data-role="message"]');

  let state = startGame();

  function render() {
    awayEl.textContent = String(state.away.score);
    homeEl.textContent = String(state.home.score);
    const sideName = state.current.side === 'home' ? '下' : '上';
    inningEl.textContent = `${Math.floor(state.current.idx / 2) + 1} ${sideName}`;
    const inn = state.halfInnings[state.current.idx];
    outsEl.textContent = `${inn.outs}/3`;
    // 渲染跑垒员
    for (const base of ['1', '2', '3', 'H']) {
      const el = fieldEl.querySelector(`[data-base="${base}"]`);
      const idx = base === 'H' ? -1 : Number(base) - 1;
      el.classList.toggle('occupied', inn.bases[idx] != null);
    }
    if (state.over) {
      const winner = state.home.score > state.away.score ? '主队' : state.away.score > state.home.score ? '客队' : '平局';
      messageEl.textContent = `比赛结束！${winner}胜 (主${state.home.score} : 客${state.away.score})`;
    } else {
      messageEl.textContent = `${state.current.side === 'home' ? '主队' : '客队'} 第 ${state.current.idx + 1} ${sideName} 进攻中`;
    }
    inningRunsEl.innerHTML = state.halfInnings.map((inn, i) => {
      const side = i % 2 === 0 ? '上' : '下';
      return `<div class="bs-line">第 ${Math.floor(i / 2) + 1} ${side} 局：${inn.runs} 分 (${inn.hits || 0} 安)</div>`;
    }).join('');
  }

  function doPitch() {
    if (state.over) return;
    applyPitch(state);
    render();
  }

  function autoHalfInning() {
    if (state.over) return;
    let safety = 0;
    while (!state.over && state.halfInnings[state.current.idx].outs < 3 && safety < 50) {
      applyPitch(state);
      safety += 1;
    }
    render();
  }

  function autoGame() {
    if (state.over) return;
    let safety = 0;
    while (!state.over && safety < 200) {
      applyPitch(state);
      safety += 1;
    }
    render();
  }

  function onRestart() {
    state = startGame();
    render();
  }

  root.querySelector('[data-action="pitch"]').addEventListener('click', doPitch);
  root.querySelector('[data-action="auto"]').addEventListener('click', autoHalfInning);
  root.querySelector('[data-action="auto-game"]').addEventListener('click', autoGame);
  root.querySelector('[data-action="restart"]').addEventListener('click', onRestart);

  render();

  return {
    destroy() {
      root.querySelector('[data-action="pitch"]')?.removeEventListener('click', doPitch);
      root.querySelector('[data-action="auto"]')?.removeEventListener('click', autoHalfInning);
      root.querySelector('[data-action="auto-game"]')?.removeEventListener('click', autoGame);
      root.querySelector('[data-action="restart"]')?.removeEventListener('click', onRestart);
      root.innerHTML = '';
    },
    resize() {}
  };
}
