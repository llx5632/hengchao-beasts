import {test,expect,session,openSession,saved,noOverflow,loadedImages,createLocalMatch,dispatch,CARDS} from './fixtures.mjs';
import {EFFECT_FILES} from '../dist/feedback.js';
const skill=(page,i)=>page.locator(`[data-action="attack"][data-skill="${i}"]`);
function scenario({adult=true,hp=35,burn=0}={}){
  const value=session();value.autoAdvance=false;
  if(!adult)value.players[0].cards=value.players[0].cards.filter(c=>c.cardId!=='genguan');
  else value.players[0].cards.push({id:'second-adult-root',cardId:'genguan'});
  let m=createLocalMatch('battle',value.players);
  for(const p of [0,1])m=dispatch(m,{type:'select',player:p,ids:[value.players[p].cards.find(c=>c.cardId===(p?'caiyeqiaojia':'yajiaolu')).id]});
  m=dispatch(m,{type:'advance'});for(const p of [0,1])m=dispatch(m,{type:'rps',player:p,value:p?'scissors':'rock'});
  m=dispatch(m,{type:'advance'});m.battle.hp[0]=hp;m.battle.burn[0]=burn;value.match=m;return value;
}
async function grow(page,index=2){await skill(page,1).click();await page.getByRole('button',{name:`投入根冠鹿 ${index}`,exact:true}).click();}

test('035完整卡面、35卡图鉴和选卡均可展示',async({page},info)=>{
  await openSession(page);await page.getByRole('button',{name:'异兽图鉴',exact:true}).click();
  await expect(page.locator('.beast-card')).toHaveCount(CARDS.length);
  await page.getByRole('button',{name:'放大芽角鹿完整卡面',exact:true}).click();await loadedImages(page,'#card-dialog img');
  await page.locator('#card-dialog').screenshot({path:info.outputPath('bud-card.png')});await noOverflow(page);
  await page.getByRole('button',{name:'关闭卡面',exact:true}).click();await page.getByRole('button',{name:'对局大厅',exact:true}).click();
  await page.getByRole('button',{name:'进入战斗　↗',exact:true}).click();const choose=page.getByRole('button',{name:'选择 芽角鹿',exact:true});
  await choose.click();await expect(choose).toHaveAttribute('aria-pressed','true');await noOverflow(page);
});
test('无成体说明禁用，幼体仍可独立造成30伤害',async({page})=>{
  await openSession(page,scenario({adult:false}));await expect(page.getByRole('button',{name:/引根展冠不可用/})).toBeDisabled();
  await expect(skill(page,0)).toContainText('实际伤害 30');await skill(page,0).click();
  expect((await saved(page)).match.battle.hp[1]).toBe(150);await noOverflow(page);
});
test('指定第二张成体，旧烙印后成长35→70，根劲与风险卡刷新保留',async({page},info)=>{
  await page.emulateMedia({reducedMotion:'reduce'});await openSession(page,scenario({burn:1}));
  await expect(skill(page,1)).toContainText('自己最终HP：35 → 70');await skill(page,1).click();
  await expect(page.locator('#dialog')).toContainText('成功后败北只失去所选根冠鹿');await noOverflow(page);
  await page.locator('#dialog').screenshot({path:info.outputPath('choose-adult.png')});
  await page.getByRole('button',{name:'投入根冠鹿 2',exact:true}).click();
  const m=(await saved(page)).match;expect(m.battle.cards[0]).toBe('genguan');expect(m.battle.hp[0]).toBe(70);expect(m.battle.hp[1]).toBe(170);
  expect(m.battle.instances[0].id).toBe('second-adult-root');expect(m.battle.remaining[0]).toBe(3);expect(m.battle.root[0]).toBe(2);
  await expect(page.locator('[data-kind="evolution"][data-player="0"]')).toContainText('失卡对象：根冠鹿');
  await expect(page.locator('[data-feedback-side="0"] .status-feedback')).toContainText('成长扩容＋50');
  await noOverflow(page);await page.screenshot({path:info.outputPath('grown.png'),fullPage:true});
  await page.reload();expect((await saved(page)).match).toEqual(m);await expect(page.locator('[data-kind="root"][data-player="0"]')).toContainText('余2次');
});
test('成长后投降真实转移指定成体，幼体和另一成体保留，刷新不重转',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});const value=scenario();
  value.match=dispatch(value.match,{type:'attack',player:0,skill:1,evolutionId:'second-adult-root'});
  value.match.phase='battle-action';value.match.battle.actor=0;await openSession(page,value);
  await page.getByRole('button',{name:'主动投降并失去当前卡',exact:true}).click();await page.locator('[data-action="confirm-battle-surrender"]').click();
  const after=(await saved(page)).match;expect(after.transfers[0].id).toBe('second-adult-root');
  expect(after.inventories[0].filter(c=>c.cardId==='genguan')).toHaveLength(1);expect(after.inventories[0].some(c=>c.cardId==='yajiaolu')).toBe(true);
  await page.reload();expect((await saved(page)).match).toEqual(after);await noOverflow(page);
});
test('末结算致命预览不进化，实际只失去幼体，成体保留',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});const value=scenario({hp:15,burn:1});await openSession(page,value);
  await expect(skill(page,1)).toContainText('自己最终HP：15 → 0');await grow(page);
  const m=(await saved(page)).match;expect(m.status).toBe('finished');expect(m.transfers[0].cardId).toBe('yajiaolu');expect(m.inventories[0].filter(c=>c.cardId==='genguan')).toHaveLength(2);
  await noOverflow(page);
});
test('同次公开进化驱动成长动画与蓄势音，静态状态可恢复',async({page})=>{
  await page.addInitScript(()=>{
    window.budQA={decoded:0,sounds:[],growthAnimations:0};const Original=window.AudioContext;
    window.AudioContext=class extends Original{
      async decodeAudioData(...args){const buffer=await super.decodeAudioData(...args);window.budQA.decoded++;return buffer;}
      createBufferSource(){const source=super.createBufferSource(),start=source.start.bind(source);source.start=(...args)=>{window.budQA.sounds.push({duration:Math.round(source.buffer.duration*1000),growthAnimations:window.budQA.growthAnimations});return start(...args);};return source;}
    };
    const animate=Element.prototype.animate;Element.prototype.animate=function(frames,options){if(frames[0].transform==='scale(.92)')window.budQA.growthAnimations++;return animate.call(this,frames,options);};
  });
  const value=scenario();value.effectsEnabled=true;await openSession(page,value);
  await skill(page,1).click();await expect.poll(()=>page.evaluate(()=>window.budQA.decoded)).toBe(Object.keys(EFFECT_FILES).length);
  await page.getByRole('button',{name:'投入根冠鹿 1',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.budQA.growthAnimations)).toBe(1);
  await expect.poll(()=>page.evaluate(()=>window.budQA.sounds.some(sound=>sound.duration===260&&sound.growthAnimations===1))).toBe(true);
  await expect(page.locator('[data-feedback-side="0"] .status-feedback')).toContainText('持卡进化');await noOverflow(page);
});
