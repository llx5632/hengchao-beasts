import test from 'node:test';
import assert from 'node:assert/strict';
import {CARD,METRICS} from '../dist/data.js';
import {createMatch,dispatch,aiAction} from '../dist/engine.js';
import {resolveCombatAction,previewSkill,battleActions,combatStatuses} from '../dist/combat.js';
import {freshSession,upgradeSession} from '../dist/session.js';

const send=(m,type,fields={})=>dispatch(m,{type,...fields});
function ready({adults=true,foe='caiyeqiaojia',player=0}={}){
  const inventories=[[{id:'bud0',cardId:'yajiaolu'},...(adults?[{id:'adult-z',cardId:'genguan'},{id:'adult-a',cardId:'genguan'}]:[])],[{id:'foe',cardId:foe},{id:'adult1',cardId:'genguan'}]];
  let m=createMatch('battle',inventories);
  for(const p of [0,1])m=send(m,'select',{player:p,ids:[inventories[p][0].id]});
  if(m.status==='finished')return m;
  m.phase='battle-action';m.battle.actor=player;return m;
}
const evolve=(m,player=0,evolutionId=player?'adult1':'adult-a')=>send(m,'attack',{player,skill:1,evolutionId});
const act=(m,player,skill)=>{m=structuredClone(m);m.phase='battle-action';m.battle.actor=player;return send(m,'attack',{player,skill});};
const allIds=m=>m.inventories.flat().map(c=>c.id).sort();

