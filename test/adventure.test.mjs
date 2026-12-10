import test from 'node:test';
import assert from 'node:assert/strict';
import {CARDS,CARD} from '../dist/data.js';
import {freshSession,createLocalMatch} from '../dist/session.js';
import {dispatch,aiAction,expectedPlayers} from '../dist/engine.js';
import {previewSkill,resolveCombatAction} from '../dist/combat.js';
import {publicPointOpponents} from '../dist/ai.js';
import {createAdventure,generateAdventureMap,validateAdventureMap,availableNodes,enterAdventureNode,advanceAdventureMatch,settleAdventureEncounter,adventureHp,takeAdventureReward,useAdventurePotion,awardAdventurePack,abandonAdventure,takeAdventureCard} from './helpers/prepared-adventure.mjs';
import {readyAdventurePair} from './helpers/adventure-fixture.mjs';
import {drawSupply} from '../dist/supply.js';

const inventory=()=>freshSession({laboratory:true}).players[0].cards;
function fresh(ids=CARDS.slice(0,6).map(c=>c.id),seed=102){
  const cards=inventory();return createAdventure(cards,ids.map(id=>cards.find(c=>c.cardId===id).id),seed);
}
function encounter(mode='battle',ids,kind=mode){
  const r=fresh(ids);r.map[0][0].type=kind;
  return enterAdventureNode(r,r.map[0][0].id);
}
function selected(run){
  let r=advanceAdventureMatch(run,{type:'select',player:0,ids:run.team.slice(0,run.match.mode==='point'?5:1).map(c=>c.id)});
  return advanceAdventureMatch(r,aiAction(r.match,1,()=>.999));
}
function action(run,actor=0){
  let r=selected(run);r=advanceAdventureMatch(r,{type:'advance'});
  for(const p of [0,1])r=advanceAdventureMatch(r,{type:'rps',player:p,value:p===actor?'rock':'scissors'});
  return advanceAdventureMatch(r,{type:'advance'});
}

function completeBattle(run,kind='win'){
  let m=run.match;
  while(m.status==='active'){
    m=readyAdventurePair(m,{dispatch,aiAction});m.phase='battle-action';m.battle.actor=0;
    if(kind==='win'){m.battle.hp[1]=1;m.battle.shield[1]=0;m=dispatch(m,{type:'attack',player:0,skill:0});}
    else if(kind==='escape'){m.battle.remaining[0]=1;m=dispatch(m,{type:'retreat',player:0});}
    else m=dispatch(m,{type:'surrender',player:0});
  }
  run.match=m;return run;
}

