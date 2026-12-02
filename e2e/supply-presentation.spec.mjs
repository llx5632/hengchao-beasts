import {test,expect,session,openSession,saved,noOverflow,openAudioMenu} from './fixtures.mjs';
import {EFFECT_FILES} from '../dist/feedback.js';

async function setup(page,value=session()){
  value.effectsEnabled=true;
  await page.addInitScript(()=>{
    window.supplySoundEvents=[];window.supplyDecoded=0;
    const Original=window.AudioContext;
    window.AudioContext=class extends Original{
      async decodeAudioData(...args){const buffer=await super.decodeAudioData(...args);window.supplyDecoded++;return buffer;}
      createBufferSource(){
        const source=super.createBufferSource(),start=source.start.bind(source);
        source.start=(...args)=>{window.supplySoundEvents.push({duration:Math.round(source.buffer.duration*1000),phase:document.querySelector('[data-supply-phase]')?.dataset.supplyPhase,index:document.querySelector('[data-supply-index]')?.dataset.supplyIndex,time:performance.now()});return start(...args);};
        return source;
      }
    };
  });
  await openSession(page,value);await page.getByRole('button',{name:'谱印补给',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.supplyDecoded)).toBe(Object.keys(EFFECT_FILES).length);
}
const phase=page=>page.locator('[data-supply-phase]');
test('真实牌背翻至完整卡面，卡名揭晓时才出现且惊喜音同步',async({page},info)=>{
  const value=session();value.supply.streak=9;await setup(page,value);
  await page.getByRole('button',{name:'抽取一次',exact:true}).click();
  await expect(phase(page)).toHaveAttribute('data-supply-phase','sealed');
  await expect(page.locator('.supply-flip-back')).toContainText('衡潮谱印');
  await expect(page.locator('.supply-reveal-shell img')).toHaveCount(0);
  await expect(phase(page)).toHaveAttribute('data-supply-phase','revealed');
  await expect(page.locator('.supply-flip-front.is-card img')).toBeVisible();
  await expect.poll(()=>page.locator('.supply-flip-front img').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
  const events=await page.evaluate(()=>window.supplySoundEvents);
  expect(events.filter(e=>e.duration===400)).toHaveLength(1);
  expect(events.filter(e=>e.duration===1200)).toHaveLength(1);
  expect(events.find(e=>e.duration===1200).phase).toBe('revealed');
  await page.locator('#dialog').screenshot({path:info.outputPath('card-reveal.png')});await noOverflow(page);
  await page.waitForTimeout(1200);await expect(page.locator('#dialog')).toBeVisible();
  await page.getByRole('button',{name:'查看全部结果',exact:true}).click();
  await expect(page.locator('#dialog')).not.toBeVisible();
  expect((await saved(page)).players[0].cards.length).toBe(value.players[0].cards.length+1);
});
test('十连逐份翻开，途中跳过立即展示全部且不重复发奖或继续响',async({page})=>{
  const value=session();await setup(page,value);await page.getByRole('button',{name:'连续抽取十次',exact:true}).click();
  await expect(phase(page)).toHaveAttribute('data-supply-phase','revealed');
  await expect(page.locator('.supply-reveal-progress')).toHaveText('第 1 / 10 份补给');
  await expect.poll(()=>page.evaluate(()=>window.supplySoundEvents.some(e=>e.duration===320&&e.phase==='revealed'))).toBe(true);
  const before=await saved(page);await page.getByRole('button',{name:'跳过动画，查看全部结果',exact:true}).click();
  await expect(page.locator('.supply-reward')).toHaveCount(10);await expect(page.locator('#dialog')).not.toBeVisible();
  const n=await page.evaluate(()=>window.supplySoundEvents.length);await page.waitForTimeout(1000);
  expect(await page.evaluate(()=>window.supplySoundEvents.length)).toBe(n);expect(await saved(page)).toEqual(before);await noOverflow(page);
});
test('关闭音效时翻牌保留、没有播放，减少动态效果移除旋转',async({page})=>{
  const value=session();value.supply.streak=9;await page.emulateMedia({reducedMotion:'reduce'});await setup(page,value);
  await openAudioMenu(page);await page.getByRole('button',{name:'对局音效',exact:true}).click();
  await page.getByRole('button',{name:'抽取一次',exact:true}).click();
  await expect(phase(page)).toHaveAttribute('data-supply-phase','revealed');
  expect(await page.locator('.supply-flip-front').evaluate(node=>getComputedStyle(node).animationName)).toBe('none');
  expect(await page.evaluate(()=>window.supplySoundEvents.length)).toBe(0);
  await page.getByRole('button',{name:'查看全部结果',exact:true}).click();
  await expect(page.locator('#dialog')).not.toBeVisible();await noOverflow(page);
});
test('十连只在卡牌处等待点击，残页自动继续，停留期间不重复响或发奖',async({page})=>{
  const value=session();value.supply.streak=9;await setup(page,value);
  await page.getByRole('button',{name:'连续抽取十次',exact:true}).click();
  const button=page.getByRole('button',{name:'继续揭晓下一份',exact:true});await expect(button).toBeEnabled();
  const before=await saved(page),sounds=await page.evaluate(()=>window.supplySoundEvents.length);
  await page.waitForTimeout(2000);
  await expect(phase(page)).toHaveAttribute('data-supply-index','0');
  expect(await page.evaluate(()=>window.supplySoundEvents.length)).toBe(sounds);
  await button.click();
  await expect.poll(()=>phase(page).getAttribute('data-supply-index')).toBe('1');
  await expect.poll(async()=>Number(await phase(page).getAttribute('data-supply-index'))).toBeGreaterThanOrEqual(2);
  expect(await saved(page)).toEqual(before);
  await page.getByRole('button',{name:'跳过动画，查看全部结果',exact:true}).click();
  await expect(page.locator('.supply-reward')).toHaveCount(10);await noOverflow(page);
});
test('中途刷新只恢复已保存的结果，不自动重播或重复发奖',async({page})=>{
  const value=session();value.supply.streak=9;await setup(page,value);
  await page.getByRole('button',{name:'抽取一次',exact:true}).click();
  const before=await saved(page);await page.reload();await page.getByRole('button',{name:'谱印补给',exact:true}).click();
  await expect(page.locator('#dialog')).not.toBeVisible();
  await expect(page.locator('.supply-reward')).toHaveCount(1);
  expect((await saved(page)).supply).toEqual(before.supply);
  expect((await saved(page)).players[0].cards).toEqual(before.players[0].cards);await noOverflow(page);
});
test('切后台暂停揭晓计时，返回后从剩余时长继续，Escape可结束',async({page})=>{
  await setup(page);await page.getByRole('button',{name:'连续抽取十次',exact:true}).click();
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));});
  const current=await phase(page).getAttribute('data-supply-index');await page.waitForTimeout(1100);
  await expect(phase(page)).toHaveAttribute('data-supply-index',current);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});document.dispatchEvent(new Event('visibilitychange'));});
  await expect.poll(()=>phase(page).getAttribute('data-supply-index')).not.toBe(current);
  await page.keyboard.press('Escape');await expect(page.locator('#dialog')).not.toBeVisible();
  await expect(page.locator('.supply-reward')).toHaveCount(10);await noOverflow(page);
});
