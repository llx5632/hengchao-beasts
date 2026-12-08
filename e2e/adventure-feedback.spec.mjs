import {test,expect,session,openSession,saved,adventure,dispatch,aiAction,SAVE_KEY,noOverflow,loadedImages,openAudioMenu} from './fixtures.mjs';
import {readyAdventurePair,lastAdventureOpponent} from '../test/helpers/adventure-fixture.mjs';

function fixture(type='battle',entered=false){
  const s=session();s.autoAdvance=false;s.effectsEnabled=true;s.effectsVolume=42;
  s.adventure=adventure.createAdventure(s.players[0].cards,s.players[0].cards.slice(0,6).map(c=>c.id),102);
  s.adventure.map[0][0].type=type;
  if(entered)s.adventure=adventure.enterAdventureNode(s.adventure,'1-0');return s;
}
async function setup(page,s){
  await page.addInitScript(()=>{
    window.adventureAnimations=[];
    const animate=Element.prototype.animate;
    Element.prototype.animate=function(frames,options){
      if(this.matches('.adventure-route-traveller,.adventure-fx-badge,.adv-node,.adv-member,.adv-health-track i,.adv-ending-seal,.board [data-feedback-side]'))window.adventureAnimations.push({className:this.className,frames,options});
      return animate.call(this,frames,options);
    };
    const Audio=window.AudioContext;
    window.AudioContext=class extends Audio{
      constructor(...args){super(...args);this.samples=new WeakSet();}
      createBuffer(...args){const b=super.createBuffer(...args);this.samples.add(b);return b;}
      createGain(){const gain=super.createGain();this.lastGain=gain;return gain;}
      createBufferSource(){const source=super.createBufferSource(),start=source.start.bind(source),context=this;
        source.start=(...args)=>{if(context.samples.has(source.buffer)){
          const events=JSON.parse(sessionStorage.getItem('adventure-sounds')??'[]');events.push({duration:Math.round(source.buffer.duration*1000),volume:context.lastGain.gain.value});sessionStorage.setItem('adventure-sounds',JSON.stringify(events));
        }return start(...args);};return source;
      }
    };
  });
  await openSession(page,s);await page.getByRole('link',{name:'冒险模式',exact:true}).click();
}
const sounds=page=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('adventure-sounds')??'[]'));
async function scene(page,s){await setup(page,s);await page.getByRole('link',{name:'继续节点挑战'}).click();await expect(page.locator('.match-head')).toBeVisible();await loadedImages(page);}
async function screenshot(page,name,info){await noOverflow(page);await page.screenshot({path:`qa/adventure-motion-${name}-${info.project.name}.png`});}
function winning(s){
  let m=lastAdventureOpponent(s.adventure.match,{dispatch,aiAction});m.phase='battle-action';m.battle.actor=0;m.battle.hp[1]=1;m.battle.shield[1]=0;
  s.adventure.match=dispatch(m,{type:'attack',player:0,skill:0});return s;
}

test('选路预览静默，确认后亮线移动并直接翻成实际事件节点',async({page},info)=>{
  const s=fixture();Object.assign(s.adventure.map[0][2],{type:'event',event:'merchant'});await setup(page,s);
  const node=page.locator('.adv-node[data-id="1-2"]');await node.focus();expect(await sounds(page)).toEqual([]);
  await node.click();await expect(page.locator('[data-adventure-fx="event"]')).toContainText('路线商人');
  expect(await page.evaluate(()=>window.adventureAnimations.some(a=>a.className==='adventure-route-traveller'))).toBe(true);expect((await saved(page)).adventure.status).toBe('merchant');
  await screenshot(page,'event',info);await expect(page.getByRole('heading',{name:'偶遇行商',exact:true})).toBeVisible();
  expect((await sounds(page)).length).toBe(2);await page.reload();await expect(page.locator('[data-adventure-fx]')).toHaveCount(0);expect((await sounds(page)).length).toBe(2);
});

