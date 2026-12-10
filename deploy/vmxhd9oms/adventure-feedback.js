import {CARD} from './data.js';
import {adventureHp,NODE_LABELS} from './adventure.js';
import {MECHANISMS} from './adventure-upgrades.js';

// Presentation receipts never change game state, rewards or save compatibility.
const RECEIPT='hengchao-adventure-feedback';
export function adventureFeedbackCues(before,after){
  const a=before?.adventure,b=after?.adventure;
  if(!a||!b||a.id!==b.id)return [];
  const cues=[];
  const gained=(b.mechanisms??[]).filter(key=>!a.mechanisms?.includes(key));
  if(gained.length)cues.push({kind:'upgrade',name:MECHANISMS[gained[0]].name});
  if(b.node?.id&&a.node?.id!==b.node.id){
    cues.push({kind:'route',from:a.position,to:b.node.id});
    if(b.node.fromEvent)cues.push({kind:'event',nodeId:b.node.id,type:b.node.type});
  }
  const healed=[],rested=[];
  for(const c of b.team){
    const old=a.team.find(v=>v.id===c.id);if(!old)continue;
    const from=adventureHp(old),to=adventureHp(c);
    if(to>from)healed.push({id:c.id,from,to,max:CARD[c.cardId].hp});
    else if(c.rest>old.rest)rested.push(c.id);
  }
  if(healed.length)cues.push({kind:'heal',members:healed});
  else if(rested.length)cues.push({kind:'rest',members:rested});
  if(b.potions>a.potions)cues.push({kind:'potion',amount:b.potions-a.potions});
  const earned=(b.goldEarned??0)-(a.goldEarned??0);
  if(earned>0)cues.push({kind:'coins',amount:earned,from:a.gold??0,to:b.gold??0});
  const sold=(b.shop??[]).filter(v=>v.sold&&!a.shop?.find(o=>o.id===v.id)?.sold);
  if(a.status==='merchant'&&sold.length)cues.push({kind:'purchase',item:sold[0].id,amount:(a.gold??0)-(b.gold??0),from:a.gold??0,to:b.gold??0});
  for(const reward of b.bonusRewards??[]){
    const old=a.bonusRewards?.find(v=>v.nodeId===reward.nodeId);
    if(!old&&reward.status==='pending')cues.push({kind:'pack-found',nodeId:reward.nodeId});
    if(old?.status==='pending'&&reward.status==='claimed')cues.push({kind:'pack-claim',nodeId:reward.nodeId});
  }
  if(a.status!=='won'&&b.status==='won')cues.push({kind:'clear',packs:5});
  return cues;
}

export function relayFeedbackCues(before,after){
  if(!before?.expedition||!after?.expedition||!after.battle)return [];
  const cues=[];
  for(const p of [0,1]){
    const id=before.battle?.instances[p]?.id;
    if(id&&!before.expedition.out[p].includes(id)&&after.expedition.out[p].includes(id)){
      cues.push({kind:'relay-out',side:p,escaped:after.expedition.escaped[p].some(c=>c.id===id)});
    }
    if(after.phase==='battle-reveal'&&id&&after.battle.instances[p].id!==id)cues.push({kind:'relay-in',side:p});
  }
  return cues;
}

export function rememberAdventureFeedback(session,cues,storage,now=Date.now()){
  try{(storage??globalThis.sessionStorage)?.setItem(RECEIPT,JSON.stringify({id:session.adventure.id,node:session.adventure.node?.id,at:now,cues}));}catch{}
}
export function consumeAdventureFeedback(session,storage,now=Date.now()){
  try{
    storage??=globalThis.sessionStorage;
    const value=JSON.parse(storage?.getItem(RECEIPT)??'null');storage?.removeItem(RECEIPT);
    if(value?.id!==session.adventure?.id||value.node!==session.adventure?.node?.id||now-value.at>15000||now<value.at)return [];
    return Array.isArray(value.cues)?value.cues:[];
  }catch{return [];}
}

