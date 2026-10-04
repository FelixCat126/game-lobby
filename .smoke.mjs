import { createState } from '/Users/Felix/workstudio/snake game/src/sanguosha/state.js';
import { runGame } from '/Users/Felix/workstudio/snake game/src/sanguosha/actions.js';
const N = 100; let wins = { lord:0, rebel:0, spy:0 }; let errs = 0;
for (let i = 0; i < N; i++) {
  const s = createState({ seed: 20261030 + i });
  s.players.forEach((p) => { p.isHuman = false; });
  try {
    const r = await runGame(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
    if (r?.winner) wins[r.winner]++; else errs++;
  } catch (e) { errs++; }
}
console.log(N, '局：', wins, 'errors=', errs);
