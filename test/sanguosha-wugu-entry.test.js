import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createState, applyGeneral } from '../src/sanguosha/state.js';
import { createCtx } from '../src/sanguosha/events.js';
import { buildPlayQuestion, runTurn } from '../src/sanguosha/actions.js';
import { aiAnswer } from '../src/sanguosha/ai.js';

function fixture({ general = 'lvmeng', ai = false, answer } = {}) {
  const s = createState({ seed:7100702 });
  s.phase = 'running'; s.activePhase = 'play'; s.turnSeat = 0; s.turnCount = 1;
  s.players.forEach((p,i) => {
    p.isHuman = !ai;
    p.identity = i === 0 ? 'lord' : i === 7 ? 'spy' : 'rebel';
    p.identityRevealed = true;
    applyGeneral(s,p,i === 0 ? general : 'guanyu');
  });
  const p = s.players[0], actions = [], questions = [];
  function grab(sub) {
    const index = s.drawPile.findIndex(c => c.sub === sub);
    assert.ok(index >= 0, sub);
    return s.drawPile.splice(index,1)[0];
  }
  const ctx = createCtx(s, {
    wait:async () => {},
    onAction:event => actions.push(event),
    onQuestion:q => questions.push(q),
    askHuman:async q => answer ? answer(q) : q.tag === 'wugu-pick' ? q.options[0].value : q.kind === 'play' ? {type:'end'} : null
  });
  return {s,p,ctx,grab,actions,questions};
}

test('真实出牌题将五谷丰登标为可用且无需手选目标', () => {
  const f = fixture(), wugu = f.grab('wugu');
  f.p.hand.push(wugu);
  const hint = buildPlayQuestion(f.ctx,f.p).hints.find(h => h.cardId === wugu.id);
  assert.equal(hint.ok,true);
  assert.deepEqual(hint.targets,[]);
  assert.equal(hint.min,0);
  assert.equal(hint.max,0);
});

test('人类 runTurn 正式出牌回答通过校验并完成八人五谷分牌', async () => {
  let wugu, played = false;
  const f = fixture({answer:q => {
    if (q.tag === 'wugu-pick') return q.options[0].value;
    if (q.kind !== 'play') return null;
    if (played) return {type:'end'};
    played = true;
    assert.equal(q.hints.find(h => h.cardId === wugu.id).ok,true);
    return {type:'card',cardIds:[wugu.id],targets:[]};
  }});
  wugu = f.grab('wugu'); f.p.hand.push(wugu);
  await runTurn(f.ctx,f.p);
  assert.equal(f.actions.filter(e => e.type === 'use' && e.cardSub === 'wugu').length,1);
  assert.equal(f.questions.filter(q => q.tag === 'wugu-pick').length,8);
  assert.ok(f.s.players.slice(1).every(p => p.hand.length === 1));
  assert.ok(f.s.discardPile.some(c => c.id === wugu.id));
  assert.ok(!f.s.log.some(l => l.text.includes('无法执行')));
});

test('AI 从正式出牌题可选择五谷，完整 AI 回合会实际使用', async () => {
  const f = fixture({ai:true}), wugu = f.grab('wugu');
  f.p.hand.push(wugu);
  const answer = aiAnswer(f.ctx,f.p,buildPlayQuestion(f.ctx,f.p));
  assert.deepEqual(answer.cardIds,[wugu.id]);
  assert.deepEqual(answer.targets,[]);
  // 摸牌固定为两张闪，避免其他优先级牌掩盖五谷入口。
  f.s.drawPile.push(f.grab('shan'),f.grab('shan'));
  await runTurn(f.ctx,f.p);
  assert.equal(f.actions.filter(e => e.type === 'use' && e.cardSub === 'wugu').length,1);
  assert.equal(f.questions.filter(q => q.tag === 'wugu-pick').length,8);
  assert.ok(!f.s.log.some(l => l.text.includes('无法执行')));
});

for (const [label,flags,general] of [
  ['无言',{},'xushu'],
  ['惴恐',{zhuikong:true},'lvmeng'],
  ['自守',{zishou:true},'lvmeng'],
  ['巧说',{qiaoshuo:'lose'},'lvmeng'],
  ['司敌',{sidiColors:['red']},'lvmeng']
]) test(`${label}限制在五谷正式出牌题和 AI 决策中生效`, () => {
  const f = fixture({general}), wugu = f.grab('wugu');
  f.p.hand.push(wugu); Object.assign(f.p.turnFlags,flags);
  const question = buildPlayQuestion(f.ctx,f.p);
  const hint = question.hints.find(h => h.cardId === wugu.id);
  assert.equal(hint.ok,false);
  assert.match(hint.reason,new RegExp(label));
  assert.ok(!aiAnswer(f.ctx,f.p,question).cardIds?.includes(wugu.id));
});

test('runTurn 重新校验回答，不能通过零目标绕过惴恐的五谷限制', async () => {
  let f, wugu, answered = false;
  f = fixture({answer:q => {
    if (q.kind !== 'play') return null;
    if (answered) return {type:'end'};
    answered = true;
    f.p.turnFlags.zhuikong = true;
    return {type:'card',cardIds:[wugu.id],targets:[]};
  }});
  wugu = f.grab('wugu'); f.p.hand.push(wugu);
  await runTurn(f.ctx,f.p);
  assert.equal(f.actions.filter(e => e.type === 'use' && e.cardSub === 'wugu').length,0);
  assert.ok(f.p.hand.some(c => c.id === wugu.id));
  assert.ok(f.s.log.some(l => l.text.includes('无法执行')));
});

test('自守的全体目标锦囊限制一致，自用无中生有仍可用', () => {
  const f = fixture();
  f.p.turnFlags.zishou = true;
  const globals = ['nanman','wanjian','taoyuan','wugu'].map(f.grab);
  const self = f.grab('wuzhong');
  f.p.hand.push(...globals,self);
  const question = buildPlayQuestion(f.ctx,f.p);
  for (const card of globals) assert.equal(question.hints.find(h => h.cardId === card.id).ok,false);
  assert.equal(question.hints.find(h => h.cardId === self.id).ok,true);
});
