import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import {
  damageTrail,
  damageTrailTiming,
  healthBarLook,
  healthMeter,
} from '#presentation/combat/hud/health-display.ts';
import { barPainter } from '@run-and-raid/engine-core/runtime/bar-painter.ts';

test('HUD and overhead bars track remaining absorption, expiry, guard and respawn independently of HP', () => {
  const runner = new RaidMatch(['magnus', 'jade', 'swift', 'rildin']).combatants[0];
  const maxHp = runner.stats.hp;
  const protectedRunner = {
    ...runner,
    barrier: { amount: 10, capacity: 10, until: 13 },
    shield: 1,
    heroView: { guardUntil: 12 },
  };
  const full = {
    hp: maxHp,
    max: maxHp + 10,
    total: maxHp + 10,
    barrier: 10,
    invulnerable: false,
    reducedDamage: true,
    guarding: true,
  };
  assert.deepEqual(healthMeter(protectedRunner, 11), full);
  protectedRunner.barrier.amount = 4;
  assert.deepEqual(healthMeter(protectedRunner, 12), {
    ...full,
    total: maxHp + 4,
    barrier: 4,
    guarding: false,
  });
  assert.deepEqual(healthMeter({ ...protectedRunner, hp: 80, shield: 0 }, 13), {
    ...full,
    hp: 80,
    max: maxHp,
    total: 80,
    barrier: 0,
    guarding: false,
    reducedDamage: false,
  });
  assert.deepEqual(healthMeter({ ...protectedRunner, respawn: 3 }, 11), {
    ...full,
    hp: 0,
    max: maxHp,
    total: 0,
    barrier: 0,
    guarding: false,
    reducedDamage: false,
  });
  protectedRunner.barrier.amount = 0;
  assert.equal(healthMeter(protectedRunner, 11).max, maxHp);
});

test('health and shield share a segmented row, losing shield shortens only its cyan section', () => {
  const rects = [];
  const context = {
    fillStyle: '',
    clearRect() {
      rects.length = 0;
    },
    fillRect(x, y, w, h) {
      rects.push({ color: this.fillStyle, x, y, w, h });
    },
  };
  const bars = barPainter(context, 169, 32);
  const paint = (vitals, ally) => bars(healthBarLook(vitals, ally));
  const full = {
    hp: 1240,
    max: 1320,
    total: 1320,
    barrier: 80,
    reducedDamage: false,
    guarding: false,
  };
  assert.ok(paint(full, true));
  const dividers = rects.filter((r) => r.color.startsWith('rgba'));
  assert.deepEqual(
    dividers.map((r) => r.x - 2),
    [25, 50, 75, 100, 125, 150],
  );
  const hp = rects.find((r) => r.color === '#8fd34d');
  const shield = rects.find((r) => r.color === '#77ecf3');
  assert.equal(hp.w, 155);
  assert.equal(shield.w, 10);
  assert.deepEqual([shield.x, shield.y, shield.h], [hp.x + hp.w, hp.y, hp.h]);
  assert.equal(paint({ ...full }, true), false);
  assert.ok(paint({ ...full, total: 1272, barrier: 32 }, true));
  assert.deepEqual(
    rects.find((r) => r.color === '#8fd34d'),
    hp,
  );
  assert.deepEqual(
    rects.find((r) => r.color === '#77ecf3'),
    { ...shield, w: 4 },
  );
  assert.ok(paint({ ...full, hp: 264, total: 344 }, false));
  const rival = rects.find((r) => r.color === '#ed644d');
  const woundedShield = rects.find((r) => r.color === '#77ecf3');
  assert.equal(rival.w, 33);
  assert.equal(woundedShield.x, rival.x + rival.w);
  assert.equal(woundedShield.w, 10);
  assert.ok(
    paint(
      { hp: 264, total: 264, max: 1240, barrier: 0, reducedDamage: true, guarding: true },
      false,
    ),
  );
  assert.equal(rects.find((r) => r.color === '#ed644d').w, Math.round((165 * 33) / 155));
  assert.ok(!rects.some((r) => r.color === '#77ecf3'));
  assert.notEqual(
    rects.find((r) => r.color === '#f9cb73').y,
    rects.find((r) => r.color === '#d3aeff').y,
  );
});

test('a new shield replaces the capacity used by the shared HP scale', () => {
  const m = new RaidMatch(['jade', 'alice', 'magnus', 'swift']);
  const target = m.combatants[1];
  const baseMax = healthMeter(target, 0).max;
  target.hp -= 15;
  assert.ok(m.cast(1, 2, 1));
  assert.equal(healthMeter(target, 0).max, baseMax + 110);
  target.barrier.amount = 5;
  assert.equal(healthMeter(target, 0).max, baseMax + 110);
  assert.ok(m.cast(0, 0, target.slot));
  const meter = healthMeter(target, 0);
  assert.equal(meter.total, target.hp + 140);
  assert.equal(meter.max, baseMax + 140);
  assert.equal(healthMeter(target, target.barrier.until).max, baseMax);
});

test('health just lost stays white on the bar, then drains onto what is left', () => {
  const hz = 30;
  const { holdSeconds, drainSeconds } = damageTrailTiming;
  const hit = (tick, amount, target = 1) => ({ tick, target, amount });
  const changes = [hit(10, -120), hit(10, -50, 2), hit(10, 40)];
  const trail = (now) => damageTrail(changes, 1, 500, 1000, now, hz);
  // Only damage to this body counts; healing and other bodies do not.
  assert.equal(trail(10), 620);
  assert.equal(trail(10 + holdSeconds * hz), 620);
  const draining = [0.25, 0.5, 0.75].map((share) =>
    trail(10 + (holdSeconds + share * drainSeconds) * hz),
  );
  assert.ok(draining.every((value, i) => value > 500 && value < (draining[i - 1] ?? 620)));
  assert.equal(trail(10 + (holdSeconds + drainSeconds) * hz), undefined);
  assert.equal(trail(9), undefined);
  // It never shows more than the bar holds, and hits close together add up.
  assert.equal(damageTrail([hit(10, -300), hit(12, -300)], 1, 900, 1000, 12, hz), 1000);
  // The bar carries it only while it is above the health.
  const vitals = healthMeter({ ...new RaidMatch(['jade', 'hammer']).combatants[0] }, 0);
  assert.equal(healthBarLook(vitals, true, vitals.hp + 30).trail, vitals.hp + 30);
  assert.equal('trail' in healthBarLook(vitals, true, undefined), false);
});
