import test from 'node:test';
import assert from 'node:assert/strict';
import {freshSession} from '../dist/session.js';
import {loadSession} from '../dist/storage.js';
import {drawSupply,drawTutorialSupply,grantSupplyPacks,supplyPackCount,exchangeCard,recycleCards,SUPPLY_CONSUMES_PACKS} from '../dist/supply.js';
import {awardAdventurePack} from './helpers/prepared-adventure.mjs';

const ids=()=>{let n=0;return ()=>`pack-test-${++n}`;};
test('测试阶段单抽和十连均不扣包，零包仍能抽取，共用原有保底',()=>{
  assert.equal(SUPPLY_CONSUMES_PACKS,false);
  const s=freshSession(),before=structuredClone(s),first=drawSupply(s,1,()=>.999,ids());
  assert.equal(first.supply.packs,0);assert.equal(first.supply.draws,1);
  const funded=grantSupplyPacks(s,3),ten=drawSupply(funded,10,()=>.999,ids());
  assert.equal(ten.supply.packs,3);assert.equal(ten.supply.results.length,10);assert.equal(ten.supply.results[9].forced,true);
  assert.deepEqual(s,before);assert.equal(funded.supply.packs,3);
});
test('启用正式消耗后单抽扣1包、十连扣10包，奖励和扣包在同一份候选状态内',()=>{
  const s=grantSupplyPacks(freshSession(),12),nextId=ids(),one=drawSupply(s,1,()=>.999,nextId,{consumePacks:true});
  assert.equal(one.supply.packs,11);assert.equal(one.supply.draws,1);
  const ten=drawSupply(one,10,()=>.999,nextId,{consumePacks:true});
  assert.equal(ten.supply.packs,1);assert.equal(ten.supply.draws,11);assert.equal(ten.supply.results.length,10);
  assert.equal(s.supply.packs,12);assert.deepEqual(ten.players[1],s.players[1]);
});
test('正式模式余额不足时不掷随机数、不生成卡牌、不部分扣包',()=>{
  const s=grantSupplyPacks(freshSession(),9),before=structuredClone(s);let rolls=0,grants=0;
  assert.throws(()=>drawSupply(s,10,()=>{rolls++;return .999;},()=>{grants++;return 'x';},{consumePacks:true}),/需要10包/);
  assert.equal(rolls,0);assert.equal(grants,0);assert.deepEqual(s,before);
  assert.throws(()=>drawSupply(freshSession(),1,()=>.999,ids(),{consumePacks:true}),/需要1包/);
  assert.throws(()=>drawSupply(s,1,()=>2,ids(),{consumePacks:true}),/随机数无效/);assert.deepEqual(s,before);
});
test('旧冒险包余额无损合并到统一钱包，保存再加载不重复迁移',()=>{
  const s=freshSession();s.adventurePacks=2;s.supply.packs=3;
  const loaded=loadSession({getItem:()=>JSON.stringify(s)});
  assert.equal(loaded.sessionUpdated,true);assert.equal(loaded.store.supply.packs,5);assert.equal(loaded.store.adventurePacks,undefined);
  const reloaded=loadSession({getItem:()=>JSON.stringify(loaded.store)});
  assert.equal(reloaded.sessionUpdated,false);assert.equal(supplyPackCount(reloaded.store),5);assert.deepEqual(reloaded.store.players,s.players);
  assert.equal(s.adventurePacks,2);assert.equal(grantSupplyPacks(s,1).supply.packs,6);
});
test('通关只增加一次包余额，不抽取、不改变保底或永久收藏',()=>{
  const s=grantSupplyPacks(freshSession(),2);s.supply.streak=8;s.adventure={status:'won',packAwarded:false};
  const next=awardAdventurePack(s);assert.equal(next.supply.packs,7);assert.equal(next.supply.draws,0);assert.equal(next.supply.streak,8);assert.deepEqual(next.players,s.players);
  assert.deepEqual(awardAdventurePack(next),next);assert.equal(s.adventure.packAwarded,false);
});
test('教学补给、残页兑换和回收均不消耗包，奖励余额溢出时不修改原存档',()=>{
  const s=grantSupplyPacks(freshSession(),4);s.tutorial={status:'active',lesson:'supply',summary:null};s.supply.shards=30;
  const taught=drawTutorialSupply(s,0,()=>.999,ids());assert.equal(taught.supply.packs,4);
  const exchanged=exchangeCard(s,'tanling',()=> 'exchange-pack-test');assert.equal(exchanged.supply.packs,4);
  const recycled=recycleCards(exchanged,['exchange-pack-test']);assert.equal(recycled.supply.packs,4);
  const max=freshSession();max.supply.packs=Number.MAX_SAFE_INTEGER;
  assert.throws(()=>grantSupplyPacks(max,1),/已达上限/);assert.equal(max.supply.packs,Number.MAX_SAFE_INTEGER);
});
