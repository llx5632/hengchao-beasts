import test from 'node:test';
import assert from 'node:assert/strict';
import {freshSession} from '../dist/session.js';
import {CARD,TWIN_PARTNERS} from '../dist/data.js';
import {createAdventure,enterAdventureNode,takeAdventureReward,skipAdventureReward,availableNodes,teamBonuses,rewardOffers,buyAdventureItem,useAdventurePotion,settleAdventureEncounter,takeAdventureCard} from '../dist/adventure.js';
import {dispatch,aiAction} from '../dist/engine.js';
import {resolveCombatAction} from '../dist/combat.js';
import {MECHANISMS} from '../dist/adventure-upgrades.js';
import {adventurePointCard,adventurePointMultiplier} from '../dist/adventure-rules.js';
import {readyAdventurePair} from './helpers/adventure-fixture.mjs';
const engine={dispatch,aiAction};
function initial(){const cards=freshSession({laboratory:true}).players[0].cards;return createAdventure(cards,cards.slice(0,6).map(c=>c.id),102);}
function run(keys=[]){let r=initial();r=takeAdventureReward(r,r.offers[0]);r.mechanisms=keys;return r;}
function battle(keys=[]){let r=run(keys);r.map[0][0].type='battle';r=enterAdventureNode(r,'1-0');r.match=readyAdventurePair(r.match,engine);return r;}
function attack(m,{kill=false}={}){m=structuredClone(m);m.phase='battle-action';m.battle.actor=0;if(kill){m.battle.hp[1]=1;m.battle.shield[1]=0;}return dispatch(m,{type:'attack',player:0,skill:CARD[m.battle.cards[0]].skills.findIndex(s=>s.damage>0)});}
test('真实开局锁定三张不同机制，先选择才可进入路线，刷新不重抽',()=>{
 const r=initial(),before=structuredClone(r);assert.equal(r.status,'opening');assert.equal(r.offers.length,3);assert.equal(new Set(r.offers).size,3);assert(r.offers.every(k=>k.startsWith('mechanism-')));assert.deepEqual(availableNodes(r),[]);assert.throws(()=>enterAdventureNode(r,'1-0'));assert.throws(()=>skipAdventureReward(r));
 assert.deepEqual(initial().offers,r.offers);const next=takeAdventureReward(JSON.parse(JSON.stringify(r)),r.offers[0]);assert.equal(next.status,'map');assert.equal(next.mechanisms.length,1);assert.equal(availableNodes(next).length,3);assert.deepEqual(r,before);assert.throws(()=>takeAdventureReward(next,r.offers[0]));
});
test('普通、精英奖励混合机制与数值，已有机制不再出现，候选持久化',()=>{
 for(const type of ['battle','elite-battle']){const r=run(['relay']);r.node={type,floor:2,column:0};const offers=rewardOffers(r);assert.equal(offers.length,3);assert(!offers.includes('mechanism-relay'));assert.equal(offers.filter(k=>k.startsWith('mechanism-')).length,type==='battle'?1:2);assert.deepEqual(rewardOffers(JSON.parse(JSON.stringify(r))),offers);}
});
test('奖励不足三张时补药水，允许放弃且不改变强化或资源',()=>{
 const r=run(['relay','victory','light','wager','kit','voucher','savings','supply','reserve','decider']);r.boosts={damage:[15,15],shield:30,pointHp:30};r.node={type:'battle',floor:2,column:0};r.offers=rewardOffers(r);r.status='reward';assert.deepEqual(r.offers,['potion','potion','potion']);const next=skipAdventureReward(r);assert.equal(next.status,'map');assert.deepEqual(next.mechanisms,r.mechanisms);assert.equal(next.potions,r.potions);
});
test('轻装强化不挤占数值上限，六张生效七张失效，下一节点重新判定',()=>{
 const r=run(['light']);r.boosts={damage:[15,15],shield:30,pointHp:30};assert.deepEqual(teamBonuses(r),{damage:[25,25],shield:40,pointHp:50});const entered=enterAdventureNode(r,'1-0');const profile=entered.match.adventure.profiles[r.team[0].id];assert.equal(profile.damage[0],25);
 r.team.push({...r.team[0],id:'new-card'});assert.deepEqual(teamBonuses(r),{damage:[15,15],shield:30,pointHp:30});assert.equal(profile.damage[0],25);
});
test('机制继承到新入队卡，领取强化不会更改永久卡定义',()=>{
 const defs=structuredClone(CARD),r=run(['light']);r.status='loot';r.afterLoot='map';r.lootKind='choice';r.pendingCards=[{id:'new',cardId:r.team[0].cardId}];const next=takeAdventureCard(r,'new');assert.deepEqual(next.mechanisms,['light']);assert.equal(teamBonuses(next).damage[0],0);next.team.pop();assert.equal(teamBonuses(next).damage[0],10);assert.deepEqual(CARD,defs);
});
test('接力只有替补首次伤害技能加25，护盾全挡也消费，预览不改真实次数',()=>{
 let r=battle(['relay']),m=r.match;assert.equal(m.battle.adventure.relayEligible,false);m=dispatch(m,{type:'surrender',player:0});m=readyAdventurePair(m,engine);assert.equal(m.battle.adventure.relayEligible,true);
 m.battle.shield[1]=999;const before=structuredClone(m),skill=CARD[m.battle.cards[0]].skills.findIndex(s=>s.damage>0),preview=resolveCombatAction(m.battle,0,{type:'attack',skill});assert.equal(preview.breakdown.adventureBonus,25);assert.deepEqual(m,before);
 m=attack(m);assert.equal(m.battle.hp[1],before.battle.hp[1]);assert.equal(m.battle.adventure.relayConsumed.length,1);assert.equal(resolveCombatAction(m.battle,0,{type:'attack',skill}).breakdown.adventureBonus,0);
});
test('接力触发后换NPC不刷新，最多两个玩家单位对三名NPC',()=>{
 let m=battle(['relay']).match;m=dispatch(m,{type:'surrender',player:0});m=readyAdventurePair(m,engine);m=attack(m,{kill:true});const used=[...m.battle.adventure.relayConsumed];m=readyAdventurePair(m,engine);assert.deepEqual(m.battle.adventure.relayConsumed,used);assert.equal(m.expedition.limits[0],2);assert.equal(m.expedition.roster.length,3);
});
test('胜势回流按最大HP的20%恢复，每单位只触发一次且跨NPC保留',()=>{
 let m=battle(['victory']).match;m.battle.hp[0]=20;const heal=Math.ceil(CARD[m.battle.cards[0]].hp*.2);m=attack(m,{kill:true});assert.equal(m.battle.hp[0],20+heal);assert.equal(m.battle.adventure.memory[m.battle.instances[0].id],20+heal);m=readyAdventurePair(m,engine);m.battle.hp[0]=15;m=attack(m,{kill:true});assert.equal(m.battle.hp[0],15);
});
test('满血击败也消耗胜势次数，NPC成功撤退不回血',()=>{
 let m=battle(['victory']).match;m=attack(m,{kill:true});assert.equal(m.battle.adventure.victoryUsed.length,1);m=readyAdventurePair(m,engine);m.battle.hp[0]=10;m.phase='battle-action';m.battle.actor=1;m.battle.remaining[1]=1;m=dispatch(m,{type:'retreat',player:1});assert.equal(m.battle.hp[0],10);
});
test('行军药箱治疗主目标60%最大HP并为最低比例伤员治疗30%，满血目标不消耗药水',()=>{
 const r=run(['kit']);r.potions=1;r.team.forEach(c=>c.rest=0);r.team[0].hp=10;r.team[1].hp=1;r.team[2].hp=10;const next=useAdventurePotion(r,r.team[0].id);assert.equal(next.team[0].hp,Math.min(CARD[r.team[0].cardId].hp,10+Math.ceil(CARD[r.team[0].cardId].hp*.6)));assert.equal(next.team[1].hp,Math.min(CARD[r.team[1].cardId].hp,1+Math.ceil(CARD[r.team[1].cardId].hp*.3)));assert.equal(next.team[2].hp,10);assert.equal(next.potions,0);assert.equal(r.potions,1);const full=run(['kit']);full.potions=1;assert.throws(()=>useAdventurePotion(full,full.team[0].id));
});
test('以小博大只看最终实际赢卡，平手尝试与同卡跳过不额外发奖',()=>{
 const r=run(['wager','savings']);r.gold=45;r.map[0][0].type='point';const next=enterAdventureNode(r,'1-0'),m=next.match;const won=m.inventories[1][0];m.inventories[0].push(won);m.transfers=[{from:1,to:0,...won}];m.rounds=[{kind:'win',winner:0,comparison:{numbers:[1,3]}},{kind:'skip',winner:null},{kind:'win',winner:1,comparison:{numbers:[0,6]}}];m.status='finished';m.winner=0;const settled=settleAdventureEncounter(next);assert.equal(settled.gold,75);assert.equal(settled.lastSettlement.bonusGold,20);assert.equal(settled.lastSettlement.cardCount,1);assert.equal(settled.lastSettlement.earnedGold,30);
});
test('行商凭券对本店后续所有商品持续减10金币',()=>{
 const r=run(['voucher']);r.map[0][0].type='merchant';r.gold=100;const shop=enterAdventureNode(r,'1-0'),potion=shop.shop.find(i=>i.type==='potion'),before=shop.gold;const next=buyAdventureItem(shop,potion.id);assert.equal(next.gold,before-Math.max(0,potion.price-10));assert.equal(next.shopDiscount,undefined);assert.equal(shop.gold,before);
});
test('商人三选一公开标价，余额不足无变化，购得后其他强化关闭且不能再买',()=>{
 const r=run();r.map[0][0].type='merchant';const shop=enterAdventureNode(r,'1-0'),items=shop.shop.filter(i=>i.type==='upgrade');assert.equal(items.length,3);assert.throws(()=>buyAdventureItem(shop,items[0].id));shop.gold=100;
 const next=buyAdventureItem(shop,items[0].id);assert.equal(next.gold,100-items[0].price);assert(next.shop.filter(i=>i.type==='upgrade'&&i.id!==items[0].id).every(i=>i.closed));assert.throws(()=>buyAdventureItem(next,items[1].id));const potion=next.shop.find(i=>i.type==='potion');assert.equal(buyAdventureItem(next,potion.id).potions,1);assert.deepEqual(shop.shop,JSON.parse(JSON.stringify(shop)).shop);
});

