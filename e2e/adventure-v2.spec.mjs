import {test,expect,session,openSession,saved,noOverflow,CARD,adventure,dispatch,aiAction} from './fixtures.mjs';

function fixture(kind='battle',size=6){
  const s=session(),cards=[s.players[0].cards.find(c=>c.cardId==='tanling'),...s.players[0].cards.filter(c=>c.cardId!=='tanling')];
  const r=adventure.createAdventure(cards,cards.slice(0,6).map(c=>c.id),102);
  for(let i=6;i<size;i++)r.team.push({...cards[i],hp:CARD[cards[i].cardId].hp,rest:2,damage:[0,0],shield:0,pointHp:0});
  r.map[0][0].type=kind;s.adventure=adventure.enterAdventureNode(r,'1-0');s.autoAdvance=false;return s;
}
function selected(m){
  if(m.phase==='battle-replace')m=dispatch(m,{type:'advance'});
  if(m.selections[0]===null){const used=m.expedition.units[0].flat(),id=m.inventories[0].find(c=>!used.includes(c.id)&&m.adventure.profiles[c.id].hp>0).id;m=dispatch(m,{type:'select',player:0,ids:[id]});}
  if(m.selections[1]===null)m=dispatch(m,aiAction(m,1,()=>.99));return m;
}
function ready(s){s.adventure.match=selected(s.adventure.match);s.adventure.match.phase='battle-action';s.adventure.match.battle.actor=0;return s;}
function kill(m){m=structuredClone(m);m.phase='battle-action';m.battle.actor=0;m.battle.hp[1]=1;m.battle.shield[1]=0;return dispatch(m,{type:'attack',player:0,skill:0});}
function won(s){let m=selected(s.adventure.match);while(m.status==='active'){m=kill(m);if(m.status==='active')m=selected(m);}s.adventure.match=m;return s;}
async function pageAdventure(page,s){await openSession(page,s);await page.getByRole('link',{name:'冒险模式',exact:true}).click();}
async function scene(page,s){await pageAdventure(page,s);await page.getByRole('link',{name:'继续节点挑战'}).click();await expect(page.locator('.match-head')).toBeVisible();}
async function storageFailure(page){await page.evaluate(()=>{window.adventureSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw Error('quota');};});}
async function restoreStorage(page){await page.evaluate(()=>{Storage.prototype.setItem=window.adventureSetItem;});}

test('新版开局地图展示商人、金币和八张容量，首发前NPC全部按固定顺序公开',async({page},info)=>{
  const s=session();await pageAdventure(page,s);await page.getByRole('link',{name:'组建冒险小队'}).click();
  for(const c of s.players[0].cards.slice(0,6))await page.getByRole('button',{name:`选择 ${CARD[c.cardId].name}`,exact:true}).click();
  await page.getByRole('button',{name:'开始冒险',exact:true}).click();await page.getByRole('button',{name:'领取此奖励',exact:true}).first().click();await expect(page.locator('[data-adventure-gold]')).toHaveText('0');
  await expect(page.locator('.adv-node.type-merchant')).toHaveCount(2);await expect(page.locator('.adv-economy')).toContainText('6 / 8');
  await page.screenshot({path:`qa/adventure-v2-map-${info.project.name}.png`,fullPage:true});
  await page.locator('[data-id="1-0"]').click();await expect(page.getByRole('heading',{name:'NPC固定出场顺序',exact:true})).toBeVisible();
  const m=(await saved(page)).adventure.match;expect(m.expedition.roster.length).toBe(3);
  for(const [i,c] of m.expedition.roster.entries())await expect(page.getByRole('button',{name:`查看NPC第${i+1}张 ${CARD[c.cardId].name}`,exact:true})).toBeVisible();
  await page.screenshot({path:`qa/adventure-v2-queue-${info.project.name}.png`,fullPage:true});await noOverflow(page);expect((await saved(page)).players).toEqual(s.players);
});

