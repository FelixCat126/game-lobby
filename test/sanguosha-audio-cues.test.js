import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAudioCues } from '../src/sanguosha/audio-cues.js';
import { createState, applyGeneral } from '../src/sanguosha/state.js';
import { createCtx, judge, requireResponse, dealDamage } from '../src/sanguosha/events.js';
import { resolveUse, resolveShaAt } from '../src/sanguosha/actions.js';

function fixture({ general = 'guanyu', answer } = {}) {
  const s = createState({ seed: 71007 });
  s.phase = 'running';
  s.activePhase = 'play';
  s.turnSeat = 0;
  s.players.forEach((p, i) => {
    p.isHuman = true;
    p.identity = i === 7 ? 'lord' : i === 6 ? 'spy' : 'rebel';
    applyGeneral(s, p, i === 1 ? general : 'guanyu');
  });
  const sounds = [], events = [];
  const cues = createAudioCues(key => sounds.push(key));
  const ctx = createCtx(s, {
    wait: async () => {},
    onAction: event => { events.push(event); cues.action(event); },
    askHuman: async q => answer ? answer(q) : q.kind === 'respond' ? q.options[0] : null
  });
  function grab(sub, suit) {
    const index = s.drawPile.findIndex(c => c.sub === sub && (!suit || c.suit === suit));
    assert.ok(index >= 0, `fixture missing ${sub} ${suit || ''}`);
    return s.drawPile.splice(index, 1)[0];
  }
  return { s, p: s.players[0], t: s.players[1], ctx, sounds, events, cues, grab };
}

test('实体闪响应杀只响一次，后续 dodge 动画不重复', async () => {
  const f = fixture();
  f.t.hand.push(f.grab('shan'));
  await resolveShaAt(f.ctx, f.p, f.grab('sha'), f.t, 0);
  assert.deepEqual(f.sounds, ['slash', 'dodge']);
  assert.equal(f.events.filter(e => e.type === 'dodge').length, 1);
});

test('万箭齐发没有 dodge 动画时，出闪事件仍然有闪音效', async () => {
  const f = fixture();
  const card = f.grab('wanjian');
  f.p.hand.push(card);
  f.t.hand.push(f.grab('shan'));
  await resolveUse(f.ctx, f.p, { cardIds: [card.id], targets: [] });
  assert.deepEqual(f.sounds, ['trick', 'dodge', ...Array(6).fill('damage')]);
  assert.equal(f.events.filter(e => e.type === 'dodge').length, 0);
});

test('龙胆把实体杀当闪响应，按有效牌名播放闪', async () => {
  const f = fixture({ general: 'zhaoyun' });
  f.t.hand.push(f.grab('sha'));
  await requireResponse(f.ctx, f.t, 'shan');
  assert.equal(f.events[0].cardSub, 'sha');
  assert.equal(f.events[0].cardName, '闪');
  assert.deepEqual(f.sounds, ['dodge']);
});

test('龙胆把实体闪当杀响应，按有效牌名播放杀', async () => {
  const f = fixture({ general: 'zhaoyun' });
  f.t.hand.push(f.grab('shan'));
  await requireResponse(f.ctx, f.t, 'sha');
  assert.equal(f.events[0].cardSub, 'shan');
  assert.equal(f.events[0].cardName, '杀');
  assert.deepEqual(f.sounds, ['slash']);
});

test('护驾由其他魏将打出闪，曹操闪避动画不重复播音', async () => {
  const f = fixture({ general: 'caocao' });
  f.t.identity = 'lord';
  f.s.players[7].identity = 'rebel';
  const provider = f.s.players[2];
  applyGeneral(f.s, provider, 'xuchu');
  provider.hand.push(f.grab('shan'));
  await resolveShaAt(f.ctx, f.p, f.grab('sha'), f.t, 0);
  const response = f.events.find(e => e.type === 'use' && e.response);
  assert.equal(response.sourceSeat, provider.seat);
  assert.equal(response.responseForSeat, f.t.seat);
  assert.deepEqual(f.sounds, ['slash', 'dodge']);
  assert.equal(f.events.filter(e => e.type === 'dodge').length, 1);
});

