import test from 'node:test';
import assert from 'node:assert/strict';
import {CARDS,CARD,STARTERS,ELEMENTS} from '../dist/data.js';
import {freshSession,upgradeSession,COLLECTION_REVISION,SAVE_KEY,createLocalMatch} from '../dist/session.js';
import {loadSession} from '../dist/storage.js';
import {beginTutorialLesson,tutorialAction,normalizeTutorial} from '../dist/tutorial.js';
import {drawTutorialSupply,drawSupply} from '../dist/supply.js';
import {appHarness} from './helpers/app-harness.mjs';

const ids=()=>{let i=0;return ()=>`lesson-test-${i++}`;};
function lesson(){const value=freshSession();value.tutorial=beginTutorialLesson(null,'supply');return value;}
test('新玩家从五属性低阶卡起步，AI始终为动态完整卡池',()=>{
  const s=freshSession();assert.deepEqual(s.players[0].cards.map(c=>c.cardId),STARTERS);
  assert.deepEqual(new Set(s.players[0].cards.map(i=>CARD[i.cardId].element)),new Set(ELEMENTS));
  assert(s.players[0].cards.every(i=>CARD[i.cardId].tier==='低阶'));
  assert.deepEqual(s.players[1].cards.map(i=>i.cardId),CARDS.map(c=>c.id));
  assert.equal(s.collectionRevision,COLLECTION_REVISION);assert.equal(s.supply.tutorialDraws,0);
});
test('本次旧存档统一清空收藏、对局、余额、保底及教学奖励，偏好保留且只执行一次',()=>{
  const old=freshSession({laboratory:true});delete old.collectionRevision;
  old.match=createLocalMatch('point',old.players);old.supply.shards=999;old.supply.streak=9;old.supply.tutorialDraws=3;
  old.supply.results=[{kind:'shards',amount:10}];old.selectionDrafts={battle:['old']};old.lineupPresets=[{name:'old'}];old.easterEgg={status:'completed'};old.tutorial={version:1,status:'completed'};
  old.musicVolume=17;old.effectsEnabled=false;
  const loaded=loadSession({getItem:()=>JSON.stringify(old)});assert.equal(loaded.sessionUpdated,true);
  const s=loaded.store;assert.deepEqual(s.players,freshSession().players);assert.equal(s.match,null);
  assert.equal(s.supply.shards,0);assert.equal(s.supply.streak,0);assert.equal(s.supply.draws,0);assert.equal(s.supply.tutorialDraws,0);assert.deepEqual(s.supply.results,[]);
  assert.deepEqual(s.selectionDrafts,{});assert.deepEqual(s.lineupPresets,[]);assert.equal(s.easterEgg,null);assert.equal(s.tutorial.status,'welcome');
  assert.equal(s.musicVolume,17);assert.equal(s.effectsEnabled,false);
  s.players[0].cards.pop();s.supply.shards=7;s.tutorial=beginTutorialLesson(null,'supply');
  const snapshot=structuredClone(s);assert.equal(upgradeSession(s),false);assert.deepEqual(s,snapshot);
});
test('一次单抽及两次十连真实入账，第二次十连在全低阶随机结果下仍至少有一高阶',()=>{
  let s=lesson();const id=ids(),originalAI=structuredClone(s.players[1]);
  for(const step of [0,1,2]){
    s=drawTutorialSupply(s,step,()=>0,id);
    assert.equal(s.supply.results.length,step===0?1:10);assert.equal(s.supply.tutorialDraws,step+1);
    assert(s.supply.results.every(r=>r.source==='tutorial'));
  }
  assert.equal(s.supply.draws,21);assert.equal(s.players[0].cards.length,STARTERS.length+21);assert.deepEqual(s.players[1],originalAI);
  assert(s.supply.results.some(r=>r.kind==='card'&&CARD[r.cardId].tier==='高阶'));
  assert.equal(s.supply.results.at(-1).tutorialHigh,true);
  assert.equal(new Set(s.players.flatMap(p=>p.cards.map(i=>i.id))).size,s.players.flatMap(p=>p.cards).length);
});
test('已自然获得高阶时不另加卡、不改残页为额外奖励，普通补给不使用教学保障',()=>{
  let s=lesson();s.supply.tutorialDraws=2;const rolls=[0,.95,0];const next=drawTutorialSupply(s,2,()=>rolls.length?rolls.shift():.999,ids());
  assert.equal(next.supply.results.length,10);assert(next.supply.results.some(r=>r.kind==='card'&&CARD[r.cardId].tier==='高阶'));
  assert(next.supply.results.every(r=>!r.tutorialHigh));
  const normal=drawSupply(freshSession(),10,()=>0,ids());assert(normal.supply.results.every(r=>r.kind==='card'&&CARD[r.cardId].tier==='低阶'));
});
test('禁止抢先十连或重复领取，暂停、刷新和重温不重置教学领取次数',()=>{
  let s=lesson();assert.throws(()=>drawTutorialSupply(s,1),/顺序/);
  s=drawTutorialSupply(s,0,()=>.999,ids());assert.throws(()=>drawTutorialSupply(s,0),/顺序/);
  s.tutorial.status='paused';const resumed=loadSession({getItem:()=>JSON.stringify(s)}).store;
  assert.equal(resumed.tutorial.lesson,'supply');assert.equal(resumed.supply.tutorialDraws,1);
  resumed.tutorial=beginTutorialLesson(null,'supply');assert.throws(()=>drawTutorialSupply(resumed,0),/顺序/);
});
test('抽卡教学后必须先打开收藏并确认查看，才能进入最终结束画面',()=>{
  let s=beginTutorialLesson(null,'supply');assert.throws(()=>tutorialAction(s,{type:'supply-done',completedSteps:2}),/先完成/);
  s=tutorialAction(s,{type:'supply-done',completedSteps:3});assert.equal(s.lesson,'collection');assert.equal(s.summary,false);
  assert.throws(()=>tutorialAction(s,{type:'collection-done'}),/先打开/);
  s=tutorialAction(s,{type:'collection-open'});assert.equal(s.collectionOpened,true);
  s=tutorialAction(s,{type:'collection-done'});assert.equal(s.summary,true);assert.equal(tutorialAction(s,{type:'explore'}).status,'completed');
  assert.equal(normalizeTutorial(s).lesson,'collection');
});
test('教学抽取存档失败不领取，重试保存同一结果，完成后收藏页面显示真实持有卡',()=>{
  const value=lesson(),h=appHarness(value);h.blockStorage();h.click('tutorial-supply-draw',{step:'0'});
  assert.equal(h.run('store.supply.tutorialDraws'),0);assert.equal(h.run('store.supply.draws'),0);
  h.blockStorage(false);h.click('retry-save');h.click('supply-skip');assert.equal(h.run('store.supply.tutorialDraws'),1);
  for(const step of [1,2]){h.click('tutorial-supply-draw',{step:String(step)});h.click('supply-skip');}
  const saved=JSON.parse(h.storage.get(SAVE_KEY));assert.equal(saved.supply.draws,21);
  h.click('tutorial-supply-done');assert.match(h.app.innerHTML,/查看我的收藏/);
  h.click('tutorial-collection-open');assert.match(h.app.innerHTML,new RegExp(`当前持有 ${saved.players[0].cards.length} 张`));
  h.click('tutorial-collection-done');assert.match(h.app.innerHTML,/现在可以自由探索了/);
  const before=h.run('store.players[0].cards.length');h.click('tutorial-explore');assert.equal(h.run('route'),'home');
  h.click('tutorial-supply-open');h.click('tutorial-supply-draw',{step:'0'});assert.equal(h.run('store.players[0].cards.length'),before);
});
