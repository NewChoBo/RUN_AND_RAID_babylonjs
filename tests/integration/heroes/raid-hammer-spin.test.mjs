import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Bone,
  Mesh,
  NullEngine,
  Scene,
  Skeleton,
  TransformNode,
  Vector3,
  VertexBuffer,
} from '@babylonjs/core';
import { measureEdges } from '@run-and-raid/engine-driver-babylon/models.ts';
import {
  createWeaponTrails,
  hasWeaponTrail,
  weaponTrailEdges,
} from '#presentation/combat/effects/motion/weapon-trail.ts';

/**
 * Hammer's model as a Babylon driver loads it, and the frames a scene builds of it: the stage
 * answers where it posed the hammer in the frame it presented last.
 */
function weapon(t) {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const mesh = new Mesh('skinned weapon', scene);
  mesh.skeleton = new Skeleton('hammer', 'hammer', scene);
  const prop = new Bone('wp_bn', mesh.skeleton);
  const node = new TransformNode('wp_bn', scene);
  prop.linkTransformNode(node);
  mesh.setVerticesData(VertexBuffer.PositionKind, [1.2, 0, 0, 2, 0, 0, 1, 0.2, 0]);
  mesh.setVerticesData(VertexBuffer.MatricesIndicesKind, new Float32Array(12));
  mesh.setVerticesData(VertexBuffer.MatricesWeightsKind, [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
  // What the driver reports of the loaded model: the hammer's edge, measured on its bone.
  const edges = measureEdges([mesh], weaponTrailEdges('hammer'));
  assert.deepEqual(edges, { wp_bn: { inner: { x: 1.2, y: 0, z: 0 }, tip: { x: 2, y: 0, z: 0 } } });
  assert.ok(hasWeaponTrail('hammer', edges));
  const settings = { enabled: true };
  const trails = createWeaponTrails({
    bonePoints(_node, _bone, points) {
      const world = node.computeWorldMatrix(true);
      return points.map((point) => {
        const { x, y, z } = Vector3.TransformCoordinates(
          new Vector3(point.x, point.y, point.z),
          world,
        );
        return { x, y, z };
      });
    },
    enabled: () => settings.enabled,
  });
  const origin = { x: 0, y: 0, z: 0 };
  /** Build the frame at `now`, then pose the hammer as it shows. */
  function draw(now, angle, cue = { skill: 2, remaining: 60 }) {
    const at = { ...origin };
    const draws = trails(
      [{ node: 7, hero: 'hammer', edges, cue, origin: at, empowered: false }],
      now,
    );
    node.position.set(origin.x, origin.y + 1.8, origin.z);
    node.rotation.y = angle;
    return draws;
  }
  const tip = () => {
    const { x, y, z } = Vector3.TransformCoordinates(
      new Vector3(2, 0, 0),
      node.computeWorldMatrix(true),
    );
    return { x, y, z };
  };
  return { origin, draw, tip, settings };
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

test('Hammer E follows the equipped tip in both directions and has three fading, increasingly narrow bands', (t) => {
  for (const turn of [-1, 1]) {
    const { origin, draw, tip } = weapon(t);
    Object.assign(origin, { x: 2, y: 1, z: 3 });
    const cue = { skill: 2, remaining: 60 };
    let bands = [];
    let posed;
    for (let tick = 0; tick <= 8; tick += 0.5) {
      posed = tip();
      bands = draw(tick, turn * tick * 0.8, cue);
    }
    assert.equal(bands.length, 3);
    for (const band of bands) {
      assert.equal(band.kind, 'trail');
      // The bands add their light; their colours run across them in the ramp.
      assert.ok(band.ramp && band.ramp.width > 2);
      assert.equal(band.rows.length, 30);
    }
    // The broadest band starts at the tip the stage posed last and, live, at the bone.
    const [broad, middle, narrow] = bands;
    assert.ok(distance(broad.rows[0].outer, posed) < 1e-5);
    assert.deepEqual(broad.head.socket, { node: 7, bone: 'wp_bn' });
    assert.deepEqual(broad.head.outer, { x: 2, y: 0, z: 0 });
    assert.ok(!middle.head && !narrow.head);
    // The past arc lies behind the way the hammer turns.
    const relative = (p) => ({ x: p.x - origin.x, z: p.z - origin.z });
    const start = relative(broad.rows[0].outer),
      past = relative(broad.rows[2].outer);
    assert.equal(Math.sign(past.x * start.z - past.z * start.x), -turn);
    const thickness = (band) => distance(band.rows[5].inner, band.rows[5].outer);
    assert.ok(thickness(broad) > thickness(middle) && thickness(middle) > thickness(narrow));
    assert.ok(broad.rows[0].outer.y > middle.rows[0].outer.y);
    assert.ok(middle.rows[0].outer.y > narrow.rows[0].outer.y);
    assert.ok(broad.rows[3].alpha > middle.rows[3].alpha);
    assert.ok(middle.rows[3].alpha > narrow.rows[3].alpha);
    assert.ok(broad.rows[4].alpha > broad.rows[22].alpha);
    assert.equal(broad.rows.at(-1).alpha, 0);
  }
});

test('releasing E and hiding, teleporting or turning trails off clears all previous samples', (t) => {
  const { origin, draw, settings } = weapon(t);
  const basic = { id: 2, tick: 0, skill: 'basic' };
  const spin = { skill: 2, remaining: 60 };
  const spinning = (draws) => draws.some((draw) => draw.ramp?.key.startsWith('spin'));
  assert.ok(!spinning(draw(0, 0, basic)));
  let shown = false;
  for (let i = 0; i <= 5; i++) shown = spinning(draw(i, i, spin));
  assert.ok(shown);
  assert.ok(!spinning(draw(6, 6, basic)));
  assert.ok(!spinning(draw(7, 0, spin)));
  assert.ok(!spinning(draw(8, 1, spin)));
  assert.ok(spinning(draw(9, 2, spin)));
  origin.x += 4;
  assert.ok(!spinning(draw(10, 3, spin)));
  assert.ok(!spinning(draw(11, 4, spin)));
  assert.ok(spinning(draw(12, 5, spin)));
  settings.enabled = false;
  assert.ok(!spinning(draw(13, 6, spin)));
});