test('连续接战刷新续玩保留伤势护盾，击败三张后一次结算30金币及赢卡选择',async({page},info)=>{
  const s=ready(fixture());s.adventure.match.battle.hp[0]=21;s.adventure.match.battle.shield[0]=13;s.adventure.match.battle.reviveUsed[0]=true;s.adventure.match.battle.hp[1]=1;
  const second=s.adventure.match.expedition.queue[1];s.adventure.match.adventure.profiles[second].hp=1;s.adventure.match.adventure.profiles[s.adventure.match.expedition.queue[2]].hp=1;
  await scene(page,s);await page.locator('[data-action="attack"][data-skill="0"]').click();await expect(page.getByRole('heading',{name:'本次交锋结束 · 准备补位'})).toBeVisible();
  await page.reload();expect((await saved(page)).adventure.match.phase).toBe('battle-replace');
  await page.getByRole('button',{name:'继续并选择下一张出战卡',exact:true}).click();
  await expect.poll(async()=>(await saved(page)).adventure.match.phase).toBe('battle-reveal');
  let m=(await saved(page)).adventure.match;expect(m.battle.hp[0]).toBe(21);expect(m.battle.shield[0]).toBe(13);expect(m.battle.reviveUsed[0]).toBe(true);expect(m.battle.instances[1].id).toBe(second);
  await page.getByRole('button',{name:'开始猜拳',exact:true}).click();await page.locator('[data-action="rps"][data-value="rock"]').click();
  await page.getByRole('button',{name:'选择本次行动',exact:true}).click();await page.locator('[data-action="attack"][data-skill="0"]').click();
  await page.getByRole('button',{name:'继续并选择下一张出战卡',exact:true}).click();await expect.poll(async()=>(await saved(page)).adventure.match.phase).toBe('battle-reveal');await page.getByRole('button',{name:'开始猜拳',exact:true}).click();await page.locator('[data-action="rps"][data-value="rock"]').click();await page.getByRole('button',{name:'选择本次行动',exact:true}).click();await page.locator('[data-action="attack"][data-skill="0"]').click();
  await page.getByRole('button',{name:'结算节点并返回路线'}).click();await expect(page.getByRole('heading',{name:'从击败的敌卡中选择1张'})).toBeVisible();await expect(page.locator('[data-adventure-gold]')).toHaveText('30');
  await page.screenshot({path:`qa/adventure-v2-loot-${info.project.name}.png`,fullPage:true});await page.getByRole('button',{name:'领取此卡',exact:true}).first().click();
  await expect(page.getByRole('heading',{name:'挑战成功 · 奖励三选一'})).toBeVisible();await expect(page.locator('.adv-target')).toHaveCount(0);await page.getByRole('button',{name:'领取此奖励',exact:true}).first().click();
  expect((await saved(page)).adventure.team.length).toBe(7);expect((await saved(page)).players).toEqual(s.players);await noOverflow(page);
});

test('八张满员赢卡先选替换，保存失败重试不重复入队或改动金币',async({page})=>{
  const s=won(fixture('battle',8));s.adventure=adventure.settleAdventureEncounter(s.adventure);await pageAdventure(page,s);
  const first=page.locator('.adv-market-card').first();await first.getByRole('button',{name:'替换并领取新卡',exact:true}).click();await expect(page.getByRole('alert')).toContainText('小队已满');
  expect((await saved(page)).adventure.team).toEqual(s.adventure.team);const oldId=s.adventure.team[0].id,newId=s.adventure.pendingCards[0].id;
  await first.locator('select').selectOption(oldId);await storageFailure(page);await first.getByRole('button',{name:'替换并领取新卡',exact:true}).click();await expect(page.getByRole('button',{name:'重试保存',exact:true})).toBeVisible();
  expect((await saved(page)).adventure.team.some(c=>c.id===newId)).toBe(false);await restoreStorage(page);await page.getByRole('button',{name:'重试保存',exact:true}).click();
  let r=(await saved(page)).adventure;expect(r.team.length).toBe(8);expect(r.team.some(c=>c.id===newId)).toBe(true);expect(r.team.some(c=>c.id===oldId)).toBe(false);expect(r.gold).toBe(30);
  await page.reload();r=(await saved(page)).adventure;expect(r.team.filter(c=>c.id===newId).length).toBe(1);expect(r.gold).toBe(30);await noOverflow(page);
});

test('商人满员购卡取消不扣款，重试只购买一次，库存刷新保留并只休息一次',async({page},info)=>{
  const s=fixture('merchant',8);s.adventure.gold=200;s.adventure.team.forEach(c=>{c.hp=1;c.rest=0;});await pageAdventure(page,s);await expect(page.getByRole('heading',{name:'路线商人',exact:true})).toBeVisible();
  const item=s.adventure.shop.find(i=>i.type==='card'),box=page.locator(`[data-shop-item="${item.id}"]`),buy=box.getByRole('button',{name:'购买 '+CARD[item.cardId].name,exact:true});
  await buy.click();await expect(page.getByRole('alert')).toContainText('小队已满');expect((await saved(page)).adventure.gold).toBe(200);
  await box.locator('select').selectOption(s.adventure.team[0].id);await storageFailure(page);await buy.click();await expect(page.getByRole('button',{name:'重试保存',exact:true})).toBeVisible();expect((await saved(page)).adventure.gold).toBe(200);
  await restoreStorage(page);await page.getByRole('button',{name:'重试保存',exact:true}).click();await expect(box.getByRole('button',{name:'已售出',exact:true})).toBeDisabled();
  await page.reload();await expect(page.locator('[data-adventure-gold]')).toHaveText(String(200-item.price));await expect(box.getByRole('button',{name:'已售出',exact:true})).toBeDisabled();
  await page.screenshot({path:`qa/adventure-v2-merchant-${info.project.name}.png`,fullPage:true});await noOverflow(page);
  await page.getByRole('button',{name:'离开商人并继续路线',exact:true}).click();const r=(await saved(page)).adventure;expect(r.floor).toBe(1);expect(r.team.filter(c=>c.rest===1).length).toBe(7);expect(r.completed).toEqual(['1-0']);expect((await saved(page)).players).toEqual(s.players);
});

