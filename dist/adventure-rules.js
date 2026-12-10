import {CARD,BEATS} from './data.js';
import {relayBonus} from './adventure-upgrades.js';

// Adventure overlays never mutate a collectible definition or ordinary match.
export function adventureProfile(state,p){return state.adventure?.profiles?.[state.instances?.[p]?.id]??{};}
export function adventureDamageBonus(state,p,skill){return (adventureProfile(state,p).damage?.[skill]??0)+(state.adventure?.teamDamage?.[p]??0)+relayBonus(state,p,CARD[state.cards[p]].skills[skill]);}
export function adventureAffinity(state,p){return state.adventure&&BEATS[CARD[state.cards[p]].element]===CARD[state.cards[1-p]].element?1.5:1;}
export function adventurePointCard(match,instance,p){
  const card=CARD[instance.cardId],bonus=(match.adventure?.profiles?.[instance.id]?.pointHp??0)+(match.adventure?.teamPointHp?.[p]??0);
  return bonus?{...card,hp:card.hp+bonus}:card;
}
export function adventurePointMultiplier(match,p){return match.adventure?.mechanisms?.includes('decider')&&p===0&&match.rounds?.length===4?1.2:1;}
export function adventureFormAvailable(state,instance){
  return !state.adventure||(!state.adventure.unavailable?.includes(instance.id)&&(state.adventure.memory[instance.id]??state.adventure.profiles[instance.id]?.hp??CARD[instance.cardId].hp)>0);
}
export function adventureChangeForm(state,p,oldInstance,oldHp){
  if(!state.adventure)return;
  const context=state.adventure;
  context.memory[oldInstance.id]=oldHp;
  const instance=state.instances[p];
  if(!context.played[p].includes(instance.id))context.played[p].push(instance.id);
  if(context.unitMembers&&!context.unitMembers[p].includes(instance.id))context.unitMembers[p].push(instance.id);
  const previous=context.memory[instance.id]??context.profiles[instance.id]?.hp??CARD[instance.cardId].hp;
  state.hp[p]=Math.min(state.hp[p],previous);
}
export function rememberAdventureHp(state){
  if(!state.adventure)return;
  for(const p of [0,1])state.adventure.memory[state.instances[p].id]=state.hp[p];
}
