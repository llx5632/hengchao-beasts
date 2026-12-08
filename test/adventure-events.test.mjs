import test from 'node:test';
import assert from 'node:assert/strict';
import {CARD} from '../dist/data.js';
import {freshSession} from '../dist/session.js';
import {loadSession} from '../dist/storage.js';
import {createAdventure,enterAdventureNode,ADVENTURE_EVENTS,generateAdventureMap,buyAdventureItem,leaveAdventureMerchant,validateAdventureMap} from './helpers/prepared-adventure.mjs';
const fixture=()=>{const s=freshSession({laboratory:true});const r=createAdventure(s.players[0].cards,s.players[0].cards.slice(0,6).map(c=>c.id),102);r.gold=100;r.team.forEach(c=>{c.hp=20;c.rest=0;});return r;};
const enter=(r,kind)=>{r.map[0][2].event=kind;return enterAdventureNode(r,'1-2');};
test('随机事件六类覆盖，开局避开无伤恢复与零金币商人，后续非挑战事件占多数且无招募',()=>{
  const seen=new Set();for(let seed=0;seed<500;seed++){const map=generateAdventureMap(seed);assert(!['heal','rest','merchant'].includes(map[0][2].event));for(const n of map.slice(1).flat())seen.add(n.event);}
  assert.deepEqual(seen,new Set(ADVENTURE_EVENTS));assert.equal(ADVENTURE_EVENTS.filter(k=>!['battle','point'].includes(k)).length,4);
});
test('事件商人直接开店，不提前推进或休息；购物刷新库存不变，离开只算一次',()=>{
  const r=fixture(),shop=enter(r,'merchant');assert.equal(shop.status,'merchant');assert.equal(shop.node.type,'merchant');assert(shop.node.fromEvent);assert.equal(shop.team[0].rest,0);assert.deepEqual(shop.completed,[]);assert(shop.shop.length>0);
  const item=shop.shop.find(i=>i.type==='potion'),bought=buyAdventureItem(shop,item.id);assert.equal(bought.gold,100-item.price);assert.equal(bought.potions,1);assert.throws(()=>buyAdventureItem(bought,item.id));
  const done=leaveAdventureMerchant(JSON.parse(JSON.stringify(bought)));assert.deepEqual(done.completed,['1-2']);assert.equal(done.team[0].rest,1);assert.equal(done.node.fromEvent,true);assert.throws(()=>leaveAdventureMerchant(done));assert.equal(r.floor,0);
});
test('疗愈泉自动治疗受伤比例最高队员30HP，其他队员休息，不重复结算',()=>{
  const r=fixture();r.team.slice(1).forEach(c=>c.hp=CARD[c.cardId].hp);const next=enter(r,'heal');assert.equal(next.team[0].hp,50);assert.equal(next.team[0].rest,1);assert.equal(next.node.type,'heal');assert.deepEqual(next.completed,['1-2']);assert.match(next.lastEvent.text,/恢复30HP/);assert.throws(()=>enterAdventureNode(next,'1-2'));
});
test('营地全队满血且休息就绪，不恢复已失去卡牌',()=>{
  const r=fixture();r.team.pop();const next=enter(r,'rest');assert.equal(next.team.length,5);assert(next.team.every(c=>c.hp===CARD[c.cardId].hp&&c.rest===2));assert.deepEqual(next.completed,['1-2']);assert.equal(next.gold,r.gold);
});
test('补给立即加一瓶药，不动血量、金币或永久收藏，刷新无重复发放',()=>{
  const r=fixture(),next=enter(r,'potion');assert.equal(next.potions,1);assert.equal(next.team[0].hp,20);assert.equal(next.team[0].rest,1);assert.equal(next.gold,100);assert.equal(JSON.parse(JSON.stringify(next)).potions,1);assert.equal(r.potions,0);
});
test('事件战斗／拼点直接进原模式，地图揭晓实际节点且事件拼点不计明确额度',()=>{
  for(const mode of ['battle','point']){const next=enter(fixture(),mode);assert.equal(next.status,'encounter');assert.equal(next.match.mode,mode);assert.equal(next.map[0][2].type,mode);assert(next.node.fromEvent);assert.equal(next.team[0].rest,0);assert.deepEqual(next.completed,[]);assert(validateAdventureMap(next.map));}
  const r=fixture();r.team.splice(4);assert.equal(enter(r,'point').status,'lost');
  const q=fixture();for(const floor of [1,2,5,8])q.map[floor-1][2].type='point';q.floor=2;q.position='2-2';q.completed=['1-2','2-2'];q.map[2][2].type='event';q.map[2][2].event='point';
  const eventPoint=enterAdventureNode(q,'3-2');assert(eventPoint.node.fromEvent);assert(validateAdventureMap(eventPoint.map));
});
test('事件池不产生新卡，不消耗补给或调用抽取，旧招募事件被拒绝',()=>{
  assert(!ADVENTURE_EVENTS.includes('recruit'));
  for(const kind of ['heal','rest','merchant','potion']){const r=fixture(),before=structuredClone(r.team.map(c=>({id:c.id,cardId:c.cardId}))),next=enter(r,kind);assert.deepEqual(next.team.map(c=>({id:c.id,cardId:c.cardId})),before);assert.equal(next.pendingCards.length,0);assert.equal(next.packAwarded,false);}
  assert.throws(()=>enter(fixture(),'recruit'),/未知随机事件/);
  const old=freshSession({laboratory:true});old.adventure=fixture();old.adventure.mapRevision=3;old.adventure.map[0][2].event='recruit';old.supply.packs=2;
  const loaded=loadSession({getItem:()=>JSON.stringify(old)});assert.equal(loaded.store.adventure,null);assert.deepEqual(loaded.store.players,old.players);assert.deepEqual(loaded.store.supply,old.supply);
});
