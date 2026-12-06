import assert from 'node:assert/strict';
import test from 'node:test';
import { DirectionalLight, NullEngine, Scene, Vector3, VertexBuffer } from '@babylonjs/core';
import { RAID_ELECTRIC_GRID, raidElectricColumnX } from '../../../src/game/raid/arena/raid-boss.ts';
import {
  RAID_HZ,
  RAID_PARAPET,
  RAID_RUN_LIMIT_X,
  ROUND_TICKS,
} from '../../../src/game/raid/raid-rules.ts';
import {
  RAID_FRONT_Z,
  RAID_REAR_Z,
  raidRoadTravel,
} from '../../../src/game/raid/movement/runner-motion.ts';
import { createRaidCauseway } from '../../../src/platform/browser/babylon/raid/arena/raid-causeway.ts';
import { raidSunShadowProfile } from '../../fixtures/raid-sun-shadow-profile.ts';
import { createSunShadows } from '@run-and-raid/engine-driver-babylon/sun-shadows.ts';
import {
  graphicsQuality,
  graphicsStrength,
  observeGraphicsSettings,
  setGraphicsQuality,
  setGraphicsStrength,
} from '../../../src/platform/browser/device/battle-settings.ts';

// Above the railing, each cluster belongs to one short parapet post.
function postCentres(mesh, side) {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  const depths = [];
  for (let i = 0; i < positions.length; i += 3) {
    if (positions[i + 1] > 2 && Math.sign(positions[i]) === side) depths.push(positions[i + 2]);
  }
  depths.sort((a, b) => a - b);
  const clusters = [];
  for (const z of depths) {
    const last = clusters.at(-1);
    if (last && z - last.end < 6) last.end = z;
    else clusters.push({ start: z, end: z });
  }
  return clusters.map(({ start, end }) => (start + end) / 2);
}

test('short parapet posts stay on the paving and terrain casts shadows by graphics setting', (t) => {
  const engine = new NullEngine();
  const previousQuality = graphicsQuality();
  const previousStrength = graphicsStrength();
  t.after(() => {
    engine.dispose();
    setGraphicsQuality(previousQuality);
    setGraphicsStrength(previousStrength);
  });
  // Only the waterfall texture needs a canvas. Geometry and instances use the real scene.
  engine.createCanvas = () => ({
    getContext: () => ({
      getImageData: (_x, _y, width, height) => ({
        data: new Uint8ClampedArray(width * height * 4),
      }),
      putImageData() {},
    }),
  });
  const scene = new Scene(engine);
  const sun = new DirectionalLight('sun', new Vector3(0.55, -0.9, 0.32), scene);
  const shadows = createSunShadows(sun, raidSunShadowProfile());
  const causeway = createRaidCauseway(scene, observeGraphicsSettings, shadows);
  const { minimum, maximum } = causeway.ground.getBoundingInfo().boundingBox;
  assert.equal(maximum.x - minimum.x, 16);
  assert.equal(RAID_RUN_LIMIT_X.toFixed(2), '7.10');
  const texture = causeway.ground.material.diffuseTexture;
  const repeatX = (maximum.x - minimum.x) / texture.uScale;
  const repeatZ = (maximum.z - minimum.z) / texture.vScale;
  assert.ok(Math.abs(repeatX - repeatZ) < 1e-9);
  const joints = scene.getMeshByName('pavement joints').getVerticesData(VertexBuffer.PositionKind);
  const boundaries = [];
  for (let i = 0; i < joints.length; i += 6) {
    if (joints[i] === joints[i + 3]) boundaries.push(joints[i]);
  }
  assert.deepEqual(
    boundaries,
    Array.from(
      { length: RAID_ELECTRIC_GRID.columns - 1 },
      (_, column) => raidElectricColumnX(column) + RAID_ELECTRIC_GRID.width / 2,
    ),
  );
  const rails = scene.getMeshByName('moulded stone parapets');
  const vertices = rails.getVerticesData(VertexBuffer.PositionKind);
  const innerEdge = Math.min(...vertices.filter((x, i) => i % 3 === 0 && x > 0));
  assert.ok(Math.abs(innerEdge - RAID_RUN_LIMIT_X - RAID_PARAPET.runnerClearance) < 1e-5);
  assert.ok(rails.getBoundingInfo().boundingBox.maximum.y < 2.5);
  const local = postCentres(rails, 1);
  assert.equal(local.length, 6);
  assert.deepEqual(postCentres(rails, -1), local);

  const sections = [rails, ...rails.instances];
  const banks = scene.getMeshByName('sunlit canyon banks');
  shadows.setEnabled(true);
  const terrain = [causeway.gate, ...sections, banks, ...banks.instances];
  setGraphicsQuality('high');
  setGraphicsStrength('weak');
  assert.deepEqual(
    new Set(sun.getShadowGenerator().getShadowMap().renderList),
    new Set([causeway.gate, ...sections]),
  );
  const relief = causeway.ground.material.bumpTexture;
  const weakRelief = relief.level;
  setGraphicsStrength('strong');
  shadows.setEnabled(true, true);
  assert.equal(causeway.ground.material.bumpTexture, relief);
  assert.ok(relief.level > weakRelief);
  assert.deepEqual(new Set(sun.getShadowGenerator().getShadowMap().renderList), new Set(terrain));
  for (const section of terrain) {
    assert.ok(section.receiveShadows, section.name);
  }
  assert.ok(causeway.ground.receiveShadows);
  function stations(runnerZ, tick) {
    causeway.update(runnerZ, tick);
    return sections
      .flatMap((mesh) => {
        const centre = mesh.computeWorldMatrix(true).getTranslation().z;
        return local.map((z) => z + centre);
      })
      .sort((a, b) => a - b);
  }
  let runnerZ = 0;
  const initial = stations(runnerZ, 0);
  assert.deepEqual(stations(runnerZ, 0), initial);
  const spacing = 12;
  // Follow the same sequence of posts from just behind the runner to the far approach.
  const near = -8;
  const far = 80;
  for (let tick = RAID_HZ / 2; tick <= ROUND_TICKS; tick += RAID_HZ / 2) {
    const speed = Math.floor(tick / (RAID_HZ * 20)) % 2 === 0 ? 2.8 : -4.2;
    runnerZ = Math.max(RAID_REAR_Z, Math.min(RAID_FRONT_Z, runnerZ + speed * 0.5));
    const actual = stations(runnerZ, tick).filter((z) => z >= runnerZ + near && z <= runnerZ + far);
    const anchor = initial[0] - raidRoadTravel(tick);
    const first = Math.ceil((runnerZ + near - anchor) / spacing);
    const expected = [];
    for (let z = anchor + first * spacing; z <= runnerZ + far; z += spacing) expected.push(z);
    assert.deepEqual(actual, expected, 'parapet post positions at tick ' + tick);
  }
});
