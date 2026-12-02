import {test,expect,session,openSession,saved,noOverflow,freshSession,CARDS,createLocalMatch} from './fixtures.mjs';
import {STARTERS,CARD} from '../dist/data.js';
import {beginTutorialLesson} from '../dist/tutorial.js';
const act=(page,action)=>page.locator(`button[data-action="tutorial-${action}"]`).click({timeout:10000});
async function pickAll(page){const picks=page.locator('[data-action="tutorial-choose"]');for(let i=0;i<await picks.count();i++)await picks.nth(i).click();await act(page,'submit');}
async function drawLesson(page){await act(page,'supply-draw');await page.getByRole('button',{name:'跳过动画，查看全部结果',exact:true}).click();}

test('首次进入仅五张低阶卡，AI全卡池，欢迎说明教学抽卡真实入账',async({page})=>{
  await page.goto('./');await expect(page.locator('#dialog')).toContainText('抽卡补给');
  const value=await saved(page);
  expect(value.players[0].cards.map(c=>c.cardId)).toEqual(STARTERS);
  expect(value.players[0].cards.every(i=>CARD[i.cardId].tier==='低阶')).toBe(true);
  expect(value.players[1].cards.map(i=>i.cardId)).toEqual(CARDS.map(c=>c.id));
  await noOverflow(page);
});
test('完整教学按单抽、两次十连、高阶保障、实际收藏、结束页顺序完成',async({page},info)=>{
  test.setTimeout(90000);
  await page.goto('./');await page.evaluate(()=>{Math.random=()=>0;});await act(page,'begin');
  await pickAll(page);await act(page,'next');await pickAll(page);await act(page,'next');
  await page.locator('[data-action="tutorial-rps"][data-value="rock"]').click();await act(page,'next');await act(page,'attack');
  await act(page,'next');await page.locator('[data-action="tutorial-rps"][data-value="rock"]').click();await act(page,'next');await act(page,'next');
  await act(page,'next');await page.locator('[data-action="tutorial-rps"][data-value="rock"]').click();await act(page,'next');await act(page,'retreat');
  await act(page,'next');await pickAll(page);await act(page,'ready');await act(page,'continue');
  await page.locator('[data-action="tutorial-point"][data-value="0"]').click();await act(page,'next');
  await page.locator('[data-action="tutorial-point"][data-value="3"]').click();await act(page,'practice');
  await page.locator('[data-action="tutorial-point"][data-value="3"]').click();await act(page,'complete');
  await expect(page.locator('#tutorial-heading')).toContainText('单抽');
  const before=await saved(page);expect(before.players[0].cards.length).toBe(STARTERS.length);
  for(let step=0;step<3;step++){
    expect((await saved(page)).supply.tutorialDraws).toBe(step);await drawLesson(page);
    expect((await saved(page)).supply.tutorialDraws).toBe(step+1);
  }
  const value=await saved(page);expect(value.supply.draws).toBe(21);
  expect(value.supply.results.some(r=>r.kind==='card'&&CARD[r.cardId].tier==='高阶')).toBe(true);
  expect(value.supply.results.at(-1).tutorialHigh).toBe(true);
  expect(value.players[0].cards.length).toBe(STARTERS.length+21);expect(value.players[1]).toEqual(before.players[1]);
  await act(page,'supply-done');await expect(page.locator('#tutorial-heading')).not.toContainText('教学结束');
  await act(page,'collection-open');
  await expect(page.locator('.tutorial-collection-count')).toContainText(`当前持有 ${value.players[0].cards.length} 张`);
  await expect(page.locator('.tutorial-collection-grid article')).toHaveCount(new Set(value.players[0].cards.map(i=>i.cardId)).size);
  await page.screenshot({path:info.outputPath('tutorial-real-collection.png'),fullPage:true});await noOverflow(page);
  await page.locator('.tutorial-collection-grid .played-card').first().click();await expect(page.locator('#card-dialog')).toBeVisible();
  await page.getByRole('button',{name:'关闭卡面',exact:true}).click();
  await act(page,'collection-done');await expect(page.locator('#tutorial-heading')).toContainText('教学结束');
  await act(page,'explore');expect((await saved(page)).tutorial.status).toBe('completed');
});
test('旧存档统一重置一次，旧对局余额与领取记录清零，刷新不重新补卡',async({page})=>{
  const old=session();delete old.collectionRevision;old.match=createLocalMatch('point',old.players);old.supply.shards=500;old.supply.tutorialDraws=3;old.supply.streak=9;
  old.tutorial={version:1,status:'completed'};old.musicVolume=11;
  await openSession(page,old);await expect(page.locator('#dialog')).toContainText('欢迎来到衡潮群岛');
  const value=await saved(page);expect(value.match).toBeNull();expect(value.players[0].cards.map(i=>i.cardId)).toEqual(STARTERS);
  expect(value.players[1].cards.length).toBe(CARDS.length);expect(value.supply.shards).toBe(0);expect(value.supply.streak).toBe(0);expect(value.supply.tutorialDraws).toBe(0);expect(value.musicVolume).toBe(11);
  await act(page,'skip');await page.getByRole('button',{name:'谱印补给',exact:true}).click();await page.getByRole('button',{name:'抽取一次',exact:true}).click();
  await expect(page.locator('.supply-reward')).toHaveCount(1);const after=await saved(page);
  await page.reload();expect((await saved(page)).supply).toEqual(after.supply);expect((await saved(page)).players).toEqual(after.players);await noOverflow(page);
});
test('抽卡教学暂停刷新续进度，已领取的教学奖励不会因重温重复发放',async({page})=>{
  const value=freshSession();value.tutorial=beginTutorialLesson(null,'supply');value.musicEnabled=false;value.effectsEnabled=false;
  await openSession(page,value);await drawLesson(page);await act(page,'pause');await page.reload();
  await page.getByRole('button',{name:'继续新手教程',exact:true}).click();
  await expect(page.locator('#tutorial-heading')).toContainText('首次十连');
  await drawLesson(page);await drawLesson(page);const before=await saved(page);
  await act(page,'supply-done');await act(page,'collection-open');await page.reload();
  await expect(page.locator('.tutorial-collection-count')).toContainText(`当前持有 ${before.players[0].cards.length} 张`);
  await act(page,'collection-done');await act(page,'explore');await page.getByRole('button',{name:'抽卡教学',exact:true}).click();
  await expect(page.locator('[data-action="tutorial-supply-draw"]')).toHaveCount(0);
  expect((await saved(page)).players).toEqual(before.players);expect((await saved(page)).supply.draws).toBe(21);await noOverflow(page);
});
test('第二次教学十连保存失败不领取，重试保留同一高阶保障结果',async({page})=>{
  const value=freshSession();value.tutorial=beginTutorialLesson(null,'supply');value.supply.tutorialDraws=2;value.supply.draws=11;value.musicEnabled=false;value.effectsEnabled=false;
  await openSession(page,value);await page.evaluate(()=>{Math.random=()=>0;window.supplyOriginalSet=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw new Error('QuotaExceededError');};});
  await act(page,'supply-draw');await expect(page.locator('.save-warning')).toBeVisible();
  expect((await saved(page)).supply.tutorialDraws).toBe(2);await expect(page.locator('.supply-reveal-dialog')).not.toBeVisible();
  await page.evaluate(()=>{Storage.prototype.setItem=window.supplyOriginalSet;Math.random=()=>.999;});
  await page.getByRole('button',{name:'重试保存',exact:true}).click();await page.getByRole('button',{name:'跳过动画，查看全部结果',exact:true}).click();
  const next=await saved(page);expect(next.supply.tutorialDraws).toBe(3);expect(next.supply.draws).toBe(21);
  expect(next.supply.results.at(-1).tutorialHigh).toBe(true);expect(next.supply.results.filter(r=>r.kind==='card').length).toBe(10);
  await noOverflow(page);
});
