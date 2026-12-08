// Fixtures for tests whose subject starts after the opening choice. Real opening
// creation/selection is exercised separately, without bypassing it in the game.
export * from '../../dist/adventure.js';
import {createAdventure as begin} from '../../dist/adventure.js';
export function createAdventure(...args){const run=begin(...args);run.status='map';run.offers=[];return run;}
