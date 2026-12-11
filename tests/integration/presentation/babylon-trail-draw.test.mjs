import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Constants,
  NullEngine,
  Scene,
  TransformNode,
  Vector3,
  VertexBuffer,
} from '@babylonjs/core';
import { createDrawPools } from '@run-and-raid/engine-driver-babylon/draws.ts';

const row = (x, alpha, along) => ({
  inner: { x, y: 1, z: 0 },
  outer: { x, y: 2, z: 0 },
  alpha,
  along,
});

const trail = {
  kind: 'trail',
  rows: [row(1, 0.8, 0.5), row(2, 0.4, 0.3), row(3, 0, 0.1)],
  head: {
    socket: { node: 4, bone: 'blade' },
    inner: { x: 0, y: 0, z: 0.5 },
    outer: { x: 0, y: 0, z: 1.5 },
    alpha: 1,
    along: 0.6,
  },
  innerColor: '#ff0000',
  outerColor: '#0000ff',
  innerOpacity: 0.12,
  outerOpacity: 0.88,
  roughness: 0.75,
};

test('a trail strip starts at the posed bone, carries its colours and folds its unused rows', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const blade = new TransformNode('blade', scene);
  blade.position.set(0, 1, 0);
  blade.rotation.y = Math.PI / 2;
  const pools = createDrawPools(
    scene,
    undefined,
    () => false,
    (node, name) => (node === 4 && name === 'blade' ? blade : undefined),
  );
  const shown = () =>
    scene.meshes.filter((mesh) => mesh.isEnabled() && mesh.name.startsWith('trail'));
  pools.draw(trail);
  pools.finish();
  const [strip] = shown();
  assert.ok(strip);
  const positions = strip.getVerticesData(VertexBuffer.PositionKind);
  const colors = strip.getVerticesData(VertexBuffer.ColorKind);
  const strokes = strip.getVerticesData(VertexBuffer.UV2Kind);
  const at = (index) => Vector3.FromArray(positions, index * 3);
  // The head lies along the turned bone.
  assert.ok(Vector3.Distance(at(0), new Vector3(0.5, 1, 0)) < 1e-6);
  assert.ok(Vector3.Distance(at(1), new Vector3(1.5, 1, 0)) < 1e-6);
  assert.deepEqual(at(2).asArray(), [1, 1, 0]);
  assert.deepEqual(at(3).asArray(), [1, 2, 0]);
  const rounded = (values) => Array.from(values, (value) => Math.round(value * 1e4) / 1e4);
  assert.deepEqual(rounded(colors.slice(0, 8)), [1, 0, 0, 0.12, 0, 0, 1, 0.88]);
  assert.ok(Math.abs(colors[11] - 0.12 * 0.8) < 1e-6 && Math.abs(colors[15] - 0.88 * 0.8) < 1e-6);
  assert.deepEqual(rounded(strokes.slice(0, 8)), [0.6, 0, 0.6, 1, 0.5, 0, 0.5, 1]);
  // Rows past the last fold onto it, clear.
  const rows = positions.length / 6;
  assert.equal(rows, 16);
  assert.deepEqual(at(2 * rows - 1).asArray(), [3, 2, 0]);
  assert.equal(colors[(rows - 1) * 8 + 3], 0);
  const { material } = strip;
  assert.equal(material.opacityTexture.coordinatesIndex, 1);
  assert.equal(material.diffuseTexture, null);
  assert.equal(material.alphaMode, Constants.ALPHA_COMBINE);
  assert.ok(strip.hasVertexAlpha && material.disableDepthWrite && !material.backFaceCulling);

  // A ramp paints across the strip and adds its light.
  const ramp = { key: 'Full Moon', width: 2, rgba: [255, 200, 100, 0, 255, 255, 255, 255] };
  pools.draw({ ...trail, ramp });
  pools.finish();
  assert.equal(shown()[0].material.diffuseTexture.name, 'Full Moon trail ramp');
  assert.equal(shown()[0].material.alphaMode, Constants.ALPHA_ADD);
  const made = scene.textures.length;
  pools.draw({ ...trail, ramp });
  pools.finish();
  assert.equal(scene.textures.length, made, 'a ramp is made once for its key');

  // Without the bone the rows are drawn alone; fewer than two rows draw nothing.
  pools.draw({ ...trail, head: { ...trail.head, socket: { node: 5, bone: 'blade' } } });
  pools.finish();
  assert.deepEqual(
    Vector3.FromArray(shown()[0].getVerticesData('position'), 0).asArray(),
    [1, 1, 0],
  );
  pools.draw({ ...trail, rows: trail.rows.slice(0, 1), head: undefined });
  pools.finish();
  assert.equal(shown().length, 0);
});