test('500个地图种子均连通，固定第11层恢复及第12层终点，路线允许连续精英和拼点，不受旧数量上限限制',()=>{
  for(let seed=0;seed<500;seed++)assert(validateAdventureMap(generateAdventureMap(seed)));
  const r=fresh();assert.equal(availableNodes(r).length,3);
  assert.throws(()=>enterAdventureNode(r,'3-0'),/连线/);
});
test('冒险必须6张不同实际副本，不补发第六张、不修改原收藏，JSON可恢复',()=>{
  const cards=inventory(),before=structuredClone(cards),r=fresh();assert.equal(r.team.length,6);
  r.team.pop();assert.deepEqual(cards,before);
  assert.throws(()=>createAdventure(cards,cards.slice(0,5).map(c=>c.id)),/6张/);
  assert.throws(()=>createAdventure(cards,Array(6).fill(cards[0].id)),/6张/);
  assert.throws(()=>createAdventure(cards,[...cards.slice(0,5).map(c=>c.id),'missing']),/当前持有/);
  assert.deepEqual(availableNodes(JSON.parse(JSON.stringify(fresh()))),availableNodes(fresh()));
});
test('普通敌方限中高阶，精英限高阶且有独立buff，不修改定义',()=>{
  const defs=structuredClone(CARDS);
  for(const kind of ['battle','point','elite-battle','elite-point']){
    const r=encounter(kind.includes('point')?'point':'battle',undefined,kind);
    assert.equal(r.match.difficulty,'hard');
    assert(r.match.inventories[1].every(c=>kind.startsWith('elite')?CARD[c.cardId].tier==='高阶':['中阶','高阶'].includes(CARD[c.cardId].tier)));
    assert.equal(r.match.inventories[1].length,kind.includes('point')?5:kind.startsWith('elite')?4:3);
    if(kind.startsWith('elite'))assert(r.match.adventure.profiles[r.match.inventories[1][0].id].shield>0);
  }
  assert.deepEqual(CARDS,defs);
});
test('冒险属性克制不直胜，直接伤害1.5与技能强化统一取整后过盾；普通属性直胜保持',()=>{
  let r=selected(encounter());assert.equal(r.match.phase,'battle-reveal');
  const b=r.match.battle;b.cards=['tanling','taituan'];b.hp=[75,65];b.shield=[0,10];
  b.adventure.profiles[b.instances[0].id].damage=[5,0];
  const before=structuredClone(b),p=previewSkill(b,0,0),actual=resolveCombatAction(b,0,{type:'attack',skill:0});
  assert.equal(p.damage,42);assert.equal(actual.breakdown.affinity,1.5);assert.equal(actual.breakdown.afterReduction,52);assert.deepEqual(b,before);
  const s=freshSession({laboratory:true});let m=createLocalMatch('battle',s.players);
  for(const player of [0,1])m=dispatch(m,{type:'select',player,ids:[s.players[player].cards.find(c=>c.cardId===['tanling','taituan'][player]).id]});
  assert.equal(m.status,'finished');assert.equal(m.winner,0);
});
test('失去一张仍有5张，后续可拼点；不足5张触发拼点才失败，事件拼点同样检查',()=>{
  const r=fresh();r.team.pop();r.map[0][0].type='point';assert.equal(enterAdventureNode(r,'1-0').status,'encounter');
  r.team.pop();assert.equal(r.status,'map');assert.equal(enterAdventureNode(r,'1-0').status,'lost');
  r.map[0][0].type='event';r.map[0][0].event='point';const e=enterAdventureNode(r,'1-0');
  assert.equal(e.status,'lost');
});
test('战斗伤势保留，休息不累积跨参战；连续两个非战斗节点后第三次满血',()=>{
  let r=action(encounter());const used=r.team[0].id;
  r.match.battle.hp[0]=20;r.match.battle.hp[1]=1;
  r=advanceAdventureMatch(r,{type:'attack',player:0,skill:0});r=completeBattle(r);assert.equal(r.match.winner,0);
  r=settleAdventureEncounter(r);if(r.status==='loot')r=takeAdventureCard(r,r.pendingCards[0].id,{skip:true});assert.equal(r.team[0].hp,20);assert.equal(r.team[0].rest,0);
  r=takeAdventureReward(r,'potion');
  for(const floor of [2,3]){
    const n=availableNodes(r)[0];n.type='event';n.event='potion';
    r=enterAdventureNode(r,n.id);
    assert.equal(r.team.find(c=>c.id===used).rest,floor-1);
    assert.equal(adventureHp(r.team.find(c=>c.id===used)),floor===2?20:75);
  }
});
test('拼点无论是否上场都休息一次，五小局不计五次，伤势不因一次拼点直接全满',()=>{
  let r=encounter('point');r.team[0].hp=20;r.team[0].rest=0;r.team[5].hp=25;r.team[5].rest=0;
  r=selected(r);for(const p of [0,1])r=advanceAdventureMatch(r,{type:'lineup-ready',player:p},()=>.999);
  // Both surrender before round one: no cards transfer, entire point encounter still costs one node.
  for(const p of [0,1])r=advanceAdventureMatch(r,{type:'decision',player:p,value:'surrender'});
  r=settleAdventureEncounter(r);assert.equal(r.floor,1);
  assert.equal(r.team[0].rest,1);assert.equal(r.team[0].hp,20);assert.equal(r.team[5].rest,1);
});
test('节点败北只移除实际失卡，没有额外奖励但仍可继续；结算不能重放',()=>{
  let r=action(encounter(),1);const lost=r.team[0].id;
  r.match.battle.hp[0]=1;r=advanceAdventureMatch(r,{type:'attack',player:1,skill:0});
  r=completeBattle(r,'loss');assert.equal(r.match.winner,1);r=settleAdventureEncounter(r);
  assert.equal(r.team.length,4);assert(!r.team.some(c=>c.id===lost));assert.equal(r.status,'map');assert.equal(r.offers.length,0);
  assert.throws(()=>settleAdventureEncounter(r),/尚未结束/);assert(availableNodes(r).length);
});
test('成功撤退保卡且不领奖，最终挑战撤退仍失败',()=>{
  for(const final of [false,true]){
    let r=action(encounter('battle',undefined,final?'final':'battle'));
    r.match.battle.remaining[0]=1;r=advanceAdventureMatch(r,{type:'retreat',player:0});
    r=completeBattle(r,'escape');r=settleAdventureEncounter(r);assert.equal(r.team.length,6);assert.equal(r.status,final?'lost':'map');
  }
});
test('节点奖励只取一次，强化封顶且只写冒险卡；药品只在节点间使用并实际消耗',()=>{
  const defs=structuredClone(CARDS);let r=fresh();r.status='reward';r.offers=['damage0','shield','point'];
  const id=r.team[0].id;r.boosts.damage[0]=10;r=takeAdventureReward(r,'damage0',id);assert.equal(r.boosts.damage[0],15);
  assert.throws(()=>takeAdventureReward(r,'shield',id),/本次提供/);
  const healAmount=Math.ceil(CARD[r.team[0].cardId].hp*0.4);r.potions=1;r.team[0].hp=20;r.team[0].rest=0;r=useAdventurePotion(r,id);assert.equal(r.team[0].hp,Math.min(CARD[r.team[0].cardId].hp,20+healAmount));assert.equal(r.potions,0);
  assert.throws(()=>useAdventurePotion(r,id),/不能使用/);assert.deepEqual(CARDS,defs);
});
test('精英buff不随赢卡转移，新获冒险副本满血，没有强化',()=>{
  let r=action(encounter('battle',undefined,'elite-battle'));const enemy=r.match.inventories[1][0];
  r.match.battle.hp[1]=1;r.match.battle.shield[1]=0;r=advanceAdventureMatch(r,{type:'attack',player:0,skill:0});r=completeBattle(r);r=settleAdventureEncounter(r);r=takeAdventureCard(r,enemy.id);
  const acquired=r.team.find(c=>c.id===enemy.id);assert(acquired);assert.equal(acquired.shield,0);assert.deepEqual(acquired.damage,[0,0]);assert.equal(acquired.hp,CARD[acquired.cardId].hp);
});
test('双生只绑定冒险小队内副本，转换保留伤势并记两卡参战；刷新不补血',()=>{
  const ids=['zhoulan','yelan','tanling','lujia','woxu','fuchao'];let r=encounter('battle',ids);
  r.team[1].hp=25;r.team[1].rest=0;r.match.adventure.profiles[r.team[1].id].hp=25;r=action(r);
  const b=r.match.battle;const out=resolveCombatAction(b,0,{type:'attack',skill:1});
  assert.equal(out.state.cards[0],'yelan');assert.equal(out.state.hp[0],25);assert.equal(out.state.adventure.played[0].length,2);
  assert.deepEqual(JSON.parse(JSON.stringify(out.state)).hp,out.state.hp);
  let missing=action(encounter('battle',['zhoulan','tanling','lujia','woxu','fuchao','taituan']));assert.equal(missing.match.battle.twinPairs[0],null);
});
test('进化只使用小队成体，目标既有伤势限制新形态HP，幼成体都计参战',()=>{
  let r=encounter('battle',['yajiaolu','genguan','tanling','lujia','woxu','fuchao']);
  const target=r.team[1];r.match.adventure.profiles[target.id].hp=35;r=action(r);
  const out=resolveCombatAction(r.match.battle,0,{type:'attack',skill:1,evolutionId:target.id});
  assert.equal(out.state.cards[0],'genguan');assert.equal(out.state.hp[0],35);assert.equal(out.state.adventure.played[0].length,2);
});
test('冒险中零HP伙伴恢复前不能转换或进化，避免零HP仍继续行动',()=>{
  const twin=action(encounter('battle',['zhoulan','yelan','tanling','lujia','woxu','fuchao']));
  twin.match.battle.adventure.profiles[twin.team[1].id].hp=0;
  assert.throws(()=>resolveCombatAction(twin.match.battle,0,{type:'attack',skill:1}),/双生伙伴/);
  const young=action(encounter('battle',['yajiaolu','genguan','tanling','lujia','woxu','fuchao']));
  young.match.battle.adventure.profiles[young.team[1].id].hp=0;
  assert.throws(()=>resolveCombatAction(young.match.battle,0,{type:'attack',skill:1,evolutionId:young.team[1].id}),/根冠鹿/);
});

