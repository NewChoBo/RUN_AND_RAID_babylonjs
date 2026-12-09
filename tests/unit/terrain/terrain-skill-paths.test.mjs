import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTerrain } from '#game/terrain/build-terrain.ts';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import { HERO_IDS } from '#game/heroes/hero-id.ts';
import { feetHeight } from '#game/combat/combat-floor.ts';
import { combatLeapHeight } from '#game/combat/combatant-height.ts';
import { leapTravelTicks } from '#game/combat/movement/air-timing.ts';
import { aimGuideDraws } from '#presentation/combat/aim/aim-guide.ts';

await loadHeroes(HERO_IDS);
const from = { x: 0, z: 0 };
const to = { x: 0, z: 7 };
const idle = { move: from, jump: false, auto: false, shoot: false };
function ground(...shapes) {
  return buildTerrain({
    id: 'flight',
    sizeX: 50,
    sizeZ: 50,
    cell: 1,
    base: 0,
    spawn: from,
    shapes,
  });
}
const ledge = { kind: 'platform', x: 0, z: 8, halfX: 3, halfZ: 4, top: 1.4 };
const wall = { kind: 'wall', x: 0, z: 3.6, halfX: 1, halfZ: 0.05, top: 3 };
const close = (a, b, epsilon = 1e-6) => assert.ok(Math.abs(a - b) < epsilon, `${a} vs ${b}`);

test('leap clears a low obstacle on its arc but rejects a wall, a late obstruction or a high ledge before spending the cast', () => {
  for (const [shape, valid] of [
    [ledge, true],
    [{ ...wall, top: 1.2 }, true],
    [wall, false],
    [{ ...wall, top: 1.7, z: 6.5 }, false],
    [{ ...ledge, top: 2.7 }, false],
  ]) {
    const p = new HeroPractice('hammer', 'practice', 1, ground(shape));
    const aim = p.previewSkill(1, to);
    assert.equal(aim.leapPath.canLand, valid);
    assert.equal(aim.status, valid ? 'ready' : 'invalidGround');
    assert.equal(p.match.cast(0, 1, to), valid);
    if (!valid) {
      assert.equal(p.match.combatants[0].leap, null);
      assert.equal(p.match.combatants[0].cooldowns[1], 0);
      assert.ok(aim.leapPath.clear < 1);
      const arc = aimGuideDraws(aim, undefined, undefined, p.terrain.groundAt).at(-1);
      close(arc.points.at(-1).z, to.z * aim.leapPath.clear);
      assert.equal(arc.ink.color, '#ff727b');
    }
  }
});

test('ascending and descending leaps land at the preview height on the same arc at every tick', () => {
  for (const upwards of [true, false]) {
    const p = new HeroPractice('hammer', 'practice', 1, ground(ledge));
    const r = p.match.combatants[0];
    const target = upwards ? to : from;
    if (!upwards) Object.assign(r, to, { floor: ledge.top });
    const aim = p.previewSkill(1, target);
    assert.equal(aim.status, 'ready');
    const { floor, rise } = aim.leapPath;
    const arc = aimGuideDraws(aim, undefined, undefined, p.terrain.groundAt).at(-1);
    arc.points.forEach((point, i) =>
      close(point.y, floor + combatLeapHeight(i / (arc.points.length - 1), rise) + 0.12),
    );
    assert.equal(p.match.cast(0, 1, target), true);
    const duration = leapTravelTicks(r.tickRate);
    for (let i = 1; i <= duration; i++) {
      p.step(idle);
      close(feetHeight(r), floor + combatLeapHeight(i / duration, rise));
    }
    close(r.floor, floor + rise);
    close(r.z, target.z);
    assert.equal(r.leap, null);
  }
});

test('village ramp stops the fireball at its displayed distance and each fan lane uses its own obstruction', () => {
  const village = new HeroPractice('flare', 'practice', 1, 'village');
  const r = village.match.combatants[0];
  Object.assign(r, { x: 0, z: 16, floor: 0 });
  const aim = village.previewSkill(0, { x: 0, z: 36 });
  const [reach] = aim.flightDistances;
  close(reach, 1 + 1 / 0.7, 0.01);
  const lane = aimGuideDraws(aim, undefined, undefined, village.terrain.groundAt).at(-1);
  close(lane.points.at(-1).z, r.z + reach);
  assert.ok(lane.points.every((p) => p.y === 1));
  village.match.cast(0, 0, { dx: 0, dz: 1 });
  let stopped;
  for (let i = 0; i < 60 && !stopped; i++) {
    village.step(idle);
    stopped = village.match.endedProjectiles[0];
  }
  assert.ok(stopped);
  close(stopped.z, r.z + reach, 0.01);
  const fan = new HeroPractice('kaiken', 'practice', 1, ground({ ...wall, halfX: 0.15 }));
  const spread = fan.previewSkill(1, to);
  assert.equal(spread.flightDistances.length, 3);
  assert.ok(Math.min(...spread.flightDistances) < 4 && Math.max(...spread.flightDistances) > 4);
});

