import { CARD_GRANTS, applyCardGrants } from './session-migrations.js';
import { CARDS, CARD, STARTERS } from './data.js';
import { createMatch } from './engine.js';
import { normalizeDifficulty } from './ai.js';
import { DEFAULT_MUSIC_VOLUME, DEFAULT_EFFECTS_VOLUME } from './audio-settings.js';
import { normalizeSupply } from './supply.js';
import { newTutorial } from './tutorial.js';

// Keep the earlier hotseat save separate from the local player-versus-AI edition.
export const RULES_REVISION = '2026-11-02-wind-prediction';
export const SAVE_KEY = 'hengchao-local-pve-v2';
export const COLLECTION_REVISION = '2026-12-02-five-starters';
export function freshSession({laboratory=false}={}) {
  const initial=laboratory?CARDS:STARTERS.map(id=>CARD[id]);
  return {
    version: 2,
    rulesRevision: RULES_REVISION,
    collectionRevision: COLLECTION_REVISION,
    ...Object.fromEntries(CARD_GRANTS.map(({flag})=>[flag,true])),
    difficulty: 'easy',
    autoAdvance: true,
    battleCompact: true,
    musicEnabled: true,
    effectsEnabled: true,
    musicVolume: DEFAULT_MUSIC_VOLUME,
    effectsVolume: DEFAULT_EFFECTS_VOLUME,
    lineupPresets: [],
    selectionDrafts: {},
    supply: normalizeSupply(null,initial.map(card=>({id:`local-0-${card.id}`,cardId:card.id}))),
    players: ['探索者', '群岛 AI'].map((name, player) => ({
      name,
      cards: (player===0?initial:CARDS).map(card => ({id:`local-${player}-${card.id}`, cardId:card.id})),
    })),
    match: null,
  };
}
export function upgradeSession(session) {
  if(session.collectionRevision!==COLLECTION_REVISION){
    const preferences=Object.fromEntries(['difficulty','autoAdvance','battleCompact','musicEnabled','effectsEnabled','musicVolume','effectsVolume'].filter(key=>key in session).map(key=>[key,session[key]]));
    for(const key of Object.keys(session))delete session[key];
    Object.assign(session,freshSession(),preferences,{tutorial:newTutorial(),easterEgg:null,selectionLobby:false,
      releaseNotice:'起步规则已更新：玩家收藏统一重置为五属性低阶卡，旧对局和补给进度已清空；AI保留全卡池。接下来可体验新增抽卡教学。'});
    return true;
  }
  let changed=applyCardGrants(session);
  if(session.rulesRevision!==RULES_REVISION){
    if(session.match){session.match=null;session.releaseNotice='技能规则已更新，旧对局已清理；收藏及已结算的赢失卡结果保留。';}
    session.selectionLobby=false;session.selectionDrafts={};session.rulesRevision=RULES_REVISION;changed=true;
  }
  return changed;
}
export function createLocalMatch(mode, players, difficulty='easy') {
  const match = createMatch(mode, players.map(player => player.cards));
  match.difficulty = normalizeDifficulty(difficulty);
  match.controls = ['human', 'ai'];
  match.playerNames = players.map(player => player.name);
  return match;
}
