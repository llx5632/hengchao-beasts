import {adventurePointCard,adventureDamageBonus,adventureAffinity} from './adventure-rules.js';
import { CARD, METRICS, POINT_NUMBERS, pointMetricIndex } from './data.js';
import { resolveCombatAction, combatStatusKey, combatStatusValue, applyRpsLoss, resolveDeclaredHand, declaredStrikeBonus, RPS_HAND_NAMES, battleActions, twinDamageMultiplier, combatOutcomes, pursuitBonus, twinBloodBonus, overloadBonus, coolingMultiplier, percentMaxHpBonus, retreatTradeBonus, shieldStrikeBonus } from './combat.js';

export const DIFFICULTIES=Object.freeze({
  easy:{label:'简单',description:'随机选卡、选点和猜拳，使用基础行动判断。'},
  hard:{label:'高难度',description:'预判出点争取优势，结合局势运用技能与撤退。'},
});
export const normalizeDifficulty=value=>value==='hard'?'hard':'easy';
const randomItem=(items,rng)=>items[Math.min(items.length-1,Math.floor(rng()*items.length))];

function publicPointHistory(match) {
  if(match.pointHistory)return match.pointHistory;
  return [...match.rounds.flatMap(r=>r.comparison?[r.comparison.numbers]:[]),...(match.point?.comparisons??[]).map(c=>c.numbers)];
}

export function publicPointOpponents(match,player) {
  const other=1-player;
  if(match.point.revealed)return [adventurePointCard(match,match.point.cards[other],other)];
  const played=new Set(match.rounds.flatMap(r=>r.cards.map(c=>c.id)));
  // Older matches without a roster retain their original public-collection estimate.
  const publicCards=match.lineups?.[other]??match.inventories[other];
  return publicCards.filter(c=>!played.has(c.id)).map(c=>adventurePointCard(match,c,other));
}
export function hardPointAction(match,player,rng=Math.random) {
  const own=adventurePointCard(match,match.point.cards[player],player), other=1-player;
  let candidates=publicPointOpponents(match,player);
  if(!candidates.length)candidates=[own];
  const advantages=METRICS.map(metric=>candidates.reduce((sum,c)=>sum+Math.sign(metric.read(own)-metric.read(c)),0)/candidates.length);
  const counts=Array(POINT_NUMBERS.length).fill(1);
  for(const numbers of publicPointHistory(match).slice(-18))counts[numbers[other]]++;
  const total=counts.reduce((sum,n)=>sum+n,0);
  const values=POINT_NUMBERS.map(value=>counts.reduce((sum,n,j)=>{
    const metric=pointMetricIndex(value+POINT_NUMBERS[j]);
    return sum+n/total*(metric===null?0:advantages[metric]);
  },0));
  const best=Math.max(...values);
  const bestNumbers=values.flatMap((value,i)=>Math.abs(value-best)<1e-9?[POINT_NUMBERS[i]]:[]);
  const choices=rng()<.12?POINT_NUMBERS:bestNumbers;
  return {type:'point',player,value:randomItem(choices,rng)};
}

