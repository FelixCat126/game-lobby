// 一将成名 2013–2015：按官网经典版本结算，原文见 docs/sanguosha-official-skills.json。
// 不导入 actions/events，结算能力由 ctx 注入，避免事件循环依赖。
import { isRed, isBlack, CARD_NAMES } from './cards.js';
import { hasSkill, alivePlayers, othersFromSeat, inAttackRange, distanceTo, attackRange, refillDrawPile } from './state.js';
import { SKILL_INFO } from './generals.js';
const all = p => [...p.hand, ...Object.values(p.equips).filter(Boolean)];
const others = (ctx,p) => othersFromSeat(ctx.state,p.seat);
const category=c=>c.type==='delay'?'trick':c.type;
const color = c => isRed(c) ? 'red' : 'black';
export async function choice(ctx,p,tag,options,prompt) {
  const ans=await ctx.ask(p,{kind:'choice',tag:`official:${tag}`,options,quick:!p.isHuman,prompt:`【${SKILL_INFO[tag]?.name || tag}】${prompt||''}`});
  return options.some(o=>o.value===ans)?ans:null;
}
export async function want(ctx,p,k) {return await choice(ctx,p,k,[{value:'yes',label:'发动'},{value:'no',label:'不发动'}])==='yes';}
const BENEFIT_TARGET_SKILLS = new Set(['zhiyan', 'huituo', 'yanyu', 'bingyi', 'xingxue', 'yaoming']);
const HARM_TARGET_SKILLS = new Set(['juece', 'pingkou', 'shenduan', 'qiaoshuo', 'qiangshi', 'xiansi', 'xiansiSha', 'huomoSha', 'qinwangSha']);
function targetIntent(k) {
  if (BENEFIT_TARGET_SKILLS.has(k)) return 'benefit';
  if (HARM_TARGET_SKILLS.has(k)) return 'harm';
  return null;
}

