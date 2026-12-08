import {CARD} from './data.js';

// A node is one battle. Only the active pair uses the ordinary combat resolver.
export function teamBattleChoices(m,p){
  const team=m.expedition;if(!team)return m.inventories[p];
  if(team.units[p].length>=team.limits[p])return [];
  const used=new Set(team.units[p].flat()),memory=m.battle?.adventure?.memory??{};
  const choices=m.inventories[p].filter(c=>!used.has(c.id)&&(memory[c.id]??m.adventure.profiles[c.id]?.hp??CARD[c.cardId].hp)>0);
  return p===1?team.queue.map(id=>choices.find(c=>c.id===id)).filter(Boolean):choices;
}
export function teamFormAvailable(m,p,instance){
  return !m.expedition||teamBattleChoices(m,p).some(c=>c.id===instance.id)||m.battle?.adventure?.unitMembers?.[p]?.includes(instance.id)&&!m.expedition.out[p].includes(instance.id);
}
export function prepareTeamBattle(m,previous){
  if(!m.expedition)return;
  const b=m.battle,t=m.expedition,old=previous?.adventure;
  b.adventure.continuous=true;
  b.adventure.memory=structuredClone(old?.memory??{});
  b.adventure.played=structuredClone(old?.played??[[],[]]);
  b.adventure.relayConsumed=[...(old?.relayConsumed??[])];
  b.adventure.victoryUsed=[...(old?.victoryUsed??[])];
  b.adventure.unitMembers=[[],[]];
  for(const p of [0,1]){
    const id=b.instances[p].id,survives=previous?.instances[p].id===id&&!t.out[p].includes(id);
    if(survives){
      // Every per-card status stays with its actual survivor; fresh opponents get none.
      for(const [key,value] of Object.entries(previous))if(Array.isArray(value)&&value.length===2&&Array.isArray(b[key]))b[key][p]=structuredClone(value[p]);
      b.prediction[p]=null; // A sealed prediction aimed at the old opponent cannot follow a new one.
      b.mark[p]=null;
    }else{
      t.units[p].push([id]);
      b.hp[p]=Math.min(CARD[b.cards[p]].hp,b.adventure.memory[id]??m.adventure.profiles[id]?.hp??CARD[b.cards[p]].hp);
    }
    const unit=t.units[p].find(u=>u.includes(id));
    b.adventure.unitMembers[p]=[...unit];
    if(!b.adventure.played[p].includes(id))b.adventure.played[p].push(id);
    b.adventure.memory[id]=b.hp[p];
  }
  b.adventure.unavailable=t.units.flatMap((units,p)=>units.flat().filter(id=>!b.adventure.unitMembers[p].includes(id))).concat(t.out.flat());
  b.adventure.relayEligible=t.units[0].length>1;
  b.last=null;b.actor=null;b.dicePending=null;b.declaredStrike=[false,false];m.rps=[null,null];
}
export function syncTeamBattle(m){
  if(!m.expedition||!m.battle)return;
  const b=m.battle;
  for(const p of [0,1]){
    const id=b.instances[p].id,unit=m.expedition.units[p].find(u=>u.some(member=>b.adventure.unitMembers[p].includes(member)));
    for(const member of b.adventure.unitMembers[p])if(!unit.includes(member))unit.push(member);
    b.adventure.memory[id]=b.hp[p];
  }
}
export function finishTeamClash(m,action,winner){
  syncTeamBattle(m);
  const t=m.expedition,b=m.battle;
  const retire=(p,reason)=>{
    const members=b.adventure.unitMembers[p];
    for(const id of members)if(!t.out[p].includes(id))t.out[p].push(id);
    if(reason==='escape')t.escaped[p].push({...b.instances[p]});
  };
  if(winner!==null){
    const loser=1-winner,id=b.instances[loser].id,index=m.inventories[loser].findIndex(c=>c.id===id);
    if(index<0)throw Error('该队员已结算');
    const [instance]=m.inventories[loser].splice(index,1);
    t.defeated[loser].push(instance);
    m.transfers.push({from:loser,to:winner,...instance,reason:action.type==='surrender'?'战斗投降':'冒险击败'});
    retire(loser,'defeat');
  }else if(action.type==='retreat'&&b.hp.every(h=>h>0))retire(action.player,'escape');
  else for(const p of [0,1])if(b.hp[p]<=0)retire(p,'draw');
  const active=p=>!t.out[p].includes(b.instances[p].id)&&b.hp[p]>0&&m.inventories[p].some(c=>c.id===b.instances[p].id);
  const ready=[0,1].map(p=>active(p)||teamBattleChoices(m,p).length>0);
  if(!ready.every(Boolean))return {winner:ready[0]===ready[1]?null:ready[0]?0:1,reason:ready[0]===ready[1]?'双方均无可继续出战单位，节点平局':ready[0]?'NPC已无可继续出战单位，节点胜利':'本节点已无可继续出战单位，节点失利'};
  m.selections=[0,1].map(p=>active(p)?[b.instances[p].id]:null);
  m.replacements=m.selections.map(v=>!v);m.phase='battle-replace';m.rps=[null,null];b.actor=null;
  m.history.push('本次交锋结束，退场方补位后重新猜拳；留场者伤势和状态保留。');
  return null;
}
