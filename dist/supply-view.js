import { CARDS, CARD } from './data.js';
import { esc, btn } from './ui.js';
import { normalizeSupply, SUPPLY_CONSUMES_PACKS, EXCHANGE_COST, RECYCLE_VALUE, recycleGroups } from './supply.js';

function thumbnail(c){return `<button class="supply-thumb" data-action="zoom" data-card="${c.id}" aria-label="查看${c.name}完整卡面"><img src="/art/${encodeURIComponent(c.art)}" alt="${c.name}完整卡面" loading="lazy" width="1024" height="1536"></button>`;}
export function renderSupplyReveal({phase,index,total,reward}){
  const c=reward?.kind==='card'?CARD[reward.cardId]:null;
  return `<div class="supply-reveal-shell" data-supply-phase="${phase}" data-supply-index="${index}">
    <div class="eyebrow">衡潮群岛 · 谱印补给</div><h2 id="dialog-title">${phase==='sealed'?'封存正在开启':phase==='turning'?'谱印即将揭晓':c?'与异兽相遇':'收下这份发现'}</h2>
    <p class="supply-reveal-progress">第 ${index+1} / ${total} 份补给</p>
    <div class="supply-flip-space ${phase==='revealed'?'is-revealed':''}" data-tier="${c?.tier??''}">
      ${phase==='revealed'?`<div class="supply-flip-face supply-flip-front ${c?'is-card':'is-shard'}">${c?`<img src="/art/${encodeURIComponent(c.art)}" alt="${c.name}完整卡面" width="1024" height="1536">`:`<span class="shard-symbol" aria-hidden="true">◈</span><strong>通用残页</strong><b>×${reward.amount}</b>`}</div><div class="supply-sparkles" aria-hidden="true">${Array.from({length:8},(_,i)=>`<i style="--ray:${i}"></i>`).join('')}</div>`:`<div class="supply-flip-face supply-flip-back ${phase==='turning'?'is-turning':''}"><span aria-hidden="true">✦</span><strong>衡潮谱印</strong><small>未知的相遇，即将到来</small></div>`}
    </div>
    <div class="supply-reveal-caption" role="status" aria-live="polite">${c?`<strong>${c.name}</strong><span>${c.tier} · ${c.element}属性${reward.isNew?' · 首次收录':''}${reward.tutorialHigh?' · 教学高阶保障':''}</span>`:reward?`<strong>通用残页 ×${reward.amount}</strong><span>向心仪的异兽，再近一步</span>`:'<strong>让群岛揭开这一页</strong><span>结果正在揭晓</span>'}</div>
    ${c?btn(index===total-1?'查看全部结果':'继续揭晓下一份','supply-next','gold supply-continue','disabled'):''}
    ${btn('跳过动画，查看全部结果','supply-skip','ghost small','autofocus')}
  </div>`;
}
export function renderSupply(store,{tab='draw',tier='全部',selected=[],keep=1,busy=false,pending=false,animate=false,batch=false}={}){
  const owned=store.players[0].cards,s=normalizeSupply(store.supply,owned),blocked=store.match?.status==='active';
  const disabled=blocked||pending||busy?'disabled':'';
  const counts=new Map(CARDS.map(c=>[c.id,owned.filter(i=>i.cardId===c.id).length]));
  const heading=`<div class="section-heading"><div><div class="eyebrow">ISLAND ARCHIVE · SUPPLIES</div><h1 class="supply-title">谱印补给</h1><p class="subtle">相遇新的异兽，也为下一次对决积累选择。</p></div><div class="supply-wallets"><div class="supply-wallet"><span>补给包</span><strong data-supply-packs>${s.packs}</strong><small>每包对应一次抽取</small></div><div class="supply-wallet"><span>通用残页</span><strong data-supply-balance>${s.shards}</strong><small>持有 ${owned.length} 张谱印</small></div></div></div>`;
  const tabs=`<nav class="supply-tabs" aria-label="补给功能">${[['draw','抽取补给'],['exchange','残页兑换'],['recycle','谱印回收']].map(([id,label])=>btn(label,'supply-tab',tab===id?'small':'ghost small',`data-tab="${id}" aria-pressed="${tab===id}" ${busy?'disabled':''}`)).join('')}</nav>`;
  const warning=blocked?'<div class="banner" role="status">当前对局尚未结束，补给、兑换及回收暂不可用，收藏与对局卡牌保持一致。请返回当前对局完成结算。</div>':'';
  const pendingNote=pending?'<div class="banner" role="alert">本次操作尚未写入存档，未扣除补给包、残页或更改收藏。请点击“重试保存”，将继续保存同一结果。</div>':'';
  const tierFilters=`<div class="toolbar" aria-label="阶位筛选">${['全部','低阶','中阶','高阶'].map(t=>btn(t,'supply-tier',tier===t?'small':'ghost small',`data-tier="${t}"`)).join('')}</div>`;
  let body='';
  if(tab==='draw'){
    body=`<section class="supply-stage"><div class="supply-seal" aria-hidden="true">✦</div><div class="eyebrow">每一次相遇，都留下记录</div><h2>开启一份群岛补给</h2><p>获得一张异兽谱印，或 1～10 片通用残页。</p><div class="supply-pity"><strong data-supply-pity>${s.streak===9?'下一抽必定获得卡牌':`连续 ${s.streak} 次残页 · 最多再 ${10-s.streak} 抽必出卡`}</strong><small>抽到卡牌即重新计数；兑换不会重置进度。</small></div><div class="toolbar">${btn('抽取一次','supply-draw','gold',`data-count="1" ${disabled||SUPPLY_CONSUMES_PACKS&&s.packs<1?'disabled':''}`)}${btn('连续抽取十次','supply-draw','',`data-count="10" ${disabled||SUPPLY_CONSUMES_PACKS&&s.packs<10?'disabled':''}`)}</div><p class="footnote">${SUPPLY_CONSUMES_PACKS?'每次抽取消耗1个补给包，十连消耗10个。':'每包对应1次抽取，十连对应10包。当前测试阶段暂不消耗补给包，可不限次数抽取。'}</p></section>
    <section class="supply-results" aria-label="最近补给结果" tabindex="-1"><h2>最近获得</h2>${busy?'<p class="empty">补给正在揭晓，完成后在此查看全部结果。</p>':s.results.length?`<div class="supply-result-grid">${s.results.map(r=>r.kind==='shards'?`<article class="supply-reward shard-reward"><span class="shard-symbol" aria-hidden="true">◈</span><h3>通用残页 ×${r.amount}</h3><p>已加入残页余额</p></article>`:`<article class="supply-reward">${thumbnail(CARD[r.cardId])}<h3>${CARD[r.cardId].name}</h3><p>${CARD[r.cardId].tier} · ${CARD[r.cardId].element}属性</p><small>${r.source==='exchange'?'残页兑换':r.tutorialHigh?'教学高阶保障':r.source==='tutorial'?'教学补给':r.forced?'十抽必出卡保障':'补给获得'}${r.isNew?' · 首次收录':''} · 已加入收藏</small></article>`).join('')}</div>`:'<p class="empty">尚未抽取补给。开启后，结果会保留在这里。</p>'}</section>
    <details class="supply-rules"><summary>查看抽取规则</summary><p>每份补给可获得一张异兽谱印，或 1～10 片通用残页。低阶、中阶谱印较常见，高阶谱印较稀少，获得的谱印可能重复。</p><p>连续9次获得残页后，下一次必定获得卡牌。单抽与十连共用保障进度，抽到卡牌后重新计数，残页兑换不会重置进度。保障不保证高阶或尚未持有的谱印。</p><p>通用残页可用于兑换心仪的谱印。重复谱印会作为独立卡牌保留，可用于出战或主动回收；首次收录记录不会因回收或失卡消失。</p></details>`;
  }else if(tab==='exchange'){
    body=`<section class="panel"><h2>选择你需要的谱印</h2><p>低阶30片 · 中阶60片 · 高阶100片。每次兑换一张独立副本，重复兑换价格不变。</p>${tierFilters}<div class="supply-card-grid">${CARDS.filter(c=>tier==='全部'||c.tier===tier).map(c=>`<article class="supply-card-row">${thumbnail(c)}<div><h3>${c.name}</h3><p>${c.tier} · ${c.element}属性 · 持有 ${counts.get(c.id)} 张</p><strong>${EXCHANGE_COST[c.tier]} 片残页</strong>${btn('兑换','supply-exchange','small',`data-card="${c.id}" aria-label="兑换${c.name}" ${disabled||s.shards<EXCHANGE_COST[c.tier]?'disabled':''}`)}</div></article>`).join('')}</div></section>`;
  }else{
    const groups=recycleGroups(store);
    const amount=selected.reduce((sum,id)=>{const i=owned.find(i=>i.id===id);return sum+(i?RECYCLE_VALUE[CARD[i.cardId].tier]:0);},0);
    body=`<section class="panel"><h2>回收不再需要的谱印</h2><p>低阶返还6片 · 中阶12片 · 高阶20片。锁定的卡牌不会被回收，确认前请保留需要出战或配套进化的卡牌。</p>
    <label class="supply-batch-toggle"><input type="checkbox" data-action="supply-batch" aria-label="批量回收" ${batch?'checked':''} ${disabled}>批量回收</label>
    ${batch?`<div class="supply-recycle-tools"><label>每种保留 <select data-action="supply-keep" aria-label="每种保留数量" ${disabled}>${[1,2,3,4,5].map(n=>`<option value="${n}" ${keep===n?'selected':''}>${n} 张</option>`).join('')}</select></label>${btn('选择多余卡牌','supply-duplicates','ghost small',disabled)}${btn('清空选择','supply-clear','ghost small',disabled)}</div><div class="supply-recycle-summary" role="status">已选 ${selected.length} 张 · 可获得 ${amount} 片残页 ${btn('预览回收','supply-recycle','danger small',`${disabled||!selected.length?'disabled':''}`)}</div>`:'<p class="subtle">用加减键选择单种异兽的回收数量，再点击对应的回收按钮。</p>'}
    ${tierFilters}<div class="supply-card-grid">${groups.filter(g=>tier==='全部'||CARD[g.cardId].tier===tier).map(g=>{
      const c=CARD[g.cardId],quantity=g.unlocked.filter(i=>selected.includes(i.id)).length,surplus=Math.min(g.unlocked.length,Math.max(0,g.total-keep));
      return `<article class="supply-card-row ${quantity?'supply-selected':''}" data-recycle-card="${c.id}">${thumbnail(c)}<div><h3>${c.name}</h3><p>${c.tier} · 持有 ${g.total} 张 · 已锁定 ${g.locked} 张</p><small>可回收 ${g.unlocked.length} 张 · 每张 ${RECYCLE_VALUE[c.tier]} 片残页</small>
      ${batch?`<label class="supply-batch-choice"><input type="checkbox" data-action="supply-species-pick" data-card="${c.id}" aria-label="选择回收${c.name}多余卡牌" ${quantity?'checked':''} ${disabled||!surplus?'disabled':''}>回收多余 ${surplus} 张</label>`:`<div class="supply-quantity" role="group" aria-label="${c.name}回收数量">${btn('−','supply-quantity','ghost small',`data-card="${c.id}" data-delta="-1" aria-label="减少${c.name}回收数量" ${disabled||quantity===0?'disabled':''}`)}<output aria-label="${c.name}已选回收数量">${quantity}</output>${btn('＋','supply-quantity','ghost small',`data-card="${c.id}" data-delta="1" aria-label="增加${c.name}回收数量" ${disabled||quantity>=g.unlocked.length?'disabled':''}`)}</div>${btn(`回收 ${quantity} 张 · ${quantity*RECYCLE_VALUE[c.tier]} 片`,'supply-recycle','danger small',`data-card="${c.id}" aria-label="回收${c.name}" ${disabled||!quantity?'disabled':''}`)}`}
      <details class="supply-lock-tools"><summary>锁定保护 · ${g.locked} 张</summary><div class="toolbar">${btn('锁定一张','supply-species-lock','ghost small',`data-card="${c.id}" data-delta="1" aria-label="锁定一张${c.name}" ${disabled||!g.unlocked.length?'disabled':''}`)}${btn('解锁一张','supply-species-lock','ghost small',`data-card="${c.id}" data-delta="-1" aria-label="解锁一张${c.name}" ${disabled||!g.locked?'disabled':''}`)}</div></details>
      </div></article>`;
    }).join('')}</div>${!owned.length?'<p class="empty">当前没有持有谱印。可前往抽取补给。</p>':''}</section>`;
  }
  return `<main class="wrap supply-page">${heading}${tabs}${warning}${pendingNote}${body}</main>`;
}
