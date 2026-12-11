import assert from 'node:assert/strict';
import test from 'node:test';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { combatantHeight } from '../../../src/game/combat/combatant-height.ts';
import { feetHeight } from '../../../src/game/combat/combat-floor.ts';
import { RaidMatch, raidRunnerPositionAfter } from '../../../src/game/raid/raid-match.ts';
import { iceDraws } from '#presentation/combat/effects/status/ice-draws.ts';

const camera = { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } };
/** The point a shape's upright axis leads to: the tip of a lance's head. */
const tipOf = ({ center, size, yaw, pitch }) => ({
  x: center.x + Math.sin(pitch) * Math.sin(yaw) * (size.y / 2),
  y: center.y + Math.cos(pitch) * (size.y / 2),
  z: center.z + Math.sin(pitch) * Math.cos(yaw) * (size.y / 2),
});
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

function field() {
  const match = new RaidMatch(['froze', 'rildin', 'magnus', 'kali']);
  for (const r of match.combatants)
    Object.assign(r, { basic: 9999, x: 0, z: r.slot === 2 ? 7 : 0 });
  let draws = [];
  return {
    match,
    draw(view = match, sub = 0, team = 0, reduced = false) {
      draws = iceDraws({
        view,
        subtick: sub,
        positions: view.combatants.map((r) => raidRunnerPositionAfter(r, sub)),
        height: (slot) => feetHeight(view.combatants[slot], sub),
        camera,
        reducedMotion: reduced,
        viewerTeam: team,
        homing: raidEffectSpace.homing,
      });
      return draws;
    },
    all: () => draws,
    crystals: () => draws.filter((d) => d.shape === 'octahedron' && d.roll === 0.17),
    blades: () => draws.filter((d) => d.shape === 'octahedron' && d.roll === 0.32),
    lance: () => draws.find((d) => d.kind === 'shape' && d.pitch !== undefined),
    glint: () => draws.find((d) => d.kind === 'sprite'),
  };
}

test('Froze shows exactly the remaining reserve and keeps its orbit on the airborne runner', () => {
  const { match, draw, crystals } = field();
  assert.deepEqual(draw(new RaidMatch()), []);
  draw();
  const stock = crystals();
  assert.equal(stock.length, 5);
  assert.ok(stock.every((d) => d.size.x / d.size.y < 0.25 && d.size.x === d.size.z));
  const r = match.combatants[0];
  assert.ok(match.cast(0, 1, 1));
  draw();
  assert.equal(crystals().length, 3);
  assert.ok(match.cast(0, 2));
  // Ice Blink's brief recovery holds the shield (docs/architecture/COMBAT.md#스킬-입력).
  while (match.bufferedCast(0)) match.step();
  draw();
  assert.equal(crystals().length, 2);
  const pose = crystals().map((d) => d.center);
  draw();
  assert.deepEqual(
    crystals().map((d) => d.center),
    pose,
  );
  draw(match, 0.75);
  assert.notDeepEqual(crystals()[0].center, pose[0]);
  draw(match, 0, 0, true);
  const groundY = crystals()[0].center.y;
  r.jumping = 10;
  draw(match, 0.6, 0, true);
  assert.ok(Math.abs(crystals()[0].center.y - groundY - combatantHeight(r, 0.6)) < 1e-8);
  r.heroView.concealedUntil = 10;
  draw(match, 0, 1);
  assert.equal(crystals().length, 0);
  r.respawn = 1;
  draw();
  assert.equal(crystals().length, 0);
  match.step();
  draw();
  assert.equal(crystals().length, r.heroView.iceCrystals);
  assert.deepEqual(draw(new RaidMatch()), []);
  draw(new RaidMatch('froze'));
  assert.equal(crystals().length, stock.length);
});

