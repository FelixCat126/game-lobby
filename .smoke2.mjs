import { createState } from '/Users/Felix/workstudio/snake game/src/sanguosha/state.js';
import { runGame } from '/Users/Felix/workstudio/snake game/src/sanguosha/actions.js';
const samples = [];
for (let i = 0; i < 100; i++) {
  const s = createState({ seed: 20261030 + i });
  s.players.forEach((p) => { p.isHuman = false; });
  try {
    await runGame(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
  } catch (e) {
    if (samples.length < 3) samples.push(`seed ${20261030 + i}: ${String(e).slice(0, 200)}`);
  }
}
console.log(samples.join('\n---\n'));
