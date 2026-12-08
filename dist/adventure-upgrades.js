export const MECHANISMS=Object.freeze({
  relay:{name:'潮火接力',mode:'战斗',text:'替补单位首次有基础伤害的技能＋25。每单位每节点一次，换对手不刷新。'},
  victory:{name:'胜势回流',mode:'战斗',text:'每单位首次击败敌人且自身存活时恢复20HP。敌人成功撤退、投降不触发，满血也消耗次数。'},
  light:{name:'轻装远航',mode:'战斗／拼点',text:'节点开始时小队不超过6张：技能伤害＋10、首次登场护盾＋10、拼点HP比较值＋20。'},
  wager:{name:'以小博大',mode:'拼点',text:'出点小于对方且赢得该小局，额外获得10金币。节点结束统一结算。'},
  kit:{name:'行军药箱',mode:'补给',text:'疗伤药实际回复HP后，再治疗另一名剩余HP比例最低的伤员15HP。'}
});
export const mechanismKey=kind=>kind?.startsWith('mechanism-')?kind.slice(10):null;
export const hasMechanism=(run,key)=>run.mechanisms?.includes(key)??false;
export const mechanismKinds=()=>Object.keys(MECHANISMS).map(key=>'mechanism-'+key);
export const unitKey=(state,p)=>state.adventure?.unitMembers?.[p]?.[0]??state.instances?.[p]?.id;
export function relayBonus(state,p,skill){
  const a=state.adventure;
  return p===0&&a?.mechanisms?.includes('relay')&&a.relayEligible&&!a.relayConsumed?.includes(unitKey(state,p))&&skill.damage>0?25:0;
}
