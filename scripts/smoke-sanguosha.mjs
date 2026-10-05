// 百局自跑冒烟：全 AI 身份局，检测异常/超时/胜负分布
// 用法：node scripts/smoke-sanguosha.mjs [局数] [人数=8|5]
import { createState } from '../src/sanguosha/state.js';
import { runGame } from '../src/sanguosha/actions.js';

const N = Number(process.argv[2] || 100);
const PLAYER_COUNT = Number(process.argv[3] || 8);
const winners = { lord: 0, rebel: 0, spy: 0, timeout: 0, unknown: 0 };
const errors = [];
let totalTurns = 0;
let totalLogs = 0;

for (let i = 0; i < N; i++) {
  const s = createState({ seed: 1000 + i, playerCount: PLAYER_COUNT });
  s.players.forEach((p) => { p.isHuman = false; }); // 全 AI：不触发人类选将/明置
  let logCount = 0;
  let askedHuman = false;
  const io = {
    log() { logCount++; },
    onState() {},
    wait: async () => {},
    isAborted: () => false,
    askHuman: async () => { askedHuman = true; return null; }
  };
  try {
    const r = await runGame(s, io);
    const w = r?.winner || 'unknown';
    winners[w] = (winners[w] || 0) + 1;
    if (askedHuman) errors.push(`game ${i}: 全 AI 局却询问了人类`);
    if (w === 'timeout') {
      errors.push(`game ${i}: 回合数超限（turnCount=${s.turnCount}）`);
    }
    // 合法性抽查：仅校验非 gameOver 态（GAME_OVER 抛出会中断濒死结算，
    // 遗留 hp≤0 存活的快照属正常，胜负已由死亡方定出）
    if (s.phase !== 'gameOver') {
      for (const p of s.players) {
        if (p.alive && p.hp <= 0) errors.push(`game ${i}: ${p.general} 体力 ${p.hp} 却存活`);
      }
    }
    for (const p of s.players) {
      if (!p.alive && p.identity && !p.identityRevealed) {
        errors.push(`game ${i}: ${p.general} 阵亡但身份未明置`);
      }
    }
    if (w !== 'timeout') {
      if (!w) errors.push(`game ${i}: 无胜者`);
      else {
        // 独立重算胜负，与引擎 winner 对账
        const lord = s.players.find((p) => p.identity === 'lord');
        const evilAlive = s.players.filter((p) => p.alive && (p.identity === 'rebel' || p.identity === 'spy'));
        let expect;
        if (!lord.alive) {
          expect = (s.players.filter((p) => p.alive).length === 1 && s.players.find((p) => p.alive).identity === 'spy') ? 'spy' : 'rebel';
        } else if (evilAlive.length === 0) {
          expect = 'lord';
        }
        if (expect && expect !== w) errors.push(`game ${i}: 胜负对账不符 engine=${w} recount=${expect}`);
      }
    }
    totalTurns += s.turnCount || 0;
    totalLogs += logCount;
  } catch (e) {
    errors.push(`game ${i}: 异常 ${e?.message || e}`);
  }
}

console.log(`跑完 ${N} 局`);
console.log('胜负分布:', JSON.stringify(winners));
console.log(`平均回合 ${(totalTurns / N).toFixed(1)}，平均日志 ${(totalLogs / N).toFixed(0)} 条`);
if (errors.length) {
  console.log(`发现 ${errors.length} 个问题：`);
  for (const e of errors.slice(0, 30)) console.log(' -', e);
  process.exit(1);
} else {
  console.log('无异常');
}
