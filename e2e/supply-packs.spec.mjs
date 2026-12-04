import {test,expect,session,openSession,saved,noOverflow,adventure} from './fixtures.mjs';

function clearedSession(){
  const s=session();s.adventure=adventure.createAdventure(s.players[0].cards,s.players[0].cards.slice(0,6).map(c=>c.id),102);
  Object.assign(s.adventure,{status:'won',floor:12,packAwarded:true,reason:'赢得终点挑战，冒险通关！'});s.supply.packs=1;return s;
}
async function openCleared(page,s){await openSession(page,s);await page.getByRole('link',{name:'冒险模式',exact:true}).click();await expect(page.getByRole('heading',{name:'冒险通关',exact:true})).toBeVisible();}
test('通关选择稍后开启，补给包保留且不产生任何抽取',async({page},info)=>{
  const s=clearedSession();s.supply.streak=7;await openCleared(page,s);
  await expect(page.locator('[data-pack-balance]')).toHaveText('1');
  await page.getByRole('button',{name:'稍后开启',exact:true}).click();await page.reload();
  await expect(page.getByText('补给包已保留，随时可前往谱印补给使用。',{exact:true})).toBeVisible();
  const next=await saved(page);expect(next.supply.packs).toBe(1);expect(next.supply.draws).toBe(0);expect(next.supply.streak).toBe(7);expect(next.players).toEqual(s.players);
  await page.locator('.adv-ending').screenshot({path:`browser-results/supply-pack-deferred-${info.project.name}.png`});await noOverflow(page);
});
test('通关立即开启只跳转原补给页，实际点击抽取才发奖；测试阶段不扣包',async({page},info)=>{
  const s=clearedSession();s.supply.streak=9;await openCleared(page,s);
  await page.getByRole('link',{name:'立即开启',exact:true}).click();await expect(page.getByRole('heading',{name:'谱印补给',exact:true})).toBeVisible();
  await expect(page.locator('[data-supply-packs]')).toHaveText('1');await expect(page.locator('.supply-stage')).toContainText('当前测试阶段暂不消耗补给包');
  expect((await saved(page)).players).toEqual(s.players);expect((await saved(page)).supply.draws).toBe(0);
  await page.screenshot({path:`browser-results/supply-pack-wallet-${info.project.name}.png`});
  await page.getByRole('button',{name:'抽取一次',exact:true}).click();await page.getByRole('button',{name:'跳过动画，查看全部结果',exact:true}).click();
  const next=await saved(page);expect(next.supply.packs).toBe(1);expect(next.supply.draws).toBe(1);expect(next.supply.streak).toBe(0);expect(next.players[0].cards.length).toBe(s.players[0].cards.length+1);
  await page.reload();await expect(page.getByRole('heading',{name:'谱印补给',exact:true})).toBeVisible();expect((await saved(page)).supply.draws).toBe(1);await noOverflow(page);
});
test('旧冒险包并入公共余额，十连测试抽取不扣包',async({page})=>{
  const s=session();s.supply.packs=2;s.adventurePacks=3;await openSession(page,s);
  await page.getByRole('button',{name:'谱印补给',exact:true}).click();await expect(page.locator('[data-supply-packs]')).toHaveText('5');
  expect((await saved(page)).adventurePacks).toBeUndefined();await page.getByRole('button',{name:'连续抽取十次',exact:true}).click();await page.getByRole('button',{name:'跳过动画，查看全部结果',exact:true}).click();
  expect((await saved(page)).supply.packs).toBe(5);expect((await saved(page)).supply.draws).toBe(10);
  await page.reload();await expect(page.locator('[data-supply-packs]')).toHaveText('5');await noOverflow(page);
});
