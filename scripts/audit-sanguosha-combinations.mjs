// Bounded structural coverage; never a proof of all eight-player states or official rules.
import fs from 'node:fs';
import {createState,applyGeneral} from '../src/sanguosha/state.js';
import {GENERALS} from '../src/sanguosha/generals.js';
import {shuffle,buildDeck} from '../src/sanguosha/cards.js';
import {createCtx,GAME_OVER,gainHuashen,setHuashenActive} from '../src/sanguosha/events.js';
import {runTurns,resolveUse} from '../src/sanguosha/actions.js';
const mode=process.argv[2]||'pairs',out=process.argv[3]||`tmp/sg-${mode}-coverage.json`;
const report={mode,scope:'bounded structural checks; not exhaustive eight-player states or official semantic proof',cases:0,completedCases:0,findings:0,fullGames:0,checkpoints:0,questions:0,damageEvents:0,errors:[],pairs:[],equipment:[],winners:{},generals:{}};
function check(s){
 report.checkpoints++;
 const cards=[...s.drawPile,...s.discardPile,...s.inPlay,...s.players.flatMap(p=>[...p.hand,...p.judgement,...Object.values(p.equips).filter(Boolean),...['fields','quan','chun','ni','buquPile'].flatMap(k=>p[k]||[])])];
 const ids=cards.map(c=>c?.id),seen=new Set(ids);
 if(ids.length!==s.cardMap.size||seen.size!==s.cardMap.size||ids.some(id=>!s.cardMap.has(id)))throw Error('physicalCardConservation');
 for(const p of s.players){if(p.hp>p.maxHp)throw Error('hpAboveMax');if(!p.alive&&!p.identityRevealed)throw Error('deadIdentityHidden');for(const [slot,c]of Object.entries(p.equips))if(c&&c.equipType!==slot)throw Error('equipSlot');}
}
function init(roster,seed,humans=false){const s=createState({seed});s.phase='running';s.turnSeat=0;s.activePhase='play';const ids=['lord','loyal','rebel','rebel','spy','loyal','rebel','rebel'];s.players.forEach((p,i)=>{p.identity=ids[i];p.identityRevealed=i===0;p.isHuman=humans;applyGeneral(s,p,roster[i]);});return s;}
function ioFor(s,answer){return {wait:async()=>{},askHuman:answer,onAIError(e){throw e.error;},onQuestion(q){report.questions++;if(q.kind==='play')check(s);},onDamage(){report.damageEvents++;}};}
function roster(a,b,seed){const s=createState({seed});return [a,b,...shuffle(GENERALS.map(g=>g.id).filter(id=>id!==a&&id!==b),s.rng).slice(0,6)];}
function take(s,sub){const i=s.drawPile.findIndex(c=>c.sub===sub);if(i<0)throw Error(`missing fixture ${sub}`);return s.drawPile.splice(i,1)[0];}
async function record(meta,fn){report.cases++;try{await fn();report.completedCases++;}catch(e){report.findings++;if(report.errors.length<1000)report.errors.push({...meta,error:e.stack||String(e)});}if(report.cases%1000===0)console.log(`${mode}: ${report.cases} cases, ${report.errors.length} findings`);}
if(mode==='pairs'){
 for(let a=0;a<GENERALS.length;a++)for(let b=a+1;b<GENERALS.length;b++){
  const pair=[GENERALS[a].id,GENERALS[b].id];report.pairs.push(pair);const seed=410000+report.cases,offer=roster(...pair,seed),shift=report.cases%8;const seated=offer.slice(shift).concat(offer.slice(0,shift));
  await record({seed,roster:seated},async()=>{const s=init(seated,seed),ctx=createCtx(s,ioFor(s));for(const p of s.players){if(p.general==='zuoci'){gainHuashen(ctx,p,3);setHuashenActive(ctx,p,p.huashenPool[0]);}ctx.draw(p,4,{silent:true});}try{await runTurns(ctx);}catch(e){if(e!==GAME_OVER)throw e;}check(s);const living=s.players.filter(p=>p.alive),lord=s.players.find(p=>p.identity==='lord');const expected=!lord.alive?(living.length===1&&living[0].identity==='spy'?'spy':'rebel'):living.some(p=>p.identity==='rebel'||p.identity==='spy')?null:'lord';if(s.winner==='timeout')throw Error('turnLimitReached: 500-turn safeguard; outcome unresolved');if(s.winner!==expected)throw Error(`winnerMismatch ${s.winner}/${expected}`);report.fullGames++;report.winners[s.winner]=(report.winners[s.winner]||0)+1;for(const p of s.players)report.generals[p.general]=(report.generals[p.general]||0)+1;});
 }
}else if(mode==='equipment'){
 const weapons=[null,...new Set(buildDeck().filter(c=>c.equipType==='weapon').map(c=>c.sub))],armors=[null,...new Set(buildDeck().filter(c=>c.equipType==='armor').map(c=>c.sub))];
 for(const g of GENERALS)for(const weapon of weapons)for(const armor of armors)for(const variant of ['normal','fire','thunder'])for(const responding of [false,true])for(const role of ['attacker','defender']){
  const meta={general:g.id,weapon,armor,variant,responding,role};await record(meta,async()=>{const s=init(roster(g.id,'guanyu'===g.id?'zhangfei':'guanyu',520000+report.cases),520000+report.cases,true);if(role==='defender')[s.players[0].general,s.players[1].general]=[s.players[1].general,s.players[0].general];if(role==='defender'){applyGeneral(s,s.players[0],s.players[0].general);applyGeneral(s,s.players[1],s.players[1].general);}const p=s.players[0],t=s.players[1];if(weapon)p.equips.weapon=take(s,weapon);if(armor)t.equips.armor=take(s,armor);p.hand.push(take(s,'sha'));if(responding)t.hand.push(take(s,'shan'),take(s,'shan'));p.hand[0].nature=variant;const ctx=createCtx(s,ioFor(s,async q=>q.kind==='respond'&&responding?q.options?.[0]:null));try{await resolveUse(ctx,p,{cardIds:[p.hand[0].id],targets:[1]});}catch(e){if(e!==GAME_OVER)throw e;}check(s);report.generals[g.id]=(report.generals[g.id]||0)+1;});
 }report.equipment={weapons,armors,natures:['normal','fire','thunder'],responsePolicies:['decline','first legal response']};
}else throw Error('mode must be pairs or equipment');
report.distinctGeneralPairs=report.pairs.length;report.generalCoverage=Object.keys(report.generals).length;fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({...report,pairs:undefined,generals:undefined,errors:report.errors.slice(0,10)},null,2));process.exitCode=report.errors.length?1:0;
