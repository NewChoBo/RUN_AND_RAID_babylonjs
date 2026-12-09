import assert from 'node:assert/strict';
import test from 'node:test';
import { ORIGINAL_HERO_IDS } from '#game/heroes/hero-id.ts';
import { heroDefinition, loadHeroes } from '../../../src/game/heroes/hero-catalog.ts';
import { powerLevel, poweredSkill } from '#game/heroes/hero-power.ts';
import { HeroPractice } from '../../../src/game/session/hero-practice.ts';
import { survivalRunField } from '../../../src/game/survivors/survival-practice.ts';
import { survivalStageOne } from '#content/survivors/survival-stage.ts';
import { arrowColors, elementLook, heroFx } from '#content/combat/hero-fx/catalog.ts';
import { infusionFor } from '#game/combat/element.ts';
import { attackInfusions } from '#game/heroes/infusion.ts';

await loadHeroes([...ORIGINAL_HERO_IDS, 'rend']);
const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };

test('every original hero has powers, each with a change for its card', () => {
  const ids = new Set();
  for (const hero of ORIGINAL_HERO_IDS) {
    const { powers } = heroDefinition(hero);
    assert.ok(powers.length >= 2, `${hero} has ${powers.length}`);
    for (const power of powers) {
      assert.ok(!ids.has(power.id), power.id);
      ids.add(power.id);
      assert.ok(power.id.startsWith(hero + ':'), power.id);
      assert.ok(power.maxLevel >= 1);
      assert.ok(power.slot === 'all' || (power.slot >= 0 && power.slot <= 3), power.id);
      assert.ok(power.change.kind);
    }
  }
});

test('a power rewrites its skill only for the loadout that holds it, and keeps the rule', () => {
  const { skills, powers } = heroDefinition('longshot');
  const plain = { ranks: [1, 1, 1] };
  assert.equal(poweredSkill(skills[0], 0, powers, plain), skills[0]);
  const loadout = { powers: { 'longshot:q-pierce': 1, 'longshot:q-fan': 2 } };
  const q = poweredSkill(skills[0], 0, powers, loadout);
  assert.equal(q.attack.flight.pierces, true);
  assert.equal(q.attack.flight.angles.length, skills[0].attack.flight.angles.length + 4);
  assert.equal(q.id, skills[0].id);
  assert.equal(poweredSkill(skills[0], 0, powers, loadout), q, 'kept for the same loadout');
  assert.equal(skills[0].attack.flight.pierces, false, 'the shared rule is untouched');
  assert.equal(powerLevel(loadout, 'longshot:q-fan'), 2);
  assert.equal(powerLevel(plain, 'longshot:q-fan'), 0);
});

function practice(hero, powers) {
  const run = survivalRunField(hero, 3);
  run.match.growSkills(0, { ...run.combatant.rageLoadout, powers });
  return run;
}

test('a run plays the powered skill: Longshot fans and pierces, Hammer slams wider', () => {
  const longshot = practice('longshot', { 'longshot:q-fan': 1, 'longshot:q-pierce': 1 });
  const q = longshot.match.skillRule(0, 0);
  assert.equal(q.attack.flight.angles.length, 9);
  assert.equal(q.attack.flight.pierces, true);
  assert.ok(longshot.match.cast(0, 0, { dx: 0, dz: 1 }));
  for (let i = 0; i < 6 && longshot.match.projectiles.length < 9; i++) longshot.match.step();
  assert.equal(longshot.match.projectiles.length, 9);

  const hammer = practice('hammer', { 'hammer:q-wide': 2 });
  const base = heroDefinition('hammer').skills[0].attack.area.radius;
  assert.ok(Math.abs(hammer.match.skillRange(0, 0).radius - base * 1.7) < 1e-9);
});

test("Hof's turrets stand longer and take more with his powers", () => {
  const plain = practice('hof', {});
  const strong = practice('hof', { 'hof:turret-life': 2, 'hof:turret-armor': 1 });
  const place = (game) => {
    assert.ok(game.match.cast(0, 0, { x: 2, z: 2 }));
    game.match.step();
    return game.combatant.heroView.characterState.turrets[0];
  };
  const a = place(plain);
  const b = place(strong);
  // Two levels of the lifetime power: twice as long.
  assert.equal(b.vitals.expiresAt - b.placed, (a.vitals.expiresAt - a.placed) * 2);
  assert.equal(b.vitals.maxHp, Math.round(a.vitals.maxHp * 1.6));
});

