import {settleAdventureEncounter,awardAdventurePack} from './adventure.js';

// The ordinary scene operates on the node match, while saves retain its original match and collection.
export function adventureSceneSnapshot(scene,ordinaryMatch){
  return {...scene,match:ordinaryMatch,adventure:{...scene.adventure,match:scene.match}};
}
export function settleAdventureScene(scene,ordinaryMatch){
  const next=adventureSceneSnapshot(scene,ordinaryMatch);
  next.adventure=settleAdventureEncounter(next.adventure);
  return awardAdventurePack(next);
}
