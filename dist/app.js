import { loadSession, saveSession } from './storage.js';
import { esc, btn, rpsFace, pointResultBanner } from './ui.js';
import { cardInfo, card, playedCard } from './card-view.js';
import { renderCatalog } from './catalog-view.js';
import { CARDS, CARD, TWIN_PARTNERS, BEATS, ELEMENTS, METRICS, POINT_NUMBERS, skillText } from './data.js';
import { dispatch, expectedPlayers, aiAction, randomInt } from './engine.js';
import { freshSession, createLocalMatch } from './session.js';
import { DIFFICULTIES, normalizeDifficulty } from './ai.js';
import { scheduledStep, pointRoundPending } from './flow.js';
import { SELECTION_SORTS, selectionCards, selectionSummary } from './selection.js';
import { previewSkill, battleEndedBySurrender, combatStatuses, resolveCombatAction, battleForViewer, skillAvailable, skillUnavailableReason, twinBloodBonus, evolutionCandidates, RPS_HAND_NAMES } from './combat.js';
import { selectionDraft, createPreset, resolvePreset, canLeaveSelection } from './roster.js';
import { newTutorial, beginTutorialLesson, tutorialAction } from './tutorial.js';
import { renderTutorial } from './tutorial-ui.js';
import { EASTER_EGG_MESSAGES, FIREWORKS_DURATION, unlockEasterEgg, nextEasterEgg, fireworksMarkup } from './easter-egg.js';
import { createMusicPlayer } from './music.js';
import { createFeedbackPlayer, matchFeedback, pointResultDelay, POINT_RESULT_PULSE_MS } from './feedback.js';
import { drawSupply, drawTutorialSupply, exchangeCard, toggleSupplyLock, recycleQuote, recycleCards, normalizeSupply, EXCHANGE_COST, recycleGroups, selectRecycleCount, selectRecycleSurplus } from './supply.js';
import { renderSupply, renderSupplyReveal } from './supply-view.js';
import { createSupplyPresentation } from './supply-presentation.js';
import { adventureSceneSnapshot, settleAdventureScene } from './adventure-scene.js';
import { adventurePointCard } from './adventure-rules.js';
import { NODE_LABELS } from './adventure.js';
import {teamBattleChoices} from './adventure-battle.js';
import {adventureQueueView,teamClashSummary,adventureMechanismsView} from './adventure-ui.js';
import {adventureFeedbackCues,relayFeedbackCues,createAdventureFeedback,rememberAdventureFeedback} from './adventure-feedback.js';
import {siteLinks} from './site-links.js';