test('every third level offers the hero powers, and taking one changes the skill', () => {
  const game = survivalRunField('longshot', 6);
  const run = game.run;
  const offers = [];
  for (let guard = 0; run.level < survivalStageOne.powerEvery + 1 && guard < 200; guard++) {
    run.gems.push({
      id: 1e6 + guard,
      x: game.combatant.x,
      z: game.combatant.z,
      value: 5,
      drawn: true,
    });
    game.match.combatants[0].hp = game.match.combatants[0].stats.hp;
    game.step(idle);
    while (run.choices) {
      offers.push(run.choices[0].kind);
      const power = run.choices.findIndex((choice) => choice.id === 'longshot:q-pierce');
      game.step({ ...idle, choose: Math.max(0, power) });
    }
  }
  assert.ok(offers.includes('power'), offers.join());
  assert.equal(offers.filter((kind) => kind === 'power').length, 1);
  const taken = Object.keys(run.powerLevels);
  assert.equal(taken.length, 1);
  assert.deepEqual(game.combatant.rageLoadout.powers, run.powerLevels);
});

test('fire arrows set what Longshot hits alight, and the burn goes out on its own', () => {
  const auto = { ...idle, auto: true };
  const burning = (powers) => {
    const run = practice('longshot', powers);
    const burns = () => run.combatant.afflictions;
    for (let i = 0; i < 600 && !burns().length; i++) {
      keepActiveMonstersAlive(run);
      run.step(auto);
    }
    return { run, burns };
  };
  const plain = burning(undefined);
  assert.equal(plain.burns().length, 0, 'plain arrows burn nothing');

  const { run, burns } = burning({ 'longshot:fire-arrows': 1 });
  const [burn] = burns();
  assert.ok(burn, 'a fire arrow sets its mark alight');
  assert.equal(burn.remaining, 3);
  assert.equal(burn.element, 'fire');
  const target = run.match.combatants[burn.target];
  const before = target.hp;
  // Stop attacking: only the burn hurts now, once a second for three seconds.
  for (let i = 0; i < 3 * 30 + 5; i++) run.step(idle);
  assert.ok(target.hp < before);
  assert.equal(burns().length, 0);
});

test('fire arrows lay fire over every Longshot attack, and the arrows take its colours', () => {
  const plain = practice('longshot', undefined);
  const fire = practice('longshot', { 'longshot:fire-arrows': 2 });
  assert.deepEqual(attackInfusions(plain.combatant), []);
  const [infusion] = attackInfusions(fire.combatant);
  assert.equal(infusion.element, 'fire');
  assert.equal(infusion.onHit.seconds, 6, 'each level burns three seconds longer');
  for (const skill of ['basic', 0, 1, 2, 3]) assert.equal(infusionFor([infusion], skill), infusion);
  const own = heroFx('longshot').arrowColors;
  assert.equal(arrowColors('longshot', undefined), own);
  assert.equal(arrowColors('longshot', 'fire'), elementLook('fire').arrows);
  assert.equal(arrowColors('hammer', 'fire'), undefined, 'a hero without arrows has no palette');
});

test('an infusion covers only the attacks it names, and the last one wins', () => {
  const basicFrost = { id: 'item:frost', element: 'frost', attacks: 'basic' };
  const skillFire = { id: 'item:fire', element: 'fire', attacks: 'skills' };
  const allPoison = { id: 'aug:poison', element: 'poison', attacks: 'all' };
  assert.equal(infusionFor([basicFrost, skillFire], 'basic'), basicFrost);
  assert.equal(infusionFor([basicFrost, skillFire], undefined), basicFrost);
  assert.equal(infusionFor([basicFrost, skillFire], 2), skillFire);
  assert.equal(infusionFor([basicFrost], 0), undefined);
  assert.equal(infusionFor([basicFrost, allPoison], 'basic'), allPoison);
});

test('any hero burns what it hits with fire laid over its attacks from its loadout', () => {
  const run = survivalRunField('hammer', 3);
  const fire = {
    id: 'item:ember-gauntlet',
    element: 'fire',
    attacks: 'basic',
    onHit: { kind: 'burn', seconds: 2, powerScale: 0.5 },
  };
  run.match.growSkills(0, { ...run.combatant.rageLoadout, infusions: [fire] });
  const auto = { ...idle, auto: true };
  for (let i = 0; i < 600 && !run.combatant.afflictions.length; i++) {
    keepActiveMonstersAlive(run);
    run.step(auto);
  }
  const [burn] = run.combatant.afflictions;
  assert.ok(burn, 'a basic hit leaves a burn');
  assert.equal(burn.key, fire.id);
  assert.equal(burn.skill, undefined, 'it counts as the basic attack that left it');
  const target = run.match.combatants[burn.target];
  const before = target.hp;
  for (let i = 0; i < 2 * 30 + 5; i++) run.step(idle);
  assert.ok(target.hp < before, 'the basic guard does not stop the burn');
});