test('every hero slot can produce a finite terrain guide using its registered rule', () => {
  const terrain = ground(ledge, wall);
  for (const hero of HERO_IDS) {
    const p = new HeroPractice(hero, 'practice', 1, terrain);
    for (let skill = 0; skill < 4; skill++) {
      const rule = p.match.skillRule(0, skill);
      const aim = p.previewSkill(skill, to, rule.kind === 'ward' ? 0 : 1);
      const draws = aimGuideDraws(aim, undefined, undefined, terrain.groundAt);
      assert.ok(draws.length, `${hero} ${skill}`);
      for (const draw of draws) {
        assert.equal(draw.kind, 'polyline');
        for (const { x, y, z } of draw.points) assert.ok([x, y, z].every(Number.isFinite));
      }
    }
  }
});
test('named, recoil and steering dashes show the same endpoint as the cast against a wall', () => {
  for (const [hero, skill, input] of [
    ['kaiken', 2, undefined],
    ['rildin', 2, undefined],
    ['vallet', 1, { dx: 0, dz: -1 }],
    ['kali', 3, { dx: 0, dz: 1 }],
  ]) {
    const p = new HeroPractice(hero, 'practice', 1, ground({ ...wall, z: 1.7 }));
    const r = p.match.combatants[0];
    r.yaw = 0;
    const aim = p.previewSkill(skill, input ? { x: 0, z: input.dz * 6 } : null);
    const end = aim.selfDashEnd ?? aim.dash.end;
    assert.equal(aim.status, 'ready');
    assert.ok(end.z <= 1.7 - 0.5);
    assert.equal(p.match.cast(0, skill, input), true);
    close(r.dash.to.z, end.z);
    while (r.dash) p.step(idle);
    close(r.z, end.z);
  }
});

test('a delayed field on a raised platform hits its top and the guide excludes the lower floor', () => {
  const terrain = buildTerrain({
    id: 'roof',
    sizeX: 40,
    sizeZ: 40,
    base: 0,
    cell: 1,
    spawn: from,
    shapes: [],
    placements: [
      { x: 0, z: 6, colliders: [{ kind: 'platform', x: 0, z: 0, halfX: 2, halfZ: 2, height: 2 }] },
    ],
  });
  const p = new HeroPractice('flare', 'practice', 1, terrain);
  const [caster, high, low] = p.match.combatants;
  Object.assign(caster, { rage: 100 });
  Object.assign(high, { x: 0, z: 6, floor: 2 });
  Object.assign(low, { x: 3, z: 6, floor: 0 });
  const center = { x: 0, z: 6 };
  const aim = p.previewSkill(3, center);
  assert.equal(aim.areaFloor, 2);
  const fill = aimGuideDraws(aim, undefined, undefined, terrain.groundAt).filter(
    (d) => d.ink.opacity === 0.18,
  );
  assert.ok(fill.length);
  for (const d of fill)
    d.points.forEach((point, i) => {
      for (const sign of [-1, 1]) {
        const x = point.x + sign * d.offsets[i].x,
          z = point.z + sign * d.offsets[i].z;
        assert.ok(Math.abs(x) <= 2.001 && Math.abs(z - 6) <= 2.001);
      }
    });
  const health = [high.hp, low.hp];
  assert.equal(p.match.cast(0, 3, center), true);
  for (let i = 0; i < 50; i++) p.step(idle);
  assert.ok(high.hp < health[0]);
  assert.equal(low.hp, health[1]);
});
test('steerable aerial travel follows the displayed arc for as long as the input is held', () => {
  const p = new HeroPractice('longshot', 'practice', 1, ground(wall));
  const r = p.match.combatants[0];
  const moving = { ...idle, move: { x: 0, z: 1 } };
  p.step(moving);
  const aim = p.previewSkill(2, null);
  assert.ok(aim.aerialPath.length > 2);
  assert.equal(p.match.cast(0, 2), true);
  for (const point of aim.aerialPath.slice(1)) {
    p.step(moving);
    close(r.x, point.x);
    close(r.z, point.z);
    close(feetHeight(r), point.y);
  }
});
