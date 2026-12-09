import assert from 'node:assert/strict';
import test from 'node:test';
import { FreeCamera, Mesh, NullEngine, Scene, Vector3, VertexBuffer } from '@babylonjs/core';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { raidRunnerHeight } from '../../../src/game/raid/movement/runner-motion.ts';
import { wagonCenter } from '../../../src/game/raid/arena/wagon.ts';
import { WAGON_BODY } from '../../../src/game/structures/wagon.ts';
import { RaidRound } from '../../../src/game/raid/session/raid-round.ts';
import { createRaidTeamPings } from '../../../src/platform/browser/babylon/raid/arena/raid-team-pings.ts';

function setup(t) {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const render = createRaidTeamPings(scene);
  const mesh = scene.getMeshByName('team ping ground arrow');
  assert.ok(mesh);
  return { render, mesh, marker: scene.getMeshByName('team attack request') };
}

test('the focus pointer follows its marked enemy above the health bar, changes targets and clears with the call', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const camera = new FreeCamera('chase', new Vector3(0, 3, -8), scene);
  scene.activeCamera = camera;
  camera.getViewMatrix(true);
  const render = createRaidTeamPings(scene);
  const marker = scene.getMeshByName('team attack request');
  const arrow = scene.getMeshByName('team ping ground arrow');
  const match = new RaidMatch(['hammer', 'rildin', 'magnus', 'kali']);
  const [, , giant, assassin] = match.combatants;
  const positions = match.combatants.map(({ x, z }) => ({ x, z }));
  const barHeight = (slot) => (slot === giant.slot ? 3.2 : 2);
  function draw(view = match, slot = 0) {
    render(view, positions, 0.5, slot, barHeight, wagonCenter(view.tick + 0.5), 5.85);
  }
  assert.equal(marker.isEnabled(), false);
  assert.equal(marker.isPickable, false);
  assert.equal(marker.billboardMode, Mesh.BILLBOARDMODE_ALL);
  assert.ok(match.callTarget(1, 'enemy1'));
  draw();
  assert.ok(marker.isEnabled());
  const restingHeight = marker.position.y;
  assert.ok(restingHeight > barHeight(giant.slot));
  const nearSize = marker.scaling.x;
  positions[giant.slot] = { x: 3, z: 24 };
  giant.jumping = 8;
  draw();
  assert.deepEqual(marker.position.asArray(), [
    3,
    restingHeight + raidRunnerHeight(giant, 0.5),
    24,
  ]);
  assert.equal(marker.scaling.x, nearSize);
  draw(match, assassin.slot);
  assert.equal(marker.isEnabled(), false);
  assert.ok(match.callTarget(1, 'enemy2'));
  draw();
  assert.equal(marker.position.x, positions[assassin.slot].x);
  assert.ok(marker.position.y < restingHeight);
  assassin.heroView.concealedUntil = match.tick + 10;
  draw();
  assert.equal(marker.isEnabled(), false);
  assert.equal(arrow.isEnabled(), false);
  assassin.heroView.concealedUntil = match.tick;
  draw();
  assert.ok(marker.isEnabled());
  assert.equal(arrow.isEnabled(), false);
  assassin.respawn = 30;
  draw();
  assert.equal(marker.isEnabled(), false);
  assert.ok(match.callTarget(0, 'wagon'));
  draw();
  const carriage = wagonCenter(match.tick + 0.5);
  assert.deepEqual(marker.position.asArray(), [carriage.x, 5.85, carriage.z]);
  assert.equal(arrow.isEnabled(), false);
  assert.ok(marker.isEnabled());
  draw({ calls: match.calls, combatants: match.combatants, tick: match.calls[0].until });
  assert.equal(marker.isEnabled(), false);
  assert.ok(match.callTarget(1, 'retreat'));
  draw();
  assert.equal(marker.isEnabled(), false);
  assert.ok(arrow.isEnabled());
});

function arrowVertices(mesh) {
  assert.ok(mesh.isEnabled());
  const world = mesh.computeWorldMatrix(true);
  const vertices = mesh.getVerticesData(VertexBuffer.PositionKind);
  const points = [];
  for (let i = 0; i < vertices.length; i += 3)
    points.push(Vector3.TransformCoordinates(Vector3.FromArray(vertices, i), world));
  return points;
}

