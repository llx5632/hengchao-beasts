import test from 'node:test';
import assert from 'node:assert/strict';
import { CARDS, CARD } from '../dist/data.js';
import { freshSession, createLocalMatch, SAVE_KEY } from '../dist/session.js';
import { loadSession } from '../dist/storage.js';
import { SHARD_WEIGHTS, EXCHANGE_COST, RECYCLE_VALUE, normalizeSupply, weightedIndex, drawSupply, exchangeCard, recycleQuote, recycleCards, toggleSupplyLock } from '../dist/supply.js';
import { appHarness } from './helpers/app-harness.mjs';

const ids=()=>{let n=0;return ()=>`test-supply-${n++}`;};
const original=()=>freshSession({laboratory:true});
test('残页完整权重和平均值正确，端点及每个概率区间均可抽到',()=>{
  const bins=Array(10).fill(0);
  for(let i=0;i<10000;i++)bins[weightedIndex(SHARD_WEIGHTS,()=>i/10000)]++;
  assert.deepEqual(bins,SHARD_WEIGHTS.map(w=>w*100));
  assert.equal(SHARD_WEIGHTS.reduce((n,w,i)=>n+w*(i+1),0)/100,4.81);
  assert.equal(SHARD_WEIGHTS.slice(5,9).reduce((a,b)=>a+b,0),29);
  assert.equal(weightedIndex(SHARD_WEIGHTS,()=>0),0);
  assert.equal(weightedIndex(SHARD_WEIGHTS,()=>.999999),9);
});
test('普通出卡边界为30%，卡与残页只增加玩家收藏，不改AI或原会话',()=>{
  const s=original(),snapshot=structuredClone(s);
  const a=drawSupply(s,1,()=>.299999,ids()),b=drawSupply(s,1,()=>.3,ids());
  assert.equal(a.supply.results[0].kind,'card');assert.equal(b.supply.results[0].kind,'shards');
  assert.equal(a.players[0].cards.length,s.players[0].cards.length+1);
  assert.deepEqual(a.players[1],s.players[1]);assert.deepEqual(s,snapshot);
});
test('十连前九次残页、第十次必卡，发奖与保底一次性累计',()=>{
  const s=original(),next=drawSupply(s,10,()=>.999,ids());
  assert.equal(next.supply.draws,10);assert.equal(next.supply.shards,90);
  assert.equal(next.supply.results.filter(r=>r.kind==='card').length,1);
  assert.equal(next.supply.results[9].forced,true);assert.equal(next.supply.streak,0);
  assert.equal(next.players[0].cards.length,s.players[0].cards.length+1);
});
test('十连中途命中保底后立即重新计数，不按固定十次一组',()=>{
  const s=original();s.supply.streak=8;
  const next=drawSupply(s,10,()=>.999,ids());
  assert.equal(next.supply.results[1].forced,true);assert.equal(next.supply.streak,8);
});
test('普通提前出卡重置连续残页，刷新后保底连续，不重复发奖',()=>{
  const s=original();s.supply.streak=8;
  const early=drawSupply(s,1,()=>0,ids());assert.equal(early.supply.streak,0);
  const last=drawSupply(s,1,()=>.999,ids());assert.equal(last.supply.streak,9);
  const restored=loadSession({getItem:()=>JSON.stringify(last)}).store;
  const next=drawSupply(restored,1,()=>.999,ids());
  assert.equal(next.supply.results[0].forced,true);assert.equal(next.supply.streak,0);
  assert.equal(loadSession({getItem:()=>JSON.stringify(next)}).store.players[0].cards.length,next.players[0].cards.length);
});
test('当前及后续卡池按运行数据逐张可抽、可兑换；数量不写死',()=>{
  for(const c of CARDS){
    const s=original();s.supply.streak=9;s.supply.shards=EXCHANGE_COST[c.tier];
    const tiers=['低阶','中阶','高阶'],tierSamples=[.25,.7,.95];
    const pool=CARDS.filter(x=>x.tier===c.tier);
    const values=[tierSamples[tiers.indexOf(c.tier)],(pool.findIndex(x=>x.id===c.id)+.5)/pool.length];
    const draw=drawSupply(s,1,()=>values.shift(),ids());
    assert.equal(draw.supply.results[0].cardId,c.id);
    const redeemed=exchangeCard(s,c.id,ids());
    assert.equal(redeemed.players[0].cards.at(-1).cardId,c.id);
    assert.equal(redeemed.supply.shards,0);assert.equal(redeemed.supply.streak,9);
  }
});
test('重复副本编号唯一，连续兑换不涨价、不改变保底计数',()=>{
  const s=original(),c=CARDS[0],newId=ids();s.supply.shards=EXCHANGE_COST[c.tier]*2;s.supply.streak=5;
  const next=exchangeCard(exchangeCard(s,c.id,newId),c.id,newId);
  assert.equal(next.players[0].cards.length,s.players[0].cards.length+2);
  assert.equal(new Set(next.players.flatMap(p=>p.cards.map(i=>i.id))).size,next.players.flatMap(p=>p.cards).length);
  assert.equal(next.supply.shards,0);assert.equal(next.supply.streak,5);
});
test('兑换不足、未知卡、重复编号及非法抽取数量均原子失败',()=>{
  const s=original(),snapshot=structuredClone(s);
  assert.throws(()=>exchangeCard(s,CARDS[0].id),/不足/);
  assert.throws(()=>exchangeCard(s,'missing'),/不存在/);
  assert.throws(()=>drawSupply(s,10,()=>0,()=>s.players[1].cards[0].id),/冲突/);
  assert.throws(()=>drawSupply(s,2),/仅支持/);assert.throws(()=>drawSupply(s,1,()=>1),/无效/);
  assert.deepEqual(s,snapshot);
});
test('回收只删除指定副本，返还低中高阶20%，不影响其他副本或AI',()=>{
  const s=original(),chosen=['低阶','中阶','高阶'].map(t=>s.players[0].cards.find(i=>CARD[i.cardId].tier===t));
  const next=recycleCards(s,chosen.map(i=>i.id));
  assert.equal(next.supply.shards,chosen.reduce((n,i)=>n+RECYCLE_VALUE[CARD[i.cardId].tier],0));
  assert.equal(next.players[0].cards.length,s.players[0].cards.length-chosen.length);
  assert.deepEqual(next.players[1],s.players[1]);
  for(const c of CARDS)assert.equal(RECYCLE_VALUE[c.tier],EXCHANGE_COST[c.tier]/5);
});
test('已锁副本、别人的卡、重复或空回收清单均不能销毁',()=>{
  const s=original(),id=s.players[0].cards[0].id,locked=toggleSupplyLock(s,id);
  assert.throws(()=>recycleCards(locked,[id]),/锁定/);
  assert.throws(()=>recycleCards(s,[s.players[1].cards[0].id]),/不在/);
  assert.throws(()=>recycleCards(s,[id,id]),/不重复/);assert.throws(()=>recycleCards(s,[]),/请选择/);
  assert.equal(toggleSupplyLock(locked,id).supply.locked.length,0);
});
test('最后副本、不足五张和进化配套提示基于实际回收内容，发现记录不丢失',()=>{
  const s=original();s.players[0].cards=s.players[0].cards.filter(i=>['yajiaolu','genguan'].includes(i.cardId));
  const selected=s.players[0].cards.map(i=>i.id),quote=recycleQuote(s,selected),next=recycleCards(s,selected);
  assert.equal(quote.remaining,0);assert.equal(quote.lastSpecies.length,selected.length);assert.equal(quote.evolutionAffected,true);
  assert(next.supply.discovered.includes('genguan'));assert(next.supply.discovered.includes('yajiaolu'));
});
test('活动对局和未封存选卡期间均不更改收藏快照',()=>{
  const s=original();s.match=createLocalMatch('point',s.players);
  const before=structuredClone(s);
  for(const action of [()=>drawSupply(s),()=>exchangeCard(s,CARDS[0].id),()=>recycleCards(s,[s.players[0].cards[0].id]),()=>toggleSupplyLock(s,s.players[0].cards[0].id)])assert.throws(action,/完成当前对局/);
  assert.deepEqual(s,before);
});
test('旧存档缺少补给字段时补默认，不改变收藏、对局、教程或音量',()=>{
  const s=original();delete s.supply;s.match=createLocalMatch('battle',s.players);s.musicVolume=13;
  const next=loadSession({getItem:()=>JSON.stringify(s)}).store;
  assert.equal(next.supply.shards,0);assert.equal(next.supply.streak,0);
  assert.deepEqual(next.players,s.players);assert.deepEqual(next.match,s.match);assert.equal(next.musicVolume,13);
  assert.equal(next.supply.discovered.length,new Set(s.players[0].cards.map(i=>i.cardId)).size);
});
test('损坏补给数值和陈旧锁定安全恢复，余额和保底均合法',()=>{
  const s=normalizeSupply({shards:-3,draws:NaN,streak:200,locked:['gone'],discovered:['missing'],results:[null,{kind:'shards',amount:999}]},[]);
  assert.equal(s.shards,0);assert.equal(s.streak,9);assert.equal(s.draws,0);assert.deepEqual(s.locked,[]);assert.deepEqual(s.results,[]);
});
test('保存失败不提交抽取结果，重试同一批结果且不重新摇奖',()=>{
  const s=original();s.tutorial={status:'skipped',version:1};const h=appHarness(s);
  let rolls=0;const newId=ids();h.context.drawSupply=(value,count)=>{rolls++;return drawSupply(value,count,()=>.999,newId);};
  h.click('supply');h.blockStorage();h.click('supply-draw',{count:'10'});
  assert.equal(h.run('store.supply.draws'),0);assert(h.run('!!supplyPending'));assert.equal(rolls,1);
  h.click('supply-draw',{count:'10'});assert.equal(rolls,1);
  h.blockStorage(false);h.click('retry-save');
  const saved=JSON.parse(h.storage.get(SAVE_KEY));
  assert.equal(saved.supply.draws,10);assert.equal(saved.supply.shards,90);assert.equal(rolls,1);
  assert.equal(saved.players[0].cards.length,s.players[0].cards.length+1);
});
test('恢复全卡仅用于测试且保留残页余额、保底与发现记录',()=>{
  const s=original();s.tutorial={status:'skipped',version:1};s.supply.shards=27;s.supply.streak=8;
  const h=appHarness(s);h.click('confirm-reset');
  assert.equal(h.run('store.supply.shards'),27);assert.equal(h.run('store.supply.streak'),8);
  assert.equal(h.run('store.players[0].cards.length'),CARDS.length);
});
