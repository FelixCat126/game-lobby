// 换一批不能换出别人待选 offer 里的武将（五人局双贾诩事故）
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createState, assignIdentities } from '../src/sanguosha/state.js';
import { createCtx } from '../src/sanguosha/events.js';
import { askHumanGeneral } from '../src/sanguosha/actions.js';
import { GENERALS } from '../src/sanguosha/generals.js';

test('换一批：新批与所有待选 offer + 当前批零重叠（不出现双将）', async () => {
  const s = createState({ seed: 42, playerCount: 5 });
  s.players.forEach((p) => { p.isHuman = false; });
  assignIdentities(s);
  // 我是主公（换 5 张）
  const oldLord = s.players.find((p) => p.identity === 'lord');
  oldLord.identity = 'rebel';
  s.players[0].identity = 'lord';
  s.players[0].identityRevealed = true;
  s.players[0].isHuman = true;

  s.redealLeft = 5; // runGame 的 setup 会设 Infinity，直接调 askHumanGeneral 需自带
  const allIds = GENERALS.map((g) => g.id);
  const N = allIds.length;
  // 构造极端局面：别人的待选 offer + 我的当前批占掉 N-5 张，只剩 5 张可换
  const current = allIds.slice(N - 8, N - 5); // 我手上这批（3 张）
  const offers = new Map();
  const rest = allIds.slice(0, N - 8);
  offers.set(1, rest.slice(0, 3));
  offers.set(2, rest.slice(3, 6));
  offers.set(3, rest.slice(6, 9));
  offers.set(4, rest.slice(9, 12));

  let asks = 0;
  const ctx = createCtx(s, {
    log() {}, onState() {}, wait: async () => {}, isAborted: () => false,
    askHuman: async (q) => {
      if (q.kind === 'general') {
        asks++;
        if (asks === 1) return { redeal: true };
        return { general: q.options[0] };
      }
      return null;
    }
  });
  const picked = await askHumanGeneral(ctx, s.players[0], current, offers);
  // 关键断言：换出来的武将绝不在别人的待选 offer 里，也不是我刚换掉的那批
  const excluded = new Set([...rest.slice(0, 12), ...current]);
  assert.ok(!excluded.has(picked), `换一批换到了别人待选/刚换掉的武将：${picked}`);
  assert.ok(allIds.includes(picked), '换出的是合法武将');
});
