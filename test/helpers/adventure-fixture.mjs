// Shared fixture setup: use the caller's source or deployed engine for every transition.
export function readyAdventurePair(match,{dispatch,aiAction}){
  let m=structuredClone(match);
  if(m.phase==='battle-replace')m=dispatch(m,{type:'advance'});
  if(m.phase==='select')for(const p of [0,1])if(m.selections[p]===null)m=dispatch(m,aiAction(m,p,()=>.999));
  return m;
}
export function lastAdventureOpponent(match,engine){
  let m=readyAdventurePair(match,engine);
  while(m.expedition.defeated[1].length<m.expedition.roster.length-1){
    m.phase='battle-action';m.battle.actor=0;m.battle.hp[1]=1;m.battle.shield[1]=0;
    m=engine.dispatch(m,{type:'attack',player:0,skill:0});m=readyAdventurePair(m,engine);
  }
  return m;
}
export function lastAdventurePlayer(match,engine){
  let m=readyAdventurePair(match,engine);
  while(m.expedition.units[0].length<m.expedition.limits[0]){m=engine.dispatch(m,{type:'surrender',player:0});m=readyAdventurePair(m,engine);}
  return m;
}
