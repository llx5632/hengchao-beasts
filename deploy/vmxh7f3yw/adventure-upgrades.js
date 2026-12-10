export const MECHANISMS=Object.freeze({
  relay:{name:'潮火接力',mode:'战斗',text:'替补单位首次有基础伤害的技能＋25。每单位每节点一次，换对手不刷新。'},
  victory:{name:'胜势回流',mode:'战斗',text:'每单位首次击败敌人且自身存活时恢复20HP。敌人成功撤退、投降不触发，满血也消耗次数。'},
  light:{name:'轻装远航',mode:'战斗／拼点',text:'节点开始时小队不超过6张：技能伤害＋10、首次登场护盾＋10、拼点HP比较值＋20。'},
  wager:{name:'以小博大',mode:'拼点',text:'出点小于对方且赢得该小局，额外获得10金币。节点结束统一结算。'},
  kit:{name:'行军药箱',mode:'补给',text:'疗伤药实际回复HP后，再治疗另一名剩余HP比例最低的伤员15HP。'},
  voucher:{name:'行商凭券',mode:'商人',text:'每家商店首次成功购买强化后，获得10金币折价；仅本店下次购买使用。'},
  savings:{name:'远航储金',mode:'挑战结算',text:'挑战胜利后按结算金币计算奖励：每50金币额外得5金币，每节点最多10金币。'},
  supply:{name:'险途补给',mode:'精英奖励',text:'赢得精英战斗或精英拼点后额外获得1瓶疗伤药。'},
  reserve:{name:'余力归营',mode:'战斗',text:'战斗胜利且未用满出战名额时，恢复一名未参战伤员20HP。'},
  decider:{name:'决胜筹码',mode:'拼点',text:'第五小局双方各获得20点HP比较值；只影响本局，不改变平手重比。'}
});
export const mechanismKey=kind=>kind?.startsWith('mechanism-')?kind.slice(10):null;
export const hasMechanism=(run,key)=>run.mechanisms?.includes(key)??false;
export const mechanismKinds=()=>Object.keys(MECHANISMS).map(key=>'mechanism-'+key);
export const unitKey=(state,p)=>state.adventure?.unitMembers?.[p]?.[0]??state.instances?.[p]?.id;
export function relayBonus(state,p,skill){
  const a=state.adventure;
  return p===0&&a?.mechanisms?.includes('relay')&&a.relayEligible&&!a.relayConsumed?.includes(unitKey(state,p))&&skill.damage>0?25:0;
}
