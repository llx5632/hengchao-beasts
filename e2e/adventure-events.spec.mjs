import {test,expect,session,openSession,saved,noOverflow,adventure,CARD} from './fixtures.mjs';
for(const kind of ['merchant','heal','rest','potion'])test(`随机事件直接揭晓${kind}，无调查步骤，结算及刷新不重复`,async({page},info)=>{
  const s=session();s.adventure=adventure.createAdventure(s.players[0].cards,s.players[0].cards.slice(0,6).map(c=>c.id),102);s.adventure.gold=100;s.adventure.team.forEach(c=>{c.hp=CARD[c.cardId].hp;c.rest=0;});s.adventure.team[0].hp=20;s.adventure.map[0][2].event=kind;
  await openSession(page,s);await page.getByRole('link',{name:'冒险模式',exact:true}).click();await expect(page.locator('.adv-pack-open')).toHaveCount(0);await page.locator('.adv-node[data-id="1-2"]').click();await expect(page.getByRole('button',{name:'深入调查'})).toHaveCount(0);await expect(page.getByRole('button',{name:'谨慎离开'})).toHaveCount(0);
  if(kind==='merchant'){
    await expect(page.getByRole('heading',{name:'偶遇行商',exact:true})).toBeVisible();expect((await saved(page)).adventure.completed).toEqual([]);expect((await saved(page)).adventure.team[0].rest).toBe(0);
    await page.locator('[data-shop-item*="shop-potion"] [data-action="buy-item"]').click();expect((await saved(page)).adventure.potions).toBe(1);
    await page.reload();await page.getByRole('button',{name:'离开商人并继续路线',exact:true}).click();expect((await saved(page)).adventure.team[0].rest).toBe(1);
  }else{
    await expect(page.getByRole('status')).toContainText({heal:'疗愈泉',rest:'静谧营地',potion:'获得1瓶疗伤药'}[kind]);
    const r=(await saved(page)).adventure;if(kind==='heal')expect(r.team[0].hp).toBe(50);if(kind==='rest')expect(r.team.every(c=>c.hp===CARD[c.cardId].hp)).toBe(true);if(kind==='potion')expect(r.potions).toBe(1);
  }
  const before=await saved(page);expect(before.adventure.completed).toEqual(['1-2']);expect(before.adventure.map[0][2].type).toBe(kind);expect(before.players).toEqual(s.players);expect(before.supply).toEqual(s.supply);expect(before.adventure.team.map(c=>c.id)).toEqual(s.adventure.team.map(c=>c.id));
  await page.reload();expect((await saved(page)).adventure).toEqual(before.adventure);await noOverflow(page);if(['merchant','heal'].includes(kind))await page.screenshot({path:`qa/adventure-event-${kind}-${info.project.name}.png`});
});
