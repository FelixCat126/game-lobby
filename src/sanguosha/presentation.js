import { hasSkill } from './state.js';

// Public presentation data only: never expose another player's hand or identity.
const PILES=[['fields','田','tuntian'],['quan','权','quanji'],['chun','醇','chunlao'],['ni','逆','xiansi'],['buquPile','创','buqu']];
export function publicPiles(player){
 const piles=PILES.filter(([key,,skill])=>player[key]?.length || (player.alive && hasSkill(player,skill))).map(([key,label])=>({key,label,count:player[key]?.length||0,cards:(player[key]||[]).map(c=>({...c}))}));
 if(player.huashenPool?.length)piles.push({key:'huashenPool',label:'化身',count:player.huashenPool.length,cards:[],active:player.huashenActive?.generalId});
 return piles;
}
export function actionDuration(action,pace=1,reducedMotion=false){
 const ms={use:600,judge:720,damage:340,heal:280,skill:400,dying:650,death:750,dodge:240,reveal:380,show:600}[action.type]||0;
 return Math.round(ms*pace*(reducedMotion?0.65:1));
}
export function createActionTimeline({present,wait,onIdle=()=>{}}){
 let tail=Promise.resolve(),generation=0,busy=0;
 return {
  enqueue(action){const epoch=generation;busy++;const copy={...action,cards:action.cards?.map(c=>({...c})),targetSeats:action.targetSeats?.slice()};
   tail=tail.then(async()=>{if(epoch!==generation)return;try{await present(copy);await wait(copy);}finally{if(epoch===generation){busy--;if(!busy)onIdle();}}});return tail;},
  async flush(){await tail;},
  reset(){generation++;busy=0;tail=Promise.resolve();},
  get busy(){return busy>0;}
 };
}