export async function selectTargets(ctx,p,k,candidates,min=1,max=1) {
  if(!candidates.length)return [];
  const ans=await ctx.ask(p,{kind:'targets',tag:`official:${k}`,intent:targetIntent(k),candidates:candidates.map(t=>t.seat),min,max,quick:!p.isHuman,prompt:`【${SKILL_INFO[k]?.name||k}】选择角色`});
  const ids=[...new Set(Array.isArray(ans)?ans:ans?.targets||[])];
  return ids.map(i=>candidates.find(t=>t.seat===Number(i))).filter(Boolean).slice(0,max);
}
export async function pick(ctx,p,k,cards=all(p),optional=false) {
  if(!cards.length)return null;
  const options=cards.map(c=>({value:c.id,label:ctx.state.players.some(owner=>owner!==p&&owner.hand.some(x=>x.id===c.id))?'手牌（暗置）':`${c.name}${c.suit}${c.rank}`}));
  if(optional)options.push({value:'no',label:'不选择'});
  const id=await choice(ctx,p,k,options,'选择牌');
  return cards.find(c=>c.id===id)||null;
}
export async function remove(ctx,p,c) {
  const slot=Object.keys(p.equips).find(s=>p.equips[s]?.id===c.id);
  if(slot)return ctx.unequip(p,slot,{discard:false});
  return ctx.takeCard(c.id);
}
export async function discard(ctx,p,k,n,cards=all(p)) {
  const out=[];
  for(let i=0;i<n;i++) {const c=await pick(ctx,p,k,cards.filter(c=>!out.some(x=>x.id===c.id)));if(!c)break;const taken=await remove(ctx,p,c);if(taken)out.push(taken);}
  ctx.discardCards(out,`【${SKILL_INFO[k]?.name||k}】弃置 ${out.length} 张牌`);
  await afterDiscard(ctx,p,out);
  return out;
}
export async function equip(ctx,p,c) {
  const slot=c.equipType;if(!slot)return;
  const taken=ctx.takeCard(c.id);await ctx.unequip(p,slot);if(taken)p.equips[slot]=taken;
}
const active=['junxing','danshou','mieji','pindi','shenxing','xianzhou','mingjian','yanyu','zhanjue','wurong','yanzhu','anguo','huaiyi','fencheng','xiansiSha','huomoSha','huomoTao','huomoJiu','qinwangSha'];
export function officialActive(ctx,p) {
  return active.filter(k=>(hasSkill(p,k)||k==='xiansiSha'||(k.startsWith('huomo')&&hasSkill(p,'huomo'))||(k==='qinwangSha'&&hasSkill(p,'qinwang')&&p.identity==='lord'))&&canActivate(ctx,p,k)).map(k=>({skill:k,label:SKILL_INFO[k]?.name||({'xiansiSha':'移去逆→杀','huomoSha':'活墨→杀','huomoTao':'活墨→桃','huomoJiu':'活墨→酒','qinwangSha':'勤王→杀'}[k]),mode:'official'}));
}
function canActivate(ctx,p,k) {
  if(['xianzhou'].includes(k)&&p.limitFlags[k])return false;
  if(['junxing','mieji','mingjian','wurong','yanzhu','anguo','huaiyi'].includes(k)&&p.turnFlags[k])return false;
  if(k==='fencheng')return !p.limitFlags.fencheng;
  if(k==='xiansiSha')return others(ctx,p).some(t=>(t.ni?.length||0)>=2&&ctx.cardUseInfo(p,{name:'杀',sub:'sha',type:'basic'}).targets.includes(t.seat));
  if(k.startsWith('huomo')){const sub={huomoSha:'sha',huomoTao:'tao',huomoJiu:'jiu'}[k];return !(p.turnFlags.huomoUsed||[]).includes(sub)&&all(p).some(c=>isBlack(c)&&c.type!=='basic')&&ctx.cardUseInfo(p,{name:CARD_NAMES[sub],sub,type:'basic'}).ok;}
  if(k==='qinwangSha')return all(p).length>0&&others(ctx,p).some(t=>t.faction==='蜀')&&ctx.cardUseInfo(p,{name:'杀',sub:'sha',type:'basic'}).ok;
  switch(k){
    case 'junxing':case 'mingjian':case 'huaiyi':return p.hand.length>0&&others(ctx,p).length>0;
    case 'danshou':return all(p).length>=(p.turnFlags.danshou||0)+1&&others(ctx,p).some(t=>inAttackRange(ctx.state,p.seat,t.seat));
    case 'mieji':return p.hand.some(c=>isBlack(c)&&c.type==='trick')&&others(ctx,p).some(t=>t.hand.length);
    case 'pindi':return all(p).some(c=>!(p.turnFlags.pindiTypes||[]).includes(category(c)))&&others(ctx,p).some(t=>!(p.turnFlags.pindiTargets||[]).includes(t.seat));
    case 'shenxing':return all(p).length>=2;
    case 'xianzhou':return Object.values(p.equips).some(Boolean);
    case 'yanyu':return p.hand.some(c=>c.sub==='sha');
    case 'zhanjue':return p.hand.length>0&&(p.turnFlags.zhanjueDraws||0)<2&&others(ctx,p).some(t=>!hasSkill(t,'kongcheng')||t.hand.length);
    case 'wurong':return p.hand.length>0&&others(ctx,p).some(t=>t.hand.length);
    default:return others(ctx,p).length>0;
  }
}
export async function executeOfficial(ctx,p,k) {
  if(!officialActive(ctx,p).some(d=>d.skill===k))return;
  if(k==='fencheng'){p.limitFlags.fencheng=true;let n=1;for(const t of others(ctx,p)){if(!p.alive)break;const route=await choice(ctx,t,k,[...(all(t).length>=n?[{value:'discard',label:`弃置至少${n}张牌`}]:[]),{value:'damage',label:'受到2点火焰伤害'}]);if(route==='discard'){const cs=await discard(ctx,t,k,n);let c;while(all(t).length&&await want(ctx,t,k)){c=await pick(ctx,t,k);if(!c)break;cs.push(await remove(ctx,t,c));ctx.discardCards([cs.at(-1)]);}n=cs.length+1;}else{n=1;await ctx.dealDamage(p,t,2,{nature:'fire',skill:k});}}ctx.log('【焚城】限定技结算完毕','skill');return;}
  if(k==='xiansiSha'||k==='huomoSha'||k==='qinwangSha'){const info=ctx.cardUseInfo(p,{name:'杀',sub:'sha',type:'basic'});const candidates=others(ctx,p).filter(t=>info.targets.includes(t.seat)&&(k!=='xiansiSha'||(t.ni?.length||0)>=2));const [t]=await selectTargets(ctx,p,k,candidates);if(!t)return;if(k==='xiansiSha')ctx.discardCards(t.ni.splice(0,2),'【陷嗣】移去两张逆');else{const c=k==='huomoSha'?await pick(ctx,p,'huomo',all(p).filter(c=>isBlack(c)&&c.type!=='basic')):null;const r=await response(ctx,p,{special:k==='huomoSha'?'huomo':'qinwang',costId:c?.id},'sha');if(!r)return;}p.turnFlags.shaUsed=(p.turnFlags.shaUsed||0)+1;await ctx.resolveShaAt(p,{name:'杀',sub:'sha',type:'basic',virtual:true},t,0);return;}
  if(k==='huomoTao'||k==='huomoJiu'){const sub=k==='huomoTao'?'tao':'jiu';const c=await pick(ctx,p,'huomo',all(p).filter(c=>isBlack(c)&&c.type!=='basic'));if(c&&await response(ctx,p,{special:'huomo',costId:c.id},sub)){if(sub==='tao')ctx.heal(p,1);else{p.turnFlags.jiuUsed=true;p.turnFlags.drunk=true;}}return;}
  const tf=p.turnFlags;let ts=others(ctx,p),t,c;
  if(k==='shenxing'){if((await discard(ctx,p,k,2)).length===2)ctx.draw(p,1);return;}
  if(k==='yanyu'){c=await pick(ctx,p,k,p.hand.filter(c=>c.sub==='sha'));if(c){ctx.discardCards([ctx.takeCard(c.id)],'【燕语】重铸杀');ctx.draw(p,1);tf.yanyu=(tf.yanyu||0)+1;}return;}
  if(k==='mieji')ts=ts.filter(t=>t.hand.length);
  if(k==='wurong')ts=ts.filter(t=>t.hand.length);
  if(k==='danshou')ts=ts.filter(t=>inAttackRange(ctx.state,p.seat,t.seat));
  if(k==='pindi')ts=ts.filter(t=>!(tf.pindiTargets||[]).includes(t.seat));
  if(k==='zhanjue')ts=ts.filter(t=>!hasSkill(t,'kongcheng')||t.hand.length);
  [t]=await selectTargets(ctx,p,k,ts);if(!t)return;
  switch(k){
    case 'junxing':{
      const used=[];do{c=await pick(ctx,p,k,p.hand,true);if(!c)break;used.push(ctx.takeCard(c.id));}while(p.hand.length&&await want(ctx,p,'junxing'));
      if(!used.length)return;tf[k]=true;ctx.discardCards(used,'【峻刑】弃牌');
      const types=new Set(used.map(category)),allowed=t.hand.filter(c=>!types.has(category(c)));
      c=await pick(ctx,t,k,allowed,true);if(c){ctx.discardCards([ctx.takeCard(c.id)],'【峻刑】弃置不同类别牌');}else{t.faceDown=!t.faceDown;await turned(ctx,t);ctx.draw(t,used.length);}break;
    }
    case 'danshou':{
      const n=(tf[k]||0)+1;if((await discard(ctx,p,k,n)).length!==n)return;tf[k]=n;
      if(n===1){c=await pick(ctx,p,k,all(t));if(c)ctx.discardCards([await remove(ctx,t,c)],'【胆守】弃置目标牌');}
      if(n===2){c=await pick(ctx,t,k);if(c)p.hand.push(await remove(ctx,t,c));}
      if(n===3)await ctx.dealDamage(p,t,1,{skill:k});
      if(n>=4){ctx.draw(p,2);ctx.draw(t,2);}break;
    }
    case 'mieji':{
      c=await pick(ctx,p,k,p.hand.filter(c=>isBlack(c)&&c.type==='trick'));if(!c)return;tf[k]=true;ctx.state.drawPile.push(ctx.takeCard(c.id));
      const tricks=t.hand.filter(c=>c.type==='trick'||c.type==='delay');const route=await choice(ctx,t,k,[...(tricks.length?[{value:'trick',label:'弃一张锦囊'}]:[]),{value:'other',label:'依次弃两张非锦囊'}]);
      await discard(ctx,t,k,route==='trick'?1:2,t.hand.filter(c=>route==='trick'?['trick','delay'].includes(c.type):!['trick','delay'].includes(c.type)));break;
    }
    case 'pindi':{
      c=await pick(ctx,p,k,all(p).filter(c=>!(tf.pindiTypes||[]).includes(category(c))));if(!c)return;
      tf.pindiTypes=[...(tf.pindiTypes||[]),category(c)];tf.pindiTargets=[...(tf.pindiTargets||[]),t.seat];
      ctx.discardCards([await remove(ctx,p,c)],'【品第】弃牌');const n=tf.pindiTargets.length;
      if(await choice(ctx,p,k,[{value:'draw',label:`令其摸${n}张`},{value:'discard',label:`令其弃${n}张`}])==='draw')ctx.draw(t,n);else await discard(ctx,t,k,n);
      if(t.hp<t.maxHp&&!p.chained){p.chained=true;await turned(ctx,p,'chain');}break;
    }
    case 'xianzhou':{
      p.limitFlags[k]=true;const cards=[];for(const c of Object.values(p.equips).filter(Boolean))cards.push(await remove(ctx,p,c));t.hand.push(...cards);
      const route=await choice(ctx,t,k,[{value:'heal',label:`令其回复${cards.length}点体力`},{value:'damage',label:'对攻击范围内角色造成伤害'}]);
      if(route==='heal')ctx.heal(p,cards.length,t);else for(const x of await selectTargets(ctx,t,k,others(ctx,t).filter(x=>inAttackRange(ctx.state,t.seat,x.seat)),cards.length,cards.length))await ctx.dealDamage(t,x,1,{skill:k});break;
    }
    case 'mingjian':tf[k]=true;t.hand.push(...p.hand.splice(0));t.mingjianPending=(t.mingjianPending||0)+1;break;
    case 'zhanjue':{
      const damaged=new Set();const prev=ctx.io.onDamage;ctx.io.onDamage=(e,state)=>{prev?.(e,state);if(e.card?.sub==='juedou')damaged.add(e.target);};const ids=p.hand.map(c=>c.id);
      try{await ctx.resolveUse(p,{cardIds:ids,as:'决斗',targets:[t.seat],skill:k});}finally{ctx.io.onDamage=prev;}
      if(p.alive){ctx.draw(p,1);tf.zhanjueDraws=(tf.zhanjueDraws||0)+1;}
      for(const x of [p,t])if(x.alive&&damaged.has(x.seat)){ctx.draw(x,1);if(x===p)tf.zhanjueDraws++;}break;
    }
    case 'wurong':{
      const mine=await pick(ctx,p,k,p.hand),theirs=await pick(ctx,t,k,t.hand);if(!mine||!theirs)return;tf[k]=true;
      ctx.log(`【怃戎】展示 ${mine.name} / ${theirs.name}`,'skill');
      if(mine.sub==='sha'&&theirs.sub!=='shan'){ctx.discardCards([ctx.takeCard(mine.id)],'【怃戎】弃杀');await ctx.dealDamage(p,t,1,{skill:k});}
      else if(mine.sub!=='sha'&&theirs.sub==='shan'){ctx.discardCards([ctx.takeCard(mine.id)],'【怃戎】弃牌');c=await pick(ctx,p,k,all(t));if(c)p.hand.push(await remove(ctx,t,c));}break;
    }
    case 'yanzhu':{
      tf[k]=true;const eq=Object.values(t.equips).filter(Boolean);const ans=await choice(ctx,t,k,[...(eq.length?[{value:'equip',label:'交出所有装备'}]:[]),{value:'discard',label:'弃一张牌'}]);
      if(ans==='equip'){for(const x of eq)p.hand.push(await remove(ctx,t,x));p.lostSkills=[...(p.lostSkills||[]),k];}else await discard(ctx,t,k,1);break;
    }
    case 'anguo':{
      tf[k]=true;for(const [prop,fn] of [['hand',x=>ctx.draw(x,1)],['hp',x=>ctx.heal(x,1)],['equip',async x=>{const deck=ctx.state.drawPile.filter(c=>c.type==='equip');if(deck.length){const c=deck[Math.floor(ctx.state.rng()*deck.length)];await equip(ctx,x,c);}}]]){
        const val=x=>prop==='hand'?x.hand.length:prop==='hp'?x.hp:Object.values(x.equips).filter(Boolean).length;
        const min=Math.min(...alivePlayers(ctx.state).map(val));if(val(t)===min)await fn(t);else if(val(p)===min)await fn(p);
      }break;
    }
    case 'huaiyi':{
      if(new Set(p.hand.map(color)).size<2){tf[k]=true;return;}const col=await choice(ctx,p,k,[{value:'red',label:'弃全部红色牌'},{value:'black',label:'弃全部黑色牌'}]);if(!col)return;
      tf[k]=true;const cs=p.hand.filter(c=>color(c)===col).map(c=>ctx.takeCard(c.id));ctx.discardCards(cs,'【怀异】弃牌');
      const victims=await selectTargets(ctx,p,k,others(ctx,p).filter(x=>all(x).length),0,cs.length);let gained=0;
      for(const x of victims){c=await pick(ctx,p,k,all(x));if(c){p.hand.push(await remove(ctx,x,c));gained++;}}
      if(gained>=2)await ctx.loseHp(p,1,'怀异');break;
    }
  }
  ctx.log(`${ctx.playerName(p)} 发动【${SKILL_INFO[k].name}】`,'skill');
}
export async function turned(ctx,p,event='flip'){
  if(event==='chain'?!p.chained:p.faceDown)return;
  for(const holder of alivePlayers(ctx.state))if(hasSkill(holder,'faen')&&await want(ctx,holder,'faen'))ctx.draw(p,1);
}
export async function beforeDamage(ctx,source,target,amount,opts){
  if(source&&!opts.isChain&&opts.card?.sub==='sha'&&hasSkill(source,'anjian')&&!inAttackRange(ctx.state,target.seat,source.seat))amount++;
  if(source&&!opts.isChain&&opts.card?.sub==='sha'&&hasSkill(source,'qingxi')&&source.equips.weapon&&await want(ctx,source,'qingxi')){
    const n=attackRange(source);const ans=await choice(ctx,target,'qingxi',[...(target.hand.length>=n?[{value:'discard',label:`弃${n}张手牌并弃其武器`}]:[]),{value:'damage',label:'伤害+1'}]);
    if(ans==='discard'){await discard(ctx,target,'qingxi',n,target.hand);await ctx.unequip(source,'weapon');}else amount++;
  }
  if(source?.gender==='m'&&hasSkill(target,'jiaojin')){
    const eq=all(target).filter(c=>c.type==='equip');if(eq.length&&await want(ctx,target,'jiaojin')){const c=await pick(ctx,target,'jiaojin',eq);if(c){ctx.discardCards([await remove(ctx,target,c)],'【骄矜】弃装备');amount--;}}
  }
  if(amount>0&&target.hp===1){for(const holder of others(ctx,target))if(hasSkill(holder,'renxin')){const eq=all(holder).filter(c=>c.type==='equip');if(eq.length&&await want(ctx,holder,'renxin')){const c=await pick(ctx,holder,'renxin',eq);if(c){holder.faceDown=!holder.faceDown;ctx.discardCards([await remove(ctx,holder,c)],'【仁心】防止伤害');await turned(ctx,holder);return 0;}}}}
  return amount;
}
export async function afterDamage(ctx,source,target,amount,opts){
  // 每次伤害事件只进入一次；受到伤害与造成伤害是两个明确的所有者。
  if(target.alive&&hasSkill(target,'chengxiang')&&await want(ctx,target,'chengxiang')){const cs=[];for(let i=0;i<4;i++){refillDrawPile(ctx.state);const c=ctx.state.drawPile.pop();if(c)cs.push(c);}let sum=0;const gained=[];let c;while((c=await pick(ctx,target,'chengxiang',cs.filter(c=>!gained.includes(c)&&sum+c.rank<=13),true))){gained.push(c);sum+=c.rank;}target.hand.push(...gained);ctx.discardCards(cs.filter(c=>!gained.includes(c)),'【称象】弃其余牌');}
  if(target.alive&&hasSkill(target,'shibei')){const n=(target.turnFlags.shibeiHits||0)+1;target.turnFlags.shibeiHits=n;if(n===1)ctx.heal(target,1);else await ctx.loseHp(target,1,'矢北');}
  if(target.alive&&hasSkill(target,'yuce')&&target.hand.length&&await want(ctx,target,'yuce')){const shown=await pick(ctx,target,'yuce',target.hand);const allowed=source?.alive?source.hand.filter(c=>category(c)!==category(shown)):[];const c=source?.alive?await pick(ctx,source,'yuce',allowed,true):null;if(c)ctx.discardCards([ctx.takeCard(c.id)],'【御策】弃不同类别手牌');else ctx.heal(target,1);}
  if(target.alive&&hasSkill(target,'huituo')&&await want(ctx,target,'huituo')){const [p]=await selectTargets(ctx,target,'huituo',alivePlayers(ctx.state));if(p){const j=await ctx.judge(p,'恢拓');if(isRed(j.card))ctx.heal(p,1);else ctx.draw(p,amount);}}
  if(target.alive&&source?.alive&&opts.card?.sub==='sha'&&source.equips.weapon&&hasSkill(target,'duodao')&&all(target).length&&await want(ctx,target,'duodao')){await discard(ctx,target,'duodao',1);const c=source.equips.weapon;if(c)target.hand.push(await remove(ctx,source,c));}
  for(const p of [...new Set([source,target])].filter(p=>p?.alive))if(hasSkill(p,'yaoming')&&!p.turnFlags.yaoming&&await want(ctx,p,'yaoming')){
    const [t]=await selectTargets(ctx,p,'yaoming',others(ctx,p).filter(t=>t.hand.length!==p.hand.length));if(t){p.turnFlags.yaoming=true;if(t.hand.length>p.hand.length)await discard(ctx,t,'yaoming',1,t.hand);else ctx.draw(t,1);}
  }
}
export async function startTurn(ctx,p){
  for(const x of ctx.state.players){x.turnFlags.shibeiHits=0;x.turnFlags.yaoming=false;x.turnFlags.huomoUsed=[];}
  if(p.identity==='lord'&&hasSkill(p,'ruoyu')&&!p.limitFlags.ruoyu&&alivePlayers(ctx.state).every(t=>p.hp<=t.hp)){p.limitFlags.ruoyu=true;p.maxHp++;ctx.heal(p,1);p.awakenedSkills=[...(p.awakenedSkills||[]),'jijiang'];ctx.log('【若愚】觉醒：体力上限+1，回复1点并获得激将','skill');}
  if(hasSkill(p,'xiansi')&&await want(ctx,p,'xiansi'))for(const t of await selectTargets(ctx,p,'xiansi',alivePlayers(ctx.state).filter(t=>all(t).length),1,2)){const c=await pick(ctx,p,'xiansi',all(t));if(c)(p.ni||=[]).push(await remove(ctx,t,c));}
  p.turnFlags.mingjian=p.mingjianPending||0;p.mingjianPending=0;
  for(const holder of others(ctx,p))if(hasSkill(holder,'zhuikong')&&holder.hp<holder.maxHp&&holder.hand.length&&p.hand.length&&await want(ctx,holder,'zhuikong')){const r=await ctx.pinDian(holder,p);if(r==='a')p.turnFlags.zhuikong=true;else p.turnFlags.zhuikongDistance=holder.seat;}
}
export async function startPlay(ctx,p){
  p.turnFlags.shaUsed=0;p.turnFlags.playShaCount=0;
  p.turnFlags.usedCards=0;p.turnFlags.playDamage=0;p.turnFlags.lastCard=null;p.turnFlags.playKills=0;
  if(hasSkill(p,'qiaoshuo')&&p.hand.length&&await want(ctx,p,'qiaoshuo')){const [t]=await selectTargets(ctx,p,'qiaoshuo',others(ctx,p).filter(t=>t.hand.length));if(t){const r=await ctx.pinDian(p,t);p.turnFlags.qiaoshuo=r==='a'?'win':'lose';}}
  if(hasSkill(p,'jigong')&&await want(ctx,p,'jigong')){ctx.draw(p,2);p.turnFlags.jigong=true;}
  if(hasSkill(p,'qiangshi')){const [t]=await selectTargets(ctx,p,'qiangshi',others(ctx,p).filter(t=>t.hand.length));if(t&&await want(ctx,p,'qiangshi')){const c=await pick(ctx,p,'qiangshi',t.hand);if(c){p.turnFlags.qiangshiType=category(c);ctx.log(`【强识】展示${ctx.playerName(t)}的${c.name}`,'skill');}}}
  for(const holder of others(ctx,p)){
    if(hasSkill(holder,'xiantu')&&await want(ctx,holder,'xiantu')){ctx.draw(holder,2);const gifts=[];for(let i=0;i<2;i++){const c=await pick(ctx,holder,'xiantu',holder.hand);if(c)gifts.push(ctx.takeCard(c.id));}p.hand.push(...gifts);if(gifts.length===2)(p.turnFlags.xiantuGivers||= []).push(holder.seat);}
    if(hasSkill(holder,'sidi')){const colors=new Set(Object.values(holder.equips).filter(Boolean).map(color));const cs=all(holder).filter(c=>c.type!=='basic'&&colors.has(color(c)));if(cs.length&&await want(ctx,holder,'sidi')){const c=await pick(ctx,holder,'sidi',cs);if(c){ctx.discardCards([await remove(ctx,holder,c)],'【司敌】弃牌');(p.turnFlags.sidiColors||=[]).push(color(c));(p.turnFlags.sidiOwners||=[]).push(holder.seat);}}}
  }
}
export async function cardUsed(ctx,p,card,targets){
  p.turnFlags.usedCards=(p.turnFlags.usedCards||0)+1;
  if(ctx.state.turnSeat===p.seat)p.turnFlags.turnUsedCards=(p.turnFlags.turnUsedCards||0)+1;
  if(card.sub==='sha') p.turnFlags.playShaCount=(p.turnFlags.playShaCount||0)+1;
  if(p.turnFlags.qiaoshuo==='win'&&['basic','trick'].includes(card.type))p.turnFlags.qiaoshuo=null;
  if(targets.some(t=>t!==p))p.turnFlags.targetedOthers=true;
  if(hasSkill(p,'jianying')&&ctx.state.activePhase==='play'){
    const last=p.turnFlags.lastCard;if(last&&(last.suit===card.suit||last.rank===card.rank)&&await want(ctx,p,'jianying'))ctx.draw(p,1);p.turnFlags.lastCard=card;
  }
  if(hasSkill(p,'qiangshi')&&ctx.state.activePhase==='play'&&p.turnFlags.qiangshiType===category(card)&&await want(ctx,p,'qiangshi'))ctx.draw(p,1);
  if(card.sub==='sha'&&ctx.state.activePhase==='play')for(const holder of alivePlayers(ctx.state))if(hasSkill(holder,'longyin')&&all(holder).length&&await want(ctx,holder,'longyin')){if((await discard(ctx,holder,'longyin',1)).length){p.turnFlags.shaUsed=Math.max(0,(p.turnFlags.shaUsed||0)-1);if(isRed(card))ctx.draw(holder,1);break;}}
  if(card.suit==='♠'&&ctx.state.activePhase==='play'&&!ctx.state.playDamageOccurred)for(const holder of others(ctx,p))if(hasSkill(holder,'zuoding')&&targets.length&&await want(ctx,holder,'zuoding')){const [t]=await selectTargets(ctx,holder,'zuoding',targets);if(t)ctx.draw(t,1);}
}
export async function endPlay(ctx,p){
  if(hasSkill(p,'jingce')&&(p.turnFlags.turnUsedCards||p.turnFlags.usedCards||0)>=p.hp&&await want(ctx,p,'jingce'))ctx.draw(p,2);
  if(hasSkill(p,'yanyu')&&(p.turnFlags.yanyu||0)>=2){const [t]=await selectTargets(ctx,p,'yanyu',alivePlayers(ctx.state).filter(t=>t.gender==='m'));if(t)ctx.draw(t,2);}
  for(const seat of p.turnFlags.xiantuGivers||[]){const h=ctx.state.players[seat];if(h.alive&&!p.turnFlags.playKills)await ctx.loseHp(h,1,'献图');}
  for(const seat of p.turnFlags.sidiOwners||[]){const h=ctx.state.players[seat];if(h.alive&&!p.turnFlags.playShaCount)await ctx.resolveShaAt(h,{name:'杀',sub:'sha',type:'basic',virtual:true},p,0);}
}
export async function endTurn(ctx,p){
  if(hasSkill(p,'juece')){const [t]=await selectTargets(ctx,p,'juece',others(ctx,p).filter(t=>!t.hand.length));if(t&&await want(ctx,p,'juece'))await ctx.dealDamage(p,t,1,{skill:'juece'});}
  if(hasSkill(p,'bingyi')&&p.hand.length&&new Set(p.hand.map(color)).size===1&&await want(ctx,p,'bingyi'))for(const t of await selectTargets(ctx,p,'bingyi',alivePlayers(ctx.state),1,p.hand.length))ctx.draw(t,1);
  if(hasSkill(p,'xingxue')&&await want(ctx,p,'xingxue'))for(const t of await selectTargets(ctx,p,'xingxue',alivePlayers(ctx.state),1,(p.lostSkills||[]).includes('yanzhu')?p.maxHp:p.hp)){ctx.draw(t,1);const c=await pick(ctx,t,'xingxue');if(c)ctx.state.drawPile.push(await remove(ctx,t,c));}
  if(hasSkill(p,'zhiyan')&&await want(ctx,p,'zhiyan')){const [t]=await selectTargets(ctx,p,'zhiyan',alivePlayers(ctx.state));if(t){const [c]=ctx.draw(t,1);if(c){ctx.log(`【直言】展示${c.name}`,'skill');if(c.type==='equip'){await equip(ctx,t,c);ctx.heal(t,1);}}}}
  for(const h of others(ctx,p)){
    if(hasSkill(h,'qiaoshi')&&h.hand.length===p.hand.length&&await want(ctx,h,'qiaoshi')){ctx.draw(h,1);ctx.draw(p,1);}
    if(hasSkill(h,'qieting')&&!p.turnFlags.targetedOthers&&await want(ctx,h,'qieting')){const cs=Object.values(p.equips).filter(Boolean);const c=await pick(ctx,h,'qieting',cs,true);if(c){await ctx.unequip(h,c.equipType);h.equips[c.equipType]=await remove(ctx,p,c);}else ctx.draw(h,1);}
  }
}
export async function afterDiscard(ctx,p,cards){
  const available=()=>cards.filter(c=>ctx.state.discardPile.some(x=>x.id===c.id));
  if(hasSkill(p,'zongxuan')&&available().length&&await want(ctx,p,'zongxuan')){let c;do{c=await pick(ctx,p,'zongxuan',available(),true);if(c)ctx.state.drawPile.push(ctx.takeCard(c.id));}while(c&&available().length);}
  if(hasSkill(p,'shenduan'))for(const c of available().filter(c=>c.type==='basic'&&isBlack(c))){const [t]=await selectTargets(ctx,p,'shenduan',others(ctx,p).filter(t=>!t.judgement.some(c=>c.sub==='bingliang')));if(t&&await want(ctx,p,'shenduan')){const physical=ctx.takeCard(c.id);if(physical)t.judgement.push({...physical,sub:'bingliang',name:'兵粮寸断'});}}
}
export async function zenhui(ctx,p,card,targets){
  if(!hasSkill(p,'zenhui')||p.turnFlags.zenhui||targets.length!==1||!(card.sub==='sha'||(card.type==='trick'&&isBlack(card)))||ctx.state.activePhase!=='play'||ctx.state.turnSeat!==p.seat||!await want(ctx,p,'zenhui'))return p;
  const candidates=others(ctx,p).filter(t=>t!==targets[0]&&ctx.cardUseInfo(p,card).targets.includes(t.seat));const [t]=await selectTargets(ctx,p,'zenhui',candidates);if(!t)return p;
  p.turnFlags.zenhui=true;const c=await pick(ctx,t,'zenhui',all(t),true);if(c){p.hand.push(await remove(ctx,t,c));return t;}targets.push(t);return p;
}
export async function xingshuai(ctx,p){
  if(!hasSkill(p,'xingshuai')||p.identity!=='lord'||p.limitFlags.xingshuai||!await want(ctx,p,'xingshuai'))return;
  p.limitFlags.xingshuai=true;const accepted=[];
  for(const t of others(ctx,p).filter(t=>t.faction==='魏'))if(await want(ctx,t,'xingshuai')){ctx.heal(p,1,t);accepted.push(t);}
  for(const t of accepted)if(t.alive)await ctx.dealDamage(null,t,1,{skill:'xingshuai'});
}

