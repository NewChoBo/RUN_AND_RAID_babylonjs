import assert from 'node:assert/strict';
import test from 'node:test';
import { NullEngine, Scene } from '@babylonjs/core';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { raidRespawnTicks } from '../../../src/game/raid/raid-rules.ts';
import { AIM_LANE, aimGuideDraws } from '#presentation/combat/aim/aim-guide.ts';
import { aimLane } from '../../../src/platform/browser/babylon/customs/aim-lane.ts';
import { createRunnerBearings } from '../../../src/platform/browser/babylon/raid/actors/raid-runner-bearings.ts';

function field(t) {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRunnerBearings(scene);
  const match = new RaidMatch(['kaiken', 'hammer', 'freesia', 'longshot']);
  const positions = [
    { x: 3, z: 4 },
    { x: 3, z: 12 },
    { x: -2, z: -18 },
    { x: 5, z: 4 },
  ];
  return {
    scene,
    match,
    positions,
    draw: (slot = 0, active = true, subtick = 0) => draw(match, positions, slot, active, subtick),
    arrow: (slot) => scene.getMeshByName('runner bearing ' + slot),
    visible: () => scene.meshes.filter((mesh) => mesh.isEnabled()),
  };
}

function checkDirection(arrow, from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distance = Math.hypot(dx, dz);
  const x = arrow.position.x - from.x;
  const z = arrow.position.z - from.z;
  const radius = Math.hypot(x, z);
  assert.ok(radius > 0 && radius < 2, 'arrow sits beside the foot ring');
  assert.ok(Math.abs(x / radius - dx / distance) < 1e-6);
  assert.ok(Math.abs(z / radius - dz / distance) < 1e-6);
  assert.ok(Math.abs(Math.sin(arrow.rotation.y) - dx / distance) < 1e-6);
  assert.ok(Math.abs(Math.cos(arrow.rotation.y) - dz / distance) < 1e-6);
  return radius;
}

test('the rear bearing draws over the aimed Crescent strip with depth testing against the runner', (t) => {
  const { scene, draw, match, arrow } = field(t);
  draw();
  const [key, custom] = aimLane;
  assert.equal(key, AIM_LANE);
  const lanes = aimGuideDraws(match.previewSkill(0, 0, { x: 0, z: -12 })).filter(
    (item) => item.kind === 'custom' && item.key === key,
  );
  assert.equal(lanes.length, 1);
  custom({ scene })(lanes);
  const mark = arrow(2);
  const guide = scene.getMeshByName('skill flight arrow 0');
  assert.ok(guide.isEnabled());
  assert.ok(guide.material.needAlphaBlendingForMesh(guide));
  assert.ok(mark.material.needAlphaBlendingForMesh(mark));
  assert.equal(mark.renderingGroupId, guide.renderingGroupId);
  assert.ok(mark.alphaIndex > guide.alphaIndex);
});

test('foot arrows track the displayed bearings of all three runners from either team', (t) => {
  const { positions, draw, arrow, visible } = field(t);
  draw();
  assert.equal(visible().length, 3);
  const ally = arrow(1).material;
  const enemy = arrow(2).material;
  assert.notEqual(ally, enemy);
  assert.ok([ally.diffuseColor, ally.emissiveColor].some((c) => c.g > c.r && c.g > c.b));
  assert.ok([enemy.diffuseColor, enemy.emissiveColor].some((c) => c.r > c.g && c.r > c.b));
  assert.equal(arrow(3).material, enemy);
  assert.ok(visible().every((marker) => !marker.isPickable));
  for (const slot of [1, 2, 3]) checkDirection(arrow(slot), positions[0], positions[slot]);

  positions[2] = { x: 0, z: 2 };
  draw(2);
  assert.equal(visible().length, 3);
  assert.ok(!arrow(2)?.isEnabled());
  assert.equal(arrow(0).material, enemy);
  assert.equal(arrow(1).material, enemy);
  assert.equal(arrow(3).material, ally);
  for (const slot of [0, 1, 3]) checkDirection(arrow(slot), positions[2], positions[slot]);
});

test('overlapping rear bearings stay on the foot ring and retain their headings', (t) => {
  const { positions, draw, arrow, visible } = field(t);
  const local = positions[0];
  draw();
  const radius = checkDirection(arrow(1), local, positions[1]);
  for (const slot of [1, 2, 3]) positions[slot] = { x: local.x, z: local.z - slot * 4 };
  for (const offset of [0, 0.2]) {
    // The last enemy crosses the -PI/+PI seam beside the other rear-facing arrowheads.
    positions[2].x = local.x - offset;
    positions[3].x = local.x + offset;
    draw();
    assert.equal(visible().length, 3);
    assert.ok(arrow(2).alphaIndex > arrow(1).alphaIndex);
    for (const slot of [1, 2, 3]) {
      const actual = checkDirection(arrow(slot), local, positions[slot]);
      assert.ok(Math.abs(actual - radius) < 1e-6);
    }
  }
});

test('bearings follow fallen bodies, hide concealed rivals and clear after the match', (t) => {
  const { scene, match, positions, draw, arrow, visible } = field(t);
  draw();
  const rival = arrow(2);
  assert.ok(match.cast(2, 2));
  draw();
  assert.equal(rival.isEnabled(), false);
  draw(3);
  assert.equal(rival.isEnabled(), true);

  const meshCount = scene.meshes.length;
  match.combatants[2].heroView.concealedUntil = match.tick;
  Object.assign(match.combatants[2], { x: 6, z: 6, deaths: 1, respawn: raidRespawnTicks(1) - 12 });
  positions[1] = { ...positions[0] };
  draw(0, true, 0.5);
  assert.equal(visible().length, 2);
  assert.equal(arrow(1).isEnabled(), false);
  assert.equal(rival.isEnabled(), true);
  // In 12.5 ticks the fallen body has travelled 2.5 m rearward with the ground.
  checkDirection(rival, positions[0], { x: 6, z: 3.5 });
  Object.assign(match.combatants[0], {
    ...positions[0],
    deaths: 1,
    respawn: raidRespawnTicks(1) - 7,
  });
  draw(0, true, 0.5);
  assert.equal(visible().length, 3);
  const localCorpse = { x: 3, z: 2.5 };
  checkDirection(rival, localCorpse, { x: 6, z: 3.5 });
  checkDirection(arrow(1), localCorpse, positions[1]);
  match.combatants[0].respawn = 0;
  draw(0, false);
  assert.equal(visible().length, 0);
  match.combatants[2].respawn = 0;
  positions[1].z++;
  draw();
  assert.equal(visible().length, 3);
  checkDirection(rival, positions[0], positions[2]);
  assert.equal(arrow(2), rival);
  assert.equal(scene.meshes.length, meshCount);
});
