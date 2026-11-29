import { RaidBoss } from '../src/game/raid/arena/raid-boss.ts';
import { RaidMatch } from '../src/game/raid/raid-match.ts';
import { createRaidFeature } from '../src/game/raid/session/raid-feature.ts';
import * as legacy from '../src/game/raid/replay/legacy/v39-v60.mjs';

export function matchWithRules(heroes, aspect, loadouts, version) {
  return version === undefined
    ? new RaidMatch(heroes, aspect, loadouts)
    : new legacy.RaidMatch(heroes, aspect, loadouts, version);
}

export function bossWithRules(version) {
  return version === undefined ? new RaidBoss() : new legacy.RaidBoss(version);
}

export function featureForMatch(match) {
  return match instanceof RaidMatch ? createRaidFeature(match) : legacy.createRaidFeature(match);
}

export { legacy };
