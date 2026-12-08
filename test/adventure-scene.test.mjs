import test from 'node:test';
import assert from 'node:assert/strict';
import {freshSession,createLocalMatch,SAVE_KEY} from '../dist/session.js';
import {createAdventure,enterAdventureNode,advanceAdventureMatch} from './helpers/prepared-adventure.mjs';
import {dispatch,aiAction} from '../dist/engine.js';
import {lastAdventureOpponent} from './helpers/adventure-fixture.mjs';
import {appHarness} from './helpers/app-harness.mjs';

function fixture({final=false}={}){
  const s=freshSession({laboratory:true});s.autoAdvance=false;s.effectsEnabled=false;s.musicEnabled=false;
  s.tutorial={version:1,status:'skipped'};
  s.match=createLocalMatch('battle',s.players);
  s.selectionDrafts={battle:[s.players[0].cards[8].id]};s.selectionLobby=true;
  let r=createAdventure(s.players[0].cards,s.players[0].cards.slice(0,6).map(c=>c.id),102);
  if(final){r.floor=11;r.position='11-0';}
  r=enterAdventureNode(r,final?'12-0':'1-0');s.adventure=r;return s;
}
function ready(s){
  let r=s.adventure;
  for(const p of [0,1])r=advanceAdventureMatch(r,{type:'select',player:p,ids:[r.match.inventories[p][0].id]});
  if(r.node.type==='final')r.match=lastAdventureOpponent(r.match,{dispatch,aiAction});
  r=advanceAdventureMatch(r,{type:'advance'});
  for(const p of [0,1])r=advanceAdventureMatch(r,{type:'rps',player:p,value:p===0?'rock':'scissors'});
  s.adventure=advanceAdventureMatch(r,{type:'advance'});return s;
}
const saved=h=>JSON.parse(h.storage.get(SAVE_KEY));

test('冒险直接使用正式matchView，选卡草稿和暂停只写节点对局，不覆盖原对局收藏',()=>{
  const s=fixture(),h=appHarness(s,{adventureScene:true});
  assert.match(h.app.innerHTML,/selection-grid/);assert.match(h.app.innerHTML,/冒险第1层/);
  assert.doesNotMatch(h.app.innerHTML,/adv-fighter/);
  h.run(`draft=[store.match.inventories[0][0].id];saveDraft()`);
  h.click('submit-cards');h.run('send(aiAction(store.match,1,()=>.999))');
  const value=saved(h);assert.equal(value.adventure.match.phase,'battle-reveal');
  assert.deepEqual(value.players,s.players);assert.deepEqual(value.match,s.match);assert.deepEqual(value.selectionDrafts,s.selectionDrafts);
  h.click('adventure-map');assert.equal(h.run('window.location.href'),'adventure.html');
  assert.equal(saved(h).adventure.status,'encounter');assert.equal(saved(h).adventure.completed.length,0);
});
test('正式场景中的冒险攻击保留1.5倍率与伤势，预览不会改变真实状态',()=>{
  const s=ready(fixture());s.adventure.match.battle.cards=['tanling','taituan'];s.adventure.match.battle.hp=[20,65];
  s.adventure.match.battle.adventure.profiles[s.adventure.team[0].id].damage=[5,0];
  const h=appHarness(s,{adventureScene:true}),before=JSON.stringify(s.adventure.match);
  assert.match(h.app.innerHTML,/combat-layout/);assert.match(h.app.innerHTML,/（基础30＋强化5）×冒险克制1.5/);
  assert.equal(h.run('JSON.stringify(store.match)'),before);
  h.run("send({type:'attack',player:0,skill:0})");const value=saved(h);
  assert.equal(value.adventure.match.battle.hp[1],13);assert.equal(value.adventure.match.battle.hp[0],20);
  assert.deepEqual(value.players,s.players);assert.deepEqual(value.match,s.match);
});
test('正式场景通关结算保存失败后阻止重放，重试一次发包并返回冒险路线',()=>{
  const s=ready(fixture({final:true}));s.adventure.match.battle.hp[1]=1;s.adventure.match.battle.shield[1]=0;
  const h=appHarness(s,{adventureScene:true});h.run("send({type:'attack',player:0,skill:0})");
  assert.match(h.app.innerHTML,/结算节点并返回路线/);h.blockStorage();h.click('adventure-settle');
  assert.equal(saved(h).adventure.status,'encounter');assert.equal(saved(h).supply.packs,0);
  h.click('adventure-settle');h.blockStorage(false);h.click('retry-save');
  const value=saved(h);assert.equal(value.adventure.status,'won');assert.equal(value.supply.packs,5);
  assert.deepEqual(value.players,s.players);assert.deepEqual(value.match,s.match);
  assert.equal(h.run('window.location.href'),'adventure.html');
});
test('冒险节点禁止零HP战斗卡，AI代选同样排除，拼点仍可按满状态使用',()=>{
  const s=fixture(),m=s.adventure.match,first=m.inventories[0][0].id;m.adventure.profiles[first].hp=0;
  assert.throws(()=>dispatch(m,{type:'select',player:0,ids:[first]}),/恢复后/);
  assert.notEqual(aiAction(m,0,()=>.999).ids[0],first);
  const h=appHarness(s,{adventureScene:true});assert.match(h.app.innerHTML,/button disabled class="beast-card/);
  const point=structuredClone(m);point.mode='point';delete point.expedition;
  assert.equal(dispatch(point,{type:'select',player:0,ids:point.inventories[0].slice(0,5).map(c=>c.id)}).selections[0].length,5);
});
