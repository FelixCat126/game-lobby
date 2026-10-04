import { createState, applyGeneral } from '/Users/Felix/workstudio/snake game/src/sanguosha/state.js';
import { createCtx } from '/Users/Felix/workstudio/snake game/src/sanguosha/events.js';
import { runTurn } from '/Users/Felix/workstudio/snake game/src/sanguosha/actions.js';

const s = createState({ seed: 20261020 });
s.players.forEach((p) => { p.isHuman = false; });
const me = s.players[0];
me.isHuman = true; me.identity = 'lord';
if (me.identity === 'lord') { me.maxHp += 1; me.hp += 1; }
applyGeneral(s, me, 'manchong');
if (me.identity === 'lord') { me.maxHp += 1; me.hp = Math.min(me.hp, me.maxHp); }
const OTHERS = ['lvbu', 'diaochan', 'zhangfei', 'caocao', 'ganning', 'guojia', 'guanyu'];
OTHERS.forEach((gid, idx) => { applyGeneral(s, s.players[idx + 1], gid); });
for (let i = OTHERS.length + 1; i < s.players.length; i++) applyGeneral(s, s.players[i], 'guanyu');
s.players.slice(1).forEach((p) => { p.identity = 'loyal'; });
s.phase = 'running';
for (const p of s.players) p.hand = [];
for (let i = 0; i < 2; i++) { const idx = s.drawPile.findIndex((c) => c.sub === 'shan'); s.drawPile.push(...s.drawPile.splice(idx, 1)); }
const tao = s.drawPile.splice(s.drawPile.findIndex((c) => c.sub === 'tao'), 1)[0];
me.hand = [tao];
const logs = [];
let plays = 0;
const ctx = createCtx(s, {
  log(t) { logs.push(t); }, onState() {}, wait: async () => {}, isAborted() {}, askHuman: async (q) => {
    console.error('ASK kind=', q.kind, 'tag=', q.tag, 'opts=', q.options?.length);
    if (q.kind === 'choice' && q.tag === 'junxing-respond') { console.error('returning lose'); return 'lose'; }
    if (q.kind !== 'play') return null;
    plays++;
    if (plays === 1) return { type: 'skill', skill: 'junxing', cardIds: [tao.id], targets: [1] };
    return { type: 'end' };
  }
});
console.error('me hp=', me.hp, '吕布hp=', s.players[1].hp);
await runTurn(ctx, me);
console.error('--- 吕布hp after:', s.players[1].hp);
console.error(logs.join('\n'));
