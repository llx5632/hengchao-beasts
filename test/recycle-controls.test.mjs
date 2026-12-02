import test from 'node:test';
import assert from 'node:assert/strict';
import {CARDS} from '../dist/data.js';
import {freshSession} from '../dist/session.js';
import {recycleGroups,selectRecycleCount,selectRecycleSurplus,recycleCards,RECYCLE_VALUE} from '../dist/supply.js';
import {appHarness} from './helpers/app-harness.mjs';
function scenario(){
  const s=freshSession({laboratory:true}),c=CARDS.find(c=>c.tier==='低阶');s.tutorial={version:1,status:'skipped'};
  s.players[0].cards.push({id:'private-extra-one',cardId:c.id},{id:'private-extra-two',cardId:c.id});
  s.supply.locked=[s.players[0].cards.find(i=>i.cardId===c.id).id];return {s,c};
}
test('按种类聚合，数量选取排除锁定副本，数量边界严格校验',()=>{
  const {s,c}=scenario(),g=recycleGroups(s).find(g=>g.cardId===c.id);
  assert.equal(g.total,3);assert.equal(g.locked,1);assert.equal(g.unlocked.length,2);
  assert.deepEqual(selectRecycleCount(s,c.id,2),['private-extra-one','private-extra-two']);
  for(const n of [-1,3,1.5,NaN])assert.throws(()=>selectRecycleCount(s,c.id,n),/范围/);
  assert.deepEqual(selectRecycleCount(s,c.id,0),[]);
});
test('批量保留数包括锁定卡，保留多于持有时不回收，不选其他种类',()=>{
  const {s,c}=scenario();assert.equal(selectRecycleSurplus(s,1,c.id).length,2);
  assert.equal(selectRecycleSurplus(s,2,c.id).length,1);assert.equal(selectRecycleSurplus(s,4,c.id).length,0);
  const next=recycleCards(s,selectRecycleSurplus(s,1));assert.equal(next.players[0].cards.filter(i=>i.cardId===c.id).length,1);
  assert(next.players[0].cards.some(i=>i.id===s.supply.locked[0]));
});
test('回收界面及确认不包含用户副本编号，默认只有单种数量操作',()=>{
  const {s,c}=scenario(),h=appHarness(s);h.click('supply');h.click('supply-tab',{tab:'recycle'});
  assert(!h.app.innerHTML.includes('private-extra'));assert(!h.app.innerHTML.includes('data-instance='));
  assert(!h.app.innerHTML.includes('每种保留数量'));assert(h.app.innerHTML.includes(`增加${c.name}回收数量`));
  h.click('supply-quantity',{card:c.id,delta:'1'});h.click('supply-quantity',{card:c.id,delta:'1'});h.click('supply-recycle',{card:c.id});
  assert(h.dialog.innerHTML.includes(`${c.name} × 2 张`));assert(!h.dialog.innerHTML.includes('private-extra'));
  h.click('supply-confirm-recycle');assert.equal(h.run('store.supply.shards'),RECYCLE_VALUE[c.tier]*2);
});
test('单种回收不消费另一种已选数量，模式切换和修改保留数清空旧选择',()=>{
  const {s,c}=scenario(),other=CARDS.find(x=>x.id!==c.id),h=appHarness(s);
  h.click('supply');h.click('supply-tab',{tab:'recycle'});
  h.click('supply-quantity',{card:c.id,delta:'1'});h.click('supply-quantity',{card:other.id,delta:'1'});
  h.click('supply-recycle',{card:c.id});assert(!h.dialog.innerHTML.includes(other.name));h.click('supply-confirm-recycle');
  assert.equal(h.run(`store.players[0].cards.filter(i=>i.cardId==='${other.id}').length`),1);
  h.change('supply-batch',{checked:true});assert(h.app.innerHTML.includes('每种保留数量'));
  h.click('supply-duplicates');assert.equal(h.run('supplySelected.length'),1);
  h.change('supply-keep',{value:'2'});assert.equal(h.run('supplySelected.length'),0);
  h.change('supply-batch',{checked:false});assert(!h.app.innerHTML.includes('每种保留数量'));assert.equal(h.run('supplySelected.length'),0);
});
