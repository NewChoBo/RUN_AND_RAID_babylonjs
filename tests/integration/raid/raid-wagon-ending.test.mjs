import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { DirectionalLight, NullEngine, Ray, Scene, Vector3 } from '@babylonjs/core';
import { observeGraphicsSettings } from '../../../src/platform/browser/device/battle-settings.ts';
import { createRaidWagonVisual } from '../../../src/platform/browser/babylon/raid/arena/raid-wagon-visual.ts';
import { raidSunShadowProfile } from '../../fixtures/raid-sun-shadow-profile.ts';
import { createSunShadows } from '@run-and-raid/engine-driver-babylon/sun-shadows.ts';
import { setRaidSurfaceMetals } from '../../../src/platform/browser/babylon/raid/arena/raid-surface-light.ts';
import { RaidBoss, RAID_COUNTERS } from '../../../src/game/raid/arena/raid-boss.ts';
import { RAID_LIGHTNING } from '../../../src/content/raid/arena/boss-lightning.ts';
import { wagonCenter } from '../../../src/game/raid/arena/wagon.ts';
import { WAGON_BODY } from '../../../src/game/structures/wagon.ts';
import { raidCameraPose } from '../../../src/game/raid/movement/raid-sight.ts';
import { RAID_HZ, RAID_LOCOMOTION, RAID_ROAD_WIDTH } from '../../../src/game/raid/raid-rules.ts';

/** The device settings as the look a scene is drawn with. */
const watchLook = (apply) =>
  observeGraphicsSettings(({ detail }) => apply({ ...detail, debug: '' }));

test('wagon breakup carries its final wheel orientation into settled debris and restores the same carriage for a retry', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const wagon = createRaidWagonVisual(scene, watchLook);
  const meshCount = scene.meshes.length;
  const anchor = scene.getTransformNodeByName('siege wagon');
  const bed = scene.getMeshByName('wagon bed');
  const load = scene.getMeshByName('wagon cargo crate');
  const wheels = scene.meshes.filter((m) => m.name === 'iron wheel');
  const ramp = scene.getMeshByName('wagon tail ramp');
  const banner = scene.getMeshByName('wagon red banner');
  const pieces = [bed, load, wagon.commander, ...wheels, ramp, banner];
  const transforms = () => pieces.map((p) => Array.from(p.computeWorldMatrix(true).m));
  const at = (p) => {
    p.computeWorldMatrix(true);
    return p.getAbsolutePosition().clone();
  };
  const center = { x: 1.3, z: 10 };
  wagon.draw(center, 90, 0);
  const intact = transforms();
  const liveWheel = at(wheels[2]),
    liveLoad = at(load),
    liveBed = at(bed);
  const liveAnchor = at(anchor);
  assert.equal(wheels.length, 4);
  assert.equal(ramp.isPickable, false);
  assert.equal(banner.isPickable, false);
  const guards = scene.meshes.filter((m) => m.name === 'wagon curved tail guard');
  assert.equal(guards.length, 2);
  const [wheel] = wheels;
  setRaidSurfaceMetals(scene, 'reflective');
  assert.match(wheel.material.albedoTexture.name, /wagon-weathered-iron\.webp$/);
  assert.equal(wheel.material.reflectionTexture, null);
  assert.ok(wheel.material.roughness >= 0.86);
  assert.equal(guards[0].material, wheel.material);
  assert.equal(scene.meshes.filter((m) => m.name === 'wagon wheel spikes').length, 4);
  assert.ok(new Set(guards[0].getVerticesData('uv')).size > 4);
  const tread = wheel.getVerticesData('position');
  const outerAngles = new Set();
  for (let i = 0; i < tread.length; i += 3) {
    const radius = Math.hypot(tread[i], tread[i + 2]);
    assert.ok(radius <= 0.77 + 1e-6);
    if (radius > 0.769) {
      const angle = Math.atan2(tread[i + 2], tread[i]);
      outerAngles.add((Math.round((angle * 8) / Math.PI) + 16) % 16);
    }
  }
  assert.equal(outerAngles.size, 16);
  wagon.draw(center, 91, 0);
  assert.notDeepEqual(transforms()[3], intact[3], 'wheels roll while the track moves');
  wagon.draw(center, 90, 0, 0);
  assert.deepEqual(transforms(), intact, 'first verdict frame preserves the live mesh poses');
  wagon.draw(center, 90, 0, 16.5);
  const falling = transforms();
  wagon.draw(center, 90, 0, 75);
  const settled = transforms();
  assert.notDeepEqual(settled, falling);
  assert.ok(at(bed).y < liveBed.y - 0.25);
  assert.ok(at(load).z < liveLoad.z - 1.5, 'cargo slides off the bed toward the camera');
  assert.ok(at(wheels[2]).x > liveWheel.x + 2, 'leading wheel rolls free of the chassis');
  assert.ok(at(wheels[2]).y < liveWheel.y && at(wheels[2]).y > 0);
  assert.ok(at(wagon.commander).y < 0.6);
  assert.deepEqual(at(anchor), liveAnchor, 'the wagon anchor remains fixed');
  wagon.draw(center, 90, 0, 160.75);
  assert.deepEqual(transforms(), settled);
  wagon.draw(center, 90, 0, 16.5);
  assert.deepEqual(transforms(), falling, 'sampling missed frames does not integrate extra motion');
  wagon.draw(center, 90, 0);
  assert.deepEqual(transforms(), intact, 'time verdicts and live play use the intact model');
  assert.equal(scene.meshes.length, meshCount);
});