test('丈八双实体牌响应杀只播一次，两次独立响应各有声音', async () => {
  let f;
  f = fixture({ answer: q => q.kind === 'respond'
    ? { ...q.options.find(o => o.special === 'zhangba'), cardIds: f.t.hand.slice(0, 2).map(c => c.id) }
    : null });
  f.t.equips.weapon = f.grab('zhangba');
  f.t.hand.push(...Array.from({ length: 4 }, () => f.grab('shan')));
  for (let i = 0; i < 2; i++) await requireResponse(f.ctx, f.t, 'sha');
  assert.equal(f.t.hand.length, 0);
  assert.equal(f.events.length, 4);
  assert.ok(f.events.every(e => e.responseId && e.cards.length === 1));
  assert.equal(f.events[0].responseId, f.events[1].responseId);
  assert.equal(f.events[2].responseId, f.events[3].responseId);
  assert.notEqual(f.events[0].responseId, f.events[2].responseId);
  assert.ok(f.events.every(e => e.presentationId === undefined));
  assert.deepEqual(f.sounds, ['slash', 'slash']);
});

test('激将由蜀将用丈八双牌代打，仍然只有一次杀音效', async () => {
  let provider;
  const f = fixture({ general: 'liubei', answer: q => {
    if (q.kind !== 'respond') return null;
    if (q.seat === 1) return q.options.find(o => o.special === 'jijiang');
    return { ...q.options.find(o => o.special === 'zhangba'), cardIds: provider.hand.map(c => c.id) };
  } });
  f.t.identity = 'lord';
  f.s.players[7].identity = 'rebel';
  provider = f.s.players[2];
  provider.equips.weapon = f.grab('zhangba');
  provider.hand.push(f.grab('shan'), f.grab('shan'));
  await requireResponse(f.ctx, f.t, 'sha');
  assert.equal(f.events.length, 2);
  assert.ok(f.events.every(e => e.sourceSeat === provider.seat && e.responseForSeat === f.t.seat));
  assert.equal(f.events[0].responseId, f.events[1].responseId);
  assert.deepEqual(f.sounds, ['slash']);
});

test('护驾连续响应无双所需的两张闪各响一次，闪避动画不产生第三声', async () => {
  const f = fixture({ general: 'caocao' });
  f.t.identity = 'lord';
  f.s.players[7].identity = 'rebel';
  applyGeneral(f.s, f.p, 'lvbu');
  const provider = f.s.players[2];
  applyGeneral(f.s, provider, 'xuchu');
  provider.hand.push(f.grab('shan'), f.grab('shan'));
  await resolveShaAt(f.ctx, f.p, f.grab('sha'), f.t, 0);
  const responses = f.events.filter(e => e.type === 'use' && e.response);
  assert.equal(responses.length, 2);
  assert.notEqual(responses[0].responseId, responses[1].responseId);
  assert.ok(responses.every(e => e.sourceSeat === provider.seat && e.responseForSeat === f.t.seat));
  assert.deepEqual(f.sounds, ['slash', 'dodge', 'dodge']);
  assert.equal(f.events.filter(e => e.type === 'dodge').length, 1);
});

test('八卦无实体闪：判定前后只响一次，成功闪避仍然有声音', async () => {
  const f = fixture();
  f.t.equips.armor = f.grab('bagua');
  f.s.drawPile.push(f.grab('tao', '♥'));
  await resolveShaAt(f.ctx, f.p, f.grab('sha'), f.t, 0);
  assert.deepEqual(f.sounds, ['slash', 'judge', 'dodge']);
  assert.equal(f.events.filter(e => e.type === 'judge').length, 2);
  assert.equal(f.events.filter(e => e.type === 'use' && e.response).length, 0);
});

test('前一张实体闪不会吞掉下一张杀的八卦闪避音', async () => {
  const f = fixture();
  f.t.hand.push(f.grab('shan'));
  await resolveShaAt(f.ctx, f.p, f.grab('sha'), f.t, 0);
  f.t.equips.armor = f.grab('bagua');
  f.s.drawPile.push(f.grab('tao', '♥'));
  await resolveShaAt(f.ctx, f.p, f.grab('sha'), f.t, 0);
  assert.deepEqual(f.sounds, ['slash', 'dodge', 'slash', 'judge', 'dodge']);
});

test('两次独立判定各响一次，而不是根据卡牌类型去重', async () => {
  const f = fixture();
  await judge(f.ctx, f.t, '首次判定');
  await judge(f.ctx, f.t, '再次判定');
  assert.equal(f.events.length, 4);
  assert.deepEqual(f.sounds, ['judge', 'judge']);
});

