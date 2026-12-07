import {test,expect,session,openSession,saved,adventure,noOverflow,loadedImages} from './fixtures.mjs';
function fixture(entered=false){const s=session();s.autoAdvance=false;s.adventure=adventure.createAdventure(s.players[0].cards,s.players[0].cards.slice(0,6).map(c=>c.id),102);if(entered)s.adventure=adventure.enterAdventureNode(s.adventure,'1-0');return s;}
const path='/hengchao-beasts/';
async function modes(page){
  const nav=page.getByRole('navigation',{name:'主导航'});
  await expect(nav).toBeVisible();await expect(nav.locator('button,a').nth(0)).toHaveText('对局大厅');await expect(nav.locator('button,a').nth(1)).toHaveText('冒险模式');await noOverflow(page);return nav;
}
test('大厅与冒险页入口保持固定地址，刷新和直接访问都加载同一版本资源',async({page},info)=>{
  const s=fixture();await openSession(page,s);let nav=await modes(page);const link=nav.getByRole('link',{name:'冒险模式',exact:true});
  await expect(link).toHaveAttribute('href',new URL('adventure.html',page.url()).href);await loadedImages(page);await link.click();
  expect(new URL(page.url()).pathname).toBe(path+'adventure.html');nav=await modes(page);await expect(nav.getByRole('link',{name:'冒险模式',exact:true})).toHaveAttribute('aria-current','page');
  expect(await page.evaluate(()=>new URL(document.baseURI).pathname)).toMatch(/^\/hengchao-beasts\/v[a-z0-9]+\/$/);
  await page.locator('.topbar').screenshot({path:`qa/adventure-entry-map-nav-${info.project.name}.png`});
  await loadedImages(page);await page.reload();expect(new URL(page.url()).pathname).toBe(path+'adventure.html');expect((await saved(page)).adventure).toEqual(s.adventure);
  await page.getByRole('link',{name:'对局大厅',exact:true}).click();await expect(page.getByRole('button',{name:'对局大厅',exact:true})).toBeVisible();await loadedImages(page);expect(new URL(page.url()).pathname).toBe(path);
  await page.goto('./adventure.html');await expect(page.getByRole('heading',{name:'群岛冒险',exact:true})).toBeVisible();await noOverflow(page);
});
test('节点页维持同一组模式导航，暂停返回固定路线地址并可继续节点',async({page},info)=>{
  const s=fixture();await openSession(page,s);await page.getByRole('link',{name:'冒险模式',exact:true}).click();await page.locator('.adv-node[data-id="1-0"]').click();
  await expect(page.locator('.match-head')).toBeVisible();expect(new URL(page.url()).pathname).toBe(path+'adventure-encounter.html');const nav=await modes(page);
  await expect(nav.getByRole('button',{name:'冒险模式',exact:true})).toHaveAttribute('aria-current','page');await expect(page.getByRole('button',{name:'暂停并返回路线',exact:true})).toBeVisible();await page.getByRole('button',{name:'暂停自动处理',exact:true}).click();
  await page.locator('.topbar').screenshot({path:`qa/adventure-entry-node-nav-${info.project.name}.png`});await loadedImages(page);const before=await saved(page);
  await page.getByRole('button',{name:'暂停并返回路线',exact:true}).click();await expect(page).toHaveURL(/\/hengchao-beasts\/adventure\.html$/);expect((await saved(page)).adventure).toEqual(before.adventure);
  await page.getByRole('link',{name:'继续节点挑战'}).click();await expect(page).toHaveURL(/\/hengchao-beasts\/adventure-encounter\.html$/);await modes(page);
});
test('节点返回大厅写入失败时留在当前页，重试后保持冒险进度与原目标',async({page})=>{
  const s=fixture(true);await openSession(page,s);await page.getByRole('link',{name:'冒险模式',exact:true}).click();await page.getByRole('link',{name:'继续节点挑战'}).click();await modes(page);await loadedImages(page);
  await page.evaluate(()=>{window.entrySetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(this===localStorage)throw Error('quota');return window.entrySetItem.call(this,k,v);};});
  await page.getByRole('button',{name:'对局大厅',exact:true}).click();await expect(page.getByRole('button',{name:'重试保存',exact:true})).toBeVisible();expect(new URL(page.url()).pathname).toBe(path+'adventure-encounter.html');
  await page.evaluate(()=>Storage.prototype.setItem=window.entrySetItem);await page.getByRole('button',{name:'重试保存',exact:true}).click();await expect(page.getByRole('button',{name:'对局大厅',exact:true})).toBeVisible();expect(new URL(page.url()).pathname).toBe(path);
  const after=await saved(page);expect(after.adventure.completed).toEqual([]);expect(after.adventure.status).toBe('encounter');expect(after.players).toEqual(s.players);expect(after.supply).toEqual(s.supply);await noOverflow(page);
});
test('无节点进度的固定节点地址回到固定冒险页，不产生版本化页面地址',async({page})=>{
  const s=session();await openSession(page,s);await page.goto('./adventure-encounter.html');await expect(page.getByRole('heading',{name:'群岛冒险',exact:true})).toBeVisible();expect(new URL(page.url()).pathname).toBe(path+'adventure.html');expect((await saved(page)).adventure).toEqual(s.adventure);await noOverflow(page);
});
test('冒险页保留图鉴收藏规则导航，跨页查看不改冒险且途中不显示抽卡入口',async({page})=>{
  const s=fixture();await openSession(page,s);await page.getByRole('link',{name:'冒险模式',exact:true}).click();let nav=await modes(page);
  await expect(nav.getByRole('link',{name:'谱印补给',exact:true})).toHaveCount(0);await nav.getByRole('link',{name:'规则',exact:true}).click();await expect(page.locator('#adventure-rules')).toHaveAttribute('open','');
  await loadedImages(page);await nav.getByRole('link',{name:'异兽图鉴',exact:true}).click();await expect(page.getByRole('button',{name:'异兽图鉴',exact:true})).toHaveClass(/active/);expect(new URL(page.url()).pathname).toBe(path);
  await loadedImages(page);await page.getByRole('link',{name:'冒险模式',exact:true}).click();nav=await modes(page);await loadedImages(page);await nav.getByRole('link',{name:'我的收藏',exact:true}).click();await expect(page.getByRole('button',{name:'我的收藏',exact:true})).toHaveClass(/active/);expect((await saved(page)).adventure).toEqual(s.adventure);await noOverflow(page);
});
test('节点中查看收藏先保存现场，返回冒险后仍可继续原挑战',async({page})=>{
  const s=fixture(true);await openSession(page,s);await page.getByRole('link',{name:'冒险模式',exact:true}).click();await page.getByRole('link',{name:'继续节点挑战'}).click();await page.getByRole('button',{name:'暂停自动处理',exact:true}).click();await loadedImages(page);const before=await saved(page);
  await page.getByRole('button',{name:'我的收藏',exact:true}).click();await expect(page.getByRole('button',{name:'我的收藏',exact:true})).toHaveClass(/active/);expect((await saved(page)).adventure).toEqual(before.adventure);await loadedImages(page);
  await page.getByRole('link',{name:'冒险模式',exact:true}).click();await expect(page.getByRole('link',{name:'继续节点挑战'})).toBeVisible();await noOverflow(page);
});
