import {test,expect,session,openSession,saved,noOverflow,loadedImages,adventure,dispatch,aiAction,CARD,SAVE_KEY} from './fixtures.mjs';

import {lastAdventureOpponent,lastAdventurePlayer} from '../test/helpers/adventure-fixture.mjs';
function runSession(kind='battle',stage='map'){
  const s=session(),cards=s.players[0].cards;s.autoAdvance=false;
  let r=adventure.createAdventure(cards,cards.slice(0,6).map(c=>c.id),102);
  r.map[0][0].type=kind;
  if(stage!=='map')r=adventure.enterAdventureNode(r,'1-0');
  s.adventure=r;return s;
}
function battleAction(s){
  let r=s.adventure,m=r.match;
  m=dispatch(m,{type:'select',player:0,ids:[r.team[0].id]});
  m=dispatch(m,{type:'select',player:1,ids:[m.inventories[1][0].id]});
  if(s.adventure.node.type==='final')m=lastAdventureOpponent(m,{dispatch,aiAction});
  m=dispatch(m,{type:'advance'});
  for(const p of [0,1])m=dispatch(m,{type:'rps',player:p,value:p===0?'rock':'scissors'});
  r.match=dispatch(m,{type:'advance'});return s;
}
async function openAdventure(page,s){
  await openSession(page,s);await page.getByRole('link',{name:'冒险模式',exact:true}).click();
  await expect(page.getByRole('heading',{name:'群岛冒险',exact:true})).toBeVisible();
}
async function openNodeScene(page,s){
  await openAdventure(page,s);await page.getByRole('link',{name:'继续节点挑战'}).click();
  await expect(page).toHaveURL(/adventure-encounter\.html$/);
  await expect(page.locator('.match-head')).toBeVisible();
  await expect(page.locator('.adv-fighters')).toHaveCount(0);
  await readablePanels(page);
}
async function readablePanels(page){
  const ratios=await page.locator('.adv-member p,.adv-panel h2,.nav button').evaluateAll(elements=>elements.map(el=>{
    const luminance=color=>{
      const rgb=color.match(/[\d.]+/g).slice(0,3).map(v=>Number(v)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
      return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
    };
    let parent=el;while(parent&&getComputedStyle(parent).backgroundColor==='rgba(0, 0, 0, 0)')parent=parent.parentElement;
    const a=luminance(getComputedStyle(el).color),b=luminance(getComputedStyle(parent).backgroundColor);
    return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  }));
  expect(ratios.every(r=>r>=4.5),'面板文字应达到4.5:1对比度').toBe(true);
}
test('冒险准备支持搜索属性筛选，六个编队位置跨筛选保留并可移除',async({page},info)=>{
  const s=session();await openAdventure(page,s);
  await page.getByRole('link',{name:'组建冒险小队'}).click();
  const filters=page.getByRole('group',{name:'按属性筛选冒险卡牌'});
  await filters.getByRole('button',{name:'火',exact:true}).click();
  expect(await page.locator('.adv-selection-grid .adv-member').evaluateAll(nodes=>nodes.every(n=>n.dataset.element==='火'))).toBe(true);
  await page.getByRole('button',{name:'选择 炭铃',exact:true}).click();
  await expect(page.getByRole('button',{name:'选择 炭铃',exact:true})).toBeFocused();
  await filters.getByRole('button',{name:'草',exact:true}).click();
  await expect(page.getByRole('button',{name:'移除 炭铃',exact:true})).toBeVisible();
  const search=page.getByRole('searchbox',{name:'搜索冒险卡牌'});await search.fill('苔团');
  await expect(page.locator('.adv-selection-grid .adv-member')).toHaveCount(1);
  await page.getByRole('button',{name:'选择 苔团',exact:true}).click();
  await search.fill('不存在的异兽');await expect(page.getByText('没有找到对应的谱印',{exact:true})).toBeVisible();
  await expect(page.locator('.adv-team-slot.occupied')).toHaveCount(2);await page.getByRole('button',{name:'查看全部谱印',exact:true}).click();
  await page.getByRole('button',{name:'移除 苔团',exact:true}).click();await expect(page.locator('.adv-team-slot.occupied')).toHaveCount(1);
  for(const c of s.players[0].cards.slice(1,6))await page.getByRole('button',{name:`选择 ${CARD[c.cardId].name}`,exact:true}).click();
  await expect(page.locator('.adv-team-slot.occupied')).toHaveCount(6);await expect(page.getByRole('button',{name:'开始冒险',exact:true})).toBeEnabled();
  await search.fill('炭铃');await expect(page.locator('.adv-team-slot.occupied')).toHaveCount(6);await noOverflow(page);
  await page.locator('.adv-preparation').screenshot({path:`browser-results/adventure-rich-preparation-${info.project.name}.png`});
  await page.emulateMedia({reducedMotion:'reduce'});expect(await page.locator('.adv-atlas-route').evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
  expect((await saved(page)).players).toEqual(s.players);
});

test('冒险航图预览不推进节点，药品和路线定位保留实际小队状态',async({page},info)=>{
  const s=runSession();s.adventure.team[0].hp=20;s.adventure.team[0].rest=0;s.adventure.potions=1;s.adventure.map[0][1].type='point';
  await openAdventure(page,s);await expect(page.getByRole('progressbar',{name:'已完成路线层数'})).toHaveAttribute('aria-valuenow','0');
  await expect(page.locator('.adv-map-legend>span')).toHaveCount(7);await expect(page.locator('.adv-map-legend')).toContainText('商人');await expect(page.locator('.adv-node')).toHaveCount(32);
  await page.locator('.adv-node[data-id="1-1"]').focus();await expect(page.locator('#adventure-route-preview')).toContainText('普通拼点');
  expect((await saved(page)).adventure.completed).toEqual([]);
  await page.getByRole('button',{name:'使用疗伤药',exact:true}).click();
  const value=await saved(page);expect(value.adventure.team[0].hp).toBe(50);expect(value.adventure.potions).toBe(0);expect(value.adventure.floor).toBe(0);expect(value.players).toEqual(s.players);
  await page.locator('.adv-map-scroll').evaluate(el=>{el.scrollTop=430;});
  await page.getByRole('button',{name:'定位当前路线',exact:true}).click();await expect.poll(()=>page.locator('.adv-map-scroll').evaluate(el=>el.scrollTop)).toBe(0);
  await readablePanels(page);await noOverflow(page);await page.locator('.adv-layout').screenshot({path:`browser-results/adventure-rich-map-${info.project.name}.png`});
  await page.reload();expect((await saved(page)).adventure.team[0].hp).toBe(50);await expect(page.locator('.adv-node.available')).toHaveCount(3);
});

test('冒险入口位于对局大厅旁，独立页面高亮导航且支持返回与刷新',async({page},info)=>{
  const s=session();await openSession(page,s);
  const navigation=page.getByRole('navigation',{name:'主导航'}),lobby=navigation.getByRole('button',{name:'对局大厅',exact:true}),entry=navigation.getByRole('link',{name:'冒险模式',exact:true});
  await expect(entry).toBeVisible();
  const a=await lobby.boundingBox(),b=await entry.boundingBox();expect(b.x).toBeGreaterThanOrEqual(a.x+a.width-1);expect(Math.abs(a.y-b.y)).toBeLessThan(2);
  await expect(page.locator('main a[href="adventure.html"]')).toHaveCount(0);await noOverflow(page);
  await page.screenshot({path:`browser-results/adventure-nav-lobby-${info.project.name}.png`});
  await entry.click();await expect(page).toHaveURL(/adventure\.html$/);
  const selected=page.getByRole('navigation',{name:'主导航'}).getByRole('link',{name:'冒险模式',exact:true});
  await expect(selected).toHaveAttribute('aria-current','page');await expect(page.getByRole('heading',{name:'群岛冒险',exact:true})).toBeVisible();await noOverflow(page);
  await page.screenshot({path:`browser-results/adventure-nav-page-${info.project.name}.png`});
  await page.reload();await expect(selected).toHaveAttribute('aria-current','page');
  await page.getByRole('link',{name:'对局大厅',exact:true}).click();await expect(page.getByRole('button',{name:'对局大厅',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'我的收藏',exact:true}).click();await loadedImages(page,'.collection-grid img');await page.getByRole('link',{name:'冒险模式',exact:true}).click();
  await expect(page).toHaveURL(/adventure\.html$/);await expect(page.getByRole('heading',{name:'群岛冒险',exact:true})).toBeVisible();
  expect((await saved(page)).players).toEqual(s.players);
});

test('真实收藏选6张出发，完整路线和卡面在刷新后保留',async({page},info)=>{
  const s=session();await openAdventure(page,s);
  await expect(page.getByRole('button',{name:'开始冒险',exact:true})).toBeDisabled();
  for(const name of s.players[0].cards.slice(0,6).map(c=>CARD[c.cardId].name))await page.getByRole('button',{name:`选择 ${name}`,exact:true}).click();
  await page.getByRole('button',{name:'开始冒险',exact:true}).click();await page.getByRole('button',{name:'领取此奖励',exact:true}).first().click();
  await expect(page.getByRole('heading',{name:'选择下一条路线'})).toBeVisible();
  await expect(page.locator('.adv-node.available')).toHaveCount(3);
  await expect(page.locator('.adv-node')).toHaveCount(32);
  await page.reload();await expect(page.locator('.adv-node.available')).toHaveCount(3);
  await loadedImages(page,'.adv-grid img');await noOverflow(page);await readablePanels(page);
  await page.screenshot({path:`browser-results/adventure-map-${info.project.name}.png`,fullPage:true});
  await page.getByRole('button',{name:/放大.*完整卡面/}).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();await loadedImages(page,'#card-dialog img');
  await page.getByRole('button',{name:'关闭卡面'}).click();
  expect((await saved(page)).players).toEqual(s.players);
});
test('初始五卡需自行获得第六张，不补发卡牌',async({page})=>{
  const s=session();s.players[0].cards=s.players[0].cards.slice(0,5);await openAdventure(page,s);
  await expect(page.getByText('当前收藏不足6张',{exact:false})).toBeVisible();
  await expect(page.getByRole('button',{name:'开始冒险',exact:true})).toBeDisabled();await noOverflow(page);
});
test('战斗选卡草稿和AI封存刷新续玩，战胜后只领一次局内奖励',async({page},info)=>{
  const s=runSession('battle','encounter');await openNodeScene(page,s);
  await page.getByRole('button',{name:'暂停自动处理'}).click();
  const name=CARD[s.adventure.team[0].cardId].name;
  await page.getByRole('button',{name:`选择 ${name}`,exact:true}).click();await page.reload();
  await expect(page.getByRole('button',{name:`选择 ${name}`,exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'封存出战卡'}).click();
  await expect.poll(async()=>(await saved(page)).adventure.match.phase).toBe('battle-reveal');
  await noOverflow(page);
  // Resume an injured enemy at a real action boundary, using the deployment engine.
  const current=await saved(page);let m=lastAdventureOpponent(current.adventure.match,{dispatch,aiAction});m=dispatch(m,{type:'advance'});
  for(const p of [0,1])m=dispatch(m,{type:'rps',player:p,value:p===0?'rock':'scissors'});
  current.adventure.match=dispatch(m,{type:'advance'});current.adventure.match.battle.hp[1]=1;current.adventure.match.battle.shield[1]=0;
  await page.evaluate(({key,value})=>localStorage.setItem(key,JSON.stringify(value)),{key:SAVE_KEY,value:current});await page.reload();
  await expect(page.locator('.combat-layout')).toBeVisible();await noOverflow(page);
  await page.screenshot({path:`browser-results/adventure-battle-${info.project.name}.png`,fullPage:true});
  await page.locator('[data-action="attack"]').first().click();
  await expect(page.locator('.result-title')).toContainText('探索者 胜利');
  await page.getByRole('button',{name:'结算节点并返回路线'}).click();
  await page.getByRole('button',{name:'领取此卡',exact:true}).first().click();
  await expect(page.getByRole('heading',{name:'挑战成功 · 奖励三选一'})).toBeVisible();
  await expect(page.getByRole('button',{name:'领取此奖励'})).toHaveCount(3);
  await page.getByRole('button',{name:'领取此奖励'}).first().click();await page.reload();
  const after=await saved(page);expect(after.adventure.completed).toEqual(['1-0']);expect(after.adventure.team.length).toBe(7);
  expect(after.players).toEqual(s.players);await noOverflow(page);
});
test('投降只失去冒险副本，继续下一层且无法返回旧节点',async({page})=>{
  const s=battleAction(runSession('battle','encounter'));s.adventure.match=lastAdventurePlayer(s.adventure.match,{dispatch,aiAction});await openNodeScene(page,s);
  await page.getByRole('button',{name:'投降',exact:true}).click();
  await page.getByRole('button',{name:'投降并失去当前卡',exact:true}).click();
  await page.getByRole('button',{name:'结算节点并返回路线'}).click();
  const after=await saved(page);expect(after.adventure.team.length).toBe(4);expect(after.players).toEqual(s.players);
  await expect(page.locator('[data-id="1-0"]')).toBeDisabled();
  await expect(page.locator('.adv-node.available').first()).toBeEnabled();await noOverflow(page);
});
test('拼点真实五小局可完成，隐藏队列且整场只结算一个节点',async({page})=>{
  test.setTimeout(90000);const s=runSession('point','encounter');await openNodeScene(page,s);
  for(const c of s.adventure.team.slice(0,5))await page.getByRole('button',{name:`选择 ${CARD[c.cardId].name}`,exact:true}).click();
  await page.getByRole('button',{name:'封存出战卡'}).click();
  await expect(page.getByRole('heading',{name:'双方五张出战牌已公开'})).toBeVisible();
  await page.getByRole('button',{name:'已了解阵容，打乱并继续'}).click();
  for(let step=0;step<180;step++){
    const r=(await saved(page)).adventure,m=r.match;
    if(m.status==='finished')break;
    const more=page.getByRole('button',{name:'继续下一小局',exact:true}),point=page.getByRole('button',{name:'选择点数 0',exact:true}),advance=page.getByRole('button',{name:/^(使用原卡重新选点|查看整场结果)$/});
    if(await more.isVisible())await more.click();
    else if(await point.isVisible())await point.click();
    else if(await advance.isVisible())await advance.click();
    else await page.waitForTimeout(350);
  }
  expect((await saved(page)).adventure.match.status).toBe('finished');
  await page.getByRole('button',{name:'结算节点并返回路线'}).click();
  const r=(await saved(page)).adventure;expect(r.completed).toEqual(['1-0']);expect(r.floor).toBe(1);
  expect((await saved(page)).players).toEqual(s.players);await noOverflow(page);
});
test('事件暗中拼点检查五张资格，不发未通关奖励',async({page})=>{
  const s=runSession();s.adventure.map[0][0].type='event';s.adventure.map[0][0].event='point';s.adventure.team.splice(4);
  await openAdventure(page,s);await page.locator('[data-id="1-0"]').click();

  await expect(page.getByRole('heading',{name:'冒险结束'})).toBeVisible();
  await expect(page.getByText('触发拼点时小队不足5张，冒险失败。',{exact:true})).toBeVisible();
  expect((await saved(page)).supply.packs).toBe(0);
});
test('终点通关只存包，可稍后统一抽取；保存失败和刷新不重复发奖',async({page})=>{
  const s=runSession();let r=s.adventure;r.floor=11;r.position='11-0';r.completed=r.map.slice(0,11).map(row=>row[0].id);
  s.adventure=adventure.enterAdventureNode(r,'12-0');battleAction(s);s.adventure.match.battle.hp[1]=1;s.adventure.match.battle.shield[1]=0;
  s.supply.streak=9;await openNodeScene(page,s);
  await page.locator('[data-action="attack"]').first().click();
  await expect(page.locator('.result-title')).toContainText('探索者 胜利');
  await page.evaluate(()=>{window.realSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw Error('quota');};});
  await page.getByRole('button',{name:'结算节点并返回路线'}).click();
  await expect(page.getByRole('button',{name:'重试保存'})).toBeVisible();
  expect((await saved(page)).supply.packs).toBe(0);
  await page.evaluate(()=>{Storage.prototype.setItem=window.realSetItem;});await page.getByRole('button',{name:'重试保存'}).click();
  await expect(page).toHaveURL(/adventure\.html$/,{timeout:10000});await page.waitForLoadState('load');
  await expect(page.getByRole('heading',{name:'冒险通关'})).toBeVisible();
  await page.reload();expect((await saved(page)).supply.packs).toBe(5);expect((await saved(page)).players).toEqual(s.players);
  expect((await saved(page)).supply.draws).toBe(0);
  await page.getByRole('button',{name:'稍后开启',exact:true}).click();await page.reload();
  expect((await saved(page)).adventure.packDeferred).toBe(true);expect((await saved(page)).supply.packs).toBe(5);
  await page.getByRole('link',{name:'立即开启',exact:true}).click();
  await expect(page.getByRole('heading',{name:'谱印补给',exact:true})).toBeVisible();
  await expect(page.locator('[data-supply-packs]')).toHaveText('5');expect((await saved(page)).supply.draws).toBe(0);
  await page.evaluate(()=>{window.realSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw Error('quota');};});
  await page.getByRole('button',{name:'抽取一次',exact:true}).click();
  await expect(page.getByRole('button',{name:'重试保存'})).toBeVisible();expect((await saved(page)).supply.packs).toBe(5);expect((await saved(page)).supply.draws).toBe(0);
  await page.evaluate(()=>{Storage.prototype.setItem=window.realSetItem;});await page.getByRole('button',{name:'重试保存'}).click();
  await page.getByRole('button',{name:'跳过动画，查看全部结果',exact:true}).click();await page.reload();
  const after=await saved(page);expect(after.supply.packs).toBe(5);expect(after.players[0].cards.length).toBe(s.players[0].cards.length+1);expect(after.supply.streak).toBe(0);expect(after.supply.draws).toBe(1);
  await expect(page.getByRole('button',{name:'抽取一次',exact:true})).toBeEnabled();await noOverflow(page);
});

test('地图节点直接打开原战斗场景，暂停返回后保留伤势与节点进度',async({page})=>{
  const s=runSession();s.adventure.team[0].hp=20;s.adventure.team[0].rest=0;
  await openAdventure(page,s);
  for(const image of await page.locator('.adv-grid img').all()){await image.scrollIntoViewIfNeeded();await expect.poll(()=>image.evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);}
  await page.locator('[data-id="1-0"]').click();
  await expect(page).toHaveURL(/adventure-encounter\.html$/);await expect(page.locator('.selection-grid')).toBeVisible();
  await page.getByRole('button',{name:'选择 炭铃',exact:true}).click();await page.getByRole('button',{name:'封存出战卡'}).click();
  await expect(page.getByRole('button',{name:'开始猜拳'})).toBeVisible();
  await expect(page.locator('.battle-state').first()).toContainText('20 / 75');
  await loadedImages(page,'.adventure-queue img,.board img');
  await page.getByRole('button',{name:'暂停并返回路线'}).click();
  await expect(page).toHaveURL(/adventure\.html$/);let after=await saved(page);
  expect(after.adventure.status).toBe('encounter');expect(after.adventure.completed).toEqual([]);expect(after.match).toBeNull();expect(after.players).toEqual(s.players);
  await expect(page.getByRole('link',{name:'继续节点挑战'})).toBeVisible();
  await page.reload();await page.getByRole('link',{name:'继续节点挑战'}).click();
  await expect(page.getByRole('button',{name:'开始猜拳'})).toBeVisible();await expect(page.locator('.battle-state').first()).toContainText('20 / 75');await noOverflow(page);
});

test('精英拼点复用原隐藏卡与结果倒计时，满状态比较强化正确显示',async({page},info)=>{
  const s=runSession('elite-point','encounter');s.autoAdvance=true;let m=s.adventure.match;
  for(const p of [0,1])m=dispatch(m,{type:'select',player:p,ids:m.inventories[p].slice(0,5).map(c=>c.id)});
  for(const p of [0,1])m=dispatch(m,{type:'lineup-ready',player:p},()=>.999);
  for(const p of [0,1])m=dispatch(m,{type:'decision',player:p,value:'continue'});
  m=dispatch(m,{type:'point',player:1,value:1});m.adventure.profiles[m.point.cards[0].id].pointHp=10;s.adventure.match=m;
  const ownHp=CARD[m.point.cards[0].cardId].hp+10;
  await openNodeScene(page,s);await expect(page.locator('.hidden-card')).toBeVisible();
  await expect(page.getByText(`拼点最大HP比较值：${ownHp}（满状态＋冒险强化）`,{exact:true})).toBeVisible();
  await page.screenshot({path:`browser-results/adventure-point-shared-${info.project.name}.png`,fullPage:true});
  await page.getByRole('button',{name:'选择点数 1',exact:true}).click();
  await expect(page.locator('[data-next-round-seconds]')).toContainText(/\d+s后自动进入/,{timeout:15000});
  await page.getByRole('button',{name:'暂停自动处理'}).click();await expect(page.locator('[data-next-round-seconds]')).toBeEmpty();
  const after=await saved(page);expect(after.adventure.match.point.comparisons.at(-1).values).toEqual([ownHp,CARD[m.point.cards[1].cardId].hp+20]);
  expect(after.players).toEqual(s.players);expect(after.match).toBeNull();await noOverflow(page);
});

for(const mode of ['battle','point'])test(`随机事件的${mode==='battle'?'战斗':'拼点'}也打开对应原模式场景`,async({page})=>{
  const s=runSession();s.adventure.map[0][0].type='event';s.adventure.map[0][0].event=mode;
  await openAdventure(page,s);await page.locator('[data-id="1-0"]').click();
  await expect(page).toHaveURL(/adventure-encounter\.html$/);await expect(page.locator('.selection-grid')).toBeVisible();
  const after=await saved(page);expect(after.adventure.match.mode).toBe(mode);expect(after.adventure.match.difficulty).toBe('hard');expect(after.match).toBeNull();expect(after.players).toEqual(s.players);
  await noOverflow(page);
});
