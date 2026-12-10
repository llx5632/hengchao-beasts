import {adventureDamageBonus,adventureAffinity,adventureChangeForm,rememberAdventureHp,adventureFormAvailable} from './adventure-rules.js';
import {relayBonus,unitKey} from './adventure-upgrades.js';
import { CARD, TWIN_PARTNERS } from './data.js';
import { statusFeedback } from './status-feedback.js';
export function battleEndedBySurrender(m){return Boolean(m.mode==='battle'&&m.status==='finished'&&m.transfers?.some(t=>t.reason==='战斗投降'));}
export const RPS_HAND_NAMES = Object.freeze({rock:'石头',paper:'布',scissors:'剪刀'});
const empty=()=>({evolved:[false,false],declaredHand:[null,null],declaredStrike:[false,false],charge:[false,false],shield:[0,0],echo:[0,0],burn:[0,0],mark:[null,null],weaken:[0,0],root:[0,0],seal:[false,false],debt:[0,0],wind:[-1,-1],prediction:[null,null],foresight:[0,0],deathWard:[0,0],deathUsed:[false,false],deathPower:[0,0],reviveWard:[false,false],reviveUsed:[false,false],reflectWard:[false,false],reflectRate:[0,0],reflectCap:[0,0],reflectSource:[null,null],cooling:[0,0],coolingMultiplier:[1,1],coolingSource:[null,null]});
// One invocation per resolved, non-tied RPS. Preview/AI use the same transition.
export function applyRpsLoss(battle,loser){
  const wind=[...(battle.wind??[-1,-1])];
  if(wind[loser]>=0)wind[loser]=Math.min(2,wind[loser]+1);
  return {...battle,wind};
}
// Resolve declarations only when both hands have been revealed and there is a winner.
export function resolveDeclaredHand(battle,winner,matched){
  const declaredStrike=[false,false];
  declaredStrike[winner]=Boolean(battle.declaredHand?.[winner]&&matched);
  return {...battle,declaredHand:[null,null],declaredStrike};
}
// Keep the existence of an opponent's sealed prediction, never its private choice.
export function battleForViewer(battle,viewer){
  const prediction=[...(battle.prediction??[null,null])];
  if(prediction[1-viewer])prediction[1-viewer]='hidden';
  return {...battle,prediction};
}
export function canTwinShift(battle,player){
  const partner=TWIN_PARTNERS[battle.cards[player]], pair=battle.twinPairs?.[player];
  return Boolean(partner&&pair?.[partner]?.cardId===partner&&pair?.[battle.cards[player]]?.cardId===battle.cards[player]&&adventureFormAvailable(battle,pair[partner]));
}
export function evolutionCandidates(battle,player){
  return battle.cards[player]==='yajiaolu'&&!battle.evolved?.[player]?(battle.evolutionOptions?.[player]??[]).filter(c=>adventureFormAvailable(battle,c)):[];
}
export function skillUnavailableReason(battle,player,index){
  const card=CARD[battle.cards[player]],skill=card.skills[index];
  if(!skill)return '请选择有效技能';
  if(skill.effect==='evolve-root'&&!evolutionCandidates(battle,player).length)return '缺少可用根冠鹿，无法引根展冠';
  if(skill.effect==='twin-shift'&&!canTwinShift(battle,player))return `缺少已绑定的双生伙伴，无法使用${skill.name}`;
  if(skill.effect==='revive-ward'){
    if(battle.reviveUsed?.[player]||battle.reviveWard?.[player])return '本场回生伏印已施放，不能重复使用';
    if(battle.hp[player]<=0||battle.hp[player]*2>=card.hp)return '当前HP须严格低于半血（1～59），才能施放回生伏印';
  }
  return '';
}
export function skillAvailable(battle,player,skill){return !skillUnavailableReason(battle,player,skill);}
export function twinDamageMultiplier(skill,element){
  if(skill.effect==='twin-day')return element==='草'?2:element==='火'?.5:1;
  if(skill.effect==='twin-night')return element==='火'?2:element==='草'?.5:1;
  return 1;
}
// Snapshot the opponent's public HP at the start of this attack; no stored buff.
export function twinBloodBonus(battle,player,skill){
  const other=1-player,healthy=battle.hp[other]*2>CARD[battle.cards[other]].hp;
  return (skill.effect==='twin-healthy'&&healthy||skill.effect==='twin-wounded'&&!healthy)?skill.amount:0;
}
// A current public-value condition, never a stored buff or a retreat reaction.
export function pursuitBonus(battle,player,skill){return skill.effect==='pursuit'&&battle.remaining[1-player]===1?skill.amount:0;}
// Percentage is rounded and capped before joining the single direct skill hit.
export function percentMaxHpBonus(maxHp,skill){return skill.effect==='max-hp'?Math.min(50,Math.floor(maxHp*skill.amount/100)):0;}
// A transaction is available only while the target can actually give up a point.
export function retreatTradeBonus(battle,player,skill){return skill.effect==='retreat-trade'&&battle.remaining[1-player]>1?skill.amount:0;}
// The attack-start snapshot gates both the bonus and the later penalty grant.
export function overloadBonus(battle,player,skill){return skill.effect==='overload'&&!(battle.cooling?.[player]>0)?skill.amount:0;}
// Only the current ordinary shield can be paid; wards and debt are separate.
export function shieldStrikeBonus(battle,player,skill){return skill.effect==='shield-strike'?Math.min(70,Math.floor((battle.shield?.[player]??0)*skill.amount)):0;}
export function coolingMultiplier(battle,player){return battle.cooling?.[player]>0?(battle.coolingMultiplier?.[player]??1.5):1;}
export function declaredStrikeBonus(battle,player,skill){
  return skill.effect==='declared-strike'&&battle.declaredStrike?.[player]?skill.amount:0;
}
export function battleActions(battle,player){
  return CARD[battle.cards[player]].skills.flatMap((s,skill)=>!skillAvailable(battle,player,skill)?[]:s.effect==='evolve-root'?evolutionCandidates(battle,player).map(instance=>({type:'attack',skill,evolutionId:instance.id})):s.effect==='predict'&&!battle.prediction?.[player]?[{type:'attack',skill,prediction:'attack'},{type:'attack',skill,prediction:'retreat'}]:[{type:'attack',skill,...(s.effect==='declare-hand'?{declaredHand:'rock'}:{})}]).concat({type:'retreat'});
}
export function clearCombatStatuses(s){Object.assign(s,empty());}
export function combatStatusKey(s){return JSON.stringify([s.cards,s.twinPairs??null,s.evolutionOptions??null,s.instances??null,s.adventure??null,...Object.entries(empty()).map(([k,v])=>s[k]??v)]);}
export function combatStatusValue(s,p){
  const reflect=i=>{
    if(!s.reflectWard?.[i])return 0;
    const target=1-i,hit=Math.max(...CARD[s.cards[target]].skills.map(skill=>(skill.damage*(skill.effect==='dice'?4.25:1)+pursuitBonus(s,target,skill)+twinBloodBonus(s,target,skill)+overloadBonus(s,target,skill)+retreatTradeBonus(s,target,skill)+shieldStrikeBonus(s,target,skill)+percentMaxHpBonus(CARD[s.cards[i]].hp,skill))*twinDamageMultiplier(skill,CARD[s.cards[i]].element)*(s.weaken?.[target] ? .75 : 1)*coolingMultiplier(s,i)));
    const received=Math.min(s.hp[i],Math.max(0,hit-(s.shield?.[i]??0))),raw=Math.max(0,Math.min(s.reflectCap[i],Math.floor(received*s.reflectRate[i]/100))-(s.shield?.[target]??0));
    return Math.min(s.hp[target],raw-(s.seal?.[target]?Math.min(30,Math.floor(raw/2)):0))*.8;
  };
  const ward=i=>{const target=1-i,raw=Math.max(0,(s.deathPower?.[i]??0)-(s.shield?.[target]??0)),deferred=s.seal?.[target]?Math.min(30,Math.floor(raw/2)):0;return s.deathWard?.[i]&&s.hp[target]<=raw-deferred+(raw-deferred>0?(s.debt?.[target]??0):0)?15*s.deathWard[i]:0;};
  const coolingCost=i=>s.cooling?.[i]>0?Math.min(s.hp[i],Math.max(...CARD[s.cards[1-i]].skills.map(skill=>skill.damage*(skill.effect==='dice'?4.25:1)+overloadBonus(s,1-i,skill)+retreatTradeBonus(s,1-i,skill)+shieldStrikeBonus(s,1-i,skill)+percentMaxHpBonus(CARD[s.cards[i]].hp,skill)))*(coolingMultiplier(s,i)-1)*s.cooling[i]):0;
  const v=i=>ward(i)-coolingCost(i)+(s.reviveWard?.[i]?Math.floor(CARD[s.cards[i]].hp/2)*.8:0)+(s.charge?.[i]?20:0)+(s.shield?.[i]??0)*.7+Math.min(30,Math.floor((s.echo?.[i]??0)/2))*.6+(s.root?.[i]??0)*14+(s.seal?.[i]?15:0)-(s.debt?.[i]??0)-(s.burn?.[i]??0)*10-(s.weaken?.[i]??0)*6-(s.mark?.[i]===1-i?18:0)+((s.wind?.[i]??-1)<0?0:[18.75,37.5,50][s.wind[i]])+(s.prediction?.[i]?23:0)+(s.foresight?.[i]??0)+(s.declaredHand?.[i]?18:0)+(s.declaredStrike?.[i]?55:0);
  return v(p)+reflect(p)-v(1-p)-reflect(1-p);
}
export function combatStatuses(s,p,viewer=0){
  const c=CARD[s.cards[p]],out=[],other=1-p,add=(id,label,active,detail)=>out.push({id,label,active,detail});
  if(c.id==='yajiaolu'||s.evolutionOrigins?.[p])add('evolution',`失卡对象：${c.name}${s.evolved?.[p]?' · 已进化':c.id==='yajiaolu'?' · 幼体':''}`,Boolean(s.evolved?.[p]),'引根展冠每战单向一次，完整行动末双方存活才投入指定根冠鹿，最大及当前HP＋50，剩余撤退＋2上限5，取得2次根劲。进化前败北失去芽角鹿，成功后败北只失去投入的根冠鹿；伤势和其他状态保留，撤退与平局保卡。');
  if(c.id==='chihoubaolong'||s.cooling?.[p])add('cooling',s.cooling?.[p]?`散热开鳞 · 受直接伤害×${coolingMultiplier(s,p)} · 余${s.cooling[p]}次对方进攻`:'散热：未开启 · 沸喉焚咬可强化',!!s.cooling?.[p],`来源：${CARD[s.coolingSource?.[p]]?.name??'赤喉暴龙'}的沸喉焚咬。无散热时60＋70至130，战斗继续才获得散热。之后2次对方实际技能进攻的直接伤害×1.5，最后一次先增伤再结束，0直接扣血也计次。自己的进攻、双方撤退、猜拳和等待不计次；持续伤害、旧伤、反刺、殒爆和自伤不增幅也不计次。散热中重施仅60，不强化、不刷新、不补次；治疗、回生及双生转换保留来源与次数。用完后可再次强化，战斗结束清除。`);
  if(c.id==='huangjitun'||s.reflectWard?.[p])add('reflect-ward',s.reflectWard?.[p]?`反刺待发 · ${s.reflectRate[p]}% · 上限${s.reflectCap[p]} · 致命可触发`:'反刺：未准备',!!s.reflectWard?.[p],`来源：${CARD[s.reflectSource?.[p]]?.name??'簧棘鲀'}的绷棘待发。下次受到对方技能的正数实际直接扣血时，按100%反伤、原始反伤最多50，消耗一次；致命受击仍先反刺再判胜负。原受伤照常承受，不含溢出、旧伤、持续伤害、自伤、殒爆或另一笔反伤，不递归。0直接扣血不消费；不叠加，持续至触发或战斗结束，触发后可重新花一次进攻准备。反刺受目标护盾与封伤影响；双方归零平局保卡。`);
  if(c.id==='cangquanyuan'||s.reviveWard?.[p])add('revive-ward',s.reviveWard?.[p]?'回生伏印：待触发':s.reviveUsed?.[p]?'回生伏印：本场已用':s.hp[p]*2<c.hp?'回生伏印：可施放':'回生伏印：未到半血以下',!!s.reviveWard?.[p],'来源：回生伏印。HP严格低于半血时每战仅可施放一次；先造成15基础伤害，战斗继续则挂印，覆盖当次行动末，持续到触发或战斗结束。有效印使致命伤归零（含恰好归零）后、最终胜负前，HP直接恢复至最大HP的50%，无论溢出多少均不再扣除该次溢出。保留其他状态，不补行动；同批持续伤害双方归零仍平局，不回生。投降、属性直胜和成功撤退不触发。');
  if(c.id==='jinnangying'||s.deathWard?.[p])add('death-ward',s.deathWard?.[p]?`伏印 · 余${s.deathWard[p]}次双方行动 · 殒爆${s.deathPower[p]}`:s.deathUsed?.[p]?'伏印：本局挂印已用':'伏印：本局尚可挂印1次',!!s.deathWard?.[p],'来源：殒爆伏印。本局仅取得一次，不刷新、不返还。施放即生效并覆盖当次行动末，当次不扣次数；随后2次任一方进攻或未成功撤退内HP归零，先殒爆60再判胜负。末次先检查死亡后到期；猜拳、展示与等待不计时。殒爆可被护盾／封伤抵挡，不受攻击增减影响。双方归零平局保卡，对方存活自己仍败。投降、属性直胜、成功撤退不触发。');
  if(TWIN_PARTNERS[c.id]){const partner=CARD[TWIN_PARTNERS[c.id]],ready=canTwinShift(s,p),shift=c.skills.find(skill=>skill.effect==='twin-shift');add('twin',ready?`双生：可转为${partner.name}`:`双生：缺少${partner.name}`,ready,`伙伴：${partner.name}。${ready?`已绑定实际伙伴谱印；使用${shift.name}先造成${shift.damage}基础伤害，战斗继续则转换，占一次进攻。`:`未绑定伙伴，${shift.name}不可用。`}转换保留HP、伤势、剩余撤退、全部状态及来源计数；战败或投降只失去当前形态对应的实际卡牌。双方同次持续伤害归零仍平局保卡。`);}
  if(['twin-healthy','twin-wounded'].includes(c.skills[0].effect)){const high=s.hp[other]*2>CARD[s.cards[other]].hp,active=twinBloodBonus(s,p,c.skills[0])>0;add('twin-blood',`${high?'扬锋':'伏锋'}优势 · ${c.skills[0].name}${active?'＋35':'未强化'}`,active,`来源：${c.skills[0].name}。只按本次进攻开始时对方当前HP判断；扬锋对应严格高于半血，伏锋对应半血及以下，满足时基础25＋35至60。只强化第一技能，不积层；本次过半不重算，对方治疗或回生后下次重新判断。转换15也会改变血线，须考虑完整行动结果。`);}
  if(c.id==='xuanjiao')add('wind',(s.wind?.[p]??-1)<0?'逆风：未蓄势':s.wind[p]===0?'逆风蓄势0层':`风压${s.wind[p]}层 · 下次进攻＋${s.wind[p]*25}`,(s.wind?.[p]??-1)>=0,'来源：逆风蓄势。进入0层后每次猜拳落败积1层，每层＋25，最多2层。平手不积层；下一次任一技能进攻消耗整个蓄势，包括0层。再次使用逆风蓄势先释放旧层，再重新进入0层。未成功撤退保留，结束清空。');
  if(c.id==='mingzhiyuan'){
    const declared=s.declaredHand?.[p];
    if(declared)add('declaredHand',`已宣告${RPS_HAND_NAMES[declared]}`,true,'下次猜拳分出胜负时，用宣告的拳型获胜可强化本次俯风截羽。平手保留宣告，双方实际出拳仍秘密提交。');
    if(s.declaredStrike?.[p])add('declaredStrike','本次俯风截羽伤害＋55',true,'仅在这次胜者行动中使用俯风截羽时生效。使用展冠鸣哨或撤退会结束本次强化。');
  }
  if(c.id==='chaojing'){
    const pending=s.prediction?.[p],choice=p===viewer&&pending&&pending!=='hidden'?(pending==='attack'?'进攻':'撤退'):null;
    add('prediction',pending?(choice?`预判${choice} · 等待对方行动`:'已封存预判 · 行动后揭晓'):s.foresight?.[p]?'预判成功 · 下次进攻＋30':'预判：未布置',!!(pending||s.foresight?.[p]),`来源：伏路预判。${choice?`自己已秘密选择${choice}。`:''}对方下一次实际行动全部结束后揭晓，猜中且战斗继续则下次任一技能进攻＋30；不叠加。等待时再次施放保留原选择，不可改选。未成功撤退保留增益；成功撤退或战斗结束不追加攻击。`);
  }
  if(c.id==='panjia'||s.seal?.[p]||s.debt?.[p])add('seal',s.debt?.[p]?`待结伤势${s.debt[p]} · 再次受伤结清`:s.seal?.[p]?'封伤保护 · 暂存50%，最多30':'封伤：未生效',!!(s.seal?.[p]||s.debt?.[p]),'来源：矿甲封伤。下次对方正数直接伤害暂存一半、向下取整、最多30；再次实际受伤（含烙印）时结清，0伤害不触发。有待结伤势时使用本技能取消全部旧伤，本次不获保护；已有保护不叠加、不刷新。猜拳和行动结束不自动结清。战斗结束清空。');
  if(c.id==='xianbei')add('charge',s.charge?.[p]?'蓄势：裂风突袭＋30':'蓄势：未蓄势',!!s.charge?.[p],'来源：蓄势扑击。仅下次裂风突袭消耗，不叠加；猜拳、受伤及未成功撤退保留，结束清空。');
  if(c.id==='caiyeqiaojia')add('leaf-shield',s.shield?.[p]?`普通护盾${s.shield[p]} · 可保留或转攻`:'叶盾：未取得',!!s.shield?.[p],'合叶护身35直接伤害，战斗继续且无盾时取得35一次性盾；已有盾保留原值、不补足。下次适用直接受击整份消耗，余量不保留，0直接扣血的技能攻击也消耗；不防烙印或旧伤。振鞘掷叶60，攻击前消耗全部普通盾，按实际消耗量2倍追加最多70，不返还，不能再防反刺；封伤及各类伏印不可转化。');
  if(c.id!=='caiyeqiaojia'&&(c.id==='dielin'||s.shield?.[p]))add('shield',s.shield?.[p]?`护盾${s.shield[p]} · 下次受击消耗`:'护盾：未生效',!!s.shield?.[p],'来源：迎击护壳。抵消下次技能进攻至多15直接伤害，0伤害也消耗，余量不留、不叠加。不抵消持续伤害，不取消存活时的附加效果。');
  if(c.id==='jinzong')add('desperate',s.hp[p]<=60?'绝境生效 · 反扑60':'绝境：未生效（HP＞60）',s.hp[p]<=60,'来源：绝境反扑。使用时HP≤60总伤害60，否则30；回血高于60即失效，不自动反击。');
  if(c.id==='jiejing')add('pursuit',s.remaining[other]===1?'追击就绪 · 封路追击＋40':'追击：未满足（对方剩余撤退＞1）',s.remaining[other]===1,'来源：封路追击。使用时对方当前剩余撤退为1，本次伤害＋40；基础撤退1开局即可触发，每次独立判断、不积层。对方剩余撤退提高至2或以上即不满足。只在自己正常进攻时生效；对方成功撤退立即结束，不自动补打或阻止撤退。');
  if(c.id==='mingnang')add('echo',s.echo?.[p]?`回响记录${s.echo[p]} · 可追加${Math.min(30,Math.floor(s.echo[p]/2))}`:'回响：无受伤记录',!!s.echo?.[p],'来源：最近一次对方技能的实际直接HP损失，正数覆盖、0不覆盖，持续伤害不记录。仅借势回响消耗，一半向下取整、最多30。');
  if(s.burn?.[p])add('burn',`余烬15 · 余${s.burn[p]}次双方行动`,true,`来源：${CARD[s.cards[other]].name}的烬羽横扫。任一方进攻或撤退后，战斗仍继续则扣15；首次施加从下次行动起，猜拳不触发。先回血后持续伤害，直接击败或撤退成功立即结束。刷新至2次、不叠加；旧烙印即使本次刷新也正常触发。`);
  if(s.mark?.[p]===other)add('mark','晶痕 · 对方猛咬＋25',true,`来源：${CARD[s.cards[other]].name}的碎晶飞掷。只被施加者的裂晶猛咬消耗，不叠加；盾抵消仍消耗，猜拳及其他行动保留。`);
  if(s.weaken?.[p])add('weaken',`攻击－25% · 余${s.weaken[p]}次进攻`,true,`来源：${CARD[s.cards[other]].name}的抑力孢雾。强化后的直接伤害乘75%向下取整，再减护盾；不减回血、阻退、状态或持续伤害。0实际伤害仍消耗，撤退/猜拳不消耗，刷新为2次、不叠加。`);
  if(c.id==='genguan')add('root',s.root?.[p]?`根劲＋20 · 余${s.root[p]}次撞击`:'根劲：未蓄能',!!s.root?.[p],'来源：扎根蓄能或引根展冠。进化入场获得2次；扎根蓄能在无根劲且自己剩余撤退＜5时，实际＋1才获得2次根劲；只强化根角冲撞各＋20。已有根劲不刷新、不重复付代价，上限时无法蓄能；用完不返还撤退点数。');
  return out;
}
// Preview, real play and AI share an immutable resolver.
export function resolveCombatAction(battle,player,action){
  const state={...battle,dicePending:null,cards:[...battle.cards],hp:[...battle.hp],remaining:[...battle.remaining],...(battle.instances?{instances:[...battle.instances]}:{})};
  if(battle.adventure)state.adventure=structuredClone(battle.adventure);
  if(action.type==='attack'&&!skillAvailable(battle,player,action.skill))throw new Error(skillUnavailableReason(battle,player,action.skill));
  if(action.type==='attack'&&CARD[battle.cards[player]].skills[action.skill].effect==='evolve-root'&&!evolutionCandidates(battle,player).some(c=>c.id===action.evolutionId))throw new Error('请指定可用的根冠鹿实例');
  for(const [k,v] of Object.entries(empty()))state[k]=[...(battle[k]??v)];
  const other=1-player,startCooling=state.cooling[player],startWard=[...state.deathWard],startBurn=[...state.burn],startSeal=state.seal[player],startDebt=state.debt[player],waiting=state.prediction[other],events=[],effects={shieldSpent:0,shieldBonus:0,shieldGranted:0,retreatReduced:0,drainBasis:0,drainPotential:0,coolingApplied:[false,false],coolingConsumed:[false,false],healing:0,delay:0,ownRetreatAdded:0,burnDamage:[0,0],burnSkipped:false,deferred:[0,0],settled:[0,0],cancelled:[0,0],deathDamage:[0,0],deathTriggered:[false,false],reviveTriggered:[false,false],reviveHealing:[0,0],reflectTriggered:[false,false],reflectBasis:[0,0],reflectRaw:[0,0],reflectBlocked:[0,0],reflectDamage:[0,0],directEnded:false};
  const label=p=>CARD[state.cards[p]].name;let text='',breakdown=null;
  const feedback=[];
  function changeHP(p, before, kind){
    if(before!==state.hp[p])feedback.push({kind,p,before,after:state.hp[p],max:CARD[state.cards[p]].hp});
  }
  // Each positive damage event consumes existing debt; newly deferred damage waits
  // for another event, including a later burn event in this same action.
  function receiveDamage(p,amount,direct=false){
    if(amount<=0)return 0;
    const before=state.hp[p];
    const oldDebt=state.debt[p];let deferred=0;
    if(direct&&state.seal[p]){
      deferred=Math.min(30,Math.floor(amount/2));state.seal[p]=false;state.debt[p]=deferred;
      effects.deferred[p]+=deferred;
      events.push(`${label(p)}消耗封伤保护，暂存${deferred}伤害，再次受伤时结清`);
    }
    const damage=Math.min(state.hp[p],amount-deferred);state.hp[p]-=damage;
    if(oldDebt&&damage>0){
      const paid=Math.min(state.hp[p],oldDebt);state.hp[p]-=paid;state.debt[p]=0;effects.settled[p]+=paid;
      events.push(`${label(p)}再次受伤，结清待结伤势${oldDebt}（实际追加扣血${paid}）`);
    }
    changeHP(p,before,'hit');
    return damage;
  }
  function outcome(finished=false,winner=null){
    if(action.type==='attack'&&relayBonus(battle,player,CARD[battle.cards[player]].skills[action.skill])){
      state.adventure.relayConsumed??=[];state.adventure.relayConsumed.push(unitKey(battle,player));
    }
    if(finished&&winner===0&&state.hp[0]>0&&state.hp[1]===0&&action.type!=='surrender'&&state.adventure?.mechanisms?.includes('victory')){
      const key=unitKey(state,0);state.adventure.victoryUsed??=[];
      if(!state.adventure.victoryUsed.includes(key)){
        state.adventure.victoryUsed.push(key);const before=state.hp[0],healing=Math.ceil(CARD[state.cards[0]].hp*0.2);state.hp[0]=Math.min(CARD[state.cards[0]].hp,before+healing);
        effects.healing+=state.hp[0]-before;changeHP(0,before,'heal');events.push(`胜势回流恢复${state.hp[0]-before}HP`);
      }
    }
    const applied=action.type==='attack'&&!effects.directEnded?CARD[battle.cards[player]].skills[action.skill].effect:null;
    const refresh={burn:'burn',weaken:'weaken'}[applied]??null;
    const conditions=[];
    const conditionNames={desperate:'绝境反扑',pursuit:'封路追击','twin-blood':'双生强项'};
    if(!finished)for(const p of [0,1]){
      const previous=combatStatuses({...empty(),...battle},p);
      for(const status of combatStatuses(state,p)){
        const old=previous.find(item=>item.id===status.id);
        if(conditionNames[status.id]&&old&&old.active!==status.active){
          conditions.push({p,key:status.id,name:conditionNames[status.id],active:status.active});
        }
      }
    }
    feedback.push(...statusFeedback(battle,state,{effects,finished,refresh,target:other,conditions}));
    if(finished){effects.burnSkipped=startBurn.some(Boolean)&&!effects.burnDamage.some(Boolean);if(!state.adventure?.continuous)clearCombatStatuses(state);}
    else for(const p of [0,1])if(CARD[state.cards[p]].id==='jinzong'){
      if(battle.hp[p]>60&&state.hp[p]<=60)events.push(`${label(p)}剩余HP降至${state.hp[p]}，绝境效果生效`);
      if(battle.hp[p]<=60&&state.hp[p]>60)events.push(`${label(p)}回血高于60，绝境效果解除`);
    }
    rememberAdventureHp(state);
    return {state,finished,winner,text:text+(events.length?'；'+events.join('；'):''),events,effects,breakdown,feedback};
  }
  function revive(p){
    if(state.hp[p]!==0||!state.reviveWard[p])return false;
    state.reviveWard[p]=false;state.reviveUsed[p]=true;
    state.hp[p]=Math.floor(CARD[state.cards[p]].hp/2);
    changeHP(p,0,'heal');
    effects.reviveTriggered[p]=true;effects.reviveHealing[p]=state.hp[p];
    events.push(`${label(p)}回生伏印触发，HP恢复至最大HP的50%（${state.hp[p]}），致命伤溢出不再扣除`);
    return true;
  }
  // DoT is checked only after the complete simultaneous batch; double zero stays a draw.
  // A successful revival resumes the original action, never replays its damage.
  function deathOutcome(){
    const dead=state.hp.map(h=>h===0);
    if(!dead.some(Boolean))return null;
    if(dead.every(Boolean))return outcome(true,null);
    const fallen=dead[0]?0:1,target=1-fallen;
    if(revive(fallen))return null;
    if(state.deathWard[fallen]>0){
      const power=state.deathPower[fallen],blocked=Math.min(power,state.shield[target]);
      state.deathWard[fallen]=0;effects.deathTriggered[fallen]=true;
      if(state.shield[target]){state.shield[target]=0;events.push(`${label(target)}的护盾抵消殒爆${blocked}伤害，已消耗`);}
      effects.deathDamage[target]=receiveDamage(target,Math.max(0,power-blocked),true);
      events.push(`${label(fallen)}伏印触发，殒爆${power}，${label(target)}实际直接受伤${effects.deathDamage[target]}`);
      revive(target);
    }
    return outcome(true,state.hp[target]===0?null:target);
  }
  function actionEnd(){
    // Snapshot eligibility: newly applied damage waits; existing refreshed damage still ticks.
    const batchStart=feedback.length;
    for(const p of [0,1])if(startBurn[p]){
      effects.burnDamage[p]=receiveDamage(p,15);state.burn[p]--;
      events.push(`${label(p)}受到${effects.burnDamage[p]}烙印伤害，${state.burn[p]?`剩余${state.burn[p]}次双方行动`:'烙印已结束'}`);
    }
    if(feedback.length===batchStart+2)feedback[batchStart+1].withPrevious=true;
    const death=deathOutcome();if(death)return death;
    for(const p of [0,1])if(startWard[p]>0&&state.deathWard[p]>0){
      state.deathWard[p]--;events.push(state.deathWard[p]?`${label(p)}伏印剩余${state.deathWard[p]}次双方行动`:`${label(p)}伏印到期，本局不能重新挂印`);
    }
    if(waiting){
      state.prediction[other]=null;
      if(waiting!=='hidden'){
        const correct=waiting===action.type;
        if(correct)state.foresight[other]=30;
        events.push(`${label(other)}揭晓预判${waiting==='attack'?'进攻':'撤退'}，对方实际${action.type==='attack'?'进攻':'撤退'}，${correct?'猜中：下次进攻＋30':'未猜中'}`);
      }
    }
    if(action.type==='attack'&&CARD[battle.cards[player]].skills[action.skill].effect==='declare-hand'&&Object.hasOwn(RPS_HAND_NAMES,action.declaredHand)){
      state.declaredHand[player]=action.declaredHand;
      events.push(`${label(player)}公开宣告${RPS_HAND_NAMES[action.declaredHand]}`);
    }
    if(action.type==='attack'&&CARD[battle.cards[player]].skills[action.skill].effect==='evolve-root'){
      const instance=evolutionCandidates(battle,player).find(c=>c.id===action.evolutionId);
      if(!instance)throw new Error('请指定可用的根冠鹿实例');
      const before=state.hp[player],from=state.cards[player],oldInstance=state.instances?.[player];
      state.cards[player]='genguan';state.instances=[...(state.instances??[null,null])];state.instances[player]={...instance};
      state.hp[player]=Math.min(130,before+50);
      adventureChangeForm(state,player,oldInstance,before);state.remaining[player]=Math.min(5,state.remaining[player]+2);
      state.root[player]=2;state.evolved[player]=true;
      effects.evolved={player,from,to:'genguan',instanceId:instance.id,growth:state.hp[player]-before};
      events.push(`芽角鹿进化为根冠鹿，成长扩容HP ${before} → ${state.hp[player]}（最大130，非治疗），剩余撤退${state.remaining[player]}，获得2次根劲；战败只失去投入的根冠鹿`);
    }
    return outcome();
  }
  const usedDeclaration=state.declaredStrike[player];
  state.declaredStrike[player]=false;
  if(action.type==='retreat'){
    state.remaining[player]--;text=`选择撤退，剩余撤退点数 ${state.remaining[player]}`;
    feedback.push({kind:'retreat',p:player,beforeRemaining:battle.remaining[player],afterRemaining:state.remaining[player],escaped:state.remaining[player]===0});
    return state.remaining[player]===0?outcome(true,null):actionEnd();
  }
  const skill=CARD[state.cards[player]].skills[action.skill];
  let bonus=declaredStrikeBonus(battle,player,skill);
  if(usedDeclaration&&bonus)events.push('用宣告拳型获胜，俯风截羽伤害＋'+bonus);
  // Consume before damage, including any reflection or death reaction.
  if(skill.effect==='shield-strike'){
    effects.shieldBonus=shieldStrikeBonus(state,player,skill);effects.shieldSpent=state.shield[player];state.shield[player]=0;bonus+=effects.shieldBonus;
    events.push(`先消耗普通护盾${effects.shieldSpent}，按2倍转化追加${effects.shieldBonus}（最多70），护盾不返还`);
  }
  // Pay the retreat transaction before the one direct hit and all reactions.
  if(skill.effect==='retreat-trade'){
    const before=state.remaining[other],trade=retreatTradeBonus(state,player,skill);
    if(trade){state.remaining[other]--;effects.retreatReduced=1;bonus+=trade;events.push(`先使${label(other)}剩余撤退${before} → ${state.remaining[other]}，本次伤害＋${trade}；代价不返还`);}
    else events.push(`${label(other)}剩余撤退为1，不能实际减少，本次未取得逐客强化`);
  }
  const targetMaxHp=CARD[state.cards[other]].hp,percentBonus=percentMaxHpBonus(targetMaxHp,skill);
  if(skill.effect==='max-hp'){bonus+=percentBonus;events.push(`目标最大HP${targetMaxHp}×${skill.amount}%向下取整${Math.floor(targetMaxHp*skill.amount/100)}，追加封顶50，本次＋${percentBonus}，合为一笔直接伤害`);}
  const overload=overloadBonus(state,player,skill);if(overload){bonus+=overload;events.push(`无散热，沸喉焚咬伤害＋${overload}`);}
  const blood=twinBloodBonus(state,player,skill);
  if(blood){bonus+=blood;events.push(`${skill.effect==='twin-healthy'?'对方HP高于半血，扬锋':'对方HP不高于半血，伏锋'}优势生效，伤害＋${blood}`);}
  if(skill.effect==='revive-ward')state.reviveUsed[player]=true;
  const pursuit=pursuitBonus(state,player,skill);
  if(pursuit){bonus+=pursuit;events.push(`${label(other)}剩余撤退为1，封路追击伤害＋${pursuit}`);}
  if(state.wind[player]>=0){bonus+=state.wind[player]*25;events.push(`${label(player)}释放逆风蓄势${state.wind[player]}层，伤害＋${state.wind[player]*25}，旧蓄势结束`);state.wind[player]=-1;}
  if(state.foresight[player]){bonus+=state.foresight[player];events.push(`${label(player)}消耗预判成功增益，伤害＋${state.foresight[player]}`);state.foresight[player]=0;}
  if(skill.effect==='burst'&&state.charge[player]){bonus=skill.amount;state.charge[player]=false;events.push(`${label(player)}的蓄势已消耗，伤害＋${bonus}`);}
  if(skill.effect==='desperate'&&state.hp[player]<=60){bonus=skill.amount-skill.damage;events.push(`${label(player)}的绝境反扑生效，伤害改为${skill.amount}`);}
  if(skill.effect==='echo'){
    bonus=Math.min(skill.amount,Math.floor(state.echo[player]/2));
    if(state.echo[player])events.push(`${label(player)}的回响记录${state.echo[player]}已消耗，伤害＋${bonus}`);
    state.echo[player]=0;
  }
  if(skill.effect==='bite'&&state.mark[other]===player){bonus=skill.amount;state.mark[other]=null;events.push(`${label(other)}的晶痕已消耗，猛咬伤害＋${bonus}`);}
  if(skill.effect==='root-strike'&&state.root[player]){bonus=skill.amount;state.root[player]--;events.push(`${label(player)}消耗1次根劲，伤害＋${bonus}，剩余${state.root[player]}次`);}
  const die=skill.effect==='dice'?action.die:1;
  if(!Number.isInteger(die)||die<1||die>6)throw new Error('掷骰伤害需要有效的最终骰点');
  const adventureBonus=adventureDamageBonus(state,player,action.skill),affinity=adventureAffinity(state,player);
  bonus+=adventureBonus;
  if(adventureBonus)events.push(`冒险强化＋${adventureBonus}直接伤害`);
  if(affinity!==1)events.push(`冒险属性克制×${affinity}`);
  const raw=skill.damage*die+bonus,elementMultiplier=twinDamageMultiplier(skill,CARD[state.cards[other]].element),multiplier=state.weaken[player]?0.75:1,vulnerabilityMultiplier=coolingMultiplier(state,other),afterReduction=Math.floor(raw*elementMultiplier*affinity*multiplier*vulnerabilityMultiplier);
  // Primary skill attacks only: consume even when shields reduce HP loss to zero.
  // The final charge uses its multiplier before clearing; reactions bypass this gate.
  if(state.cooling[other]>0){state.cooling[other]--;effects.coolingConsumed[other]=true;events.push(`${label(other)}散热开鳞，本次技能直接伤害×${vulnerabilityMultiplier}，${state.cooling[other]?`剩余${state.cooling[other]}次对方进攻`:'散热结束'}`);if(!state.cooling[other]){state.coolingMultiplier[other]=1;state.coolingSource[other]=null;}}
  if(elementMultiplier!==1)events.push(`双生属性倍率×${elementMultiplier}`);
  if(state.weaken[player]){state.weaken[player]--;events.push(`${label(player)}进攻被削弱25%，${raw}→${afterReduction}，剩余${state.weaken[player]}次`);}
  const blocked=Math.min(afterReduction,state.shield[other]);
  if(state.shield[other]){state.shield[other]=0;events.push(`${label(other)}的护盾抵消${blocked}伤害，已消耗`);}
  const damage=receiveDamage(other,Math.max(0,afterReduction-blocked),true);
  if(blocked>0&&blocked===afterReduction)feedback.push({kind:'block',p:other});
  if(skill.effect==='drain'){effects.drainBasis=damage;effects.drainPotential=Math.floor(damage*skill.amount/100);}
  const directDeferred=effects.deferred[other],directSettled=effects.settled[other];
  breakdown={affinity,adventureBonus,base:skill.damage,targetMaxHp,percentBonus,die,bonus,raw,elementMultiplier,multiplier,vulnerabilityMultiplier,afterReduction,blocked,damage,directDeferred,directSettled,directLethal:state.hp[other]===0};text=`${skill.name}造成 ${damage} 伤害（直接）`;
  // Only the primary opposing skill hit can trigger a prepared reflection. Consume
  // before damage; reflection/debt/death reactions never recurse through this gate.
  if(state.reflectWard[other]&&damage>0){
    const power=Math.min(state.reflectCap[other],Math.floor(damage*state.reflectRate[other]/100));
    state.reflectWard[other]=false;state.reflectRate[other]=0;state.reflectCap[other]=0;state.reflectSource[other]=null;
    effects.reflectTriggered[other]=true;effects.reflectBasis[other]=damage;effects.reflectRaw[player]=power;
    const blocked=Math.min(power,state.shield[player]);effects.reflectBlocked[player]=blocked;
    if(state.shield[player]){state.shield[player]=0;events.push(`${label(player)}的护盾抵消反刺${blocked}伤害，已消耗`);}
    effects.reflectDamage[player]=receiveDamage(player,Math.max(0,power-blocked),true);
    events.push(`${label(other)}消耗反刺，按实际直接扣血${damage}反伤${power}；${label(player)}实际受到反刺${effects.reflectDamage[player]}伤害`);
  }
  if(state.hp.some(h=>h===0)){const death=deathOutcome();if(death){effects.directEnded=true;return death;}}
  if(CARD[state.cards[other]].id==='mingnang'&&damage>0){const old=state.echo[other];state.echo[other]=damage;events.push(`${label(other)}回响记录${old?'由'+old+'更新为':'为'}${damage}`);}
  if(skill.effect==='twin-shift'){
    const old=CARD[state.cards[player]].name,partner=TWIN_PARTNERS[state.cards[player]],oldInstance=state.instances?.[player],oldHp=state.hp[player];
    state.cards[player]=partner;
    state.instances=[...(state.instances??[null,null])];state.instances[player]=state.twinPairs[player][partner];
    adventureChangeForm(state,player,oldInstance,oldHp);
    effects.transformed={player,from:battle.cards[player],to:partner,instanceId:state.instances[player].id};
    events.push(`${old}转换为${CARD[partner].name}，继承全部战斗状态；战败将失去${CARD[partner].name}`);
  }
  // Healing is an attack aftereffect: reflection/death reactions must finish first.
  const beforeHealing=state.hp[player];
  if(skill.effect==='drain'){effects.healing=Math.min(effects.drainPotential,CARD[state.cards[player]].hp-state.hp[player]);state.hp[player]+=effects.healing;events.push(`汲取基数${effects.drainBasis}，按${skill.amount}%取整${effects.drainPotential}，自己恢复 ${effects.healing} HP`);}
  if(skill.effect==='heal'){effects.healing=Math.min(skill.amount,CARD[state.cards[player]].hp-state.hp[player]);state.hp[player]+=effects.healing;text+=`，自己恢复 ${effects.healing} HP`;}
  changeHP(player,beforeHealing,'heal');
  if(skill.effect==='delay'){effects.delay=Math.max(0,Math.min(skill.amount,CARD[state.cards[other]].retreat+2-state.remaining[other]));state.remaining[other]+=effects.delay;text+=`，对方剩余撤退 +${effects.delay}`;}
  if(skill.effect==='charge'){events.push(state.charge[player]?`${label(player)}已蓄势，不叠加`:`${label(player)}获得蓄势：裂风突袭＋${skill.amount}`);state.charge[player]=true;}
  if(skill.effect==='leaf-shield'){
    if(state.shield[player])events.push(`已有普通护盾${state.shield[player]}，保留原值，不叠加、不替换、不补足`);
    else{state.shield[player]=skill.amount;effects.shieldGranted=skill.amount;events.push(`获得一次性叶盾${skill.amount}；下次适用受击整份消耗，或主动转攻`);}
  }
  if(skill.effect==='shield'){events.push(`${label(player)}${state.shield[player]?'保持':'获得'}护盾${skill.amount}，不叠加`);state.shield[player]=skill.amount;}
  if(skill.effect==='burn'){events.push(`${label(other)}${state.burn[other]?'刷新':'获得'}余烬烙印：之后2次任一方行动末各受15伤害，不叠加`);state.burn[other]=2;}
  if(skill.effect==='mark'){events.push(state.mark[other]===player?`${label(other)}已有晶痕，不叠加`:`${label(other)}获得来自${label(player)}的晶痕`);state.mark[other]=player;}
  if(skill.effect==='weaken'){events.push(`${label(other)}${state.weaken[other]?'刷新':'获得'}攻击削弱25%：之后2次进攻，不叠加`);state.weaken[other]=2;}
  if(skill.effect==='root'){
    if(state.root[player])events.push(`${label(player)}已有${state.root[player]}次根劲，不刷新、不再增加撤退`);
    else if(state.remaining[player]>=CARD[state.cards[player]].retreat+2)events.push(`${label(player)}剩余撤退已达5，无法蓄能`);
    else{state.remaining[player]++;effects.ownRetreatAdded=1;state.root[player]=2;events.push(`${label(player)}剩余撤退＋1至${state.remaining[player]}，获得2次根劲`);}
  }
  if(skill.effect==='seal'){
    if(startDebt){state.debt[player]=0;effects.cancelled[player]=startDebt;events.push(`${label(player)}取消待结伤势${startDebt}，本次不获得封伤保护`);}
    else if(startSeal)events.push(`${label(player)}已有封伤保护，不叠加、不刷新`);
    else{state.seal[player]=true;events.push(`${label(player)}获得封伤保护：下次直接伤害暂存50%，最多30`);}
  }
  if(skill.effect==='wind'){state.wind[player]=0;events.push(`${label(player)}进入逆风蓄势0层`);}
  if(skill.effect==='predict'){
    if(state.prediction[player])events.push(`${label(player)}保留原秘密预判，不改选、不叠加`);
    else{state.prediction[player]=action.prediction??'attack';events.push(`${label(player)}封存秘密预判，等待对方下一次行动后揭晓`);}
  }
  if(skill.effect==='death-ward'){
    if(state.deathUsed[player])events.push(`${label(player)}本局挂印资格已用，只造成基础伤害，不刷新伏印`);
    else{state.deathUsed[player]=true;state.deathWard[player]=2;state.deathPower[player]=skill.amount;events.push(`${label(player)}获得伏印：当次行动末立即有效，随后2次双方行动，殒爆${skill.amount}；本局挂印资格已用`);}
  }
  if(skill.effect==='revive-ward'){state.reviveWard[player]=true;events.push(`${label(player)}获得回生伏印：待触发，立即生效；本场施放资格已用`);}
  if(skill.effect==='overload'){
    if(startCooling)events.push(`${label(player)}散热中重施，仅基础60，不强化、不刷新，保留${state.cooling[player]}次`);
    else{state.cooling[player]=2;state.coolingMultiplier[player]=1.5;state.coolingSource[player]=state.cards[player];effects.coolingApplied[player]=true;events.push(`${label(player)}获得散热开鳞：之后2次对方进攻受技能直接伤害×1.5，0扣血也计次`);}
  }
  if(skill.effect==='reflect-ward'){
    if(state.reflectWard[player])events.push(`${label(player)}已有反刺，不叠加、不补次数`);
    else{state.reflectWard[player]=true;state.reflectRate[player]=100;state.reflectCap[player]=skill.amount;state.reflectSource[player]=state.cards[player];events.push(`${label(player)}获得一次反刺：实际直接扣血100%，上限${skill.amount}，致命仍触发；持续至触发或战斗结束`);}
  }
  return actionEnd();
}
export function previewSkill(battle,player,skillIndex,die=null){
  if(CARD[battle.cards[player]].skills[skillIndex].effect==='dice'&&die===null){
    const outcomes=[1,2,3,4,5,6].map(n=>previewSkill(battle,player,skillIndex,n));
    return {random:true,outcomes,minDamage:Math.min(...outcomes.map(r=>r.damage)),maxDamage:Math.max(...outcomes.map(r=>r.damage))};
  }
  const other=1-player,skill=CARD[battle.cards[player]].skills[skillIndex],r=resolveCombatAction(battleForViewer(battle,player),player,{type:'attack',skill:skillIndex,...(die===null?{}:{die}),...(skill.effect==='evolve-root'?{evolutionId:evolutionCandidates(battle,player)[0]?.id}:{})});
  const directLethal=r.breakdown.directLethal;
  return {evolved:r.effects.evolved??null,ownShield:r.state.shield[player],shieldSpent:r.effects.shieldSpent,shieldBonus:r.effects.shieldBonus,shieldGranted:r.effects.shieldGranted,retreatReduced:r.effects.retreatReduced,drainBasis:r.effects.drainBasis,drainPotential:r.effects.drainPotential,cooling:r.state.cooling,coolingApplied:r.effects.coolingApplied,coolingConsumed:r.effects.coolingConsumed,reflectTriggered:r.effects.reflectTriggered,reflectBasis:r.effects.reflectBasis,reflectRaw:r.effects.reflectRaw,reflectBlocked:r.effects.reflectBlocked,reflectDamage:r.effects.reflectDamage,reviveTriggered:r.effects.reviveTriggered,reviveHealing:r.effects.reviveHealing,transformed:r.effects.transformed??null,deferred:r.effects.deferred,settled:r.effects.settled,cancelled:r.effects.cancelled,deathDamage:r.effects.deathDamage,deathTriggered:r.effects.deathTriggered,damage:r.breakdown.damage,healing:r.effects.healing,delay:r.effects.delay,targetHp:r.state.hp[other],ownHp:r.state.hp[player],targetRetreat:r.state.remaining[other],ownRetreat:r.state.remaining[player],ownRetreatAdded:r.effects.ownRetreatAdded,burnDamage:r.effects.burnDamage,burnSkipped:r.effects.burnSkipped,selfDefeat:r.finished&&r.winner===other,draw:r.finished&&r.winner===null,lethal:r.finished&&r.winner===player,statusChanges:r.feedback.filter(cue=>cue.kind==='status'),effectSkipped:r.effects.directEnded&&['evolve-root','declare-hand','leaf-shield','drain','overload','revive-ward','heal','delay','charge','shield','burn','mark','weaken','root','seal','wind','predict','twin-shift','death-ward','reflect-ward'].includes(skill.effect),events:r.events,breakdown:r.breakdown};
}

