import { createState, applyGeneral } from '/Users/Felix/workstudio/snake game/src/sanguosha/state.js';
import { createCtx } from '/Users/Felix/workstudio/snake game/src/sanguosha/events.js';

const s = createState({ seed: 1 });
s.players.forEach((p) => { p.isHuman = false; });
applyGeneral(s, s.players[0], 'guanyu');
applyGeneral(s, s.players[1], 'zhuran');
s.players[1].hand = [s.drawPile.pop()];
const logs = [];
const ctx = createCtx(s, { log(t) { logs.push(t); }, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async (q) => {
  if (q.kind === 'choice' && q.tag === 'danshou') return 'yes';
  if (q.kind === 'cards') return [s.players[1].hand[0].id];
  return null;
} });
await ctx.dealDamage(s.players[0], s.players[1], 1, {});
console.log('logs:', logs.join(' | '));
