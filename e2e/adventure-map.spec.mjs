import {test,expect,session,openSession,saved,noOverflow,adventure} from './fixtures.mjs';

function fixture(){const s=session();s.adventure=adventure.createAdventure(s.players[0].cards,s.players[0].cards.slice(0,6).map(c=>c.id),102);s.adventure.team[0].hp=20;s.adventure.team[0].rest=0;s.adventure.gold=40;return s;}
async function openMap(page,s){await openSession(page,s);await page.getByRole('link',{name:'冒险模式',exact:true}).click();await expect(page.getByRole('heading',{name:'选择下一条路线'})).toBeVisible();}

test('开局三种入口可直接比较，点击预览高亮真实后续路线但不推进或改变队伍',async({page},info)=>{
  const s=fixture();await openMap(page,s);await expect(page.locator('.adv-route-choice')).toHaveCount(3);await expect(page.locator('.adv-route-choices')).toContainText('普通战斗');await expect(page.locator('.adv-route-choices')).toContainText('普通拼点');await expect(page.locator('.adv-route-choices')).toContainText('随机事件');
  if(info.project.name==='mobile-390'){expect(await page.getByRole('heading',{name:'选择下一条路线'}).evaluate(el=>el.getBoundingClientRect().height)).toBeLessThan(45);const buttons=await page.locator('.adv-map-toolbar button').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().top));expect(Math.abs(buttons[0]-buttons[1])).toBeLessThan(2);}
  const before=(await saved(page)).adventure;const point=page.getByRole('button',{name:'预览第1层普通拼点路线',exact:true});await point.click();await expect(point).toHaveAttribute('aria-pressed','true');await expect(page.locator('#adventure-map')).toHaveAttribute('data-preview','1-1');
  await expect(page.locator('#adventure-route-preview')).toContainText('第2层可选');await expect(page.locator('#adventure-route-preview')).toContainText('第3层可选');expect(await page.locator('.adv-route-link.preview-route').count()).toBeGreaterThan(0);await expect(page.locator('.adv-route-link.preview-route').first()).toHaveAttribute('marker-end',/preview-route/);await expect(page.locator('.adv-map>svg')).toBeVisible();
  expect((await saved(page)).adventure).toEqual(before);await expect(page.locator('[data-id="2-0"]')).toBeDisabled();await expect(page.locator('.adv-route-link').first()).toHaveAttribute('marker-end',/url/);
  await page.locator('#adventure-map').screenshot({path:`qa/adventure-map-choices-${info.project.name}.png`});await noOverflow(page);
});

test('已走路线与当前可达分开显示，完整地图可展开收起并正确定位当前层',async({page},info)=>{
  const s=fixture(),r=s.adventure;r.floor=4;r.position='4-0';r.completed=['1-0','2-0','3-0','4-0'];await openMap(page,s);
  await expect(page.locator('.adv-route-link.travelled')).toHaveCount(3);await expect(page.locator('.adv-node.current')).toHaveAttribute('data-id','4-0');
  await expect(page.locator('.adv-node.available')).toHaveCount(r.map[3][0].next.length);await expect(page.locator('[data-id="3-1"]')).toHaveClass(/discarded/);
  await page.getByRole('button',{name:'展开完整路线图',exact:true}).click();expect(await page.locator('.adv-map-scroll').evaluate(el=>el.clientHeight)).toBeGreaterThan(1400);await expect(page.getByRole('button',{name:'收起路线图',exact:true})).toHaveAttribute('aria-expanded','true');
  await page.locator('.adv-map-scroll').screenshot({path:`qa/adventure-map-full-${info.project.name}.png`});await page.getByRole('button',{name:'收起路线图',exact:true}).click();
  expect(await page.locator('.adv-map-scroll').evaluate(el=>el.clientHeight)).toBeLessThanOrEqual(650);await page.locator('.adv-map-scroll').evaluate(el=>{el.scrollTop=0;});await page.getByRole('button',{name:'定位当前路线',exact:true}).click();await expect.poll(()=>page.locator('.adv-map-scroll').evaluate(el=>el.scrollTop)).toBe(384);
  expect((await saved(page)).adventure.completed).toEqual(r.completed);await noOverflow(page);
});

test('拼点入口实际调用原五张拼点场景，入口选择确实改变玩法',async({page})=>{
  const s=fixture();await openMap(page,s);await page.getByRole('button',{name:'预览第1层普通拼点路线',exact:true}).click();await page.getByRole('button',{name:'前往普通拼点',exact:true}).click();
  await expect(page).toHaveURL(/adventure-encounter\.html$/);await expect(page.locator('.selection-grid')).toBeVisible();const value=await saved(page);expect(value.adventure.match.mode).toBe('point');expect(value.adventure.match.inventories[1].length).toBe(5);expect(value.adventure.completed).toEqual([]);expect(value.players).toEqual(s.players);await noOverflow(page);
});

test('随机事件点击即揭晓，不再显示调查或离开选择',async({page})=>{
  const s=fixture();s.adventure.map[0][2].event='potion';await openMap(page,s);await page.getByRole('button',{name:'预览第1层随机事件路线',exact:true}).click();await page.getByRole('button',{name:'前往随机事件',exact:true}).click();
  await expect(page.getByRole('button',{name:'深入调查'})).toHaveCount(0);await expect(page.getByRole('button',{name:'谨慎离开'})).toHaveCount(0);await expect(page.getByRole('status')).toContainText('获得1瓶疗伤药');const r=(await saved(page)).adventure;expect(r.completed).toEqual(['1-2']);expect(r.potions).toBe(1);expect(r.team[0].rest).toBe(1);expect(r.map[0][2].type).toBe('potion');await noOverflow(page);
});

test('刷新旧地图直接取消冒险，收藏补给保留，新开才使用差异化地图',async({page})=>{
  const s=fixture();delete s.adventure.mapRevision;s.supply.packs=3;await openSession(page,s);await page.getByRole('link',{name:'冒险模式',exact:true}).click();await expect(page.getByRole('button',{name:'开始冒险',exact:true})).toBeDisabled();
  const value=await saved(page);expect(value.adventure).toBeNull();expect(value.players).toEqual(s.players);expect(value.supply.packs).toBe(3);await expect(page.locator('.adv-node')).toHaveCount(0);await noOverflow(page);
});