test('高难度拼点使用公开阵容及冒险比较修正，双方按同一比较值结算',()=>{
  let r=selected(encounter('point',undefined,'elite-point'));
  for(const p of [0,1])r=advanceAdventureMatch(r,{type:'lineup-ready',player:p},()=>.999);
  for(const p of [0,1])r=advanceAdventureMatch(r,{type:'decision',player:p,value:'continue'});
  if(r.match.phase==='point'){
    const candidates=publicPointOpponents(r.match,0);assert(candidates.every(c=>c.hp===CARD[c.id].hp+20));
    for(const p of [0,1])r=advanceAdventureMatch(r,{type:'point',player:p,value:1});
    const c=r.match.point.comparisons.at(-1);assert.equal(c.values[1],CARD[r.match.point.cards[1].cardId].hp+20);
  }
});
test('固定恢复不复活已失卡，最终胜利只发一次包且开包走真实抽取保底',()=>{
  const session=freshSession({laboratory:true}),original=structuredClone(session.players);let r=fresh();
  r.floor=10;r.position='10-0';r.team.pop();for(const c of r.team){c.hp=1;c.rest=0;}
  r=enterAdventureNode(r,'11-0');assert.equal(r.team.length,5);assert(r.team.every(c=>c.hp===CARD[c.cardId].hp));
  let final=enterAdventureNode(r,'12-0');final=action(final);final.match.battle.hp[1]=1;final.match.battle.shield[1]=0;
  final=advanceAdventureMatch(final,{type:'attack',player:0,skill:0});final=completeBattle(final);final=settleAdventureEncounter(final);assert.equal(final.status,'won');
  session.adventure=final;const credited=awardAdventurePack(session);assert.equal(credited.supply.packs,5);assert.deepEqual(credited.players,original);
  assert.deepEqual(awardAdventurePack(credited),credited);
  credited.supply.streak=9;const opened=drawSupply(credited,1,()=>.999,()=> 'adventure-pack-test');
  assert.equal(opened.supply.packs,5);assert.equal(opened.supply.streak,0);assert.equal(opened.players[0].cards.length,original[0].cards.length+1);
  assert.equal(abandonAdventure(fresh()).status,'lost');
});