test('全小队强化无需指定队员，地图展示全队受益且新队员继承',async({page})=>{
  const s=won(fixture());s.adventure=adventure.settleAdventureEncounter(s.adventure);s.adventure=adventure.takeAdventureCard(s.adventure,s.adventure.pendingCards[0].id);s.adventure.offers=['damage0','shield','point'];
  await pageAdventure(page,s);await expect(page.locator('.adv-target')).toHaveCount(0);const box=page.locator('.adv-reward-card').filter({hasText:'全队技能一直接伤害'});await box.getByRole('button',{name:'领取此奖励',exact:true}).click();
  const r=(await saved(page)).adventure;expect(r.boosts.damage).toEqual([5,0]);expect(r.team.length).toBe(7);await expect(page.locator('.adv-economy')).toContainText('＋5 / ＋0');await noOverflow(page);
});

test('新版拼点真实五小局结束后统一结失卡与金币，超八张才整理',async({page})=>{
  test.setTimeout(90000);const s=fixture('point',8);await scene(page,s);
  for(const c of s.adventure.team.slice(0,5))await page.getByRole('button',{name:`选择 ${CARD[c.cardId].name}`,exact:true}).click();await page.getByRole('button',{name:'封存出战卡',exact:true}).click();await expect(page.getByRole('heading',{name:'双方五张出战牌已公开',exact:true})).toBeVisible();await page.getByRole('button',{name:'已了解阵容，打乱并继续',exact:true}).click();
  for(let step=0;step<180;step++){
    const m=(await saved(page)).adventure.match;if(m.status==='finished')break;
    const more=page.getByRole('button',{name:'继续下一小局',exact:true}),point=page.getByRole('button',{name:'选择点数 0',exact:true}),advance=page.getByRole('button',{name:/^(使用原卡重新选点|查看整场结果)$/});
    if(await more.isVisible())await more.click();else if(await point.isVisible())await point.click();else if(await advance.isVisible())await advance.click();else await page.waitForTimeout(350);
  }
  const result=(await saved(page)).adventure.match;expect(result.status).toBe('finished');const wins=result.transfers.filter(t=>t.from===1&&t.to===0).length;
  await page.getByRole('button',{name:'结算节点并返回路线'}).click();const r=(await saved(page)).adventure;expect(r.gold).toBe(wins*10);expect(r.team.length).toBeLessThanOrEqual(8);expect(r.completed).toEqual(['1-0']);expect((await saved(page)).players).toEqual(s.players);await noOverflow(page);
});

test('终点六张全部击败才通关，金币清空且补给包只奖励一次',async({page})=>{
  const s=fixture('final');s.adventure.gold=20;let m=selected(s.adventure.match);
  for(let i=0;i<m.expedition.roster.length-1;i++){m=kill(m);m=selected(m);}m.phase='battle-action';m.battle.actor=0;m.battle.hp[1]=1;m.battle.shield[1]=0;s.adventure.match=m;
  await scene(page,s);await page.locator('[data-action="attack"][data-skill="0"]').click();await page.getByRole('button',{name:'结算节点并返回路线'}).click();await expect(page.getByRole('heading',{name:'冒险通关',exact:true})).toBeVisible();
  let value=await saved(page);expect(value.adventure.gold).toBe(0);expect(value.adventure.endingGold).toBe(80);expect(value.supply.packs).toBe(5);await page.reload();value=await saved(page);expect(value.supply.packs).toBe(5);expect(value.players).toEqual(s.players);await noOverflow(page);
});

test('普通两个名额用尽仍保留未上场队员，可在节点失利后继续前进',async({page})=>{
  const s=fixture();let m=selected(s.adventure.match);for(let i=0;i<m.expedition.limits[0]-1;i++){m=dispatch(m,{type:'surrender',player:0});m=selected(m);}s.adventure.match=m;
  await scene(page,s);await page.getByRole('button',{name:'投降',exact:true}).click();await page.getByRole('button',{name:'投降并失去当前卡',exact:true}).click();await page.getByRole('button',{name:'结算节点并返回路线'}).click();
  const r=(await saved(page)).adventure;expect(r.status).toBe('map');expect(r.team.length).toBe(4);await expect(page.locator('.adv-node.available').first()).toBeEnabled();await noOverflow(page);
});

test('直接进入冒险页即取消旧单卡进度并保存，永久收藏与补给余额保留',async({page})=>{
  const s=session();s.supply.packs=3;await openSession(page,s);const old={...s,adventure:{version:1,status:'encounter',match:{mode:'battle'}}};
  await page.evaluate(value=>{const key=Object.keys(localStorage).find(k=>{try{return JSON.parse(localStorage.getItem(k))?.players?.length===2;}catch{return false;}});localStorage.setItem(key,JSON.stringify(value));},old);
  await page.getByRole('link',{name:'冒险模式',exact:true}).click();await expect(page.getByRole('button',{name:'开始冒险',exact:true})).toBeDisabled();const value=await saved(page);expect(value.adventure).toBeNull();expect(value.players).toEqual(s.players);expect(value.supply.packs).toBe(3);await noOverflow(page);
});
