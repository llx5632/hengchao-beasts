import {test} from 'node:test';
import assert from 'node:assert/strict';
import {freshSession} from '../dist/session.js';
import {createAdventure,enterAdventureNode,useAdventurePotion,buyAdventureItem,claimAdventureBonus} from './helpers/prepared-adventure.mjs';
import {adventureFeedbackCues,relayFeedbackCues,rememberAdventureFeedback,consumeAdventureFeedback,ADVENTURE_SOUND_NOTES,adventureSoundSamples,adventureTransitionDuration} from '../dist/adventure-feedback.js';
import {readyAdventurePair} from './helpers/adventure-fixture.mjs';
import {dispatch,aiAction} from '../dist/engine.js';
import {CARD} from '../dist/data.js';

function session(){const s=freshSession({laboratory:true});s.adventure=createAdventure(s.players[0].cards,s.players[0].cards.slice(0,6).map(c=>c.id),102);return s;}
const next=(s,r)=>({...s,adventure:r});
test('路线确认只反映已推进节点，预览和刷新均没有声画事件',()=>{
  const s=session(),before=structuredClone(s);s.adventure.map[0][0].type='battle';
  const after=next(s,enterAdventureNode(s.adventure,'1-0'));
  assert.deepEqual(adventureFeedbackCues(s,after),[{kind:'route',from:null,to:'1-0'}]);
  assert.deepEqual(adventureFeedbackCues(after,structuredClone(after)),[]);
  assert.equal(before.adventure.completed.length,0);
});
test('随机事件揭晓对应真实类型，一次推进只产生一次翻面',()=>{
  const s=session();Object.assign(s.adventure.map[0][0],{type:'event',event:'potion'});
  const cues=adventureFeedbackCues(s,next(s,enterAdventureNode(s.adventure,'1-0')));
  assert.deepEqual(cues.map(c=>c.kind),['route','event','potion']);assert.equal(cues[1].type,'potion');
});
test('疗伤表现使用实际HP增量，连续休息满两次同样反馈有效恢复',()=>{
  const s=session();s.adventure.team[0].hp=20;s.adventure.team[0].rest=0;s.adventure.potions=1;
  const after=next(s,useAdventurePotion(s.adventure,s.adventure.team[0].id));
  const cue=adventureFeedbackCues(s,after)[0];assert.equal(cue.kind,'heal');assert.equal(cue.members[0].to-cue.members[0].from,Math.min(CARD[s.adventure.team[0].cardId].hp-20,Math.ceil(CARD[s.adventure.team[0].cardId].hp*.4)));
  const rested=structuredClone(s);rested.adventure.team[0].rest=2;
  assert.equal(adventureFeedbackCues(s,rested)[0].kind,'heal');
  const full=structuredClone(s);full.adventure.team[0].rest=1;
  assert.equal(adventureFeedbackCues(s,full)[0].kind,'rest');
});
test('金币入账按累计实际所得，结束清零不会误播购买扣款',()=>{
  const s=session(),after=structuredClone(s);after.adventure.gold=20;after.adventure.goldEarned=20;
  assert.deepEqual(adventureFeedbackCues(s,after),[{kind:'coins',amount:20,from:0,to:20}]);
  const ended=structuredClone(after);ended.adventure.status='lost';ended.adventure.gold=0;
  assert.deepEqual(adventureFeedbackCues(after,ended),[]);
});
test('购买反馈只在商品确认售出后产生，不在选替换卡时播放',()=>{
  const s=session();s.adventure.map[0][0].type='merchant';s.adventure=enterAdventureNode(s.adventure,'1-0');s.adventure.gold=1000;
  const item=s.adventure.shop.find(v=>v.type==='potion'),after=next(s,buyAdventureItem(s.adventure,item.id));
  assert.equal(adventureFeedbackCues(s,after).find(c=>c.kind==='purchase').amount,item.price);
  assert.deepEqual(adventureFeedbackCues(s,structuredClone(s)),[]);
});
test('发现补给与手动领取分开反馈，重复绘制和开始新冒险不重播',()=>{
  const s=session(),found=structuredClone(s);found.adventure.bonusRewards=[{nodeId:'1-0',status:'pending'}];
  assert.equal(adventureFeedbackCues(s,found)[0].kind,'pack-found');
  const claimed=claimAdventureBonus(found,'1-0');assert.equal(adventureFeedbackCues(found,claimed)[0].kind,'pack-claim');
  assert.deepEqual(adventureFeedbackCues(claimed,structuredClone(claimed)),[]);
  const another=session();another.adventure.id+='new';assert.deepEqual(adventureFeedbackCues(found,another),[]);
});
test('通关只在首次成为won时反馈5包，稍后开启不重放',()=>{
  const s=session(),won=structuredClone(s);won.adventure.status='won';
  assert.deepEqual(adventureFeedbackCues(s,won),[{kind:'clear',packs:5}]);
  assert.deepEqual(adventureFeedbackCues(won,{...won,adventure:{...won.adventure,packDeferred:true}}),[]);
});
test('接战区分击败、撤退与补位，存活者换对手不误播入场',()=>{
  const s=session();s.adventure.map[0][0].type='battle';let m=readyAdventurePair(enterAdventureNode(s.adventure,'1-0').match,{dispatch,aiAction});
  m.phase='battle-action';m.battle.actor=0;m.battle.hp[1]=1;m.battle.shield[1]=0;
  const out=dispatch(m,{type:'attack',player:0,skill:0});assert.deepEqual(relayFeedbackCues(m,out),[{kind:'relay-out',side:1,escaped:false}]);
  const incoming=readyAdventurePair(out,{dispatch,aiAction});assert.deepEqual(relayFeedbackCues(out,incoming),[{kind:'relay-in',side:1}]);
  assert.deepEqual(relayFeedbackCues(incoming,structuredClone(incoming)),[]);
  const escaped=structuredClone(out);escaped.expedition.escaped[1].push(m.battle.instances[1]);assert.equal(relayFeedbackCues(m,escaped)[0].escaped,true);
});
test('跨页反馈凭据只消费一次，并拒绝过期或其他冒险节点',()=>{
  const data=new Map(),storage={setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k),removeItem:k=>data.delete(k)},s=session(),cues=[{kind:'clear',packs:5}];
  rememberAdventureFeedback(s,cues,storage,100);assert.deepEqual(consumeAdventureFeedback(s,storage,200),cues);assert.deepEqual(consumeAdventureFeedback(s,storage,201),[]);
  rememberAdventureFeedback(s,cues,storage,100);assert.deepEqual(consumeAdventureFeedback(s,storage,15101),[]);
  rememberAdventureFeedback(s,cues,storage,100);const other=structuredClone(s);other.adventure.node={id:'2-0'};assert.deepEqual(consumeAdventureFeedback(other,storage,200),[]);
});
test('反馈凭据写入受限时不影响已保存的游戏结果',()=>{
  const s=session(),storage={setItem(){throw Error('blocked');},getItem(){throw Error('blocked');}};
  assert.doesNotThrow(()=>rememberAdventureFeedback(s,[{kind:'clear'}],storage));assert.deepEqual(consumeAdventureFeedback(s,storage),[]);
});
test('全部冒险声音均为确定、非静音、不削波的短样本',()=>{
  const signatures=new Set();
  for(const kind of Object.keys(ADVENTURE_SOUND_NOTES)){
    const samples=adventureSoundSamples(kind);assert(samples.length>1000&&samples.length<22050);
    assert(samples.some(v=>Math.abs(v)>.01));assert(samples.every(v=>Number.isFinite(v)&&Math.abs(v)<1));
    assert.deepEqual(samples,adventureSoundSamples(kind));signatures.add(`${samples.length}:${samples[200]}`);
  }
  assert.equal(signatures.size,Object.keys(ADVENTURE_SOUND_NOTES).length);
});
test('跨页过场等待短音播放完整，减少动态效果不截断通关旋律',()=>{
  assert(adventureTransitionDuration([{kind:'rest'},{kind:'coins'},{kind:'pack-found'}])>=800);
  assert(adventureTransitionDuration([{kind:'clear'}],{reducedMotion:true})>=1010);
  assert.equal(adventureTransitionDuration([{kind:'clear'}],{reducedMotion:true,audible:false}),140);
  const route=adventureTransitionDuration([{kind:'route'},{kind:'event'}]);assert(route>=420&&route<600);
});
