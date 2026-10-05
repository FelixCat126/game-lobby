import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createState,applyGeneral} from '../src/sanguosha/state.js';
import {createCtx} from '../src/sanguosha/events.js';
import {cardUseInfo} from '../src/sanguosha/moves.js';
import {resolveUse} from '../src/sanguosha/actions.js';

function scenario(){
 const s=createState({seed:615042});s.phase='running';s.turnSeat=0;s.activePhase='play';
 s.players.forEach((p,i)=>{p.isHuman=false;p.identity=i===0?'lord':'rebel';applyGeneral(s,p,i===0?'xushu':'guanyu');});
 const actions=[];
 const ctx=createCtx(s,{wait:async()=>{},onAction:a=>actions.push(a)});
 const grab=sub=>{const i=s.drawPile.findIndex(c=>c.sub===sub);return s.drawPile.splice(i,1)[0];};
 return {s,ctx,p:s.players[0],grab,actions};
}

test('无言不封禁普通杀，实际结算仍对相邻目标造成伤害',async()=>{
 const {s,ctx,p,grab,actions}=scenario(),sha=grab('sha');p.hand=[sha];
 const info=cardUseInfo(ctx,p,sha,null);assert.equal(info.ok,true);assert.ok(info.targets.includes(1));
 const before=s.players[1].hp;await resolveUse(ctx,p,{cardIds:[sha.id],targets:[1]});
 assert.equal(s.players[1].hp,before-1);assert.ok(actions.some(a=>a.type==='damage'&&a.targetSeat===1));
});

test('无言普通杀恢复后，原项目普通锦囊限制仍生效',()=>{
 const {ctx,p,grab}=scenario();const trick=grab('juedou');p.hand=[trick];
 assert.equal(cardUseInfo(ctx,p,trick,null).ok,false);
});
