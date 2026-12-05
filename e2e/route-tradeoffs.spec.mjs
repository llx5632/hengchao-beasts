import {test,expect,session,openSession,saved,noOverflow,adventure} from './fixtures.mjs';
test('三种路线倾向清晰可见，精英和拼点累计不封顶但避免极端连排，预览不推进',async({page},info)=>{
 const s=session();s.adventure=adventure.createAdventure(s.players[0].cards,s.players[0].cards.slice(0,6).map(c=>c.id),102);s.adventure.floor=1;s.adventure.position='1-1';s.adventure.completed=['1-1'];
 await openSession(page,s);await page.getByRole('link',{name:'冒险模式',exact:true}).click();await expect(page.getByRole('heading',{name:'选择下一条路线'})).toBeVisible();await expect(page.locator('.adv-journey-status')).not.toContainText(/最多3次|最多4次/);
 for(const kind of ['challenge','point','supply'])await expect(page.locator(`.adv-node[data-route-style="${kind}"]`)).toHaveCount(9);
 const before=(await saved(page)).adventure;const options=page.locator('.adv-route-choice');await expect(options).toHaveCount(2);await expect(options.first()).toContainText(/挑战|拼点|补给/);const name=await options.last().locator('strong').textContent();await options.last().click();await expect(page.locator('#adventure-route-preview')).toContainText(name);expect((await saved(page)).adventure).toEqual(before);
 await page.getByRole('button',{name:'展开完整路线图',exact:true}).click();await page.locator('#adventure-map').screenshot({path:`qa/route-tradeoffs-${info.project.name}.png`});await noOverflow(page);await page.reload();expect((await saved(page)).adventure).toEqual(before);
});
