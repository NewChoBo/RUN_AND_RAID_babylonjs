import assert from 'node:assert/strict';
import test from 'node:test';
import { courtyard } from '#content/terrain/courtyard.ts';
import { BattleRoyale } from '#game/arena/battle-royale.ts';
import { freeForAll } from '#game/arena/arena-match.ts';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';

const heroes = ['rildin', 'froze', 'abyss', 'longshot'];
await loadHeroes(heroes);

/** Each guard faces one hit from the field of the given damageType; the zone never closes on it. */
function strike(hero, damageType) {
  const entrants = heroes.map((h, x) => ({ hero: h, facing: 0, spawn: { x: 4 * x, z: 0 } }));
  const game = new BattleRoyale(freeForAll(entrants), courtyard, {
    center: { x: 0, z: 0 },
    initialRadius: 99,
    finalRadius: 99,
    waitTicks: 9999,
    shrinkTicks: 1,
    damagePerSecond: 1,
  });
  const slot = heroes.indexOf(hero);
  const body = game.match.combatants[slot];
  body.heroView.guardUntil = game.match.tick + 10;
  const hp = body.hp;
  game.match.strikeFromArena(slot, 50, 0, damageType);
  game.step([]);
  return { blocked: body.hp === hp, guardUntil: body.heroView.guardUntil };
}

test("Rildin's counter takes a physical slam from the field but not magic lightning", () => {
  assert.deepEqual(strike('rildin', 'physical'), { blocked: true, guardUntil: 0 });
  assert.equal(strike('rildin', 'magic').blocked, false);
});

test("Froze's ice shield takes magic lightning but not a physical slam", () => {
  assert.deepEqual(strike('froze', 'magic'), { blocked: true, guardUntil: 0 });
  assert.equal(strike('froze', 'physical').blocked, false);
});

test('a phased Abyss takes no hit from the field of either damageType', () => {
  for (const damageType of ['physical', 'magic']) {
    const entrants = heroes.map((h, x) => ({ hero: h, facing: 0, spawn: { x: 4 * x, z: 0 } }));
    const game = new BattleRoyale(freeForAll(entrants), courtyard, {
      center: { x: 0, z: 0 },
      initialRadius: 99,
      finalRadius: 99,
      waitTicks: 9999,
      shrinkTicks: 1,
      damagePerSecond: 1,
    });
    const abyss = game.match.combatants[2];
    assert.ok(game.match.cast(2, 2));
    game.step([]);
    const hp = abyss.hp;
    game.match.strikeFromArena(2, 50, 1, damageType);
    game.step([]);
    assert.equal(abyss.hp, hp);
    assert.equal(abyss.stunned, 0);
  }
});
