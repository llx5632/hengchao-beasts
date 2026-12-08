import {MECHANISMS,unitKey} from './adventure-upgrades.js';
import {CARD} from './data.js';
import {esc,btn} from './ui.js';

export function adventureQueueView(m){
  if(!m.expedition)return '';
  const t=m.expedition,current=m.battle?.instances?.[1]?.id;
  return `<section class="adventure-queue panel" aria-label="NPC固定出场顺序"><div class="section-heading"><h3>NPC固定出场顺序</h3><span class="badge">我方已用 ${t.units[0].length} / ${t.limits[0]} 个出战名额</span></div><ol>${t.roster.map((c,i)=>{
    const def=CARD[c.cardId],defeated=t.defeated[1].some(v=>v.id===c.id),escaped=t.escaped[1].some(v=>v.id===c.id),linked=t.units[1].flat().includes(c.id),state=defeated?'已击败':escaped?'已撤退':t.out[1].includes(c.id)?'已退场／关联使用':current===c.id?'当前在场':linked?'已作为关联形态使用':'待上场';
    return `<li data-enemy-id="${esc(c.id)}" class="${defeated||escaped||t.out[1].includes(c.id)?'used':''}"><button data-action="zoom" data-card="${def.id}" aria-label="查看NPC第${i+1}张 ${def.name}"><span class="queue-index">${i+1}</span><img src="/art/${encodeURIComponent(def.art)}" alt="${def.name}卡面"><strong>${def.name}</strong><span>${def.element} · ${def.tier}</span><b>${state}</b></button></li>`;
  }).join('')}</ol></section>`;
}
export function teamClashSummary(m){
  if(!m.expedition)return '';
  const t=m.expedition;
  return `<p class="footnote">本节点实际击败 ${t.defeated[1].length} 张NPC卡，结算可得 ${t.defeated[1].length*10} 金币；NPC撤退 ${t.escaped[1].length} 张，不计金币和可选赢卡。${m.status==='finished'&&m.winner===0?'返回路线后从击败的卡中最多选1张。':''}</p>`;
}

export function adventureMechanismsView(m){
  const keys=m.adventure?.mechanisms??[];if(!keys.length)return '';
  const a=m.battle?.adventure,key=m.battle?unitKey(m.battle,0):null;
  const state=id=>id==='light'?(m.adventure.lightActive?'本节点生效':'本节点未生效'):id==='relay'&&a?(a.relayConsumed?.includes(key)?'本单位已触发':a.relayEligible?'本单位待发':'待替补上场'):id==='victory'&&a?(a.victoryUsed?.includes(key)?'本单位已触发':'本单位可触发'):'';
  return `<details class="panel adventure-mechanisms"><summary>小队机制 · ${keys.length}项</summary>${keys.map(id=>`<p><strong>${MECHANISMS[id].name}</strong> ${state(id)}<br>${MECHANISMS[id].text}</p>`).join('')}</details>`;
}
