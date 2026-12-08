import test from 'node:test';
import assert from 'node:assert/strict';
import {CARD,CARDS,TWIN_PARTNERS} from '../dist/data.js';
import {freshSession,SAVE_KEY,createLocalMatch} from '../dist/session.js';
import {loadSession} from '../dist/storage.js';
import {dispatch,aiAction} from '../dist/engine.js';
import {teamBattleChoices} from '../dist/adventure-battle.js';
import {createAdventure,enterAdventureNode,settleAdventureEncounter,takeAdventureCard,takeAdventureReward,teamBonuses,buyAdventureItem,leaveAdventureMerchant,abandonAdventure,generateAdventureMap,validateAdventureMap,awardAdventurePack} from './helpers/prepared-adventure.mjs';
import {appHarness} from './helpers/app-harness.mjs';
import {matchFeedback} from '../dist/feedback.js';
import {skillAvailable} from '../dist/combat.js';

function fresh(kind='battle',size=6,seed=102){
  const inventory=freshSession({laboratory:true}).players[0].cards;
  const cards=[inventory.find(c=>c.cardId==='tanling'),...inventory.filter(c=>c.cardId!=='tanling')];
  const run=createAdventure(cards,cards.slice(0,6).map(c=>c.id),seed);
  for(let i=6;i<size;i++)run.team.push({...cards[i],hp:CARD[cards[i].cardId].hp,rest:2,damage:[0,0],shield:0,pointHp:0});
  run.map[0][0].type=kind;
  return enterAdventureNode(run,'1-0');
}
function select(m,id=teamBattleChoices(m,0)[0]?.id){
  if(m.phase==='battle-replace')m=dispatch(m,{type:'advance'});
  if(m.selections[0]===null)m=dispatch(m,{type:'select',player:0,ids:[id]});
  if(m.selections[1]===null)m=dispatch(m,aiAction(m,1,()=>.99));
  return m;
}
function strike(m){m=structuredClone(m);m.phase='battle-action';m.battle.actor=0;m.battle.hp[1]=1;m.battle.shield[1]=0;return dispatch(m,{type:'attack',player:0,skill:0});}
function win(run){let m=select(run.match);for(let n=0;n<8&&m.status==='active';n++){m=strike(m);if(m.status==='active')m=select(m);}assert.equal(m.winner,0);run.match=m;return run;}

test('新版普通／精英／终点人数2v3、3v4、5v6，NPC首发和补位不可改序',()=>{
  for(const [kind,limit,count] of [['battle',2,3],['elite-battle',3,4],['final',5,6]]){
    const r=fresh(kind),m=r.match;assert.equal(r.version,2);assert.equal(m.expedition.limits[0],limit);assert.equal(m.inventories[1].length,count);
    assert.throws(()=>dispatch(m,{type:'select',player:1,ids:[m.expedition.queue[1]]}),/固定顺序/);
    assert.deepEqual(aiAction(m,1,()=>.999).ids,[m.expedition.queue[0]]);
    assert.deepEqual(aiAction(JSON.parse(JSON.stringify(m)),1,()=>0).ids,[m.expedition.queue[0]]);
  }
});

test('旧单卡冒险直接取消，保留收藏、补给余额、原独立对局和偏好，新冒险可正常续用',()=>{
  const s=freshSession({laboratory:true});s.adventure={version:1,status:'encounter',match:{mode:'battle'}};s.supply.packs=3;s.musicVolume=36;s.match=createLocalMatch('battle',s.players);
  const before=structuredClone(s),result=loadSession({getItem:()=>JSON.stringify(s)});assert.equal(result.store.adventure,null);assert.equal(result.sessionUpdated,true);assert.deepEqual(result.store.players,before.players);assert.deepEqual(result.store.match,before.match);assert.equal(result.store.supply.packs,3);assert.equal(result.store.musicVolume,36);
  const current=fresh();s.adventure=current;assert.deepEqual(loadSession({getItem:()=>JSON.stringify(s)}).store.adventure,current);
});

test('连续击败后存活卡HP、护盾和每战一次状态不刷新，敌方按固定队列递补',()=>{
  const r=fresh();let m=select(r.match);m.battle.hp[0]=21;m.battle.shield[0]=13;m.battle.reviveUsed[0]=true;
  m=strike(m);assert.equal(m.phase,'battle-replace');assert.equal(m.expedition.defeated[1].length,1);
  m=select(m);assert.equal(m.battle.instances[1].id,m.expedition.queue[1]);assert.equal(m.battle.hp[0],21);assert.equal(m.battle.shield[0],13);assert.equal(m.battle.reviveUsed[0],true);assert.equal(m.expedition.units[0].length,1);
  m=strike(m);assert.equal(m.status,'active');m=select(m);m=strike(m);assert.equal(m.status,'finished');assert.equal(m.winner,0);
});