const app=document.querySelector('#app');
const links=siteLinks(document.baseURI);
const fresh=freshSession;
const music=createMusicPlayer();
const feedback=createFeedbackPlayer(app);
let {store,hadSavedSession,sessionUpdated}=loadSession(()=>localStorage);
const journeyFeedback=createAdventureFeedback(app,()=>store);
const adventureRequested=document.body?.dataset?.scene==='adventure';
const requestedPage=!adventureRequested?{'#supply':'supply','#codex':'codex','#collection':'collection'}[window.location?.hash]:null;
const adventureScene=adventureRequested&&store.adventure?.status==='encounter';
const ordinaryMatch=store.match;
let pendingAdventureExit=null;
let pendingAdventureDestination=null;
let leavingAdventure=false;
if(adventureScene)store={...store,match:store.adventure.match};
feedback.setVolume(store.effectsVolume);
let route=requestedPage??(adventureScene||store.match&&!(store.selectionLobby&&canLeaveSelection(store.match))?'match':'home'), draft=selectionDraft(store.match), filter='全部', owner=0, timer=null, toastTimer=null, previewCardId=null, paused=false;
let selectionElement='全部',selectionSort='default',selectionAscending=false,selectedOnly=false,draftOverviewOpen=false;
let presetsOpen=false,draftNotice=draft.length?'已恢复上次未封存的选卡。':'';
let diceSaveBlocked=false;
let pendingDiceFeedback=[];
let audioMenuOpen=false;
let pointCountdown=null, countdownTimer=null;
let pointPresentation=null;
let storageFailed=false,readingOpen={log:false,lineup:false};
let eggTimer=null,eggAdvanceAt=0;
let supplyTab='draw',supplyTier='全部',supplySelected=[],supplyKeep=1,supplyBusy=false,supplyPending=null,supplyAnimate=false;
let supplyConfirm=null,supplyBatch=false;
let supplyPresentation=null;
if(!adventureScene&&!requestedPage&&store.tutorial.status==='active')route='tutorial';
const name=p => adventureScene?store.match.playerNames[p]:store.players[p].name;
function save(){const saved=saveSession(()=>localStorage,adventureScene?adventureSceneSnapshot(store,ordinaryMatch):store);storageFailed=!saved;if(saved)diceSaveBlocked=false;else toast('存档未能写入浏览器，当前修改仅保留在本页，刷新可能丢失。');return saved;}
function saveDraft(){store.match.selectionDraft=[...draft];if(!adventureScene)store.selectionDrafts[store.match.mode]=[...draft];return save();}
function returnToAdventure(settle=false,destination=links.adventure){
  if(leavingAdventure)return;
  destination=pendingAdventureDestination??destination;
  const candidate=pendingAdventureExit??(settle?settleAdventureScene(store,ordinaryMatch):adventureSceneSnapshot(store,ordinaryMatch));
  if(!saveSession(()=>localStorage,candidate)){
    pendingAdventureExit=candidate;pendingAdventureDestination=destination;storageFailed=true;render();toast('节点结果尚未保存，请重试保存同一结果后离开。');return;
  }
  const cues=settle||pendingAdventureExit?adventureFeedbackCues(store,candidate):[];
  pendingAdventureExit=null;pendingAdventureDestination=null;leavingAdventure=true;
  if(cues.length)rememberAdventureFeedback(candidate,cues);
  journeyFeedback.transition(cues,()=>{window.location.href=destination;});
}
function toast(text){const el=document.querySelector('#toast');el.textContent=text;el.style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.style.display='none',4200);}
function commitSupply(next,{reveal=false}={}){
  // Commit collection and wallet in one storage write, before announcing rewards.
  const candidate={...store,players:next.players,supply:next.supply,selectionDrafts:next.selectionDrafts};
  if(!saveSession(()=>localStorage,candidate)){
    supplyPending={candidate,reveal};storageFailed=true;render();
    toast('本次操作尚未保存，未更改收藏或余额。请重试保存同一结果。');return false;
  }
  store=candidate;supplyPending=null;storageFailed=false;supplySelected=[];supplyConfirm=null;
  if(reveal){supplyTab='draw';supplyBusy=true;}
  render();
  if(reveal)beginSupplyPresentation(store.supply.results);
  else toast('已保存，收藏与残页余额已更新。');
  return true;
}
function supplyView(){return renderSupply(store,{tab:supplyTab,tier:supplyTier,selected:supplySelected,keep:supplyKeep,busy:supplyBusy,pending:!!supplyPending,animate:supplyAnimate,batch:supplyBatch});}
function finishSupplyPresentation(){
  const presentation=supplyPresentation;supplyPresentation=null;
  presentation?.dispose();supplyBusy=false;
  const d=document.querySelector('#dialog');d.className='';if(d.open)d.close();
  if(route==='supply'||route==='tutorial'){
    render();const results=document.querySelector(route==='tutorial'?'#tutorial-heading':'.supply-results');results?.focus({preventScroll:true});
    results?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
}
function beginSupplyPresentation(rewards){
  const d=document.querySelector('#dialog');d.className='supply-reveal-dialog';
  if(typeof Image==='function')for(const id of new Set(rewards.filter(r=>r.kind==='card').map(r=>r.cardId))){
    const image=new Image();image.src=`/art/${encodeURIComponent(CARD[id].art)}`;
  }
  supplyPresentation=createSupplyPresentation({rewards,
    reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,
    schedule:setTimeout,cancel:clearTimeout,now:()=>Date.now(),
    onFrame:frame=>{d.innerHTML=renderSupplyReveal(frame);if(!d.open)d.showModal();document.querySelector('[data-action="supply-skip"]')?.focus();},
    onCue:kind=>feedback.supply(kind,()=>store.effectsEnabled),onComplete:finishSupplyPresentation,
    onReady:()=>{const button=document.querySelector('[data-action="supply-next"]');button?.removeAttribute('disabled');button?.focus();},
  });
  supplyPresentation.start();
}
function modal(title,body,action=null,label='确定'){
  const d=document.querySelector('#dialog');
  d.innerHTML=`<h2 id="dialog-title">${title}</h2>${body}<div class="dialog-actions">${btn(action?'取消':'知道了','close-dialog','ghost')}${action?btn(label,action):''}</div>`;
  d.showModal();
  scheduleAI();
}
function welcomeTutorial(){
  const d=document.querySelector('#dialog');
  d.innerHTML=`<div class="tutorial-welcome"><span class="crest" aria-hidden="true">✦</span><div class="eyebrow">欢迎来到衡潮群岛</div><h2 id="dialog-title">你的第一张谱印，<br>从这里开始</h2><p>这是一款原创异兽卡牌收集与对战游戏。在受“衡潮”影响的群岛上，你将作为探索者，用记录异兽属性、技能与体型的卡牌——“谱印”，与教学 AI 练习，再挑战正式对局。</p><div class="tutorial-intro-modes" aria-label="同一套谱印，两种玩法"><section><h3>战斗模式 · 相性决斗</h3><p>各选一张谱印，先看属性克制，再以猜拳争取进攻或撤退的机会。低阶异兽也有机会战胜高阶对手。</p></section><section><h3>拼点模式 · 衡量试炼</h3><p>各选五张谱印，秘密出点决定比较项目。HP、伤害、身高、体重都能成为优势，用自己的强项对抗对方的弱项。</p></section></div><p class="tutorial-intro-stakes"><strong>赢取谱印，也要懂得保住它。</strong>正式对局会按规则赢取或失去出战谱印，逐渐改变你的收藏。</p><div class="tutorial-safe-note"><strong>接下来，先安心练习</strong><p>按顺序体验属性克制、进攻与撤退、拼点强弱项，最后学习抽卡补给。战斗和拼点使用独立练习卡；抽卡教学获得的卡牌和残页会真实加入收藏，三份教学奖励各领一次，可以暂停后继续。</p></div><div class="dialog-actions">${btn('暂不学习','tutorial-skip','ghost')}${btn('开始新手教程','tutorial-begin','','autofocus')}</div></div>`;
  d.showModal();scheduleAI();
}
function openTutorial(){
  if(store.match?.status==='active'&&!canLeaveSelection(store.match))return toast('请先完成当前正式对局，再重温教程。');
  if(store.tutorial.status==='paused'){store.tutorial.status='active';route='tutorial';save();render();window.scrollTo(0,0);return;}
  store.tutorial=newTutorial();route='home';save();render();welcomeTutorial();
}
function interactionFeedback(kind, element){
  feedback.interact(kind,element,()=>store.effectsEnabled);
}
function selectionFeedback(id, selected, tutorial=false, restoreFocus=false){
  const action=tutorial?'tutorial-choose':'choose-card';
  const control=[...document.querySelectorAll(`[data-action="${action}"]`)].find(node=>node.dataset.instance===id);
  if(restoreFocus)control?.focus({preventScroll:true});
  const card=tutorial?control?.closest('.tutorial-pick'):control;
  interactionFeedback(selected?'select':'deselect',card??document.querySelector('.draft-panel'));
}
function sendTutorial(action){
  if(pointPresentation?.match===store.tutorial.match)return;
  try{
    const before=store.tutorial;
    const restoreFocus=action.type==='choose'&&document.activeElement?.dataset.instance===action.id;
    store.tutorial=tutorialAction(store.tutorial,action);
    const cues=before.lesson===store.tutorial.lesson
      ? presentPointResult(before.match,store.tutorial.match,matchFeedback(before.match,store.tutorial.match),'tutorial'):[];
    const showResult=hasRevealSequence(cues);
    const showCards=!showResult&&cues.length>0&&store.tutorial.match?.mode==='battle';
    route=store.tutorial.status==='completed'?'home':'tutorial';save();render({cues,showCards});
    if(action.type==='choose')selectionFeedback(action.id,store.tutorial.draft.includes(action.id),true,restoreFocus);
    if(action.type!=='choose'){
      if(!showCards&&!showResult)window.scrollTo(0,0);
      document.querySelector('#tutorial-heading')?.focus({preventScroll:true});
    }
    if(store.tutorial.status==='completed')toast('新手教程已完成，教学补给已保存。可以开始自己的对局了。');
  }catch(error){toast(error.message);}
}
function scheduleEggFireworks(){
  clearTimeout(eggTimer);
  if(store.easterEgg?.status==='fireworks'&&!document.hidden&&document.querySelector('#easter-egg-dialog').open)eggTimer=setTimeout(finishEasterEgg,FIREWORKS_DURATION);
}
function showEasterEgg(){
  const egg=store.easterEgg,d=document.querySelector('#easter-egg-dialog');
  if(!egg||!['active','fireworks'].includes(egg.status))return;
  clearTimeout(eggTimer);
  d.className=egg.status==='fireworks'?'egg-fireworks-dialog':'';
  d.innerHTML=egg.status==='fireworks'?`<div class="egg-sky" aria-hidden="true">${fireworksMarkup()}</div><div class="egg-celebration"><h2 id="egg-message">谢谢你玩这个游戏</h2><p>愿你在衡潮群岛，继续遇见喜欢的异兽。</p>${btn('回到对局','egg-finish','ghost','autofocus')}</div>`:`<button class="egg-message-card ${egg.step===4?'is-letter':''}" data-action="egg-next" data-step="${egg.step}" autofocus><span class="egg-seal" aria-hidden="true">✦</span><span id="egg-message" class="egg-message-copy">${EASTER_EGG_MESSAGES[egg.step]}</span><span class="egg-click-hint">${egg.step===4?'点击弹窗，收下这份感谢':'点击弹窗，继续看看'} · 也可按 Enter 或空格</span></button><div class="egg-dialog-footer"><button class="egg-later" data-action="egg-pause">稍后继续</button></div>${storageFailed?'<p class="egg-save-note">当前进度未能写入浏览器，刷新可能丢失；稍后可重试保存。</p>':''}`;
  if(!d.open)d.showModal();
  document.querySelector('#easter-egg-dialog [autofocus]')?.focus({preventScroll:true});
  eggAdvanceAt=Date.now()+250;
  scheduleAI();scheduleEggFireworks();
}
function maybeOpenEasterEgg(){
  if(adventureScene)return;
  if(route==='tutorial'||store.tutorial.status==='welcome'||document.hidden)return;
  const egg=unlockEasterEgg(store);
  if(egg!==store.easterEgg){store.easterEgg=egg;save();}
  if(!egg||!['active','fireworks'].includes(egg.status))return;
  const d=document.querySelector('#easter-egg-dialog'),other=document.querySelector('dialog[open]');
  if(other&&other!==d)return;
  showEasterEgg();
}
function pauseEasterEgg(){
  clearTimeout(eggTimer);if(!store.easterEgg)return;
  store.easterEgg.status='paused';save();document.querySelector('#easter-egg-dialog').close();render();
}
function finishEasterEgg(){
  clearTimeout(eggTimer);if(store.easterEgg?.status!=='fireworks')return;
  store.easterEgg={...store.easterEgg,status:'completed',step:5};save();document.querySelector('#easter-egg-dialog').close();render();
}
function openCard(id){
  const c=CARD[id];if(!c)return;
  const d=document.querySelector('#card-dialog');
  d.innerHTML=`<header class="viewer-head"><div><div class="eyebrow">完整卡面 · 可滚动查看</div><h2 id="card-dialog-title">${c.name}</h2></div>${btn('关闭卡面','close-card','ghost small','autofocus')}</header><div class="viewer-body"><img src="/art/${encodeURIComponent(c.art)}" alt="${c.name}完整卡面" width="1024" height="1536">${cardInfo(c)}</div>`;
  d.showModal();
  interactionFeedback('inspect',d);
  scheduleAI();
}
function stateChange(last,field,player){if(!last?.before||!last.after)return '';const before=last.before[field][player],after=last.after[field][player],delta=after-before;if(!delta)return '';const good=field==='hp'?delta>0:delta<0;return `<span class="state-delta ${good?'benefit':'cost'}">${delta>0?'+':''}${delta}</span>`;}
function battleState(c,state,player,showChanges=false){const last=showChanges?state.last:null;return `<div class="battle-state"><p><span>${name(player)} · 剩余 HP</span><b>${state.hp[player]} / ${c.hp} ${stateChange(last,'hp',player)}</b></p><div class="hp-track"><div class="hp-fill" style="width:${state.hp[player]/c.hp*100}%"></div></div><p><span>本局剩余撤退</span><b>${state.remaining[player]} ${stateChange(last,'remaining',player)}</b></p>${store.match?.status==='active'?battleStatusView(state,player):''}</div>`;}
function hiddenCard(){return '<div class="hidden-card"><span class="crest">✦</span><p>衡潮谱印</p><small>对方卡牌尚未公开</small></div>';}
function header(){
  if(adventureScene)return `<header class="topbar"><div class="brand"><span class="crest">✦</span><span><strong>衡潮群岛</strong><small>群岛冒险 · 第${store.adventure.node.floor}层</small></span></div><nav class="nav" aria-label="主导航"><button data-action="adventure-lobby">对局大厅</button><button data-action="adventure-map" class="active" aria-current="page">冒险模式</button><button data-action="adventure-codex">异兽图鉴</button><button data-action="adventure-collection">我的收藏</button><button data-action="help">冒险节点规则</button></nav>${audioControls()}</header>`;
  const active=store.match?.status==='active'&&!canLeaveSelection(store.match);return `<header class="topbar"><button class="brand" data-action="home"><span class="crest">✦</span><span><strong>衡潮群岛</strong><small>THE TIDEBORNE ARCHIPELAGO</small></span></button><nav class="nav" aria-label="主导航"><button data-action="home" class="${route==='home'||route==='match'?'active':''}">${active?'当前对局':'对局大厅'}</button><a href="${links.adventure}">冒险模式</a><button data-action="codex" class="${route==='codex'?'active':''}">异兽图鉴</button><button data-action="collection" class="${route==='collection'?'active':''}">我的收藏</button><button data-action="supply" class="${route==='supply'?'active':''}">谱印补给</button><button data-action="help">规则</button></nav>${audioControls()}</header>`;
}
function audioControls(){
  return `<div class="audio-controls">
    <button type="button" class="audio-disclosure" data-action="audio-menu" aria-label="音频设置" aria-expanded="${audioMenuOpen}" aria-controls="audio-options"><span aria-hidden="true">🔊</span></button>
    <div class="audio-options" id="audio-options" role="group" aria-label="音频设置">
      <div class="audio-channel"><button type="button" class="audio-switch" data-action="music-toggle" aria-label="背景音乐" aria-pressed="${store.musicEnabled}">音乐</button><label class="audio-volume"><input type="range" min="0" max="100" step="1" value="${store.musicVolume}" data-action="music-volume" aria-label="音乐音量"><output data-volume-output="music">${store.musicVolume}%</output></label></div>
      <div class="audio-channel"><button type="button" class="audio-switch" data-action="effects-toggle" aria-label="对局音效" aria-pressed="${store.effectsEnabled}">音效</button><label class="audio-volume"><input type="range" min="0" max="100" step="1" value="${store.effectsVolume}" data-action="effects-volume" aria-label="音效音量"><output data-volume-output="effects">${store.effectsVolume}%</output></label></div>
    </div>
  </div>`;
}
function setAudioMenu(open, restoreFocus=false){
  audioMenuOpen=open;
  const button=document.querySelector('[data-action="audio-menu"]');
  button?.setAttribute('aria-expanded',String(open));
  if(restoreFocus)button?.focus();
}
function syncMusic(gesture=false){
  const match=route==='tutorial'?store.tutorial.match:route==='match'?store.match:null;
  const scene=match?.mode==='battle'&&match.status==='active'?'battle':'explore';
  music.update(scene,{enabled:store.musicEnabled,visible:!document.hidden,gesture,volume:store.musicVolume});
}
function footer(){
  return '<footer class="footer"><span>衡潮群岛 / 原创异兽卡牌</span><span>本地浏览器保存 · 谱印补给测试版</span></footer>';
}
function difficultyPicker(){return `<fieldset class="difficulty-picker"><legend>对手难度</legend><div class="difficulty-options">${Object.entries(DIFFICULTIES).map(([value,option])=>`<label class="difficulty-option ${store.difficulty===value?'selected':''}"><input type="radio" name="difficulty" value="${value}" data-action="difficulty" ${store.difficulty===value?'checked':''}><span><strong>${option.label}</strong><small>${option.description}</small></span></label>`).join('')}</div><p>开局前选择，整场使用同一难度。</p></fieldset>`;}
function home(){
  const a=store.players[0].cards.length,b=store.players[1].cards.length,pending=canLeaveSelection(store.match);
  return `${store.releaseNotice?`<div class="banner" role="status">${esc(store.releaseNotice)} ${btn('知道了','dismiss-release','ghost small')}</div>`:''}<section class="hero"><div class="hero-inner"><div><div class="eyebrow">FIELD NOTES · VOLUME 01</div><h1>与异兽相遇<br>在衡潮之间</h1><p>群岛随潮而变，谱印记录万物。选择你的异兽，以相性决斗争夺行动权，或在衡量试炼中一较高下。</p><div class="tagline"><span>五种自然属性</span><span>原创异兽谱印</span><span>两种对决</span></div></div><div class="fan" aria-label="三张已认可的概念卡"><img src="/art/${encodeURIComponent(CARD.tanling.art)}" alt="炭铃概念卡"><img src="/art/${encodeURIComponent(CARD.xuanjiao.art)}" alt="旋角羚概念卡"><img src="/art/${encodeURIComponent(CARD.fuchao.art)}" alt="负潮巨鳖概念卡"><span class="fan-caption">奇幻自然志 · 原创异兽谱印</span></div></div></section>
  <main class="wrap"><div class="section-heading"><div><div class="eyebrow">CHOOSE YOUR ENCOUNTER</div><h2>开启一场对决</h2></div><span class="subtle">玩家对 AI · 秘密提交，同时揭晓</span></div>
  ${pending?`<div class="banner selection-resume"><span>${store.match.mode==='point'?'拼点':'战斗'}选卡尚未封存，已保留 ${draft.length} 张选择，可继续选卡或切换模式。</span>${btn('继续选卡','resume-selection','small')}</div>`:''}${difficultyPicker()}<div class="modes"><article class="mode"><span class="number">01</span><div class="mode-kicker">相性决斗 / BATTLE</div><h3>一张谱印，一次交锋</h3><p>属性克制直接获胜。互不克制时，猜拳争夺行动权，选择技能进攻，或逐步撤退。</p><div class="mode-footer"><small class="subtle">各出战 1 张 · 胜者收卡</small>${btn('进入战斗　↗','start-battle','',!a||!b?'disabled':'')}</div></article>
  <article class="mode"><span class="number">02</span><div class="mode-kicker">衡量试炼 / POINT DUEL</div><h3>五次相逢，六种较量</h3><p>先公开双方五张阵容，再分别打乱。秘密选点，以总和决定比较项目。平手后亮牌，再次选点决胜。</p><div class="mode-footer"><small class="subtle">各出战 5 张 · 五小局</small>${btn('进入拼点　↗','start-point','',a<5||b<5?'disabled':'')}</div></article></div>
  <div class="player-strip">${store.players.map((p,i)=>`<div><strong>${p.name}</strong><span>${p.cards.length>=5?'可参加拼点':'不足五张，暂不可拼点'}</span></div>`).join('')}</div>
  <p class="footnote">你从五属性各一张低阶谱印起步，AI持有当前全卡池。通过补给扩展收藏，赢卡与失卡结果保存在当前浏览器。</p>
  <div class="toolbar" style="margin-top:20px">${store.easterEgg?.status==='paused'?btn('继续彩蛋','egg-resume','ghost small'):''}${btn(store.tutorial.status==='paused'?'继续新手教程':store.tutorial.status==='completed'?'重温新手教程':'新手教程','tutorial-open','ghost small')}${store.match?.status==='finished'?btn('查看上一场结果','last-match','ghost small'):''}${btn('抽卡教学','tutorial-supply-open','ghost small')}${btn('恢复全部卡牌','reset','ghost small')}<span class="subtle">恢复后双方重新拥有全套卡牌，方便重复体验。</span></div></main>`;
}
function catalog(){return renderCatalog({isCollection:route==='collection',players:store.players,owner,filter});}
function scoreboard(m){return `<div class="scoreboard"><div class="player"><strong>${name(0)}</strong><span class="badge">${m.controls[0]==='ai'?'AI 代出':'本地玩家'}</span><small>持有 <span data-card-count="0">${m.inventories[0].length}</span> 张${m.mode==='point'?` · 已胜 ${m.scores[0]} 小局`:''}</small></div><div class="score">${m.mode==='point'?`${m.scores[0]}<span>:</span>${m.scores[1]}`:'VS'}</div><div class="player"><strong>${name(1)}</strong><span class="badge">AI 对手 · ${DIFFICULTIES[normalizeDifficulty(m.difficulty)].label}</span><small>持有 <span data-card-count="1">${m.inventories[1].length}</span> 张${m.mode==='point'?` · 已胜 ${m.scores[1]} 小局`:''}</small></div></div>`;}
function track(m,p=0){return `<div class="round-track">${[0,1,2,3,4].map(i=>{const r=m.rounds[i];return `<div class="round-cell"><small>第 ${i+1} 小局</small><b class="${r?.kind==='win'?(r.winner===p?'win':'loss'):''}">${!r?'—':r.kind==='same'?'＝':r.winner===p?'√':'×'}</b><span>${!r?'未进行':r.kind==='same'?'同卡跳过':r.winner===p?'获胜':'失利'}</span></div>`;}).join('')}</div>`;}
function battleBoard(m){const side=p=>{const c=CARD[m.battle.cards[p]];const visual=store.battleCompact?`<button class="combat-card" data-action="zoom" data-card="${c.id}" aria-label="放大${c.name}完整卡面"><img src="/art/${encodeURIComponent(c.art)}" alt="${c.name}卡面缩略图"><span><strong>${c.name}</strong><small>${c.element} · ${c.tier} · 点击查看完整卡面</small></span></button>`:playedCard(c);return `<div class="battle-combatant" data-feedback-side="${p}">${visual}${battleState(c,m.battle,p,['battle-turn','finished'].includes(m.phase)&&!battleEndedBySurrender(m))}</div>`;};return `<div class="board ${store.battleCompact?'compact-board':''}" aria-label="双方战斗状态">${side(0)}<span class="versus">VS</span>${side(1)}</div>`;}
function pointBoard(m,p,both=false){
  const side=q=>both||p===q?`${playedCard(CARD[m.point.cards[q].cardId])}${m.adventure?`<p class="footnote">拼点最大HP比较值：${adventurePointCard(m,m.point.cards[q],q).hp}（满状态＋冒险强化）</p>`:''}`:hiddenCard();
  return `<div class="board"><div data-feedback-side="0">${side(0)}</div><span class="versus">VS</span><div data-feedback-side="1">${side(1)}</div></div>`;
}
function lineupPreview(m){
  const canConfirm=m.controls[0]==='human'&&!m.lineupReady[0];
  return `<section class="lineup-preview"><div class="panel center"><div class="eyebrow">先公开阵容 · 再分别打乱</div><h2>双方五张出战牌已公开</h2><p>出战卡已封存，不能更换。你可以查看、放大双方卡牌，了解各自阵容后再开始。</p><p>下方排列不代表出场顺序；确认后才会洗牌，每小局仍只直接展示自己的当前卡。</p></div>${m.lineups.map((cards,p)=>`<section class="lineup-side" aria-label="${name(p)}的公开阵容"><div class="section-heading"><h3>${name(p)} · 五张出战牌</h3><span class="badge">${m.lineupReady[p]?'已确认':'待确认'}</span></div><div class="lineup-grid">${cards.map(i=>`<figure>${playedCard(CARD[i.cardId])}<figcaption><strong>${CARD[i.cardId].name}</strong><span>${CARD[i.cardId].element} · ${CARD[i.cardId].tier}</span></figcaption></figure>`).join('')}</div></section>`).join('')}<div class="sticky-action"><span>${canConfirm?'确认后分别洗牌，出场顺序保密。':m.lineupReady[0]?'你已确认阵容，等待对方确认。':'AI 正在确认阵容。'}</span>${canConfirm?btn('已了解阵容，打乱并继续','lineup-ready'):''}</div></section>`;
}
function lineupReference(m){
  if(m.mode!=='point'||!m.lineups||m.phase==='lineup-reveal')return '';
  const played=new Set(m.rounds.flatMap(r=>r.cards.map(c=>c.id)));
  return `<details class="lineup-reference" ${readingOpen.lineup?'open':''}><summary>查看公开阵容与已出场卡</summary><p>仅标记已结束小局的出场卡；未结算卡的顺序保持保密。</p>${m.lineups.map((cards,p)=>`<section aria-label="${name(p)}的阵容记录"><h3>${name(p)} · ${cards.filter(c=>!played.has(c.id)).length} 张未结算</h3><div class="lineup-reference-grid">${cards.map(i=>`<button class="lineup-note ${played.has(i.id)?'used':''}" data-action="zoom" data-card="${i.cardId}" aria-label="查看${name(p)}阵容中的${CARD[i.cardId].name}"><strong>${CARD[i.cardId].name}</strong><span>${CARD[i.cardId].element} · ${played.has(i.id)?'已出场':'未结算'}</span></button>`).join('')}</div></section>`).join('')}</details>`;
}
function metricStrip(current=-1){return `<div class="metric-table" aria-label="六个比拼项">${METRICS.map((metric,i)=>`<div class="${i===current?'current':''}" ${i===current?'data-reveal-step="metric"':''}><strong>${i+1}</strong>${metric.name}</div>`).join('')}</div>`;}
const rpsNames={rock:'石头',scissors:'剪刀',paper:'布'};
const rpsGlyphs={rock:'◉',scissors:'✂',paper:'▤'};
function rpsResult(m){
  if(battleEndedBySurrender(m)||!m.rps.every(Boolean))return '';
  const tie=m.rps[0]===m.rps[1],winner=tie?null:m.battle.actor;
  if(store.battleCompact&&['battle-action','battle-turn','finished'].includes(m.phase))return `<div class="rps-inline" role="status"><span>${name(0)} ${rpsGlyphs[m.rps[0]]} ${rpsNames[m.rps[0]]}</span><span>${name(1)} ${rpsGlyphs[m.rps[1]]} ${rpsNames[m.rps[1]]}</span><strong>${tie?'平手':`${name(winner)} 获得行动权`}</strong></div>`;
  return `<div class="rps-reveal" role="status"><div class="rps-hands" data-reveal-step="choices">${[0,1].map(p=>`<div class="rps-hand ${winner===p?'rps-winner':''}"><small>${name(p)}</small><div class="rps-face-window" data-rps-roll>${rpsFace(m.rps[p])}</div><em data-reveal-step="outcome">${tie?'平手':winner===p?'获胜 · 获得行动权':'未获得行动权'}</em></div>`).join('')}</div><p data-reveal-step="outcome">${tie?'双方平手，均不行动，重新猜拳。':`${name(winner)} 获得一次行动权，执行一次进攻或撤退。`}</p></div>`;
}
function actionFeedback(m){
  const last=battleEndedBySurrender(m)?null:m.battle?.last;if(!last)return '';
  const changes=last.before&&last.after?[0,1].flatMap(p=>['hp','remaining'].flatMap(field=>{const before=last.before[field][p],after=last.after[field][p];if(before===after)return [];return [`<div><span>${name(p)} · ${field==='hp'?'剩余 HP':'剩余撤退'}</span><strong>${before} → ${after} ${stateChange(last,field,p)}</strong></div>`];})).join(''):'';
  const headline=last.text.split('；')[0];
  return `<div class="action-feedback" role="status"><strong>${name(last.player)} · ${esc(headline)}</strong>${changes?`<div class="change-list">${changes}</div>`:''}<details class="combat-details"><summary>查看本次结算详情</summary><p>${esc(last.text)}</p></details></div>`;
}
function selectionPreview(m,p){const c=CARD[previewCardId]&&m.inventories[p].some(i=>i.cardId===previewCardId)?CARD[previewCardId]:CARD[m.inventories[p][0].cardId];return `<aside class="selection-preview" aria-label="选卡预览"><div class="eyebrow">出战前预览</div><div class="preview-overview">${playedCard(c)}<div><h3>${c.name}</h3><p>${c.tier} · ${c.element}属性 · 克制${BEATS[c.element]}<br>基础 HP <b>${c.hp}</b><br>基础撤退 <b>${c.retreat}</b><br>${c.height}m / ${c.weight}kg</p></div></div><div class="reading-skills">${c.skills.map(s=>`<div><strong>${s.name}</strong><p>${skillText(s)}</p></div>`).join('')}</div><p class="preview-story">${c.story}</p>${m.mode==='battle'&&TWIN_PARTNERS[c.id]?`<p class="skill-notice">${m.inventories[p].some(i=>i.cardId===TWIN_PARTNERS[c.id])?`已持有${CARD[TWIN_PARTNERS[c.id]].name}，封存时绑定一张伙伴谱印；相转继承伤势，战败只失去当前形态。`:`缺少${CARD[TWIN_PARTNERS[c.id]].name}，本场${c.skills.find(s=>s.effect==='twin-shift').name}不可用。`}</p>`:''}<small class="subtle">点击卡面可放大；预览不会提交出战卡。</small></aside>`;}
function selectionCard(m,instance,p){
  let view=card(CARD[instance.cardId],{instance:instance.id,selected:draft.includes(instance.id)});
  if(!m.adventure)return view;
  const profile=m.adventure.profiles[instance.id],def=CARD[instance.cardId];
  if(m.mode==='battle'&&(profile.hp<=0||m.expedition&&!teamBattleChoices(m,p).some(c=>c.id===instance.id)))view=view.replace('<button ','<button disabled ');
  return view+`<p class="footnote">冒险HP ${profile.hp}/${def.hp} · 技能强化 ${profile.damage.join('/')} · 开场护盾${profile.shield+(m.adventure.teamShield[p]??0)} · 拼点HP比较值${adventurePointCard(m,instance,p).hp}</p>`;
}
function selectionTools(m,p,visible){
  const hidden=draft.filter(id=>!visible.some(i=>i.id===id)).length;
  return `<section class="selection-tools" aria-label="选卡筛选与排序"><div class="toolbar">${['全部',...ELEMENTS].map(e=>btn(e==='全部'?'全部属性':e,'selection-element',`ghost small ${selectionElement===e?'active':''}`,`data-value="${e}" aria-label="${e==='全部'?'全部属性':`筛选${e}属性`}" aria-pressed="${selectionElement===e}"`)).join('')}</div><div class="selection-sort-row"><label for="selection-sort">排序<select id="selection-sort" data-action="selection-sort">${SELECTION_SORTS.map(o=>`<option value="${o.id}" ${selectionSort===o.id?'selected':''}>${o.label}</option>`).join('')}</select></label>${btn(selectionAscending?'从小到大 ↑':'从大到小 ↓','selection-direction','ghost small',selectionSort==='default'?'disabled':'')}<label class="selection-check"><input type="checkbox" data-action="selection-only" ${selectedOnly?'checked':''}>只看已选</label>${btn('清除筛选','selection-clear','ghost small')}</div><p>显示 ${visible.length} / ${m.inventories[p].length} 张${hidden?` · 已选的 ${hidden} 张被筛选隐藏，仍保留在阵容中`:''}</p></section>`;
}
function draftOverview(m,p,count){
  const summary=selectionSummary(m.inventories[p],draft);
  return `<section class="draft-panel" aria-label="已选阵容"><div class="draft-slots">${Array.from({length:count},(_,i)=>{const instance=summary.cards[i];if(!instance)return `<div class="draft-slot empty-slot"><span>${i+1}</span><small>待选择</small></div>`;const c=CARD[instance.cardId];return `<div class="draft-slot"><button data-action="zoom" data-card="${c.id}" aria-label="查看已选${c.name}完整卡面"><strong>${c.name}</strong><small>${c.element} · HP ${c.hp}</small></button>${btn('移除','remove-draft','ghost small',`data-instance="${esc(instance.id)}" aria-label="移除已选${c.name}（第${i+1}张）"`)}</div>`;}).join('')}</div><details class="draft-overview" ${draftOverviewOpen?'open':''}><summary>阵容概览 · 已选 ${summary.cards.length} / ${count} 张${summary.cards.length?' · 展开对比六项数值':''}</summary>${summary.cards.length?`<p class="draft-elements">${summary.elements.map(e=>`<span>${e.element}属性 ${e.count} 张</span>`).join('')}</p><p class="swipe-hint">可横向滑动查看完整数值</p><div class="draft-table-scroll"><table class="draft-table"><caption class="sr-only">已选卡牌的六项基础数值</caption><thead><tr><th scope="col">已选卡牌</th>${METRICS.map(metric=>`<th scope="col">${metric.name}</th>`).join('')}</tr></thead><tbody>${summary.cards.map(i=>{const c=CARD[i.cardId];return `<tr><th scope="row"><button data-action="zoom" data-card="${c.id}" aria-label="放大阵容中的${c.name}">${c.name}</button></th>${METRICS.map(metric=>`<td>${metric.read(c)}${metric.unit}</td>`).join('')}</tr>`;}).join('')}</tbody></table></div>`:'<p class="subtle">选择出战卡后，可在这里集中对比基础数值。</p>'}</details></section>`;
}
function presetTools(m,p,count){
  const presets=store.lineupPresets.filter(preset=>preset.mode===m.mode);
  return `<section class="preset-tools" aria-label="选卡保存与常用阵容"><div class="preset-save"><p role="status">${draftNotice?`${esc(draftNotice)} `:''}${storageFailed?'当前选择尚未写入存档，请重试保存。':'未封存的选择自动保存，刷新后可恢复。'}</p>${btn('保存为常用阵容','save-preset','ghost small',draft.length===count?'':'disabled')}</div><details class="preset-list" ${presetsOpen?'open':''}><summary>常用阵容 · ${presets.length} 套${m.mode==='battle'?'单卡方案':'五张阵容'}</summary>${presets.length?presets.map(preset=>{const result=resolvePreset(preset,m.inventories[p]);return `<div class="preset-row"><div><strong>${esc(preset.name)}</strong><p>${preset.cardIds.map(id=>CARD[id].name).join(' · ')}</p><small class="${result.missing.length?'preset-missing':''}">${result.missing.length?`缺少 ${result.missing.length} 张：${result.missing.map(id=>CARD[id].name).join('、')}`:'当前持有卡牌齐全'}</small></div><div class="toolbar">${btn(result.missing.length?'载入已有卡':'载入阵容','load-preset','ghost small',`data-preset="${esc(preset.id)}" aria-label="载入${esc(preset.name)}"`)}${btn('删除','delete-preset','ghost small',`data-preset="${esc(preset.id)}" aria-label="删除${esc(preset.name)}"`)}</div></div>`;}).join(''):'<p class="subtle">选齐出战卡后可保存，供之后的同模式对局使用。</p>'}</details></section>`;
}
function battleStatusView(b,p){
  return `<div class="combat-statuses" aria-label="${name(p)}的技能状态">${combatStatuses(b,p).map(s=>`<button class="combat-status ${s.active?'status-active':''}" data-action="battle-status" data-player="${p}" data-kind="${s.id}" aria-label="查看${name(p)}的${s.label}">${s.label}<span aria-hidden="true"> ⓘ</span></button>`).join('')}</div>`;
}
function skillButton(battle,p,skill,index){
  if(skill.effect==='dice'){
    const range=previewSkill(battle,p,index),reflected=range.outcomes.some(r=>r.reflectTriggered.some(Boolean));
    const reactions=reflected?range.outcomes.map((r,i)=>`<span class="skill-notice">骰点${i+1}：实际直接伤害${r.damage}；反刺原始${r.reflectRaw[p]}、护盾抵消${r.reflectBlocked[p]}、实际反伤${r.reflectDamage[p]}；自己最终HP${r.ownHp}、对方${r.targetHp}${r.draw?'；平局保卡':r.selfDefeat?'；自己战败':r.lethal?'；自己获胜':''}。</span>`).join(''):'';
    return `<div class="skill-choice"><button class="skill-button" data-action="attack" data-skill="${index}" aria-label="掷金碰运：可能实际伤害${range.minDamage}至${range.maxDamage}${reflected?'，各骰点的反刺与最终HP见下方预览':''}"><em>${range.minDamage}～${range.maxDamage}<small>可能实际直接伤害</small></em><strong>${skill.name}</strong><span class="skill-notice">掷出结果后可保留，或重掷一次并接受新结果；全程只算一次进攻。${battle.cooling?.[1-p]?`对方散热：各骰点直接伤害×1.5，最终出手才计1次，0扣血也计次。`:""}</span>${range.outcomes.some(r=>r.selfDefeat)?`<span class="skill-notice risk">${reflected?'警告：部分骰点会因反刺及后续结算使自己战败。':'未直接致胜时，行动末持续伤害可能使自己归零。'}</span>`:''}</button><details class="combat-details"><summary>查看${skill.name}的规则与骰点明细</summary><span class="skill-base">基础：${skillText(skill)}</span>${reactions}</details></div>`;
  }
  if(!skillAvailable(battle,p,index))return `<button class="skill-button" disabled aria-label="${skill.name}不可用：${skillUnavailableReason(battle,p,index)}"><em>—</em><strong>${skill.name}</strong><span class="skill-base">基础：${skillText(skill)}</span><span class="skill-notice">${skillUnavailableReason(battle,p,index)}</span></button>`;
  const actual=previewSkill(battle,p,index),b=actual.breakdown,notes=[];
  if(b.adventureBonus)notes.push(`本次冒险强化＋${b.adventureBonus}直接伤害，只在本次冒险有效。`);
  if(b.affinity>1)notes.push(`冒险属性克制：技能直接伤害×${b.affinity}，不直接判胜。`);
  if(battle.adventure&&(actual.transformed||actual.evolved))notes.push('转换／进化后HP同时受关联队员既有伤势限制；两个实际副本均计本次参战。');
  if(b.vulnerabilityMultiplier!==1)notes.push(`对方散热开鳞，本次技能直接伤害×${b.vulnerabilityMultiplier}；0扣血也消费1次，剩余${actual.cooling[1-p]}次。`);
  if(skill.effect==='shield-strike')notes.push(`先消耗普通护盾 ${battle.shield?.[p]??0} → 0，实际消耗${actual.shieldSpent}×2，追加${actual.shieldBonus}（最多70）；无盾不强化。代价不返还，已转化的盾不能抵挡反刺；封伤和伏印不可转化。`);
  if(skill.effect==='leaf-shield'&&!actual.effectSkipped)notes.push(actual.shieldGranted?'无护盾，伤害与必要死亡反应后取得一次性叶盾35；可保留防护或下次转攻。':`已有普通护盾${actual.ownShield}，保留原值，不替换、不补足。`);
  if(skill.effect==='retreat-trade')notes.push(actual.retreatReduced?`先支付退路代价：对方剩余撤退 ${battle.remaining[1-p]} → ${actual.targetRetreat}，本次伤害＋70；不自动撤退，被护盾抵消或反刺致败也不返还。`:'对方剩余撤退为1，无法实际减少，本次未强化，仅基础40；厚肩横撞基础70。');
  if(skill.effect==='max-hp')notes.push(`基础20＋目标最大HP${b.targetMaxHp}的25%（向下取整${Math.floor(b.targetMaxHp/4)}，追加最多50），本次追加${b.percentBonus}。与基础合为一笔直接伤害；目标当前HP、伤势、治疗与回生不改变追加，不留下腐蚀状态。`);
  if(skill.effect==='overload')notes.push(battle.cooling?.[p]?`散热中重施，仅基础60，不强化、不刷新，保留${battle.cooling[p]}次对方进攻；自己的进攻不计次。`:actual.effectSkipped?'无散热，本次伤害＋70；战斗结束不再获得散热。':'无散热，本次伤害＋70至130；战斗继续获得散热，之后2次对方进攻受直接伤害×1.5。');
  if((battle.wind?.[p]??-1)>=0)notes.push(`本次消耗逆风蓄势${battle.wind[p]}层，伤害＋${battle.wind[p]*25}；0层也结束旧蓄势。`);
  if(battle.foresight?.[p])notes.push('本次消耗预判成功增益，伤害＋30。');
  if(skill.effect==='wind'&&!actual.effectSkipped)notes.push('进攻后重新进入逆风蓄势0层；每次猜拳落败积1层，最多2层。');
  if(skill.effect==='declare-hand'&&!actual.effectSkipped)notes.push('选择并公开宣告一个拳型，等待下次猜拳分出胜负。');
  if(skill.effect==='declared-strike'&&battle.declaredStrike?.[p])notes.push('用宣告拳型获胜，本次俯风截羽伤害＋55。');
  if(skill.effect==='predict'&&!actual.effectSkipped)notes.push(battle.prediction?.[p]?'保留已封存预判，不改选、不叠加。':'点击后秘密选择预判进攻或撤退，与本次技能一并封存。');
  if(battle.prediction?.[1-p])notes.push('对方的秘密预判将在本次行动结束后揭晓。');
  if(skill.effect==='evolve-root')notes.push(actual.evolved?`完整行动末进化为根冠鹿，成长扩容＋50（非治疗），剩余撤退${battle.remaining[p]} → ${actual.ownRetreat}，取得2次根劲；之后败北只失去投入的成体。`:'本次结算即结束战斗，不进化，根冠鹿保留；败北仍失去芽角鹿。');
  if(actual.transformed)notes.push(`伤害后转为${CARD[actual.transformed.to].name}，继承全部战斗状态；若战败，失去${CARD[actual.transformed.to].name}。`);
  if(actual.effectSkipped)notes.push(actual.reflectTriggered.some(Boolean)?'先完成反刺及死亡反应，本次战斗结束，附加效果不再触发。':actual.deathTriggered.some(Boolean)?'直接伤害使对方归零，先处理伏印；本招附加效果不再触发。':'伤害致胜后立即结算，附加效果不再触发。');
  else if(actual.lethal)notes.push('本次可击败对方，结束对局。');
  if(actual.selfDefeat)notes.push(actual.reflectTriggered.some(Boolean)?'警告：反刺及死亡反应后自己归零、对方仍存活，判负失卡。':actual.deathTriggered.some(Boolean)?'警告：死亡与殒爆结算后自己归零、对方仍存活，判负失卡。':'警告：行动后持续伤害会使自己HP归零，判负失卡。');
  if(actual.draw)notes.push(actual.reflectTriggered.some(Boolean)?'反刺及死亡反应后双方HP归零，本次平局，各自保留卡牌。':actual.deathTriggered.some(Boolean)?'殒爆后双方HP归零，本次判平局，各自保留卡牌。':'双方持续伤害同时归零，本次判平局，各自保留卡牌。');
  if(skill.effect==='drain')notes.push(actual.effectSkipped?'反刺与死亡反应后战斗结束，不再汲取回血；不能靠尚未兑现的治疗抵消致命反刺。':`按实际直接扣血${actual.drainBasis}×50%向下取整${actual.drainPotential}，自己实际恢复${actual.healing}HP；受缺失HP限制。盾、封伤暂存、旧伤、溢出、反刺及烙印不计入基数；先反刺和死亡反应，再回血，最后统一行动末。`);
  if(skill.effect==='heal'&&!actual.effectSkipped)notes.push(actual.healing===0?'当前已满血，本次回血为 0。':`实际回血 ${actual.healing}`);
  if(skill.effect==='delay'&&!actual.effectSkipped)notes.push(actual.delay===0?'对方剩余撤退已达上限，本次阻退为 0。':`对方剩余撤退＋${actual.delay}`);
  if(skill.effect==='charge'&&!actual.effectSkipped)notes.push(battle.charge?.[p]?'已有蓄势，不叠加。':'获得蓄势：下次裂风突袭＋30。');
  if(skill.effect==='shield'&&!actual.effectSkipped)notes.push(`获得护盾${skill.amount}，下次受击消耗、不叠加。`);
  if(skill.effect==='burst')notes.push(b.bonus?'本次消耗蓄势。':'尚未蓄势，本次基础伤害35。');
  if(skill.effect==='echo')notes.push(battle.echo?.[p]?`回响记录${battle.echo[p]}，取一半向下取整、最多＋30；本次使用后清除。`:'没有受伤记录，本次不追加伤害。');
  if(skill.effect==='desperate')notes.push(battle.hp[p]<=60?'绝境已生效。':'当前HP高于60，绝境未生效。');
  if(skill.effect==='pursuit')notes.push(battle.remaining[1-p]===1?'对方剩余撤退为1，本次追击伤害＋40；不阻止成功撤退。':`对方剩余撤退为${battle.remaining[1-p]}，未满足追击条件。`);
  if(['twin-healthy','twin-wounded'].includes(skill.effect))notes.push(`${battle.hp[1-p]*2>CARD[battle.cards[1-p]].hp?'对方高于半血，扬锋优势':'对方不高于半血，伏锋优势'}；本招${twinBloodBonus(battle,p,skill)?'伤害＋35至60':'未强化，基础25'}。只按进攻开始时判断，本次过半不重算。`);
  if(skill.effect==='twin-shift'&&['yangfengtang','fufengtang'].includes(battle.cards[p])&&!actual.effectSkipped&&!actual.lethal&&!actual.selfDefeat&&!actual.draw)notes.push(`转换后对方${actual.targetHp*2>CARD[battle.cards[1-p]].hp?'高于半血，扬锋优势':'不高于半血，伏锋优势'}；错锋相替基础15不享受血线强化。`);
  if(skill.effect==='death-ward'&&!actual.effectSkipped)notes.push(battle.deathUsed?.[p]?'本局挂印资格已用，本次只造成基础伤害，不刷新、不补次。':'本局仅挂印1次；当次行动末立即有效，随后2次任一方实际行动内HP归零时殒爆60。护盾与封伤可抵挡；成功撤退、投降和属性直胜不触发。');
  if(skill.effect==='reflect-ward'&&!actual.effectSkipped)notes.push(battle.reflectWard?.[p]?'已有反刺，保留旧状态，不叠加、不补次数。':'获得一次反刺：下次正数实际技能直接扣血100%反伤，最多50，致命仍触发；持续至触发或战斗结束。');
  for(const q of [0,1])if(actual.reflectTriggered[q])notes.push(`${name(q)}消耗反刺：实际直接扣血${actual.reflectBasis[q]}，原始反伤${actual.reflectRaw[1-q]}，护盾抵消${actual.reflectBlocked[1-q]}，实际反刺伤害${actual.reflectDamage[1-q]}；最终HP计入封伤、旧伤及死亡反应。`);
  if(skill.effect==='revive-ward'&&!actual.effectSkipped)notes.push('每战仅施放1次；本次行动末立即有效，之后HP归零时恢复至最大HP的50%，致命伤溢出不再扣除。伏印持续到触发或战斗结束，保留其他状态，不补行动。');
  for(const q of [0,1])if(actual.reviveTriggered[q])notes.push(`${name(q)}回生伏印触发，HP恢复至最大HP的50%（${actual.reviveHealing[q]}）；最终HP已计入本行动其余应结伤害。`);
  for(const q of [0,1])if(actual.deathTriggered[q])notes.push(`${name(q)}伏印触发；${name(1-q)}殒爆实际直接受伤${actual.deathDamage[1-q]}，最终HP已计入防护及旧伤。`);
  if(skill.effect==='burn'&&!actual.effectSkipped)notes.push(`${battle.burn?.[1-p]?'刷新':'施加'}余烬烙印：之后2次任一方行动结束各受15伤害，不叠加。`);
  if(skill.effect==='mark'&&!actual.effectSkipped)notes.push(battle.mark?.[1-p]===p?'对方已有自己的晶痕，不叠加。':'给对方留下1个晶痕。');
  if(skill.effect==='bite')notes.push(b.bonus?'本次消耗对方晶痕，伤害＋25。':'对方没有自己的晶痕，本次基础伤害40。');
  if(skill.effect==='weaken'&&!actual.effectSkipped)notes.push(`${battle.weaken?.[1-p]?'刷新':'施加'}攻击削弱25%，之后2次进攻，不叠加。`);
  if(skill.effect==='root-strike')notes.push(b.bonus?`本次消耗1次根劲，使用后剩${battle.root[p]-1}次。`:'没有根劲，本次基础伤害45。');
  if(skill.effect==='root'&&!actual.effectSkipped)notes.push(actual.ownRetreatAdded?`自己剩余撤退${battle.remaining[p]} → ${actual.ownRetreat}，获得2次根劲。`:battle.root?.[p]?'已有根劲，不刷新、不重复增加撤退。':'自己剩余撤退已达5，本次无法蓄能，仅造成伤害。');
  if(skill.effect==='seal'&&!actual.effectSkipped)notes.push(actual.cancelled[p]?`取消待结伤势${actual.cancelled[p]}，本次不获得封伤保护。`:battle.seal?.[p]?'已有封伤保护，不叠加、不刷新。':'获得封伤保护：下次直接伤害暂存一半，最多30；再次实际受伤时结清。');
  for(const q of [0,1]){
    if(actual.deferred[q])notes.push(`${name(q)}本次暂存${actual.deferred[q]}伤害，不是永久减伤。`);
    if(actual.settled[q])notes.push(`${name(q)}再次受伤，旧伤实际追加扣血${actual.settled[q]}。`);
  }
  for(const q of [0,1])if(actual.burnDamage[q])notes.push(`${name(q)}行动末烙印伤害 ${actual.burnDamage[q]}`);
  if(actual.burnSkipped)notes.push('本次立即结束，不再结算持续伤害。');
  const impact=`实际伤害 ${actual.damage}${skill.effect==='retreat-trade'?` · 对方剩余撤退 ${battle.remaining[1-p]} → ${actual.targetRetreat}`:''}${['heal','drain'].includes(skill.effect)?` · 实际回血 ${actual.healing}`:skill.effect==='delay'?` · 对方剩余撤退 +${actual.delay}`:''}`;
  const statePreview=actual.statusChanges?.flatMap(cue=>cue.changes.map(change=>`${cue.p===p?'自己':'对方'} · ${change.label}`))??[];
  const afterShield=Math.max(0,b.afterReduction-b.blocked);
  const immediate=afterShield-b.directDeferred;
  const baseCalculation=`基础${b.base}${b.percentBonus?`＋最大HP追加${b.percentBonus}`:''}${b.bonus-b.percentBonus?`＋强化${b.bonus-b.percentBonus}`:''}`;
  const grouped=b.affinity>1||['max-hp','retreat-trade','shield-strike','declared-strike'].includes(skill.effect)&&(b.elementMultiplier!==1||b.multiplier!==1||b.vulnerabilityMultiplier!==1);
  const calculation=`${grouped?`（${baseCalculation}）`:baseCalculation}${b.elementMultiplier!==1?`×属性倍率${b.elementMultiplier}`:''}${b.affinity>1?`×冒险克制${b.affinity}`:''}${b.multiplier!==1?'×削弱75%':''}${b.vulnerabilityMultiplier!==1?`×散热${b.vulnerabilityMultiplier}`:''}${b.multiplier!==1||b.vulnerabilityMultiplier!==1||b.affinity>1?`→统一向下取整${b.afterReduction}`:''}${b.blocked?`－护盾${b.blocked}`:''}${b.directDeferred?`－暂存${b.directDeferred}`:''}＝${immediate}${actual.damage<immediate?`；实际直接扣血受剩余HP限制为${actual.damage}`:''}${b.directSettled?`；旧伤另扣${b.directSettled}`:''}`;
  return `<div class="skill-choice"><button class="skill-button" data-action="attack" data-skill="${index}" aria-label="${skill.name}：${impact}${notes.length?'，'+notes.join(' '):''}"><em>${actual.damage}<small>实际直接伤害</small></em><strong>${skill.name}</strong><span class="skill-actual">${impact}</span><span class="skill-projection">对方最终HP：${battle.hp[1-p]} → ${actual.targetHp} · 自己最终HP：${battle.hp[p]} → ${actual.ownHp}</span>${statePreview.length?`<span class="skill-state-preview">${statePreview.map(text=>`<span>${esc(text)}</span>`).join('')}</span>`:''}${actual.selfDefeat?'<span class="skill-notice risk">警告：本次行动结束后自己战败，判负失卡</span>':actual.draw?'<span class="skill-notice">本次平局，双方保卡</span>':actual.lethal?'<span class="skill-notice lethal">本次可击败对方</span>':''}</button><details class="combat-details"><summary>查看${skill.name}的规则与计算</summary><span class="skill-base">基础：${skillText(skill)}</span><span class="skill-actual">${impact}</span><span class="skill-projection">${calculation}<br>对方最终HP：${battle.hp[1-p]} → ${actual.targetHp}${skill.effect==='shield-strike'||skill.effect==='leaf-shield'||skill.effect==='max-hp'||skill.effect==='heal'||skill.effect==='drain'||actual.burnDamage[p]||actual.deathDamage[p]||actual.reviveTriggered[p]||actual.reflectTriggered.some(Boolean)?` · 自己最终HP：${battle.hp[p]} → ${actual.ownHp}`:''}</span>${notes.map(note=>`<span class="skill-notice ${actual.selfDefeat?'risk':actual.lethal?'lethal':''}">${note}</span>`).join('')}</details></div>`;
}
function retreatButton(b,p){
  const r=resolveCombatAction(battleForViewer(b,p),p,{type:'retreat'}),burn=r.effects.burnDamage;
  const oldWound=r.effects.settled[p]?` · 再次受伤追加旧伤${r.effects.settled[p]}`:'';
  const revival=r.effects.reviveTriggered.map((v,q)=>v?` · ${name(q)}回生至${r.effects.reviveHealing[q]}HP，最终HP${r.state.hp[q]}`:'').join('');
  const note=r.finished?(r.winner===null?' · 本次平局':r.winner===p?' · 行动末伤害使对方归零，本次获胜':r.effects.deathTriggered.some(Boolean)?' · 警告：死亡与殒爆结算后自己仍败':' · 警告：行动后持续伤害会使自己归零判负'):burn.some(Boolean)?` · 烙印：${burn.map((n,q)=>n?`${name(q)}－${n}HP`:'').filter(Boolean).join('，')}`:'';
  return btn(`选择撤退 · ${b.remaining[p]} → ${r.state.remaining[p]}${note}${oldWound}${revival}${b.prediction?.[1-p]?' · 行动后揭晓对方预判':''}`,'retreat','ghost');
}
function privateTurn(m,p){
  if(m.phase==='select'){
    const count=m.mode==='point'?5:1;
    const visible=selectionCards(m.inventories[p],{element:selectionElement,sort:selectionSort,ascending:selectionAscending,selectedOnly,selectedIds:draft});
    const metric=selectionSort==='default'?null:METRICS[Number(selectionSort)];
    return `<div class="secret-heading"><h3>${name(p)} · 选择 ${count} 张出战卡</h3><span class="subtle">秘密选择 · 每张实际卡独立使用</span></div>${selectionTools(m,p,visible)}${draftOverview(m,p,count)}${presetTools(m,p,count)}<div class="selection-layout"><div>${visible.length?`<div class="collection-grid selection-grid">${visible.map(i=>`<div class="selection-tile">${selectionCard(m,i,p)}${metric?`<small class="selection-sort-value">${metric.name}<strong>${metric.read(CARD[i.cardId])}${metric.unit}</strong></small>`:''}${btn('预览技能','preview-card','ghost small',`data-card="${i.cardId}" aria-label="预览${CARD[i.cardId].name}技能"`)}</div>`).join('')}</div>`:`<div class="selection-empty"><p>当前筛选下没有卡牌。</p>${btn('清除筛选，查看全部卡牌','selection-clear','ghost')}</div>`}</div>${selectionPreview(m,p)}</div><div class="sticky-action"><span>已选 <b>${draft.length} / ${count}</b> 张${m.mode==='point'?'，封存后先公开双方阵容，再洗牌':''}</span>${btn('封存出战卡','submit-cards','',draft.length!==count?'disabled':'')}</div>`;
  }
  if(m.phase==='lineup-reveal')return lineupPreview(m);
  if(m.phase==='between'){
    const remaining=5-m.round, penalty=Math.ceil(remaining/2);
    return `<section class="panel center"><div class="eyebrow">第 ${m.round+1} 小局开始前 · ${name(p)} 的秘密决定</div><h2>${m.round===0?'五张谱印已封存':'下一次相逢，即将开始'}</h2><p>剩余 ${remaining} 张未出场卡。此时投降会随机输掉 ${penalty} 张；若双方都投降，整场平局且双方免罚。</p><p>下一张卡尚未公开。双方决定封存后一起公布。</p><div class="toolbar" style="justify-content:center">${btn('继续下一小局','decision','', 'data-value="continue"')}${btn(`投降 · 随机失去 ${penalty} 张`,'decision','danger','data-value="surrender"')}</div></section>${track(m,p)}`;
  }
  if(m.phase==='point')return `${pointBoard(m,p,m.point.revealed)}<section class="panel center"><div class="eyebrow">${name(p)} · 第 ${m.round+1} 小局${m.point.comparisons.length?' · 亮牌重比':''}</div><h3>请选择本次点数</h3><p>双方各选 0～6，总和对应下方编号，超过 6 循环；双方均出 0 时亮牌重比。</p><div class="options points">${POINT_NUMBERS.map(n=>`<button class="option" data-action="point" data-value="${n}" aria-label="选择点数 ${n}">${n}</button>`).join('')}</div>${btn('随机选择 0～6','random-point','ghost')}${metricStrip()}</section>`;
  if(m.phase==='rps')return `${battleBoard(m)}<section class="panel center"><div class="eyebrow">${name(p)} · 秘密出拳</div><h3>石头、剪刀、布</h3><p>双方选定后同时揭晓，只有胜者获得一次行动权。</p><div class="options">${[['rock','◉','石头'],['scissors','✂','剪刀'],['paper','▤','布']].map(([v,g,n])=>`<button class="option" data-action="rps" data-value="${v}" aria-label="出${n}"><b>${g}</b>${n}</button>`).join('')}</div></section>`;
  if(m.phase==='dice-choice')return diceTurn(m);
  if(m.phase==='battle-action'){
    const c=CARD[m.battle.cards[p]];
    return `${battleBoard(m)}<section class="panel"><div class="eyebrow">${name(p)} · 获得一次行动权</div><h3>进攻，或为撤退争取一步</h3>${rpsResult(m)}<div class="skills">${c.skills.map((s,i)=>skillButton(m.battle,p,s,i)).join('')}</div><div class="toolbar">${retreatButton(m.battle,p)}${btn('主动投降并失去当前卡','battle-surrender','danger',`data-player="${p}"`)}</div><p class="footnote">技能按钮按当前局势显示本次实际效果；伤害致胜后，后续附加效果不再触发。卡牌基础值保持不变。</p></section>`;
  }
  return '';
}
function comparisonView(comparison,pending=false){
  if(!comparison)return '';
  const points=`<p class="revealed-points" data-reveal-step="choices">${comparison.numbers.map((value,p)=>`<span>${name(p)} 出点 <strong>${value}</strong></span>`).join('')}</p>`;
  if(comparison.kind==='double-zero')return `<div class="comparison">${points}<p class="comparison-note">${pending?'&nbsp;':'本次不比较属性，双方当前卡牌已公开。'}</p>${metricStrip()}</div>`;
  const metric=METRICS[comparison.metric],tie=comparison.values[0]===comparison.values[1],winner=comparison.values[0]>comparison.values[1]?0:1;
  return `<div class="comparison">${points}<h3 data-reveal-step="metric">本次比拼 · ${metric.name}</h3><div class="comparison-values" data-reveal-step="values">${comparison.values.map((value,p)=>`<div class="${!pending&&!tie&&winner===p?'value-winner':''}"><small>${name(p)}</small><strong>${value}<span>${metric.unit}</span></strong><b>${pending?'&nbsp;':tie?'同分':winner===p?'较大 · 获胜':'失利'}</b></div>`).join('')}</div>${metricStrip(comparison.metric)}</div>`;
}
function sharedTurn(m){
  if(m.phase==='battle-replace')return `${battleBoard(m)}<section class="panel center"><h3>本次交锋结束 · 准备补位</h3>${actionFeedback(m)}${teamClashSummary(m)}<p>留场者的血量、状态与开场护盾保留；退场方补位后重新猜拳。</p>${btn('继续并选择下一张出战卡','advance')}</section>`;
  if(m.phase==='lineup-reveal')return lineupPreview(m);
  if(m.phase==='battle-reveal')return `${battleBoard(m)}<section class="panel center"><h3>${m.adventure?'双方亮牌 · 冒险挑战':'双方亮牌 · 互不克制'}</h3><p>${m.adventure?'属性克制伤害 ×1.5':'独立对局状态已初始化为满血和基础撤退点数。'}</p>${btn('开始猜拳','advance')}</section>`;
  if(m.phase==='rps-result')return `${battleBoard(m)}<section class="panel center"><h3 data-reveal-step="outcome">猜拳揭晓 · ${name(m.battle.actor)} 获胜</h3>${rpsResult(m)}${btn(m.battle.actor===0&&m.controls[0]==='human'?'选择本次行动':'进入胜者行动','advance')}</section>`;
  if(m.phase==='rps-tie')return `${battleBoard(m)}<section class="panel center"><h3 data-reveal-step="outcome">猜拳平手 · 重新出拳</h3>${rpsResult(m)}${btn('重新猜拳','advance')}</section>`;
  if(m.phase==='battle-turn')return `${battleBoard(m)}<section class="panel center"><h3>${name(m.battle.last.player)} 的行动结束</h3>${rpsResult(m)}${actionFeedback(m)}${btn('进入下一轮猜拳','advance')}</section>`;
  if(m.phase==='point-tie'){
    const pending=pointPresentation?.match===m;
    return `${pointBoard(m,0,true)}<section class="panel center">${pointResultBanner(pending?'':'比拼平手 · 双方卡牌已公开')}${comparisonView(m.point.comparisons.at(-1),pending)}<div data-point-after ${pending?'class="point-after-pending" inert aria-hidden="true"':''}><p>使用当前两张卡重新选点，直到分出胜负。</p>${btn('使用原卡重新选点','advance')}</div></section>`;
  }
  if(m.phase==='round-result')return pointRoundResult(m);
  if(m.phase==='dice-choice')return diceTurn(m);
  if(m.phase==='battle-action')return `${battleBoard(m)}<section class="panel center"><h3>${name(m.battle.actor)} 正在选择行动</h3>${rpsResult(m)}<p>本次只有猜拳胜者执行一次进攻或撤退。</p></section>`;
  const board=m.mode==='battle'&&m.battle?battleBoard(m):m.mode==='point'&&m.phase==='point'?pointBoard(m,0,m.point.revealed):'';
  return `${board}<div class="loading" role="status">群岛 AI 正在思考…${m.controls[0]==='human'?'<small>你的选择已封存，双方完成后同时揭晓。</small>':''}</div>`;
}
function pointRoundResult(m){
  const r=m.rounds.at(-1);
  const pending=pointPresentation?.match===m;
  const canChoose=m.controls[0]==='human'&&(m.phase==='round-result'||m.decisions[0]===null);
  const penalty=Math.ceil((5-m.round)/2);
  const controls=m.round===5?btn('查看整场结果','advance'):canChoose?`<div class="toolbar" style="justify-content:center">
    ${btn('继续下一小局<span data-next-round-seconds></span>','decision','','data-value="continue"')}
    ${btn(`投降 · 随机失去 ${penalty} 张`,'decision','danger','data-value="surrender"')}
  </div>`: '<p class="subtle">等待双方确认下一小局…</p>';
  return `${pointBoard(m,0,true)}<section class="panel center">${pointResultBanner(pending?'':r.kind==='same'?'同一种异兽 · 直接跳过':`${name(r.winner)} 获胜`)}${comparisonView(r.comparison,pending)}<div data-point-after ${pending?'class="point-after-pending" inert aria-hidden="true"':''}><p>${r.kind==='same'?'双方各自保留卡牌，本局已计入进度。':'胜者保留自己的卡，并获得对方本次出场卡。两张出场卡均不再参与后续小局。'}</p>${controls}${track(pending?pointPresentation.before:m)}</div></section>`;
}
function finalView(m){
  const transfers=m.expedition?m.transfers.map(t=>`${name(t.from)}：${CARD[t.cardId].name}（${t.reason}，本节点退场）`):m.transfers.map(t=>`${name(t.from)} → ${name(t.to)}：${CARD[t.cardId].name}（${t.reason}）`);
  return `<section class="panel center"><div class="eyebrow">ENCOUNTER COMPLETE · 对局已结算</div><div data-match-outcome><div class="result-title ${m.winner===null?'draw':''}">${m.reason?.startsWith('撤退成功')?'撤退成功，双方保卡':m.winner===null?'整场平局':`${name(m.winner)} 胜利`}</div><p data-feedback-result>${esc(m.reason)}${m.winner!==null?`<br>${name(1-m.winner)} 失败`:''}</p></div>${m.mode==='point'?`${track(m,0)}<p class="footnote">以上 √ / × 以${name(0)}视角显示；${name(1)}的胜负相反。＝ 代表同卡跳过。</p>`:`${battleBoard(m)}${rpsResult(m)}${actionFeedback(m)}`}<div class="transfer-list" data-match-outcome data-feedback-transfer>${transfers.length?transfers.map(esc).join('<br>'):'本场没有发生卡牌转移，双方保留原卡。'}</div><div class="toolbar" style="justify-content:center">${adventureScene?btn('结算节点并返回路线','adventure-settle'):`${btn('返回对局大厅','finish-home')}${btn('查看收藏','finish-collection','ghost')}`}</div></section>`;
}
function flowOptions(){return {autoAdvance:store.autoAdvance,paused,dialogOpen:!!document.querySelector('dialog[open], .log[open], .lineup-reference[open], .combat-details[open]'),hidden:document.hidden};}
function flowControls(m){
  if(m.status!=='active')return '';
  const pending=pointPresentation?.match===m;
  const status=flowStatus(m);
  return `<div class="flow-controls" ${pending?'style="visibility:hidden" inert aria-hidden="true"':''}><div class="toolbar">${btn('自动推进','auto-toggle',`ghost small ${store.autoAdvance?'enabled':''}`,`role="switch" aria-checked="${store.autoAdvance}"`)}${btn(paused?'继续自动处理':'暂停自动处理','pause','ghost small',`aria-pressed="${paused}"`)}</div><small role="status">${status}</small></div>`;
}
function flowStatus(m){
  const options=flowOptions(),step=scheduledStep(m,options);
  return paused?'已暂停自动处理，可手动操作。':options.dialogOpen?'正在查看内容，自动处理已暂停。':m.phase==='lineup-reveal'&&!m.lineupReady[0]&&m.controls[0]==='human'?'查看阵容后请手动确认，不会自动洗牌。':step?.kind==='next-round'?'倒计时结束后进入下一小局，也可提前确认。':step?.kind==='advance'?`约 ${step.delay/1000} 秒后继续，也可点击下方按钮。`:step?.kind==='ai'?'等待 AI 提交。':expectedPlayers(m).includes(0)?'等待你的选择，不会自动提交。':'手动推进：点击下方按钮继续。';
}
function matchView(){
  const m=store.match;
  if(!m){route='home';return home();}
  const publicMatch=pointPresentation?.match===m?pointPresentation.before:m;
  const myTurn=expectedPlayers(m).includes(0)&&m.controls[0]==='human';
  const battleView=m.mode==='battle'&&m.battle&&m.phase!=='select';
  const tools=(adventureScene?btn('暂停并返回路线','adventure-map','ghost small'):'')+(!adventureScene&&canLeaveSelection(m)?btn('返回对局大厅','home','ghost small'):'')+(battleView?btn(store.battleCompact?'切换完整视图':'切换紧凑视图','battle-layout','ghost small',`aria-pressed="${store.battleCompact}"`):'')+(m.status==='active'?btn(m.controls[0]==='ai'?'恢复自己操作':'暂离 / AI代出','control','ghost small')+(battleView&&m.phase!=='battle-replace'?btn('投降','battle-surrender','danger small'):''):'');
  const content=m.status==='finished'?finalView(m):pointRoundPending(m)?pointRoundResult(m):myTurn?privateTurn(m,0):sharedTurn(m);
  return `<main class="wrap ${battleView?'battle-match':'point-match'} ${battleView&&store.battleCompact?'compact':''}"><div class="match-head"><div><div class="eyebrow">${m.mode==='battle'?'相性决斗 / BATTLE':'衡量试炼 / POINT DUEL'}</div><h2>${m.status==='finished'?'对局结果':m.mode==='battle'?(m.expedition?'冒险小队战':'相性决斗'):m.phase==='lineup-reveal'?'衡量试炼 · 阵容展示':`衡量试炼 · ${Math.min(m.phase==='round-result'?m.round:m.round+1,5)} / 5`}</h2></div><div class="match-tools">${tools}</div></div>${adventureScene?`<div class="banner" role="status"><strong>冒险第${store.adventure.node.floor}层 · ${NODE_LABELS[store.adventure.node.type]}</strong><span>${esc(store.adventure.enemyBuff)}</span></div>`:''}${adventureMechanismsView(m)}${adventureQueueView(m)}${scoreboard(publicMatch)}${flowControls(m)}${battleView&&store.battleCompact&&m.status==='active'?`<div class="combat-layout">${content}</div>`:content}${lineupReference(publicMatch)}<details class="log" ${readingOpen.log?'open':''}><summary>查看已公开的对局记录（${publicMatch.history.length}）</summary><ol>${publicMatch.history.map(t=>`<li>${esc(t)}</li>`).join('')}</ol></details></main>`;
}
const hasRevealSequence=cues=>cues.some(({kind})=>kind==='rps-hands'||kind==='point-numbers');
function presentPointResult(before,match,cues,destination){
  const delay=pointResultDelay(cues);
  if(delay===null||typeof document.createElement!=='function')return cues;
  const index=cues.findIndex(({kind})=>kind==='point-result');
  const pending={before,match};
  pointPresentation=pending;
  setTimeout(()=>{
    if(pointPresentation!==pending)return;
    pointPresentation=null;
    if(route!==destination||(destination==='tutorial'?store.tutorial.match:store.match)!==match)return;
    if(destination==='match')revealPointResult(cues.slice(index));
    else render({cues:cues.slice(index)});
    if(destination==='match')setTimeout(()=>{
      if(store.match===match)maybeOpenEasterEgg();
    },POINT_RESULT_PULSE_MS);
  },delay);
  return cues.slice(0,index);
}
function revealPointResult(cues){
  const template=document.createElement('template');
  template.innerHTML=matchView();
  const next=template.content;
  const banner=document.querySelector('[data-point-result]');
  const updated=next.querySelector('[data-point-result]');
  banner.textContent=updated.textContent;
  banner.removeAttribute('aria-hidden');
  banner.setAttribute('role','status');
  const cells=document.querySelectorAll('.comparison-values > div');
  next.querySelectorAll('.comparison-values > div').forEach((cell,index)=>{
    cells[index].className=cell.className;
    cells[index].querySelector('b').textContent=cell.querySelector('b').textContent;
  });
  const note=document.querySelector('.comparison-note');
  if(note)note.textContent=next.querySelector('.comparison-note').textContent;
  for(const selector of ['.flow-controls','[data-point-after]','.lineup-reference','.log']){
    const current=document.querySelector(selector),replacement=next.querySelector(selector);
    if(current&&replacement){
      if(current.matches('details'))replacement.open=current.open;
      current.replaceWith(replacement);
    }
  }
  const oldScore=document.querySelector('.scoreboard');
  const score=next.querySelector('.scoreboard');
  oldScore.replaceWith(score);
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
    for(const [selector,delay] of [['[data-point-result]',0],['.score',80],['[data-point-after]',240]]){
      document.querySelector(selector)?.animate([{opacity:0},{opacity:1}],{duration:280,delay,fill:'backwards',easing:'ease-out'});
    }
  }
  scheduleAI();
  feedback.show(cues,()=>store.effectsEnabled);
}
function render({resetReading=false,cues=[],showCards=false}={}){
  journeyFeedback.clear();
  if(!adventureScene&&window.history?.replaceState){
    const hash=route==='supply'?'#supply':'';
    if(window.location.hash!==hash)window.history.replaceState(null,'',window.location.pathname+window.location.search+hash);
  }
  feedback.clear();
  syncMusic();
  if(resetReading)readingOpen={log:false,lineup:false};
  else for(const [key,selector] of [['log','.log'],['lineup','.lineup-reference']]){const node=document.querySelector(selector);if(node)readingOpen[key]=node.open;}
  app.innerHTML=`<div class="shell">${route==='tutorial'?'':header()}${storageFailed?`<div class="save-warning" role="alert"><span>存档未能写入浏览器，当前修改仅保留在本页，刷新可能丢失。</span>${btn('重试保存','retry-save','ghost small')}</div>`:''}${diceSaveBlocked?'<main class="wrap panel"><h2>骰点正在等待存档写入</h2><p>请重试保存后继续，当前结果会保留。</p></main>':route==='tutorial'?renderTutorial(store.tutorial,playedCard,audioControls(),pointPresentation?.match===store.tutorial.match,store.supply,store.players[0].cards):route==='match'?matchView():route==='home'?home():route==='supply'?supplyView():catalog()}${footer()}</div>`;scheduleAI();
  if(cues.length&&matchMedia('(max-width: 760px)').matches){
    if(hasRevealSequence(cues))document.querySelector('[data-reveal-step="choices"]')?.scrollIntoView({block:'center',behavior:'instant'});

  }
  if(showCards)document.querySelector('[data-tutorial-combat]')?.scrollIntoView({block:'center',behavior:'instant'});
  if(!diceSaveBlocked)feedback.show(cues,()=>store.effectsEnabled);
  supplyAnimate=false;
}
function send(action){
  if(leavingAdventure)return;
  if(pointPresentation?.match===store.match)return;
  if(diceSaveBlocked)return toast('请先重试保存，再继续当前骰点。');
  try{
    const before=store.match;
    store.match=dispatch(before,action);
    const cues=presentPointResult(before,store.match,matchFeedback(before,store.match),'match');
    if(!adventureScene)store.players.forEach((p,i)=>p.cards=structuredClone(store.match.inventories[i]));
    draft=selectionDraft(store.match);
    if(store.match.phase!=='select'||store.match.selections[0]!==null){
      delete store.match.selectionDraft;
      if(!adventureScene)delete store.selectionDrafts[store.match.mode];
      draftNotice='';
    }
    const saved=save();
    if(!saved&&(before.phase==='dice-choice'||store.match.phase==='dice-choice')){
      diceSaveBlocked=true;
      pendingDiceFeedback=cues;
    }
    render({cues});
    if(adventureScene&&saved)journeyFeedback.show(relayFeedbackCues(before,store.match));
    if(!diceSaveBlocked&&action.player===0&&before.controls[0]==='human'&&before.phase===store.match.phase&&['rps','point'].includes(action.type)){
      interactionFeedback('commit');
    }
    if(before.phase!==store.match.phase){
      if(store.match.phase==='lineup-reveal')window.scrollTo(0,0);
      else if(!hasRevealSequence(cues)&&store.match.mode==='battle'&&store.battleCompact)document.querySelector('.combat-layout')?.scrollIntoView({block:'start'});
    }
    if(!pointPresentation)maybeOpenEasterEgg();
  }catch(error){toast(error.message);}
}
function scheduleAI(){
  clearTimeout(timer);clearTimeout(countdownTimer);
  if(pointCountdown&&pointCountdown.deadline!==null){
    pointCountdown.remaining=Math.max(0,pointCountdown.deadline-Date.now());
    pointCountdown.deadline=null;
  }
  if(diceSaveBlocked||pendingAdventureExit)return;
  const m=store.match;
  if(route!=='match')return;
  if(pointPresentation?.match===m)return;
  const status=document.querySelector('.flow-controls [role="status"]');if(status&&m?.status==='active')status.textContent=flowStatus(m);
  const step=scheduledStep(m,flowOptions());
  const count=document.querySelector('[data-next-round-seconds]');
  if(count)count.textContent='';
  const round=pointRoundPending(m)?m.rounds.at(-1):null;
  if(pointCountdown?.round!==round)pointCountdown=null;
  if(!step)return;
  let delay=step.delay;
  if(step.kind==='next-round'){
    pointCountdown??={round,remaining:delay,deadline:null};
    delay=pointCountdown.remaining;
    pointCountdown.deadline=Date.now()+delay;
    if(count){
      const update=()=>{
        const remaining=Math.max(0,pointCountdown.deadline-Date.now());
        const seconds=Math.ceil(remaining/1000);
        count.textContent=`（${seconds}s后自动进入）`;
        if(seconds>0)countdownTimer=setTimeout(update,remaining-(seconds-1)*1000);
      };
      update();
    }
  }
  timer=setTimeout(()=>{
    if(store.match!==m||route!=='match')return;
    const current=scheduledStep(m,flowOptions());
    if(!current||current.kind!==step.kind||current.player!==step.player)return;
    if(step.kind==='next-round'&&count)count.textContent='（0s后自动进入）';
    const action=step.kind==='next-round'?{type:'next-round-timeout'}:step.kind==='advance'?{type:'advance'}:aiAction(m,step.player);
    if(action)send(action);
  },delay);
}
function start(mode){
  try{
    const current=store.match;
    if(current?.status==='active'&&!canLeaveSelection(current))return toast('本场已封存，请先完成当前对局。');
    if(canLeaveSelection(current))saveDraft();
    if(canLeaveSelection(current)&&current.mode===mode){store.match.difficulty=normalizeDifficulty(store.difficulty);}
    else{store.match=createLocalMatch(mode,store.players,store.difficulty);store.match.selectionDraft=store.selectionDrafts[mode];}
    draft=selectionDraft(store.match);store.match.selectionDraft=[...draft];store.selectionLobby=false;route='match';previewCardId=null;paused=false;
    selectionElement='全部';selectionSort='default';selectionAscending=false;selectedOnly=false;draftOverviewOpen=false;draftNotice=draft.length?'已恢复未封存的选卡。':'';presetsOpen=false;
    save();render({resetReading:true});window.scrollTo(0,0);
  }catch(e){toast(e.message);}
}
document.addEventListener('input',event=>{
  if(leavingAdventure)return;
  const target=event.target;
  const action=target.dataset?.action;
  if(action!=='music-volume'&&action!=='effects-volume')return;
  const kind=action==='music-volume'?'music':'effects';
  const value=Number(target.value);
  store[`${kind}Volume`]=value;
  const output=document.querySelector(`[data-volume-output="${kind}"]`);
  if(output)output.textContent=`${value}%`;
  feedback.setVolume(store.effectsVolume);
  journeyFeedback.sync();
  syncMusic(event.isTrusted);
  save();
});
document.addEventListener('click',event=>{
  const target=event.target.closest('[data-action]');
  if(leavingAdventure)return;
  if(audioMenuOpen&&!event.target.closest('.audio-controls'))setAudioMenu(false);
  if(target?.dataset.action==='audio-menu'){
    setAudioMenu(!audioMenuOpen);
    if(event.isTrusted){
      if(store.effectsEnabled)feedback.unlock();
      syncMusic(true);
    }
    return;
  }
  if(target?.dataset.action==='effects-toggle'){
    store.effectsEnabled=!store.effectsEnabled;
    journeyFeedback.sync();
    target.setAttribute('aria-pressed',String(store.effectsEnabled));
    save();
    if(!store.effectsEnabled)feedback.stopAudio();
    else if(event.isTrusted)feedback.unlock();
    return;
  }
  if(event.isTrusted&&store.effectsEnabled&&!event.target.closest('a[href]')){feedback.unlock();if(adventureScene)journeyFeedback.unlock();}
  if(target?.dataset.action==='music-toggle'){
    store.musicEnabled=!store.musicEnabled;
    target.setAttribute('aria-pressed',String(store.musicEnabled));
    save();
    syncMusic(event.isTrusted);
    return;
  }
  if(event.isTrusted)syncMusic(true);
  if(!target||target.disabled)return;
  const a=target.dataset.action,m=store.match,p=0;
  if(pendingAdventureExit&&!['retry-save','close-dialog','close-card','zoom'].includes(a))return toast('请先重试保存节点结果。');
  if(adventureScene&&a==='adventure-map')return returnToAdventure();
  if(adventureScene&&a==='adventure-lobby')return returnToAdventure(false,links.home);
  if(adventureScene&&a==='adventure-codex')return returnToAdventure(false,links.codex);
  if(adventureScene&&a==='adventure-collection')return returnToAdventure(false,links.collection);
  if(adventureScene&&a==='adventure-settle')return returnToAdventure(true);
  if(adventureScene&&a==='help'){modal('冒险节点规则','<p>冒险节点AI固定高难度。新版战斗普通／精英／终点最多投入2／3／5个单位，NPC3／4／6张且出场顺序公开固定。留场者状态、护盾和每战一次记录不因换对手刷新；撤退不返还名额。克制只使技能直接伤害×1.5，不直接判胜；战斗HP沿用冒险伤势，临时状态重新初始化。</p><p>拼点仍按五小局与六项数值比较，冒险比较强化单独显示；无论是否上场均算一次休息。双生／进化只检查本次小队。</p><p>赢失卡只影响本次冒险小队。挑战结束后点击“结算节点并返回路线”；暂停返回不结算、不放弃。途中卡不带出，通关5包，每包一次现有抽取。新版每实际击败／赢取一张卡结算10金币，NPC撤退不计金币及赢卡。小队最多8张，拼点结束后统一整理新卡；商人消费，冒险结束清空金币。</p>');return;}
  if(a==='supply-skip'){feedback.stopAudio();supplyPresentation?.skip();return;}
  if(a==='supply-next'){supplyPresentation?.next();return;}
  if(supplyPresentation)return;
  if(supplyPending&&!['retry-save','close-dialog','close-card','zoom'].includes(a))return toast('请先重试保存当前补给操作，再继续。');
  if(supplyBusy&&a.startsWith('supply-'))return;
  if(a==='supply'){route='supply';render();window.scrollTo(0,0);return;}
  if(a.startsWith('supply-')){
    try{
      if(a==='supply-tab'){supplyTab=target.dataset.tab;supplySelected=[];render();return;}
      if(a==='supply-tier'){supplyTier=target.dataset.tier;render();return;}
      if(a==='supply-draw')return commitSupply(drawSupply(store,Number(target.dataset.count)),{reveal:true});
      if(a==='supply-exchange'){
        const c=CARD[target.dataset.card];if(!c)return;
        supplyConfirm={kind:'exchange',cardId:c.id};
        modal(`兑换${c.name}？`,`<p>消耗 <b>${EXCHANGE_COST[c.tier]} 片</b>通用残页，获得一张${c.name}。当前持有 ${store.players[0].cards.filter(i=>i.cardId===c.id).length} 张。兑换不会改变连续残页计数。</p>`,'supply-confirm-exchange','确认兑换');return;
      }
      if(a==='supply-confirm-exchange'){
        if(supplyConfirm?.kind!=='exchange')return;
        const next=exchangeCard(store,supplyConfirm.cardId);document.querySelector('#dialog').close();
        return commitSupply(next,{reveal:true});
      }
      if(a==='supply-species-lock'){
        const id=target.dataset.card,locking=Number(target.dataset.delta)>0;
        const locks=new Set(store.supply.locked),instance=store.players[0].cards.find(i=>i.cardId===id&&locks.has(i.id)!==locking);
        if(instance)return commitSupply(toggleSupplyLock(store,instance.id));return;
      }
      if(a==='supply-quantity'){
        if(supplyBatch)return;
        const id=target.dataset.card,group=recycleGroups(store).find(g=>g.cardId===id);if(!group)return;
        const quantity=group.unlocked.filter(i=>supplySelected.includes(i.id)).length+Number(target.dataset.delta);
        const ids=selectRecycleCount(store,id,quantity);
        supplySelected=[...supplySelected.filter(instance=>!group.unlocked.some(i=>i.id===instance)),...ids];render();
        const control=document.querySelector(`[data-action="supply-quantity"][data-card="${id}"][data-delta="${quantity===0?'1':quantity===group.unlocked.length?'-1':target.dataset.delta}"]`);control?.focus({preventScroll:true});return;
      }
      if(a==='supply-species-pick'){
        if(!supplyBatch)return;
        const id=target.dataset.card,group=recycleGroups(store).find(g=>g.cardId===id);if(!group)return;
        const picked=group.unlocked.some(i=>supplySelected.includes(i.id));
        supplySelected=[...supplySelected.filter(instance=>!group.unlocked.some(i=>i.id===instance)),...(picked?[]:selectRecycleSurplus(store,supplyKeep,id))];render();return;
      }
      if(a==='supply-clear'){supplySelected=[];render();return;}
      if(a==='supply-duplicates'){
        if(!supplyBatch)return;
        supplySelected=selectRecycleSurplus(store,supplyKeep);render();return;
      }
      if(a==='supply-recycle'){
        const ids=supplyBatch?supplySelected:supplySelected.filter(id=>store.players[0].cards.some(i=>i.id===id&&i.cardId===target.dataset.card));
        const q=recycleQuote(store,ids);supplyConfirm={kind:'recycle',ids:[...ids]};
        const amounts=new Map();for(const i of q.cards)amounts.set(i.cardId,(amounts.get(i.cardId)??0)+1);
        modal('确认回收这些谱印？',`<p>将销毁 ${q.cards.length} 张卡牌，获得 <b>${q.amount} 片</b>通用残页。此操作不可撤销。</p><ul>${[...amounts].map(([id,count])=>`<li>${CARD[id].name} × ${count} 张</li>`).join('')}</ul>${q.lastSpecies.length?`<p><b>将失去以下异兽的最后副本：</b>${q.lastSpecies.map(id=>CARD[id].name).join('、')}。图鉴发现记录仍保留。</p>`:''}${q.remaining<5?'<p><b>回收后不足五张，将无法参加拼点。</b></p>':''}${q.evolutionAffected?'<p>包含芽角鹿或根冠鹿，请确认是否影响持卡进化配套。</p>':''}`,'supply-confirm-recycle','确认销毁并回收');return;
      }
      if(a==='supply-confirm-recycle'){
        if(supplyConfirm?.kind!=='recycle')return;
        const next=recycleCards(store,supplyConfirm.ids);document.querySelector('#dialog').close();return commitSupply(next);
      }
    }catch(error){toast(error.message);}return;
  }
  if(a==='egg-next'){
    if(Date.now()<eggAdvanceAt)return;
    const next=nextEasterEgg(store.easterEgg,Number(target.dataset.step));
    if(next!==store.easterEgg){store.easterEgg=next;save();showEasterEgg();}return;
  }
  if(a==='egg-pause')return pauseEasterEgg();
  if(a==='egg-finish')return finishEasterEgg();
  if(a==='egg-resume'&&store.easterEgg?.status==='paused'){store.easterEgg.status=store.easterEgg.step===5?'fireworks':'active';save();showEasterEgg();return;}
  if(a==='close-dialog'){document.querySelector('#dialog').close();return;}
  if(a==='close-card'){document.querySelector('#card-dialog').close();return;}
  if(a==='dismiss-release'){delete store.releaseNotice;save();render();return;}
  if(a==='retry-save'){
    if(pendingAdventureExit)return returnToAdventure();
    if(supplyPending){const {candidate,reveal}=supplyPending;return commitSupply(candidate,{reveal});}
    const saved=save();
    const cues=saved?pendingDiceFeedback:[];
    if(saved)pendingDiceFeedback=[];
    render({cues});
    if(saved)toast('已成功写入浏览器存档。');
    return;
  }
  if(a==='zoom')return openCard(target.dataset.card);
  if(a==='tutorial-open')return openTutorial();
  if(a==='tutorial-supply-open'){if(store.match?.status==='active')return toast('请先完成当前对局，再开始抽卡教学。');store.tutorial=beginTutorialLesson(store.tutorial,'supply');route='tutorial';save();render();window.scrollTo(0,0);return;}
  if(a==='tutorial-supply-draw'){try{return commitSupply(drawTutorialSupply(store,Number(target.dataset.step)),{reveal:true});}catch(error){toast(error.message);return;}}
  if(a==='tutorial-supply-done')return sendTutorial({type:'supply-done',completedSteps:store.supply.tutorialDraws});
  if(a==='tutorial-begin'){store.tutorial=beginTutorialLesson(store.tutorial);route='tutorial';document.querySelector('#dialog').close();save();render();window.scrollTo(0,0);return;}
  if(a==='tutorial-skip'){store.tutorial=newTutorial('skipped');document.querySelector('#dialog').close();save();render();return;}
  if(a==='tutorial-pause'){store.tutorial.status='paused';route='home';save();render();window.scrollTo(0,0);return;}
  if(route==='tutorial'){
    const type=a.replace(/^tutorial-/,''),action={type};
    if(type==='choose')action.id=target.dataset.instance;
    if(type==='rps')action.value=target.dataset.value;
    if(type==='point')action.value=Number(target.dataset.value);
    if(type==='attack')action.skill=Number(target.dataset.skill);
    if(a.startsWith('tutorial-'))sendTutorial(action);
    return;
  }
  if(a==='battle-status'){const status=combatStatuses(m.battle,Number(target.dataset.player),0).find(s=>s.id===target.dataset.kind);if(status)modal(status.label,`<p>${esc(status.detail)}</p>`);return;}
  if(a==='battle-layout'){store.battleCompact=!store.battleCompact;save();render();document.querySelector('.battle-match')?.scrollIntoView({block:'start'});return;}
  if(a==='save-preset'){
    if(m?.phase!=='select'||m.selections[0]!==null)return;
    const modeName=m.mode==='point'?'拼点阵容':'战斗方案';
    modal('保存常用阵容',`<p>按异兽种类与张数保存，下次匹配当前持有的副本，不会自动封存出战。</p><p>${draft.map(id=>CARD[m.inventories[0].find(i=>i.id===id).cardId].name).join(' · ')}</p><label class="preset-name-label" for="preset-name">阵容名称<input id="preset-name" maxlength="20" value="${modeName} ${store.lineupPresets.filter(s=>s.mode===m.mode).length+1}" autocomplete="off"></label>`,'confirm-save-preset','保存阵容');return;
  }
  if(a==='confirm-save-preset'){
    try{const preset=createPreset(crypto.randomUUID(),document.querySelector('#preset-name').value,m.mode,m.inventories[0],draft);store.lineupPresets.push(preset);if(!save()){store.lineupPresets.pop();render();return;}presetsOpen=true;document.querySelector('#dialog').close();render();toast('已保存常用阵容。');}catch(error){toast(error.message);}return;
  }
  if(a==='load-preset'){
    const preset=store.lineupPresets.find(s=>s.id===target.dataset.preset&&s.mode===m?.mode);
    if(!preset||m.phase!=='select'||m.selections[0]!==null)return;
    const result=resolvePreset(preset,m.inventories[0]);draft=result.ids;
    draftNotice=result.missing.length?`已载入 ${draft.length} 张，缺少 ${result.missing.length} 张：${result.missing.map(id=>CARD[id].name).join('、')}。`:`已载入“${preset.name}”，请检查后封存。`;
    selectionElement='全部';selectedOnly=false;saveDraft();render();return;
  }
  if(a==='delete-preset'){store.lineupPresets=store.lineupPresets.filter(s=>s.id!==target.dataset.preset);const saved=save();render();if(saved)toast('已删除常用阵容，当前选卡保留。');return;}
  if(a==='preview-card'){
    previewCardId=target.dataset.card;
    render();
    const preview=document.querySelector('.selection-preview');
    if(matchMedia('(max-width: 800px)').matches)preview?.scrollIntoView({block:'start'});
    interactionFeedback('inspect',preview);
    return;
  }
  if(a==='auto-toggle'){store.autoAdvance=!store.autoAdvance;save();render();return;}
  if(a==='pause'){paused=!paused;render();return;}
  if(a==='selection-element'){selectionElement=target.dataset.value;render();return;}
  if(a==='selection-direction'){selectionAscending=!selectionAscending;render();return;}
  if(a==='selection-clear'){selectionElement='全部';selectedOnly=false;render();return;}
  if(a==='remove-draft'){
    const id=target.dataset.instance;
    const restoreFocus=document.activeElement===target;
    draft=draft.filter(instance=>instance!==id);
    draftNotice='';saveDraft();render();
    selectionFeedback(id,false,false,restoreFocus);
    return;
  }
  if(a==='help'){modal('谱印对决 · 玩法说明','<p><b>玩家对 AI：</b>你初始持有五属性各一张低阶卡，AI持有当前全卡池、每种一张。你只操作自己一侧，AI 自动选卡、选点和出拳；双方完成选择后同时揭晓。拼点在普通平手前隐藏 AI 的当前卡。</p><p><b>战斗：</b>秘密选一张并同时亮牌。火→草→岩→风→水→火，克制直接判胜；中立时秘密猜拳，胜者进攻或撤退。撤退剩余点数减到 0 判平局。</p><p><b>拼点：</b>双方先秘密封存五张，同时公开阵容；确认后分别打乱。小局开始只直接展示自己的卡，对方的当前卡仍保密。秘密选 0～6 或随机，双方揭晓后，点数总和对应下方编号，超过 6 循环；双方均出 0 时直接判本次平手，亮牌后用原卡重新选点，不推进小局、不交换卡牌。编号依次为：1名字、2最大HP、3基础撤退、4最高基础伤害、5身高、6体重。平手亮牌后用原卡重选，同卡跳过。</p><p><b>收藏：</b>胜者拿走败者当前卡。拼点投降按剩余5/4/3/2/1张随机罚3/2/2/1/1张；双方在小局之间秘密决定，一起公布。</p><p><b>技能：</b>回血不超过最大HP；阻退增加对方本局剩余撤退，上限暂为基础值＋2。伤害致胜后立即结算。持续伤害在任一方实际行动结束时触发，首次施加从下次行动起，猜拳不触发；直接击败或撤退成功立即结束，免除后续持续伤害。</p><p>你可以暂离并由 AI 接管自己一侧，随后恢复操作。对手始终由 AI 控制；真实联网掉线与重连留待联网阶段。</p>');return;}
  if(['home','codex','collection'].includes(a)){
    if(canLeaveSelection(m)){store.selectionLobby=true;saveDraft();route=a;filter='全部';render();window.scrollTo(0,0);return;}
    if(m?.status==='active'){if(a==='home'){route='match';render();}else toast('本场对局进行中，结束后可查看图鉴与收藏。');return;}
    route=a;filter='全部';render();window.scrollTo(0,0);return;
  }
  if(a==='resume-selection'&&canLeaveSelection(m))return start(m.mode);
  if(a==='start-battle')return start('battle');if(a==='start-point')return start('point');
  if(a==='difficulty'){if(m?.status==='active'&&!canLeaveSelection(m))return;store.difficulty=normalizeDifficulty(target.value);save();render();return;}
  if(a==='owner'){owner=Number(target.dataset.player);render();return;}
  if(a==='filter'){filter=target.dataset.value;render();return;}
  if(a==='last-match'){route='match';render();return;}
  if(a==='reset'){
    modal('恢复全部卡牌？','<p>你与 AI 将重新拥有全套异兽，每种一张。当前收藏与上一场记录将被替换，仅影响本浏览器。</p>','confirm-reset','恢复全部卡牌');return;
  }
  if(a==='confirm-reset'){
    const supply=store.supply,presets=store.lineupPresets,compact=store.battleCompact,tutorial=store.tutorial,musicEnabled=store.musicEnabled,effectsEnabled=store.effectsEnabled;clearTimeout(eggTimer);store=fresh({laboratory:true});store.easterEgg=null;store.supply=normalizeSupply(supply,store.players[0].cards);store.lineupPresets=presets;store.battleCompact=compact;store.tutorial=tutorial;store.musicEnabled=musicEnabled;store.effectsEnabled=effectsEnabled;store.selectionDrafts={};store.selectionLobby=false;draft=[];draftNotice='';route='home';save();document.querySelector('#dialog').close();render();return;
  }
  if(a==='choose-card'){
    if(m.adventure&&m.mode==='battle'&&m.adventure.profiles[target.dataset.instance]?.hp<=0)return toast('该队员需要休息或恢复后才能参战。');
    if(m.expedition&&!teamBattleChoices(m,p).some(c=>c.id===target.dataset.instance))return toast('该队员本节点已退场或不能再补位。');
    const id=target.dataset.instance,count=m.mode==='point'?5:1;
    const restoreFocus=document.activeElement===target;
    previewCardId=m.inventories[p].find(i=>i.id===id)?.cardId;
    if(draft.includes(id))draft=draft.filter(i=>i!==id);else if(count===1)draft=[id];else if(draft.length<count)draft.push(id);else return toast('已选满五张，请先取消一张。');
    draftNotice='';saveDraft();render();
    selectionFeedback(id,draft.includes(id),false,restoreFocus);
    return;
  }
  if(a==='submit-cards')return send({type:'select',player:p,ids:[...draft]});
  if(a==='lineup-ready')return send({type:'lineup-ready',player:p});
  if(a==='decision')return send({type:'decision',player:p,value:target.dataset.value});
  if(a==='point'||a==='random-point')return send({type:'point',player:p,value:a==='point'?Number(target.dataset.value):POINT_NUMBERS[randomInt(POINT_NUMBERS.length)]});
  if(a==='rps')return send({type:'rps',player:p,value:target.dataset.value});
  if(a==='dice-keep'||a==='dice-reroll')return send({type:a,player:p});
  if(a==='attack'){
    const skill=Number(target.dataset.skill);
    if(CARD[m.battle.cards[p]].skills[skill].effect==='evolve-root'){
      const candidates=evolutionCandidates(m.battle,p);
      modal('引根展冠 · 选择投入的成体',`<p>先造成10基础伤害。完整行动末双方仍存活才进化，保留伤势，最大及当前HP＋50、剩余撤退＋2（上限5），取得2次根劲。成功后败北只失去所选根冠鹿，芽角鹿保留；未进化则根冠鹿保留。</p><div class="toolbar">${candidates.map((instance,i)=>btn(`投入根冠鹿 ${i+1}`,'evolve-root','',`data-instance="${esc(instance.id)}" data-skill="${skill}"`)).join('')}</div>`);return;
    }
    if(CARD[m.battle.cards[p]].skills[skill].effect==='declare-hand'){
      const buttons=Object.entries(RPS_HAND_NAMES).map(([hand,label])=>btn(`宣告${label}`,'declare-hand','',`data-hand="${hand}" data-skill="${skill}"`)).join('');
      modal('展冠鸣哨 · 公开宣告',`<p>选择一个公开宣告的拳型。下一轮仍可自由出拳。</p><div class="toolbar">${buttons}</div>`);return;
    }
    if(CARD[m.battle.cards[p]].skills[skill].effect==='predict'&&!m.battle.prediction?.[p]){
      modal('秘密预判对方的下一次行动',`<p>选择进攻或撤退，与本次伏路预判一并封存。对手行动结束后才揭晓；猜中且战斗继续，下次进攻＋30。</p><div class="toolbar">${btn('预判进攻并施放','prediction-attack','',`data-skill="${skill}"`)}${btn('预判撤退并施放','prediction-retreat','ghost',`data-skill="${skill}"`)}</div>`);return;
    }
    return send({type:'attack',player:p,skill});
  }
  if(a==='evolve-root'){
    document.querySelector('#dialog').close();
    return send({type:'attack',player:p,skill:Number(target.dataset.skill),evolutionId:target.dataset.instance});
  }
  if(a==='declare-hand'){
    document.querySelector('#dialog').close();
    return send({type:'attack',player:p,skill:Number(target.dataset.skill),declaredHand:target.dataset.hand});
  }
  if(a==='prediction-attack'||a==='prediction-retreat'){
    document.querySelector('#dialog').close();
    return send({type:'attack',player:p,skill:Number(target.dataset.skill),prediction:a==='prediction-attack'?'attack':'retreat'});
  }
  if(a==='retreat')return send({type:'retreat',player:p});
  if(a==='advance')return send({type:'advance'});
  if(a==='battle-surrender'){
    modal('主动投降？','<p>本场将判定失败，当前出战卡输给 AI。</p>','confirm-battle-surrender','投降并失去当前卡');return;
  }
  if(a==='confirm-battle-surrender'){document.querySelector('#dialog').close();return send({type:'surrender',player:0});}
  if(a==='control')return send({type:'control',player:0,control:m.controls[0]==='human'?'ai':'human'});
  if(a==='finish-home'||a==='finish-collection'){route=a==='finish-home'?'home':'collection';owner=0;filter='全部';render();window.scrollTo(0,0);}
});
document.addEventListener('change',event=>{
  if(leavingAdventure)return;
  const target=event.target;
  if(['supply-keep','supply-batch'].includes(target.dataset.action)){
    if(supplyPending||supplyBusy||store.match?.status==='active'){render();return;}
    if(target.dataset.action==='supply-batch')supplyBatch=target.checked;
    else if(supplyBatch)supplyKeep=Math.max(1,Math.min(5,Number(target.value)||1));
    supplySelected=[];render();return;
  }
  if(store.match?.phase!=='select')return;
  if(target.dataset.action==='selection-sort'){
    selectionSort=SELECTION_SORTS.some(o=>o.id===target.value)?target.value:'default';render();document.querySelector('#selection-sort')?.focus({preventScroll:true});
  }else if(target.dataset.action==='selection-only'){
    selectedOnly=target.checked;render();document.querySelector('[data-action="selection-only"]')?.focus({preventScroll:true});
  }
});
for(const d of document.querySelectorAll('dialog')){
  d.addEventListener('close',()=>{if(d.id==='dialog'&&!d.open&&supplyPresentation){feedback.stopAudio();finishSupplyPresentation();}if(store.tutorial.status==='welcome'){store.tutorial.status='skipped';save();}if(d.id==='easter-egg-dialog'&&['active','fireworks'].includes(store.easterEgg?.status)){clearTimeout(eggTimer);store.easterEgg.status='paused';save();render();}scheduleAI();});
  if(d.id==='easter-egg-dialog'){
    d.addEventListener('cancel',event=>{event.preventDefault();if(store.easterEgg?.status==='fireworks')finishEasterEgg();else pauseEasterEgg();});
    continue;
  }
  d.addEventListener('click',event=>{if(event.target!==d)return;const r=d.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)d.close();});
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){feedback.clear();feedback.stopAudio();journeyFeedback.hide();supplyPresentation?.pause();}
  else supplyPresentation?.resume();
  document.querySelector('#dialog')?.classList?.toggle('supply-motion-paused',document.hidden);
  syncMusic();scheduleAI();scheduleEggFireworks();
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&audioMenuOpen&&!document.querySelector('dialog[open]')){
    event.preventDefault();
    setAudioMenu(false,true);
  }
});
document.addEventListener('toggle',event=>{if(!event.target.isConnected)return;if(event.target.matches?.('.preset-list')){presetsOpen=event.target.open;return;}if(event.target.matches?.('.draft-overview')){draftOverviewOpen=event.target.open;return;}if(event.target.matches?.('.combat-details')){scheduleAI();return;}if(event.target.matches?.('.log, .lineup-reference')){readingOpen[event.target.matches('.log')?'log':'lineup']=event.target.open;scheduleAI();}},true);
if(sessionUpdated||!hadSavedSession)save();
if(adventureRequested&&!adventureScene)window.location.replace(links.adventure);
else{
  render();
  if(!adventureScene&&!requestedPage&&store.tutorial.status==='welcome')welcomeTutorial();
  else maybeOpenEasterEgg();
}

