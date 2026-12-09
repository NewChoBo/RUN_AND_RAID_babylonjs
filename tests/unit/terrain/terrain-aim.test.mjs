import assert from 'node:assert/strict';
import test from 'node:test';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import { aimGuideDraws } from '#presentation/combat/aim/aim-guide.ts';
import { groundPointAt, pickGroundAim } from '#presentation/combat/aim/ground-aim.ts';
import { createSurvivalAim } from '#presentation/survivors/survival-aim.ts';
import { createSurvivalFrames } from '#presentation/survivors/survival-frame.ts';

const caster = { x: 0, z: 0 };
const cursor = { clientX: 0, clientY: 0 };
const platform = (x) => (x >= 3 && x <= 6 ? 2 : 0);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
const viewport = (height) => ({
  rayAt: () => ({ origin: { ...caster, y: height }, direction: { x: 1, y: -1, z: 0 } }),
  projectToScreen: ({ x, y }) => ({ clientX: x, clientY: y }),
});

test('aim without terrain preserves the zero plane and horizontal cast range', () => {
  assert.deepEqual(groundPointAt(viewport(7), cursor), { x: 7, z: 0 });
  assert.deepEqual(pickGroundAim(viewport(7), cursor, caster, 3), {
    point: { x: 3 - 1e-7, z: 0 },
    limitedCursor: { clientX: 3 - 1e-7, clientY: 0 },
  });
});

test('a ray hits the platform top, the open floor or the near side of a cliff first', () => {
  close(groundPointAt(viewport(7), cursor, platform).x, 5);
  close(groundPointAt(viewport(2), cursor, platform).x, 2);
  const face = groundPointAt(viewport(4), cursor, platform);
  close(face.x, 3);
  assert.equal(platform(face.x), 0);
  const limited = pickGroundAim(viewport(7), cursor, caster, 4, undefined, platform);
  close(limited.point.x, 4);
  assert.equal(limited.limitedCursor.clientY, 2);
});

test('survival placement and the impact guide use the same slope after interpolation', () => {
  const groundAt = (x) => x / 2;
  const aim = createSurvivalAim(viewport(6), () => ({}), {});
  const drawn = { x: 1, z: 0 };
  aim.show({ actors: [{ position: drawn, slot: 0 }], groundAt });
  const point = aim.placement(cursor, { ...caster, slot: 0 }, 8).point;
  assert.deepEqual(aim.aimAt(cursor, { ...caster, slot: 0 }), point);
  const guide = aimGuideDraws(
    { origin: caster, point, kind: 'field', range: 8, radius: 2 },
    drawn,
    undefined,
    groundAt,
  );
  const bands = guide.filter(({ ink }) => ink.opacity === 0.18);
  assert.ok(bands.length > 1);
  for (const { points, offsets } of bands)
    points.forEach((p, i) => {
      for (const sign of [-1, 1]) {
        const x = p.x + offsets[i].x * sign;
        close(p.y + offsets[i].y * sign - 0.085, groundAt(x));
      }
    });
  const xs = bands.flatMap((b) => b.points.map((p) => p.x));
  assert.ok(Math.abs((Math.max(...xs) + Math.min(...xs)) / 2 - 4) < 0.03);
});

test('camera floor follows climbs and drops by elapsed time and snaps for reduced motion', () => {
  const practice = new HeroPractice('hammer', 'terrain');
  const models = { hero: { has: () => true, duration: () => 1 }, heroHeight: 2 };
  const input = { position: practice.position, delta: caster, height: 0, seconds: 0, subtick: 0 };
  const runner = practice.combatView.combatants[practice.playerSlot];
  function climb(steps) {
    const frame = createSurvivalFrames(practice, models);
    const sample = (dt, reducedMotion = false) => frame({ ...input, dt, reducedMotion });
    runner.floor = 2;
    const first = sample(0);
    assert.equal(first.groundAt, practice.terrain.groundAt);
    close(first.camera.look.y, 2 + models.heroHeight * 0.42);
    runner.floor = 8;
    let y;
    for (let i = 0; i < steps; i++) y = sample(0.15 / steps).camera.look.y;
    close(y - first.camera.look.y, 6 * (1 - Math.exp(-1)));
    runner.floor = 0;
    const dropped = sample(1 / 60).camera.look.y;
    assert.ok(dropped < y && dropped > models.heroHeight * 0.42);
    close(sample(0, true).camera.look.y, models.heroHeight * 0.42);
    return y;
  }
  close(climb(1), climb(9));
});
