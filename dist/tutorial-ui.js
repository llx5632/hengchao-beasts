import {rpsFace,pointResultBanner} from './ui.js';
import { CARD, STARTERS, BEATS, METRICS, POINT_NUMBERS, pointMetricIndex } from './data.js';
import { normalizeSupply } from './supply.js';
import { tutorialGuidance, tutorialPointTarget } from './tutorial.js';

const button=(label,type,attrs='',secondary=false)=>`<button class="btn ${secondary?'ghost':''}" data-action="tutorial-${type}" ${attrs}>${label}</button>`;
const hands={rock:'石头',paper:'布',scissors:'剪刀'};
const lessonLabels=['属性克制','进攻与撤退','拼点强弱项','抽卡补给','查看收藏'];
function collectionTutorial(state,face,audioControls,owned){
  const counts=new Map();for(const i of owned)counts.set(i.cardId,(counts.get(i.cardId)??0)+1);
  const summary=state.summary,opened=state.collectionOpened;
  return `<header class="tutorial-top"><a class="tutorial-brand" href="#" data-action="tutorial-pause">✦ 衡潮群岛</a><span>新手教程 · 查看收藏</span>${audioControls}${button('稍后继续','pause','',true)}</header><main class="tutorial-wrap"><nav class="tutorial-progress" aria-label="教学进度">${lessonLabels.map((label,i)=>`<span class="${summary||i<4?'done':'current'}"><b>0${i+1}</b>${label}</span>`).join('')}</nav><section class="tutorial-guide"><div class="eyebrow">群岛探索入门 · ${summary?'全部教学已结束':'第 5 / 5 课'}</div><h1 id="tutorial-heading" tabindex="-1">${summary?'教学结束，现在可以自由探索了':opened?'这就是你的谱印收藏':'最后一步 · 看看你获得了什么'}</h1><p>${summary?'你已经学会对战、补给与查看收藏。带上喜欢的异兽，开始自己的群岛探索吧。':opened?'这里展示的是你实际持有的卡牌。相同异兽的多张卡是独立副本，可用于出战；点击卡面可以放大查看属性、技能和拼点数值。正式对局会赢取或失去卡牌，记得留意持有数量。':'初始五张低阶卡和抽卡教学获得的卡牌，都已保存在“我的收藏”。打开它，认识接下来可以使用的异兽。'}</p></section><section class="tutorial-play">${summary?'<div class="tutorial-interlude"><span class="crest">✦</span><h2>群岛的下一次相逢，由你决定</h2><p>教学奖励已保存。之后可从顶部“我的收藏”随时查看。</p></div>':opened?`<p class="tutorial-collection-count" role="status">当前持有 ${owned.length} 张谱印，共 ${counts.size} 种异兽</p><div class="tutorial-collection-grid">${[...counts].map(([id,count])=>`<article><div>${face(CARD[id])}</div><h3>${CARD[id].name}</h3><p>${CARD[id].tier} · ${CARD[id].element}属性 · 持有 ${count} 张</p></article>`).join('')}</div>`:'<div class="tutorial-interlude"><span class="crest">✦</span><h2>你的谱印，已经就位</h2><p>查看初始卡牌，以及刚刚获得的高阶异兽。</p></div>'}</section><div class="tutorial-actions">${summary?button('开始自由探索','explore'):opened?button('我已查看收藏，完成教学','collection-done'):button('查看我的收藏','collection-open')}</div></main>`;
}
function pointExplanation(comparison,preview=false,pending=false) {
  if(!comparison)return '';
  const {numbers,sum,metric,values}=comparison;
  const relation=pending?null:values?values[0]===values[1]?'＝':values[0]>values[1]?'＞':'＜':null;
  const metricLabel=metric===null?(pending?'':'双零亮牌，用原卡重比'):`第${metric+1}项 · ${METRICS[metric].name}`;
  return `<div class="tutorial-point-formula" role="status"><small data-reveal-step="choices">${preview?'教学预演 · AI出点固定':'本次出点已揭晓'} · 你出${numbers[0]}，AI出${numbers[1]}</small><strong data-reveal-step="${metric===null?'values':'metric'}">${numbers[0]}＋${numbers[1]}＝${sum}${metricLabel?`<span aria-hidden="true"> → </span>${metricLabel}`:''}</strong>${sum>METRICS.length?`<span>总和${sum}超过6，从第1项重新数，对应第${metric+1}项。</span>`:''}${values?`<span data-reveal-step="values">你 ${values[0]}${METRICS[metric].unit} ${relation??'·'} AI ${values[1]}${METRICS[metric].unit}${preview||pending?'':values[0]===values[1]?' · 数值相同，亮牌重比':values[0]>values[1]?' · 你赢下本小局':' · AI赢下本小局'}</span>`:''}${metric===null&&!pending?'<span>总和0不对应比较项目，不消耗当前卡，也不转移谱印。</span>':''}</div>`;
}
function renderSupplyTutorial(state,audioControls,supply){
  const wallet=normalizeSupply(supply),stage=wallet.tutorialDraws;
  const title=state.summary?'教学结束，现在可以自由探索了':stage===0?'抽卡入门 · 先体验一次单抽':stage===1?'再来一次 · 体验首次十连':stage===2?'第二次十连 · 至少一张高阶卡':'教学补给已领取完成';
  const text=state.summary?'用这次获得的谱印，开始自己的群岛探索。':stage===0?'新玩家从五属性各一张低阶卡起步。补给可能获得卡牌，也可能获得通用残页；先点击单抽，体验一次真实的补给。':stage===1?'十连是连续执行十次抽取，普通补给并不保证高阶。抽到卡牌会停留，准备好后点击继续；残页会自动推进。':stage===2?'这次是新手教学专属保障：第二次教学十连至少获得一张高阶卡。该保障只用于本次教学，普通补给仍按公开概率与十抽必出卡规则进行。':'单抽与两次十连奖励均已加入正式收藏。重温教程不会重复领取；以后可从大厅的谱印补给继续抽取、兑换或回收。';
  const labels=['单抽一次','首次十连','第二次十连 · 高阶保障'];
  return `<header class="tutorial-top"><a class="tutorial-brand" href="#" data-action="tutorial-pause">✦ 衡潮群岛</a><span>新手教程 · 抽卡教学</span>${audioControls}${button('稍后继续','pause','',true)}</header><main class="tutorial-wrap"><nav class="tutorial-progress" aria-label="教学进度">${lessonLabels.map((label,i)=>`<span class="${state.summary||i<3?'done':'current'}"><b>0${i+1}</b>${label}</span>`).join('')}</nav><section class="tutorial-guide"><div class="eyebrow">群岛探索入门 · ${state.summary?'全部教学已结束':'第 4 / 5 课'}</div><h1 id="tutorial-heading" tabindex="-1">${title}</h1><p>${text}</p><small>战斗与拼点练习不改变正式收藏；本课抽到的卡牌和残页真实保存，每份教学奖励仅能领取一次。</small></section><section class="tutorial-play tutorial-supply"><div class="tutorial-supply-starters"><strong>五张初始谱印</strong><p>${STARTERS.map(id=>`${CARD[id].name}（${CARD[id].element}）`).join(' · ')}</p></div><ol class="tutorial-supply-steps">${labels.map((label,i)=>`<li class="${i<stage?'done':i===stage?'current':''}"><span>${i+1}</span><strong>${label}</strong><small>${i<stage?'已领取':i===stage?'本次操作':'稍后体验'}</small></li>`).join('')}</ol><div class="tutorial-near-note"><strong>当前通用残页：${wallet.shards} 片</strong><span>连续 ${wallet.streak} 次残页；普通补给最多再 ${10-wallet.streak} 抽必出卡。该进度会随教学抽取一同保存。</span></div>${stage&&wallet.results.some(r=>r.source==='tutorial')?`<details class="tutorial-optional"><summary>查看最近一批教学奖励</summary><ul>${wallet.results.map(r=>`<li>${r.kind==='card'?`${CARD[r.cardId].name} · ${CARD[r.cardId].tier}${r.tutorialHigh?' · 教学高阶保障':''}`:`通用残页 ×${r.amount}`}</li>`).join('')}</ul></details>`:''}</section><div class="tutorial-actions">${state.summary?button('开始自由探索','explore'):stage<3?button(stage===0?'教学单抽一次':stage===1?'教学十连 · 第一次':'教学十连 · 第二次','supply-draw',`data-step="${stage}"`):button('下一步：查看收藏','supply-done')}</div></main>`;
}
export function renderTutorial(state,face,audioControls='',pending=false,supply=null,owned=[]) {
  if(state.lesson==='collection')return collectionTutorial(state,face,audioControls,owned);
  if(state.lesson==='supply')return renderSupplyTutorial(state,audioControls,supply);
  const m=state.match,guide=pending?{title:'观察本次比拼',text:'依次查看双方点数、比较项目和数值。'}:tutorialGuidance(state),lesson=['attribute','battle','point','supply','collection'].indexOf(state.lesson);
  const result=['point-tie','round-result'].includes(m.phase)?m.point?.comparisons.at(-1):null;
  const target=m.phase==='point'?tutorialPointTarget(state):null;
  const preview=target===null?null:{numbers:[target,target===0?0:1],sum:target===0?0:target+1,metric:pointMetricIndex(target===0?0:target+1)};
  if(preview&&preview.metric!==null&&m.point.revealed)preview.values=m.point.cards.map(c=>METRICS[preview.metric].read(CARD[c.cardId]));
  const focusMetric=(preview??result)?.metric??null;
  const figure=(c,detail='')=>`<figure class="tutorial-beast"><div class="tutorial-card-face" data-tutorial-card>${face(c)}</div><figcaption><strong>${c.name}</strong><span><b class="tutorial-element">${c.element}属性</b> · ${c.tier} · HP ${c.hp}</span>${detail}</figcaption></figure>`;
  const battleBoard=()=>`<div class="tutorial-board" data-tutorial-combat>${m.battle.cards.map((id,p)=>{const c=CARD[id],last=m.battle.last,showChange=last&&(m.phase==='battle-turn'||m.status==='finished');
    const vital=(label,key,max='')=>{const before=showChange?last.before[key][p]:m.battle[key][p],after=m.battle[key][p],changed=before!==after;return `<span class="${changed?'tutorial-vital-changed':''}">${label}<b>${changed?`<span class="tutorial-before">${before}</span> → `:''}${after}${max}</b></span>`;};
    return `<section class="tutorial-side" data-feedback-side="${p}"><h3>${p===0?'你':'教学 AI'}</h3>${figure(c)}<div class="tutorial-vitals">${vital('剩余 HP','hp',` / ${c.hp}`)}<div class="hp-track tutorial-hp-track" aria-hidden="true"><div class="hp-fill" style="width:${m.battle.hp[p]/c.hp*100}%"></div></div>${vital('剩余撤退','remaining')}</div></section>`;}).join('')}</div>`;
  const pointBoard=()=>`<div class="tutorial-board">${m.point.cards.map((i,p)=>`<section class="tutorial-side" data-feedback-side="${p}"><h3>${p===0?'你的当前卡':'AI的当前卡'}</h3>${p===0||m.point.revealed||['round-result','finished'].includes(m.phase)?figure(CARD[i.cardId]):'<div class="hidden-card tutorial-hidden"><span class="crest">✦</span><p>尚未亮牌</p><small>先根据公开阵容判断</small></div>'}</section>`).join('')}</div>`;
  const metrics=()=>`<section class="tutorial-point-map" aria-label="点数总和与比较项目"><p>双方各出0～6，<strong>相加后决定比较项目</strong>。总和1～6依次对应六项，超过6就从第1项重新数。</p><div class="tutorial-metrics">${METRICS.map((metric,i)=>`<div class="${i===focusMetric?'tutorial-metric-focus':''}" ${i===focusMetric?'aria-current="true"':''}><small>总和 ${i+1} / ${i+1+METRICS.length}</small><b>第${i+1}项</b><span>${metric.name}</span></div>`).join('')}</div><p class="tutorial-zero-note">特别情况：0＋0＝0 → 双零亮牌，用原卡重新选点。</p></section>`;
  let content='',actions='';
  if(state.summary){
    content='<div class="tutorial-interlude tutorial-finale"><span class="crest" aria-hidden="true">✦</span><h2>群岛的下一次相逢，由你决定</h2><p>观察属性，发挥强项；也别忘了在不利时为自己留一条退路。</p><p>正式对局会按规则赢取或失去谱印，教学练习不会改变你的收藏。</p></div>';
    actions=button('开始自由探索','explore');
  }else if(m.phase==='select'){
    content=`<div class="tutorial-selection ${m.mode==='point'?'tutorial-five':''}">${m.inventories[0].map(i=>`<div class="tutorial-pick ${state.draft.includes(i.id)?'is-selected':''}">${figure(CARD[i.cardId])}${button(state.draft.includes(i.id)?`✓ 已选择${CARD[i.cardId].name}`:`选择${CARD[i.cardId].name}`,'choose',`data-instance="${i.id}" aria-pressed="${state.draft.includes(i.id)}"`)}</div>`).join('')}</div>`;
    actions=`<span>已选 ${state.draft.length} / ${m.mode==='point'?5:1} 张</span>${button('封存出战卡','submit',state.draft.length===(m.mode==='point'?5:1)?'':'disabled')}`;
  }else if(m.phase==='lineup-reveal'){
    content=m.lineups.map((cards,p)=>`<section class="tutorial-roster"><h3>${p===0?'你':'教学 AI'}的公开阵容</h3><div class="tutorial-five">${cards.map(i=>figure(CARD[i.cardId])).join('')}</div></section>`).join('');
    actions=button('已观察阵容，确认并洗牌','ready');
  }else if(m.mode==='battle'){
    content=battleBoard();
    const [own,opponent]=m.battle.cards.map(id=>CARD[id]),hasAdvantage=BEATS[own.element]===opponent.element;
    content+=`<div class="tutorial-near-note" data-feedback-result><strong>${hasAdvantage?`${own.element}克${opponent.element} → 直接获胜`:`${own.element}与${opponent.element}互不克制 → 猜拳争取行动权`}</strong><span>${hasAdvantage?'属性克制优先判胜，不比较HP或阶位。':'猜拳胜者本次可进攻一次，或让自己的剩余撤退减1。'}</span></div>`;
    if(m.phase==='rps')content+=`<div class="tutorial-rps"><p>这次练习请出石头</p><div class="options">${Object.entries(hands).map(([value,label])=>button(label,'rps',`data-value="${value}" ${value==='rock'?'':'disabled'}`)).join('')}</div></div>`;
    else if(m.phase==='rps-result'){
      content+=`<div class="tutorial-outcome" role="status"><div class="rps-hands" data-reveal-step="choices">${m.rps.map((hand,p)=>`<div class="rps-hand ${m.battle.actor===p?'rps-winner':''}"><small>${p===0?'你':'教学 AI'}</small><div class="rps-face-window" data-rps-roll>${rpsFace(hand)}</div></div>`).join('')}</div><strong data-reveal-step="outcome">${m.battle.actor===0?'你赢得':'AI赢得'}一次行动权</strong></div>`;
      actions=button('查看本次行动','next');
    }else if(m.phase==='battle-action'){
      if(m.battle.actor===1)actions=`<div class="tutorial-action-hint"><strong>潮壳冲撞 · 35伤害</strong><span>你的HP：${m.battle.hp[0]} → ${m.battle.hp[0]-35}。观察自己卡牌下方的变化。</span></div>`+button('观察AI使用潮壳冲撞','next');
      else if(state.turn===0)actions=`<div class="tutorial-action-hint"><strong>绒爪拍击 · 20伤害</strong><span>AI的HP：${m.battle.hp[1]} → ${m.battle.hp[1]-20}。攻击后需要重新猜拳。</span></div>`+button('使用绒爪拍击 · 20伤害','attack','data-skill="0"');
      else actions=`<div class="tutorial-action-hint"><strong>本次撤退：剩余1 → 0，平局保留谱印</strong><span>每次先赢得行动权，才能撤退一步（剩余撤退减1）；降到0才成功。例如剩余3时，本次只能3 → 2，还要再争取行动权继续撤退。</span><span>撤退与投降不同：投降会判负，失去当前出战谱印。</span></div>`+button('选择撤退 · 剩余1 → 0','retreat');
    }else if(m.phase==='battle-turn'){
      const last=m.battle.last;
      content+=`<div class="tutorial-outcome" role="status"><strong>${last.text}</strong><span>本次HP变化已标在受击卡牌下方；接下来重新猜拳。</span></div>`;
      actions=button('进入下一轮猜拳','next');
    }else if(m.status==='finished'){
      content+=`<div class="tutorial-outcome" data-match-outcome role="status"><strong data-feedback-transfer>${m.reason}</strong><span>${m.winner===0?'本次练习获胜；正式对局会赢得对方出战谱印。':'本次平局，双方保留出战谱印。'}</span></div>`;
      if(state.lesson==='battle')content+='<p class="tutorial-retreat-reminder">苔团本次只需撤退一步，因为剩余撤退原本为1。其他卡可能需要多次争得行动权，逐步撤退到0。</p>';
      actions=button(state.lesson==='attribute'?'开始第二场：进攻与撤退':'开始拼点教学','next');
    }else actions=button('开始猜拳','next');
  }else if(m.phase==='between'){
    content=`<div class="tutorial-interlude"><span class="crest">✦</span><h3>第 ${m.round+1} / 5 小局</h3><p>先决定继续，再查看本次自己的卡牌。</p></div>`;
    actions=button('继续本小局','continue');
  }else{
    content=pointBoard();
    const round=m.phase==='round-result'?m.rounds.at(-1):null;
    if(round||m.phase==='point-tie'){
      const label=round?(round.kind==='same'?'同卡跳过':round.winner===0?'你赢下本小局':'教学AI赢下本小局'):'本次平手，亮牌重比';
      content+=pointResultBanner(pending?'':label)+pointExplanation(result,false,pending);
    }
    if(m.point?.revealed||result?.values)content+=`<div class="tutorial-table-scroll"><table class="tutorial-comparison"><caption>当前卡牌的六项静态数值</caption><thead><tr><th>项目</th>${m.point.cards.map(c=>`<th>${CARD[c.cardId].name}</th>`).join('')}</tr></thead><tbody>${METRICS.map((metric,i)=>`<tr class="${i===focusMetric?'tutorial-metric-focus':''}"><th>${metric.name}</th>${m.point.cards.map(c=>`<td>${metric.read(CARD[c.cardId])}${metric.unit}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    content+=metrics()+pointExplanation(preview,!!preview,pending);
    if(m.phase==='point'){
      const target=tutorialPointTarget(state);
      content+=`<div class="options points tutorial-points" aria-label="选择教程点数">${POINT_NUMBERS.map(n=>button(String(n),'point',`data-value="${n}" ${target!==null&&target!==n?'disabled':''}`)).join('')}</div>`;
    }else if(pending){
      actions='';
    }else if(m.phase==='point-tie'){
      actions=button('亮牌后重新选点','next');
    }
    else if(round){
      content+=`<p class="tutorial-outcome">已完成 ${m.round} / 5 小局 · 你的胜场 ${m.scores[0]}，AI ${m.scores[1]}</p>`;
      if(state.pointExercise)content+=`<div class="tutorial-free-practice">${button(m.round===5?'查看五小局结果':'继续自由练习剩余小局','next','',true)}</div>`;
      actions=state.pointExercise?button('开始抽卡教学','complete')+button('重试自主练习','practice','',true):button('现在自己判断一次','practice');
    }else actions=state.practiceDone?button('开始抽卡教学','complete'):button('现在自己判断一次','practice');
  }
  const optional=m.mode==='point'&&!state.summary?'<details class="tutorial-optional"><summary>可选说明：超过6循环、同卡跳过与投降罚卡</summary><p><strong>超过6循环：</strong>总和7～12重新对应第1～6项。例如总和7比名字字数。</p><p><strong>同卡跳过：</strong>双方当前出场同一种异兽时，直接跳过这一小局，双方保留谱印，计入五小局进度。</p><p><strong>投降罚卡：</strong>在小局之间投降，会从剩余5／4／3／2／1张未出场卡中，分别随机输掉3／2／2／1／1张。双方同时投降则平局免罚，已经结算的赢失卡保留。</p></details>':'';
  return `<header class="tutorial-top"><a class="tutorial-brand" href="#" data-action="tutorial-pause">✦ 衡潮群岛</a><span>新手教程 · 独立练习</span>${audioControls}${button('稍后继续','pause','',true)}</header><main class="tutorial-wrap"><nav class="tutorial-progress" aria-label="教学进度">${lessonLabels.map((name,i)=>`<span class="${state.summary||i<lesson?'done':i===lesson?'current':''}" ${i===lesson&&!state.summary?'aria-current="step"':''}><b>${String(i+1).padStart(2,'0')}</b>${name}</span>`).join('')}</nav><section class="tutorial-guide" aria-labelledby="tutorial-heading"><div class="eyebrow">群岛探索入门 · ${state.summary?'全部教学已结束':`第 ${lesson+1} / 5 课`}</div><h1 id="tutorial-heading" tabindex="-1">${guide.title}</h1><p>${guide.text}</p><small>练习中的卡牌、出拳和部分点数固定；练习赢失卡不计入正式收藏。</small></section><section class="tutorial-play" aria-label="教学对局">${content}</section>${optional}${actions?`<div class="tutorial-actions">${actions}</div>`:''}</main>`;
}
