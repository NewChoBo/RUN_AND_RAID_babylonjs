import { frozeTuning } from '../../../src/game/heroes/froze/tuning.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { Color3, Mesh, NullEngine, Scene, Vector3, VertexBuffer } from '@babylonjs/core';
import { combatantHeight } from '../../../src/game/combat/combatant-height.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { pawnConditions } from '../../../src/game/combat/pawn-feedback.ts';
import { createStatusEffects } from '../../../src/platform/browser/babylon/effects/status-effects.ts';
import { createFrostBladeOrbit } from '../../../src/platform/browser/babylon/effects/heroes/froze/frost-blades.ts';

function field(t) {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const render = createStatusEffects(scene);
  const positions = [
    { x: -2, z: 1 },
    { x: 2, z: 3 },
    { x: -2, z: 3 },
    { x: 2, z: 1 },
  ];
  const barHeight = (slot) => 1.8 + slot / 4;
  return {
    scene,
    positions,
    barHeight,
    draw(view, sub = 0, team = 0, still = false) {
      render(view, positions, sub, team, barHeight, still);
    },
    visible(kind) {
      return scene.meshes.filter((m) => m.isEnabled() && m.name === 'runner ' + kind);
    },
  };
}

function groundColors(mesh) {
  const rgba = mesh.getVerticesData(VertexBuffer.ColorKind);
  const colors = new Set();
  for (let i = 0; i < rgba.length; i += 4) colors.add(Color3.FromArray(rgba, i).toHexString());
  return colors;
}

test('Froze stuns both rivals before the delayed slow becomes visible, then clears the ankle effects', (t) => {
  const { scene, positions, barHeight, draw, visible } = field(t);
  const match = new RaidMatch(['froze', 'jade', 'hammer', 'longshot']);
  for (const runner of match.combatants) Object.assign(runner, { basic: 9999, x: 0, z: 0 });
  draw(match);
  assert.equal(scene.meshes.length, 0);
  match.combatants[0].rage = 100;
  assert.ok(match.cast(0, 3));
  // Frozen Ground gathers for 21 ticks and strikes on the tick its windup ends.
  for (let i = 1; i < frozeTuning.r.windupFrames; i++) match.step();
  match.step();
  draw(match);
  const stars = visible('stun');
  assert.equal(stars.length, 2);
  assert.equal(stars[0].geometry, stars[1].geometry);
  assert.equal(stars[0].material, stars[1].material);
  assert.ok(stars.every((m) => !m.isPickable));
  const glows = visible('status glow');
  assert.equal(glows.length, 2);
  assert.equal(glows[0].material, glows[1].material);
  assert.ok(groundColors(glows[0]).has('#FFC457'));
  assert.ok(glows.every((m) => !m.isPickable));
  assert.deepEqual(glows[0].position.asArray(), [positions[2].x, 0.024, positions[2].z]);
  const firstDiameter = glows[0].scaling.x;
  for (const [index, star] of stars.entries()) {
    const box = star.getBoundingInfo().boundingBox;
    assert.ok(star.position.y + box.minimum.y > barHeight(index + 2) + 0.11);
  }
  assert.equal(visible('slow').length, 0);
  const angle = stars[0].rotation.y;
  draw(match, 0.5);
  assert.notEqual(stars[0].rotation.y, angle);
  assert.ok(glows[0].scaling.x > firstDiameter);
  for (let tick = 0; tick < 12; tick++) match.step();
  draw(match);
  assert.equal(visible('stun')[0], stars[0]);
  assert.ok(Math.abs(stars[0].rotation.y - angle) >= Math.PI - 1e-8);
  draw(match, 0.25, 0, true);
  const stillStun = stars[0].rotation.y;
  const stillGlow = glows[0].scaling.x;
  match.step();
  draw(match, 0.75, 0, true);
  assert.equal(visible('stun')[0].rotation.y, stillStun);
  assert.equal(glows[0].scaling.x, stillGlow);
  while (match.combatants[2].stunned) match.step();
  draw(match);
  assert.equal(visible('stun').length, 0);
  assert.equal(visible('slow').length, 2);
  draw(match, 0.25, 0, true);
  const still = visible('slow')[0].rotation.y;
  match.step();
  draw(match, 0.75, 0, true);
  assert.equal(visible('slow')[0].rotation.y, still);
  while (match.combatants[2].slowed) match.step();
  draw(match);
  assert.equal(visible('slow').length, 0);
  assert.equal(visible('frostbite').length, 2);
  assert.equal(visible('status glow')[0], glows[0]);
  assert.deepEqual(groundColors(glows[0]), new Set(['#94F4FF']));
  const expires = match.combatants[0].heroView.frostbiteUntil.get(2);
  while (match.tick < expires) match.step();
  draw(match);
  assert.equal(scene.meshes.filter((m) => m.isEnabled()).length, 0);
});

test('Froze counter blades are narrow and orbit close to the runner with their hilts inward', (t) => {
  const { scene } = field(t);
  const ring = createFrostBladeOrbit(scene);
  const swords = ring.getChildMeshes().filter((mesh) => mesh.name === 'Froze orbiting ice blade');
  assert.equal(swords.length, 5);
  for (const sword of swords) {
    const { minimum, maximum } = sword.getBoundingInfo().boundingBox;
    assert.ok((maximum.x - minimum.x) * sword.scaling.x < 0.3);
    assert.ok((maximum.y - minimum.y) * sword.scaling.y < 0.1);
  }
  ring.position.set(-2.5, 1.02, -7);
  for (const phase of [0, Math.PI / 7, -Math.PI / 2]) {
    ring.rotation.y = phase;
    ring.computeWorldMatrix(true);
    for (const sword of swords) {
      const coordinates = sword.getVerticesData(VertexBuffer.PositionKind);
      const endpoints = { tip: -Infinity, hilt: Infinity };
      for (let i = 2; i < coordinates.length; i += 3) {
        endpoints.tip = Math.max(endpoints.tip, coordinates[i]);
        endpoints.hilt = Math.min(endpoints.hilt, coordinates[i]);
      }
      const world = sword.computeWorldMatrix(true);
      const distance = (localZ) => {
        const point = Vector3.TransformCoordinates(new Vector3(0, 0, localZ), world);
        return Math.hypot(point.x - ring.position.x, point.z - ring.position.z);
      };
      assert.ok(distance(endpoints.hilt) < distance(0));
      assert.ok(distance(endpoints.tip) > distance(0) && distance(endpoints.tip) < 2.4);
    }
  }
});