test('五项新增强化进入候选池且机制文本完整',()=>{
 for(const key of ['voucher','savings','supply','reserve','decider']){assert(MECHANISMS[key]);assert.equal(typeof MECHANISMS[key].text,'string');}
});
test('第五小局决胜筹码将我方所有比较值乘以1.2',()=>{
 const r=run(['decider']);const match={adventure:{mechanisms:r.mechanisms,profiles:{},teamPointHp:[0,0]},rounds:Array.from({length:4},()=>({kind:'win'}))};const instance={cardId:r.team[0].cardId,id:r.team[0].id};
 assert.equal(adventurePointCard(match,instance,0).hp,CARD[instance.cardId].hp);assert.equal(adventurePointMultiplier(match,0),1.2);assert.equal(adventurePointMultiplier(match,1),1);match.rounds.push({kind:'win'});assert.equal(adventurePointMultiplier(match,0),1);
});
test('双生转换继续使用同一接力触发记录，另一形态不能再领25伤害',()=>{
 const inventory=freshSession({laboratory:true}).players[0].cards,first=Object.keys(TWIN_PARTNERS)[0],partner=TWIN_PARTNERS[first];
 const cards=['tanling',first,partner,...Object.keys(CARD).filter(k=>!['tanling',first,partner].includes(k)).slice(0,3)].map(key=>inventory.find(c=>c.cardId===key));
 let r=createAdventure(inventory,cards.map(c=>c.id),102);r=takeAdventureReward(r,r.offers[0]);r.mechanisms=['relay'];r=enterAdventureNode(r,'1-0');let m=readyAdventurePair(r.match,engine);m=dispatch(m,{type:'surrender',player:0});m=dispatch(m,{type:'advance'});m=dispatch(m,{type:'select',player:0,ids:[cards[1].id]});
 m.battle.hp[1]=999;m=attack(m);assert.equal(m.battle.adventure.relayConsumed.length,1);m.phase='battle-action';m.battle.actor=0;m=dispatch(m,{type:'attack',player:0,skill:CARD[first].skills.findIndex(s=>s.effect==='twin-shift')});assert.equal(m.battle.cards[0],partner);
 const skill=CARD[partner].skills.findIndex(s=>s.damage>0);assert.equal(resolveCombatAction(m.battle,0,{type:'attack',skill}).breakdown.adventureBonus,0);
});
test('双方持续伤害同时归零时胜势不复活，也不发击败收益',()=>{
 let m=battle(['victory']).match;m.battle.hp=[5,35];m.battle.burn=[1,1];m=attack(m);assert.deepEqual(m.battle.hp,[0,0]);assert.equal(m.battle.adventure.victoryUsed.length,0);assert.equal(m.expedition.defeated[1].length,0);
});
test('失败撤退的行动末实际击败敌人仍触发胜势，不能与成功撤退混淆',()=>{
 let m=battle(['victory']).match;m.phase='battle-action';m.battle.actor=1;m.battle.hp=[20,5];m.battle.burn[1]=1;m.battle.remaining[1]=3;
 m=dispatch(m,{type:'retreat',player:1});assert.equal(m.battle.hp[0],20+Math.ceil(CARD[m.battle.cards[0]].hp*.2));assert.equal(m.expedition.defeated[1].length,1);assert.equal(m.expedition.escaped[1].length,0);
});
