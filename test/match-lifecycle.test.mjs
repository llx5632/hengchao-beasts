import test from 'node:test';
import assert from 'node:assert/strict';
import {freshSession,createLocalMatch,upgradeSession,RULES_REVISION,SAVE_KEY} from '../dist/session.js';
import {createMatch} from '../dist/engine.js';
import {loadSession} from '../dist/storage.js';
import {createAdventure} from './helpers/prepared-adventure.mjs';
import {beginTutorialLesson} from '../dist/tutorial.js';
import {appHarness} from './helpers/app-harness.mjs';

function session(){
  const s=freshSession({laboratory:true});s.supply.packs=4;s.supply.shards=77;s.supply.streak=8;s.supply.tutorialDraws=3;
  s.musicVolume=13;s.effectsEnabled=false;s.difficulty='hard';s.lineupPresets=[{id:'keep',mode:'battle',name:'保留方案',cardIds:['tanling']}];s.easterEgg={version:1,status:'completed',step:2};
  return s;
}
const adventure=s=>createAdventure(s.players[0].cards,s.players[0].cards.slice(0,6).map(c=>c.id),102);
const assets=s=>structuredClone({players:s.players,supply:s.supply,lineupPresets:s.lineupPresets,musicVolume:s.musicVolume,effectsEnabled:s.effectsEnabled,difficulty:s.difficulty,easterEgg:s.easterEgg});

for(const mode of ['battle','point'])for(const status of ['active','finished'])test(`${mode} ${status}旧局取消且不重放转卡，当前版本新局可保存续玩`,()=>{
  const s=session();s.match=createLocalMatch(mode,s.players);s.match.status=status;s.match.transfers=[{from:1,to:0,id:'settled',cardId:'panjia'}];delete s.match.rulesRevision;
  s.selectionDrafts={battle:['obsolete'],point:['obsolete']};s.selectionLobby=true;const before=assets(s);
  const result=loadSession({getItem:()=>JSON.stringify(s)});assert(result.sessionUpdated);assert.equal(result.store.match,null);assert.deepEqual(result.store.selectionDrafts,{});assert.equal(result.store.selectionLobby,false);assert.deepEqual(assets(result.store),before);
  result.store.match=createLocalMatch(mode,result.store.players,'hard');const next=structuredClone(result.store);assert(!upgradeSession(next));assert.deepEqual(next.match,result.store.match);
});

test('新对局统一带规则版本、公开出点记录从空数组开始，不需要旧字段重建',()=>{
  const s=session(),m=createMatch('point',s.players.map(p=>p.cards));assert.equal(m.rulesRevision,RULES_REVISION);assert.deepEqual(m.pointHistory,[]);
  assert.equal(createLocalMatch('battle',s.players).rulesRevision,RULES_REVISION);assert.equal(adventure(s).rulesRevision,RULES_REVISION);assert.equal(beginTutorialLesson(null,'battle').match.rulesRevision,RULES_REVISION);
});

test('会话规则升级统一取消普通局、冒险和教学局，永久资产与已领取奖励不变',()=>{
  const s=session();s.match=createLocalMatch('point',s.players);s.adventure=adventure(s);s.tutorial=beginTutorialLesson(null,'point');s.rulesRevision='obsolete';const before=assets(s);
  assert(upgradeSession(s));assert.equal(s.match,null);assert.equal(s.adventure,null);assert.equal(s.tutorial.match,null);assert.equal(s.tutorial.status,'available');assert.deepEqual(assets(s),before);assert.equal(s.rulesRevision,RULES_REVISION);
  assert(!upgradeSession(s));
});

for(const invalid of ['map','node'])test(`旧冒险${invalid==='map'?'地图规则':'节点对局'}取消，不影响当前普通对局或已结算补给包`,()=>{
  const s=session();s.match=createLocalMatch('battle',s.players);s.adventure=adventure(s);
  if(invalid==='map')delete s.adventure.rulesRevision;
  else{s.adventure.status='encounter';s.adventure.match=createLocalMatch('battle',s.players);delete s.adventure.match.rulesRevision;}
  const current=structuredClone(s.match),before=assets(s);assert(upgradeSession(s));assert.equal(s.adventure,null);assert.deepEqual(s.match,current);assert.deepEqual(assets(s),before);
  const h=appHarness(s,{adventureScene:true});assert.equal(h.renders,0);assert.equal(h.run('window.location.href'),'adventure.html');
});

for(const status of ['active','paused'])test(`旧${status}教学对局取消，抽卡领取记录保留且当前教学可继续`,()=>{
  const s=session();s.tutorial=beginTutorialLesson(null,'battle');s.tutorial.status=status;delete s.tutorial.match.rulesRevision;const before=assets(s);
  assert(upgradeSession(s));assert.equal(s.tutorial.status,'available');assert.equal(s.tutorial.match,null);assert.deepEqual(assets(s),before);
  s.tutorial=beginTutorialLesson(null,'point');const snapshot=structuredClone(s);assert(!upgradeSession(s));assert.deepEqual(s,snapshot);
});

test('不再执行历史清空收藏或逐卡补发，删除历史标记也不改变当前资产及对局',()=>{
  const s=session();delete s.collectionRevision;for(const key of ['twinCardsGranted','leafStagGranted','budDeerGranted'])delete s[key];
  s.players[0].cards=s.players[0].cards.slice(0,6);s.match=createLocalMatch('battle',s.players);const before=structuredClone(s);
  assert(!upgradeSession(s));assert.deepEqual(s,before);const restored=loadSession({getItem:()=>JSON.stringify(s)}).store;assert.deepEqual(restored.players,s.players);assert.deepEqual(restored.supply,s.supply);assert.deepEqual(restored.match,s.match);
});

test('当前普通、冒险与教学状态序列化后原样续玩，不重复取消、不重复领取',()=>{
  const s=session();s.match=createLocalMatch('battle',s.players);s.adventure=adventure(s);s.tutorial=beginTutorialLesson(null,'point');
  const result=loadSession({getItem:()=>JSON.stringify(s)});assert(!result.sessionUpdated);assert.deepEqual(result.store.match,s.match);assert.deepEqual(result.store.adventure,s.adventure);assert.deepEqual(result.store.tutorial,s.tutorial);assert.deepEqual(assets(result.store),assets(s));
});

test('真实大厅取消旧局后落盘，刷新不会恢复旧局；恢复全部卡牌入口仍能完整恢复卡池',()=>{
  const s=session();s.tutorial={version:1,status:'completed'};s.players[0].cards=s.players[0].cards.slice(0,5);s.match=createLocalMatch('point',s.players);delete s.match.rulesRevision;
  const before=assets(s),h=appHarness(s);assert.equal(h.run('store.match'),null);assert.deepEqual(h.run('store.players'),s.players);assert.match(h.app.innerHTML,/恢复全部卡牌/);
  const stored=JSON.parse(h.storage.get(SAVE_KEY));assert.equal(stored.match,null);assert.deepEqual(assets(stored),before);assert.equal(appHarness(stored).run('store.match'),null);
  h.click('reset');h.click('confirm-reset');assert.equal(h.run('store.players[0].cards.length'),h.run('CARDS.length'));assert.equal(h.run('store.players[1].cards.length'),h.run('CARDS.length'));
});