test('the lance shows both slow and frostbite colors, then keeps the mark after slow expires', (t) => {
  const { draw, visible, positions } = field(t);
  const match = new RaidMatch(['froze', 'jade', 'hammer', 'longshot']);
  for (const [slot, runner] of match.combatants.entries())
    Object.assign(runner, positions[slot], { basic: 9999 });
  assert.ok(match.cast(0, 0, 2));
  draw(match);
  assert.equal(visible('frostbite').length, 0);
  while (!match.healthChanges.some((hit) => hit.target === 2) && match.tick < 25) match.step();
  draw(match);
  assert.equal(visible('frostbite').length, 1);
  assert.equal(visible('slow').length, 1);
  const glow = visible('status glow')[0];
  assert.deepEqual(groundColors(glow), new Set(['#94F4FF', '#86BAFF']));
  assert.equal(pawnConditions(match, match.combatants[2]).frostbite, 120);
  const mark = visible('frostbite')[0];
  assert.equal(mark.billboardMode, Mesh.BILLBOARDMODE_ALL);
  while (match.combatants[2].slowed) match.step();
  draw(match);
  assert.equal(visible('frostbite')[0], mark);
  assert.equal(visible('slow').length, 0);
  assert.equal(visible('status glow')[0], glow);
  assert.deepEqual(groundColors(glow), new Set(['#94F4FF']));
  assert.equal(pawnConditions(match, match.combatants[2]).frostbite, 90);
  const expires = match.combatants[0].heroView.frostbiteUntil.get(2);
  while (match.tick < expires) match.step();
  draw(match);
  assert.equal(visible('frostbite').length, 0);
  assert.equal(pawnConditions(match, match.combatants[2]).frostbite, 0);
});

test('status cues follow the player in the air, coexist and vanish on concealment, death, result or reset', (t) => {
  const { scene, positions, barHeight, draw, visible } = field(t);
  const match = new RaidMatch(['freesia', 'jade', 'hammer', 'longshot']);
  assert.ok(match.cast(0, 2));
  const runner = match.combatants[0];
  Object.assign(runner, {
    jumping: 10,
    silenced: 10,
    blindUntil: 12,
    taunt: { from: 2, until: 6 },
    hasteTicks: 10,
  });
  draw(match, 0.5);
  const glyphs = ['silence', 'taunt', 'blind'].map((kind) => visible(kind)[0]);
  assert.ok(glyphs.every((m) => m.billboardMode === Mesh.BILLBOARDMODE_ALL));
  assert.ok(
    glyphs[0].position.x < glyphs[1].position.x && glyphs[1].position.x < glyphs[2].position.x,
  );
  const height = combatantHeight(runner, 0.5);
  assert.deepEqual(glyphs[1].position.asArray(), [
    positions[0].x,
    height + barHeight(0) + 0.32,
    positions[0].z,
  ]);
  assert.equal(visible('haste')[0].position.y, height + 0.29);
  const glow = visible('status glow')[0];
  assert.ok(height > glow.position.y);
  positions[0].x += 0.5;
  runner.stunned = 6;
  draw(match, 0.5);
  assert.equal(visible('status glow')[0], glow);
  assert.equal(glow.position.x, positions[0].x);
  const star = visible('stun')[0];
  assert.equal(star.position.x, positions[0].x);
  assert.equal(star.position.z, positions[0].z);
  const crown = star.getBoundingInfo().boundingBox;
  assert.ok(star.position.y + crown.minimum.y > height + barHeight(0) + 0.11);
  for (const glyph of glyphs) {
    const bottom = glyph.position.y + glyph.getBoundingInfo().boundingBox.minimum.y;
    assert.ok(bottom > star.position.y + crown.maximum.y);
  }
  const total = scene.meshes.length;
  draw(match, 0.5, 1);
  assert.ok(scene.meshes.every((m) => !m.isEnabled()));
  draw(match, 0.5);
  assert.equal(visible('taunt')[0], glyphs[1]);
  assert.equal(scene.meshes.length, total);
  const expired = { tick: 12, combatants: match.combatants, result: null };
  draw(expired);
  assert.equal(visible('blind').length + visible('taunt').length, 0);
  assert.equal(visible('silence').length, 1);
  assert.equal(pawnConditions(expired, runner).blind, 0);
  assert.equal(pawnConditions(expired, runner).taunt, 0);
  runner.respawn = 3;
  draw(match);
  assert.ok(scene.meshes.every((m) => !m.isEnabled()));
  runner.respawn = 0;
  draw(match);
  draw({ tick: match.tick, combatants: match.combatants, result: { reason: 'time', winner: 0 } });
  assert.ok(scene.meshes.every((m) => !m.isEnabled()));
  draw(new RaidMatch());
  assert.ok(scene.meshes.every((m) => !m.isEnabled()));
  assert.equal(scene.meshes.length, total);
});