test('两个名额实际全部败北后节点失利，未上场队员保留，小队不随节点清空',()=>{
  const r=fresh();let m=select(r.match);
  for(let i=0;i<2;i++){m=dispatch(m,{type:'surrender',player:0});if(i<1)m=select(m);}
  assert.equal(m.status,'finished');assert.equal(m.winner,1);assert.equal(m.inventories[0].length,4);assert.equal(m.expedition.units[0].length,2);
  r.match=m;const next=settleAdventureEncounter(r);assert.equal(next.status,'map');assert.equal(next.team.length,4);assert(next.team.every(c=>c.rest===2));assert.equal(next.gold,0);
});

test('撤退不返还名额、不再上场，NPC撤退不贡献金币或卡牌候选',()=>{
  const r=fresh();let m=select(r.match),escaped=m.battle.instances[1].id;
  m.phase='battle-action';m.battle.actor=1;m.battle.remaining[1]=1;m=dispatch(m,{type:'retreat',player:1});
  assert.equal(m.expedition.escaped[1][0].id,escaped);assert.equal(m.expedition.defeated[1].length,0);
  m=select(m);m=strike(m);m=select(m);m=strike(m);r.match=m;const next=settleAdventureEncounter(r);
  assert.equal(next.gold,20);assert.equal(next.pendingCards.length,2);assert.notEqual(next.pendingCards[0].id,escaped);
});

test('双方持续伤害同时归零仍保卡并补位，不发击败金币',()=>{
  const r=fresh();let m=select(r.match),ids=m.battle.instances.map(c=>c.id);
  m.phase='battle-action';m.battle.actor=0;m.battle.hp=[5,35];m.battle.burn=[1,1];
  m=dispatch(m,{type:'attack',player:0,skill:0});
  assert.equal(m.phase,'battle-replace');assert(m.inventories[0].some(c=>c.id===ids[0]));assert(m.inventories[1].some(c=>c.id===ids[1]));assert.equal(m.expedition.defeated[1].length,0);assert.equal(m.battle.hp[0],0);assert.equal(m.battle.hp[1],0);
  m=select(m);assert.notEqual(m.battle.instances[0].id,ids[0]);assert.notEqual(m.battle.instances[1].id,ids[1]);
});

test('实际双生转换共用一个名额，退场后另一形态不能作为新候补重新出现',()=>{
  const a=Object.keys(TWIN_PARTNERS)[0],b=TWIN_PARTNERS[a],inventory=freshSession({laboratory:true}).players[0].cards;
  const ids=[a,b,...CARDS.filter(c=>![a,b].includes(c.id)).slice(0,4).map(c=>c.id)].map(id=>inventory.find(c=>c.cardId===id).id);
  let r=createAdventure(inventory,ids,102);r=enterAdventureNode(r,'1-0');let m=select(r.match,ids[0]);
  m.phase='battle-action';m.battle.actor=0;m.battle.hp[1]=500;
  m=dispatch(m,{type:'attack',player:0,skill:CARD[a].skills.findIndex(s=>s.effect==='twin-shift')});
  assert.equal(m.battle.cards[0],b);assert.equal(m.expedition.units[0].length,1);assert.deepEqual(new Set(m.expedition.units[0][0]),new Set(ids.slice(0,2)));
  m=dispatch(m,{type:'surrender',player:0});assert(!teamBattleChoices(m,0).some(c=>c.id===ids[0]));assert(m.inventories[0].some(c=>c.id===ids[0]));
});

test('战斗击败三张计30金币，只能选一张；满员替换与拒收不改金币，原对象不突变',()=>{
  const r=win(fresh('battle',8));const next=settleAdventureEncounter(r),before=structuredClone(next);
  assert.equal(next.gold,30);assert.equal(next.pendingCards.length,3);assert.equal(next.status,'loot');assert.equal(next.team.length,8);
  assert.throws(()=>takeAdventureCard(next,next.pendingCards[0].id),/小队已满/);assert.deepEqual(next,before);
  const replaced=takeAdventureCard(next,next.pendingCards[0].id,{replaceId:next.team[0].id});assert.equal(replaced.team.length,8);assert.equal(replaced.gold,30);assert.equal(replaced.status,'reward');assert.equal(replaced.pendingCards.length,0);
  const skipped=takeAdventureCard(next,next.pendingCards[0].id,{skip:true});assert.deepEqual(skipped.team,next.team);assert.equal(skipped.gold,30);assert.throws(()=>settleAdventureEncounter(skipped),/尚未结束/);
});

