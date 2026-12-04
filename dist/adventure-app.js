import {CARD,ELEMENTS} from './data.js';
import {loadSession,saveSession} from './storage.js';
import {createFeedbackPlayer} from './feedback.js';
import {cardInfo} from './card-view.js';
import {esc,btn} from './ui.js';
import {createAdventure,availableNodes,adventureHp,enterAdventureNode,resolveAdventureEvent,takeAdventureReward,useAdventurePotion,abandonAdventure,awardAdventurePack,NODE_LABELS,REWARD_LABELS} from './adventure.js';
import {supplyPackCount} from './supply.js';

const app=document.querySelector('#app'),dialog=document.querySelector('#card-dialog'),confirm=document.querySelector('#confirm-dialog');
let {store}=loadSession(()=>localStorage),draft=[],pending=null,error='',element='全部',query='',previewNode=null,lastPosition=null;
const feedback=createFeedbackPlayer(app);feedback.setVolume(store.effectsVolume);
const homeURL=new URL('../',import.meta.url).href;
const supplyURL=new URL('../#supply',import.meta.url).href;
const run=()=>store.adventure;
const button=(label,action,attrs='',classes='')=>btn(label,action,classes,attrs);
const iconPaths={compass:'<circle cx="12" cy="12" r="9"/><path d="m16 8-2 6-6 2 2-6 6-2Z"/>',cards:'<rect x="7" y="4" width="12" height="16" rx="2"/><path d="M5 17H3V2h12v1m-3 6 2 3-2 3-2-3 2-3Z"/>',battle:'<path d="m5 3 15 15m-1-15L4 18M3 15l6 6m6-6 6 6M5 3l1 5 3-3-4-2Zm14 0-1 5-3-3 4-2Z"/>',point:'<path d="m12 2 10 10-10 10L2 12 10-10Z"/><path d="M8 12h.01M12 8h.01M12 16h.01M16 12h.01" stroke-width="3"/>',elite:'<path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1 3-6Z"/>',event:'<path d="M8 8a4 4 0 1 1 7 3c-2 1-3 2-3 4m0 4h.01"/><circle cx="12" cy="12" r="10"/>',rest:'<path d="M19 3c-1 8-1 12-7 14-3 1-6-1-6-4C5 7 12 7 19 3ZM4 21l9-10"/>',final:'<path d="M5 21V3m0 1c5-4 9 5 15 1v10c-6 4-10-5-15-1"/>',pack:'<path d="m3 7 9-4 9 4-9 4-9-4Zm0 0v11l9 4 9-4V7m-9 4v11m-5-17 10 4"/>',arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',check:'<path d="m5 12 4 4L19 6"/>',potion:'<path d="M9 3h6m-5 0v5L5 17a3 3 0 0 0 3 4h8a3 3 0 0 0 3-4l-5-9V3M7 15h10"/>',shield:'<path d="m12 2 8 4v6c0 5-5 8-8 10-3-2-8-5-8-10V6l8-4Z"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>'};
const icon=(name,cls='')=>`<svg class="adv-icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${iconPaths[name]??iconPaths.compass}</svg>`;
const typeIcon=type=>type.startsWith('elite')?'elite':type;
const nodeDescription={battle:'与中、高阶异兽展开单卡对决，争取新队员与局内强化。',point:'选五张谱印完成五小局拼点，利用各自的强项争胜。','elite-battle':'高阶对手带有额外战斗强化，胜利可选择全队遗物。','elite-point':'高阶阵容带有拼点比较强化，胜利可选择全队遗物。',event:'潮雾遮住了前方。可能遇见新队员、疗愈，也可能触发战斗或拼点。',rest:'仍在小队中的全部谱印恢复满血，已失去的队员不会补回。',final:'赢得终点挑战，完成本次冒险并获得1个补给包。'};

function commit(candidate,cues=[],enterScene=false){
  candidate=awardAdventurePack(candidate);
  if(!saveSession(()=>localStorage,candidate)){
    pending={candidate,cues,enterScene};error='存档未能写入。当前结果已保留，请重试保存；保存成功后才揭晓并继续。';render();return false;
  }
  store=candidate;pending=null;error='';render();feedback.show(cues,()=>store.effectsEnabled);
  if(enterScene)window.location.href='adventure-encounter.html';return true;
}
function update(next,cues=[]){return commit({...store,adventure:next},cues,next.status==='encounter');}
function zoom(id){
  const c=CARD[id];if(!c)return;
  dialog.innerHTML=`<h2 id="card-title">${c.name} · 完整卡面</h2>${button('关闭卡面','close-card')}<img src="/art/${encodeURIComponent(c.art)}" alt="${c.name}完整卡面">${cardInfo(c)}`;dialog.showModal();
}
function atlas(){return `<svg class="adv-atlas" viewBox="0 0 600 390" fill="none" aria-hidden="true"><defs><radialGradient id="atlas-sea"><stop stop-color="#437a6b" stop-opacity=".6"/><stop offset="1" stop-color="#153a35" stop-opacity="0"/></radialGradient></defs><ellipse cx="310" cy="210" rx="290" ry="190" fill="url(#atlas-sea)"/><g stroke="#80a493" stroke-opacity=".2"><ellipse cx="329" cy="205" rx="238" ry="151" transform="rotate(-14 329 205)"/><ellipse cx="329" cy="205" rx="205" ry="121" transform="rotate(-14 329 205)"/><path d="M20 279c70-44 120 17 196-24s142-3 202-65 122-31 177-49M8 303c87-38 132 12 217-18s150-9 214-65 112-20 156-40M45 98c95-22 105 41 184 9s138-26 204-2 107 7 154-4"/></g><g fill="#416756" stroke="#a69d6f" stroke-width="1.2"><path d="m120 266 22-24 33 7 13 21-17 24-31-4-20-24Z"/><path d="m238 173 12-31 28-17 29 10 12 34-12 30-36 10-33-14v-22Z"/><path d="m376 103 22-26 31 6 16 30-8 20-31 8-30-16v-22Z"/><path d="m451 252 16-27 31-3 29 16 1 29-26 19-33-10-18-24Z"/></g><g stroke="#c1bc88" stroke-opacity=".4"><path d="m133 268 15-12 19 4 6 14-15 8-16-5-9-9Zm117-91 11-26 19-9 17 10 8 20-12 17-20 7-23-8v-11Zm138-67 16-18 19 4 10 18-8 12-21 3-16-19Zm76 142 12-15 19-3 18 13-4 17-18 8-20-9-7-11Z"/></g><path class="adv-atlas-route" d="M154 267c66 3 61-98 123-96s62-65 130-60 19 144 83 142" stroke="#e0bf7a" stroke-width="2" stroke-dasharray="5 8"/><g fill="#173c35" stroke="#edd59a" stroke-width="2"><circle cx="154" cy="267" r="7"/><circle cx="277" cy="171" r="7"/><circle cx="407" cy="111" r="9"/><circle cx="490" cy="253" r="7"/></g><g transform="translate(500 65)" stroke="#d7b677"><circle r="27" stroke-opacity=".4"/><path d="M0-34V34M-34 0h68" stroke-opacity=".3"/><path d="m0-21 6 21-6 21-6-21 6-21Z" fill="#c6aa70"/><path d="m-19 0 19-5 19 5-19 5-19-5Z" fill="#20483f"/></g><text x="500" y="23" fill="#bfae7c" text-anchor="middle" font-size="10" letter-spacing="3">N</text><text x="58" y="360" fill="#8cac9b" font-size="10" letter-spacing="4">THE TIDEBORNE ARCHIPELAGO</text></svg>`;}
function header(){return `<header class="topbar"><a class="brand" href="${homeURL}"><span class="crest" aria-hidden="true">✦</span><span><strong>衡潮群岛</strong><small>THE TIDEBORNE ARCHIPELAGO</small></span></a><nav class="nav" aria-label="主导航"><a href="${homeURL}">对局大厅</a><a href="adventure.html" class="active" aria-current="page">冒险模式</a></nav></header>`;}
function hero(r){
  const active=r&&!['won','lost'].includes(r.status),state=!r?'整装待发':r.status==='won'?'远征告捷':r.status==='lost'?'航程留记':'远征进行中';
  return `<section class="adv-hero ${active?'is-underway':''}" aria-labelledby="adventure-title"><div class="adv-hero-inner"><div class="adv-hero-copy"><div class="adv-kicker"><span></span> ISLAND EXPEDITION · 群岛远征</div><div class="adv-hero-title"><h1 id="adventure-title">群岛冒险</h1><span class="adv-state">${state}</span></div><p class="adv-hero-lead">带上你的谱印，去潮雾深处。</p><p class="adv-hero-text">每一次选路，都决定下一次相逢。<br>在战斗与衡量之间取舍，让小队走得更远。</p><div class="adv-hero-actions"><a class="btn adv-primary" href="#${r?'adventure-journey':'adventure-preparation'}">${icon('compass')}${!r?'组建冒险小队':r.status==='map'?'查看当前路线':r.status==='won'?'查看远征收获':'查看冒险进度'}${icon('arrow')}</a><a class="adv-text-link" href="#adventure-rules">了解冒险规则 ${icon('arrow')}</a></div></div><div class="adv-hero-art">${atlas()}<div class="adv-atlas-caption"><span>远航手记 / 01</span><strong>循潮而行 · 与异兽同行</strong></div></div><div class="adv-hero-seal">${icon('compass')}<span>十二层航途<br><b>一支小队的远征</b></span></div></div></section>`;
}
function packBar(){return `<div class="adv-pack-bar"><div class="adv-pack-label">${icon('pack')}<span>补给包余额 <b data-pack-balance>${supplyPackCount(store)}</b> 个<small>通关获得1包 · 可保留后前往谱印补给使用</small></span></div><div class="adv-pack-actions"><a class="btn adv-pack-open" href="${supplyURL}">前往谱印补给</a>${run()&&!['won','lost'].includes(run().status)?button('放弃本次冒险','abandon','','ghost small'):''}</div></div>`;}
function introduction(){return `<div class="adv-principles"><article>${icon('compass')}<div><h3>选择自己的路</h3><p>12层分支路线，普通挑战、精英与未知事件。</p></div></article><article>${icon('rest')}<div><h3>让小队轮流休息</h3><p>连续两次不参与战斗，第三次满血出发；拼点也算休息。</p></div></article><article>${icon('pack')}<div><h3>将收获留给下一程</h3><p>途中卡只用于本次冒险；通关获得的补给包可以留存。</p></div></article></div>`;}
function cardGrid(cards,selected=[],limit=0,mode='team'){
  return `<div class="adv-grid ${mode==='prepare'?'adv-selection-grid':'adv-roster-grid'}">${cards.map(c=>{
    const def=CARD[c.cardId],hp=mode==='prepare'?def.hp:adventureHp(c),picked=selected.includes(c.id),full=selected.length>=limit,ratio=Math.max(0,hp/def.hp*100);
    const status=hp===def.hp?'状态完好':hp===0?'等待恢复':'带伤休整';
    return `<article class="adv-member ${picked?'is-selected':''} ${hp===0?'is-exhausted':''}" data-element="${def.element}"><div class="adv-member-top"><span class="adv-element" data-element="${def.element}">${def.element}</span><span>${def.tier}</span>${picked?`<b class="adv-selected-mark">${icon('check')}已选 ${selected.indexOf(c.id)+1}</b>`:''}</div><button class="adv-card-art" data-action="zoom" data-card="${def.id}" aria-label="放大${def.name}完整卡面"><img src="/art/${encodeURIComponent(def.art)}" alt="${def.name}谱印卡面" loading="lazy"></button><div class="adv-member-body"><h3>${def.name}</h3><p class="adv-member-health"><span>HP</span><b>${hp}<small> / ${def.hp}</small></b>${mode!=='prepare'?`<span class="adv-health-status">${status}</span>`:''}</p><div class="adv-health-track"><i style="width:${ratio}%"></i></div>${mode==='prepare'?`<p class="adv-card-facts">身高 ${def.height}m <span>体重 ${def.weight}kg</span></p>`:`<p class="adv-rest-count">${icon('rest')}连续休息 ${c.rest}/2${c.rest>=2?' · 可满血出战':''}</p><div class="adv-buffs"><span>技能 ${c.damage?.join('/')??'0/0'}</span><span>护盾 ${c.shield??0}</span><span>拼点HP＋${c.pointHp??0}</span></div>`}${limit?`<button class="adv-pick" data-action="pick" data-id="${esc(c.id)}" aria-label="选择 ${def.name}" aria-pressed="${picked}" ${!picked&&full?'disabled':''}>${picked?`${icon('check')}已编入小队`:full?'小队已满':'编入冒险小队'}</button>`:''}${mode==='team'&&run()?.status==='map'&&run().potions>0&&hp<def.hp?button(`${icon('potion')}使用疗伤药`,'potion',`data-id="${esc(c.id)}"`,'adv-potion-button'):''}</div></article>`;
  }).join('')}</div>`;
}
function selectedTeam(){
  const cards=draft.map(id=>store.players[0].cards.find(c=>c.id===id)).filter(Boolean),elements=new Set(cards.map(c=>CARD[c.cardId].element));
  return `<aside class="adv-embark-panel" aria-label="启程小队"><div class="adv-section-label">YOUR EXPEDITION TEAM</div><h3>同行的六张谱印 <span>${draft.length}/6</span></h3><p>途中可以获得新队员，启程前先选定这一次的伙伴。</p><div class="adv-team-slots">${Array.from({length:6},(_,i)=>{const c=cards[i],def=c&&CARD[c.cardId];return c?`<button class="adv-team-slot occupied" data-action="pick" data-id="${esc(c.id)}" aria-label="移除 ${def.name}"><img src="/art/${encodeURIComponent(def.art)}" alt="${def.name}"><span>${def.name}</span><i>${icon('close')}</i></button>`:`<div class="adv-team-slot empty"><b>0${i+1}</b><span>待选谱印</span></div>`;}).join('')}</div><div class="adv-team-coverage"><span>属性覆盖 <b>${elements.size}/5</b></span><span>${Array.from(ELEMENTS).map(e=>`<i class="${elements.has(e)?'present':''}" data-element="${e}">${e}</i>`).join('')}</span></div><div class="adv-embark-action"><div role="status">已选 <b>${draft.length}/6</b> <span>${draft.length===6?'小队就绪，可以启程':'再选择'+(6-draft.length)+'张谱印'}</span></div>${button(`${icon('compass')}开始冒险`,'begin',draft.length!==6||store.match?.status==='active'?'disabled':'','adv-primary')}${draft.length?button('清空已选','clear-draft','','ghost small'):''}</div><small>初始6张须来自实际收藏。冒险输赢只影响本次小队。</small></aside>`;
}
function preparation(){
  const cards=store.players[0].cards.filter(c=>(element==='全部'||CARD[c.cardId].element===element)&&CARD[c.cardId].name.includes(query.trim()));
  return `${introduction()}<section id="adventure-preparation" class="adv-preparation"><div class="adv-section-heading"><div><span class="adv-section-label">01 / PREPARE TO DEPART</span><h2>选择6张谱印出发</h2></div><span class="adv-muted">收藏 ${store.players[0].cards.length} 张 · 本次可带入6张</span></div>${store.match?.status==='active'?'<p class="adv-warning" role="alert">请先结束大厅中的当前对局，再开始冒险。</p>':''}${store.players[0].cards.length<6?'<p class="adv-warning" role="status">当前收藏不足6张，请先返回大厅，通过谱印补给扩展收藏。</p>':''}<div class="adv-prepare-layout"><div class="adv-card-library"><div class="adv-library-tools"><div class="adv-filter" role="group" aria-label="按属性筛选冒险卡牌">${['全部',...ELEMENTS].map(e=>`<button data-action="filter-element" data-element="${e}" aria-pressed="${element===e}">${e}</button>`).join('')}</div><label class="adv-search"><span class="sr-only">搜索冒险卡牌</span><input type="search" id="adventure-search" placeholder="搜索异兽名称" value="${esc(query)}" aria-label="搜索冒险卡牌"></label></div><div class="adv-library-count" role="status">${element==='全部'?'全部谱印':element+'属性谱印'} · ${cards.length}张 <span>点击卡面可查看完整谱印</span></div>${cards.length?cardGrid(cards,draft,6,'prepare'):`<div class="adv-empty">${icon('cards')}<h3>没有找到对应的谱印</h3><p>试试其他名称或属性。</p>${button('查看全部谱印','clear-filter','','ghost')}</div>`}</div>${selectedTeam()}</div></section>`;
}
function journeyStatus(r){
  const visited=r.map.flat().filter(n=>r.completed.includes(n.id)),elites=visited.filter(n=>n.type.startsWith('elite')).length,points=visited.filter(n=>n.type.includes('point')).length;
  return `<section class="adv-journey-status" aria-label="本次冒险进度"><div class="adv-journey-main"><span class="adv-section-label">EXPEDITION JOURNAL</span><strong>${r.floor===0?'航途即将开始':`已完成 ${r.floor} / 12 层`}</strong><div class="adv-journey-progress" role="progressbar" aria-label="已完成路线层数" aria-valuemin="0" aria-valuemax="12" aria-valuenow="${r.floor}"><i style="width:${r.floor/12*100}%"></i></div></div><div class="adv-journey-number">${icon('cards')}<b>${r.team.length}<small>小队谱印</small></b></div><div class="adv-journey-number">${icon('elite')}<b>${elites}<small>精英 / 最多3次</small></b></div><div class="adv-journey-number">${icon('point')}<b>${points}<small>明确拼点 / 最多4次</small></b></div></section>`;
}
function nodePreview(r,id){
  const n=r.map.flat().find(n=>n.id===id);if(!n)return '';
  return `<span class="adv-node-symbol type-${n.type}">${icon(typeIcon(n.type))}</span><div><strong>第${n.floor}层 · ${NODE_LABELS[n.type]}</strong><p>${nodeDescription[n.type]}</p>${n.type.includes('point')&&r.team.length<5?'<b class="adv-danger">小队不足5张，进入拼点将冒险失败。</b>':''}</div>`;
}
function mapView(r){
  const available=new Set(availableNodes(r).map(n=>n.id)),nodes=r.map.flat(),byId=new Map(nodes.map(n=>[n.id,n]));
  const x=n=>n.floor>=11?300:n.column*200+100,y=n=>(n.floor-1)*82+44;
  const paths=nodes.flatMap(n=>n.next.map(id=>{const t=byId.get(id),used=r.completed.includes(n.id)&&r.completed.includes(id),next=r.position===n.id&&available.has(id);return `<path d="M${x(n)} ${y(n)} C${x(n)} ${y(n)+42},${x(t)} ${y(t)-42},${x(t)} ${y(t)}" class="${used?'travelled':next?'next-route':''}"/>`;})).join('');
  if(!byId.has(previewNode)||!available.has(previewNode))previewNode=[...available][0];
  return `${journeyStatus(r)}<div class="adv-layout"><section class="adv-route-panel" id="adventure-map"><div class="adv-section-heading"><div><span class="adv-section-label">02 / CHOOSE YOUR PATH</span><h2>选择下一条路线</h2></div>${button(`${icon('compass')}定位当前路线`,'locate-route','','ghost small')}</div><p class="adv-map-intro">亮起的节点是你现在能前往的方向。路线提前可见，越深入，越需要为小队留好退路。</p><div class="adv-map-legend">${['battle','point','elite-battle','event','rest','final'].map(t=>`<span><i class="type-${t}">${icon(typeIcon(t))}</i>${{'battle':'战斗','point':'拼点','elite-battle':'精英','event':'事件','rest':'恢复','final':'终点'}[t]}</span>`).join('')}</div><div class="adv-map-scroll" tabindex="0" role="region" aria-label="12层冒险路线"><div class="adv-map"><div class="adv-map-watermark" aria-hidden="true">${icon('compass')}</div><svg viewBox="0 0 600 1004" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>${nodes.map(n=>`<button class="adv-node type-${n.type} ${available.has(n.id)?'available':''} ${r.completed.includes(n.id)?'done':''} ${r.position===n.id?'current':''}" style="left:${x(n)/6}%;top:${y(n)}px" data-action="node" data-id="${n.id}" aria-label="第${n.floor}层 ${NODE_LABELS[n.type]} 第${n.column+1}条路线" ${available.has(n.id)?'':'disabled'}><small>${n.floor}层${r.completed.includes(n.id)?' · 已走':''}</small><span class="adv-node-glyph">${r.completed.includes(n.id)?icon('check'):icon(typeIcon(n.type))}</span><strong>${NODE_LABELS[n.type]}</strong></button>`).join('')}</div></div><div class="adv-route-preview" id="adventure-route-preview" aria-live="polite">${nodePreview(r,previewNode)}</div><p class="adv-map-footnote">事件也可能触发拼点，不计入4次明确拼点。途中恢复并非每条路线都可到达；第11层固定全队恢复。</p></section><aside class="adv-team-panel"><div class="adv-section-heading"><div><span class="adv-section-label">YOUR COMPANIONS</span><h2>冒险小队 · ${r.team.length}张</h2></div></div>${r.team.length<5?'<p class="adv-warning">小队不足5张，之后触发拼点将冒险失败。请谨慎选择路线。</p>':''}<div class="adv-supplies"><span>${icon('potion')}疗伤药 <b>${r.potions}</b>瓶</span><span>${icon('shield')}全队护盾 <b>${r.relics.shield}</b></span><span>${icon('battle')}全队伤害 <b>＋${r.relics.damage}</b></span><span>${icon('point')}拼点HP <b>＋${r.relics.pointHp}</b></span></div>${cardGrid(r.team)}${history(r)}</aside></div>`;
}
function history(r){return `<details class="adv-log"><summary>${icon('compass')}查看冒险记录（${r.history.length}）</summary><ol>${r.history.length?r.history.map(t=>`<li>${esc(t)}</li>`).join(''):'<li>从第一条路线开始，留下本次远征的足迹。</li>'}</ol></details>`;}
function eventView(r){return `<section class="adv-story-card"><div class="adv-story-symbol">${icon('event')}</div><span class="adv-section-label">UNKNOWN ENCOUNTER · 第${r.node.floor}层</span><h2>潮雾中的岔路</h2><p class="adv-story-lead">熟悉的航线之外，传来一阵细微的动静。</p><p>你发现一条通向未知地点的小径。深入可能获得新队员、恢复伤势，也可能遇到战斗或拼点。</p><div class="adv-event-choices">${button(`<span>${icon('compass')}深入调查</span><small>走进未知，接受这次相逢</small>${icon('arrow')}`,'event','','adv-event-choice')}${button(`<span>${icon('rest')}谨慎离开</span><small>保留小队，休息后继续前进</small>${icon('arrow')}`,'event-leave','','adv-event-choice')}</div><p class="adv-event-risk">小队不足5张时，若事件触发拼点，会冒险失败。</p></section>`;}
function rewardsView(r){return `<section class="adv-reward-heading"><span class="adv-section-label">A REWARD FOR THE JOURNEY</span><h2>挑战成功 · 奖励三选一</h2><p>选一份馈赠，让小队在下一段航途走得更稳。强化与消耗品仅在本次冒险有效。</p></section><div class="adv-rewards">${r.offers.map((kind,i)=>{
  const image=kind.includes('damage')?'battle':kind.includes('shield')?'shield':kind.includes('point')?'point':'potion';
  const options=!kind.startsWith('relic-')&&kind!=='potion'?r.team.filter(c=>kind==='shield'?c.shield<30:kind==='point'?c.pointHp<30:c.damage[Number(kind.at(-1))]<15):null;
  return `<section class="adv-reward-card"><div class="adv-reward-index">馈赠 / 0${i+1}</div><span class="adv-reward-icon">${icon(image)}</span><small>${kind.startsWith('relic-')?'全队遗物':kind==='potion'?'冒险物资':'指定谱印强化'}</small><h3>${REWARD_LABELS[kind]}</h3>${options?`<label>选择接受强化的队员<select class="adv-target" id="reward-${kind}">${options.map(c=>`<option value="${esc(c.id)}">${CARD[c.cardId].name} · HP ${adventureHp(c)}/${CARD[c.cardId].hp}</option>`).join('')}</select></label>`:'<p>收入行囊，留给下一段旅程。</p>'}${button(`领取此奖励`,'reward',`data-kind="${kind}"`,'adv-primary')}</section>`;
}).join('')}</div>`;}
function endedView(r){return `<section class="adv-ending ${r.status==='won'?'is-victory':''}"><div class="adv-ending-seal">${icon(r.status==='won'?'final':'compass')}</div><span class="adv-section-label">${r.status==='won'?'EXPEDITION COMPLETE':'UNTIL THE NEXT TIDE'}</span><h2>${r.status==='won'?'冒险通关':'冒险结束'}</h2><p class="adv-story-lead">${r.status==='won'?'穿过潮雾，你的小队抵达了航途的终点。':'将这次远征的见闻，留给下一次启程。'}</p><p>${esc(r.reason)}</p><div class="adv-ending-stats"><span><b>${r.floor}</b>走过层数</span><span><b>${r.team.length}</b>归来队员</span><span><b>${r.status==='won'?1:0}</b>通关补给包</span></div>${r.status==='won'?`<p class="adv-earned">通关奖励：1个补给包，已存入补给包余额。可以现在开启，也可以留待以后使用。</p><div class="adv-clear-actions"><a class="btn adv-primary" href="${supplyURL}">${icon('pack')}立即开启</a>${r.packDeferred?'<p role="status">补给包已保留，随时可前往谱印补给使用。</p>':button('稍后开启','defer-pack','','ghost')}</div>`:''}<p class="adv-muted">途中卡牌、强化和消耗品不带出；永久收藏未因冒险赢失卡而改变。</p>${button(`${icon('compass')}重新选择队伍`,'new','','adv-primary')}</section>${history(r)}`;}
function content(){
  const r=run();if(!r)return preparation();
  if(r.status==='map')return mapView(r);
  if(r.status==='encounter')return `${journeyStatus(r)}<section class="adv-story-card adv-resume"><div class="adv-story-symbol">${icon(typeIcon(r.node.type))}</div><span class="adv-section-label">第${r.node.floor}层 · ${NODE_LABELS[r.node.type]}</span><h2>${r.match.status==='finished'?'这一场相逢，已有结果':'你的远征，正在这里等你'}</h2><p>${r.match.status==='finished'?'节点挑战已结束，查看对局结果并结算后，即可继续前行。':'当前选卡、伤势和对局进度已保留。准备好后，继续这一场挑战。'}</p><a class="btn adv-primary" href="adventure-encounter.html">${icon('compass')}继续节点挑战${icon('arrow')}</a></section>`;
  if(r.status==='event')return eventView(r);
  if(r.status==='reward')return rewardsView(r);
  return endedView(r);
}
function rules(){return `<details class="adv-rules" id="adventure-rules"><summary>${icon('compass')}<span>首版试玩参数与规则<small>远征之前，了解你的航途</small></span><span class="adv-rules-plus">＋</span></summary><div class="adv-rule-grid"><section><b>01</b><h3>小队与胜负</h3><p>6张实际持有卡起步，途中可以获牌。普通／精英失利只移除本次小队实际输掉的卡；小队不足5张时再遇拼点才失败。途中卡不带出，通关获得1包，每包一次现有抽取。</p></section><section><b>02</b><h3>伤势与休息</h3><p>临时战斗状态重置，伤势保留。每张卡连续两次不参与战斗，第三次可满血出场；参加拼点也算休息。双生和进化只检查本次小队，关联伤势不会因转换清空。</p></section><section><b>03</b><h3>十二层路线</h3><p>只沿线逐层前进，精英最多3次、明确拼点最多4次，事件拼点不计入4次。中途恢复不保证每条路线可达，第11层固定全队恢复，第12层为终点挑战。</p></section><section><b>04</b><h3>挑战强度</h3><p>AI高难度；克制使技能直接伤害×1.5。精英战斗护盾20、技能直接伤害＋5；精英拼点最大HP比较值＋20。终点高阶单卡战斗，护盾40、技能直接伤害＋10。数值为可调试玩参数。</p></section></div></details>`;}
function render(){
  const oldScroll=document.querySelector('.adv-map-scroll')?.scrollTop??0,r=run(),moved=r?.position!==lastPosition;
  document.body.dataset.stage=r?.status??'prepare';
  app.innerHTML=`${header()}${hero(r)}<main class="adv-wrap">${packBar()}${error?`<div class="adv-error" role="alert">${esc(error)}${pending?button('重试保存','retry'):''}</div>`:''}<div id="adventure-journey">${pending?'<section class="adv-panel">当前操作正在等待保存，已暂停后续处理。</section>':content()}</div>${rules()}<footer class="adv-footer"><span>衡潮群岛 · 异兽谱印</span><span>每一条路线，都是新的相逢。</span></footer></main>`;
  const viewport=document.querySelector('.adv-map-scroll');if(viewport)viewport.scrollTop=moved?Math.max(0,(r.floor-2)*82):oldScroll;
  lastPosition=r?.position??null;
}
function ask(){confirm.innerHTML=`<h2 id="confirm-title">放弃本次冒险？</h2><p>本次冒险结束，不领取通关包；原收藏不受影响。</p><div class="adv-dialog-actions">${button('取消','cancel-confirm','','ghost')}${button('确认','confirm')}</div>`;confirm.showModal();}
document.addEventListener('click',event=>{
  const control=event.target.closest('[data-action]');if(!control||control.disabled)return;
  const a=control.dataset.action,r=run();if(store.effectsEnabled)feedback.unlock();
  try{
    if(a==='retry'){if(pending)commit(pending.candidate,pending.cues,pending.enterScene);return;}
    if(pending)return;
    if(a==='close-card'){dialog.close();return;}if(a==='zoom'){zoom(control.dataset.card);return;}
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
    if(a==='node'){draft=[];previewNode=null;update(enterAdventureNode(r,control.dataset.id));return;}
    if(a==='locate-route'){document.querySelector('.adv-map-scroll')?.scrollTo({top:Math.max(0,(r.floor-1)*82),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});return;}
    if(a==='event'||a==='event-leave'){update(resolveAdventureEvent(r,a==='event'));return;}
    if(a==='reward'){const kind=control.dataset.kind;update(takeAdventureReward(r,kind,document.querySelector(`#reward-${kind}`)?.value));document.querySelector('#adventure-journey')?.scrollIntoView({block:'start'});return;}
    if(a==='potion'){update(useAdventurePotion(r,control.dataset.id));return;}
    if(a==='new'){draft=[];element='全部';query='';commit({...store,adventure:null});document.querySelector('#adventure-preparation')?.scrollIntoView({block:'start'});return;}
    if(a==='defer-pack'&&r?.status==='won'){const next=structuredClone(r);next.packDeferred=true;update(next);return;}
  }catch(e){error=e.message;render();}
});
document.addEventListener('input',event=>{if(event.target.id!=='adventure-search')return;query=event.target.value;const position=event.target.selectionStart;render();const input=document.querySelector('#adventure-search');input?.focus({preventScroll:true});input?.setSelectionRange(position,position);});
function previewRoute(event){const node=event.target.closest?.('.adv-node');if(!node||!run()||node.dataset.id===previewNode)return;previewNode=node.dataset.id;const box=document.querySelector('#adventure-route-preview');if(box)box.innerHTML=nodePreview(run(),previewNode);}
document.addEventListener('mouseover',previewRoute);document.addEventListener('focusin',previewRoute);
document.addEventListener('visibilitychange',()=>{if(document.hidden){feedback.clear();feedback.stopAudio();}});
render();