function diceTurn(m){
  const pending=m.battle.dicePending,p=pending.player,keep=previewSkill(m.battle,p,pending.skill,pending.first),range=previewSkill(m.battle,p,pending.skill);
  const reaction=keep.reflectTriggered.some(Boolean),warning=keep.draw?'平局保卡':keep.selfDefeat?'警告：自己战败':keep.lethal?'可击败对方':'';
  const controls=p===0&&m.controls[p]==='human'?`<div class="skills">${btn(`保留 ${pending.first} 点 · 实际伤害 ${keep.damage}${warning?' · '+warning:''}`,'dice-keep')}${btn(`重掷一次 · 伤害 ${range.minDamage}～${range.maxDamage}`,'dice-reroll','ghost')}</div>`:`<p>${name(p)}正在决定保留或重掷。</p>`;
  const reflection=reaction?`<p>反刺原始${keep.reflectRaw[p]} · 护盾抵消${keep.reflectBlocked[p]} · 实际反伤${keep.reflectDamage[p]}；最终HP包含防护、旧伤及死亡反应。</p>`:'';
  const risk=keep.selfDefeat?`<p class="skill-notice risk">${reaction?'保留后因反刺及后续结算归零，自己战败。':'保留后行动末会因持续伤害归零。'}</p>`:keep.draw?'<p class="skill-notice">保留后本次平局，各自保留卡牌。</p>':'';
  return `${battleBoard(m)}<section class="panel"><div class="eyebrow">掷金碰运 · 同一次进攻</div><h3>首掷 ${pending.first} 点</h3><div class="dice-face" aria-label="当前骰点${pending.first}">${['','⚀','⚁','⚂','⚃','⚄','⚅'][pending.first]}</div><p>保留将造成 <b>${keep.damage}</b> 实际直接伤害${keep.lethal?'，可以击败对方':''}。</p><p>对方最终HP：${m.battle.hp[1-p]} → ${keep.targetHp} · 自己最终HP：${m.battle.hp[p]} → ${keep.ownHp}</p>${reflection}${risk}${m.battle.cooling?.[1-p]?`<p>对方散热开鳞：基础${keep.breakdown.base}×骰点${pending.first}${keep.breakdown.multiplier!==1?"×削弱75%":""}×散热1.5后统一取整${keep.breakdown.afterReduction}，再结算护盾与封伤。确定最终骰点才消费1次，0扣血也计次；出手后剩余${keep.cooling[1-p]}次。</p>`:""}<p>重掷1～6等概率，必须接受新结果，可能比现在更低。当前尚未扣血或消耗状态；确定最终结果后统一结算。</p>${controls}</section>`;
}
