import {test,expect,session,openSession,saved,noOverflow,CARDS,createLocalMatch} from './fixtures.mjs';
const c=CARDS.find(c=>c.tier==='低阶');
function setupValue(){const s=session();s.players[0].cards.push(...[1,2,3].map(n=>({id:`private-recycle-${n}`,cardId:c.id})));s.supply.locked=[s.players[0].cards.find(i=>i.cardId===c.id).id];return s;}
async function enter(page,s=setupValue()){
  await openSession(page,s);await page.getByRole('button',{name:'谱印补给',exact:true}).click();await page.getByRole('button',{name:'谱印回收',exact:true}).click();
}
const row=page=>page.locator(`[data-recycle-card="${c.id}"]`);
test('单种数量加减、锁定上限、确认清单及界面无副本编号',async({page},info)=>{
  const s=setupValue();await enter(page,s);
  await expect(page.getByRole('checkbox',{name:'批量回收',exact:true})).not.toBeChecked();
  await expect(page.getByRole('combobox',{name:'每种保留数量',exact:true})).toHaveCount(0);
  await expect(page.locator('.supply-card-row')).toHaveCount(new Set(s.players[0].cards.map(i=>i.cardId)).size);
  const plus=page.getByRole('button',{name:`增加${c.name}回收数量`,exact:true}),minus=page.getByRole('button',{name:`减少${c.name}回收数量`,exact:true});
  await expect(minus).toBeDisabled();await plus.click();await plus.click();await plus.click();await expect(plus).toBeDisabled();
  await minus.click();await expect(page.getByLabel(`${c.name}已选回收数量`,{exact:true})).toHaveText('2');
  const other=CARDS.find(card=>card.id!==c.id);await page.getByRole('button',{name:`增加${other.name}回收数量`,exact:true}).click();
  await expect(page.locator('.supply-page')).not.toContainText('private-recycle');
  expect(await page.locator('.supply-page [aria-label]').evaluateAll(nodes=>nodes.some(n=>n.getAttribute('aria-label').includes('private-recycle')))).toBe(false);
  await page.getByRole('button',{name:`回收${c.name}`,exact:true}).click();
  await expect(page.locator('#dialog')).toContainText(`${c.name} × 2 张`);await expect(page.locator('#dialog')).not.toContainText(other.name);await expect(page.locator('#dialog')).not.toContainText('private-recycle');
  await page.getByRole('button',{name:'确认销毁并回收',exact:true}).click();
  const next=await saved(page);expect(next.players[0].cards.filter(i=>i.cardId===c.id).length).toBe(2);expect(next.players[0].cards.some(i=>i.id===s.supply.locked[0])).toBe(true);expect(next.players[0].cards.filter(i=>i.cardId===other.id).length).toBe(1);
  await page.screenshot({path:info.outputPath('recycle-quantity.png')});await noOverflow(page);
});
test('仅勾选批量后显示保留数，切换模式与保留数不会沿用旧选择',async({page},info)=>{
  await enter(page);await page.getByRole('button',{name:`增加${c.name}回收数量`,exact:true}).click();
  await page.getByRole('checkbox',{name:'批量回收',exact:true}).check();
  await expect(page.locator('.supply-recycle-summary')).toContainText('已选 0 张');
  await expect(page.getByRole('button',{name:`增加${c.name}回收数量`,exact:true})).toHaveCount(0);
  await page.getByRole('combobox',{name:'每种保留数量',exact:true}).selectOption('2');await page.getByRole('button',{name:'选择多余卡牌',exact:true}).click();
  await expect(page.locator('.supply-recycle-summary')).toContainText('已选 2 张');
  await page.getByRole('checkbox',{name:`选择回收${c.name}多余卡牌`,exact:true}).uncheck();await expect(page.locator('.supply-recycle-summary')).toContainText('已选 0 张');
  await page.getByRole('checkbox',{name:`选择回收${c.name}多余卡牌`,exact:true}).check();
  await page.screenshot({path:info.outputPath('recycle-batch.png')});await noOverflow(page);
  await page.getByRole('combobox',{name:'每种保留数量',exact:true}).selectOption('5');await expect(page.locator('.supply-recycle-summary')).toContainText('已选 0 张');
  await page.getByRole('checkbox',{name:'批量回收',exact:true}).uncheck();
  await expect(page.getByRole('combobox',{name:'每种保留数量',exact:true})).toHaveCount(0);await expect(page.getByLabel(`${c.name}已选回收数量`,{exact:true})).toHaveText('0');
});
test('单种回收写入失败保留原收藏，重试只回收确认的数量',async({page})=>{
  const s=setupValue();await enter(page,s);await page.getByRole('button',{name:`增加${c.name}回收数量`,exact:true}).click();await page.getByRole('button',{name:`回收${c.name}`,exact:true}).click();
  await page.evaluate(()=>{window.recycleSet=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw new Error('QuotaExceededError');};});
  await page.getByRole('button',{name:'确认销毁并回收',exact:true}).click();await expect(page.locator('.save-warning')).toBeVisible();expect((await saved(page)).players).toEqual(s.players);
  await page.evaluate(()=>{Storage.prototype.setItem=window.recycleSet;});await page.getByRole('button',{name:'重试保存',exact:true}).click();
  expect((await saved(page)).players[0].cards.length).toBe(s.players[0].cards.length-1);await noOverflow(page);
});
test('在途对局禁用数量、批量与锁定操作，不改变收藏',async({page})=>{
  const s=setupValue();s.match=createLocalMatch('battle',s.players);s.autoAdvance=false;await enter(page,s);
  await expect(page.getByRole('checkbox',{name:'批量回收',exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:`增加${c.name}回收数量`,exact:true})).toBeDisabled();
  await row(page).locator('summary').click();await expect(page.getByRole('button',{name:`解锁一张${c.name}`,exact:true})).toBeDisabled();expect((await saved(page)).players).toEqual(s.players);await noOverflow(page);
});