test('疗伤对应实际血量增长，显示条恢复且刷新不重新发声',async({page},info)=>{
  const s=fixture();s.adventure.team[0].hp=20;s.adventure.team[0].rest=0;s.adventure.potions=1;await setup(page,s);
  await page.getByRole('button',{name:'使用疗伤药',exact:true}).click();await expect(page.locator('[data-adventure-fx="heal"]')).toHaveText('✚HP ＋30');
  await expect(page.locator('[data-member-hp]').first()).toHaveText('50');expect((await sounds(page)).at(-1).volume).toBeCloseTo(.42,2);
  await screenshot(page,'heal',info);const before=await sounds(page);await loadedImages(page);await page.reload();await expect(page.locator('[data-adventure-fx]')).toHaveCount(0);expect(await sounds(page)).toEqual(before);
});

test('购买成功后金币递减与售出提示同步，交易刷新不重复',async({page},info)=>{
  const s=fixture('merchant',true);s.adventure.gold=100;await setup(page,s);const item=s.adventure.shop.find(v=>v.type==='potion');
  await page.locator(`[data-shop-item="${item.id}"] [data-action="buy-item"]`).click();
  await expect(page.locator('[data-adventure-fx="purchase"]')).toContainText('购买成功');await expect(page.locator('[data-adventure-gold]')).toHaveText(String(100-item.price));
  await expect(page.locator(`[data-shop-item="${item.id}"]`)).toHaveClass(/is-sold/);await screenshot(page,'purchase',info);
  const before=await sounds(page);await loadedImages(page);await page.reload();expect(await sounds(page)).toEqual(before);expect((await saved(page)).adventure.potions).toBe(1);
});

test('节点结算金币与发现补给跨页一次呈现，补给须手动领取',async({page},info)=>{
  const s=winning(fixture('battle',true));await scene(page,s);await page.getByRole('button',{name:'结算节点并返回路线'}).click();
  await expect(page.locator('[data-adventure-fx="coins"]')).toContainText('金币 ＋30');await expect(page).toHaveURL(/adventure\.html$/);
  const box=page.getByRole('region',{name:'待领取补给包'});await expect(box).toBeVisible();await expect(box).not.toContainText(/完美|50%/);
  await expect(page.locator('[data-adventure-fx="pack-found"]')).toBeVisible();expect((await saved(page)).supply.packs).toBe(0);await screenshot(page,'bonus',info);
  const before=await sounds(page);await loadedImages(page);await page.reload();await expect(page.locator('[data-adventure-fx]')).toHaveCount(0);expect(await sounds(page)).toEqual(before);
  await box.getByRole('button',{name:'领取1个补给包',exact:true}).click();await expect(page.locator('[data-adventure-fx="pack-claim"]')).toContainText('已领取');expect((await saved(page)).supply.packs).toBe(1);
});

test('终点通关呈现印章与5包奖励，返回或稍后开启均不重复',async({page},info)=>{
  const s=winning(fixture('final',true));await scene(page,s);await page.getByRole('button',{name:'结算节点并返回路线'}).click();
  await expect(page.locator('[data-adventure-fx="clear"]')).toContainText('补给包 ×5');
  // A late slider event must not overwrite the already-committed node settlement.
  await page.locator('[data-action="effects-volume"]').evaluate(el=>{el.value='1';el.dispatchEvent(new Event('input',{bubbles:true}));});
  expect((await saved(page)).adventure.status).toBe('won');await expect(page).toHaveURL(/adventure\.html$/);
  await expect(page.locator('.adv-ending.is-victory')).toBeVisible();await expect(page.locator('.adv-ending-seal')).toBeInViewport();await expect(page.locator('[data-adventure-fx="clear"]')).toBeVisible();expect((await saved(page)).supply.packs).toBe(5);
  expect((await sounds(page)).some(v=>v.duration===950)).toBe(true);await screenshot(page,'clear',info);
  await page.getByRole('button',{name:'稍后开启',exact:true}).click();await expect(page.locator('[data-adventure-fx="clear"]')).toHaveCount(0);expect((await saved(page)).supply.packs).toBe(5);
});

