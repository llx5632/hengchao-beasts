import test from 'node:test';
import assert from 'node:assert/strict';
import {freshSession} from '../dist/session.js';
import {generateAdventureMap,validateAdventureMap,createAdventure,enterAdventureNode,NODE_LABELS} from './helpers/prepared-adventure.mjs';
import {routeBranch,mapLinks,MAP_ROW_HEIGHT,MAP_HEIGHT} from '../dist/adventure-map.js';
import {renderRoutePanel} from '../dist/adventure-map-view.js';
import {loadSession} from '../dist/storage.js';
import {btn} from '../dist/ui.js';

const fresh=seed=>{const cards=freshSession({laboratory:true}).players[0].cards;return createAdventure(cards,cards.slice(0,6).map(c=>c.id),seed);};
test('2000个地图开局固定战斗／拼点／事件，十二层约束及中途类型差异全部成立',()=>{
  for(let seed=0;seed<2000;seed++){
    const map=generateAdventureMap(seed);assert(validateAdventureMap(map));assert.deepEqual(map[0].map(n=>n.type),['battle','point','event']);
    for(const row of map.slice(0,10))assert(new Set(row.map(n=>n.type)).size>=2);
    assert.equal(map.flat().filter(n=>n.type==='merchant').length,2);
    for(const row of map.slice(1,10)){assert.equal(new Set(row.map(n=>n.routeStyle)).size,3);const point=row.find(n=>n.routeStyle==='point'),challenge=row.find(n=>n.routeStyle==='challenge'),supply=row.find(n=>n.routeStyle==='supply');assert(point.type.includes('point')||point.routeBreak);assert(['battle','elite-battle'].includes(challenge.type)||challenge.routeBreak);assert(['event','merchant','rest'].includes(supply.type));}
  }
});
test('同层到下一层的连线只有分叉和汇合，不出现交叉X，也没有不可达节点或死路',()=>{
  for(let seed=0;seed<1000;seed++){
    const map=generateAdventureMap(seed),byId=new Map(map.flat().map(n=>[n.id,n]));
    for(const row of map.slice(0,-1)){
      const edges=row.flatMap(from=>from.next.map(id=>({from,to:byId.get(id)})));
      for(const a of edges)for(const b of edges){if(a.from.id===b.from.id||a.to.id===b.to.id)continue;assert((a.from.column-b.from.column)*(a.to.column-b.to.column)>0);}
    }
  }
});
test('开局事件不抽到全队满血时无收益的治疗，拼点开局正常使用原五张模式',()=>{
  for(let seed=0;seed<100;seed++)assert(['potion','battle','point'].includes(generateAdventureMap(seed)[0][2].event));
  const r=fresh(102),point=enterAdventureNode(r,'1-1'),event=enterAdventureNode(r,'1-2');assert.equal(point.match.mode,'point');assert.notEqual(event.status,'event');assert.equal(r.floor,0);
});
test('未来两层预览严格跟随连线、不泄露事件结果，也不修改任何冒险进度',()=>{
  const r=fresh(102),before=structuredClone(r),branch=routeBranch(r.map,'1-1');assert.equal(branch.node.id,'1-1');assert.equal(branch.layers.length,2);
  let frontier=[r.map[0][1]];
  for(const row of branch.layers){const expected=new Set(frontier.flatMap(n=>n.next));assert.deepEqual(new Set(row.map(n=>n.id)),expected);frontier=row;}
  assert.deepEqual(r,before);assert(!branch.nodeIds.has('12-0'));assert.equal(routeBranch(r.map,'12-0').layers.length,0);
});
test('连线准确区分已走、当前可走和预览，不将预览当作走过的路线',()=>{
  const r=fresh(102);r.completed=['1-0',r.map[0][0].next[0]];r.floor=2;r.position=r.completed[1];
  const preview=r.map.flat().find(n=>n.id===r.position).next[0],links=mapLinks(r,preview);
  assert.equal(links.filter(e=>e.kind==='travelled').length,1);assert(links.some(e=>e.from===r.position&&e.to===preview&&e.kind==='preview-route'));assert(!r.completed.includes(preview));
  assert(MAP_ROW_HEIGHT>86);assert.equal(MAP_HEIGHT,12*MAP_ROW_HEIGHT);
});
test('预览缺失节点安全返回空结果，不产生假路线',()=>{
  const b=routeBranch(generateAdventureMap(102),'not-a-node');assert.equal(b.node,null);assert.equal(b.nodeIds.size,0);assert.equal(b.edgeIds.size,0);assert.deepEqual(b.layers,[]);
});
test('地图呈现包含三种入口、方向箭头、可前往状态与展开按钮，后续节点保持不可直接进入',()=>{
  const r=fresh(102),html=renderRoutePanel(r,{previewId:'1-1',expanded:false,icon:()=>'',button:(label,action,attrs,classes)=>btn(label,action,classes,attrs),nodeDescription:NODE_LABELS});
  assert.match(html,/预览第1层普通拼点路线/);assert.match(html,/预览第1层随机事件路线/);assert.match(html,/marker-end=/);assert.match(html,/展开完整路线图/);
  assert.match(html,/data-id="2-0"[^>]*disabled/);assert.match(html,/data-target="1-1"/);assert.doesNotMatch(html,/data-event=/);
});
test('旧地图直接取消但保留永久数据，带新地图版本的进行中冒险正常载入',()=>{
  const s=freshSession({laboratory:true}),r=fresh(102);s.adventure=structuredClone(r);delete s.adventure.mapRevision;s.supply.packs=4;const cards=structuredClone(s.players);
  const old=loadSession({getItem:()=>JSON.stringify(s)});assert.equal(old.store.adventure,null);assert.deepEqual(old.store.players,cards);assert.equal(old.store.supply.packs,4);
  s.adventure=r;assert.deepEqual(loadSession({getItem:()=>JSON.stringify(s)}).store.adventure,r);
});