test('the wagon, rider and wheels follow the tangent of the road path and freeze at the verdict', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const wagon = createRaidWagonVisual(scene, watchLook);
  const heading = scene.getTransformNodeByName('wagon heading');
  const chassis = scene.getTransformNodeByName('wagon chassis');
  const suspension = scene.getTransformNodeByName('wagon suspension');
  const wheels = scene.transformNodes.filter((node) => node.name === 'axle');
  for (const [tick, direction] of [
    [0, 0],
    [135.5, 1],
    [225, 0],
    [315.5, -1],
    [405, 0],
  ]) {
    const center = wagonCenter(tick);
    const dx = wagonCenter(tick + 0.01).x - wagonCenter(tick - 0.01).x;
    const dz = (0.02 * RAID_LOCOMOTION.roadMetresPerSecond) / RAID_HZ;
    const yaw = Math.atan2(dx, dz);
    wagon.draw(center, tick, 0);
    const forward = Vector3.TransformNormal(Vector3.Forward(), heading.computeWorldMatrix(true));
    assert.ok(Math.abs(Math.atan2(forward.x, forward.z) - yaw) < 1e-7);
    assert.equal(Math.sign(forward.x), direction);
    const commanderForward = Vector3.TransformNormal(
      Vector3.Forward(),
      wagon.commander.computeWorldMatrix(true),
    );
    const chassisForward = Vector3.TransformNormal(
      Vector3.Forward(),
      chassis.computeWorldMatrix(true),
    );
    assert.ok(Math.abs(commanderForward.x - chassisForward.x) < 1e-7);
    assert.equal(Math.sign(wheels[0].rotation.x - wheels[2].rotation.x), direction);
    wagon.draw(center, tick, 0, 0);
    assert.deepEqual(
      Vector3.TransformNormal(Vector3.Forward(), heading.computeWorldMatrix(true)).asArray(),
      forward.asArray(),
    );
  }
  wagon.draw(wagonCenter(5), 5, 0);
  const bump = suspension.position.y;
  assert.ok(bump > 0 && bump < 0.075);
  wagon.draw(wagonCenter(6), 6, 0);
  assert.notEqual(suspension.position.y, bump);
  wagon.draw(wagonCenter(5), 5, 0, 0);
  assert.equal(suspension.position.y, bump);
  wagon.draw(wagonCenter(5), 5, 0, undefined, true);
  assert.equal(suspension.position.y, 0);
  assert.deepEqual(suspension.rotation.asArray(), [0, 0, 0]);
});

