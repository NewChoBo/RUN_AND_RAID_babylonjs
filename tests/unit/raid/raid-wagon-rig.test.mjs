import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { RAID_WAGON_PARTS } from '#content/raid/arena/wagon-rig.ts';
import { RAID_COUNTERS } from '#game/raid/arena/raid-boss.ts';
import { wagonCenter, wagonHeading } from '#game/raid/arena/wagon.ts';
import { raidWagonModels, raidWagonNodes } from '#presentation/raid/raid-wagon-rig.ts';

// Model addresses carry a build revision. A test has none.
Object.defineProperty(globalThis, '__MODEL_VERSIONS__', { configurable: true, value: {} });

/** A frame of the wagon on the road at `tick`. */
function frame(tick, extra = {}) {
  return {
    view: { tick, hazard: null },
    wagon: wagonCenter(tick),
    roadTick: tick,
    frameTick: tick,
    wagonHitAge: Infinity,
    wreckTicks: undefined,
    reducedMotion: false,
    waitingSeconds: undefined,
    wagonActive: true,
    ...extra,
  };
}
const part = (nodes, name, index = 0) =>
  nodes.filter(({ model }) => model === 'raid.wagon.' + name)[index];
const wheels = (nodes) => nodes.filter(({ model }) => model.startsWith('raid.wagon.wheel'));

test('every part of the wagon is a baked model the stage loads, with a node for each copy', () => {
  const models = raidWagonModels();
  assert.deepEqual(
    models.map(({ id }) => id),
    RAID_WAGON_PARTS.map((name) => 'raid.wagon.' + name),
  );
  for (const { url, keepOrigin } of models) {
    assert.ok(keepOrigin);
    const glb = readFileSync(
      new URL('../../../public/' + url.replace(/^\.\//, ''), import.meta.url),
    );
    assert.equal(glb.readUInt32LE(0), 0x46546c67, url);
  }
  const nodes = raidWagonNodes(frame(90));
  assert.equal(nodes.length, RAID_WAGON_PARTS.length + 2, 'four wheels from two models');
  assert.equal(new Set(nodes.map(({ id }) => id)).size, nodes.length);
  assert.deepEqual(raidWagonNodes(frame(90, { wagonActive: false })), []);
});

test('the wagon follows the road, rolls its wheels and bounces on its springs', () => {
  for (const tick of [0, 135.5, 225, 315.5]) {
    const nodes = raidWagonNodes(frame(tick));
    assert.ok(Math.abs(part(nodes, 'chassis').yaw - wagonHeading(tick)) < 1e-9);
  }
  const rolled = (tick) =>
    wheels(raidWagonNodes(frame(tick))).map(({ pitch, yaw, roll }) => [pitch, yaw, roll]);
  assert.notDeepEqual(rolled(91), rolled(90), 'wheels roll while the road moves');
  const height = (extra) => part(raidWagonNodes(frame(5, extra)), 'chassis').position.y;
  assert.ok(height({}) > 1.05 && height({}) < 1.05 + 0.075);
  assert.equal(height({ reducedMotion: true }), 1.05);
});

test('the breakup is sampled from the verdict, so missed frames land where they would have', () => {
  const at = (wreckTicks) => raidWagonNodes(frame(90, { wreckTicks }));
  assert.deepEqual(at(0), at(undefined), 'the first verdict frame keeps the live wagon');
  const falling = at(16.5);
  const settled = at(75);
  assert.notDeepEqual(settled, falling);
  assert.deepEqual(at(160.75), settled, 'debris settles');
  assert.deepEqual(at(16.5), falling);
  const intact = at(undefined);
  assert.ok(part(settled, 'chassis').position.y < part(intact, 'chassis').position.y - 0.25);
  assert.ok(
    part(settled, 'cargo').position.z < part(intact, 'cargo').position.z - 1.5,
    'cargo slides off the bed toward the camera',
  );
  const leading = (nodes) => part(nodes, 'wheel-right');
  assert.ok(leading(settled).position.x > leading(intact).position.x + 2, 'a wheel rolls free');
  assert.ok(part(settled, 'legs').position.y < 0.6, 'the commander falls off');
});

test('the commander breathes, flinches when struck and raises its glowing staff to cast', () => {
  const hips = (extra) => part(raidWagonNodes(frame(17, extra)), 'body');
  const rest = hips({ reducedMotion: true });
  assert.notDeepEqual(hips({}), rest, 'it sways while it waits');
  assert.ok(hips({ reducedMotion: true, wagonHitAge: 0 }).pitch > rest.pitch, 'it flinches');
  const { windup } = RAID_COUNTERS.pillar;
  const casting = (age, green) =>
    raidWagonNodes(
      frame(100, {
        reducedMotion: true,
        view: {
          tick: 100,
          hazard: { kind: 'pillar', startedAt: 100 - age, casts: [{ startsAt: 100 - age, green }] },
        },
      }),
    );
  const band = (nodes) => part(nodes, 'staff-band').flash;
  assert.ok(band(casting(0, false)).amount < 0.1, 'the band is dim at rest');
  const strike = band(casting(windup, true));
  assert.ok(strike.amount > 0.7);
  assert.equal(strike.color, '#ffff99', 'a green bolt lights the band yellow');
  assert.notDeepEqual(part(casting(windup, false), 'staff'), part(casting(0, false), 'staff'));
});

test('a hit flashes every part of the wagon, and fades in a few ticks', () => {
  const struck = raidWagonNodes(frame(50, { wagonHitAge: 0 }));
  for (const node of struck) assert.deepEqual(node.flash, { color: '#ffffff', amount: 0.65 });
  const faded = raidWagonNodes(frame(50, { wagonHitAge: 3 }));
  // The staff's band keeps its own faint glow.
  assert.ok(faded.every((node) => !node.flash || node.model === 'raid.wagon.staff-band'));
  const gentle = raidWagonNodes(frame(50, { wagonHitAge: 0, reducedMotion: true }));
  assert.equal(part(gentle, 'chassis').flash.amount, 0.22);
});