export function hardBattleAction(match,player,rng=Math.random) {
  const other=1-player, memo=new Map();
  const pending=match.phase==='dice-choice'?match.battle.dicePending:null;
  const actions=pending?[{type:'dice-keep'},{type:'dice-reroll'}]:battleActions(match.battle,player);
  // Evaluate both possible private choices with equal prior; never inspect the real choice.
  const beliefs=match.battle.prediction?.[other]?['attack','retreat'].map(choice=>({...match.battle,prediction:match.battle.prediction.map((v,p)=>p===other?choice:v)})):[match.battle];
  const heuristic=state=>{
    const damage=state.cards.map((id,p)=>Math.max(...CARD[id].skills.map((s,index)=>(adventureDamageBonus(state,p,index)+s.damage*(s.effect==='dice'?4.25:1)+pursuitBonus(state,p,s)+twinBloodBonus(state,p,s)+overloadBonus(state,p,s)+retreatTradeBonus(state,p,s)+shieldStrikeBonus(state,p,s)+declaredStrikeBonus(state,p,s)+percentMaxHpBonus(CARD[state.cards[1-p]].hp,s))*twinDamageMultiplier(s,CARD[state.cards[1-p]].element)*adventureAffinity(state,p)*coolingMultiplier(state,1-p))));
    return 1/(1+Math.exp(-.8*(state.hp[player]/damage[other]-state.hp[other]/damage[player]+combatStatusValue(state,player)/Math.max(...damage))));
  };
  function afterAction(state,actor,action,depth) {
    if(action.type==='dice-keep')return afterAction(state,actor,{type:'attack',skill:pending.skill,die:pending.first},depth);
    if(action.type==='dice-reroll')return [1,2,3,4,5,6].reduce((sum,die)=>sum+afterAction(state,actor,{type:'attack',skill:pending.skill,die},depth),0)/6;
    const results=combatOutcomes(state,actor,action),values=results.map(result=>result.finished?(result.winner===null?.5:result.winner===player?1:0):depth===0?heuristic(result.state):nextTurn(result.state,depth-1));
    const mean=values.reduce((a,b)=>a+b,0)/values.length;
    return values.length===1?mean:values.reduce((sum,v)=>sum+(actor===player?Math.max(v,mean):Math.min(v,mean)),0)/6;
  }
  function nextTurn(state,depth) {
    const key=`${depth}:${state.hp.join(',')}:${state.remaining.join(',')}:${combatStatusKey(state)}`;
    if(memo.has(key))return memo.get(key);
    // With random, independent hands, a declared hand matches one third of wins.
    const decide=(next,actor,optimize)=>optimize(...battleActions(next,actor).map(a=>afterAction(next,actor,a,depth)));
    const valueIfWinner=(actor,optimize)=>{
      const afterLoss=applyRpsLoss(state,1-actor);
      if(!state.declaredHand?.some(Boolean))return decide(afterLoss,actor,optimize);
      const plain=decide(resolveDeclaredHand(afterLoss,actor,false),actor,optimize);
      if(!state.declaredHand[actor])return plain;
      const enhanced=decide(resolveDeclaredHand(afterLoss,actor,true),actor,optimize);
      return (2*plain+enhanced)/3;
    };
    const mine=valueIfWinner(player,Math.max),theirs=valueIfWinner(other,Math.min);
    // Ties replay: either side has equal chance of the next action.
    const value=(mine+theirs)/2;
    memo.set(key,value);
    return value;
  }
  const values=actions.map(a=>beliefs.reduce((sum,state)=>sum+afterAction(state,player,a,match.battle.cards.some(id=>CARD[id].skills.some(s=>s.effect==='dice'))?2:4),0)/beliefs.length);
  const best=Math.max(...values);
  const candidates=actions.filter((_,i)=>Math.abs(values[i]-best)<1e-9);
  const gain=action=>{
    if(action.type==='retreat')return .1;
    if(action.type==='dice-keep'||action.type==='dice-reroll')return action.type==='dice-keep'?.001:0;
    if(CARD[match.battle.cards[player]].skills[action.skill].effect==='dice')return combatOutcomes(match.battle,player,action).reduce((sum,r)=>sum+match.battle.hp[other]-r.state.hp[other],0)/6;
    return beliefs.reduce((sum,state)=>{const next=resolveCombatAction(state,player,action).state;
      return sum+state.hp[other]-next.hp[other]+next.hp[player]-state.hp[player]+5*(next.remaining[other]-state.remaining[other])+combatStatusValue(next,player)-combatStatusValue(state,player)-2*(next.remaining[player]-state.remaining[player]);},0)/beliefs.length;
  };
  const bestGain=Math.max(...candidates.map(gain));
  const chosen=randomItem(candidates.filter(a=>Math.abs(gain(a)-bestGain)<1e-9),rng);
  if(chosen.declaredHand){chosen.declaredHand=randomItem(Object.keys(RPS_HAND_NAMES),rng);}
  return {...chosen,player};
}