// Short original synthesized cues. The same samples can be rendered offline for QA.
export const ADVENTURE_SOUND_NOTES={
  upgrade:[[0,440,.1],[.1,660,.18]],
  route:[[0,196,.09],[.1,294,.1]],event:[[0,523,.12],[.12,784,.2]],
  'relay-out':[[0,185,.12],[.08,123,.15]],'relay-in':[[0,294,.08],[.08,440,.12]],
  heal:[[0,392,.2],[.1,494,.22],[.2,587,.26]],rest:[[0,330,.14]],potion:[[0,440,.1],[.09,660,.15]],
  coins:[[0,1175,.08],[.07,1568,.12]],purchase:[[0,784,.08],[.08,523,.14]],
  'pack-found':[[0,523,.15],[.12,659,.15],[.24,1047,.3]],
  'pack-claim':[[0,659,.1],[.09,784,.12],[.18,1047,.2]],
  clear:[[0,392,.18],[.13,523,.18],[.26,659,.18],[.4,784,.2],[.57,1047,.38]]
};
export function adventureSoundSamples(kind,sampleRate=22050){
  const notes=ADVENTURE_SOUND_NOTES[kind]??[],length=Math.ceil(Math.max(0,...notes.map(([at,,duration])=>at+duration)) *sampleRate);
  const samples=new Float32Array(length);
  for(const [at,hz,duration] of notes)for(let i=0;i<duration*sampleRate&&Math.floor(at*sampleRate)+i<length;i++){
    const t=i/sampleRate,env=Math.min(1,t/.009)*Math.pow(1-t/duration,2),phase=t*hz*Math.PI*2;
    samples[Math.floor(at*sampleRate)+i]+=(Math.sin(phase)*.65+Math.sin(phase*2)*.18+Math.sin(phase*3)*.06)*env*.28;
  }
  return samples;
}
export function adventureTransitionDuration(cues,{reducedMotion=false,audible=true}={}){
  let duration=reducedMotion?140:cues.some(c=>c.kind==='clear')?800:460;
  if(!audible)return duration;
  const kinds=[...new Set(cues.map(c=>c.kind))].filter(kind=>!cues.some(c=>c.kind==='clear')||kind==='clear');
  for(const [index,kind] of kinds.entries()){
    const end=Math.max(0,...(ADVENTURE_SOUND_NOTES[kind]??[]).map(([at,,length])=>at+length));
    duration=Math.max(duration,Math.ceil((end+Math.min(3,index)*.1)*1000)+60);
  }
  return duration;
}