export function benxiArmor(ctx,p) {
  return ctx.state.turnSeat===p.seat && hasSkill(p,'benxi') && others(ctx,p).every(t=>distanceTo(ctx.state,p.seat,t.seat)===1);
}
export async function skipPhase(ctx,p,phase) {
  if(!hasSkill(p,'fenli'))return false;
  const val=x=>phase==='draw'?x.hand.length:phase==='play'?x.hp:Object.values(x.equips).filter(Boolean).length;
  if(phase==='discard'&&!val(p))return false;
  if(val(p)!==Math.max(...alivePlayers(ctx.state).map(val))||!await want(ctx,p,'fenli'))return false;
  p.turnFlags.skipped=(p.turnFlags.skipped||0)+1;ctx.log(`【奋励】跳过${phase==='draw'?'摸牌':phase==='play'?'出牌':'弃牌'}阶段`,'skill');return true;
}
export async function afterTurn(ctx,p) {
  if(p.alive&&hasSkill(p,'pingkou')&&p.turnFlags.skipped&&await want(ctx,p,'pingkou'))for(const t of await selectTargets(ctx,p,'pingkou',others(ctx,p),0,p.turnFlags.skipped))await ctx.dealDamage(p,t,1,{skill:'pingkou'});
}
export async function beforeJudge(ctx,p) {
  for(const h of others(ctx,p))if(hasSkill(h,'yonglue')&&p.judgement.length&&inAttackRange(ctx.state,h.seat,p.seat)&&await want(ctx,h,'yonglue')) {
    const c=await pick(ctx,h,'yonglue',p.judgement);if(!c)continue;ctx.discardCards([ctx.takeCard(c.id)],'【勇略】弃置判定牌');
    const sha={name:'杀',sub:'sha',type:'basic',virtual:true};let hits=0;const prev=ctx.io.onDamage;
    ctx.io.onDamage=(e,s)=>{prev?.(e,s);if(e.card===sha)hits++;};
    try{await ctx.resolveShaAt(h,sha,p,0);}finally{ctx.io.onDamage=prev;}
    if(h.alive&&!hits)ctx.draw(h,1);
  }
}
export async function qiuyuan(ctx,user,card,p,depth) {
  if(!hasSkill(p,'qiuyuan')||depth>0||!await want(ctx,p,'qiuyuan'))return;
  const [h]=await selectTargets(ctx,p,'qiuyuan',others(ctx,p).filter(t=>t!==user));if(!h)return;
  const c=await pick(ctx,h,'qiuyuan',h.hand.filter(c=>c.sub==='shan'),true);
  if(c)p.hand.push(ctx.takeCard(c.id));else await ctx.resolveShaAt(user,card,h,depth+1);
}
export async function afterSha(ctx,p,card,targets) {
  if(!p.alive||!hasSkill(p,'zhongyong')||!await want(ctx,p,'zhongyong'))return;
  const candidates=others(ctx,p).filter(t=>!targets.includes(t));const [h]=await selectTargets(ctx,p,'zhongyong',candidates);if(!h)return;
  const options=[card,...(card.shanSpent||[])].filter(c=>c.id && [...ctx.state.inPlay,...ctx.state.discardPile].some(x=>x.id===c.id));
  const c=await pick(ctx,p,'zhongyong',options,true);if(!c)return;const got=ctx.takeCard(c.id);if(got)h.hand.push(got);
  if(got&&isRed(got)) {
    const targetCandidates=others(ctx,h).filter(t=>inAttackRange(ctx.state,p.seat,t.seat));const [t]=await selectTargets(ctx,h,'zhongyong',targetCandidates,0,1);
    if(t){const res=await ctx.requireResponse(h,'sha');if(res)await ctx.resolveShaAt(h,{...res.spent?.[0],name:'杀',sub:'sha',type:'basic'},t,0);}
  }
}
export async function response(ctx,p,ans,need) {
  if(ans.special==='huomo') {
    if(!hasSkill(p,'huomo')||(p.turnFlags.huomoUsed||[]).includes(need))return null;
    const c=all(p).find(c=>c.id===ans.costId&&isBlack(c)&&c.type!=='basic');if(!c)return null;
    ctx.state.drawPile.push(await remove(ctx,p,c));p.turnFlags.huomoUsed=[...(p.turnFlags.huomoUsed||[]),need];
    ctx.log(`【活墨】将${c.name}置于牌堆顶，视为使用${need==='shan'?'闪':need==='sha'?'杀':'桃'}`,'skill');return {via:'活墨',cardIds:[]};
  }
  if(ans.special==='shifei') {
    if(!hasSkill(p,'shifei')||need!=='shan')return null;const t=ctx.state.players[ctx.state.turnSeat];if(!t?.alive)return null;ctx.draw(t,1);
    const n=Math.max(...alivePlayers(ctx.state).map(x=>x.hand.length));if(t.hand.length===n)return null;
    const [h]=await selectTargets(ctx,p,'shifei',alivePlayers(ctx.state).filter(x=>x.hand.length===n));if(!h)return null;
    const c=await pick(ctx,p,'shifei',all(h));if(!c)return null;ctx.discardCards([await remove(ctx,h,c)],'【饰非】弃置最多手牌角色的牌');return {via:'饰非',cardIds:[]};
  }
  if(ans.special==='qinwang') {
    if(!hasSkill(p,'qinwang')||p.identity!=='lord'||need!=='sha'||!all(p).length)return null;
    if((await discard(ctx,p,'qinwang',1)).length!==1)return null;
    for(const h of others(ctx,p).filter(t=>t.faction==='蜀')){const r=await ctx.requireResponse(h,'sha');if(r){ctx.draw(h,1);return {...r,providerSeat:h.seat,via:'勤王'};}}
  }
  return null;
}