test('two heroes that share one loadout object still get their own skills and elements', () => {
  const shared = { powers: { 'longshot:q-fan': 1, 'longshot:fire-arrows': 1 } };
  const longshot = heroDefinition('longshot');
  const hammer = heroDefinition('hammer');
  const arrows = poweredSkill(longshot.skills[0], 0, longshot.powers, shared);
  const slam = poweredSkill(hammer.skills[0], 0, hammer.powers, shared);
  assert.equal(arrows.attack.kind, 'projectile');
  assert.equal(slam, hammer.skills[0], 'Hammer holds none of these powers');
  assert.equal(attackInfusions({ hero: 'longshot', rageLoadout: shared }).length, 1);
  assert.equal(attackInfusions({ hero: 'hammer', rageLoadout: shared }).length, 0);
});

function keepActiveMonstersAlive(run) {
  for (const monster of run.match.combatants.slice(1))
    if (!monster.respawn && monster.hp > 0) monster.hp = 1000;
}

/** Damage the slime takes from the hero's skill `key` cast with `powers`, standing at `offset`. */
function slimeDamage(hero, key, powers, offset, ticks = 6 * 30) {
  const practice = new HeroPractice(hero, 'slime', 1);
  const { match } = practice;
  const self = match.combatants[0];
  const slime = match.combatants[1];
  if (powers) self.rageLoadout = { ...self.rageLoadout, powers };
  self.rage = 100;
  Object.assign(slime, { x: self.x + offset.x, z: self.z + offset.z });
  const hold = () => Object.assign(slime, { x: self.x + offset.x, z: self.z + offset.z });
  const target = { x: slime.x, z: slime.z };
  let damage = 0;
  const count = () => {
    for (const hit of match.healthChanges)
      if (hit.tick === match.tick && hit.target === 1 && hit.from === 0 && hit.amount < 0)
        damage -= hit.amount;
  };
  // The slime's own steering runs before the cast resolves: hold it in place through it.
  const steer = () => {
    hold();
    slime.hp = 1000;
  };
  steer();
  practice.step({ ...idle, skill: key, target, skillTarget: 1 });
  count();
  for (let i = 0; i < ticks; i++) {
    if (!self.dash) steer();
    practice.step(idle);
    count();
  }
  return damage;
}

test('powers made from a skill shape reach the hero rules that strike with that skill', () => {
  const cases = [
    // A pulse just past the plain reach is caught once the power widens it.
    ['abyss', 'e', { 'abyss:e-wide': 1 }, { x: 2.4, z: 0 }],
    ['alice', 'r', { 'alice:r-wide': 1 }, { x: 8, z: 0 }],
    ['theresa', 'r', { 'theresa:r-wide': 1 }, { x: 3.7, z: 0 }],
    ['magnus', 'w', { 'magnus:w-wide': 1 }, { x: 3, z: 0 }],
  ];
  for (const [hero, key, powers, offset] of cases) {
    assert.equal(slimeDamage(hero, key, undefined, offset), 0, `${hero} plain misses`);
    assert.ok(slimeDamage(hero, key, powers, offset) > 0, `${hero} powered reaches`);
  }
  // A harder grasp strikes harder after its dash.
  const near = { x: 0, z: 3 };
  const plain = slimeDamage('drizz', 'r', undefined, near);
  assert.ok(plain > 0);
  assert.ok(slimeDamage('drizz', 'r', { 'drizz:r-harder': 1 }, near) > plain);
  assert.ok(!heroDefinition('drizz').powers.some(({ id }) => id === 'drizz:r-pierce'));
  // Jade's five beams strike harder with a harder R, not only the nova at their heart.
  const beam = { x: 0, z: 4 };
  const beams = slimeDamage('jade', 'r', undefined, beam, 30);
  assert.ok(beams > 0, 'a beam reaches the slime');
  assert.ok(slimeDamage('jade', 'r', { 'jade:r-harder': 1 }, beam, 30) > beams);
});
