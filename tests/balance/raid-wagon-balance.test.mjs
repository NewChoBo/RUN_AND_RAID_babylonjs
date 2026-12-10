import assert from 'node:assert/strict';
import test from 'node:test';
import { hofTurretView } from '../../src/game/heroes/hof/hof-turret-view.ts';
import { HERO_IDS, PRACTICE_HERO_IDS } from '../../src/game/heroes/hero-id.ts';
import { heroSkillAimKind, heroBasicReach } from '../../src/game/heroes/hero-catalog.ts';
import { RaidMatch, ROUND_TICKS, WAGON_HP } from '../../src/game/raid/raid-match.ts';
import { driveRaidBots } from '../../src/game/raid/bots/raid-bots.ts';
import { planarDistance } from '../../src/shared/math.ts';
import { wagonContact, wagonCenter } from '../../src/game/raid/arena/wagon.ts';
import { createRaidFeature } from '../../src/game/raid/session/raid-feature.ts';
import { GameSession } from '../../src/game/session/game-session.ts';

// A sweep of full matches (every hero, every cast offset, both sides): minutes, not seconds.
// `npm run test:balance` runs it; `npm test` leaves it out.

function battle(hero) {
  const match = new RaidMatch(hero);
  const session = new GameSession([createRaidFeature(match)]);
  for (const r of match.combatants) session.addPlayer(String(r.slot), { slot: r.slot });
  const send = (slot, action, payload) =>
    session.dispatch(String(slot), { kind: 'raid.' + action, payload }).ok;
  return { match, send };
}

test('each loadout contests wagon damage per active runner when the same teams swap sides', () => {
  const castInterval = 45;
  function play({ match, send }, slot, castOffset) {
    const hero = match.combatants[slot].hero;
    const humanSlots = new Set([slot]);
    const activeTicks = [0, 0];
    while (!match.result) {
      for (const runner of match.combatants) if (!runner.respawn) activeTicks[runner.team]++;
      driveRaidBots(match, send, humanSlots);
      if (match.tick % castInterval === castOffset) {
        const r = match.combatants[slot];
        const priority = [3];
        const towers = hofTurretView(r.heroView)?.turrets;
        const wagon = wagonCenter(match.tick);
        const contact = wagonContact(r, match.tick);
        const blast = match.skillRange(slot, 3).radius;
        if (towers && !towers.some((t) => planarDistance(t, wagonContact(t, match.tick)) <= blast))
          priority.length = 0;
        if (hero === 'rildin') {
          // Advance closes on the road while the wagon keeps moving. Weave basics once in reach.
          const gap = planarDistance(r, contact);
          if (gap > heroBasicReach(r, match.tick)) priority.push(2);
          if (gap <= match.skillRange(slot, 0).range) priority.push(0);
        } else if (hero === 'longshot') {
          priority.push(1, 0);
        } else if (hero === 'jade') {
          const carrier = match.combatants[r.lastWard ?? r.slot];
          const gap = planarDistance(carrier, wagonContact(carrier, match.tick));
          if (gap > 8) priority.length = 0;
          if (gap <= match.skillRange(slot, 1).radius) priority.push(1);
          if (gap <= 7) priority.push(2);
          priority.push(0);
        } else priority.push(1, 2, 0);
        for (const skill of priority) {
          const kind = heroSkillAimKind(hero, skill);
          const gap = planarDistance(r, contact);
          const placement =
            towers && gap > 5.99
              ? {
                  x: r.x + ((contact.x - r.x) * 5.99) / gap,
                  z: r.z + ((contact.z - r.z) * 5.99) / gap,
                }
              : towers
                ? contact
                : wagon;
          const payload =
            kind === 'field' || kind === 'leap'
              ? { skill, ...placement }
              : kind === 'direction'
                ? { skill, dx: wagon.x - r.x, dz: wagon.z - r.z }
                : kind === 'target'
                  ? { skill, target: 'wagon' }
                  : kind === 'ward'
                    ? { skill, ally: r.slot }
                    : { skill };
          // A burst around the caster is held until the hull is inside it.
          const reach = match.skillRange(slot, skill).radius;
          if (kind === 'pulse' && reach > 0 && hero !== 'jade' && gap > reach) continue;
          if (send(slot, 'cast', payload)) break;
        }
      }
      match.step();
    }
    assert.ok(
      match.damage.every((damage) => damage > 0),
      hero + ' ' + match.damage,
    );
    if (match.result.reason === 'destruction') {
      assert.ok(match.damage[match.result.winner] >= WAGON_HP || match.result.winner === 'draw');
    } else assert.equal(match.tick, ROUND_TICKS);
    return { damage: match.damage, activeTicks };
  }
  for (const hero of HERO_IDS) {
    const totals = [0, 1].map(() => ({ damage: 0, activeTicks: 0 }));
    // Short pillar windows can stun a scripted caster on one offset but leave the next free.
    // Include every starting tick so a particular alignment cannot determine the balance result.
    for (let offset = 0; offset < castInterval; offset++) {
      const first = battle(hero);
      const [a, b, c, d] = first.match.combatants.map((runner) => runner.hero);
      const blue = play(first, 0, offset);
      const red = play(battle([c, d, a, b]), 2, offset);
      for (const [team, total] of totals.entries()) {
        total.damage += blue.damage[team] + red.damage[1 - team];
        total.activeTicks += blue.activeTicks[team] + red.activeTicks[1 - team];
      }
    }
    const rates = totals.map(({ damage, activeTicks }) => damage / activeTicks);
    // At 12,000 wagon HP (rules 109), the measured minima were 52.45% for Swift and 40.48% for Rend.
    // The sweep still passes at 40,000.
    // Allow about 2.5 percentage points of headroom in each group.
    const floor = PRACTICE_HERO_IDS.includes(hero) ? 0.38 : 0.5;
    assert.ok(Math.min(...rates) >= Math.max(...rates) * floor, hero + ' ' + rates);
  }
});
