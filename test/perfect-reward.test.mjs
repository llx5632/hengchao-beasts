import test from 'node:test';
import assert from 'node:assert/strict';
import {freshSession} from '../dist/session.js';
import {createAdventure,enterAdventureNode,settleAdventureEncounter,perfectAdventureVictory,claimAdventureBonus,awardAdventurePack} from './helpers/prepared-adventure.mjs';
import {dispatch,aiAction} from '../dist/engine.js';
import {lastAdventureOpponent} from './helpers/adventure-fixture.mjs';
function fixture(seed=102){const s=freshSession({laboratory:true});s.adventure=createAdventure(s.players[0].cards,s.players[0].cards.slice(0,6).map(c=>c.id),seed);s.adventure=enterAdventureNode(s.adventure,'1-0');let m=lastAdventureOpponent(s.adventure.match,{dispatch,aiAction});m.phase='battle-action';m.battle.actor=0;m.battle.hp[1]=1;m.battle.shield[1]=0;s.adventure.match=dispatch(m,{type:'attack',player:0,skill:0});return s;}
test('单单位清场可触发，换上第二单位、逃跑、失利或未结束均不触发',()=>{
  const m=fixture().adventure.match;assert(perfectAdventureVictory(m));
  for(const mutate of [m=>m.expedition.units[0].push(['extra']),m=>m.expedition.escaped[1].push({id:'escaped'}),m=>m.winner=1,m=>m.status='active',m=>m.expedition.out[0].push('out')]){const n=structuredClone(m);mutate(n);assert(!perfectAdventureVictory(n));}
});
test('拼点严格五小局全胜，同卡跳过或输一局不算，平手重比后赢该局可以',()=>{
 const m={mode:'point',status:'finished',winner:0,rounds:Array.from({length:5},()=>({kind:'win',winner:0,attempts:2}))};assert(perfectAdventureVictory(m));for(const r of [{kind:'same',winner:null},{kind:'win',winner:1}]){const n=structuredClone(m);n.rounds[2]=r;assert(!perfectAdventureVictory(n));}
});
test('50%判定对同节点稳定，序列化、重试均不重抽，未命中无奖励',()=>{
  const s=fixture();const a=settleAdventureEncounter(s.adventure),b=settleAdventureEncounter(JSON.parse(JSON.stringify(s.adventure)));assert.deepEqual(a.bonusRewards,b.bonusRewards);
  let hit=0;for(let seed=0;seed<1000;seed++){const r=structuredClone(s.adventure);r.seed=seed;hit+=settleAdventureEncounter(r).bonusRewards.length;}assert(hit>450&&hit<550);
  assert.throws(()=>settleAdventureEncounter(a));
});
test('奖励先待领取，点击只加1包，不抽取或改收藏，重复领取拒绝，原对象不突变',()=>{
 const s=fixture(),before=structuredClone(s);s.adventure=settleAdventureEncounter(s.adventure);assert.equal(s.adventure.bonusRewards.length,1);assert.equal(s.supply.packs,0);const claimed=claimAdventureBonus(s,'1-0');assert.equal(claimed.supply.packs,1);assert.equal(claimed.supply.draws,0);assert.deepEqual(claimed.players,before.players);assert.throws(()=>claimAdventureBonus(claimed,'1-0'));assert.equal(s.supply.packs,0);assert.equal(s.adventure.bonusRewards[0].status,'pending');
});
test('通关固定5包与待领额外1包独立，均不重复入账',()=>{
 const s=fixture();s.adventure=settleAdventureEncounter(s.adventure);s.adventure.status='won';const won=awardAdventurePack(s);assert.equal(won.supply.packs,5);const claimed=claimAdventureBonus(won,'1-0');assert.equal(claimed.supply.packs,6);assert.equal(awardAdventurePack(claimed).supply.packs,6);
});