test('the oriented ice lance puts its tip on the simulated flight and final contact, including height', () => {
  const { match, draw, crystals, lance, glint } = field();
  const foe = match.combatants[2];
  foe.jumping = 15;
  assert.ok(match.cast(0, 0, 2));
  const release = match.actions.at(-1).releaseTick;
  draw();
  assert.equal(lance(), undefined);
  while (match.tick < release) match.step();
  const shot = match.homingShots[0];
  const checkTip = (sub) => {
    draw(match, sub);
    const tip = tipOf(lance());
    const pos = raidEffectSpace.homing.sample(shot, match.combatants, match.tick, sub);
    assert.ok(distance(tip, { x: pos.x, y: pos.height, z: pos.z }) < 1e-5);
    // The glint sits on the spearhead, a little behind the tip.
    assert.ok(Math.abs(distance(tip, glint().center) - 0.42) < 1e-5);
    return tip;
  };
  const atLaunch = checkTip(0);
  assert.equal(crystals().length, 4);
  const moving = checkTip(0.6);
  assert.ok(moving.z > atLaunch.z && moving.y > atLaunch.y);
  foe.heroView.concealedUntil = match.tick + 1;
  draw();
  assert.equal(lance(), undefined);
  assert.equal(glint(), undefined);
  foe.heroView.concealedUntil = 0;
  match.combatants[0].respawn = 200;
  for (let i = 0; i < 20 && shot.impactTick === null; i++) {
    match.step();
    checkTip(0.35);
    assert.equal(crystals().length, 0);
  }
  assert.equal(shot.impactTick, match.tick);
  const arrival = checkTip(0);
  assert.ok(distance(checkTip(0.99), arrival) < 1e-9);
  match.step();
  draw();
  assert.equal(lance(), undefined);
});

test('only a successful guard shows a hip-height sword orbit that follows Froze and clears on expiry', () => {
  const { draw, blades, all } = field();
  const match = new RaidMatch(['froze', 'longshot', 'flare', 'hammer']);
  const [froze] = match.combatants;
  assert.ok(match.cast(0, 2));
  draw(match);
  assert.equal(blades().length, 0);
  // Flame Burst reaches 3 m, so Flare stands next to the guard she breaks against.
  Object.assign(match.combatants[2], { x: froze.x + 2, z: froze.z });
  assert.ok(match.cast(2, 1));
  match.step();
  froze.heroView.iceCrystals = 0;
  draw(match);
  const active = blades();
  assert.equal(active.length, 5);
  assert.ok(active.every(({ center }) => center.y === 1.02));
  // Each sword trails its frost.
  assert.equal(all().filter(({ kind }) => kind === 'trail').length, 5);
  const before = active[0].yaw;
  draw(match, 0.75);
  assert.notEqual(blades()[0].yaw, before);
  froze.x += 3;
  froze.jumping = 12;
  draw(match, 0, 0, true);
  // The swords circle Froze at her hips, wherever she goes.
  const middle = blades().reduce((sum, { center }) => sum + center.x, 0) / 5;
  assert.ok(Math.abs(middle - froze.x) < 1e-9);
  assert.ok(Math.abs(blades()[0].center.y - combatantHeight(froze) - 1.02) < 1e-8);
  const still = blades()[0].yaw;
  draw(match, 0.8, 0, true);
  assert.equal(blades()[0].yaw, still);
  draw({ ...match, combatants: match.combatants, homingShots: [], tick: 91, result: null });
  assert.equal(blades().length, 0);
  draw(match);
  assert.equal(blades().length, 5);
  draw({
    combatants: match.combatants,
    homingShots: [],
    tick: 3,
    result: { reason: 'time', winner: 0 },
  });
  assert.equal(blades().length, 0);
});

test('spending the final crystal, passive recharge and match end are reflected immediately', () => {
  const { match, draw, crystals, lance } = field();
  for (let i = 0; i < 5; i++) {
    // Each throw leaves the hand before the next: Ice Lance has no cooldown, only its release.
    while (match.actions.at(-1)?.releaseTick > match.tick) match.step();
    assert.ok(match.cast(0, 0, 2));
    draw();
    assert.equal(crystals().length, 4 - i);
  }
  const ended = () =>
    draw({
      combatants: match.combatants,
      homingShots: match.homingShots,
      tick: match.tick,
      result: { reason: 'time', winner: 0 },
    });
  const release = match.actions.at(-1).releaseTick;
  while (match.tick < release) match.step();
  draw();
  assert.ok(lance());
  ended();
  assert.equal(lance(), undefined);
  for (let i = 0; i < 90; i++) match.step();
  draw();
  assert.equal(crystals().length, 1);
  ended();
  assert.equal(crystals().length, 0);
});
