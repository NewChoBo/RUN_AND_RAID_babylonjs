import assert from 'node:assert/strict';
import test from 'node:test';
import { criticalRoll, isCritical } from '../../../src/game/combat/damage/critical.ts';
import { RaidHitResolution } from '../../../src/game/raid/combat/hit-resolution.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { HEROES } from '../../../src/game/heroes/hero-catalog.ts';
import { gearPageBonuses } from '../../../src/content/items/gear-pages.ts';
import { itemModifiers } from '../../../src/game/items/item-stats.ts';
import { combatNumberStyle } from '#presentation/combat/hud/health-display.ts';

function resolution(heroes, events = () => ({})) {
  const { combatants } = new RaidMatch(heroes);
  const hits = new RaidHitResolution(
    combatants.map((self) => ({ self, stats: self.stats, controlImmune: () => false })),
    events,
    () => {},
  );
  return { hits, combatants };
}

function strike(chance, details) {
  const { hits, combatants } = resolution(['vallet', 'jade', 'hammer', 'flare']);
  Object.assign(combatants[0].modifiers, { criticalChancePercent: chance });
  hits.enqueue({ from: 0, target: 2, amount: 100, ...details });
  hits.resolve(1);
  return hits.healthChanges.find(({ target }) => target === 2);
}

test('a critical roll repeats for the same attack and spreads evenly over many', () => {
  assert.equal(criticalRoll(40, 1, 3, 0), criticalRoll(40, 1, 3, 0));
  assert.notEqual(criticalRoll(40, 1, 3, 0), criticalRoll(40, 1, 3, 1));
  assert.notEqual(criticalRoll(40, 1, 3, 0), criticalRoll(40, 1, 'wagon', 0));
  let crits = 0;
  const attacks = 20000;
  for (let tick = 0; tick < attacks; tick++) {
    const roll = criticalRoll(tick, tick % 4, (tick * 7) % 4, 0);
    assert.ok(roll >= 0 && roll < 1);
    if (isCritical(roll, 8.6)) crits++;
  }
  assert.ok(Math.abs(crits / attacks - 0.086) < 0.006, String(crits / attacks));
  assert.equal(isCritical(0, 0), false);
  assert.equal(isCritical(0.999, 100), true);
});

test('a critical basic attack deals double before defense and is marked', () => {
  const normal = strike(0, {});
  const critical = strike(100, {});
  assert.equal(normal.critical, undefined);
  assert.equal(critical.critical, true);
  assert.equal(critical.beforeDefense, 2 * normal.beforeDefense);
  assert.equal(critical.amount, 2 * normal.amount);
});

test('only basic attacks and skills that land as one can crit', () => {
  // Vallet's Explosive Round and Rildin's Slash follow basic-hit rules (official guides).
  assert.equal(
    strike(100, { skill: 0, rule: { powerScale: 0.3, inheritsBasicHit: true } }).critical,
    true,
  );
  assert.equal(strike(100, { skill: 1, rule: { powerScale: 1 } }).critical, undefined);
  assert.equal(strike(100, { rule: { lingering: true } }).critical, undefined);
});

test('an attack never crits an ally', () => {
  const { hits, combatants } = resolution(['vallet', 'jade', 'hammer', 'flare']);
  Object.assign(combatants[0].modifiers, { criticalChancePercent: 100 });
  const ally = combatants.findIndex((c, i) => i > 0 && c.team === combatants[0].team);
  hits.enqueue({ from: 0, target: ally, amount: 100 });
  hits.resolve(1);
  assert.equal(hits.healthChanges.find(({ target }) => target === ally)?.critical, undefined);
});

test('Swift gains 4% critical chance for every tenth of health she has lost', async () => {
  const { swift } = await import('../../../src/game/heroes/swift/swift.ts');
  const { events } = swift.create();
  const stats = HEROES.swift;
  const chance = (hp) => events.passiveStats({ stats, self: { hp } })?.criticalChancePercent ?? 0;
  assert.equal(chance(stats.hp), 0);
  assert.equal(chance(stats.hp * 0.91), 0);
  assert.equal(chance(stats.hp * 0.9), 4);
  assert.equal(chance(stats.hp * 0.35), 24);
});

test('the lifesteal Vallet set carries the bow’s 8.6% critical chance', () => {
  const totals = itemModifiers(gearPageBonuses('valletDrain'));
  assert.equal(totals.criticalChancePercent, 8.6);
  assert.equal(Math.round(totals.basicAttack * 10) / 10, 20.2);
  assert.equal(totals.basicSpeedPercent, 8.3);
});

test('a critical number is called out and a plain one is not', () => {
  const change = { amount: -80, target: 2, visual: 'blade', damageType: 'physical' };
  assert.equal(combatNumberStyle(change, 0).critical, undefined);
  assert.equal(combatNumberStyle({ ...change, critical: true }, 0).critical, true);
});