// Measure the visible geometry in metres along and across the requested direction.
function arrowTip(mesh, origin, target) {
  const dx = target.x - origin.x;
  const dz = target.z - origin.z;
  const length = Math.hypot(dx, dz);
  const points = arrowVertices(mesh).map((point) => {
    const x = point.x - origin.x;
    const z = point.z - origin.z;
    return { along: (x * dx + z * dz) / length, across: (x * dz - z * dx) / length };
  });
  const tip = Math.max(...points.map((point) => point.along));
  assert.ok(tip > 0);
  assert.ok(points.every((point) => point.along >= -1e-5));
  assert.ok(points.some((point) => point.across < -1e-5));
  assert.ok(points.some((point) => point.across > 1e-5));
  assert.ok(points.filter((p) => p.along > tip - 1e-5).every((p) => Math.abs(p.across) < 1e-5));
  return tip;
}

test('both movement arrows stay in the centre lane as the viewer, sender and wagon change lanes', (t) => {
  const { render, mesh } = setup(t);
  const match = new RaidMatch(['hammer', 'rildin', 'magnus', 'kali']);
  const positions = match.combatants.map(({ x, z }) => ({ x, z }));
  assert.equal(mesh.isEnabled(), false);
  assert.equal(mesh.isPickable, false);
  for (const movement of ['advance', 'retreat']) {
    assert.ok(match.callTarget(1, movement));
    let fixed;
    for (const side of [-1, 1]) {
      positions[0] = { x: side * 6.5, z: side * 8 };
      positions[1] = { x: -side * 3, z: side * 2 };
      render(match, positions, 0, 0, () => 2, { x: -side * 1.8, z: 11 }, 5.85);
      const points = arrowVertices(mesh);
      if (fixed) assert.deepEqual(points, fixed);
      fixed = points;
      const xs = points.map((p) => p.x),
        zs = points.map((p) => p.z);
      assert.ok(Math.abs(Math.max(...xs) + Math.min(...xs)) < 1e-5);
      assert.ok(Math.max(...zs) < wagonCenter(0).z - WAGON_BODY.halfDepth);
      arrowTip(mesh, mesh.position, {
        x: 0,
        z: mesh.position.z + (movement === 'advance' ? 1 : -1),
      });
    }
    // Falling while a teammate's call is active keeps the road marker visible.
    match.combatants[0].respawn = 60;
    render(match, positions, 0, 0, () => 2, wagonCenter(match.tick), 5.85);
    assert.deepEqual(arrowVertices(mesh), fixed);
    match.combatants[0].respawn = 0;
  }
});

test('each team sees its own replayed call and a fresh round clears a previously visible arrow', (t) => {
  const { render, mesh, marker } = setup(t);
  const seats = ['hammer', 'jade', 'rend', 'rime'].map((hero, index) => ({
    actor: index + 1,
    hero,
  }));
  const host = new RaidRound(seats);
  const guest = new RaidRound(seats);
  assert.ok(host.enqueue(1, { seq: 1, action: 'call', payload: 'retreat' }));
  assert.ok(host.enqueue(2, { seq: 1, action: 'call', payload: 'enemy1' }));
  assert.ok(guest.replay(host.advance(1)));
  function draw(round, actor) {
    const { match } = round;
    render(match, match.combatants, 0, round.slot(actor), () => 2, wagonCenter(match.tick), 5.85);
  }
  // Both peers accepted the same calls. Only the appropriate visual reaches each allied viewer.
  assert.deepEqual(guest.match.calls, host.match.calls);
  draw(guest, 3);
  assert.ok(mesh.isEnabled());
  assert.equal(marker.isEnabled(), false);
  draw(guest, 4);
  assert.equal(mesh.isEnabled(), false);
  assert.ok(marker.isEnabled());
  const rival = guest.match.combatants[guest.slot(1)];
  assert.equal(marker.position.x, rival.x);
  assert.equal(marker.position.z, rival.z);
  draw(new RaidRound(seats), 4);
  assert.equal(mesh.isEnabled() || marker.isEnabled(), false);
});
