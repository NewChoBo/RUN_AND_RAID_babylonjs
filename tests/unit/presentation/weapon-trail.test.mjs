import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createWeaponTrails,
  hasWeaponTrail,
  weaponTrailEdges,
} from '#presentation/combat/effects/motion/weapon-trail.ts';
import { heroModelSpec } from '#presentation/actors/hero-model.ts';

const fullTrail = { length: 1, brightness: 1 };
/** Hammer's weapon, measured along its bone's X axis. */
const hammerEdges = { wp_bn: { inner: { x: 1.4, y: 0, z: 0 }, tip: { x: 2, y: 0, z: 0 } } };
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const length = (a) => Math.hypot(a.x, a.y, a.z);
const distance = (a, b) => length(sub(a, b));
const close = (a, b, message) =>
  assert.ok(distance(a, b) < 1e-5, `${message ?? ''} ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
const rotateY = (point, angle) => ({
  x: point.x * Math.cos(angle) + point.z * Math.sin(angle),
  y: point.y,
  z: -point.x * Math.sin(angle) + point.z * Math.cos(angle),
});

/**
 * A stage that answers bone points from the pose of the last frame it presented, as a driver does:
 * a frame is built before the pose it shows has been drawn.
 */
function stage({ look = fullTrail, hero = 'hammer', edges = hammerEdges, enabled = true } = {}) {
  let posed;
  const settings = { enabled };
  const asked = [];
  const trails = createWeaponTrails(
    {
      bonePoints(node, bone, points) {
        asked.push({ node, bone });
        return posed && points.map((point) => posed(bone, point));
      },
      enabled: () => settings.enabled,
    },
    look,
  );
  return {
    settings,
    asked,
    /** Build the frame at `now`, then present it with the weapon posed by `pose`. */
    frame(cue, now, pose, { origin = { x: 0, y: 0, z: 0 }, empowered = false } = {}) {
      const draws = trails([{ node: 3, hero, edges, cue, origin, empowered }], now);
      posed = pose;
      return draws;
    },
    /** Build a frame without the hero. */
    hidden(now) {
      const draws = trails([], now);
      posed = undefined;
      return draws;
    },
  };
}

/** A weapon moved by `offset` and turned by `angle` about Y. */
const moved =
  (offset, angle = 0) =>
  (bone, point) =>
    add(rotateY(point, angle), offset);

test('hero models ask for the edges of the weapons their trail style names', () => {
  assert.deepEqual(weaponTrailEdges('kali'), [
    { bone: 'Lswordbone', axis: 'x', innerFraction: 0.22 },
    { bone: 'Rswordbone', axis: 'x', innerFraction: 0.22 },
  ]);
  assert.equal(weaponTrailEdges('longshot'), undefined);
  const spec = heroModelSpec('hero', 'rildin', { url: './rildin.glb', authored: true });
  assert.deepEqual(spec.edges, [{ bone: 'Bip001 Prop1', axis: 'z', innerFraction: 0.22 }]);
  assert.equal(
    heroModelSpec('hero', 'longshot', { url: './x.glb', authored: true }).edges,
    undefined,
  );
  assert.ok(hasWeaponTrail('hammer', hammerEdges));
  assert.ok(!hasWeaponTrail('hammer', undefined));
  assert.ok(!hasWeaponTrail('longshot', hammerEdges));
});

test('sweeps round between measured poses while thrusts, stops and reversals stay on their line', () => {
  const trail = stage();
  const swing = { id: 1, tick: 0, skill: 'basic' };
  const radius = 1.2;
  const orbit = (time) => ({
    x: radius * Math.cos(time * 0.6),
    y: 0,
    z: radius * Math.sin(time * 0.6),
  });
  // Uneven gaps between poses, all large enough to be retained in the history. The last frame
  // repeats its time, so the stage has reported every pose.
  const times = [0, 0.8, 1.45, 2.7, 2.7];
  let draw;
  for (const time of times) [draw] = trail.frame(swing, time, moved(orbit(time)));
  assert.ok(draw);
  assert.deepEqual(draw.head.socket, { node: 3, bone: 'wp_bn' });
  assert.deepEqual(
    [draw.head.inner, draw.head.outer],
    [hammerEdges.wp_bn.inner, hammerEdges.wp_bn.tip],
  );
  const offsets = [hammerEdges.wp_bn.inner, hammerEdges.wp_bn.tip];
  const side = (row, which) => (which ? draw.rows[row].outer : draw.rows[row].inner);
  for (const [which, offset] of offsets.entries()) {
    for (const [i, time] of times.slice(0, 4).toReversed().entries())
      close(side(i * 4, which), add(orbit(time), offset), `row ${i * 4}`);
    // The interior strike follows the circle more closely than a flat facet.
    const chordMid = scale(add(orbit(0.8), orbit(1.45)), 0.5);
    const mid = sub(side(6, which), offset);
    assert.ok(Math.abs(radius - length(mid)) < (radius - length(chordMid)) * 0.6);
  }
  // The brush stays where each part of the stroke was laid.
  assert.ok(Math.abs(draw.rows[4].along - 1.45 * 0.12) < 1e-9);
  assert.ok(Math.abs(draw.head.along - 2.7 * 0.12) < 1e-9);

  const thrust = { id: 2, tick: 3, skill: 'basic' };
  const distances = [0, 0.35, 1, 1, 0.35, 0];
  const axis = { x: 1, y: 0.3, z: -0.7 };
  for (const [i, distanceAlong] of distances.entries()) {
    const draws = trail.frame(thrust, 3 + i, moved(scale(axis, distanceAlong)));
    if (i < 2) assert.equal(draws.length, 0, 'a new swing starts from its own poses');
  }
  [draw] = trail.frame(thrust, 8, moved(scale(axis, 0)));
  assert.ok(draw);
  const history = distances.toReversed();
  for (const [which, offset] of offsets.entries())
    for (let span = 0; span < 4; span++) {
      const start = history[span],
        end = history[span + 1];
      for (let part = 0; part <= 4; part++) {
        const point = sub(side(span * 4 + part, which), offset);
        assert.ok(point.x >= Math.min(start, end) - 1e-5 && point.x <= Math.max(start, end) + 1e-5);
        close(point, scale(axis, point.x));
      }
    }
  assert.deepEqual(trail.frame(thrust, 20, moved(scale(axis, 3))), [], 'no bridge over a gap');
  // At 10 FPS, the four-tick tail falls between the samples at ticks 20 and 23.
  for (const time of [23, 26]) [draw] = trail.frame(thrust, time, moved(scale(axis, time - 17)));
  assert.ok(draw);
  assert.equal(draw.rows.at(-1).alpha, 0);
  close(draw.rows.at(-1).outer, add(scale(axis, 5), offsets[1]));

  // Identical tip samples form hard corners on a thrust, but a circular sweep on a turning weapon.
  const angle = (110 * Math.PI) / 180;
  const tipAt = (frame) => rotateY(offsets[1], frame * angle);
  const chord = scale(add(tipAt(1), tipAt(2)), 0.5);
  for (const rotate of [false, true]) {
    const cue = { id: rotate ? 4 : 3, tick: 28, skill: 'basic' };
    for (let frame = 0; frame < 5; frame++) {
      const at = Math.min(frame, 3);
      const pose = rotate
        ? moved({ x: 0, y: 0, z: 0 }, at * angle)
        : moved(sub(tipAt(at), offsets[1]));
      [draw] = trail.frame(cue, 28 + at, pose);
    }
    close(draw.rows[4].outer, tipAt(2));
    close(draw.rows[8].outer, tipAt(1));
    const mid = draw.rows[6].outer;
    if (rotate) {
      const arc = tipAt(1.5);
      assert.ok(distance(mid, arc) < distance(chord, arc) * 0.6);
    } else close(mid, chord);
  }
});

test('a trail fades with age, is lit by the weapon moving round its hero, and asks for its own bone', () => {
  const trail = stage({ look: { length: 0.55, brightness: 0.7 } });
  const swing = { id: 1, tick: 0, skill: 'basic' };
  let draw;
  for (let frame = 0; frame <= 6; frame++)
    [draw] = trail.frame(swing, frame * 0.5, moved({ x: 0, y: 0, z: 0 }, frame * 0.4));
  assert.ok(draw);
  assert.ok(trail.asked.every(({ node, bone }) => node === 3 && bone === 'wp_bn'));
  assert.equal(draw.innerColor, '#ffb852', 'Hammer swings sunlight');
  assert.equal(draw.innerOpacity, 0.12);
  assert.equal(draw.outerOpacity, 0.88);
  assert.equal(draw.roughness, 0.75);
  assert.equal(draw.ramp, undefined);
  // 0.55 of a four-tick tail.
  assert.ok(draw.rows.every((row, i) => !i || row.alpha <= draw.rows[i - 1].alpha + 1e-9));
  assert.ok(draw.head.alpha <= 0.7 && draw.head.alpha > draw.rows[0].alpha);
  // Running with the weapon held still leaves nothing.
  const run = stage();
  const cue = { id: 1, tick: 0, skill: 'basic' };
  for (let frame = 0; frame <= 6; frame++) {
    const origin = { x: 0, y: 0, z: frame * 0.3 };
    assert.deepEqual(run.frame(cue, frame * 0.5, moved(origin), { origin }), []);
  }
});

test('only the swings of the style leave a trail, and a jump, a hidden hero or the setting clears it', () => {
  const sweep = (trail, cue, from, frames = 5, origin = { x: 0, y: 0, z: 0 }) => {
    let draws = [];
    for (let frame = 0; frame < frames; frame++) {
      const at = from + frame * 0.5;
      draws = trail.frame(cue, at, moved(origin, at), { origin });
    }
    return draws;
  };
  const trail = stage();
  assert.equal(sweep(trail, { id: 1, tick: 0, skill: 'basic' }, 0).length, 1);
  assert.equal(sweep(trail, { id: 2, tick: 3, skill: 0 }, 3).length, 1, 'Hammer Q swings');
  assert.equal(sweep(trail, { id: 3, tick: 6, skill: 1 }, 6).length, 0, 'Hammer W does not');
  // Hammer's whirlwind draws its own wide bands; an ordinary spin leaves the blade's.
  const whirl = sweep(trail, { remaining: 60, skill: 2 }, 9);
  assert.equal(whirl.length, 3);
  assert.ok(whirl.every((draw) => draw.kind === 'trail' && draw.ramp.key.startsWith('spin')));
  assert.equal(
    sweep(
      stage({ hero: 'kaiken', edges: { 'Bip001 Prop1': hammerEdges.wp_bn } }),
      { remaining: 60, skill: 3 },
      0,
    ).length,
    1,
  );
  const kaiken = stage({ hero: 'kaiken', edges: { 'Bip001 Prop1': hammerEdges.wp_bn } });
  assert.equal(sweep(kaiken, { id: 1, tick: 0, skill: 2, phase: 'dash' }, 0).length, 0);
  assert.equal(sweep(kaiken, { id: 2, tick: 3, skill: 2, phase: 'spin' }, 3).length, 1);
  assert.deepEqual(trail.frame(undefined, 20, moved({ x: 0, y: 0, z: 0 })), []);

  const cue = { id: 9, tick: 30, skill: 'basic' };
  assert.equal(sweep(trail, cue, 30).length, 1);
  // A knockback moves the hero more than a metre between two frames.
  const far = { x: 3, y: 0, z: 0 };
  assert.deepEqual(trail.frame(cue, 32.5, moved(far, 32.5), { origin: far }), []);
  // It starts over from the poses the stage shows after the jump.
  assert.deepEqual(trail.frame(cue, 33, moved(far, 33), { origin: far }), []);
  assert.equal(trail.frame(cue, 33.5, moved(far, 33.5), { origin: far }).length, 1);
  assert.deepEqual(trail.hidden(34), []);
  assert.deepEqual(trail.frame(cue, 34.5, moved(far, 34.5), { origin: far }), []);
  assert.deepEqual(trail.frame(cue, 35, moved(far, 35), { origin: far }), []);
  trail.settings.enabled = false;
  assert.deepEqual(sweep(trail, { id: 10, tick: 40, skill: 'basic' }, 40, 5, far), []);
  trail.settings.enabled = true;
  assert.equal(sweep(trail, { id: 11, tick: 50, skill: 'basic' }, 50, 5, far).length, 1);
  // A model without the weapon's edge leaves none.
  assert.deepEqual(sweep(stage({ edges: {} }), { id: 1, tick: 0, skill: 'basic' }, 0), []);
});

test('a painted stroke lays its ramp additively inside its window and opens its departing edge', () => {
  const kaiken = stage({ hero: 'kaiken', edges: { 'Bip001 Prop1': hammerEdges.wp_bn } });
  const spin = { id: 2, tick: 100, skill: 2, phase: 'spin' };
  let painted = 0;
  for (let age = 0; age <= 16; age += 0.5) {
    const [draw] = kaiken.frame(spin, 100 + age, moved({ x: 0, y: 0, z: 0 }, age * 0.5));
    if (age >= 13) assert.equal(draw, undefined, 'the Full Moon window has closed');
    if (!draw) continue;
    painted++;
    assert.equal(draw.ramp.key, 'Full Moon');
    assert.equal(draw.ramp.width * 4, draw.ramp.rgba.length);
    assert.equal(draw.innerColor, '#fffcf2');
    assert.ok(draw.innerOpacity === draw.outerOpacity && draw.innerOpacity <= 1);
  }
  assert.ok(painted > 10);
  const [basic] = [0, 1, 2, 3]
    .map((age) =>
      kaiken.frame(
        { id: 3, tick: 120, skill: 'basic' },
        120 + age,
        moved({ x: 0, y: 0, z: 0 }, age),
      ),
    )
    .at(-1);
  assert.equal(basic.ramp, undefined);
  assert.equal(basic.innerColor, '#a8ccff', 'Kaiken swings steel');

  // Rildin paints his empowered stroke only while empowered.
  const rildin = stage({ hero: 'rildin', edges: { 'Bip001 Prop1': hammerEdges.wp_bn } });
  const cue = { id: 1, tick: 100, skill: 0 };
  const at = (age, empowered) =>
    rildin.frame(cue, 100 + age, moved({ x: 0, y: 0, z: 0 }, age), { empowered })[0];
  at(0);
  at(1);
  assert.equal(at(2).ramp, undefined);
  assert.equal(at(3, true).ramp.key, 'Unbound Sword');
  assert.equal(at(4).ramp, undefined);

  // Kali's Shadow Strike widens away from the dagger as it ages.
  const kali = stage({
    hero: 'kali',
    edges: { Lswordbone: hammerEdges.wp_bn, Rswordbone: hammerEdges.wp_bn },
  });
  const strike = { id: 1, tick: 100, skill: 0 };
  let draws = [];
  for (let age = 0; age <= 10; age += 0.25)
    draws = kali.frame(strike, 100 + age, moved({ x: 0, y: 0, z: 0 }, age * 0.5));
  assert.equal(draws.length, 2, 'one trail for each dagger');
  const span = (row) => distance(draws[0].rows[row].inner, draws[0].rows[row].outer);
  assert.ok(span(8) > 1.5 * span(0), 'the departing wake opens beyond the moving dagger');
});

test('an empowered weapon grows a pulsing blade of light along its edge, setting or not', () => {
  const edges = { 'Bip001 Prop1': { inner: { x: 0, y: 0, z: 0.2 }, tip: { x: 0, y: 0, z: 1 } } };
  const trail = stage({ hero: 'rildin', edges, enabled: false });
  const pose = moved({ x: 0, y: 0, z: 0 });
  assert.deepEqual(trail.frame(undefined, 0, pose), []);
  const blades = trail.frame(undefined, 1, pose, { empowered: true });
  assert.equal(blades.length, 2);
  for (const blade of blades) {
    assert.equal(blade.kind, 'shape');
    assert.equal(blade.shape, 'cone');
    assert.deepEqual(blade.socket, { node: 3, bone: 'Bip001 Prop1' });
    assert.equal(blade.ink.blend, 'add');
    // Laid along the edge, past its tip, pointing along the bone's Z axis.
    assert.ok(Math.abs(blade.size.y - 0.8 * 1.55) < 1e-9);
    close(blade.center, { x: 0, y: 0, z: 0.2 + 0.4 * 1.55 });
    assert.ok(Math.abs(blade.pitch - Math.PI / 2) < 1e-9 && Math.abs(blade.yaw) < 1e-9);
  }
  // The halo pulses; the edge holds.
  const later = trail.frame(undefined, 3, pose, { empowered: true });
  assert.notEqual(later[0].ink.opacity, blades[0].ink.opacity);
  assert.equal(later[1].ink.opacity, blades[1].ink.opacity);
  assert.deepEqual(
    stage({ hero: 'rildin', edges: {} }).frame(undefined, 0, pose, { empowered: true }),
    [],
  );
});