test('多卡接战先退场后补位，留场卡不重放入场反馈',async({page},info)=>{
  const s=fixture('battle',true);s.adventure.match=readyAdventurePair(s.adventure.match,{dispatch,aiAction});Object.assign(s.adventure.match,{phase:'battle-action'});
  s.adventure.match.battle.actor=0;s.adventure.match.battle.hp[1]=1;s.adventure.match.battle.shield[1]=0;await scene(page,s);
  await page.locator('[data-action="attack"]').first().click();await expect(page.locator('[data-adventure-fx="relay-out"]')).toContainText('对手退场');
  await expect(page.locator('.board')).toHaveCSS('overflow-x','clip');await page.waitForTimeout(480);
  expect((await saved(page)).adventure.match.status).toBe('active');await screenshot(page,'relay',info);
  await page.getByRole('button',{name:'继续并选择下一张出战卡',exact:true}).click();await expect(page.locator('[data-adventure-fx="relay-in"]')).toHaveText('◇对手接战');
  expect((await saved(page)).adventure.match.expedition.units[0].length).toBe(1);await noOverflow(page);
});

test('减少动态效果使用静态提示，静音保留恢复反馈',async({page})=>{
  const s=fixture();s.effectsEnabled=false;s.adventure.team[0].hp=20;s.adventure.team[0].rest=0;s.adventure.potions=1;
  await page.emulateMedia({reducedMotion:'reduce'});await setup(page,s);await page.getByRole('button',{name:'使用疗伤药',exact:true}).click();
  await expect(page.locator('[data-adventure-fx="heal"]')).toBeVisible();await expect(page.locator('[data-member-hp]').first()).toHaveText('50');
  expect(await sounds(page)).toEqual([]);expect(await page.evaluate(()=>window.adventureAnimations)).toEqual([]);await noOverflow(page);
});

test('领取保存失败时不播成功反馈，重试只领取并发声一次',async({page})=>{
  const s=fixture();s.adventure.node=s.adventure.map[0][0];s.adventure.bonusRewards=[{nodeId:'1-0',status:'pending'}];await setup(page,s);
  await page.evaluate(()=>{window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(this===localStorage)throw Error('quota');return window.originalSetItem.call(this,k,v);};});
  await page.getByRole('button',{name:'领取1个补给包',exact:true}).click();await expect(page.getByRole('button',{name:'重试保存',exact:true})).toBeVisible();expect(await sounds(page)).toEqual([]);await expect(page.locator('[data-adventure-fx]')).toHaveCount(0);
  await page.evaluate(()=>Storage.prototype.setItem=window.originalSetItem);await page.getByRole('button',{name:'重试保存',exact:true}).click();await expect(page.locator('[data-adventure-fx="pack-claim"]')).toBeVisible();expect((await saved(page)).supply.packs).toBe(1);expect((await sounds(page)).length).toBe(1);
});

test('冒险音效跟随现有音量与静音设置即时变化',async({page})=>{
  const s=fixture('battle',true);s.adventure.match=readyAdventurePair(s.adventure.match,{dispatch,aiAction});s.adventure.match.phase='battle-action';s.adventure.match.battle.actor=0;s.adventure.match.battle.hp[1]=1;s.adventure.match.battle.shield[1]=0;await scene(page,s);
  await openAudioMenu(page);await page.getByRole('slider',{name:'音效音量',exact:true}).fill('0');await page.locator('[data-action="attack"]').first().click();await expect(page.locator('[data-adventure-fx="relay-out"]')).toBeVisible();expect(await sounds(page)).toEqual([]);
  await openAudioMenu(page);await page.getByRole('slider',{name:'音效音量',exact:true}).fill('23');await page.getByRole('button',{name:'继续并选择下一张出战卡',exact:true}).click();await expect(page.locator('[data-adventure-fx="relay-in"]')).toBeVisible();expect((await sounds(page)).at(-1).volume).toBeCloseTo(.23,2);
});

test('选路已保存后切后台，结束过场直接进入实际节点且不留等待锁',async({page})=>{
  const s=fixture();Object.assign(s.adventure.map[0][2],{type:'event',event:'merchant'});await setup(page,s);
  await page.locator('.adv-node[data-id="1-2"]').click();
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
  await expect(page.getByRole('heading',{name:'偶遇行商',exact:true})).toBeVisible();
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});
  await page.getByRole('button',{name:'离开商人并继续路线',exact:true}).click();expect((await saved(page)).adventure.completed).toEqual(['1-2']);await noOverflow(page);
});
