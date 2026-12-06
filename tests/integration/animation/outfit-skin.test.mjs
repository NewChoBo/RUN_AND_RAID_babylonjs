import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { LoadAssetContainerAsync, NullEngine, Scene, VertexBuffer } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';

/**
 * Rildin's outfits stay whole as he moves (tools/assets/skin_repairs.py). His takes once swung the
 * toe bones up to 0.8 m off the feet, so outfits whose boot tips hang from the toes grew spikes,
 * and `skin3`'s cape hung from the sword, the calves and the head. Posed on his takes, a boot edge
 * stretches no more than a few centimetres, and no edge of the outfit more than cloth swings.
 */
const outfits = ['default', 'fallen', 'party', 'rugged', 'skin3'];
const clips = ['idle', 'run', 'basic', 'jump'];
const samples = 4;
const boot = /^Bip001 [LR] (Foot|Toe0)$/;

async function stretches(t, skin) {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const url = new URL(
    `../../../public/assets/raid/characters/rildin/models/rildin-${skin}.glb`,
    import.meta.url,
  );
  const asset = await LoadAssetContainerAsync(
    new Uint8Array(readFileSync(url)),
    new Scene(engine),
    {
      pluginExtension: '.glb',
      pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
    },
  );
  asset.addAllToScene();
  const meshes = asset.meshes.filter((mesh) => mesh.skeleton && mesh.getTotalVertices());
  const rest = new Map(meshes.map((mesh) => [mesh, mesh.getPositionData(false, false).slice()]));
  const worst = { boot: 0, any: 0 };
  for (const clip of clips) {
    const group = asset.animationGroups.find((each) => each.name === clip);
    assert.ok(group, `${skin} has ${clip}`);
    for (let i = 0; i <= samples; i++) {
      const frame = group.from + ((group.to - group.from) * i) / samples;
      group.start(false, 1, frame, frame);
      group.goToFrame(frame);
      group.pause();
      for (const node of asset.transformNodes) node.computeWorldMatrix(true);
      for (const mesh of meshes) {
        mesh.skeleton.prepare(true);
        const base = rest.get(mesh);
        const posed = mesh.getPositionData(true, false);
        const corners = mesh.getIndices();
        const joints = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind);
        const weights = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind);
        const bone = (v) => {
          let main = 0;
          for (let k = 1; k < 4; k++) if (weights[4 * v + k] > weights[4 * v + main]) main = k;
          return mesh.skeleton.bones[joints[4 * v + main]].name;
        };
        const length = (at, a, b) =>
          Math.hypot(
            at[3 * a] - at[3 * b],
            at[3 * a + 1] - at[3 * b + 1],
            at[3 * a + 2] - at[3 * b + 2],
          );
        for (let c = 0; c < corners.length; c += 3) {
          for (let k = 0; k < 3; k++) {
            const a = corners[c + k];
            const b = corners[c + ((k + 1) % 3)];
            const grown = length(posed, a, b) - length(base, a, b);
            worst.any = Math.max(worst.any, grown);
            if (boot.test(bone(a)) && boot.test(bone(b))) worst.boot = Math.max(worst.boot, grown);
          }
        }
      }
    }
  }
  return worst;
}

for (const skin of outfits) {
  test(`Rildin ${skin} keeps its boots and cape whole on his takes`, async (t) => {
    const worst = await stretches(t, skin);
    assert.ok(worst.boot < 0.05, `${skin} boot edge grows ${worst.boot.toFixed(3)} m`);
    assert.ok(worst.any < 0.6, `${skin} edge grows ${worst.any.toFixed(3)} m`);
  });
}
