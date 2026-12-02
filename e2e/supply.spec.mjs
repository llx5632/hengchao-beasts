import {test,expect,session,openSession,saved,noOverflow,CARDS,createLocalMatch} from './fixtures.mjs';

const enter=page=>page.getByRole('button',{name:'谱印补给',exact:true}).click();
const tab=(page,name)=>page.getByRole('button',{name,exact:true}).click();
const balance=page=>page.locator('[data-supply-balance]');

test('无限次单抽、残页结果和保底刷新保存，无重复发奖',async({page},info)=>{
  const value=session();await openSession(page,value);await enter(page);
  await page.getByRole('button',{name:'抽取一次',exact:true}).click();
  await expect(balance(page)).toHaveText('10');
  await expect(page.locator('[data-supply-pity]')).toContainText('连续 1 次残页');
  await expect(page.locator('.supply-reward')).toHaveCount(1);
  await page.reload();await enter(page);
  expect((await saved(page)).supply.draws).toBe(1);
  await expect(balance(page)).toHaveText('10');
  await page.getByRole('button',{name:'连续抽取十次',exact:true}).click();
  await page.getByRole('button',{name:'跳过动画，查看全部结果',exact:true}).click();
  await expect(balance(page)).toHaveText('100');
  await expect(page.locator('.supply-reward')).toHaveCount(10);
  expect((await saved(page)).players[0].cards.length).toBe(value.players[0].cards.length+1);
  await expect(page.getByRole('button',{name:'抽取一次',exact:true})).toBeEnabled();
  await page.screenshot({path:info.outputPath('supply-results.png'),fullPage:true});await noOverflow(page);
});
test('第十次保障获得卡牌，结果与实际收藏一致，概率清单随卡池变化',async({page})=>{
  const value=session();value.supply.streak=9;await openSession(page,value);await enter(page);
  await page.getByRole('button',{name:'抽取一次',exact:true}).click();
  await page.getByRole('button',{name:'查看全部结果',exact:true}).click();
  await expect(page.locator('.supply-reward')).toContainText('十抽必出卡保障');
  const result=(await saved(page)).supply.results[0];
  expect(CARDS.some(c=>c.id===result.cardId)).toBe(true);
  expect((await saved(page)).players[0].cards.some(i=>i.id===result.instanceId)).toBe(true);
  await page.locator('.supply-rules summary').click();
  await expect(page.locator('.supply-probability-list p')).toHaveCount(CARDS.length);
  await expect(page.locator('.supply-rules')).toContainText('1片 2%');await noOverflow(page);
});
test('按阶位兑换确认、扣费、独立副本与保底不重置',async({page},info)=>{
  const value=session();value.supply.shards=100;value.supply.streak=8;
  const chosen=CARDS.find(c=>c.tier==='高阶');
  await openSession(page,value);await enter(page);await tab(page,'残页兑换');
  await expect(page.locator('.supply-card-row')).toHaveCount(CARDS.length);
  await page.getByRole('button',{name:`兑换${chosen.name}`,exact:true}).click();
  await expect(page.locator('#dialog')).toContainText('100 片');
  await page.getByRole('button',{name:'确认兑换',exact:true}).click();
  await page.getByRole('button',{name:'查看全部结果',exact:true}).click();
  await expect(balance(page)).toHaveText('0');
  const next=await saved(page);expect(next.supply.streak).toBe(8);
  expect(next.players[0].cards.filter(i=>i.cardId===chosen.id).length).toBe(value.players[0].cards.filter(i=>i.cardId===chosen.id).length+1);
  await expect(page.getByRole('button',{name:'抽取一次',exact:true})).toBeEnabled();
  await tab(page,'残页兑换');await expect(page.getByRole('button',{name:`兑换${chosen.name}`,exact:true})).toBeDisabled();
  await page.screenshot({path:info.outputPath('supply-exchange.png')});await noOverflow(page);
});
test('批量回收保留副本、锁定保护、取消及确认后同步残页',async({page},info)=>{
  const value=session(),c=CARDS.find(c=>c.tier==='低阶');
  value.players[0].cards.push({id:'supply-extra-one',cardId:c.id},{id:'supply-extra-two',cardId:c.id});
  await openSession(page,value);await enter(page);await tab(page,'谱印回收');
  await page.getByRole('button',{name:`锁定${c.name}副本supply-extra-two`,exact:true}).click();
  await expect(page.getByRole('button',{name:`选择回收${c.name}副本supply-extra-two`,exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'选择多余副本',exact:true}).click();
  await expect(page.locator('.supply-recycle-summary')).toContainText('已选 2 张');
  await page.getByRole('button',{name:'预览回收',exact:true}).click();
  await expect(page.locator('#dialog')).toContainText('12 片');
  await page.getByRole('button',{name:'取消',exact:true}).click();
  expect((await saved(page)).players[0].cards.length).toBe(value.players[0].cards.length);
  await page.getByRole('button',{name:'预览回收',exact:true}).click();
  await page.getByRole('button',{name:'确认销毁并回收',exact:true}).click();
  await expect(balance(page)).toHaveText('12');
  const next=await saved(page);expect(next.players[0].cards.length).toBe(value.players[0].cards.length-2);
  expect(next.players[0].cards.some(i=>i.id==='supply-extra-two')).toBe(true);
  await page.reload();await enter(page);await tab(page,'谱印回收');
  await expect(page.getByRole('button',{name:`解锁${c.name}副本supply-extra-two`,exact:true})).toBeVisible();
  await page.screenshot({path:info.outputPath('supply-recycle.png')});await noOverflow(page);
});
test('回收最后副本、不足五张与进化配套明确提醒，收录记录保留',async({page})=>{
  const value=session();value.players[0].cards=value.players[0].cards.filter(i=>i.cardId==='yajiaolu');
  const id=value.players[0].cards[0].id;await openSession(page,value);await enter(page);await tab(page,'谱印回收');
  await page.getByRole('button',{name:`选择回收芽角鹿副本${id}`,exact:true}).click();
  await page.getByRole('button',{name:'预览回收',exact:true}).click();
  await expect(page.locator('#dialog')).toContainText('最后副本');await expect(page.locator('#dialog')).toContainText('不足五张');await expect(page.locator('#dialog')).toContainText('进化配套');
  await page.getByRole('button',{name:'确认销毁并回收',exact:true}).click();
  expect((await saved(page)).players[0].cards.length).toBe(0);
  expect((await saved(page)).supply.discovered).toContain('yajiaolu');await noOverflow(page);
});
test('活动对局期间禁用补给，离开查看不会修改双方对局收藏',async({page})=>{
  const value=session();value.match=createLocalMatch('battle',value.players);value.autoAdvance=false;
  await openSession(page,value);await enter(page);
  await expect(page.getByRole('button',{name:'抽取一次',exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'连续抽取十次',exact:true})).toBeDisabled();
  await expect(page.locator('.supply-page')).toContainText('当前对局尚未结束');
  await tab(page,'残页兑换');await expect(page.locator('[data-action="supply-exchange"]:enabled')).toHaveCount(0);
  const next=await saved(page);
  // AI may legitimately seal its choice before the mobile navigation tap.
  expect(next.match.inventories).toEqual(value.match.inventories);
  expect(next.players).toEqual(value.players);expect(next.match.status).toBe('active');await noOverflow(page);
});
test('存档失败不发奖，恢复写入后保存同一结果，刷新不重抽',async({page})=>{
  const value=session();value.supply.streak=9;
  await openSession(page,value);await enter(page);
  await page.evaluate(()=>{window.originalSupplySet=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw new Error('QuotaExceededError');};});
  await page.getByRole('button',{name:'抽取一次',exact:true}).click();
  await expect(page.locator('.supply-page')).toContainText('未扣除残页或更改收藏');
  expect((await saved(page)).players[0].cards.length).toBe(value.players[0].cards.length);
  await page.evaluate(()=>{Storage.prototype.setItem=window.originalSupplySet;Math.random=()=>0;});
  await page.getByRole('button',{name:'重试保存',exact:true}).click();
  const next=await saved(page),reward=next.supply.results[0];
  expect(CARDS.find(c=>c.id===reward.cardId).tier).toBe('高阶');
  expect(next.players[0].cards.length).toBe(value.players[0].cards.length+1);
  await page.reload();await enter(page);
  expect((await saved(page)).players[0].cards.length).toBe(next.players[0].cards.length);
  expect((await saved(page)).supply.results[0].instanceId).toBe(reward.instanceId);await noOverflow(page);
});
test('旧存档默认余额为零，减少动态效果正常展示，完整卡面可打开',async({page})=>{
  const value=session();delete value.supply;await page.emulateMedia({reducedMotion:'reduce'});
  await openSession(page,value);await enter(page);await expect(balance(page)).toHaveText('0');
  await tab(page,'残页兑换');await page.locator('.supply-thumb').first().click();
  await expect(page.locator('#card-dialog')).toBeVisible();
  await expect.poll(()=>page.locator('#card-dialog img').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
  await noOverflow(page);
});
