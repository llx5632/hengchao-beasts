import {CARDS,CARD} from './data.js';
import {createMatch,dispatch,shuffled} from './engine.js';
import {grantSupplyPacks} from './supply.js';

// First-playtest values. They are overlays, not changes to collectible cards.
export const ADVENTURE_CONFIG=Object.freeze({floors:12,width:3,starters:6,eliteLimit:3,pointLimit:4,
  skillStep:5,skillCap:15,shieldStep:10,shieldCap:30,pointStep:10,pointCap:30,potionHealing:30,
  eliteShield:20,eliteDamage:5,elitePointHp:20,finalShield:40,finalDamage:10});
export const NODE_LABELS={battle:'普通战斗',point:'普通拼点','elite-battle':'精英战斗','elite-point':'精英拼点',event:'随机事件',rest:'全队恢复',final:'终点挑战'};
const check=(ok,message)=>{if(!ok)throw new Error(message);};
export function seededRandom(seed){let n=seed>>>0;return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};}
const choose=(items,rng)=>items[Math.min(items.length-1,Math.floor(rng()*items.length))];
const elite=node=>node.type.startsWith('elite-');
export function generateAdventureMap(seed){
  const rng=seededRandom(seed),map=[];
  for(let floor=1;floor<=12;floor++){
    const width=floor>=11?1:3;
    const nodes=Array.from({length:width},(_,column)=>{
      let type='battle';
      if([2,5,8,10].includes(floor))type=choose(['battle','point',...([5,8,10].includes(floor)?['elite-battle','elite-point']:[])],rng);
      if([3,6,9].includes(floor))type=choose(['battle','event','event'],rng);
      if(floor===6&&column===Math.floor(seed%3))type='rest';
      if(floor===11)type='rest';if(floor===12)type='final';
      return {id:`${floor}-${column}`,floor,column,type,next:[],event:choose(['recruit','heal','battle','point'],rng)};
    });
    map.push(nodes);
  }
  for(const row of map)for(const node of row){
    if(node.floor===12)continue;
    const next=map[node.floor];
    const columns=next.length===1?[0]:[node.column,node.column+(rng()<.5?-1:1)].filter(c=>c>=0&&c<next.length);
    node.next=[...new Set(columns)].map(c=>next[c].id);
  }
  return map;
}
export function validateAdventureMap(map){
  check(map.length===12&&map[10].length===1&&map[10][0].type==='rest'&&map[11].length===1&&map[11][0].type==='final','地图缺少固定恢复或终点');
  const nodes=new Map(map.flat().map(n=>[n.id,n])),counts=new Map();
  for(const row of map)for(const n of row){
    check(n.floor===12||n.next.length>0,'路线存在死路');
    const parents=map[n.floor-2]?.filter(p=>p.next.includes(n.id))??[];
    check(n.floor===1||parents.length>0,'存在不可达节点');
    for(const id of n.next)check(nodes.get(id)?.floor===n.floor+1,'路线必须逐层前进');
    const prior=parents.map(p=>counts.get(p.id));
    const e=(prior.length?Math.max(...prior.map(c=>c.elites)):0)+(elite(n)?1:0);
    const p=(prior.length?Math.max(...prior.map(c=>c.points)):0)+(n.type.includes('point')?1:0);
    check(e<=3&&p<=4,'路线超过精英或明确拼点数量限制');counts.set(n.id,{elites:e,points:p});
  }
  return true;
}
function member(instance){return {...instance,hp:CARD[instance.cardId].hp,rest:2,damage:[0,0],shield:0,pointHp:0};}
export function createAdventure(inventory,ids,seed=Date.now()>>>0){
  check(Array.isArray(ids)&&ids.length===6&&new Set(ids).size===6,'请选择6张实际持有的谱印');
  const selected=ids.map(id=>inventory.find(c=>c.id===id));check(selected.every(c=>c&&CARD[c.cardId]),'只能带入当前持有的谱印');
  const map=generateAdventureMap(seed);validateAdventureMap(map);
  return {version:1,id:`adventure-${seed}-${ids.join('-')}`,seed,status:'map',floor:0,position:null,map,
    team:selected.map(member),match:null,node:null,completed:[],history:[],potions:0,relics:{damage:0,shield:0,pointHp:0},offers:[],packAwarded:false};
}
export function availableNodes(run){return run.status!=='map'?[]:run.floor===0?run.map[0]:run.map.flat().filter(n=>run.map.flat().find(p=>p.id===run.position)?.next.includes(n.id));}
export function adventureHp(card){return card.rest>=2?CARD[card.cardId].hp:card.hp;}
const nodeRng=run=>seededRandom((run.seed+run.node.floor*1297+run.node.column*53)>>>0);
function fail(run,reason){run.status='lost';run.reason=reason;return run;}
function profiles(run,enemies,hard){
  return Object.fromEntries([...run.team.map(c=>[c.id,{hp:adventureHp(c),damage:c.damage,shield:c.shield,pointHp:c.pointHp}]),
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
  const enemies=Array.from({length:mode==='point'?5:1},(_,i)=>({id:`enemy-${run.seed}-${run.node.id}-${i}`,cardId:choose(pool,rng).id}));
  const hard={shield:isFinal?40:isElite?20:0,damage:isFinal?10:isElite?5:0,pointHp:isElite?20:0};
  const match=createMatch(mode,[run.team,enemies]);
  match.difficulty='hard';match.controls=['human','ai'];match.playerNames=['探索者',isFinal?'终点守卫':isElite?'精英探索者':'群岛探索者'];
  match.adventure={profiles:profiles(run,enemies,hard),teamDamage:[run.relics.damage,0],teamShield:[run.relics.shield,0],teamPointHp:[run.relics.pointHp,0]};
  run.enemyBuff=isFinal?'终点：开场护盾40、技能直接伤害＋10':isElite?(mode==='battle'?'精英：开场护盾20、技能直接伤害＋5':'精英：最大HP比较值＋20'):'普通：无额外强化';
  run.match=match;run.status='encounter';return run;
}
export function enterAdventureNode(run,id){
  check(availableNodes(run).some(n=>n.id===id),'请选择连线可达的下一层节点');
  const next=structuredClone(run);next.node=next.map.flat().find(n=>n.id===id);next.offers=[];
  if(next.node.type==='event'){next.status='event';return next;}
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
    run.status=result===0?'won':'lost';run.reason=result===0?'赢得终点挑战，冒险通关！':'未赢得终点挑战，本次冒险未通关。';return run;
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
export function resolveAdventureEvent(run,investigate){
  check(run.status==='event','当前没有待处理事件');const next=structuredClone(run);
  if(!investigate){next.history.push(`第${next.node.floor}层：谨慎离开事件`);restTeam(next);return finishNode(next,null);}
  const kind=next.node.event;
  if(['battle','point'].includes(kind))return beginEncounter(next,kind);
  if(kind==='recruit'){
    const card=choose(CARDS,nodeRng(next));next.team.push(member({id:`recruit-${next.seed}-${next.node.id}`,cardId:card.id}));
    next.history.push(`第${next.node.floor}层：调查获得${card.name}，仅本次冒险使用`);
  }else{
    const c=[...next.team].sort((a,b)=>adventureHp(a)/CARD[a.cardId].hp-adventureHp(b)/CARD[b.cardId].hp)[0];
    if(c)c.hp=Math.min(CARD[c.cardId].hp,adventureHp(c)+30);
    next.history.push(`第${next.node.floor}层：泉边休憩，伤势最重的队员恢复30HP`);
  }
  restTeam(next);return finishNode(next,null);
}
const normalRewards=['damage0','damage1','shield','point','potion'];
export function rewardOffers(run){
  const options=elite(run.node)?['relic-damage','relic-shield','relic-point']:normalRewards;
  const available=options.filter(kind=>kind==='potion'||kind.startsWith('relic-')||run.team.some(c=>kind==='shield'?c.shield<30:kind==='point'?c.pointHp<30:c.damage[Number(kind.at(-1))]<15));
  return shuffled(available,nodeRng(run)).slice(0,3);
}
export function settleAdventureEncounter(run){
  check(run.status==='encounter'&&run.match?.status==='finished','当前挑战尚未结束');
  const next=structuredClone(run),match=next.match,old=new Map(next.team.map(c=>[c.id,c]));
  next.team=match.inventories[0].map(c=>old.get(c.id)??member({id:c.id,cardId:c.cardId}));
  const context=match.battle?.adventure,played=context?.played[0]??[];
  if(context)for(const c of next.team)if(played.includes(c.id))c.hp=Math.max(0,Math.min(CARD[c.cardId].hp,context.memory[c.id]??c.hp));
  restTeam(next,played);
  next.history.push(`第${next.node.floor}层：${NODE_LABELS[next.node.type]}${match.winner===0?'胜利':match.winner===1?'失利':'平局'}，小队${next.team.length}张`);
  const ended=finishNode(next,match.winner);
  if(ended.status==='map'&&match.winner===0){ended.offers=rewardOffers(ended);ended.status='reward';}
  return ended;
}
export function advanceAdventureMatch(run,action,rng=Math.random){
  check(run.status==='encounter','当前不在挑战中');const next=structuredClone(run);
  next.match=dispatch(next.match,action,rng);return next;
}
export const REWARD_LABELS={damage0:'技能一直接伤害＋5（单卡上限＋15）',damage1:'技能二直接伤害＋5（单卡上限＋15）',shield:'开场护盾＋10（单卡上限30）',point:'拼点最大HP比较值＋10（单卡上限＋30）',potion:'获得1瓶疗伤药，节点之间恢复30HP',
  'relic-damage':'锐锋遗物：全队技能直接伤害＋5（全队上限＋15）','relic-shield':'护航遗物：全队开场护盾＋10（全队上限30）','relic-point':'衡量遗物：全队拼点HP比较值＋10（全队上限＋30）'};
export function takeAdventureReward(run,kind,instanceId){
  check(run.status==='reward'&&run.offers.includes(kind),'请选择本次提供的奖励');const next=structuredClone(run);
  if(kind==='potion')next.potions++;
  else if(kind.startsWith('relic-')){
    const key={damage:'damage',shield:'shield',point:'pointHp'}[kind.slice(6)],step=key==='damage'?5:10,cap=key==='damage'?15:30;
    check(next.relics[key]<cap,'该遗物已达上限');next.relics[key]=Math.min(cap,next.relics[key]+step);
  }else{
    const c=next.team.find(c=>c.id===instanceId);check(c,'请选择小队中的奖励对象');
    if(kind==='shield'){check(c.shield<30,'该卡护盾强化已满');c.shield=Math.min(30,c.shield+10);}
    else if(kind==='point'){check(c.pointHp<30,'该卡拼点强化已满');c.pointHp=Math.min(30,c.pointHp+10);}
    else{const i=Number(kind.at(-1));check(c.damage[i]<15,'该技能强化已满');c.damage[i]=Math.min(15,c.damage[i]+5);}
  }
  next.history.push(`选择奖励：${REWARD_LABELS[kind]}`);next.offers=[];next.status='map';return next;
}
export function useAdventurePotion(run,id){
  check(run.status==='map'&&run.potions>0,'当前不能使用疗伤药');const next=structuredClone(run),c=next.team.find(c=>c.id===id);check(c,'该队员不在小队中');
  check(adventureHp(c)<CARD[c.cardId].hp,'该队员已经满血');c.hp=Math.min(CARD[c.cardId].hp,adventureHp(c)+30);next.potions--;return next;
}
export function abandonAdventure(run){check(!['won','lost'].includes(run.status),'冒险已结束');return fail(structuredClone(run),'已主动放弃本次冒险。');}
export function awardAdventurePack(session){
  if(session.adventure?.status!=='won'||session.adventure.packAwarded)return session;
  const next=grantSupplyPacks(session,1);next.adventure.packAwarded=true;return next;
}
