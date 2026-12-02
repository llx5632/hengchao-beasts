import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupplyPresentation } from '../dist/supply-presentation.js';
import { renderSupplyReveal } from '../dist/supply-view.js';
import { CARDS } from '../dist/data.js';
import { freshSession } from '../dist/session.js';
import { appHarness } from './helpers/app-harness.mjs';

function scenario(rewards,reducedMotion=false){
  let clock=0,id=0,complete=0;const timers=new Map(),frames=[],cues=[];
  const controller=createSupplyPresentation({rewards,reducedMotion,
    onFrame:frame=>frames.push({...frame,time:clock}),onCue:cue=>cues.push({cue,time:clock}),onComplete:()=>complete++,
    now:()=>clock,schedule:(callback,delay)=>{const key=++id;timers.set(key,{callback,at:clock+delay});return key;},cancel:key=>timers.delete(key)});
  return {controller,frames,cues,get complete(){return complete;},get pending(){return timers.size;},
    tick(ms){const target=clock+ms;while(true){const first=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];if(!first||first[1].at>target)break;clock=first[1].at;timers.delete(first[0]);first[1].callback();}clock=target;}};
}
const card={kind:'card',cardId:CARDS[0].id},shards={kind:'shards',amount:5};
test('牌背、转动和正面依次展示，惊喜音与正面同一时点触发',()=>{
  const s=scenario([card]);s.controller.start();
  assert.equal(s.frames.at(-1).phase,'sealed');assert.equal(s.frames.at(-1).reward,null);
  s.tick(400);assert.equal(s.frames.at(-1).phase,'turning');assert.equal(s.frames.at(-1).reward,null);
  s.tick(299);assert.equal(s.cues.length,1);
  s.tick(1);assert.equal(s.frames.at(-1).phase,'revealed');assert.deepEqual(s.cues.at(-1),{cue:'card',time:700});
  s.tick(20000);assert.equal(s.complete,0);assert.equal(s.pending,0);assert.equal(s.frames.at(-1).reward.kind,'card');
  s.controller.next();assert.equal(s.complete,1);
});
test('十连逐份揭晓，残页与卡牌用不同声音，重复启动不会重复播',()=>{
  const rewards=[shards,card,...Array(8).fill(shards)],s=scenario(rewards);
  s.controller.start();s.controller.start();s.tick(20000);
  assert.equal(s.complete,0);assert.equal(s.frames.at(-1).index,1);
  s.controller.next();s.tick(20000);
  assert.deepEqual(s.frames.filter(f=>f.phase==='revealed').map(f=>f.index),rewards.map((_,i)=>i));
  assert.equal(s.cues.filter(c=>c.cue==='open').length,1);assert.equal(s.cues.filter(c=>c.cue==='card').length,1);assert.equal(s.cues.filter(c=>c.cue==='shards').length,9);assert.equal(s.complete,1);
});
test('卡牌翻到正面后才可继续，连点不跳过下一份；残页仍自动推进',()=>{
  const s=scenario([card,shards,card]);s.controller.start();s.controller.next();s.tick(700);s.controller.next();
  assert.equal(s.frames.at(-1).index,0);s.tick(300);s.controller.next();s.controller.next();
  assert.equal(s.frames.at(-1).index,1);assert.equal(s.frames.at(-1).phase,'turning');
  s.tick(720);assert.equal(s.frames.at(-1).index,2);s.tick(600);s.controller.pause();s.controller.next();
  assert.equal(s.complete,0);s.controller.resume();s.controller.next();assert.equal(s.complete,1);
});
test('跳过立即取消后续揭晓与声音，只完成一次且不修改奖励',()=>{
  const rewards=[card,shards],before=structuredClone(rewards),s=scenario(rewards);
  s.controller.start();s.tick(400);s.controller.skip();const count=s.cues.length;
  s.controller.skip();s.tick(20000);assert.equal(s.complete,1);assert.equal(s.cues.length,count);assert.deepEqual(rewards,before);
});
test('切后台暂停计时，返回后继续剩余时长而非瞬间播放所有声音',()=>{
  const s=scenario([card]);s.controller.start();s.tick(150);s.controller.pause();
  s.tick(10000);assert.equal(s.frames.length,1);s.controller.resume();s.tick(249);assert.equal(s.frames.length,1);
  s.tick(1);assert.equal(s.frames.at(-1).phase,'turning');s.tick(300);assert.equal(s.cues.at(-1).cue,'card');
});
test('减少动态效果保留静态揭晓与对应声音，销毁后不再有回调',()=>{
  const s=scenario([shards],true);s.controller.start();s.tick(100);
  assert.equal(s.frames.at(-1).phase,'revealed');assert.equal(s.cues.at(-1).cue,'shards');
  s.controller.dispose();s.tick(20000);assert.equal(s.complete,0);assert.equal(s.pending,0);
});
test('揭晓前不输出卡名和插画，正面阶段使用当前运行卡面',()=>{
  for(const phase of ['sealed','turning']){
    const html=renderSupplyReveal({phase,index:0,total:1,reward:null});
    assert(!html.includes(CARDS[0].name));assert(!html.includes('<img'));
  }
  const html=renderSupplyReveal({phase:'revealed',index:0,total:1,reward:card});
  assert(html.includes(CARDS[0].name));assert(html.includes(encodeURIComponent(CARDS[0].art)));
});
test('动画只能在保存成功后开始，跳过不会再次抽奖、发卡或扣费',()=>{
  const value=freshSession();value.tutorial={version:1,status:'skipped'};value.supply.streak=9;
  const h=appHarness(value);h.click('supply');h.blockStorage();h.click('supply-draw',{count:'1'});
  assert.equal(h.run('supplyPresentation'),null);assert.equal(h.run('store.supply.draws'),0);
  h.blockStorage(false);h.click('retry-save');assert(h.run('!!supplyPresentation'));
  const count=h.run('store.players[0].cards.length');h.click('supply-skip');
  assert.equal(h.run('store.players[0].cards.length'),count);assert.equal(h.run('store.supply.draws'),1);assert.equal(h.run('supplyBusy'),false);
});
