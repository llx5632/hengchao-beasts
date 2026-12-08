import {availableNodes,NODE_LABELS} from './adventure.js';
import {MAP_HEIGHT,MAP_ROW_HEIGHT,mapPosition,mapLinks,routeBranch} from './adventure-map.js';
import {esc} from './ui.js';
export {MAP_ROW_HEIGHT};

const kindIcon=type=>type==='merchant'?'pack':type==='heal'?'rest':type.startsWith('elite')?'elite':type;
const routeLabels={challenge:'挑战 · 金币与遗物',point:'拼点 · 轮休',supply:'补给 · 恢复与商人'};
const shortPurpose={battle:'击败得金币 · 胜利可赢卡',point:'五小局比拼 · 全队休息',event:'直接揭晓 · 补给或未知相逢','elite-battle':'更强敌人 · 小队遗物','elite-point':'高阶拼点 · 小队遗物',rest:'恢复全队伤势',merchant:'金币换取卡牌与物资',final:'最终挑战 · 通关补给包'};
const arrowId=kind=>`adv-map-arrow-${kind}`;
function markers(){return `<defs>${[['future-route','#7f9186'],['next-route','#346e50'],['preview-route','#36758c'],['travelled','#967039']].map(([kind,color])=>`<marker id="${arrowId(kind)}" viewBox="0 0 14 14" refX="12" refY="7" markerWidth="14" markerHeight="14" orient="auto" markerUnits="userSpaceOnUse"><polygon points="1,1 13,7 1,13" fill="${color}"/></marker>`).join('')}</defs>`;}

export function routePreviewMarkup(run,id,{icon,button,nodeDescription}){
  const branch=routeBranch(run.map,id),node=branch.node;if(!node)return '';
  const available=availableNodes(run).some(n=>n.id===id),risk=node.type.includes('point')&&run.team.length<5;
  const description=nodeDescription[node.type];
  return `<span class="adv-node-symbol type-${node.type}">${icon(kindIcon(node.type))}</span><div class="adv-preview-copy"><span class="adv-preview-state">${available?'可以前往':'尚未到达'}</span><strong>第${node.floor}层 · ${NODE_LABELS[node.type]}</strong><p>${description}</p>${risk?'<b class="adv-danger">小队不足5张，进入拼点将冒险失败。</b>':''}<div class="adv-next-layers">${branch.layers.map(row=>`<p><b>第${row[0].floor}层可选</b> ${[...new Set(row.map(n=>n.type))].map(type=>`<span class="adv-next-type type-${type}">${NODE_LABELS[type]}</span>`).join('')}</p>`).join('')||'<p>这里是本次航途的终点。</p>'}</div>${button(`前往${NODE_LABELS[node.type]}`,'node',`data-target="${node.id}" ${available?'':'disabled'}`,'adv-primary adv-route-go')}</div>`;
}

export function renderRoutePanel(run,{previewId,expanded,icon,button,nodeDescription}){
  const available=availableNodes(run),active=new Set(available.map(n=>n.id)),visited=new Set(run.completed),branch=routeBranch(run.map,previewId),links=mapLinks(run,previewId);
  return `<section class="adv-route-panel ${expanded?'is-expanded':''}" id="adventure-map" data-preview="${esc(previewId??'')}"><div class="adv-section-heading"><div><span class="adv-section-label">02 / CHOOSE YOUR PATH</span><h2>选择下一条路线</h2></div><div class="adv-map-toolbar">${button(`${icon('compass')}定位当前路线`,'locate-route','','ghost small')}${button(expanded?'收起路线图':'展开完整路线图','toggle-map',`aria-expanded="${expanded}"`,'ghost small')}</div></div><div class="adv-route-choices" role="group" aria-label="当前可选路线">${available.map((node,i)=>`<button class="adv-route-choice type-${node.type}" data-action="route-preview" data-preview-id="${node.id}" aria-label="预览第${node.floor}层${NODE_LABELS[node.type]}路线" aria-pressed="${node.id===previewId}"><small>${run.floor===0?'入口':'选项'} ${i+1}</small><span>${icon(kindIcon(node.type))}<strong>${NODE_LABELS[node.type]}</strong></span><p>${node.routeStyle?routeLabels[node.routeStyle]:shortPurpose[node.type]}</p></button>`).join('')}</div><div class="adv-route-preview" id="adventure-route-preview" aria-live="polite">${routePreviewMarkup(run,previewId,{icon,button,nodeDescription})}</div><div class="adv-map-legend">${['battle','point','elite-battle','event','rest','merchant','final'].map(type=>`<span><i class="type-${type}">${icon(kindIcon(type))}</i>${{battle:'战斗',point:'拼点','elite-battle':'精英',event:'事件',rest:'恢复',merchant:'商人',final:'终点'}[type]}</span>`).join('')}</div><div class="adv-route-key" aria-label="连线说明"><span class="travelled">已走路线</span><span class="next-route">当前可走</span><span class="preview-route">预览分支</span></div><div class="adv-map-scroll" tabindex="0" role="region" aria-label="12层冒险路线"><div class="adv-map" style="height:${MAP_HEIGHT}px"><div class="adv-map-watermark" aria-hidden="true">${icon('compass')}</div><svg viewBox="0 0 600 ${MAP_HEIGHT}" preserveAspectRatio="none" aria-hidden="true">${markers()}${links.map(link=>`<path d="${link.path}" class="adv-route-link ${link.kind}" data-edge="${link.from}>${link.to}" marker-end="url(#${arrowId(link.kind)})"/>`).join('')}</svg>${run.map.flat().map(node=>{
    const p=mapPosition(node),done=visited.has(node.id),current=run.position===node.id,discarded=node.floor<=run.floor&&!done,state=current?'当前位置':done?'已走':active.has(node.id)?'可前往':discarded?'未选路线':'后续节点';
    return `<button class="adv-node type-${node.type} ${active.has(node.id)?'available':''} ${done?'done':''} ${current?'current':''} ${discarded?'discarded':''} ${branch.nodeIds.has(node.id)?'previewed':''}" style="left:${p.x/6}%;top:${p.y}px" data-action="node" data-route-style="${node.routeStyle??''}" data-id="${node.id}" aria-label="第${node.floor}层 ${NODE_LABELS[node.type]} 第${node.column+1}条路线 · ${state}" ${active.has(node.id)?'':'disabled'}><small>第${node.floor}层</small><span class="adv-node-glyph">${icon(done?'check':kindIcon(node.type))}</span><strong>${NODE_LABELS[node.type]}</strong><span class="adv-node-state">${state}</span></button>`;
  }).join('')}</div></div></section>`;
}

export function highlightRoute(root,run,id,options){
  const panel=root.querySelector('#adventure-map');if(!panel)return;
  const branch=routeBranch(run.map,id),links=new Map(mapLinks(run,id).map(link=>[`${link.from}>${link.to}`,link]));
  panel.dataset.preview=id;
  for(const path of panel.querySelectorAll('.adv-route-link')){const link=links.get(path.dataset.edge);path.setAttribute('class',`adv-route-link ${link.kind}`);path.setAttribute('marker-end',`url(#${arrowId(link.kind)})`);}
  for(const node of panel.querySelectorAll('.adv-node'))node.classList.toggle('previewed',branch.nodeIds.has(node.dataset.id));
  for(const choice of panel.querySelectorAll('.adv-route-choice'))choice.setAttribute('aria-pressed',String(choice.dataset.previewId===id));
  panel.querySelector('#adventure-route-preview').innerHTML=routePreviewMarkup(run,id,options);
}
