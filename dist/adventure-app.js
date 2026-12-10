import {CARD,ELEMENTS} from './data.js';
import {loadSession,saveSession} from './storage.js';
import {cardInfo} from './card-view.js';
import {esc,btn} from './ui.js';
import {createAdventure,availableNodes,adventureHp,enterAdventureNode,takeAdventureReward,useAdventurePotion,abandonAdventure,awardAdventurePack,claimAdventureBonus,NODE_LABELS,REWARD_LABELS,teamRewardLabel,teamBonuses,takeAdventureCard,buyAdventureItem,leaveAdventureMerchant} from './adventure.js';
import {renderRoutePanel,highlightRoute,MAP_ROW_HEIGHT} from './adventure-map-view.js';
import {supplyPackCount} from './supply.js';
import {adventureFeedbackCues,createAdventureFeedback,consumeAdventureFeedback} from './adventure-feedback.js';
import {MECHANISMS,mechanismKey} from './adventure-upgrades.js';
import {skipAdventureReward} from './adventure.js';
import {siteLinks} from './site-links.js';

const app=document.querySelector('#app'),dialog=document.querySelector('#card-dialog'),confirm=document.querySelector('#confirm-dialog');
let {store,sessionUpdated}=loadSession(()=>localStorage),draft=[],pending=null,error='',element='全部',query='',previewNode=null,lastPosition=null,mapExpanded=false;
if(sessionUpdated&&!saveSession(()=>localStorage,store))error='进度更新尚未保存，请稍后重试。';
const journeyFeedback=createAdventureFeedback(app,()=>store);
let travelling=false;
const links=siteLinks(document.baseURI),homeURL=links.home,supplyURL=links.supply;
const run=()=>store.adventure;
const button=(label,action,attrs='',classes='')=>btn(label,action,classes,attrs);
const iconPaths={compass:'<circle cx="12" cy="12" r="9"/><path d="m16 8-2 6-6 2 2-6 6-2Z"/>',cards:'<rect x="7" y="4" width="12" height="16" rx="2"/><path d="M5 17H3V2h12v1m-3 6 2 3-2 3-2-3 2-3Z"/>',battle:'<path d="m5 3 15 15m-1-15L4 18M3 15l6 6m6-6 6 6M5 3l1 5 3-3-4-2Zm14 0-1 5-3-3 4-2Z"/>',point:'<path d="m12 2 10 10-10 10L2 12 10-10Z"/><path d="M8 12h.01M12 8h.01M12 16h.01M16 12h.01" stroke-width="3"/>',elite:'<path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1 3-6Z"/>',event:'<path d="M8 8a4 4 0 1 1 7 3c-2 1-3 2-3 4m0 4h.01"/><circle cx="12" cy="12" r="10"/>',rest:'<path d="M19 3c-1 8-1 12-7 14-3 1-6-1-6-4C5 7 12 7 19 3ZM4 21l9-10"/>',final:'<path d="M5 21V3m0 1c5-4 9 5 15 1v10c-6 4-10-5-15-1"/>',pack:'<path d="m3 7 9-4 9 4-9 4-9-4Zm0 0v11l9 4 9-4V7m-9 4v11m-5-17 10 4"/>',arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',check:'<path d="m5 12 4 4L19 6"/>',potion:'<path d="M9 3h6m-5 0v5L5 17a3 3 0 0 0 3 4h8a3 3 0 0 0 3-4l-5-9V3M7 15h10"/>',shield:'<path d="m12 2 8 4v6c0 5-5 8-8 10-3-2-8-5-8-10V6l8-4Z"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>'};
const icon=(name,cls='')=>`<svg class="adv-icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${iconPaths[name]??iconPaths.compass}</svg>`;
const typeIcon=type=>type==='merchant'?'pack':type==='heal'?'rest':type.startsWith('elite')?'elite':type;
const nodeDescription={battle:'敌方3张 · 最多出战2个单位',point:'5张出战 · 五小局','elite-battle':'敌方4张 · 最多出战3个单位','elite-point':'高阶阵容 · 额外强化',event:'进入后揭晓',heal:'受伤最重队员＋30HP',potion:'疗伤药＋1',merchant:'卡牌 · 疗伤药（回复最大HP的50%）· 小队强化',rest:'全队恢复满血',final:'敌方5张 · 通关奖励5包'};

function commit(candidate,enterScene=false){
  candidate=awardAdventurePack(candidate);
  if(!saveSession(()=>localStorage,candidate)){
    pending={candidate,enterScene};error='存档未能写入。当前结果已保留，请重试保存；保存成功后才揭晓并继续。';render();return false;
  }
  const effects=adventureFeedbackCues(store,candidate);
  store=candidate;pending=null;error='';
  const arrive=()=>{
    travelling=false;
    if(enterScene){window.location.href=links.encounter;return;}
    render();
    journeyFeedback.show(effects.filter(c=>!['route','event'].includes(c.kind)));
  };
  const route=effects.filter(c=>['route','event'].includes(c.kind));
  if(route.length){travelling=true;journeyFeedback.transition(route,arrive);}
  else arrive();
  return true;
}
function update(next){return commit({...store,adventure:next},next.status==='encounter');}
function zoom(id){
  const c=CARD[id];if(!c)return;
  dialog.innerHTML=`<h2 id="card-title">${c.name} · 完整卡面</h2>${button('关闭卡面','close-card')}<img src="/art/${encodeURIComponent(c.art)}" alt="${c.name}完整卡面">${cardInfo(c)}`;dialog.showModal();
}
function atlas(){return `<svg class="adv-atlas" viewBox="0 0 600 390" fill="none" aria-hidden="true"><defs><radialGradient id="atlas-sea"><stop stop-color="#437a6b" stop-opacity=".6"/><stop offset="1" stop-color="#153a35" stop-opacity="0"/></radialGradient></defs><ellipse cx="310" cy="210" rx="290" ry="190" fill="url(#atlas-sea)"/><g stroke="#80a493" stroke-opacity=".2"><ellipse cx="329" cy="205" rx="238" ry="151" transform="rotate(-14 329 205)"/><ellipse cx="329" cy="205" rx="205" ry="121" transform="rotate(-14 329 205)"/><path d="M20 279c70-44 120 17 196-24s142-3 202-65 122-31 177-49M8 303c87-38 132 12 217-18s150-9 214-65 112-20 156-40M45 98c95-22 105 41 184 9s138-26 204-2 107 7 154-4"/></g><g fill="#416756" stroke="#a69d6f" stroke-width="1.2"><path d="m120 266 22-24 33 7 13 21-17 24-31-4-20-24Z"/><path d="m238 173 12-31 28-17 29 10 12 34-12 30-36 10-33-14v-22Z"/><path d="m376 103 22-26 31 6 16 30-8 20-31 8-30-16v-22Z"/><path d="m451 252 16-27 31-3 29 16 1 29-26 19-33-10-18-24Z"/></g><g stroke="#c1bc88" stroke-opacity=".4"><path d="m133 268 15-12 19 4 6 14-15 8-16-5-9-9Zm117-91 11-26 19-9 17 10 8 20-12 17-20 7-23-8v-11Zm138-67 16-18 19 4 10 18-8 12-21 3-16-19Zm76 142 12-15 19-3 18 13-4 17-18 8-20-9-7-11Z"/></g><path class="adv-atlas-route" d="M154 267c66 3 61-98 123-96s62-65 130-60 19 144 83 142" stroke="#e0bf7a" stroke-width="2" stroke-dasharray="5 8"/><g fill="#173c35" stroke="#edd59a" stroke-width="2"><circle cx="154" cy="267" r="7"/><circle cx="277" cy="171" r="7"/><circle cx="407" cy="111" r="9"/><circle cx="490" cy="253" r="7"/></g><g transform="translate(500 65)" stroke="#d7b677"><circle r="27" stroke-opacity=".4"/><path d="M0-34V34M-34 0h68" stroke-opacity=".3"/><path d="m0-21 6 21-6 21-6-21 6-21Z" fill="#c6aa70"/><path d="m-19 0 19-5 19 5-19 5-19-5Z" fill="#20483f"/></g><text x="500" y="23" fill="#bfae7c" text-anchor="middle" font-size="10" letter-spacing="3">N</text><text x="58" y="360" fill="#8cac9b" font-size="10" letter-spacing="4">THE TIDEBORNE ARCHIPELAGO</text></svg>`;}
function header(){return `<header class="topbar"><a class="brand" href="${homeURL}"><span class="crest" aria-hidden="true">✦</span><span><strong>衡潮群岛</strong><small>THE TIDEBORNE ARCHIPELAGO</small></span></a><nav class="nav" aria-label="主导航"><a href="${homeURL}">对局大厅</a><a href="${links.adventure}" class="active" aria-current="page">冒险模式</a><a href="${links.codex}">异兽图鉴</a><a href="${links.collection}">我的收藏</a>${['won','lost'].includes(run()?.status)?`<a href="${links.supply}">谱印补给</a>`:''}<a href="${links.adventure}#adventure-rules" data-action="open-rules">规则</a></nav></header>`;}
function hero(r){
  const active=r&&!['won','lost'].includes(r.status),state=!r?'整装待发':r.status==='won'?'远征告捷':r.status==='lost'?'航程留记':'远征进行中';
  return `<section class="adv-hero ${active?'is-underway':''}" aria-labelledby="adventure-title"><div class="adv-hero-inner"><div class="adv-hero-copy"><div class="adv-kicker"><span></span> ISLAND EXPEDITION · 群岛远征</div><div class="adv-hero-title"><h1 id="adventure-title">群岛冒险</h1><span class="adv-state">${state}</span></div><p class="adv-hero-lead">带上你的谱印，去潮雾深处。</p><div class="adv-hero-actions"><a class="btn adv-primary" href="${links.adventure}#${r?'adventure-journey':'adventure-preparation'}">${icon('compass')}${!r?'组建冒险小队':r.status==='map'?'查看当前路线':r.status==='won'?'查看远征收获':'查看冒险进度'}${icon('arrow')}</a><a class="adv-text-link" href="${links.adventure}#adventure-rules">了解冒险规则 ${icon('arrow')}</a></div></div><div class="adv-hero-art">${atlas()}<div class="adv-atlas-caption"><span>远航手记 / 01</span><strong>循潮而行 · 与异兽同行</strong></div></div><div class="adv-hero-seal">${icon('compass')}<span>十二层航途<br><b>一支小队的远征</b></span></div></div></section>`;
}
function packBar(){const r=run();if(!r)return '';if(!['won','lost'].includes(r.status))return `<div class="adv-pack-bar">${button('放弃本次冒险','abandon','','ghost small')}</div>`;return `<div class="adv-pack-bar"><div class="adv-pack-label">${icon('pack')}<span>补给包余额 <b data-pack-balance>${supplyPackCount(store)}</b> 个</span></div><div class="adv-pack-actions"><a class="btn adv-pack-open" href="${supplyURL}">前往谱印补给</a>${run()&&!['won','lost'].includes(run().status)?button('放弃本次冒险','abandon','','ghost small'):''}</div></div>`;}
function cardGrid(cards,selected=[],limit=0,mode='team'){
  const shared=run()?.version>=2?teamBonuses(run()):{damage:[0,0],shield:0,pointHp:0};
  return `<div class="adv-grid ${mode==='prepare'?'adv-selection-grid':'adv-roster-grid'}">${cards.map(c=>{
    const def=CARD[c.cardId],hp=mode==='prepare'?def.hp:adventureHp(c),picked=selected.includes(c.id),full=selected.length>=limit,ratio=Math.max(0,hp/def.hp*100);
    return `<article class="adv-member ${picked?'is-selected':''} ${hp===0?'is-exhausted':''}" data-element="${def.element}" data-member-id="${esc(c.id)}"><div class="adv-member-top"><span class="adv-element" data-element="${def.element}">${def.element}</span><span>${def.tier}</span>${picked?`<b class="adv-selected-mark">${icon('check')}已选 ${selected.indexOf(c.id)+1}</b>`:''}</div><button class="adv-card-art" data-action="zoom" data-card="${def.id}" aria-label="放大${def.name}完整卡面"><img src="/art/${encodeURIComponent(def.art)}" alt="${def.name}谱印卡面" loading="${mode==='prepare'?'lazy':'eager'}"></button><div class="adv-member-body"><h3>${def.name}</h3><p class="adv-member-health"><span>HP</span><b><span data-member-hp>${hp}</span><small> / ${def.hp}</small></b>${mode!=='prepare'&&hp===0?'<span class="adv-health-status">等待恢复</span>':''}</p><div class="adv-health-track"><i style="width:${ratio}%"></i></div>${mode==='prepare'?`<p class="adv-card-facts">身高 ${def.height}m <span>体重 ${def.weight}kg</span></p>`:`<p class="adv-rest-count">${icon('rest')}休息 ${c.rest}/2</p>${c.damage?.some(v=>v)||c.shield||c.pointHp?`<div class="adv-buffs"><span>技能 ${[0,1].map(i=>(c.damage?.[i]??0)+shared.damage[i]).join('/')}</span><span>护盾 ${(c.shield??0)+shared.shield}</span><span>拼点HP＋${(c.pointHp??0)+shared.pointHp}</span></div>`:''}`}${limit?`<button class="adv-pick" data-action="pick" data-id="${esc(c.id)}" aria-label="选择 ${def.name}" aria-pressed="${picked}" ${!picked&&full?'disabled':''}>${picked?`${icon('check')}已编入小队`:full?'小队已满':'编入冒险小队'}</button>`:''}${mode==='team'&&run()?.status==='map'&&run().potions>0&&hp<def.hp?button(`${icon('potion')}使用疗伤药`,'potion',`data-id="${esc(c.id)}"`,'adv-potion-button'):''}</div></article>`;
  }).join('')}</div>`;
}
function selectedTeam(){
  const cards=draft.map(id=>store.players[0].cards.find(c=>c.id===id)).filter(Boolean),elements=new Set(cards.map(c=>CARD[c.cardId].element));
  return `<aside class="adv-embark-panel" aria-label="启程小队"><div class="adv-section-label">YOUR EXPEDITION TEAM</div><h3>同行的六张谱印 <span>${draft.length}/6</span></h3><div class="adv-team-slots">${Array.from({length:6},(_,i)=>{const c=cards[i],def=c&&CARD[c.cardId];return c?`<button class="adv-team-slot occupied" data-action="pick" data-id="${esc(c.id)}" aria-label="移除 ${def.name}"><img src="/art/${encodeURIComponent(def.art)}" alt="${def.name}"><span>${def.name}</span><i>${icon('close')}</i></button>`:`<div class="adv-team-slot empty"><b>0${i+1}</b><span>待选谱印</span></div>`;}).join('')}</div><div class="adv-team-coverage"><span>属性覆盖 <b>${elements.size}/5</b></span><span>${Array.from(ELEMENTS).map(e=>`<i class="${elements.has(e)?'present':''}" data-element="${e}">${e}</i>`).join('')}</span></div><div class="adv-embark-action"><div role="status">已选 <b>${draft.length}/6</b> <span>${draft.length===6?'小队就绪，可以启程':'再选择'+(6-draft.length)+'张谱印'}</span></div>${button(`${icon('compass')}开始冒险`,'begin',draft.length!==6||store.match?.status==='active'?'disabled':'','adv-primary')}${draft.length?button('清空已选','clear-draft','','ghost small'):''}</div></aside>`;
}
function preparation(){
  const cards=store.players[0].cards.filter(c=>(element==='全部'||CARD[c.cardId].element===element)&&CARD[c.cardId].name.includes(query.trim()));
  return `<section id="adventure-preparation" class="adv-preparation"><div class="adv-section-heading"><div><span class="adv-section-label">01 / PREPARE TO DEPART</span><h2>选择6张谱印出发</h2></div><span class="adv-muted">收藏 ${store.players[0].cards.length} 张</span></div>${store.match?.status==='active'?'<p class="adv-warning" role="alert">请先结束大厅中的当前对局，再开始冒险。</p>':''}${store.players[0].cards.length<6?'<p class="adv-warning" role="status">当前收藏不足6张，请先返回大厅，通过谱印补给扩展收藏。</p>':''}<div class="adv-prepare-layout"><div class="adv-card-library"><div class="adv-library-tools"><div class="adv-filter" role="group" aria-label="按属性筛选冒险卡牌">${['全部',...ELEMENTS].map(e=>`<button data-action="filter-element" data-element="${e}" aria-pressed="${element===e}">${e}</button>`).join('')}</div><label class="adv-search"><span class="sr-only">搜索冒险卡牌</span><input type="search" id="adventure-search" placeholder="搜索异兽名称" value="${esc(query)}" aria-label="搜索冒险卡牌"></label></div><div class="adv-library-count" role="status">${element==='全部'?'全部谱印':element+'属性谱印'} · ${cards.length}张 <span>点击卡面可查看完整谱印</span></div>${cards.length?cardGrid(cards,draft,6,'prepare'):`<div class="adv-empty">${icon('cards')}<h3>没有找到对应的谱印</h3><p>试试其他名称或属性。</p>${button('查看全部谱印','clear-filter','','ghost')}</div>`}</div>${selectedTeam()}</div></section>`;
}
function journeyStatus(r){
  const visited=r.map.flat().filter(n=>r.completed.includes(n.id)),elites=visited.filter(n=>n.type.startsWith('elite')).length,points=visited.filter(n=>n.type.includes('point')&&!n.fromEvent).length;
  return `<section class="adv-journey-status" aria-label="本次冒险进度"><div class="adv-journey-main"><span class="adv-section-label">EXPEDITION JOURNAL</span><strong>${r.floor===0?'航途即将开始':`已完成 ${r.floor} / 12 层`}</strong><div class="adv-journey-progress" role="progressbar" aria-label="已完成路线层数" aria-valuemin="0" aria-valuemax="12" aria-valuenow="${r.floor}"><i style="width:${r.floor/12*100}%"></i></div></div><div class="adv-journey-number">${icon('cards')}<b>${r.team.length}<small>小队谱印</small></b></div><div class="adv-journey-number">${icon('elite')}<b>${elites}<small>已遇精英</small></b></div><div class="adv-journey-number">${icon('point')}<b>${points}<small>已遇路线拼点</small></b></div></section>`;
}
function mapView(r){
  const available=availableNodes(r);if(!available.some(n=>n.id===previewNode))previewNode=available[0]?.id??null;
  return `${journeyStatus(r)}${r.lastEvent?`<p class="adv-warning" role="status">${esc(r.lastEvent.text)}</p>`:''}<div class="adv-layout">${renderRoutePanel(r,{previewId:previewNode,expanded:mapExpanded,icon,button,nodeDescription})}<aside class="adv-team-panel"><div class="adv-section-heading"><div><span class="adv-section-label">YOUR COMPANIONS</span><h2>冒险小队 · ${r.team.length}张</h2></div></div>${r.team.length<5?'<p class="adv-warning">小队不足5张，进入拼点将失败。</p>':''}<div class="adv-supplies"><span>${icon('potion')}疗伤药 <b data-potion-count>${r.potions}</b>瓶</span></div>${cardGrid(r.team)}${history(r)}</aside></div>`;
}
function history(r){return `<details class="adv-log"><summary>${icon('compass')}查看冒险记录（${r.history.length}）</summary><ol>${r.history.length?r.history.map(t=>`<li>${esc(t)}</li>`).join(''):'<li>从第一条路线开始，留下本次远征的足迹。</li>'}</ol></details>`;}
function upgradeCard(kind,{index=0,shopItem=null}={}){
  const mechanism=MECHANISMS[mechanismKey(kind)],title=mechanism?.name??teamRewardLabel(kind),closed=shopItem?.closed,price=shopItem?Math.max(0,shopItem.price-(run().mechanisms.includes('voucher')?10:0)):0;
  return `<article class="adv-reward-card adv-upgrade-card ${closed?'is-closed':''}" data-upgrade="${kind}" ${shopItem?`data-shop-item="${shopItem.id}"`:''}><div class="adv-reward-index">${mechanism?'机制强化':'冒险馈赠'} / 0${index+1}</div><span class="adv-reward-icon">${icon(mechanism?'compass':kind==='potion'?'potion':'shield')}</span><small>${mechanism?.mode??(kind==='potion'?'冒险物资':'全小队')}</small><h3>${esc(title)}</h3><p>${esc(mechanism?.text??REWARD_LABELS[kind]??title)}</p>${shopItem?`<p class="adv-price"><b>${price}</b> 金币${price<shopItem.price?'（折价券）':''}</p>${button(shopItem.sold?'已购得':closed?'未选择':run().gold<price?'金币不足':'购买此强化','buy-item',`data-id="${shopItem.id}" ${shopItem.sold||closed||run().gold<price?'disabled':''}`,'adv-primary')}`:button('领取此奖励','reward',`data-kind="${kind}"`,'adv-primary')}</article>`;
}
function rewardsView(r){return `<section class="adv-reward-heading"><span class="adv-section-label">CHOOSE YOUR EXPEDITION</span><h2>${r.status==='opening'?'启程强化 · 三选一':'挑战成功 · 奖励三选一'}</h2>${r.status==='reward'&&r.lastSettlement?.bonusGold?`<p>强化额外获得${r.lastSettlement.bonusGold}金币</p>`:''}</section><div class="adv-rewards" aria-label="强化三选一">${r.offers.map((kind,i)=>upgradeCard(kind,{index:i})).join('')}</div>${r.status==='reward'?button('放弃本次奖励','skip-reward','','ghost small'):''}`;}
function endedView(r){return `<section class="adv-ending ${r.status==='won'?'is-victory':''}"><div class="adv-ending-seal">${icon(r.status==='won'?'final':'compass')}</div><span class="adv-section-label">${r.status==='won'?'EXPEDITION COMPLETE':'UNTIL THE NEXT TIDE'}</span><h2>${r.status==='won'?'冒险通关':'冒险结束'}</h2>${r.status==='lost'?`<p>${esc(r.reason)}</p>`:''}<div class="adv-ending-stats"><span><b>${r.floor}</b>走过层数</span><span><b>${r.team.length}</b>归来队员</span><span><b>${r.status==='won'?5:0}</b>通关补给包</span></div>${r.status==='won'?`<p class="adv-earned">通关奖励：5个补给包已入账。</p><div class="adv-clear-actions"><a class="btn adv-primary" href="${supplyURL}">${icon('pack')}立即开启</a>${r.packDeferred?'<p role="status">补给包已保留。</p>':button('稍后开启','defer-pack','','ghost')}</div>`:''}<p class="adv-muted">本次冒险物资不带出。</p>${button(`${icon('compass')}重新选择队伍`,'new','','adv-primary')}</section>${history(r)}`;}
function walletView(r){
  const b=teamBonuses(r);
  return `<details class="adv-owned-upgrades"><summary>小队机制 · ${r.mechanisms.length}项</summary><div>${r.mechanisms.map(key=>`<p><b>${MECHANISMS[key].name}</b> · ${MECHANISMS[key].text}</p>`).join('')||'<p>尚未选择机制强化</p>'}</div></details><section class="adv-economy" aria-label="冒险金币与小队强化"><span>冒险金币 <b data-adventure-gold>${r.gold??0}</b><small>累计 ${r.goldEarned??0}</small></span><span>小队容量 <b>${r.team.length} / 8</b></span><span>全队技能强化 <b>＋${b.damage.join(' / ＋')}</b></span><span>护盾 / 拼点HP <b>＋${b.shield} / ＋${b.pointHp}</b></span></section>`;
}
function replacePicker(r,prefix,id){
  return r.team.length>=8?`<label class="adv-replace-picker">冒险小队已满（8／8），选择替换队员<select id="${prefix}-${esc(id)}"><option value="">请选择，取消则保留原小队</option>${r.team.map(c=>`<option value="${esc(c.id)}">${CARD[c.cardId].name} · HP ${adventureHp(c)}/${CARD[c.cardId].hp} · 休息${c.rest}/2</option>`).join('')}</select></label>`:'';
}
function newCardPreview(c){
  const def=CARD[c.cardId];return `<button class="adv-shop-art" data-action="zoom" data-card="${def.id}" aria-label="放大${def.name}完整卡面"><img src="/art/${encodeURIComponent(def.art)}" alt="${def.name}卡面"></button><h3>${def.name}</h3><p>${def.element} · ${def.tier} · 基础HP ${def.hp}</p>`;
}
function lootView(r){
  return `<section class="adv-panel"><span class="adv-section-label">COMPANIONS FOR THE JOURNEY</span><h2>${r.lootKind==='choice'?'从击败的敌卡中选择1张':'整理本场赢得的新卡'}</h2>${r.lastSettlement?`<p class="adv-settlement" role="status">本节点获得 ${r.lastSettlement.earnedGold} 金币。</p>`:''}<div class="adv-market-grid">${r.pendingCards.map(c=>`<article class="adv-market-card">${newCardPreview(c)}${replacePicker(r,'loot-replace',c.id)}${button(r.team.length>=8?'替换并领取新卡':'领取此卡','claim-card',`data-id="${esc(c.id)}"`,'adv-primary')}${r.lootKind==='all'?button('放弃这张新卡','skip-card',`data-id="${esc(c.id)}"`,'ghost'):''}</article>`).join('')}</div>${r.lootKind==='choice'?button('放弃本次赢卡','skip-card',`data-id="${esc(r.pendingCards[0].id)}"`,'ghost'):''}</section>`;
}
function merchantView(r){
  return `<section class="adv-panel"><span class="adv-section-label">TRADER ON THE TIDE</span><h2>${r.node.fromEvent?'偶遇行商':'路线商人'}</h2><div class="adv-market-grid">${r.shop.filter(item=>item.type!=='upgrade').map(item=>{
    const price=Math.max(0,item.price-(r.mechanisms.includes('voucher')?10:0)),disabled=item.sold||r.gold<price,label=item.type==='card'?CARD[item.cardId].name:'疗伤药';
    const potionText=r.mechanisms.includes('kit')?'主目标60%最大HP，另治最低比例伤员30%最大HP':'恢复目标最大HP的40%';
    return `<article class="adv-market-card ${item.sold?'is-sold':''}" data-shop-item="${item.id}">${item.type==='card'?newCardPreview(item):`<span class="adv-market-icon">${icon('potion')}</span><h3>${label}</h3><p>${potionText}</p>`}<p class="adv-price"><b>${price}</b> 金币${r.mechanisms.includes('voucher')?'（凭券价）':''}${item.sold?' · 已售出':''}</p>${item.type==='card'&&!item.sold?replacePicker(r,'shop-replace',item.id):''}${button(item.sold?'已售出':r.gold<price?'金币不足':'购买 '+label,'buy-item',`data-id="${item.id}" ${disabled?'disabled':''}`,'adv-primary')}</article>`;
  }).join('')}</div><h3>小队强化 · 本店三选一</h3><div class="adv-rewards" aria-label="商人强化三选一">${r.shop.filter(i=>i.type==='upgrade').map((item,i)=>upgradeCard(item.kind,{index:i,shopItem:item})).join('')}</div><div class="adv-market-exit">${button('离开商人并继续路线','leave-merchant','','adv-primary')}<p>离开后不可返回</p></div></section>${history(r)}`;
}
function bonusView(r){return (r?.bonusRewards??[]).filter(b=>b.status==='pending').map(b=>`<section class="adv-story-card" data-bonus-node="${b.nodeId}" role="region" aria-label="待领取补给包"><div class="adv-story-symbol">${icon('pack')}</div><h2>发现补给包</h2><p>补给包 ×1，待领取</p>${button('领取1个补给包','claim-bonus',`data-id="${b.nodeId}"`,'adv-primary')}</section>`).join('');}
function content(){
  const r=run();if(!r)return preparation();
  if(r.status==='map')return mapView(r);
  if(r.status==='encounter')return `${journeyStatus(r)}<section class="adv-story-card adv-resume"><div class="adv-story-symbol">${icon(typeIcon(r.node.type))}</div><span class="adv-section-label">第${r.node.floor}层 · ${NODE_LABELS[r.node.type]}</span><h2>${r.match.status==='finished'?'挑战已结束':'继续挑战'}</h2><a class="btn adv-primary" href="${links.encounter}">${icon('compass')}继续节点挑战${icon('arrow')}</a></section>`;

  if(r.status==='opening'||r.status==='reward')return rewardsView(r);
  if(r.status==='loot')return lootView(r);
  if(r.status==='merchant')return merchantView(r);
  return endedView(r);
}
function rules(){return `<details class="adv-rules" id="adventure-rules"><summary>${icon('compass')}<span>冒险规则<small>按需查看</small></span><span class="adv-rules-plus">＋</span></summary><div class="adv-rule-grid"><section><b>01</b><h3>小队与胜负</h3><p>6张起步、小队最多8张；满员可替换或拒收。普通／精英／终点最多投入2／3／5个单位，对手3／4／6张且顺序公开固定。普通／精英失利只移除本次小队实际输掉的卡；小队不足5张时再遇拼点才失败。途中卡不带出，通关获得5包，每包一次现有抽取。</p></section><section><b>02</b><h3>伤势与休息</h3><p>节点结束后临时状态清空，伤势保留。每张卡连续两次不参与战斗，第三次可满血出场；参加拼点也算休息。双生和进化只检查本次小队，关联伤势不会因转换清空。</p></section><section><b>03</b><h3>十二层路线</h3><p>只沿线逐层前进，精英与拼点不设总次数上限，同类挑战最多连续3次，挑战、拼点与补给分支各有取舍。中途恢复不保证每条路线可达，第11层固定全队恢复，第12层为终点挑战。</p></section><section><b>04</b><h3>挑战强度</h3><p>AI高难度；克制使技能直接伤害×1.5。精英战斗护盾10；精英拼点最大HP比较值＋20。终点为6张高阶卡接战。每实际击败／赢取一张卡获得10金币，NPC撤退不计金币及赢卡；商人出售卡牌、药水与小队强化。数值为可调试玩参数。</p></section></div></details>`;}
function render(){
  journeyFeedback.clear();
  const oldScroll=document.querySelector('.adv-map-scroll')?.scrollTop??0,r=run(),moved=r?.position!==lastPosition;
  document.body.dataset.stage=r?.status??'prepare';
  app.innerHTML=`${header()}${hero(r)}<main class="adv-wrap">${packBar()}${r?.version>=2?walletView(r):''}${error?`<div class="adv-error" role="alert">${esc(error)}${pending?button('重试保存','retry'):''}</div>`:''}<div id="adventure-journey">${pending?'<section class="adv-panel">当前操作正在等待保存，已暂停后续处理。</section>':bonusView(r)+content()}</div>${rules()}<footer class="adv-footer"><span>衡潮群岛 · 异兽谱印</span><span>每一条路线，都是新的相逢。</span></footer></main>`;
  const viewport=document.querySelector('.adv-map-scroll');if(viewport)viewport.scrollTop=moved?Math.max(0,(r.floor-2)*MAP_ROW_HEIGHT):oldScroll;
  lastPosition=r?.position??null;
  document.querySelector('[aria-label="待领取补给包"]')?.scrollIntoView({block:'center'});
}
function ask(){confirm.innerHTML=`<h2 id="confirm-title">放弃本次冒险？</h2><p>本次冒险结束，不领取通关包；原收藏不受影响。</p><div class="adv-dialog-actions">${button('取消','cancel-confirm','','ghost')}${button('确认','confirm')}</div>`;confirm.showModal();}
document.addEventListener('click',event=>{
  const control=event.target.closest('[data-action]');if(!control||control.disabled)return;
  if(travelling)return;
  const a=control.dataset.action,r=run();if(store.effectsEnabled)journeyFeedback.unlock();
  try{
    if(a==='retry'){if(pending)commit(pending.candidate,pending.enterScene);return;}
    if(pending)return;
    if(a==='close-card'){dialog.close();return;}if(a==='zoom'){zoom(control.dataset.card);return;}
    if(a==='open-rules'){document.querySelector('#adventure-rules').open=true;return;}
    if(a==='cancel-confirm'){confirm.close();return;}
    if(a==='abandon'){ask();return;}
    if(a==='confirm'){confirm.close();update(abandonAdventure(r));return;}
    if(a==='filter-element'){element=control.dataset.element;render();document.querySelector(`[data-action="filter-element"][data-element="${element}"]`)?.focus({preventScroll:true});return;}
    if(a==='clear-filter'){element='全部';query='';render();return;}
    if(a==='clear-draft'){draft=[];render();return;}
    if(a==='pick'){
      const id=control.dataset.id,label=control.getAttribute('aria-label');
      if(draft.includes(id))draft=draft.filter(v=>v!==id);else if(draft.length<6)draft.push(id);
      render();
      const choices=[...document.querySelectorAll('[data-action="pick"]')].filter(node=>node.dataset.id===id);
      (choices.find(node=>node.getAttribute('aria-label')===label)??choices[0]??document.querySelector('#adventure-search'))?.focus({preventScroll:true});return;
    }
    if(a==='begin'){if(store.match?.status==='active')throw new Error('请先结束普通对局');const next=createAdventure(store.players[0].cards,draft);if(update(next)){draft=[];document.querySelector('#adventure-journey')?.scrollIntoView({block:'start'});}return;}
    if(a==='node'){draft=[];previewNode=null;update(enterAdventureNode(r,control.dataset.id??control.dataset.target));return;}
    if(a==='route-preview'){previewNode=control.dataset.previewId;highlightRoute(document,r,previewNode,{icon,button,nodeDescription});return;}
    if(a==='toggle-map'){mapExpanded=!mapExpanded;render();document.querySelector('[data-action="toggle-map"]')?.focus({preventScroll:true});if(!mapExpanded)document.querySelector('.adv-map-scroll').scrollTop=Math.max(0,(r.floor-1)*MAP_ROW_HEIGHT);return;}
    if(a==='locate-route'){const behavior=matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth';if(mapExpanded)document.querySelector('.adv-node.available,.adv-node.current')?.scrollIntoView({block:'center',behavior});else document.querySelector('.adv-map-scroll')?.scrollTo({top:Math.max(0,(r.floor-1)*MAP_ROW_HEIGHT),behavior});return;}
    if(a==='claim-card'||a==='skip-card'){update(takeAdventureCard(r,control.dataset.id,{replaceId:document.querySelector(`#loot-replace-${control.dataset.id}`)?.value||null,skip:a==='skip-card'}));return;}
    if(a==='buy-item'){update(buyAdventureItem(r,control.dataset.id,document.querySelector(`#shop-replace-${control.dataset.id}`)?.value||null));return;}
    if(a==='leave-merchant'){update(leaveAdventureMerchant(r));return;}
    if(a==='claim-bonus'){commit(claimAdventureBonus(store,control.dataset.id));return;}
    if(a==='skip-reward'){update(skipAdventureReward(r));return;}
    if(a==='reward'){const kind=control.dataset.kind;update(takeAdventureReward(r,kind));document.querySelector('#adventure-journey')?.scrollIntoView({block:'start'});return;}
    if(a==='potion'){update(useAdventurePotion(r,control.dataset.id));return;}
    if(a==='new'){if(r.bonusRewards?.some(b=>b.status==='pending'))throw new Error('请先领取待领取的补给包。');draft=[];element='全部';query='';commit({...store,adventure:null});document.querySelector('#adventure-preparation')?.scrollIntoView({block:'start'});return;}
    if(a==='defer-pack'&&r?.status==='won'){const next=structuredClone(r);next.packDeferred=true;update(next);return;}
  }catch(e){error=e.message;render();}
});
document.addEventListener('input',event=>{if(event.target.id!=='adventure-search')return;query=event.target.value;const position=event.target.selectionStart;render();const input=document.querySelector('#adventure-search');input?.focus({preventScroll:true});input?.setSelectionRange(position,position);});
function previewRoute(event){if(travelling)return;const node=event.target.closest?.('.adv-node');if(!node||!run()||node.dataset.id===previewNode)return;previewNode=node.dataset.id;highlightRoute(document,run(),previewNode,{icon,button,nodeDescription});}
document.addEventListener('mouseover',previewRoute);document.addEventListener('focusin',previewRoute);
document.addEventListener('visibilitychange',()=>{if(document.hidden)journeyFeedback.hide();});
render();
journeyFeedback.show(consumeAdventureFeedback(store),{sound:false});
