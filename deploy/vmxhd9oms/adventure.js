import {CARDS,CARD} from './data.js';
import {RULES_REVISION,ADVENTURE_VERSION,ADVENTURE_MAP_REVISION} from './match-rules.js';
import {createMatch,dispatch,shuffled} from './engine.js';
import {grantSupplyPacks} from './supply.js';
import {MECHANISMS,mechanismKey,mechanismKinds,hasMechanism} from './adventure-upgrades.js';

// First-playtest values. They are overlays, not changes to collectible cards.
export const ADVENTURE_CONFIG=Object.freeze({floors:12,width:3,starters:6,
  capacity:8,playerLimits:{battle:2,'elite-battle':3,final:5},enemyCounts:{battle:3,'elite-battle':4,final:6},goldPerCard:10,
  shopCardPrices:{'低阶':20,'中阶':40,'高阶':60},shopPotionPrice:15,shopUpgradePrice:30,
  skillStep:5,skillCap:15,shieldStep:10,shieldCap:30,pointStep:10,pointCap:30,potionHealingRatio:0.4,
  eliteShield:10,eliteDamage:0,elitePointHp:20,finalShield:20,finalDamage:5});
export const NODE_LABELS={battle:'普通战斗',point:'普通拼点','elite-battle':'精英战斗','elite-point':'精英拼点',event:'随机事件',heal:'疗愈泉',potion:'遗落补给',rest:'全队恢复',merchant:'路线商人',final:'终点挑战'};
const check=(ok,message)=>{if(!ok)throw new Error(message);};
export function seededRandom(seed){let n=seed>>>0;return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};}
const choose=(items,rng)=>items[Math.min(items.length-1,Math.floor(rng()*items.length))];
export const ADVENTURE_EVENTS=Object.freeze(['heal','rest','merchant','potion','battle','point']);
const openingEvents=['potion','battle','point'];
const elite=node=>node.type.startsWith('elite-');
function checkRouteStreaks(map,rng=null){
  const streaks=new Map();
  for(const row of map){for(const node of row){
    const type=node.type==='event'?node.event:node.type;
    let kind=['battle','elite-battle','final'].includes(type)?'battle':['point','elite-point'].includes(type)?'point':null;
    const parents=map[node.floor-2]?.filter(p=>p.next.includes(node.id))??[];
    let count=kind?1+Math.max(0,...parents.map(p=>streaks.get(p.id)).filter(s=>s.kind===kind).map(s=>s.count)):0;
    if(count>3&&rng){node.type='event';node.event=choose(['heal','rest','merchant','potion'],rng);node.routeBreak=true;kind=null;count=0;}
    check(count<=3,'路线连续同类挑战超过3次');streaks.set(node.id,{kind,count});
  }if(rng&&row.length>1&&row.every(n=>n.type==='event')){const pause=row.find(n=>n.routeBreak);if(pause)pause.type='rest';}}
}
export function generateAdventureMap(seed){
  seed=seed>>>0;
  let mixed=Math.imul(seed^(seed>>>16),0x85ebca6b);mixed=Math.imul(mixed^(mixed>>>13),0xc2b2ae35);mixed^=mixed>>>16;
  const rng=seededRandom(mixed),map=[];
  const styles=shuffled(['challenge','point','supply'],rng),supplyColumn=styles.indexOf('supply');
  for(let floor=1;floor<=12;floor++){
    const width=floor>=11?1:3;
    const nodes=Array.from({length:width},(_,column)=>{
      const routeStyle=styles[column];
      let type=routeStyle==='challenge'?choose(['elite-battle','elite-battle','elite-battle','battle'],rng):routeStyle==='point'?choose(['point','point','point','elite-point'],rng):choose(['event','event','rest'],rng);
      if(floor===1)type=['battle','point','event'][column];
      if(floor===11)type='rest';if(floor===12)type='final';
      return {id:`${floor}-${column}`,floor,column,type,next:[],...(floor>1&&floor<11?{routeStyle}:{}),event:choose(floor===1?openingEvents:ADVENTURE_EVENTS,rng)};
    });map.push(nodes);
  }
  const supplyFloors=shuffled([2,3,4,5,6,7,8,9,10],rng);
  for(const floor of supplyFloors.slice(0,2))map[floor-1][supplyColumn].type='merchant';
  map[supplyFloors[2]-1][supplyColumn].type='rest';
  for(const row of map){
    const floor=row[0].floor,direction=floor<=2?((seed%2?1:-1)*(floor===1?1:-1)):(rng()<.5?-1:1);
    const candidates=direction===1?[0,1]:[1,2];
    const branches=[1,2,3,6,8].includes(floor)?candidates:[choose(candidates,rng)];
    for(const node of row){
    if(node.floor===12)continue;
    const next=map[node.floor];
    // All diagonal links in a band face the same way: forks/merges, never crossing Xs.
    const columns=next.length===1?[0]:[node.column,...(branches.includes(node.column)?[node.column+direction]:[])];
    node.next=[...new Set(columns)].map(c=>next[c].id);
    }
  }
  checkRouteStreaks(map,rng);return map;
}
export function validateAdventureMap(map){
  check(map.length===12&&map[10].length===1&&map[10][0].type==='rest'&&map[11].length===1&&map[11][0].type==='final','地图缺少固定恢复或终点');
  const nodes=new Map(map.flat().map(n=>[n.id,n]));
  for(const row of map)for(const n of row){
    check(n.floor===12||n.next.length>0,'路线存在死路');
    const parents=map[n.floor-2]?.filter(p=>p.next.includes(n.id))??[];
    check(n.floor===1||parents.length>0,'存在不可达节点');
    for(const id of n.next)check(nodes.get(id)?.floor===n.floor+1,'路线必须逐层前进');

  }
  checkRouteStreaks(map);return true;
}
function member(instance){return {...instance,hp:CARD[instance.cardId].hp,rest:2,damage:[0,0],shield:0,pointHp:0};}
export function createAdventure(inventory,ids,seed=Date.now()>>>0){
  check(Array.isArray(ids)&&ids.length===6&&new Set(ids).size===6,'请选择6张实际持有的谱印');
  const selected=ids.map(id=>inventory.find(c=>c.id===id));check(selected.every(c=>c&&CARD[c.cardId]),'只能带入当前持有的谱印');
  const map=generateAdventureMap(seed);validateAdventureMap(map);
  return {rulesRevision:RULES_REVISION,version:ADVENTURE_VERSION,mapRevision:ADVENTURE_MAP_REVISION,id:`adventure-${seed}-${ids.join('-')}`,seed,status:'opening',mechanisms:[],floor:0,position:null,map,
    gold:0,goldEarned:0,boosts:{damage:[0,0],shield:0,pointHp:0},pendingCards:[],bonusRewards:[],
    team:selected.map(member),match:null,node:null,completed:[],history:[],potions:0,relics:{damage:0,shield:0,pointHp:0},offers:shuffled(mechanismKinds(),seededRandom(seed^0x71357)).slice(0,3),packAwarded:false};
}
export function availableNodes(run){return run.status!=='map'?[]:run.floor===0?run.map[0]:run.map.flat().filter(n=>run.map.flat().find(p=>p.id===run.position)?.next.includes(n.id));}
export function adventureHp(card){return card.rest>=2?CARD[card.cardId].hp:card.hp;}
const nodeRng=run=>seededRandom((run.seed+run.node.floor*1297+run.node.column*53)>>>0);
function clearAdventureGold(run){run.endingGold=run.gold;run.gold=0;}
function fail(run,reason){run.status='lost';run.reason=reason;clearAdventureGold(run);return run;}
function profiles(run,enemies,hard){
  const bonuses=teamBonuses(run);
  return Object.fromEntries([...run.team.map(c=>[c.id,{hp:adventureHp(c),damage:c.damage.map((v,i)=>v+bonuses.damage[i]),shield:c.shield,pointHp:c.pointHp}]),
    ...enemies.map(c=>[c.id,{hp:CARD[c.cardId].hp,damage:[hard.damage,hard.damage],shield:hard.shield,pointHp:hard.pointHp}])]);
}
function beginEncounter(run,mode){
  if(mode==='point'&&run.team.length<5)return fail(run,'触发拼点时小队不足5张，冒险失败。');
  if(!run.team.length)return fail(run,'小队已无可用谱印。');
  if(mode==='battle'&&!run.team.some(c=>adventureHp(c)>0))return fail(run,'本节点没有可出战的队员，冒险失败。');
  const rng=nodeRng(run),isFinal=run.node.type==='final',isElite=elite(run.node)||isFinal;
  const pool=CARDS.filter(c=>isElite?c.tier==='高阶':['中阶','高阶'].includes(c.tier));
  check(pool.length>0,'当前卡池缺少符合阶位的敌方卡牌');
  // Sampling with replacement supports a small high-tier pool, with distinct instances.
  const count=mode==='point'?5:(ADVENTURE_CONFIG.enemyCounts[run.node.type]??2);
  const enemies=Array.from({length:count},(_,i)=>({id:`enemy-${run.seed}-${run.node.id}-${i}`,cardId:choose(pool,rng).id}));
  const hard={shield:isFinal?20:isElite?10:0,damage:isFinal?5:0,pointHp:isElite?20:0};
  const match=createMatch(mode,[run.team,enemies]);
  match.difficulty='hard';match.controls=['human','ai'];match.playerNames=['探索者',isFinal?'终点守卫':isElite?'精英探索者':'群岛探索者'];
  const bonuses=teamBonuses(run);
  match.adventure={profiles:profiles(run,enemies,hard),teamDamage:[0,0],teamShield:[bonuses.shield,0],teamPointHp:[bonuses.pointHp,0],mechanisms:[...run.mechanisms],lightActive:hasMechanism(run,'light')&&run.team.length<=6};
  if(mode==='battle')match.expedition={limits:[ADVENTURE_CONFIG.playerLimits[run.node.type]??3,count],queue:enemies.map(c=>c.id),roster:structuredClone(enemies),units:[[],[]],out:[[],[]],defeated:[[],[]],escaped:[[],[]]};
  run.enemyBuff=isFinal?'终点：开场护盾20、技能直接伤害＋5':isElite?(mode==='battle'?'精英：开场护盾10':'精英：最大HP比较值＋20'):'普通：无额外强化';
  run.match=match;run.status='encounter';return run;
}
export function enterAdventureNode(run,id){
  check(availableNodes(run).some(n=>n.id===id),'请选择连线可达的下一层节点');
  const next=structuredClone(run);next.node=next.map.flat().find(n=>n.id===id);next.offers=[];next.lastEvent=null;
  if(next.node.type==='event')return enterRandomEvent(next);
  if(next.node.type==='merchant'){next.status='merchant';next.shop=merchantStock(next);return next;}
  if(next.node.type==='rest'){
    for(const c of next.team){c.hp=CARD[c.cardId].hp;c.rest=2;}
    next.history.push(`第${next.node.floor}层：全队恢复（不补回已失去的卡）`);return finishNode(next,null);
  }
  return beginEncounter(next,next.node.type.includes('point')?'point':'battle');
}
function finishNode(run,result){
  check(!run.completed.includes(run.node.id),'该节点已结算');
  run.completed.push(run.node.id);run.floor=run.node.floor;run.position=run.node.id;
  if(!run.team.length)return fail(run,'小队已无可用谱印。');
  if(run.node.type==='final'){
    run.status=result===0?'won':'lost';run.reason=result===0?'赢得终点挑战，冒险通关！':'未赢得终点挑战，本次冒险未通关。';clearAdventureGold(run);return run;
  }
  run.status='map';return run;
}
function restTeam(run,played=[]){
  for(const c of run.team){
    if(played.includes(c.id))c.rest=0;
    else c.rest=Math.min(2,c.rest+1);
    if(c.rest>=2)c.hp=CARD[c.cardId].hp;
  }
}
function enterRandomEvent(next){
  const kind=next.node.event;check(ADVENTURE_EVENTS.includes(kind),'未知随机事件');
  next.node.fromEvent=true;next.node.type=kind;delete next.node.event;
  next.lastEvent={floor:next.node.floor,kind,text:`随机事件揭晓：${NODE_LABELS[kind]}`};
  next.history.push(`第${next.node.floor}层：${next.lastEvent.text}`);
  if(['battle','point'].includes(kind))return beginEncounter(next,kind);
  if(kind==='merchant'){next.status='merchant';next.shop=merchantStock(next);return next;}
  if(kind==='heal'){
    const c=[...next.team].sort((a,b)=>adventureHp(a)/CARD[a.cardId].hp-adventureHp(b)/CARD[b.cardId].hp)[0];
    const before=c?adventureHp(c):0;if(c)c.hp=Math.min(CARD[c.cardId].hp,before+30);
    next.lastEvent.text=c?`疗愈泉：${CARD[c.cardId].name}恢复${c.hp-before}HP`:'疗愈泉：小队无需疗伤';
  }else if(kind==='rest'){
    for(const c of next.team){c.hp=CARD[c.cardId].hp;c.rest=2;}
    next.lastEvent.text='静谧营地：全队恢复满血，不补回已失去的卡';
  }else if(kind==='potion'){
    next.potions++;next.lastEvent.text='遗落补给：获得1瓶疗伤药，可在节点之间使用';
  }
  next.history.push(`第${next.node.floor}层：${next.lastEvent.text}`);
  restTeam(next);return finishNode(next,null);
}
const normalRewards=['damage0','damage1','shield','point','potion'];
export function rewardOffers(run){
  const options=elite(run.node)?['relic-damage','relic-shield','relic-point']:normalRewards;
  const available=options.filter(kind=>rewardAvailable(run,kind));
  const mechanisms=shuffled(mechanismKinds().filter(kind=>rewardAvailable(run,kind)),nodeRng(run));
  const picked=[...mechanisms.slice(0,elite(run.node)?2:1),...shuffled(available,nodeRng(run))].slice(0,3);
  while(picked.length<3)picked.push('potion');
  return picked;
}
export function settleAdventureEncounter(run){
  check(run.version===2&&run.status==='encounter'&&run.match?.status==='finished','当前挑战尚未结束');
  const next=structuredClone(run),old=new Map(next.team.map(c=>[c.id,c]));
  return settleEncounter(next,next.match,old);
}
export function advanceAdventureMatch(run,action,rng=Math.random){
  check(run.status==='encounter','当前不在挑战中');const next=structuredClone(run);
  next.match=dispatch(next.match,action,rng);return next;
}
export const REWARD_LABELS={damage0:'全队技能一直接伤害＋5（基础强化合计上限＋15）',damage1:'全队技能二直接伤害＋5（基础强化合计上限＋15）',shield:'全队首次登场护盾＋10（基础强化合计上限30）',point:'全队拼点最大HP比较值＋10（基础强化合计上限＋30）',potion:'获得1瓶疗伤药，节点之间恢复目标最大HP的40%',
  'relic-damage':'锐锋遗物：全队技能直接伤害＋5（全队上限＋15）','relic-shield':'护航遗物：全队开场护盾＋10（全队上限30）','relic-point':'衡量遗物：全队拼点HP比较值＋10（全队上限＋30）'};
