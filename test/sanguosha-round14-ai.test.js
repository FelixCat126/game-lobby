// Focused AI experience regressions; the prior passing roster/equipment matrices are not rerun.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createState,applyGeneral} from '../src/sanguosha/state.js';
import {createCtx,GAME_OVER} from '../src/sanguosha/events.js';
import {aiAnswer} from '../src/sanguosha/ai.js';
import {cardUseInfo} from '../src/sanguosha/moves.js';
import {resolveUse,runTurns} from '../src/sanguosha/actions.js';
import fs from 'node:fs';

function fixture(general='lvmeng') {
  const s=createState({seed:614001});s.phase='running';s.activePhase='play';s.turnSeat=0;s.turnCount=1;
  s.players.forEach((p,i)=>{p.isHuman=false;p.identity=i===0?'lord':'rebel';p.identityRevealed=true;applyGeneral(s,p,i===0?general:'guanyu');});
  const errors=[],ctx=createCtx(s,{wait:async()=>{},onAIError:e=>errors.push(e.error)});
  const grab=sub=>{const i=s.drawPile.findIndex(c=>c.sub===sub);assert.ok(i>=0,sub);return s.drawPile.splice(i,1)[0];};
  return {s,p:s.players[0],ctx,grab,errors};
}

test('AI does not delay a usable attack by repeatedly replacing healthy armor',()=>{
  const {p,ctx,grab}=fixture();p.equips.armor=grab('bagua');const armor=grab('tengjia'),sha=grab('sha');p.hand.push(armor,sha);
  const a=aiAnswer(ctx,p,{kind:'play'});assert.deepEqual(a.cardIds,[sha.id]);
});

test('AI keeps existing armor when holding several alternatives with no immediate benefit',()=>{
  const {p,ctx,grab}=fixture();p.equips.armor=grab('bagua');p.hand.push(grab('tengjia'),grab('baiyin'));
  assert.deepEqual(aiAnswer(ctx,p,{kind:'play'}),{type:'end'});
});

test('AI still equips an empty armor slot and upgrades weapon range',()=>{
  const {p,ctx,grab}=fixture();const armor=grab('bagua');p.hand.push(armor);
  assert.deepEqual(aiAnswer(ctx,p,{kind:'play'}).cardIds,[armor.id]);
  p.hand=[];p.equips.weapon=grab('cixiong');const weapon=grab('qilin');p.hand.push(weapon);
  assert.deepEqual(aiAnswer(ctx,p,{kind:'play'}).cardIds,[weapon.id]);
});

test('AI preserves the concrete healing benefit of replacing a wounded Silver Lion',async()=>{
  const {p,ctx,grab}=fixture();p.equips.armor=grab('baiyin');p.hp=2;const armor=grab('bagua');p.hand.push(armor);
  const a=aiAnswer(ctx,p,{kind:'play'});assert.deepEqual(a.cardIds,[armor.id]);await resolveUse(ctx,p,a);
  assert.equal(p.hp,3);assert.equal(p.equips.armor.id,armor.id);
});

test('Zhiyan supports the wounded user instead of feeding the enemy lord',()=>{
  const {s,p,ctx}=fixture('yufan');p.identity='rebel';s.players[1].identity='lord';p.hp=1;
  assert.deepEqual(aiAnswer(ctx,p,{kind:'targets',tag:'official:zhiyan',candidates:[1,0],min:1,max:1}),[0]);
});

test('Zhiyan can aid a visibly friendly wounded ally and does not require hidden hand contents',()=>{
  const {s,p,ctx}=fixture('yufan');p.identity='rebel';s.players[1].identity='lord';const friend=s.players[2];friend.hp=1;
  assert.deepEqual(aiAnswer(ctx,p,{kind:'targets',tag:'official:zhiyan',candidates:[1,0,2],min:1,max:1}),[2]);
  friend.identityRevealed=false;friend.apparentIdentity=null;s.behavior=[];
  assert.deepEqual(aiAnswer(ctx,p,{kind:'targets',tag:'official:zhiyan',candidates:[1,0,2],min:1,max:1}),[0]);
});