export function combatOutcomes(battle,player,action){
  const dice=action.type==='attack'&&CARD[battle.cards[player]].skills[action.skill].effect==='dice'&&action.die===undefined;
  return dice?[1,2,3,4,5,6].map(die=>resolveCombatAction(battle,player,{...action,die})):[resolveCombatAction(battle,player,action)];
}
export function expectedCombatScore(battle,player,action,score){
  const results=combatOutcomes(battle,player,action),values=results.map(score),mean=values.reduce((a,b)=>a+b,0)/values.length;
  return values.length===1?mean:values.reduce((sum,v)=>sum+Math.max(v,mean),0)/6;
}
export function immediateCombatScore(battle,player,result){
  if(result.finished)return result.winner===player?100000:result.winner===null?0:-100000;
  return battle.hp[1-player]-result.state.hp[1-player]+result.state.hp[player]-battle.hp[player]+combatStatusValue(result.state,player)-combatStatusValue(battle,player)-5*result.effects.retreatReduced;
}
export function simpleDiceChoice(battle,player){
  const pending=battle.dicePending,action={type:'attack',skill:pending.skill};
  const keep=resolveCombatAction(battleForViewer(battle,player),player,{...action,die:pending.first});
  const score=r=>immediateCombatScore(battle,player,r);
  const reroll=combatOutcomes(battleForViewer(battle,player),player,action).reduce((sum,r)=>sum+score(r),0)/6;
  return score(keep)>=reroll?'dice-keep':'dice-reroll';
}