test('035静态与拼点、现有成体不改值，两卡独立且草克岩',()=>{
  assert.deepEqual(METRICS.map(m=>m.read(CARD.yajiaolu)),[3,80,1,30,.75,14]);
  assert.deepEqual(METRICS.map(m=>m.read(CARD.genguan)),[3,130,3,45,1.9,95]);
  assert.deepEqual(CARD.genguan.skills.map(s=>[s.damage,s.effect,s.amount]),[[45,'root-strike',20],[20,'root',2]]);
  assert.equal(ready({foe:'panjia'}).winner,0);
  const loss=ready({foe:'tanling'});assert.equal(loss.transfers[0].cardId,'yajiaolu');assert(loss.inventories[0].some(c=>c.id==='adult-a'));
});
test('无成体仍能顶撞30或撤退，进化禁用；不可借对方成体',()=>{
  const m=ready({adults:false});
  assert.equal(act(m,0,0).battle.hp[1],150);
  assert.equal(send(m,'retreat',{player:0}).status,'finished');
  assert.deepEqual(battleActions(m.battle,0).map(a=>a.type==='attack'?a.skill:a.type),[0,'retreat']);
  assert.throws(()=>evolve(m,0,'adult1'),/缺少可用根冠鹿/);
});
test('选择真实成体实例，禁止遗漏、伪造、幼体ID及对方ID，原输入不变',()=>{
  const m=ready(),snapshot=structuredClone(m);
  for(const evolutionId of [undefined,'fake','bud0','adult1','toString'])assert.throws(()=>send(m,'attack',{player:0,skill:1,evolutionId}),/自己实际持有/);
  const missing=structuredClone(m);missing.inventories[0]=missing.inventories[0].filter(c=>c.id!=='adult-a');
  assert.throws(()=>evolve(missing),/自己实际持有/);
  assert.deepEqual(m,snapshot);
  const result=evolve(m);assert.equal(result.battle.instances[0].id,'adult-a');assert.deepEqual(allIds(result),allIds(m));
});
for(const hp of [80,35,1])test(`进化保留伤势：${hp}→${hp+50}，非治疗；占一次行动`,()=>{
  const m=ready();m.battle.hp[0]=hp;
  const projected=previewSkill(m.battle,0,1),r=resolveCombatAction(m.battle,0,{type:'attack',skill:1,evolutionId:'adult-z'});
  assert.equal(r.state.hp[0],hp+50);assert.equal(r.effects.healing,0);assert.equal(r.state.remaining[0],3);assert.equal(r.state.root[0],2);
  assert.equal(r.state.cards[0],'genguan');assert.equal(r.state.instances[0].id,'adult-z');assert.equal(r.state.hp[1],170);
  assert.equal(projected.ownHp,hp+50);assert.equal(projected.evolved.growth,50);
  assert(!r.feedback.some(c=>c.kind==='heal'));
  assert(r.feedback.some(c=>c.kind==='status'&&c.changes.some(x=>x.label.startsWith('持卡进化'))));
  const actual=evolve(m);assert.equal(actual.phase,'battle-turn');assert.equal(actual.battle.last.player,0);
});
test('完整行动末先扣旧烙印，再成长，双方状态、来源和撤退负担保留',()=>{
  const m=ready();Object.assign(m.battle,{hp:[35,180],remaining:[3,3],burn:[2,1],shield:[15,0],weaken:[2,1],mark:[1,0],debt:[7,0],seal:[true,false],cooling:[2,0],coolingMultiplier:[1.5,1],coolingSource:['chihoubaolong',null]});
  const r=resolveCombatAction(m.battle,0,{type:'attack',skill:1,evolutionId:'adult-a'});
  assert.equal(r.effects.burnDamage[0],15);assert.equal(r.effects.settled[0],7);assert.equal(r.state.hp[0],63);
  assert.equal(r.state.remaining[0],5);assert.equal(r.state.burn[0],1);assert.equal(r.state.shield[0],15);assert.equal(r.state.weaken[0],1);assert.equal(r.state.mark[0],1);
  assert.equal(r.state.cooling[0],2);assert.equal(r.state.coolingSource[0],'chihoubaolong');assert.equal(r.effects.evolved.growth,50);
});
for(const kind of ['direct','reflect','dot','double-dot'])test(`${kind}终局不进化、不投入成体，不追加行动末`,()=>{
  const m=ready();
  if(kind==='direct'){m.battle.hp[1]=10;m.battle.burn=[2,2];}
  if(kind==='reflect'){m.battle.hp[0]=5;m.battle.reflectWard=[false,true];m.battle.reflectRate=[0,100];m.battle.reflectCap=[0,50];}
  if(kind.includes('dot')){m.battle.hp[0]=15;m.battle.burn=[1,kind==='double-dot'?1:0];if(kind==='double-dot')m.battle.hp[1]=25;}
  const r=evolve(m);assert.equal(r.status,'finished');assert.equal(r.battle.cards[0],'yajiaolu');assert.equal(r.battle.instances[0].id,'bud0');
  assert(r.inventories[0].some(c=>c.id==='adult-a'));
  if(kind==='reflect'||kind==='dot')assert.equal(r.transfers[0].id,'bud0');
  if(kind==='double-dot'){assert.equal(r.winner,null);assert.equal(r.transfers.length,0);}
  if(kind==='direct')assert.equal(r.battle.hp[0],80);
});
test('0实际直接伤害仍可进化，但不触发反刺；旧伤与伏印按原规则处理',()=>{
  const m=ready();m.battle.shield[1]=15;m.battle.reflectWard[1]=true;m.battle.reflectRate[1]=100;m.battle.reflectCap[1]=50;
  const r=evolve(m);assert.equal(r.battle.hp[1],180);assert.equal(r.battle.reflectWard[1],true);assert.equal(r.battle.cards[0],'genguan');
  const revive=ready();revive.battle.hp[0]=15;revive.battle.burn[0]=1;revive.battle.reviveWard[0]=true;
  const grown=evolve(revive);assert.equal(grown.battle.hp[0],90);assert.equal(grown.battle.reviveWard[0],false);
});
test('进化的两次根劲65→65→45，扎根原条件与单向形态保留',()=>{
  let m=evolve(ready());m.battle.hp[1]=1000;
  for(const damage of [65,65,45]){const before=m.battle.hp[1];m=act(m,0,0);assert.equal(before-m.battle.hp[1],damage);}
  const rooted=act(m,0,1);assert.equal(rooted.battle.cards[0],'genguan');assert.equal(rooted.battle.root[0],2);assert.equal(rooted.battle.remaining[0],4);
  assert.equal(combatStatuses(rooted.battle,0).find(s=>s.id==='evolution').label,'失卡对象：根冠鹿 · 已进化');
});
test('成长后投降、被击败仅转移所选成体；幼体与其他同种卡保留，实例守恒',()=>{
  const start=ready(),grown=evolve(start);
  for(const cause of ['surrender','damage']){
    let r;if(cause==='surrender')r=send(grown,'surrender',{player:0});
    else {const low=structuredClone(grown);low.battle.hp[0]=1;r=act(low,1,1);}
    assert.equal(r.transfers[0].id,'adult-a');assert.equal(r.transfers[0].cardId,'genguan');
    assert(r.inventories[0].some(c=>c.id==='bud0'));assert(r.inventories[0].some(c=>c.id==='adult-z'));assert.deepEqual(allIds(r),allIds(start));
    assert.throws(()=>send(r,'surrender',{player:0}),/已经结束/);
  }
});
test('进化后撤退和平局保留两卡，直接成体出战不赠根劲',()=>{
  const m=evolve(ready());m.battle.remaining[0]=1;m.phase='battle-action';m.battle.actor=0;
  const escaped=send(m,'retreat',{player:0});assert.equal(escaped.winner,null);assert.equal(escaped.transfers.length,0);
  const inventory=[[{id:'adult',cardId:'genguan'}],[{id:'foe',cardId:'caiyeqiaojia'}]];
  let native=createMatch('battle',inventory);for(const p of [0,1])native=send(native,'select',{player:p,ids:[inventory[p][0].id]});
  assert.equal(native.battle.root[0],0);assert.equal(native.battle.hp[0],130);assert.equal(native.battle.remaining[0],3);
});
test('双方对称进化，各自指定，刷新续局保留来源、实例及根劲',()=>{
  let m=ready({foe:'yajiaolu',player:1});m=evolve(m,1);assert.equal(m.battle.instances[1].id,'adult1');
  m.phase='battle-action';m.battle.actor=0;m=evolve(m);assert.deepEqual(m.battle.cards,['genguan','genguan']);
  const reloaded=JSON.parse(JSON.stringify(m));assert.deepEqual(reloaded,m);assert.deepEqual(reloaded.battle.root,[2,2]);
  const surrendered=send(reloaded,'surrender',{player:1});assert.equal(surrendered.transfers[0].id,'adult1');assert(surrendered.inventories[1].some(c=>c.id==='foe'));
});
for(const difficulty of ['easy','hard'])test(`${difficulty} AI选择有效成体，沿共享结算完成进化`,()=>{
  const m=ready();m.difficulty=difficulty;m.battle.hp[0]=35;m.battle.remaining[0]=3;
  const action=aiAction(m,0,()=>.5);assert.equal(action.type,'attack');assert.equal(action.skill,1);assert(['adult-a','adult-z'].includes(action.evolutionId));
  assert.equal(dispatch(m,action).battle.cards[0],'genguan');
});
test('旧存档只补发一次幼体，保留活动对局，失去后不重复补发',()=>{
  const s=freshSession();delete s.budDeerGranted;s.players.forEach(p=>p.cards=p.cards.filter(c=>c.cardId!=='yajiaolu'));
  s.match=ready();const old=structuredClone(s.match.battle);upgradeSession(s);
  assert(s.budDeerGranted);assert.deepEqual(s.match.battle,old);
  for(const p of s.players){assert.equal(p.cards.filter(c=>c.cardId==='yajiaolu').length,1);p.cards=p.cards.filter(c=>c.cardId!=='yajiaolu');}
  upgradeSession(s);assert(s.players.every(p=>p.cards.every(c=>c.cardId!=='yajiaolu')));
});