export function takeAdventureReward(run,kind){
  check(['opening','reward'].includes(run.status)&&run.offers.includes(kind),'请选择本次提供的奖励');const next=structuredClone(run);
  if(mechanismKey(kind)){check(rewardAvailable(next,kind),'该机制已经获得');next.mechanisms.push(mechanismKey(kind));}
  else if(kind==='potion')next.potions++;
  else if(kind.startsWith('relic-')){
    const key={damage:'damage',shield:'shield',point:'pointHp'}[kind.slice(6)],step=key==='damage'?5:10,cap=key==='damage'?15:30;
    check(next.relics[key]<cap,'该遗物已达上限');next.relics[key]=Math.min(cap,next.relics[key]+step);
  }else applyTeamUpgrade(next,kind);
  next.history.push(`选择强化：${teamRewardLabel(kind)}`);next.offers=[];next.status='map';return next;
}
export function skipAdventureReward(run){check(run.status==='reward','开局必须选择一个机制强化');const next=structuredClone(run);next.offers=[];next.status='map';next.history.push('放弃本次强化奖励');return next;}
export function useAdventurePotion(run,id){
  check(['map','merchant'].includes(run.status)&&run.potions>0,'当前不能使用疗伤药');const next=structuredClone(run),c=next.team.find(c=>c.id===id);check(c,'该队员不在小队中');
  check(adventureHp(c)<CARD[c.cardId].hp,'该队员已经满血');const kit=hasMechanism(next,'kit'),healing=Math.ceil(CARD[c.cardId].hp*(kit?0.6:ADVENTURE_CONFIG.potionHealingRatio));c.hp=Math.min(CARD[c.cardId].hp,adventureHp(c)+healing);next.potions--;
  if(kit){const other=next.team.filter(v=>v.id!==id&&adventureHp(v)<CARD[v.cardId].hp).sort((a,b)=>adventureHp(a)/CARD[a.cardId].hp-adventureHp(b)/CARD[b.cardId].hp||a.id.localeCompare(b.id))[0];if(other){const extra=Math.ceil(CARD[other.cardId].hp*0.3);other.hp=Math.min(CARD[other.cardId].hp,adventureHp(other)+extra);}}
  return next;
}
export function abandonAdventure(run){check(!['won','lost'].includes(run.status),'冒险已结束');return fail(structuredClone(run),'已主动放弃本次冒险。');}
export function awardAdventurePack(session){
  const r=session.adventure;
  if(!r||r.status!=='won'||r.packAwarded)return session;
  const next=grantSupplyPacks(session,5);next.adventure.packAwarded=true;return next;
}
export function perfectAdventureVictory(match){
  if(match.status!=='finished'||match.winner!==0)return false;
  if(match.mode==='point')return match.rounds.length===5&&match.rounds.every(r=>r.kind==='win'&&r.winner===0);
  const t=match.expedition;
  return Boolean(t&&t.units[0].length===1&&!t.out[0].length&&!t.escaped[1].length&&t.defeated[1].length===t.roster.length);
}
export function claimAdventureBonus(session,nodeId){
  const reward=session.adventure?.bonusRewards?.find(r=>r.nodeId===nodeId&&r.status==='pending');
  check(reward,'当前没有可领取的补给包');
  const next=grantSupplyPacks(session,1),r=next.adventure;r.bonusRewards.find(b=>b.nodeId===nodeId).status='claimed';
  r.history.push(`第${Number(nodeId.split('-')[0])}层：领取1个补给包`);return awardAdventurePack(next);
}