test('AI accidental neutral targeting stays inside the legal attack candidate set',()=>{
  const {s,ctx,grab}=fixture('guanyu');const p=s.players[2];p.identity='rebel';s.turnSeat=p.seat;s.rng=()=>0;
  s.players[0].identity='lord';s.players[1].identity='loyal';
  for(const other of s.players.slice(3)){other.identityRevealed=false;other.apparentIdentity=null;}
  s.players[3].equips.horsePlus=grab('horsePlus');const sha=grab('sha');p.hand.push(sha);
  const info=cardUseInfo(ctx,p,sha);assert.ok(!info.targets.includes(3));assert.ok(info.targets.includes(1));
  const a=aiAnswer(ctx,p,{kind:'play'});assert.equal(a.type,'card');assert.ok(a.targets.every(t=>info.targets.includes(t)));
});

test('AI saves wine when it has no usable attack to follow it',()=>{
  const {p,ctx,grab}=fixture();p.hand.push(grab('jiu'),grab('shan'));
  assert.deepEqual(aiAnswer(ctx,p,{kind:'play'}),{type:'end'});
});

test('AI drinks wine before a legal attack and respects exhausted attack allowance',()=>{
  const {p,ctx,grab}=fixture();const jiu=grab('jiu');p.hand.push(jiu,grab('sha'));
  assert.deepEqual(aiAnswer(ctx,p,{kind:'play'}).cardIds,[jiu.id]);
  p.turnFlags.shaUsed=1;assert.deepEqual(aiAnswer(ctx,p,{kind:'play'}),{type:'end'});
});

test('AI follows the extra legal attack from Tianyi instead of ending after one Sha',()=>{
  const {p,ctx,grab}=fixture('taishici');p.turnFlags={shaUsed:1,tianyi:true,tianyiWin:true};const sha=grab('sha');p.hand.push(sha);
  assert.equal(cardUseInfo(ctx,p,sha).ok,true);assert.deepEqual(aiAnswer(ctx,p,{kind:'play'}).cardIds,[sha.id]);
});

test('AI does not use wine or bypass a failed duel with a Zhangba attack',()=>{
  const {p,ctx,grab}=fixture();p.equips.weapon=grab('zhangba');p.turnFlags.noSha=true;p.hand.push(grab('jiu'),grab('shan'),grab('shan'));
  assert.deepEqual(aiAnswer(ctx,p,{kind:'play'}),{type:'end'});
});

test('AI never drinks the only card it intended to convert into its attack',()=>{
  const {s,p,ctx}=fixture('guanyu');const index=s.drawPile.findIndex(c=>c.sub==='jiu'&&c.suit==='♦');assert.ok(index>=0);
  const [jiu]=s.drawPile.splice(index,1);p.hand.push(jiu);
  const a=aiAnswer(ctx,p,{kind:'play'});assert.deepEqual(a.cardIds,[jiu.id]);assert.equal(a.as,'杀');
});

const prior=JSON.parse(fs.readFileSync(new URL('../docs/sanguosha-pairs-20261004.json',import.meta.url)));
// Recorded current-code baseline before these AI/moves changes: 413481 finished in
// 178 turns (rebel); 416084 hit the unchanged 500-turn limit (turnCount 501).
// The older round13 report had both unresolved at 2000, so its result is historical.
// AI-only repair replay: 81 / 32 turns; with the independent Wuyan target fix: 81 / 15.
for(const entry of prior.errors.filter(e=>[413481,416084].includes(e.seed))) {
  test(`Previously unresolved seed ${entry.seed} uses the unchanged 500-turn production safeguard`,async()=>{
    const s=createState({seed:entry.seed});s.phase='running';const ids=['lord','loyal','rebel','rebel','spy','loyal','rebel','rebel'];
    s.players.forEach((p,i)=>{p.isHuman=false;p.identity=ids[i];p.identityRevealed=i===0;applyGeneral(s,p,entry.roster[i]);});
    const errors=[],ctx=createCtx(s,{wait:async()=>{},onAIError:e=>errors.push(e.error)});
    for(const p of s.players)ctx.draw(p,4,{silent:true});
    try{await runTurns(ctx);}catch(e){if(e!==GAME_OVER)throw e;}
    assert.deepEqual(errors,[]);assert.notEqual(s.winner,'timeout');assert.ok(s.turnCount<=500);
    console.log(JSON.stringify({seed:entry.seed,turns:s.turnCount,winner:s.winner,aiErrors:errors.length}));
  });
}
