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
import { weaponTrailEdges } from '#presentation/combat/effects/motion/weapon-trail.ts';
import { createHeldWeapon } from '../../../src/platform/browser/babylon/effects/held-weapon.ts';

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
  const fx = createHeldWeapon('hammer', {
    scene,
    report: { clips: [], box: { foot: 0, head: 2, halfWidth: 0.5, halfDepth: 0.5 }, edges },
    container: { transformNodes: [node] },
  });
  assert.ok(fx.hasBladeTrail);
  const origin = new Vector3();
  const spin = { skill: 2, remaining: 60 };
  function draw(now, angle, cue = spin) {
    node.position.copyFrom(origin);
    node.position.y += 1.8;
    node.rotation.y = angle;
    fx.draw(cue, now, origin);
  }
  return {
    scene,
    node,
    origin,
    fx,
    draw,
    current: () => scene.getMeshByName('hammer whirlwind bands'),
  };
}

test('Hammer E follows the equipped tip in both directions and has three fading, increasingly narrow bands', (t) => {
  const { node, origin, draw, current } = weapon(t);
  origin.set(2, 1, 3);
  for (const turn of [-1, 1]) {
    const cue = { skill: 2, remaining: 60 };
    for (let tick = 0; tick <= 8; tick += 0.5) draw(tick, turn * tick * 0.8, cue);
    const mesh = current();
    assert.ok(mesh.isEnabled() && !mesh.isPickable && mesh.material.disableDepthWrite);
    const pos = mesh.getVerticesData('position'),
      alpha = mesh.getVerticesData('color');
    const rows = mesh.getTotalVertices() / 9;
    const at = (band, row, column) =>
      Vector3.FromArray(pos, ((band * rows + row) * 3 + column) * 3);
    const opacity = (band, row, column) => alpha[((band * rows + row) * 3 + column) * 4 + 3];
    const tip = Vector3.TransformCoordinates(new Vector3(2, 0, 0), node.computeWorldMatrix(true));
    assert.ok(Vector3.Distance(tip, at(0, 0, 2).add(origin)) < 1e-5);
    const start = at(0, 0, 2),
      past = at(0, 2, 2);
    assert.equal(Math.sign(past.x * start.z - past.z * start.x), -turn);
    const thickness = (band) => Vector3.Distance(at(band, 5, 0), at(band, 5, 2));
    assert.ok(thickness(0) > thickness(1) && thickness(1) > thickness(2));
    assert.ok(at(0, 0, 2).y > at(1, 0, 2).y && at(1, 0, 2).y > at(2, 0, 2).y);
    assert.ok(opacity(0, 3, 1) > opacity(1, 3, 1) && opacity(1, 3, 1) > opacity(2, 3, 1));
    assert.ok(opacity(0, 4, 1) > opacity(0, 22, 1));
    assert.equal(opacity(0, rows - 1, 1), 0);
    const paused = Array.from(pos);
    draw(8, turn * 8 * 0.8, cue);
    assert.deepEqual(Array.from(mesh.getVerticesData('position')), paused);
  }
});

test('releasing E and hiding, teleporting or equipping another model clears all previous samples', (t) => {
  const { scene, origin, fx, draw, current } = weapon(t);
  const basic = { id: 2, skill: 'basic' };
  // The bands are made with the hero so their shader compiles while the match loads, hidden.
  draw(0, 0, basic);
  assert.ok(!current().isEnabled());
  for (let i = 0; i <= 5; i++) draw(i, i);
  const mesh = current();
  assert.ok(mesh.isEnabled());
  draw(6, 6, basic);
  assert.ok(!mesh.isEnabled());
  draw(7, 0);
  assert.ok(!mesh.isEnabled());
  draw(8, 1);
  assert.ok(mesh.isEnabled());
  origin.x += 4;
  draw(9, 2);
  assert.ok(!mesh.isEnabled());
  draw(10, 3);
  assert.ok(mesh.isEnabled());
  fx.hide();
  assert.ok(!mesh.isEnabled());
  const mat = mesh.material;
  fx.dispose();
  assert.ok(mesh.isDisposed());
  assert.ok(!scene.materials.includes(mat));
});