test('the supplied witch doctor fragments form a two-sided rig that releases with each wave and rewinds', async (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const sun = new DirectionalLight('sun', new Vector3(0.55, -0.9, 0.32), scene);
  const shadows = createSunShadows(sun, raidSunShadowProfile());
  const wagon = createRaidWagonVisual(scene, watchLook, shadows);
  shadows.setEnabled(true);
  const source = await readFile(
    new URL(
      '../../../public/assets/raid/characters/base/models/base-witchdoctor.glb',
      import.meta.url,
    ),
  );
  const maskSource = await readFile(
    new URL('../../../public/assets/raid/arena/models/witchdoctor-mask.glb', import.meta.url),
  );
  await wagon.loadCommander(source, maskSource);
  assert.ok(!scene.getMeshByName('commander mask').isEnabled());
  const mask = scene.getMeshByName('commander carved mask');
  assert.equal(mask.parent.name, 'commander head');
  const parts = new Set(mask.getChildMeshes().filter((mesh) => mesh.getTotalVertices()));
  const casters = sun.getShadowGenerator().getShadowMap().renderList;
  assert.ok(!casters.includes(scene.getMeshByName('commander mask')));
  for (const mesh of [...parts, scene.getMeshByName('Shaman1 restored')]) {
    assert.ok(mesh.receiveShadows, `${mesh.name} receives shadows`);
    assert.ok(casters.includes(mesh), `${mesh.name} casts shadows`);
  }
  for (const name of [
    'Riveted brow strap',
    'Rear timber brace 1',
    'Rear timber brace 2',
    'Mask iron rivets',
  ]) {
    assert.ok(
      [...parts].some((mesh) => mesh.name === name && !mesh.isPickable),
      name,
    );
  }
  const paint = [...parts].find((mesh) => mesh.material.name === 'Red painted planks');
  assert.ok(paint.material.albedoTexture);
  assert.ok(new Set(paint.getVerticesData('uv')).size > 8);
  const plate = paint.getBoundingInfo().boundingBox;
  const plateSize = plate.maximum.subtract(plate.minimum);
  assert.ok(plateSize.y / plateSize.x > 1.1 && plateSize.y / plateSize.x < 1.21);
  assert.ok(plateSize.z > 0.13, 'the face wraps around the head at the outer planks');
  const world = mask.computeWorldMatrix(true);
  const hitsTimber = (x, y) => {
    const origin = Vector3.TransformCoordinates(new Vector3(x, y, -1), world);
    const direction = Vector3.TransformNormal(Vector3.Forward(), world).normalize();
    const ray = new Ray(origin, direction);
    return [...parts].some((mesh) => {
      const local = Ray.Transform(ray, mesh.computeWorldMatrix(true).clone().invert());
      return mesh.intersects(local).hit;
    });
  };
  for (const side of [-1, 1]) {
    assert.ok(hitsTimber(side * 0.278, 0.11), 'the painted eyes sit on solid timber');
    assert.ok(hitsTimber(side * 0.53, 0.62), 'both wooden ear tips rise above the brow');
  }
  assert.ok(!hitsTimber(0, 0.62), 'the panel dips between its ear tips');
  const crown = ['restored', 'reflected'].map((side) => scene.getMeshByName(`Object031 ${side}`));
  const timber = [...parts].filter((mesh) => mesh.parent === paint.parent);
  function checkCrownCoverage(center) {
    const sections = timber.map((mesh) => [mesh, mesh.computeWorldMatrix(true).clone().invert()]);
    for (const x of [center.x, -RAID_ROAD_WIDTH / 2, RAID_ROAD_WIDTH / 2]) {
      const { eye } = raidCameraPose({ x, z: center.z - WAGON_BODY.halfDepth });
      const from = new Vector3(eye.x, eye.y, eye.z);
      for (const mesh of crown) {
        const vertices = mesh.getVerticesData('position');
        const world = mesh.computeWorldMatrix(true);
        for (let i = 0; i < vertices.length; i += 3) {
          const point = Vector3.TransformCoordinates(Vector3.FromArray(vertices, i), world);
          const to = point.subtract(from);
          const ray = new Ray(from, to.normalizeToNew(), to.length());
          assert.ok(
            sections.some(([mesh, inverse]) => mesh.intersects(Ray.Transform(ray, inverse)).hit),
            `the mask covers the head from road X=${x}`,
          );
        }
      }
    }
  }
  wagon.draw(wagonCenter(0), 0, 0, undefined, true);
  checkCrownCoverage(wagonCenter(0));
  const torso = scene.getMeshByName('Shaman1 restored');
  assert.ok(torso.getTotalVertices() > 0);
  const torsoBounds = torso.getBoundingInfo().boundingBox;
  const torsoSize = torsoBounds.maximum.subtract(torsoBounds.minimum);
  assert.ok(scene.getTransformNodeByName('commander body').scaling.y < 0.8);
  assert.ok(plateSize.x > torsoSize.x);
  assert.ok(plateSize.y > torsoSize.y * 0.8);
  for (const name of ['Object029', 'Object030', 'Object031']) {
    const original = scene.getMeshByName(name + ' restored');
    const mirrored = scene.getMeshByName(name + ' reflected');
    const first = original.getBoundingInfo().boundingBox;
    const second = mirrored.getBoundingInfo().boundingBox;
    assert.ok(Math.abs(first.maximum.x + second.minimum.x) < 1e-6);
    assert.equal(original.getTotalVertices(), mirrored.getTotalVertices());
  }
  const arm = scene.getMeshByName('Object029 restored');
  const armBounds = arm.getBoundingInfo().boundingBox;
  assert.ok(armBounds.maximum.x - armBounds.minimum.x > 0.94);
  const leg = scene.getMeshByName('Object030 restored');
  const legBounds = leg.getBoundingInfo().boundingBox;
  assert.ok(legBounds.maximum.y - legBounds.minimum.y < 0.88);
  assert.ok(Math.abs(legBounds.minimum.y + leg.position.y) < 1e-6, 'soles stay on the deck');
  const depths = (bottom, top) => {
    const vertices = leg.getVerticesData('position');
    const sample = [];
    for (let i = 0; i < vertices.length; i += 3) {
      const y = vertices[i + 1] + leg.position.y;
      if (y >= bottom && y <= top) sample.push(vertices[i + 2]);
    }
    return sample.reduce((sum, z) => sum + z, 0) / sample.length;
  };
  assert.ok(depths(0.32, 0.46) < depths(0.09, 0.15) - 0.15, 'knees bend forward');
  const staff = scene.getTransformNodeByName('commander staff');
  const shaft = scene.getMeshByName('commander staff shaft');
  const core = scene.getMeshByName('commander staff band');
  const shaftBounds = shaft.getBoundingInfo().boundingBox;
  assert.ok(shaftBounds.maximum.y - shaftBounds.minimum.y > 2.6);
  const armVertices = arm.getVerticesData('position');
  function checkGripAndClearance() {
    const grip = staff.computeWorldMatrix(true).getTranslation();
    const armSpace = arm.computeWorldMatrix(true);
    const gripInArm = Vector3.TransformCoordinates(grip, armSpace.clone().invert());
    let gap = Infinity;
    for (let i = 0; i < armVertices.length; i += 3) {
      gap = Math.min(gap, Vector3.Distance(Vector3.FromArray(armVertices, i), gripInArm));
    }
    assert.ok(gap < 0.05, 'staff grip stays at the casting palm');
    const bottom = Vector3.TransformCoordinates(
      new Vector3(0, shaftBounds.minimum.y, 0),
      shaft.computeWorldMatrix(true),
    );
    assert.ok(bottom.y > wagon.commander.getAbsolutePosition().y, 'staff clears the deck');
  }
  checkGripAndClearance();
  const fabric = scene.getMeshByName('commander staff cloth');
  const banner = scene.getMeshByName('wagon red banner');
  assert.match(banner.material.diffuseTexture.name, /wagon-banner\.webp$/);
  const slack = [...fabric.getVerticesData('position')];
  const drape = [...banner.getVerticesData('position')];
  const hips = scene.getTransformNodeByName('commander hips');
  const idle = hips.position.y;
  assert.ok(hips.rotation.x < -0.25);
  const rest = hips.rotation.asArray();
  wagon.drawCommander(17, null);
  assert.notDeepEqual(hips.rotation.asArray(), rest);
  assert.deepEqual([...fabric.getVerticesData('position')].slice(0, 6), slack.slice(0, 6));
  assert.notDeepEqual([...fabric.getVerticesData('position')], slack);
  assert.notDeepEqual([...banner.getVerticesData('position')], drape);
  wagon.drawCommander(17, null, { reducedMotion: true });
  assert.deepEqual(hips.rotation.asArray(), rest);
  assert.deepEqual([...fabric.getVerticesData('position')], slack);
  assert.deepEqual([...banner.getVerticesData('position')], drape);
  wagon.drawCommander(17, null, { reducedMotion: true, hitAge: 0 });
  assert.ok(hips.rotation.x > rest[0]);
  const targets = [{ slot: 0, x: 0, z: 0, respawn: 0 }];
  const { attackIntervalTicks, firstWarningTick, gateFollowupDelayTicks } = RAID_LIGHTNING;
  const releaseHeights = [];
  for (const [turn, kind, delay] of [
    [0, 'low', 0],
    [5, 'pillar', gateFollowupDelayTicks],
  ]) {
    const boss = new RaidBoss();
    const start = firstWarningTick + turn * attackIntervalTicks;
    const { windup } = RAID_COUNTERS[kind];
    const sample = (tick) => {
      boss.step(
        tick,
        targets,
        () => 0,
        () => {},
      );
      const center = wagonCenter(tick);
      wagon.draw(center, tick, 0);
      wagon.drawCommander(tick, boss.counter);
      checkGripAndClearance();
      checkCrownCoverage(center);
      core.computeWorldMatrix(true);
      return {
        core: core.getAbsolutePosition().asArray(),
        color: core.material.emissiveColor.asArray(),
      };
    };
    const ready = sample(start);
    const charged = sample(start + windup - 5);
    assert.notDeepEqual(charged.core, ready.core);
    const released = sample(start + windup);
    assert.ok(
      boss.counter.cells.some((c) => c.phase === 'impact' && c.ticks === boss.counter.activeTicks),
    );
    assert.ok(Math.hypot(...released.color) > Math.hypot(...charged.color));
    assert.ok(hips.position.y < idle);
    releaseHeights.push(released.core[1]);
    if (delay) {
      const next = sample(start + delay + windup);
      assert.ok(
        boss.counter.cells.some(
          (c) => c.green === false && c.phase === 'impact' && c.ticks === boss.counter.activeTicks,
        ),
      );
      assert.ok(released.color[0] > released.color[2], 'yellow-green first wave');
      assert.ok(next.color[2] > next.color[0], 'blue follow-up with its own release');
    }
    assert.deepEqual(sample(start + windup), released);
  }
  assert.ok(
    releaseHeights[1] > releaseHeights[0],
    'a pillar thrust raises the staff above a low strike',
  );
});