test('拼点先结失卡再统一整理，按实际赢卡计30金币，不按净差或最终接收数',()=>{
  const r=fresh('point',8),m=r.match,lost=m.inventories[0][0],won=m.inventories[1].slice(0,3);m.inventories[0]=m.inventories[0].filter(c=>c.id!==lost.id).concat(won);
  m.transfers=[{from:0,to:1,...lost},...won.map(c=>({from:1,to:0,...c}))];m.status='finished';m.winner=0;
  let next=settleAdventureEncounter(r);assert.equal(next.gold,30);assert.equal(next.team.length,8);assert.equal(next.pendingCards.length,2);assert(!next.team.some(c=>c.id===lost.id));
  next=takeAdventureCard(next,next.pendingCards[0].id,{skip:true});next=takeAdventureCard(next,next.pendingCards[0].id,{replaceId:next.team[0].id});assert.equal(next.status,'reward');assert.equal(next.gold,30);assert.equal(next.team.length,8);
});

test('节点强化作用全队且后续招募继承，普通与遗物同类效果遵守合并上限',()=>{
  let r=settleAdventureEncounter(win(fresh()));r=takeAdventureCard(r,r.pendingCards[0].id);r.offers=['damage0'];r=takeAdventureReward(r,'damage0');
  assert.equal(teamBonuses(r).damage[0],5);assert(r.team.every(c=>c.damage[0]===0));r.relics.damage=15;assert.deepEqual(teamBonuses(r).damage,[15,15]);
  const node=r.map[1].find(n=>r.map[0][0].next.includes(n.id));node.type='battle';const next=enterAdventureNode(r,node.id);assert(next.team.every(c=>next.match.adventure.profiles[c.id].damage[0]===15));
});

test('商人库存固定，满员购卡先选替换再扣款，售罄不可重复买，离开只休息一次',()=>{
  const r=fresh('merchant',8);r.gold=200;r.team.forEach(c=>{c.rest=0;c.hp=1;});const item=r.shop.find(i=>i.type==='card'),before=structuredClone(r);
  assert.deepEqual(JSON.parse(JSON.stringify(r)).shop,r.shop);assert.throws(()=>buyAdventureItem(r,item.id),/小队已满/);assert.deepEqual(r,before);
  const bought=buyAdventureItem(r,item.id,r.team[0].id);assert.equal(bought.gold,200-item.price);assert.equal(bought.team.length,8);assert.equal(bought.shop.find(i=>i.id===item.id).sold,true);assert.throws(()=>buyAdventureItem(bought,item.id,bought.team[0].id),/售出/);
  const left=leaveAdventureMerchant(bought);assert.equal(left.status,'map');assert.equal(left.floor,1);assert.equal(left.team[0].rest,1);assert.throws(()=>leaveAdventureMerchant(left),/不在商人/);
});

test('通关及失败清空可用金币，保留获取记录，通关补给包只入账一次',()=>{
  let r=fresh('final');r.gold=20;r.match.status='finished';r.match.winner=0;r.match.expedition.defeated[1]=r.match.expedition.roster;
  r=settleAdventureEncounter(r);assert.equal(r.status,'won');assert.equal(r.gold,0);assert.equal(r.endingGold,80);assert.equal(r.goldEarned,60);
  const s=freshSession();s.adventure=r;const awarded=awardAdventurePack(s);assert.equal(awarded.supply.packs,5);assert.equal(awardAdventurePack(awarded).supply.packs,5);
  const active=fresh();active.gold=40;assert.equal(abandonAdventure(active).gold,0);
});

test('新版地图商人可达且不破坏500个种子的路线数量约束',()=>{
  for(let seed=0;seed<500;seed++){const map=generateAdventureMap(seed);assert(validateAdventureMap(map));assert.equal(map.flat().filter(n=>n.type==='merchant').length,2);}
});

test('真实原战斗场景在首发前公开固定队列，禁止把已退场卡再选入，并保存原收藏隔离',()=>{
  const s=freshSession({laboratory:true});s.adventure=fresh();s.adventure.team=s.adventure.team.map(c=>({...c}));const h=appHarness(s,{adventureScene:true});
  assert.match(h.app.innerHTML,/NPC固定出场顺序/);for(const c of s.adventure.match.expedition.roster)assert(h.app.innerHTML.includes(CARD[c.cardId].name));
  h.run('draft=[teamBattleChoices(store.match,0)[0].id]');h.click('submit-cards');h.run('send(aiAction(store.match,1,()=>.99))');
  const saved=JSON.parse(h.storage.get(SAVE_KEY));assert.deepEqual(saved.players,s.players);assert(saved.adventure.match.expedition);assert.equal(saved.match,s.match);
});

