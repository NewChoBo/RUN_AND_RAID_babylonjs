import assert from 'node:assert/strict';
import test from 'node:test';
import { NullEngine, Scene, StandardMaterial } from '@babylonjs/core';
import { createRaidWagonVisual } from '../../src/platform/babylon/raid/arena/raid-wagon-visual.ts';

test('wagon breakup carries its final wheel orientation into settled debris and restores the same carriage for a retry', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const wagon = createRaidWagonVisual(scene, new StandardMaterial('red', scene));
  wagon.addCommanderTarget();
  const meshCount = scene.meshes.length;
  const hull = scene.getMeshByName('wagon hit volume');
  const bed = scene.getMeshByName('wagon bed');
  const load = scene.getMeshByName('armored crown');
  const wheels = scene.meshes.filter((m) => m.name === 'iron wheel');
  const pieces = [bed, load, wagon.commander, ...wheels];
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
  const liveHull = at(hull);
  assert.equal(wheels.length, 4);
  assert.equal(wagon.body.meshes.length, 2);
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
  assert.ok(at(load).z < liveLoad.z - 1.5, 'loose roof slides off the bed toward the camera');
  assert.ok(at(wheels[2]).x > liveWheel.x + 2, 'leading wheel rolls free of the chassis');
  assert.ok(at(wheels[2]).y < liveWheel.y && at(wheels[2]).y > 0);
  assert.ok(at(wagon.commander).y < 0.6);
  assert.deepEqual(at(hull), liveHull, 'the simulation target and wagon anchor remain fixed');
  wagon.draw(center, 90, 0, 160.75);
  assert.deepEqual(transforms(), settled);
  wagon.draw(center, 90, 0, 16.5);
  assert.deepEqual(transforms(), falling, 'sampling missed frames does not integrate extra motion');
  wagon.draw(center, 90, 0);
  assert.deepEqual(transforms(), intact, 'time verdicts and live play use the intact model');
  assert.equal(scene.meshes.length, meshCount);
});