export function createAdventureFeedback(root,getSettings,doc=globalThis.document){
  // The rule harness has no layout/audio surface.
  if(!doc?.createElement||!root?.append)return {show(){},clear(){},sync(){},unlock(){},hide(){},transition(cues,done){done();}};
  let context=null,master=null,layer=null,pending=null,navigation=null;
  const animations=[],cleanup=[],sources=new Set(),buffers=new Map();
  const reduced=()=>globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
  function sync(){if(master)master.gain.value=getSettings().effectsEnabled?Math.max(0,Math.min(100,getSettings().effectsVolume??70))/100:0;}
  function unlock(){
    if(!getSettings().effectsEnabled||doc.hidden)return;
    try{
      const Audio=globalThis.AudioContext??globalThis.webkitAudioContext;
      if(!context&&Audio){context=new Audio();master=context.createGain();master.connect(context.destination);sync();}
      if(context?.state==='suspended')context.resume()?.catch(()=>{});
    }catch{}
  }
  function sound(kind,delay=0){
    if(!getSettings().effectsEnabled||!getSettings().effectsVolume||doc.hidden)return;
    unlock();if(!context||context.state==='closed')return;
    try{
      if(!buffers.has(kind)){const data=adventureSoundSamples(kind,context.sampleRate),buffer=context.createBuffer(1,Math.max(1,data.length),context.sampleRate);buffer.getChannelData(0).set(data);buffers.set(kind,buffer);}
      const source=context.createBufferSource();source.buffer=buffers.get(kind);source.connect(master);sources.add(source);
      source.onended=()=>{sources.delete(source);source.disconnect();};source.start(context.currentTime+delay);
    }catch{}
  }
  function clear(){
    for(const a of animations.splice(0))a.cancel();
    for(const fn of cleanup.splice(0))fn();
    layer?.remove();layer=null;
  }
  function animate(el,frames,options){if(el?.animate&&!reduced())animations.push(el.animate(frames,{duration:460,easing:'cubic-bezier(.2,.8,.2,1)',...options}));}
  function highlight(el){if(!el)return;el.classList.add('adventure-fx-focus');cleanup.push(()=>el.classList.remove('adventure-fx-focus'));}
  function number(el,from,to){
    if(!el||!Number.isFinite(from)||!Number.isFinite(to))return;
    highlight(el);if(reduced())return;
    const start=performance.now();let frame;
    const tick=now=>{el.textContent=String(Math.round(from+(to-from)*Math.min(1,(now-start)/460)));if(now-start<460)frame=requestAnimationFrame(tick);};
    frame=requestAnimationFrame(tick);cleanup.push(()=>{cancelAnimationFrame(frame);el.textContent=String(to);});
  }
  function tray(){
    if(!layer){layer=doc.createElement('div');layer.className='adventure-feedback-layer';layer.setAttribute('aria-live','polite');root.append(layer);}
    return layer;
  }
  function badge(kind,label,symbol){
    const el=doc.createElement('div');el.className=`adventure-fx-badge is-${kind}`;el.dataset.adventureFx=kind;
    const mark=doc.createElement('span');mark.className='adventure-fx-symbol';mark.textContent=symbol;mark.setAttribute('aria-hidden','true');
    if(kind.startsWith('pack-'))mark.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m3 7 9-4 9 4-9 4-9-4Zm0 0v11l9 4 9-4V7m-9 4v11m-5-17 10 4"/></svg>';
    const text=doc.createElement('strong');text.textContent=label;el.append(mark,text);tray().append(el);
    animate(el,[{opacity:0,transform:'translateY(14px) scale(.94)'},{opacity:1,transform:'translateY(0) scale(1)'}]);return el;
  }
  const find=(selector,id,attr)=>Array.from(root.querySelectorAll(selector)).find(el=>el.getAttribute(attr)===id);
  function show(cues,{sound:audible=true,summary=false}={}){
    clear();if(doc.hidden||!cues.length)return;
    const ending=root.querySelector('.adv-ending');
    if(ending&&cues.some(c=>c.kind==='clear')){
      ending.scrollIntoView({block:'center',behavior:'instant'});
      cues=cues.filter(c=>['clear','pack-found'].includes(c.kind));
    }
    const played=new Set();
    for(const cue of cues){
      if(audible&&!played.has(cue.kind)&&(!cues.some(c=>c.kind==='clear')||cue.kind==='clear')){sound(cue.kind,Math.min(3,played.size)*.1);played.add(cue.kind);}
      if(cue.kind==='upgrade'){badge('upgrade',`已获得 · ${cue.name}`,'✦');
      }else if(cue.kind==='route'){
        const to=find('.adv-node',cue.to,'data-id'),from=find('.adv-node',cue.from,'data-id');highlight(to);
        highlight(find('[data-edge]',`${cue.from}>${cue.to}`,'data-edge'));
        if(to&&!reduced()){
          const target=to.getBoundingClientRect(),start=from?.getBoundingClientRect()??{left:target.left,top:target.top+36,width:target.width,height:target.height};
          const marker=doc.createElement('i');marker.className='adventure-route-traveller';marker.dataset.adventureFx='route';doc.body.append(marker);cleanup.push(()=>marker.remove());
          marker.style.left=`${target.left+target.width/2}px`;marker.style.top=`${target.top+target.height/2}px`;
          animate(marker,[{transform:`translate(-50%,-50%) translate(${start.left+start.width/2-target.left-target.width/2}px,${start.top+start.height/2-target.top-target.height/2}px)`,opacity:.4},{transform:'translate(-50%,-50%)',opacity:1}],{duration:360});
        }else badge('route','启程','◇');
      }else if(cue.kind==='event'){
        const node=find('.adv-node',cue.nodeId,'data-id');
        if(node){const glyph=node.querySelector('.adv-node-glyph'),label=node.querySelector('strong');if(glyph)glyph.textContent={battle:'⚔',point:'◆',merchant:'◇',heal:'✚',rest:'❧',potion:'✚'}[cue.type]??'◇';if(label)label.textContent=NODE_LABELS[cue.type];animate(node,[{transform:'rotateY(-85deg)',opacity:.25},{transform:'rotateY(0)',opacity:1}],{duration:350});}
        badge('event',NODE_LABELS[cue.type]??'新的相逢','✦');
      }else if(cue.kind==='heal'){
        for(const member of cue.members){
          const el=find('[data-member-id]',member.id,'data-member-id');highlight(el);
          number(el?.querySelector('[data-member-hp]'),member.from,member.to);
          animate(el?.querySelector('.adv-health-track i'),[{width:`${member.from/member.max*100}%`},{width:`${member.to/member.max*100}%`}],{duration:650});
          animate(el,[{boxShadow:'0 0 0 0 #78c79b00'},{boxShadow:'0 0 26px 3px #78c79b88'},{boxShadow:'0 0 0 0 #78c79b00'}],{duration:850});
        }
        badge('heal',cue.members.length>1?`${cue.members.length}张谱印恢复`:`HP ＋${cue.members[0].to-cue.members[0].from}`,'✚');
      }else if(cue.kind==='rest'){
        for(const id of cue.members)highlight(find('[data-member-id]',id,'data-member-id')?.querySelector('.adv-rest-count'));
        if(summary)badge('rest','小队休整','❧');
      }else if(cue.kind==='potion'){highlight(root.querySelector('[data-potion-count]'));badge('potion',`疗伤药 ＋${cue.amount}`,'✚');
      }else if(cue.kind==='coins'||cue.kind==='purchase'){
        number(root.querySelector('[data-adventure-gold]'),cue.from,cue.to);
        if(cue.kind==='purchase')highlight(find('[data-shop-item]',cue.item,'data-shop-item'));
        badge(cue.kind,cue.kind==='coins'?`金币 ＋${cue.amount}`:`购买成功 · −${cue.amount}金币`,'◈');
      }else if(cue.kind==='pack-found'){
        const el=find('[data-bonus-node]',cue.nodeId,'data-bonus-node');highlight(el);
        animate(el,[{opacity:.3,transform:'translateY(16px) scale(.97)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:700});
        badge(cue.kind,'发现补给包','⬡');
      }else if(cue.kind==='pack-claim'){badge(cue.kind,'补给包 ＋1 · 已领取','⬡');highlight(root.querySelector('[data-pack-balance]'));
      }else if(cue.kind==='clear'){
        const seal=root.querySelector('.adv-ending-seal');highlight(root.querySelector('.adv-ending'));
        animate(seal,[{transform:'scale(1.5) rotate(-12deg)',opacity:0},{transform:'scale(.95) rotate(2deg)',opacity:1},{transform:'scale(1) rotate(0)',opacity:1}],{duration:800});
        badge('clear','冒险通关 · 补给包 ×5','⚑');
      }else if(cue.kind==='relay-out'||cue.kind==='relay-in'){
        const el=root.querySelector(`.board [data-feedback-side="${cue.side}"]`);highlight(el);
        const board=el?.closest('.board');if(board){board.classList.add('adventure-relay-frame');cleanup.push(()=>board.classList.remove('adventure-relay-frame'));}
        const out=cue.kind==='relay-out';
        animate(el,out?[{opacity:1,transform:'translateX(0)'},{opacity:.42,transform:`translateX(${cue.side?20:-20}px)`}]:[{opacity:.3,transform:`translateX(${cue.side?28:-28}px)`},{opacity:1,transform:'translateX(0)'}],{duration:280,delay:out?180:0,fill:out?'forwards':'none'});
        badge(cue.kind,`${cue.side?'对手':'我方'}${out?(cue.escaped?'撤退':'退场'):'接战'}`,out?'↗':'◇');
      }
    }
    // All labels persist briefly, then leave the normal page unobstructed.
    const current=layer;const timeout=setTimeout(()=>{if(current===layer)clear();},2600);cleanup.push(()=>clearTimeout(timeout));
  }
  function finish(){clearTimeout(navigation);const done=pending;pending=null;clear();done?.();}
  function transition(cues,done,options={}){
    if(pending)return;
    if(!cues.length||doc.hidden){done();return;}
    pending=done;show(cues,{summary:true,...options});
    navigation=setTimeout(finish,adventureTransitionDuration(cues,{reducedMotion:reduced(),audible:!!getSettings().effectsEnabled&&getSettings().effectsVolume>0}));
  }
  function hide(){for(const source of sources){try{source.stop();}catch{}}sources.clear();clear();if(pending)finish();}
  return {show,clear,sync,unlock,transition,hide};
}
