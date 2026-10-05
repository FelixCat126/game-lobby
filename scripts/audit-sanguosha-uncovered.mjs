// Only replay prior FAILED boundary seeds, not the previously passing pair/equipment matrices.
import fs from 'node:fs';
import {createState,applyGeneral} from '../src/sanguosha/state.js';
import {createCtx,GAME_OVER} from '../src/sanguosha/events.js';
import {runTurns} from '../src/sanguosha/actions.js';
const prior=JSON.parse(fs.readFileSync('docs/sanguosha-pairs-20261004.json','utf8'));
const result={scope:'prior unresolved 500-turn games only; extended observation, not removing the production safeguard',cases:[],passedPriorCasesRerun:0};
for(const entry of prior.errors){
 const s=createState({seed:entry.seed});s.phase='running';const ids=['lord','loyal','rebel','rebel','spy','loyal','rebel','rebel'];
 s.players.forEach((p,i)=>{p.isHuman=false;p.identity=ids[i];p.identityRevealed=i===0;applyGeneral(s,p,entry.roster[i]);});
 const record={seed:entry.seed,roster:entry.roster,damageEvents:0,useEvents:0,observations:[],errors:[]};
 const ctx=createCtx(s,{wait:async()=>{},onAIError:e=>record.errors.push(e.error?.stack||String(e)),onDamage:()=>record.damageEvents++,onAction:e=>{if(e.type==='use')record.useEvents++;},onQuestion:q=>{if(q.kind==='play'&&s.turnCount%100===0)record.observations.push({turn:s.turnCount,damageEvents:record.damageEvents,useEvents:record.useEvents,living:s.players.filter(p=>p.alive).map(p=>({general:p.general,hp:p.hp,hand:p.hand.length,fields:p.fields?.length||0}))});}});
 for(const p of s.players)ctx.draw(p,4,{silent:true});
 try{await runTurns(ctx,{maxTurns:2000});}catch(e){if(e!==GAME_OVER)record.errors.push(e.stack||String(e));}
 record.turns=s.turnCount;record.winner=s.winner;record.status=s.winner==='timeout'?'stillUnresolvedAt2000':'finishedDuringExtendedObservation';
 result.cases.push(record);console.log(JSON.stringify({seed:record.seed,turns:record.turns,winner:record.winner,errors:record.errors.length}));
}
fs.writeFileSync('tmp/sg-round13-unresolved.json',JSON.stringify(result,null,2)+'\n');
