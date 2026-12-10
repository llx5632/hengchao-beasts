import { CARDS, CARD } from './data.js';

export const SHARD_WEIGHTS = [2,9,14,20,24,14,8,4,3,2];
export const EXCHANGE_COST = Object.freeze({'低阶':30,'中阶':60,'高阶':100});
export const RECYCLE_VALUE = Object.freeze({'低阶':6,'中阶':12,'高阶':20});
// Test builds keep normal draws free; enable this only when pack consumption is released.
export const SUPPLY_CONSUMES_PACKS = false;
const integer=(value,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(value)&&value>=0?Math.min(value,max):0;
export function normalizeSupply(value,owned=[]){
  const source=value&&typeof value==='object'?value:{};
  const ids=new Set(owned.map(i=>i.id));
  return {
    packs:integer(source.packs), shards:integer(source.shards), streak:integer(source.streak,9), draws:integer(source.draws), tutorialDraws:integer(source.tutorialDraws,3),
    discovered:[...new Set([...(Array.isArray(source.discovered)?source.discovered:[]),...owned.map(i=>i.cardId)])].filter(id=>CARD[id]),
    locked:[...new Set(Array.isArray(source.locked)?source.locked:[])].filter(id=>ids.has(id)),
    results:(Array.isArray(source.results)?source.results:[]).slice(-10).filter(r=>r&&(r.kind==='shards'?Number.isInteger(r.amount)&&r.amount>=1&&r.amount<=10:r.kind==='card'&&CARD[r.cardId])).map(r=>({...r})),
  };
}
export function supplyPackCount(session){return Math.min(Number.MAX_SAFE_INTEGER,integer(session.supply?.packs)+integer(session.adventurePacks));}
export function migrateSupplyPacks(session){
  if(!Object.hasOwn(session,'adventurePacks'))return false;
  const packs=supplyPackCount(session);
  session.supply={...normalizeSupply(session.supply,session.players[0].cards),packs};
  delete session.adventurePacks;return true;
}
export function grantSupplyPacks(session,count=1){
  if(!Number.isSafeInteger(count)||count<1)throw new Error('补给包数量无效。');
  const next=structuredClone(session);next.supply=normalizeSupply(next.supply,next.players[0].cards);migrateSupplyPacks(next);
  if(!Number.isSafeInteger(next.supply.packs+count))throw new Error('补给包数量已达上限。');
  next.supply.packs+=count;return next;
}
function roll(random){const n=random();if(!Number.isFinite(n)||n<0||n>=1)throw new Error('抽取随机数无效。');return n;}
export function weightedIndex(weights,random=Math.random){
  let target=roll(random)*weights.reduce((a,b)=>a+b,0);
  for(let i=0;i<weights.length;i++){target-=weights[i];if(target<0)return i;}
  return weights.length-1;
}
function editable(session){
  if(session.match?.status==='active')throw new Error('请先完成当前对局，再抽取、兑换或回收谱印。');
}
function prepared(session){
  editable(session);
  const next=structuredClone(session);next.supply=normalizeSupply(next.supply,next.players[0].cards);migrateSupplyPacks(next);return next;
}
function grant(next,cardId,idFactory){
  const existing=new Set(next.players.flatMap(p=>p.cards.map(i=>i.id)));
  const id=idFactory();
  if(typeof id!=='string'||!id||existing.has(id))throw new Error('卡牌编号冲突，请重新操作。');
  next.players[0].cards.push({id,cardId});
  const isNew=!next.supply.discovered.includes(cardId);
  if(isNew)next.supply.discovered.push(cardId);
  return {kind:'card',cardId,instanceId:id,isNew};
}
const instanceId=()=>`supply-${crypto.randomUUID()}`;
export function drawSupply(session,count=1,random=Math.random,idFactory=instanceId,{guaranteeHigh=false,consumePacks=SUPPLY_CONSUMES_PACKS}={}){
  if(![1,10].includes(count))throw new Error('每次仅支持抽取1次或10次。');
  const next=prepared(session),rewards=[];
  if(consumePacks){
    if(next.supply.packs<count)throw new Error(`补给包不足，本次抽取需要${count}包。`);
    next.supply.packs-=count;
  }
  for(let i=0;i<count;i++){
    const forced=next.supply.streak===9;
    const tutorialHigh=guaranteeHigh&&i===count-1&&!rewards.some(r=>r.kind==='card'&&CARD[r.cardId].tier==='高阶');
    if(forced||tutorialHigh||roll(random)<.3){
      const tier=tutorialHigh?'高阶':['低阶','中阶','高阶'][weightedIndex([50,40,10],random)];
      const pool=CARDS.filter(c=>c.tier===tier);
      const chosen=pool[Math.floor(roll(random)*pool.length)];
      rewards.push({...grant(next,chosen.id,idFactory),forced,tutorialHigh,source:'draw'});
      next.supply.streak=0;
    }else{
      const amount=weightedIndex(SHARD_WEIGHTS,random)+1;
      if(!Number.isSafeInteger(next.supply.shards+amount))throw new Error('残页数量已达上限。');
      next.supply.shards+=amount;next.supply.streak++;
      rewards.push({kind:'shards',amount});
    }
    next.supply.draws++;
  }
  next.supply.results=rewards;return next;
}
export function drawTutorialSupply(session,step,random=Math.random,idFactory=instanceId){
  if(session.tutorial?.status!=='active'||session.tutorial.lesson!=='supply'||session.tutorial.summary)throw new Error('请先进入抽卡教学。');
  const progress=normalizeSupply(session.supply,session.players[0].cards).tutorialDraws;
  if(!Number.isInteger(step)||step!==progress||step>=3)throw new Error('请按教学顺序抽取，每份教学奖励仅能领取一次。');
  const next=drawSupply(session,step===0?1:10,random,idFactory,{guaranteeHigh:step===2,consumePacks:false});
  next.supply.tutorialDraws=step+1;
  next.supply.results=next.supply.results.map(r=>({...r,source:'tutorial'}));
  return next;
}
export function exchangeCard(session,cardId,idFactory=instanceId){
  if(!CARD[cardId])throw new Error('兑换卡牌不存在。');
  const next=prepared(session),cost=EXCHANGE_COST[CARD[cardId].tier];
  if(next.supply.shards<cost)throw new Error('通用残页不足。');
  next.supply.shards-=cost;
  next.supply.results=[{...grant(next,cardId,idFactory),source:'exchange'}];
  return next; // Exchange never resets the consecutive shard counter.
}
export function toggleSupplyLock(session,id){
  const next=prepared(session);
  if(!next.players[0].cards.some(i=>i.id===id))throw new Error('你没有持有这张谱印。');
  const locks=new Set(next.supply.locked);if(locks.has(id))locks.delete(id);else locks.add(id);
  next.supply.locked=[...locks];return next;
}
export function recycleGroups(session){
  const owned=session.players[0].cards,locks=new Set(normalizeSupply(session.supply,owned).locked);
  return CARDS.map(c=>{
    const instances=owned.filter(i=>i.cardId===c.id),unlocked=instances.filter(i=>!locks.has(i.id));
    return {cardId:c.id,total:instances.length,locked:instances.length-unlocked.length,unlocked};
  }).filter(g=>g.total);
}
export function selectRecycleCount(session,cardId,count){
  editable(session);
  const group=recycleGroups(session).find(g=>g.cardId===cardId);
  if(!group||!Number.isSafeInteger(count)||count<0||count>group.unlocked.length)throw new Error('回收数量超出可回收范围。');
  return group.unlocked.slice(0,count).map(i=>i.id);
}
export function selectRecycleSurplus(session,keep=1,cardId=null){
  editable(session);
  if(!Number.isSafeInteger(keep)||keep<1)throw new Error('每种至少保留一张。');
  return recycleGroups(session).filter(g=>cardId===null||g.cardId===cardId).flatMap(g=>g.unlocked.slice(0,Math.min(g.unlocked.length,Math.max(0,g.total-keep))).map(i=>i.id));
}
export function recycleQuote(session,ids){
  editable(session);
  if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)throw new Error('请选择有效且不重复的卡牌副本。');
  const supply=normalizeSupply(session.supply,session.players[0].cards);
  const cards=ids.map(id=>session.players[0].cards.find(i=>i.id===id));
  if(cards.some(i=>!i||!CARD[i.cardId]))throw new Error('部分谱印已不在你的收藏中，请重新选择。');
  if(ids.some(id=>supply.locked.includes(id)))throw new Error('已锁定谱印不可回收，请先解锁。');
  const remaining=session.players[0].cards.filter(i=>!ids.includes(i.id));
  const lastSpecies=[...new Set(cards.filter(i=>!remaining.some(r=>r.cardId===i.cardId)).map(i=>i.cardId))];
  return {cards,amount:cards.reduce((sum,i)=>sum+RECYCLE_VALUE[CARD[i.cardId].tier],0),remaining:remaining.length,lastSpecies,
    evolutionAffected:cards.some(i=>['yajiaolu','genguan'].includes(i.cardId))};
}
export function recycleCards(session,ids){
  const quote=recycleQuote(session,ids),next=prepared(session);
  next.players[0].cards=next.players[0].cards.filter(i=>!ids.includes(i.id));
  if(!Number.isSafeInteger(next.supply.shards+quote.amount))throw new Error('残页数量已达上限。');
  next.supply.shards+=quote.amount;
  next.selectionDrafts={}; // An unsealed saved lineup must not keep a destroyed instance.
  return next;
}
