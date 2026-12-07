import {test,expect,session,openSession,saved,noOverflow,createLocalMatch,adventure,CARDS} from './fixtures.mjs';
import {beginTutorialLesson} from '../dist/tutorial.js';

for(const mode of ['battle','point'])test(`旧${mode}对局取消后落盘，长期资产不变，刷新和新开局使用当前规则`,async({page})=>{
  const s=session();s.supply.packs=3;s.supply.shards=91;s.supply.tutorialDraws=3;s.match=createLocalMatch(mode,s.players);delete s.match.rulesRevision;
  await openSession(page,s);await expect(page.getByRole('button',{name:'恢复全部卡牌',exact:true})).toBeVisible();let value=await saved(page);expect(value.match).toBeNull();expect(value.players).toEqual(s.players);expect(value.supply).toEqual(s.supply);
  await page.reload();expect((await saved(page)).match).toBeNull();await page.locator(`[data-action="start-${mode}"]`).click();await expect(page.locator('.selection-grid')).toBeVisible();value=await saved(page);expect(value.match.rulesRevision).toBe(value.rulesRevision);expect(value.match.pointHistory).toEqual([]);await noOverflow(page);
});

test('旧冒险节点即使地图版本一致也取消，不发通关包，直接访问节点回到冒险准备页',async({page})=>{
  const s=session();s.supply.packs=2;s.adventure=adventure.createAdventure(s.players[0].cards,s.players[0].cards.slice(0,6).map(c=>c.id),102);s.adventure=adventure.enterAdventureNode(s.adventure,'1-0');delete s.adventure.match.rulesRevision;
  await openSession(page,s);let value=await saved(page);expect(value.adventure).toBeNull();expect(value.players).toEqual(s.players);expect(value.supply.packs).toBe(2);
  await page.goto(await page.evaluate(async()=>{const {siteLinks}=await import(new URL('site-links.js',document.baseURI));return siteLinks(document.baseURI).encounter;}));await expect(page).toHaveURL(/adventure\.html$/);await expect(page.getByRole('heading',{name:'群岛冒险',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'开始冒险',exact:true})).toBeDisabled();await expect(page.locator('.adv-node')).toHaveCount(0);value=await saved(page);expect(value.adventure).toBeNull();expect(value.players).toEqual(s.players);expect(value.supply.packs).toBe(2);await noOverflow(page);
});

test('旧教学对局被取消，已领抽卡奖励保留，重新进入生成当前规则教学',async({page})=>{
  const s=session();s.supply.tutorialDraws=3;s.tutorial=beginTutorialLesson(null,'battle');delete s.tutorial.match.rulesRevision;
  await openSession(page,s);let value=await saved(page);expect(value.tutorial.match).toBeNull();expect(value.tutorial.status).toBe('available');expect(value.supply.tutorialDraws).toBe(3);expect(value.players).toEqual(s.players);
  await page.getByRole('button',{name:'新手教程',exact:true}).click();await page.locator('[data-action="tutorial-begin"]').click();value=await saved(page);expect(value.tutorial.match.rulesRevision).toBe(value.rulesRevision);expect(value.supply.tutorialDraws).toBe(3);await noOverflow(page);
});

test('恢复全部卡牌测试入口可用，确认后双方获得完整卡池并可刷新保存',async({page},info)=>{
  const s=session();s.players[0].cards=s.players[0].cards.slice(0,5);s.supply.packs=4;s.supply.shards=50;
  await openSession(page,s);await page.getByRole('button',{name:'恢复全部卡牌',exact:true}).click();await expect(page.locator('#dialog')).toContainText('恢复全部卡牌？');await page.locator('[data-action="confirm-reset"]').click();
  let value=await saved(page);for(const player of value.players)expect(player.cards.map(c=>c.cardId)).toEqual(CARDS.map(c=>c.id));expect(value.supply.packs).toBe(4);expect(value.supply.shards).toBe(50);await page.reload();expect((await saved(page)).players).toEqual(value.players);await noOverflow(page);await page.screenshot({path:`qa/match-cleanup-reset-${info.project.name}.png`,fullPage:true});
});
