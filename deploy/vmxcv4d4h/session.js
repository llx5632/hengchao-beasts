import { RULES_REVISION, ADVENTURE_VERSION, ADVENTURE_MAP_REVISION, isCurrentMatch } from './match-rules.js';
import { CARDS, CARD, STARTERS } from './data.js';
import { createMatch } from './engine.js';
import { normalizeDifficulty } from './ai.js';
import { DEFAULT_MUSIC_VOLUME, DEFAULT_EFFECTS_VOLUME } from './audio-settings.js';
import { normalizeSupply } from './supply.js';
import { newTutorial } from './tutorial.js';

// Keep the earlier hotseat save separate from the local player-versus-AI edition.
export { RULES_REVISION };
export const SAVE_KEY = 'hengchao-local-pve-v2';
export function freshSession({laboratory=false}={}) {
  const initial=laboratory?CARDS:STARTERS.map(id=>CARD[id]);
  return {
    version: 2,
    rulesRevision: RULES_REVISION,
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
  const rulesChanged=session.rulesRevision!==RULES_REVISION;
  let changed=rulesChanged,cancelled=false;
  if(rulesChanged||session.match&&!isCurrentMatch(session.match)){
    cancelled=Boolean(session.match);session.match=null;
    session.selectionLobby=false;session.selectionDrafts={};changed=true;
  }
  const adventure=session.adventure;
  if(adventure&&(rulesChanged||!isCurrentMatch(adventure)||adventure.version!==ADVENTURE_VERSION||adventure.mapRevision!==ADVENTURE_MAP_REVISION||adventure.match&&!isCurrentMatch(adventure.match))){
    session.adventure=null;cancelled=true;changed=true;
  }
  if(session.tutorial?.match&&(rulesChanged||!isCurrentMatch(session.tutorial.match))){
    const status=session.tutorial.status;
    session.tutorial=['active','paused'].includes(status)?newTutorial('available'):{...session.tutorial,match:null,draft:[]};
    cancelled=true;changed=true;
  }
  if(cancelled)session.releaseNotice='对局规则已更新，旧对局已取消；收藏和已结算奖励保留。';
  session.rulesRevision=RULES_REVISION;
  return changed;
}
export function createLocalMatch(mode, players, difficulty='easy') {
  const match = createMatch(mode, players.map(player => player.cards));
  match.difficulty = normalizeDifficulty(difficulty);
  match.controls = ['human', 'ai'];
  match.playerNames = players.map(player => player.name);
  return match;
}