test('桃只在实际回复体力时响，不把基本牌误播为锦囊', async () => {
  const f = fixture();
  const card = f.grab('tao');
  f.p.hp -= 1;
  f.p.hand.push(card);
  await resolveUse(f.ctx, f.p, { cardIds: [card.id], targets: [] });
  assert.deepEqual(f.events.map(e => e.type), ['use', 'heal']);
  assert.deepEqual(f.sounds, ['heal']);
});

test('五谷丰登的用牌和展示事件只产生一次锦囊音效', async () => {
  const f = fixture();
  const card = f.grab('wugu');
  f.p.hand.push(card);
  await resolveUse(f.ctx, f.p, { cardIds: [card.id], targets: [] });
  const types = f.events.map(e => e.type);
  assert.deepEqual([types[0], types[1], types.at(-1)], ['use', 'wugu-show', 'wugu-end'], '五谷事件：出牌→亮牌→（逐人选取）→结束');
  assert.ok(types.slice(2, -1).every(t => t === 'wugu-pick'), '中间全是逐人选取');
  assert.deepEqual(f.sounds, ['trick']);
  assert.ok(f.s.players.every(p => p.hand.length === 1));
});

test('装备和延时锦囊各播放对应音效', async () => {
  const f = fixture();
  for (const [sub, targets] of [['qinggang', []], ['lebusishu', [1]]]) {
    const card = f.grab(sub);
    f.p.hand.push(card);
    await resolveUse(f.ctx, f.p, { cardIds: [card.id], targets });
  }
  assert.deepEqual(f.sounds, ['equip', 'trick']);
});

test('出牌阶段喝酒播放专用音效，保留醉酒状态且不误播治疗', async () => {
  const f = fixture();
  const card = f.grab('jiu');
  f.p.hp -= 1;
  const hp = f.p.hp;
  f.p.hand.push(card);
  await resolveUse(f.ctx, f.p, { cardIds: [card.id], targets: [] });
  assert.equal(f.p.turnFlags.jiuUsed, true);
  assert.equal(f.p.turnFlags.drunk, true);
  assert.equal(f.p.hp, hp);
  assert.deepEqual(f.events.map(e => e.type), ['use']);
  assert.deepEqual(f.sounds, ['drink']);
});

test('伤害后濒死不再重播受击，阵亡只播一次', async () => {
  const f = fixture();
  f.t.hp = 1;
  await dealDamage(f.ctx, f.p, f.t, 1, { card: f.grab('sha') });
  assert.deepEqual(f.events.map(e => e.type), ['damage', 'dying', 'death']);
  assert.deepEqual(f.sounds, ['damage', 'death']);
  f.cues.action(f.events.at(-1));
  assert.deepEqual(f.sounds, ['damage', 'death']);
});

test('闪电命中用雷声，技能和亮明分别用通用锦囊与判定音', async () => {
  const f = fixture();
  await dealDamage(f.ctx, null, f.t, 1, { card: f.grab('shandian'), nature: 'thunder' });
  f.cues.action({ type: 'skill' });
  f.cues.action({ type: 'reveal' });
  assert.deepEqual(f.sounds, ['thunder', 'trick', 'judge']);
});

test('同一回合多次出牌询问仅首次提示，下一回合和重开可重播', () => {
  const sounds = [];
  const cues = createAudioCues(key => sounds.push(key));
  cues.turn(1, 0);
  cues.turn(1, 0);
  cues.turn(2, 1);
  cues.turn(2, 1);
  cues.reset();
  cues.turn(2, 1);
  assert.deepEqual(sounds, ['turn', 'turn', 'turn']);
});

test('重开清除判定、阵亡与闪避去重记录', () => {
  const sounds = [];
  const cues = createAudioCues(key => sounds.push(key));
  for (let i = 0; i < 2; i++) {
    cues.action({ type: 'judge', presentationId: 'judge:0:1' });
    cues.action({ type: 'judge', presentationId: 'judge:0:1' });
    cues.action({ type: 'death', targetSeat: 1 });
    cues.action({ type: 'use', cardName: '闪', sourceSeat: 1, responseId: 'response:1' });
    cues.reset();
  }
  cues.action({ type: 'dodge', sourceSeat: 1 });
  assert.deepEqual(sounds, ['judge', 'death', 'dodge', 'judge', 'death', 'dodge', 'dodge']);
});
