// Advance this revision when a rules update invalidates saved matches.
// All match types use the same revision; obsolete games are cancelled on load.
export const RULES_REVISION='2026-12-10-adventure-mechanisms';
export const ADVENTURE_VERSION=2;
export const ADVENTURE_MAP_REVISION=7;
export const isCurrentMatch=match=>match?.rulesRevision===RULES_REVISION;