test('NPC全部撤退仍只判节点胜利，不产生击败金币或敌卡候选',()=>{
  const r=fresh();let m=select(r.match);
  for(let i=0;i<3;i++){m.phase='battle-action';m.battle.actor=1;m.battle.remaining[1]=1;m=dispatch(m,{type:'retreat',player:1});if(i<2)m=select(m);}
  assert.equal(m.winner,0);r.match=m;const settled=settleAdventureEncounter(r);assert.equal(settled.gold,0);assert.equal(settled.status,'reward');assert.equal(settled.pendingCards.length,0);assert.equal(settled.team.length,6);
});

test('玩家连续两张撤退耗尽名额，其他健康队员不能追加，但队伍完整保留',()=>{
  const r=fresh();let m=select(r.match);
  for(let i=0;i<2;i++){m.phase='battle-action';m.battle.actor=0;m.battle.remaining[0]=1;m=dispatch(m,{type:'retreat',player:0});if(i<1)m=select(m);}
  assert.equal(m.winner,1);assert.equal(m.expedition.units[0].length,2);assert.equal(m.inventories[0].length,6);assert.equal(teamBattleChoices(m,0).length,0);
  r.match=m;assert.equal(settleAdventureEncounter(r).status,'map');
});

test('回生伏印实际施放一次后，换对手仍不可再施放',()=>{
  const s=freshSession({laboratory:true}),cards=s.players[0].cards,lead=cards.find(c=>c.cardId==='cangquanyuan');
  let r=createAdventure(cards,[lead,...cards.filter(c=>c.id!==lead.id).slice(0,5)].map(c=>c.id),102);r=enterAdventureNode(r,'1-0');let m=select(r.match,lead.id);
  m.phase='battle-action';m.battle.actor=0;m.battle.hp[0]=Math.floor(CARD.cangquanyuan.hp/2)-1;m.battle.hp[1]=999;
  const skill=CARD.cangquanyuan.skills.findIndex(s=>s.effect==='revive-ward');m=dispatch(m,{type:'attack',player:0,skill});assert.equal(m.battle.reviveUsed[0],true);
  m=strike(m);m=select(m);assert.equal(m.battle.reviveUsed[0],true);assert.equal(skillAvailable(m.battle,0,skill),false);
});

test('实际持卡进化使用同一名额，关联幼体在单位退场后不可再登场',()=>{
  const cards=freshSession({laboratory:true}).players[0].cards,ids=['yajiaolu','genguan',...CARDS.filter(c=>!['yajiaolu','genguan'].includes(c.id)).slice(0,4).map(c=>c.id)].map(id=>cards.find(c=>c.cardId===id).id);
  let r=createAdventure(cards,ids,102);r=enterAdventureNode(r,'1-0');let m=select(r.match,ids[0]);m.phase='battle-action';m.battle.actor=0;m.battle.hp[1]=999;
  m=dispatch(m,{type:'attack',player:0,skill:1,evolutionId:ids[1]});assert.equal(m.battle.cards[0],'genguan');assert.equal(m.expedition.units[0].length,1);
  m=dispatch(m,{type:'surrender',player:0});assert(!teamBattleChoices(m,0).some(c=>c.id===ids[0]));assert(m.inventories[0].some(c=>c.id===ids[0]));
});

test('接战沿用攻击声画且不提前播放赢卡转移，补位亮牌与整节点胜利各按对应动作触发',()=>{
  const r=fresh();let before=select(r.match);before.phase='battle-action';before.battle.actor=0;before.battle.hp[1]=1;let after=dispatch(before,{type:'attack',player:0,skill:0});
  let cues=matchFeedback(before,after);assert(cues.some(c=>c.kind==='hit'));assert(!cues.some(c=>['win','victory'].includes(c.kind)||c.transfer));
  before=dispatch(after,{type:'advance'});after=dispatch(before,aiAction(before,1));assert(matchFeedback(before,after).some(c=>c.kind==='reveal'));
  before=structuredClone(after);before.phase='battle-action';before.battle.actor=0;before.battle.hp[1]=1;after=dispatch(before,{type:'attack',player:0,skill:0});assert.equal(after.status,'active');before=select(after);before.phase='battle-action';before.battle.actor=0;before.battle.hp[1]=1;after=dispatch(before,{type:'attack',player:0,skill:0});cues=matchFeedback(before,after);assert.equal(cues.filter(c=>c.kind==='victory').length,1);
});
