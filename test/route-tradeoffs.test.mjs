import test from 'node:test';
import assert from 'node:assert/strict';
import {generateAdventureMap,validateAdventureMap,ADVENTURE_CONFIG} from './helpers/prepared-adventure.mjs';
test('拼点纵向路线累计可超过四次，挑战路线可超过三次精英，配置不再保留旧上限',()=>{
  assert(!('eliteLimit' in ADVENTURE_CONFIG));assert(!('pointLimit' in ADVENTURE_CONFIG));let elitePaths=0;
  for(let seed=0;seed<100;seed++){const map=generateAdventureMap(seed),point=map[1].find(n=>n.routeStyle==='point').column,challenge=map[1].find(n=>n.routeStyle==='challenge').column;
    const p=map.slice(1,10).map(row=>row[point]),e=map.slice(1,10).map(row=>row[challenge]);assert(p.filter(n=>n.type.includes('point')).length>4);assert(p.every((n,i)=>i===8||n.next.includes(p[i+1].id)));if(e.filter(n=>n.type==='elite-battle').length>3)elitePaths++;
  }assert(elitePaths>20);
});
test('校验拒绝极端连排，并继续拒绝死路和越层连接',()=>{
  for(const type of ['elite-battle','point']){const map=generateAdventureMap(102);map.slice(0,10).flat().forEach(n=>n.type=type);assert.throws(()=>validateAdventureMap(map),/连续同类挑战/);}
  const dead=generateAdventureMap(102);dead[3][0].next=[];assert.throws(()=>validateAdventureMap(dead),/死路/);
  const skip=generateAdventureMap(102);skip[0][0].next=['3-0'];assert.throws(()=>validateAdventureMap(skip),/逐层/);
});
test('补给分支位置和商人楼层随种子变化，途中恢复不是所有路径必经',()=>{
  const columns=new Set(),floors=new Set();for(let seed=0;seed<100;seed++){const map=generateAdventureMap(seed),column=map[1].find(n=>n.routeStyle==='supply').column;columns.add(column);const merchants=map.flat().filter(n=>n.type==='merchant');merchants.forEach(n=>floors.add(n.floor));assert.equal(merchants.length,2);assert(map.slice(1,10).some(row=>row[column].type==='rest'));assert(map.slice(1,10).every(row=>row.some(n=>n.type!=='rest')));}assert.equal(columns.size,3);assert(floors.size>5);
});
