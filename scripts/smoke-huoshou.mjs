// 祸首专项冒烟：每局必带孟获，且孟获轮换四种身份，验证祸首来源替代在实战中的稳定性
import { createState, applyGeneral, assignIdentities } from '../src/sanguosha/state.js';
import { GENERALS } from '../src/sanguosha/generals.js';
import { shuffle } from '../src/sanguosha/cards.js';
import { createCtx, GAME_OVER, gainHuashen, setHuashenActive } from '../src/sanguosha/events.js';
import { runTurns } from '../src/sanguosha/actions.js';

const PER_IDENTITY = Number(process.argv[2] || 10); // 每种身份局数（默认 10 → 共 40 局）
const IDENTITIES = ['lord', 'loyal', 'rebel', 'spy'];

const stats = { errors: [], timeouts: [], byIdentity: {}, substitutionGames: 0, totalTurns: 0 };

function checkConservation(s, where) {
  const cards = [...s.drawPile, ...s.discardPile, ...s.inPlay, ...s.players.flatMap((p) => [
    ...p.hand, ...p.judgement, ...Object.values(p.equips).filter(Boolean),
    ...['fields', 'quan', 'chun', 'ni', 'buquPile'].flatMap((k) => p[k] || [])
  ])];
  const ids = cards.map((c) => c?.id);
  const unique = new Set(ids);
  if (ids.length !== s.cardMap.size || unique.size !== s.cardMap.size || ids.some((id) => !s.cardMap.has(id))) {
    throw Error(`牌数守恒失败 @${where}: 实体${ids.length} 唯一${unique.size} 应有${s.cardMap.size}`);
  }
}

let seed = 880000;
for (const targetId of IDENTITIES) {
  const bucket = stats.byIdentity[targetId] = { games: 0, wins: 0, timeouts: 0, errors: 0 };
  for (let i = 0; i < PER_IDENTITY; i++) {
    seed += 1;
    const s = createState({ seed });
    assignIdentities(s);
    // 阵容：随机 7 将 + 孟获；孟获坐到目标身份的座位上
    const pool = shuffle(GENERALS.filter((g) => g.id !== 'menghuo').map((g) => g.id), s.rng).slice(0, 7);
    const targetSeat = s.players.find((p) => p.identity === targetId).seat;
    const roster = pool.slice();
    roster.splice(targetSeat === 0 ? 0 : targetSeat, 0, 'menghuo');
    s.phase = 'running';
    s.players.forEach((p, idx) => { p.isHuman = false; applyGeneral(s, p, roster[idx]); });
    const meHuo = s.players[targetSeat];
    if (meHuo.general !== 'menghuo') {
      // splice 位置与座位对齐失败时兜底：直接交换座位上的武将
      const holder = s.players.find((p) => p.general === 'menghuo');
      const a = { general: meHuo.general, generalName: meHuo.generalName, faction: meHuo.faction, gender: meHuo.gender, maxHp: meHuo.maxHp, hp: meHuo.hp };
      applyGeneral(s, meHuo, 'menghuo');
      applyGeneral(s, holder, a.general);
    }
    let hadSubstitution = false;
    const logs = [];
    const ctx = createCtx(s, {
      log(t) { logs.push(t); if (t.includes('代替成为')) hadSubstitution = true; },
      onState() {}, wait: async () => {}, isAborted: () => false, askHuman: async () => null
    });
    try {
      for (const p of s.players) {
        if (p.general === 'zuoci') { gainHuashen(ctx, p, 3); setHuashenActive(ctx, p, p.huashenPool[0]); }
        ctx.draw(p, 4, { silent: true });
      }
      try { await runTurns(ctx); } catch (e) { if (e !== GAME_OVER) throw e; }
      checkConservation(s, `seed${seed}`);
      if (s.winner === 'timeout') {
        bucket.timeouts++;
        stats.timeouts.push({ seed, identity: targetId });
      } else {
        bucket.games++;
        stats.totalTurns += s.turnCount;
        // 孟获阵营胜：lord→主忠胜；loyal→主忠胜；rebel→反贼胜；spy→内奸胜
        const huoWin = (targetId === 'lord' || targetId === 'loyal') ? s.winner === 'lord'
          : targetId === 'rebel' ? s.winner === 'rebel' : s.winner === 'spy';
        if (huoWin) bucket.wins++;
      }
      if (hadSubstitution) stats.substitutionGames++;
    } catch (e) {
      bucket.errors++;
      stats.errors.push({ seed, identity: targetId, error: e?.stack || String(e) });
    }
  }
}

console.log(`跑完 ${IDENTITIES.length * PER_IDENTITY} 局（每种身份 ${PER_IDENTITY} 局，孟获必在场）`);
for (const id of IDENTITIES) {
  const b = stats.byIdentity[id];
  console.log(`  孟获·${id}: 正常收官 ${b.games} 局，孟获方胜 ${b.wins} 局，超时 ${b.timeouts}，异常 ${b.errors}`);
}
console.log(`触发祸首来源替代的局数: ${stats.substitutionGames}`);
console.log(`平均回合: ${(stats.totalTurns / Math.max(1, IDENTITIES.reduce((n, id) => n + stats.byIdentity[id].games, 0))).toFixed(1)}`);
if (stats.timeouts.length) console.log('超时:', JSON.stringify(stats.timeouts));
if (stats.errors.length) {
  console.log(`异常 ${stats.errors.length} 起:`);
  for (const e of stats.errors.slice(0, 5)) console.log(' -', e.seed, e.identity, e.error?.split('\n')[0]);
  process.exit(1);
}
if (stats.timeouts.length) process.exit(1);
console.log('全部通过');
