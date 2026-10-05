// 全 AI 身份局审计：可复现种子，稳定出牌边界牌区守恒，独立胜负对账及覆盖统计。
import fs from 'node:fs';
import { createState } from '../src/sanguosha/state.js';
import { runGame } from '../src/sanguosha/actions.js';
import { GENERALS } from '../src/sanguosha/generals.js';
const n=Number(process.argv[2]||1000),firstSeed=Number(process.argv[3]||310000),out=process.argv[4]||'tmp/sg-audit-1000.json';
const report={games:n,firstSeed,lastSeed:firstSeed+n-1,winners:{},turns:0,questions:0,snapshots:0,damageEvents:0,generals:{},cards:{},skills:{},officialSkillQuestions:{},errors:[]};
function check(s,seed,where){
 report.snapshots++;
 const zones=[['draw',s.drawPile],['discard',s.discardPile],['inPlay',s.inPlay]];
 for(const p of s.players){for(const key of ['hand','judgement','fields','quan','chun','ni','buquPile'])zones.push([`${p.seat}:${key}`,p[key]||[]]);zones.push([`${p.seat}:equip`,Object.values(p.equips).filter(Boolean)]);}
 const seen=new Map();
 for(const [zone,cs] of zones)for(const c of cs){if(!c?.id){report.errors.push({seed,where,type:'invalidCard',zone});continue;}if(seen.has(c.id))report.errors.push({seed,where,type:'duplicate',id:c.id,zones:[seen.get(c.id),zone]});seen.set(c.id,zone);if(!s.cardMap.has(c.id))report.errors.push({seed,where,type:'unknownCard',id:c.id});}
 const missing=[...s.cardMap.keys()].filter(id=>!seen.has(id));if(missing.length)report.errors.push({seed,where,type:'missing',ids:missing});
 for(const p of s.players){if(p.hp>p.maxHp)report.errors.push({seed,where,type:'hpAboveMax',general:p.general,hp:p.hp,max:p.maxHp});if(where==='play'&&p.alive&&p.hp<=0&&!p.buquSafe)report.errors.push({seed,where,type:'aliveAtNonpositiveHp',general:p.general,hp:p.hp});if(!p.alive&&!p.identityRevealed)report.errors.push({seed,where,type:'deadIdentityHidden'});for(const [slot,c] of Object.entries(p.equips))if(c&&c.equipType!==slot)report.errors.push({seed,where,type:'wrongEquipSlot',slot,id:c.id});}
}
for(let i=0;i<n;i++){
 const seed=firstSeed+i,s=createState({seed});s.players.forEach(p=>p.isHuman=false);
 try{
 const r=await runGame(s,{wait:async()=>{},onAIError(e){report.errors.push({seed,type:'aiException',seat:e.seat,tag:e.question.tag,error:e.error?.message});},onQuestion(q){report.questions++;if(q.tag?.startsWith('official:')){const k=q.tag.slice(9);report.officialSkillQuestions[k]=(report.officialSkillQuestions[k]||0)+1;}if(q.kind==='play')check(s,seed,'play');},onDamage(){report.damageEvents++;},onAction(e){if(e.type==='use'&&e.cardSub)report.cards[e.cardSub]=(report.cards[e.cardSub]||0)+1;},log(t){for(const m of t.matchAll(/【([^】]+)】/g))report.skills[m[1]]=(report.skills[m[1]]||0)+1;}});
 check(s,seed,'final');const winner=r.winner;report.winners[winner]=(report.winners[winner]||0)+1;report.turns+=s.turnCount;
 for(const p of s.players)report.generals[p.general]=(report.generals[p.general]||0)+1;
 const lord=s.players.find(p=>p.identity==='lord'),living=s.players.filter(p=>p.alive);
 const expected=!lord.alive?(living.length===1&&living[0].identity==='spy'?'spy':'rebel'):living.some(p=>['rebel','spy'].includes(p.identity))?null:'lord';
 if(winner!==expected)report.errors.push({seed,type:'winnerMismatch',winner,expected});
 }catch(e){report.errors.push({seed,type:'exception',error:e?.stack||String(e)});}
 if((i+1)%100===0)console.log(`${i+1}/${n} games; ${report.errors.length} findings`);
}
report.generalCoverage=Object.keys(report.generals).length;report.unselectedGenerals=GENERALS.filter(g=>!report.generals[g.id]).map(g=>g.id);report.averageTurns=report.turns/n;report.errorTypes={};for(const e of report.errors)report.errorTypes[e.type]=(report.errorTypes[e.type]||0)+1;
fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({games:n,winners:report.winners,snapshots:report.snapshots,generalCoverage:report.generalCoverage,damageEvents:report.damageEvents,errorTypes:report.errorTypes,firstErrors:report.errors.slice(0,8)},null,2));process.exitCode=report.errors.length?1:0;