export function teamBonuses(run,{mechanisms=true}={}){
  const light=mechanisms&&hasMechanism(run,'light')&&run.team.length<=6;
  return {damage:[0,1].map(i=>Math.min(ADVENTURE_CONFIG.skillCap,(run.boosts?.damage[i]??0)+(run.relics?.damage??0))+(light?10:0)),shield:Math.min(ADVENTURE_CONFIG.shieldCap,(run.boosts?.shield??0)+(run.relics?.shield??0))+(light?10:0),pointHp:Math.min(ADVENTURE_CONFIG.pointCap,(run.boosts?.pointHp??0)+(run.relics?.pointHp??0))+(light?20:0)};
}
export function teamRewardLabel(kind){if(mechanismKey(kind))return MECHANISMS[mechanismKey(kind)].name;return ({damage0:'全队技能一直接伤害＋5',damage1:'全队技能二直接伤害＋5',shield:'全队首次登场护盾＋10',point:'全队拼点HP比较值＋10'})[kind]??REWARD_LABELS[kind];}
function rewardAvailable(run,kind){
  if(mechanismKey(kind))return Boolean(MECHANISMS[mechanismKey(kind)]&&!hasMechanism(run,mechanismKey(kind)));
  if(kind==='potion')return true;
  const b=teamBonuses(run,{mechanisms:false});
  return kind==='shield'||kind==='relic-shield'?b.shield<30:kind==='point'||kind==='relic-point'?b.pointHp<30:kind==='relic-damage'?b.damage.some(v=>v<15):b.damage[Number(kind.at(-1))]<15;
}
function applyTeamUpgrade(run,kind){
  check(rewardAvailable(run,kind),'该小队强化已达试玩上限');
  if(kind==='shield')run.boosts.shield=Math.min(30,run.boosts.shield+10);
  else if(kind==='point')run.boosts.pointHp=Math.min(30,run.boosts.pointHp+10);
  else run.boosts.damage[Number(kind.at(-1))]=Math.min(15,run.boosts.damage[Number(kind.at(-1))]+5);
}
function offerCards(run,cards,kind){
  if(['lost','won'].includes(run.status)||!cards.length)return run;
  run.pendingCards=cards.map(c=>({id:c.id,cardId:c.cardId}));run.lootKind=kind;
  if(kind==='all')while(run.team.length<8&&run.pendingCards.length)run.team.push(member(run.pendingCards.shift()));
  if(run.pendingCards.length){run.afterLoot=run.status;run.status='loot';}
  return run;
}
export function takeAdventureCard(run,id,{replaceId=null,skip=false}={}){
  check(run.version>=2&&run.status==='loot','当前没有待整理的新卡');
  const next=structuredClone(run),card=next.pendingCards.find(c=>c.id===id);check(card,'请选择本次可获得的新卡');
  if(!skip){
    if(next.team.length>=8){const index=next.team.findIndex(c=>c.id===replaceId);check(index>=0,'冒险小队已满，请选择一名队员替换或放弃新卡');next.team.splice(index,1);}
    next.team.push(member(card));next.history.push(`招募${CARD[card.cardId].name}${replaceId?'，替换一名队员':''}`);
  }
  next.pendingCards=next.lootKind==='choice'?[]:next.pendingCards.filter(c=>c.id!==id);
  if(!next.pendingCards.length){next.status=next.afterLoot;delete next.afterLoot;}
  return next;
}
function settleEncounter(next,match,old){
  const context=match.battle?.adventure,played=context?.played[0]??[];
  next.team=match.inventories[0].filter(c=>old.has(c.id)).map(c=>old.get(c.id));
  if(context)for(const c of next.team)if(played.includes(c.id))c.hp=Math.max(0,Math.min(CARD[c.cardId].hp,context.memory[c.id]??c.hp));
  restTeam(next,played);
  const won=match.mode==='battle'?(match.expedition?.defeated[1]??[]):match.transfers.filter(t=>t.from===1&&t.to===0).map(t=>({id:t.id,cardId:t.cardId}));
  const extra=hasMechanism(next,'wager')&&match.mode==='point'?match.rounds.filter(r=>r.kind==='win'&&r.winner===0&&r.comparison.numbers[0]<r.comparison.numbers[1]).length*10:0;
  const baseCoins=won.length*ADVENTURE_CONFIG.goldPerCard;next.gold=(next.gold??0)+baseCoins;next.goldEarned=(next.goldEarned??0)+baseCoins;
  const savingsBonus=match.winner===0&&hasMechanism(next,'savings')?Math.floor(next.gold/50)*10:0;
  if(savingsBonus){next.gold+=savingsBonus;next.goldEarned+=savingsBonus;}
  const coins=baseCoins+extra;next.gold=(next.gold??0)+extra;next.goldEarned=(next.goldEarned??0)+extra;
  if(match.winner===0&&hasMechanism(next,'reserve')&&match.mode==='battle'&&(match.expedition?.units?.[0]?.length??0)<(match.expedition?.limits?.[0]??0)){
    const unused=next.team.filter(c=>!(context?.played[0]??[]).includes(c.id)&&adventureHp(c)<CARD[c.cardId].hp).sort((a,b)=>adventureHp(a)/CARD[a.cardId].hp-adventureHp(b)/CARD[b.cardId].hp||a.id.localeCompare(b.id))[0];
    if(unused)unused.hp=Math.min(CARD[unused.cardId].hp,adventureHp(unused)+Math.ceil(CARD[unused.cardId].hp*0.3));
  }
  if(match.winner===0&&hasMechanism(next,'supply')&&['elite-battle','elite-point'].includes(next.node.type))next.potions++;
  next.lastSettlement={mode:match.mode,winner:match.winner,earnedGold:coins+savingsBonus,bonusGold:extra+savingsBonus,cardCount:won.length};
  next.history.push(`第${next.node.floor}层：${NODE_LABELS[next.node.type]}${match.winner===0?'胜利':match.winner===1?'失利':'平局'}，实际${match.mode==='battle'?'击败':'赢取'}${won.length}张，获得${coins+savingsBonus}金币`);
  finishNode(next,match.winner);
  if(next.status==='map'&&match.winner===0){next.offers=rewardOffers(next);next.status='reward';}
  if(next.node.type!=='final'&&(match.mode==='point'||match.winner===0))offerCards(next,won,match.mode==='battle'?'choice':'all');
  let rewardHash=next.seed^Math.imul(next.node.floor,0x9e3779b9)^Math.imul(next.node.column+1,0x85ebca6b);
  rewardHash=Math.imul(rewardHash^(rewardHash>>>16),0x85ebca6b);rewardHash=Math.imul(rewardHash^(rewardHash>>>13),0xc2b2ae35);rewardHash^=rewardHash>>>16;
  if(perfectAdventureVictory(match)&&(rewardHash>>>0)/4294967296<.5){
    next.bonusRewards.push({status:'pending',nodeId:next.node.id});
  }
  return next;
}
function merchantStock(run){
  const rng=nodeRng(run),cards=shuffled(CARDS,rng).slice(0,3);
  const upgrades=shuffled([...mechanismKinds(),...normalRewards.filter(k=>k!=='potion')].filter(k=>rewardAvailable(run,k)),rng).slice(0,3);
  while(upgrades.length<3)upgrades.push('potion');
  return [...cards.map((c,i)=>({id:`shop-card-${run.node.id}-${i}`,type:'card',cardId:c.id,price:ADVENTURE_CONFIG.shopCardPrices[c.tier],sold:false})),
    {id:`shop-potion-${run.node.id}`,type:'potion',price:ADVENTURE_CONFIG.shopPotionPrice,sold:false},
    ...upgrades.map((kind,i)=>({id:`shop-upgrade-${run.node.id}-${i}`,type:'upgrade',kind,price:mechanismKey(kind)?40:kind==='potion'?15:30,sold:false}))];
}
export function buyAdventureItem(run,itemId,replaceId=null){
  check(run.version>=2&&run.status==='merchant','当前不在商人处');
  const next=structuredClone(run),item=next.shop.find(i=>i.id===itemId);check(item&&!item.sold&&!item.closed,'该商品已售出或不存在');const discount=hasMechanism(next,'voucher')?10:0;const price=Math.max(0,item.price-discount);check(next.gold>=price,'金币不足');
  if(item.type==='card'){
    if(next.team.length>=8){const index=next.team.findIndex(c=>c.id===replaceId);check(index>=0,'冒险小队已满，请先选择替换的队员');next.team.splice(index,1);}
    next.team.push(member({id:`bought-${next.seed}-${item.id}`,cardId:item.cardId}));
  }else if(item.type==='potion')next.potions++;
  else {check(!next.shop.some(i=>i.type==='upgrade'&&i.sold),'本店已经选择过强化');if(mechanismKey(item.kind)){check(rewardAvailable(next,item.kind),'该机制已经获得');next.mechanisms.push(mechanismKey(item.kind));}else if(item.kind==='potion')next.potions++;else applyTeamUpgrade(next,item.kind);for(const i of next.shop)if(i.type==='upgrade'&&i.id!==item.id)i.closed=true;}
  next.gold-=price;item.sold=true;next.history.push(`商人交易：${item.type==='card'?CARD[item.cardId].name:item.type==='potion'?'疗伤药':teamRewardLabel(item.kind)}，花费${price}金币`);
  return next;
}
export function leaveAdventureMerchant(run){
  check(run.status==='merchant','当前不在商人处');const next=structuredClone(run);restTeam(next);next.history.push(`第${next.node.floor}层：离开商人，全队休息一次`);return finishNode(next,null);
}
