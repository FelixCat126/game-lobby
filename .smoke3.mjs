import { createState, applyGeneral } from '/Users/Felix/workstudio/snake game/src/sanguosha/state.js';
import { runGame } from '/Users/Felix/workstudio/snake game/src/sanguosha/actions.js';
const s = createState({ seed: 20261042 });
s.players.forEach((p) => { p.isHuman = false; });
try {
  await runGame(s, { log() {}, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async () => null });
} catch (e) {
  console.error(String(e.stack || e).split('\n').slice(0, 8).join('\n'));
}
