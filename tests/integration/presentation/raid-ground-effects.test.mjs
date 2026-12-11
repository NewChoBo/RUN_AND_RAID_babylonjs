import { frozeTuning } from '../../../src/game/heroes/froze/tuning.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { arrowRain } from '../../../src/game/heroes/longshot/tuning.ts';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { abyssFx } from '#content/combat/hero-fx/abyss.ts';
import { burstLeadTicks } from '#content/combat/hero-fx/types.ts';
import { contactLight } from '#presentation/combat/effects/burst-light.ts';
import {
  Constants,
  Material,
  MeshBuilder,
  NullEngine,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import { combatantHeight } from '../../../src/game/combat/combatant-height.ts';
import {
  RaidMatch,
  raidGroundPointAfter,
  raidRespawnTicks,
  raidRoadTravel,
} from '../../../src/game/raid/raid-match.ts';
import { createRaidCounterVisual } from '../../../src/platform/browser/babylon/raid/arena/raid-counter-visual.ts';
import {
  RaidBoss,
  RAID_COUNTERS,
  RAID_ELECTRIC_GRID,
  raidElectricRowStepTicks,
} from '../../../src/game/raid/arena/raid-boss.ts';
import { RAID_LIGHTNING } from '../../../src/content/raid/arena/boss-lightning.ts';
import { RAID_LEAP_TICKS, RAID_RUN_LIMIT_X } from '../../../src/game/raid/raid-rules.ts';
import { createCombatEffects } from '../../../src/platform/browser/babylon/effects/combat-effects.ts';
import { HeroPractice } from '../../../src/game/session/hero-practice.ts';
import { hofTurretView } from '#game/heroes/hof/hof-turret-view.ts';
import { createArrowRain } from '../../../src/platform/browser/babylon/effects/arrow-rain.ts';
import { activeSlow } from '#game/combat/crowd-control.ts';
import { statEffectTotals } from '#game/combat/stat-effects.ts';
import { pawnConditions } from '#game/combat/pawn-feedback.ts';
import { healthMeter } from '#presentation/combat/hud/health-display.ts';
import { createCombatProtection } from '../../../src/platform/browser/babylon/effects/barrier.ts';
import { sampleCombatDecoy } from '#presentation/combat/effects/status/decoy.ts';
import { raidRunnerBody } from '#presentation/raid/raid-runner-presentation.ts';
import { bodyOpacity } from '@run-and-raid/engine-driver-babylon/body-opacity.ts';
import { combatAccentDraws } from '#presentation/combat/effects/combat-accent-draws.ts';
import { ringBrushRoughness } from '#presentation/combat/effects/area/area-impact-rim.ts';

/** The accents every renderer draws over its own effects. */
function accents(match, { groundPointAfter, reducedMotion = false } = {}) {
  return combatAccentDraws({
    view: match,
    subtick: 0,
    positions: match.combatants.map(({ x, z }) => ({ x, z })),
    height: () => 0,
    camera: { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } },
    reducedMotion,
    groundPointAfter,
  });
}

/** The brushed area rims every renderer draws: centre, outer edge, colour and opacity. */
function areaRims(match, groundPointAfter) {
  const round = (value) => Math.round(value * 1000) / 1000;
  return accents(match, { groundPointAfter })
    .filter((draw) => draw.kind === 'ring' && draw.ink.roughness === ringBrushRoughness)
    .map(({ center, radius, thickness, ink }) => ({
      x: center.x,
      z: center.z,
      radius: round(radius + thickness / 2),
      color: ink.color.toUpperCase(),
      opacity: ink.opacity,
    }));
}

/** The tapered crack lines of a ground pulse. */
const crackLines = (draws) =>
  draws.filter((draw) => draw.kind === 'polyline' && draw.offsets && draw.closed === false);
/** The dome of light over a blast. */
const domeOf = (draws) => draws.find((draw) => draw.kind === 'shape' && draw.shape === 'dome');
/** The nearest and farthest a set of lines reaches from a centre. */
function reachFrom(lines, center) {
  const distances = lines.flatMap(({ points }) =>
    points.map(({ x, z }) => Math.hypot(x - center.x, z - center.z)),
  );
  return { near: Math.min(...distances), far: Math.max(...distances) };
}

/** Armor and resistance the webs have taken off, which are always the same. */
function webBreak(match, victim) {
  const { armor, magicResistance } = statEffectTotals(victim, match.tick);
  assert.equal(armor, magicResistance);
  return 0 - armor || 0;
}

const createRaidEffects = (scene, hasBladeTrail) =>
  createCombatEffects(scene, { ...raidEffectSpace, hasBladeTrail });

test('Flare Q draws one fire burst on contact within the actual splash rim and none on a miss', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createCombatEffects(scene);
  const flames = () => scene.meshes.filter((m) => m.isEnabled() && m.name === 'area impact flame');
  for (const hit of [true, false]) {
    const { match } = new HeroPractice('flare');
    const [caster, ally, target, other] = match.combatants;
    for (const runner of match.combatants) runner.basic = 999;
    Object.assign(caster, { x: 0, z: -10 });
    Object.assign(ally, { x: -7, z: -15 });
    Object.assign(target, { x: hit ? 0 : 6, z: -1 });
    Object.assign(other, { x: 6, z: -14 });
    assert.ok(match.cast(0, 0, { dx: 0, dz: 1 }));
    const cue = match.actions.at(-1);
    while (match.tick <= cue.releaseTick) match.step();
    assert.equal(match.projectiles[0].attack.flight.reach, 20);
    draw(match, 0);
    assert.equal(flames().length, 0);
    while (match.tick < 40 && !match.areaImpacts.length) match.step();
    draw(match, 0);
    assert.equal(flames().length, hit ? 5 : 0);
    if (!hit) continue;
    const [contact] = match.areaImpacts;
    assert.equal(contact.radius, 1.5);
    assert.equal(areaRims(match)[0].radius, 1.5);
    assert.ok(
      flames().every(
        (mesh) =>
          Math.hypot(mesh.position.x - contact.x, mesh.position.z - contact.z) < contact.radius,
      ),
    );
    while (match.tick < contact.tick + 13) match.step();
    draw(match, 0);
    assert.equal(flames().length, 0);
  }
});

test('Freesia W blinds basic-hit skills at contact, including an already released Vallet round', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  for (const hero of ['rildin', 'vallet', 'flare']) {
    const match = new RaidMatch(['freesia', 'jade', hero, 'hammer']);
    const [caster, ally, attacker, other] = match.combatants;
    for (const runner of match.combatants) runner.basic = 999;
    // Chain Slash reaches 2.5 m, Flame Burst 3 m.
    const attackerZ = hero === 'vallet' ? -12 : hero === 'rildin' ? -7 : -8;
    Object.assign(caster, { x: 0, z: -5 });
    Object.assign(ally, { x: -7, z: -12 });
    Object.assign(attacker, { x: 0, z: attackerZ });
    Object.assign(other, { x: 8, z: -16 });
    const skill = hero === 'flare' ? 1 : 0;
    const attack = () => match.cast(2, skill, hero === 'vallet' ? 0 : undefined);
    if (hero === 'vallet') {
      assert.ok(attack());
      while (match.tick < match.actions[0].releaseTick) match.step(3);
      assert.equal(match.homingShots.length, 1);
    }
    const blinded = match.tick;
    assert.ok(match.cast(0, 1, 2));
    draw(match, 0);
    assert.ok(!scene.getMeshByName('skill contact burst')?.isEnabled());
    match.step(3);
    assert.equal(attacker.blindUntil - match.tick, 75);
    draw(match, 0);
    const flash = scene.getMeshByName('skill contact burst');
    assert.ok(flash.isEnabled());
    assert.equal(flash.material.emissiveColor.toHexString(), '#FFC5E6');
    assert.ok(!scene.getMeshByName('magic hit')?.isEnabled());
    const before = caster.hp;
    if (hero !== 'vallet') assert.ok(attack());
    while (match.tick < blinded + 14) match.step(3);
    assert.equal(caster.hp < before, hero === 'flare');
    assert.equal(match.homingShots.length, 0);
    if (hero === 'flare') continue;
    while (match.tick < attacker.blindUntil) match.step(3);
    Object.assign(caster, { x: 0, z: -5 });
    Object.assign(attacker, { x: 0, z: attackerZ });
    attacker.cooldowns[skill] = 0;
    assert.ok(attack());
    const windup = (match.actions.at(-1).releaseTick ?? match.tick) - match.tick;
    for (let i = 0; i < windup + 14; i++) match.step(3);
    assert.ok(caster.hp < before, hero);
  }
});

test('Freesia E leaves a road-anchored double and hits only on its two-second expiry', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const match = new RaidMatch(['freesia', 'jade', 'flare', 'hammer']);
  const rate = match.tickRate;
  const [caster, , inside, outside] = match.combatants;
  for (const runner of match.combatants) runner.basic = 999;
  const origin = { x: 0.2, z: -2 };
  Object.assign(caster, { ...origin, hp: caster.hp - 15 });
  assert.ok(match.cast(0, 2));
  assert.equal(match.healthChanges.length, 0);
  const hpAtCast = caster.hp;
  caster.x = -5;
  caster.hp--;
  const expire = rate * 2;
  while (match.tick < expire) {
    const arrival = raidGroundPointAfter(origin, match.tick + 1, rate);
    Object.assign(inside, { x: origin.x + 1.4, z: arrival.z });
    Object.assign(outside, { x: origin.x + 1.6, z: arrival.z });
    if (match.tick === expire - 1) {
      const team = sampleCombatDecoy(caster, 0, match.tick, match.tick + 0.5, raidGroundPointAfter);
      const rival = sampleCombatDecoy(
        caster,
        1,
        match.tick,
        match.tick + 0.5,
        raidGroundPointAfter,
      );
      assert.ok(team.casterOpacity < 1);
      assert.ok(!rival.ally);
      assert.equal(team.hp, hpAtCast);
      assert.deepEqual(team.point, raidGroundPointAfter(origin, match.tick + 0.5, rate));
      assert.deepEqual(rival.point, team.point);
      assert.ok(!raidRunnerBody(caster, caster, match.tick, 0, 1));
      assert.equal(match.healthChanges.length, 0);
    }
    match.step(3);
  }
  assert.ok(raidRunnerBody(caster, caster, match.tick, 0, 1));
  assert.ok(!sampleCombatDecoy(caster, 0, expire, expire, raidGroundPointAfter));
  const impact = match.areaImpacts.find(({ skill }) => skill === 2);
  assert.equal(impact.tick, expire);
  assert.deepEqual({ x: impact.x, z: impact.z }, raidGroundPointAfter(origin, expire, rate));
  assert.deepEqual(
    match.healthChanges.filter(({ skill }) => skill === 2).map(({ target }) => target),
    [inside.slot],
  );
  draw(match, 0);
  const [rim] = areaRims(match, raidGroundPointAfter);
  assert.equal(rim.radius, 1.5);
  assert.equal(rim.color, '#FFC5BD');
});

test('Freesia E removes a knocked-out caster’s double without leaving a delayed attack', () => {
  const match = new RaidMatch(['freesia', 'jade', 'flare', 'hammer']);
  const [caster, , attacker] = match.combatants;
  for (const runner of match.combatants) runner.basic = 999;
  Object.assign(caster, { x: 0, z: -2, hp: 1 });
  Object.assign(attacker, { x: 0, z: -2 });
  assert.ok(match.cast(0, 2));
  assert.ok(match.cast(attacker.slot, 1));
  while (match.tick < 5) match.step(3);
  assert.ok(caster.respawn);
  assert.equal(caster.heroView.decoy, undefined);
  assert.equal(caster.heroView.concealedUntil, 0);
  while (match.tick < 90) match.step(3);
  assert.ok(!match.areaImpacts.some(({ slot, skill }) => slot === 0 && skill === 2));
});

test('a concealed Babylon body blends opaque and cutout materials, then restores their original modes', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const meshes = [Material.MATERIAL_OPAQUE, Material.MATERIAL_ALPHATEST].map((mode) => {
    const mesh = MeshBuilder.CreateBox('decoy caster', {}, scene);
    mesh.material = new StandardMaterial('skin', scene);
    mesh.material.transparencyMode = mode;
    return mesh;
  });
  const fade = bodyOpacity(meshes);
  fade(0.28);
  assert.ok(meshes.every((mesh) => mesh.material.needAlphaBlendingForMesh(mesh)));
  assert.equal(meshes[1].material.transparencyMode, Material.MATERIAL_ALPHATESTANDBLEND);
  fade(1);
  assert.deepEqual(
    meshes.map(({ material }) => material.transparencyMode),
    [Material.MATERIAL_OPAQUE, Material.MATERIAL_ALPHATEST],
  );
});

test('Abyss R pulls outer runners without damage until they enter the visible contact circle', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const match = new RaidMatch(['abyss', 'jade', 'flare', 'hammer']);
  const [caster, ally, core, outer] = match.combatants;
  for (const runner of match.combatants) runner.basic = 999;
  const outerX = RAID_RUN_LIMIT_X;
  const point = { x: outerX - 4.4, z: -2 };
  const allyX = point.x - 3;
  Object.assign(caster, { x: point.x, z: -8, rage: 100 });
  Object.assign(ally, { x: allyX, z: point.z });
  Object.assign(core, { x: point.x + 0.5, z: point.z });
  Object.assign(outer, { x: outerX, z: point.z, brake: 0.35, appliedBrake: 0.35 });
  const hits = [];
  assert.equal(match.previewSkill(0, 3, point).count, 1);
  assert.ok(match.cast(0, 3, point));
  const cue = match.actions.at(-1);
  draw(match, 0);
  const rim = scene.getMeshByName('vortex attraction rim');
  const contact = scene.getMeshByName('vortex contact rim');
  const orb = scene.getMeshByName('vortex contact orb');
  assert.ok(rim.isEnabled() && contact.isEnabled() && orb.isEnabled());
  assert.equal(rim.scaling.x, 5);
  assert.equal(contact.scaling.x, 3);

  const advance = (tick) => {
    while (match.tick < tick) {
      const center = raidGroundPointAfter(cue.to, match.tick + 1);
      core.z = ally.z = center.z;
      match.step(3);
      hits.push(...match.healthChanges.filter((hit) => hit.tick === match.tick && hit.skill === 3));
    }
  };
  advance(5);
  const beforePull = outer.x;
  advance(6);
  assert.ok(outer.x < beforePull && beforePull - outer.x <= 1.76);
  assert.equal(ally.x, allyX);
  assert.equal(hits.length, 0);
  caster.stunned = 60;
  advance(30);
  // The pull has drawn the outer runner into the contact circle by the first pulse.
  assert.ok(hits.some((hit) => hit.target === core.slot && hit.tick === 30));
  assert.ok(hits.some((hit) => hit.target === outer.slot && hit.tick === 30));
  advance(60);
  draw(match, 0);
  assert.equal(contact.position.z, raidGroundPointAfter(cue.to, 60).z);
  advance(121);
  draw(match, 0);
  assert.ok(!rim.isEnabled() && !contact.isEnabled() && !orb.isEnabled());
  assert.ok(hits.every((hit) => hit.tick <= 120));
});

test('Freesia Q applies three target-bound pulses to the allies and opponents it first reaches', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const match = new RaidMatch(['freesia', 'hammer', 'flare', 'longshot']);
  const [freesia, ally, victim, late] = match.combatants;
  for (const r of match.combatants) Object.assign(r, { z: -18, basic: 9999 });
  freesia.x = 0;
  ally.x = -2.9;
  ally.hp -= 348;
  victim.x = 2.9;
  late.x = -3.1;
  assert.equal(match.skillRange(0, 0).range, 15);
  assert.equal(match.skillRange(0, 0).radius, 3);
  assert.ok(match.cast(0, 0, { x: freesia.x, z: freesia.z }));
  assert.equal(match.healthChanges.length, 0);
  assert.ok(pawnConditions(match, victim).poison);
  assert.ok(!pawnConditions(match, late).poison);
  draw(match, 0);
  const ground = scene.getMeshByName('raid field light');
  assert.equal(ground.material.emissiveColor.toHexString(), '#F28EAC');
  assert.ok(ground.isEnabled());
  ally.x = -8;
  victim.x = 8;
  late.x = 0;
  const pulses = [];
  for (let i = 0; i < 4 * match.tickRate; i++) {
    match.step();
    for (const change of match.healthChanges) if (change.tick === match.tick) pulses.push(change);
    if (match.tick === match.tickRate) {
      draw(match, 0);
      assert.equal(ground.isEnabled(), false);
      const glint = scene.getMeshByName('skill contact burst');
      assert.ok(glint.isEnabled());
      assert.equal(glint.material.emissiveColor.toHexString(), '#D1E882');
      assert.equal(glint.position.x, victim.x);
    }
  }
  const schedule = [1, 2, 3].map((seconds) => seconds * match.tickRate);
  assert.deepEqual(
    pulses.filter(({ skill, target }) => skill === 0 && target === 2).map(({ tick }) => tick),
    schedule,
  );
  assert.deepEqual(
    pulses.filter(({ target, amount }) => target === 1 && amount > 0).map(({ tick }) => tick),
    schedule,
  );
  assert.ok(!pulses.some(({ from, skill, target }) => from === 0 && skill === 0 && target === 3));
  assert.ok(!pawnConditions(match, victim).poison);
});

test('Freesia R arms twice per rage bar and stacks independently timed contact debuffs', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createCombatEffects(scene);
  const { match, combatant: runner } = new HeroPractice('freesia');
  const victim = match.combatants[1];
  const first = { x: -7, z: 2 };
  const second = { x: 7, z: 2 };
  for (const enemy of match.combatants.slice(1)) Object.assign(enemy, { x: 20, z: 20 });
  const activeMeshes = (name) => scene.meshes.filter((m) => m.name === name && m.isEnabled());
  const step = () => match.step(-1);
  assert.ok(match.cast(0, 3, first));
  assert.equal(runner.heroView.ultimateRecasts, 1);
  assert.ok(match.cast(0, 3, second));
  assert.equal(runner.heroView.ultimateRecasts, 0);
  assert.equal(match.cast(0, 3, second), false);
  Object.assign(victim, { x: first.x - 2.51, z: first.z });
  step();
  assert.equal(match.healthChanges.length, 0);
  draw(match, 0);
  assert.deepEqual(
    activeMeshes('armed trap').map((m) => [m.position.x, m.position.z, m.scaling.x]),
    [
      [-7, 2, 5],
      [7, 2, 5],
    ],
  );
  assert.equal(areaRims(match, raidGroundPointAfter).length, 0);
  draw(match, 0, [], 1);
  assert.equal(activeMeshes('armed trap').length, 0);

  Object.assign(victim, { x: first.x - 2.49, z: first.z });
  step();
  const firstTick = match.tick;
  const firstHit = match.healthChanges.find((hit) => hit.skill === 3 && hit.target === 1);
  assert.equal(firstHit.tick, firstTick);
  assert.equal(activeSlow(victim).percent, 30);
  assert.equal(webBreak(match, victim), 10);
  draw(match, 0);
  assert.equal(activeMeshes('armed trap')[0].position.x, second.x);
  const [rim] = areaRims(match, raidGroundPointAfter);
  assert.equal(rim.x, first.x);
  assert.equal(rim.radius, 2.5);
  assert.equal(rim.color, '#BCEBD8');

  for (let i = 0; i < 5; i++) step();
  Object.assign(victim, second);
  step();
  const secondTick = match.tick;
  const secondHit = match.healthChanges.find(
    (hit) => hit.skill === 3 && hit.target === 1 && hit.tick === secondTick,
  );
  assert.equal(firstHit.beforeDefense, secondHit.beforeDefense);
  assert.ok(firstHit.afterDefense < secondHit.afterDefense);
  assert.equal(activeSlow(victim).percent, 60);
  assert.equal(webBreak(match, victim), 20);
  draw(match, 0);
  assert.equal(activeMeshes('armed trap').length, 0);

  while (match.tick < firstTick + 3 * match.tickRate) step();
  assert.equal(activeSlow(victim).percent, 30);
  assert.equal(webBreak(match, victim), 10);
  while (match.tick < secondTick + 3 * match.tickRate) step();
  assert.equal(activeSlow(victim), undefined);
  assert.equal(webBreak(match, victim), 0);
});

test('Freesia R spends one rage bar and closes the unused recast after three seconds', () => {
  const match = new RaidMatch(['freesia', 'hammer', 'flare', 'longshot']);
  for (const runner of match.combatants) runner.basic = 999;
  const [freesia] = match.combatants;
  freesia.rage = 100;
  assert.ok(match.cast(0, 3, { x: freesia.x, z: freesia.z - 7 }));
  assert.equal(freesia.rage, 0);
  const expires = 3 * match.tickRate;
  while (match.tick < expires - 1) match.step();
  assert.equal(freesia.heroView.ultimateRecasts, 1);
  match.step();
  assert.equal(freesia.heroView.ultimateRecasts, 0);
  assert.ok(freesia.cooldowns[3] > 0);
});

test('Abyss E follows the phased runner and ends with the active phase', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const match = new RaidMatch(['abyss', 'hammer', 'flare', 'longshot']);
  for (const r of match.combatants) r.basic = 999;
  assert.ok(match.cast(0, 2));
  const expires = match.combatants[0].heroView.phasedUntil;
  const positions = [{ x: 2, z: -5 }, ...match.combatants.slice(1)];
  draw(match, 0, [], 0, false, match.tick, positions);
  const aura = scene.getMeshByName('runner phase aura');
  assert.ok(aura?.isEnabled());
  assert.deepEqual([aura.position.x, aura.position.z], [2, -5]);
  assert.ok(!scene.meshes.some((m) => m.name === 'raid impact rim' && m.isEnabled()));
  while (match.tick < expires - 1) match.step();
  positions[0] = { x: -2, z: -8 };
  draw(match, 0, [], 0, true, match.tick, positions);
  assert.ok(aura.isEnabled());
  assert.deepEqual([aura.position.x, aura.position.z], [-2, -8]);
  assert.equal(aura.rotation.y, 0);
  match.step();
  draw(match, 0);
  assert.ok(!aura.isEnabled());
});

test('Abyss W lays a dark pit with a violet rim without moving the damage boundary', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const match = new RaidMatch(['abyss', 'hammer', 'flare', 'longshot']);
  Object.assign(match.combatants[0], { x: 0, z: -20 });
  assert.ok(match.cast(0, 1, { x: 0, z: -16 }));
  draw(match, 0);
  const rim = scene.getMeshByName('raid impact rim');
  const ground = scene.getMeshByName('raid field light');
  assert.ok(rim.isEnabled() && ground.isEnabled());
  assert.equal(rim.scaling.x, 3);
  // The pit is near black and covers the road; its rim is a colour that shows on it.
  assert.equal(rim.visibility, abyssFx.skills.w.fieldLight.rimOpacity);
  assert.equal(rim.material.emissiveColor.toHexString(), '#8A4FE0');
  assert.equal(ground.material.emissiveColor.toHexString(), '#07030D');
  assert.equal(ground.material.alphaMode, Constants.ALPHA_COMBINE);
  assert.ok(ground.scaling.x <= 2 * rim.scaling.x);
  assert.equal(rim.position.z, ground.position.z);
});

test('Abyss Q bursts at first damage and leaves other magic contacts using their own effects', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const match = new RaidMatch(['abyss', 'hammer', 'flare', 'longshot']);
  for (const r of match.combatants) Object.assign(r, { basic: 999, x: 8, z: -20 });
  Object.assign(match.combatants[0], { x: 0, z: -20 });
  Object.assign(match.combatants[2], { x: 0, z: -15 });
  assert.ok(match.cast(0, 0, { dx: 0, dz: 1 }));
  const burst = () => scene.meshes.find((m) => m.name === 'skill contact burst' && m.isEnabled());
  const hit = () =>
    match.healthChanges.find(
      ({ from, target, skill }) => from === 0 && target === 2 && skill === 0,
    );
  for (let i = 0; i < 30 && !hit(); i++) {
    draw(match, 0);
    assert.equal(burst(), undefined);
    match.step();
  }
  assert.equal(hit()?.tick, match.tick);
  draw(match, 0);
  const flash = burst();
  assert.equal(flash.material.emissiveColor.toHexString(), '#E854BD');
  assert.equal(flash.position.x, hit().x);
  for (let i = 0; i < 8; i++) match.step();
  draw(match, 0);
  assert.equal(burst(), undefined);
  assert.equal(contactLight(hit(), 'hammer', 0, false), undefined);
});

test('Swift R places its crossed glint on the single recorded contact', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const match = new RaidMatch(['swift', 'hammer', 'flare', 'longshot']);
  const [swift, , target, neighbor] = match.combatants;
  for (const runner of match.combatants) runner.basic = 999;
  Object.assign(swift, { x: 0, z: -18, rage: 100 });
  Object.assign(target, { x: 0, z: -13 });
  Object.assign(neighbor, { x: 0.5, z: -13 });
  const flashName = 'skill contact burst';
  draw(match, 0);
  assert.equal(scene.getMeshByName(flashName), null);
  assert.ok(match.cast(0, 3, target.slot));
  draw(match, 0);
  assert.equal(scene.getMeshByName(flashName), null);
  match.step();
  const hits = match.healthChanges.filter((hit) => hit.from === swift.slot && hit.skill === 3);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].target, target.slot);
  draw(match, 0);
  const flash = scene.getMeshByName(flashName);
  assert.ok(flash?.isEnabled());
  assert.equal(flash.rotation.z, Math.PI / 4);
  assert.equal(flash.material.emissiveColor.toHexString(), '#EDFAFF');
  assert.equal(flash.position.x, hits[0].x);
  for (let i = 0; i < 5; i++) match.step();
  draw(match, 0);
  assert.ok(!flash.isEnabled());
});

test('Jade E highlights recorded link endpoints without adding damage to its ally relay', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const match = new RaidMatch(['jade', 'hammer', 'flare', 'longshot']);
  for (const r of match.combatants) Object.assign(r, { basic: 999, x: 0 });
  match.combatants.forEach((r, i) => {
    // Each hop reaches 3.5 m.
    r.z = [0, 3, 6, -30][i];
  });
  assert.ok(match.cast(0, 0, 0));
  assert.ok(match.cast(0, 2));
  // Each hop is its own link, lit at its end as the chain moves on every 6 ticks.
  const lights = () =>
    scene.meshes.filter((m) => m.name === 'lightning link endpoint' && m.isEnabled());
  const seen = new Map();
  const hops = [];
  for (let i = 0; i < 4 * 6; i++) {
    draw(match, 0);
    for (const m of lights()) seen.set(`${m.position.x}/${m.position.z}`, m);
    for (const cue of match.actions)
      if (cue.slot === 0 && cue.skill === 2 && !hops.includes(cue)) hops.push(cue);
    match.step();
  }
  assert.equal(hops.length, 4);
  assert.ok(hops.every((cue) => cue.lines.length === 1));
  // The chain rides its links as they run: each hop leaves from where the last one is now.
  for (let hop = 1; hop < 4; hop++)
    assert.ok(hops[hop].lines[0].from.z > hops[hop - 1].lines[0].to.z - 1e-9);
  assert.deepEqual(
    [...seen.keys()].sort(),
    [...new Set(hops.map(({ lines: [{ to }] }) => `${to.x}/${to.z}`))].sort(),
  );
  assert.ok([...seen.values()].every((m) => m.material.emissiveColor.toHexString() === '#ABCFFF'));
  assert.ok(
    match.healthChanges.some(
      ({ target, skill, amount }) => target === 2 && skill === 2 && amount < 0,
    ),
  );
  assert.ok(
    !match.healthChanges.some(
      ({ target, skill, amount }) => target === 1 && skill === 2 && amount < 0,
    ),
  );
  for (let i = 0; i < 8; i++) match.step();
  draw(match, 0);
  assert.equal(lights().length, 0);
});

test('Jade basic uses pale blue flight on the existing basic shot timetable', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const practice = new HeroPractice('jade');
  const input = { move: { x: 0, z: 0 }, jump: false, auto: true, shoot: false };
  practice.step(input);
  const release = practice.action.releaseTick;
  while (practice.tick < release) practice.step({ ...input, auto: false });
  draw(practice.match, 0);
  const mesh = scene.getMeshByName('basic projectile');
  assert.ok(mesh?.isEnabled());
  assert.equal(mesh.material.diffuseColor.toHexString(), '#B9E9FF');
  const shot = practice.match.homingShots[0];
  assert.equal(shot.impactTick, null);
  assert.equal(practice.damage, 0);
  for (let i = 0; i < 5 && shot.impactTick === null; i++) practice.step({ ...input, auto: false });
  assert.equal(shot.impactTick, practice.tick);
  assert.ok(practice.damage > 0);
});

test('Alice E gold ward follows the active barrier on herself or an ally', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const match = new RaidMatch(['alice', 'jade', 'flare', 'swift']);
  const [alice, ally, enemy] = match.combatants;
  Object.assign(alice, { x: 0, z: -8 });
  Object.assign(ally, { x: 2, z: -7 });
  Object.assign(enemy, { x: 0, z: -4 });
  const protection = createCombatProtection(scene, 'recipient');
  const draw = (recipient, tick = match.tick) => protection.draw(healthMeter(recipient, tick));
  assert.ok(match.cast(0, 2, 0));
  draw(alice);
  assert.equal(protection.mesh.material.emissiveColor.toHexString(), '#FFF1CB');
  assert.ok(scene.getMeshByName('recipient ward glint').isEnabled());

  alice.cooldowns[2] = 0;
  assert.ok(match.cast(0, 2, 1));
  draw(ally);
  assert.equal(ally.barrier.source, 'alice:e');
  assert.equal(protection.mesh.material.emissiveColor.toHexString(), '#FFF1CB');
  const until = ally.barrier.until;
  draw(ally, until);
  assert.ok(!protection.mesh.isEnabled());
  assert.ok(!scene.getMeshByName('recipient ward glint').isEnabled());

  assert.ok(match.cast(1, 0, 1));
  draw(ally);
  assert.equal(ally.barrier.source, 'jade:q');
  // Jade's ward is its own shell: lightning blue, with a veined skin over the glass.
  assert.equal(protection.mesh.material.emissiveColor.toHexString(), '#9FD4FF');
  assert.ok(scene.getMeshByName('recipient ward surface').isEnabled());
  assert.ok(!scene.getMeshByName('recipient ward glint').isEnabled());

  alice.cooldowns[2] = 0;
  assert.ok(match.cast(0, 2, 2));
  draw(enemy);
  assert.ok(!protection.mesh.isEnabled());

  // A guard held by the body and a damage ward are not energy: no shell stands around them.
  const bare = { hp: 100, barrier: 0, invulnerable: false };
  protection.draw({ ...bare, guarding: true, reducedDamage: true });
  assert.ok(!protection.mesh.isEnabled());
  protection.draw({ ...bare, invulnerable: true });
  assert.ok(protection.mesh.isEnabled());
});

test("the ward is fitted to the body it wraps: Magnus's and a respawn's are spheres", async (t) => {
  const { fitBarrierShell } = await import('#presentation/combat/effects/status/barrier-shell.ts');
  const { magneticBarrier } = await import('#content/combat/barrier-styles.ts');
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const match = new RaidMatch(['magnus', 'jade', 'flare', 'swift']);
  const [magnus] = match.combatants;
  // A rig that carries a scale of its own, as a model's does.
  const rig = new TransformNode('rig', scene);
  rig.scaling.set(0.5, 0.4, 0.25);
  rig.position.set(3, 1, -2);
  const body = { foot: 0, head: 2.6, halfWidth: 1.5, halfDepth: 0.7 };
  const protection = createCombatProtection(scene, 'recipient');
  protection.wear(rig, body);
  const shown = () => {
    rig.computeWorldMatrix(true);
    protection.mesh.computeWorldMatrix(true);
    const { x, y, z } = protection.mesh.absoluteScaling;
    const at = protection.mesh.getAbsolutePosition();
    // The mesh is a ball of this radius before it is fitted.
    return {
      centre: at.y - rig.position.y,
      halfWidth: 0.75 * x,
      halfHeight: 0.75 * y,
      halfDepth: 0.75 * z,
    };
  };
  const same = (actual, expected) => {
    for (const key of Object.keys(expected))
      assert.ok(Math.abs(actual[key] - expected[key]) < 1e-5, `${key} ${actual[key]}`);
  };
  for (const skill of [1, 3]) {
    magnus.cooldowns[skill] = 0;
    assert.ok(match.cast(0, skill));
    protection.draw(healthMeter(magnus, match.tick));
    assert.ok(protection.mesh.isEnabled());
    const sphere = shown();
    same(sphere, fitBarrierShell(body, magneticBarrier));
    assert.ok(Math.abs(sphere.halfWidth - sphere.halfHeight) < 1e-5);
    // The whole box is inside, whichever way the body turns.
    assert.ok(sphere.halfHeight > Math.hypot(body.head / 2, body.halfWidth, body.halfDepth));
  }
  // The protection after a respawn has no style: it is the default ball around the same body.
  protection.draw({ hp: 100, barrier: 0, invulnerable: true });
  const respawn = shown();
  same(respawn, fitBarrierShell(body));
  assert.ok(Math.abs(respawn.halfWidth - respawn.halfHeight) < 1e-5);
  // A body no model has measured gets a ball around the stand-in body, at the size asked.
  const anchor = new TransformNode('anchor', scene);
  protection.wear(anchor, undefined, 0.75);
  protection.draw({ hp: 100, barrier: 0, invulnerable: true });
  rig.position.setAll(0);
  same(shown(), fitBarrierShell(undefined, undefined, 0.75));
});

test('Freesia W uses the cyan ward for both receivers and removes it at expiry', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const match = new RaidMatch(['freesia', 'jade', 'flare', 'swift']);
  const [caster, ally] = match.combatants;
  Object.assign(caster, { x: 0, z: -8 });
  Object.assign(ally, { x: 2, z: -7 });
  const protection = createCombatProtection(scene, 'recipient');
  for (const recipient of [caster, ally]) {
    caster.cooldowns[1] = 0;
    assert.ok(match.cast(0, 1, recipient.slot));
    assert.equal(recipient.barrier.source, 'freesia:w');
    assert.equal(recipient.barrier.until - match.tick, 75);
    assert.equal(recipient.controlGuardUntil, recipient.barrier.until);
    protection.draw(healthMeter(recipient, recipient.barrier.until - 1));
    assert.ok(protection.mesh.isEnabled());
    assert.equal(protection.mesh.material.emissiveColor.toHexString(), '#A6E9FF');
    protection.draw(healthMeter(recipient, recipient.barrier.until));
    assert.ok(!protection.mesh.isEnabled());
  }
});

test('Alice basic carries its warm glint in flight and hides it on contact', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const practice = new HeroPractice('alice');
  const input = { move: { x: 0, z: 0 }, jump: false, auto: true, shoot: false };
  practice.step(input);
  while (practice.tick < practice.action.releaseTick) practice.step({ ...input, auto: false });
  draw(practice.match, 0);
  const body = scene.getMeshByName('basic projectile');
  const glint = scene.getMeshByName('basic flight light');
  assert.equal(glint.material.emissiveColor.toHexString(), '#FFF4DC');
  assert.ok(glint.isEnabled() && glint.position.equals(body.position));
  const shot = practice.match.homingShots[0];
  assert.equal(practice.damage, 0);
  while (shot.impactTick === null && practice.tick < shot.launchTick + 8)
    practice.step({ ...input, auto: false });
  draw(practice.match, 0);
  assert.equal(shot.impactTick, practice.tick);
  assert.ok(practice.damage > 0);
  assert.equal(glint.isEnabled(), false);
});

test('Alice Q places a gold-white burst on its 3-metre knockback footprint', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const match = new RaidMatch(['alice', 'hammer', 'flare', 'longshot']);
  const [caster, ally, inner, outer] = match.combatants;
  for (const r of match.combatants) Object.assign(r, { basic: 999, z: -20 });
  caster.x = 0;
  ally.x = -2;
  inner.x = 2.9;
  outer.x = -3.1;
  assert.ok(match.cast(0, 0));
  const draw = createRaidEffects(scene);
  draw(match, 0);
  const ground = scene.getMeshByName('raid field light');
  assert.ok(ground.isEnabled());
  assert.equal(ground.material.emissiveColor.toHexString(), '#FFF0C4');
  assert.equal(scene.getMeshByName('raid impact rim').scaling.x, 3);
  match.step();
  assert.ok(
    match.healthChanges.some(
      ({ skill, target, amount }) => skill === 0 && target === 2 && amount < 0,
    ),
  );
  assert.ok(
    !match.healthChanges.some(({ skill, target }) => skill === 0 && (target === 1 || target === 3)),
  );
});

test('Vallet basic flashes at the shot origin and then hits on arrival', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const match = new RaidMatch(['vallet', 'hammer', 'flare', 'longshot']);
  for (const runner of match.combatants) Object.assign(runner, { basic: 999, x: 0, z: -20 });
  const [vallet, , target, other] = match.combatants;
  vallet.basic = 0;
  target.z = -12;
  other.x = 12;
  match.step(0);
  const cue = match.actions.at(-1);
  draw(match, 0);
  assert.equal(cue.skill, 'basic');
  assert.equal(scene.getMeshByName('projectile release light'), null);
  while (match.tick < cue.releaseTick) match.step(0);
  const [shot] = match.homingShots;
  const origin = [shot.previous.x, shot.previous.height, shot.previous.z];
  draw(match, 0);
  const flash = scene.getMeshByName('projectile release light');
  assert.ok(flash?.isEnabled());
  assert.equal(flash.material.emissiveColor.toHexString(), '#FFF0BF');
  assert.deepEqual(flash.position.asArray(), origin);
  assert.equal(shot.impactTick, null);
  match.step(0);
  draw(match, 0);
  assert.deepEqual(flash.position.asArray(), origin);
  match.step(0);
  draw(match, 0);
  assert.ok(!flash.isEnabled());
  for (let i = 0; i < 4 && shot.impactTick === null; i++) match.step(0);
  assert.equal(shot.impactTick, match.tick);
  assert.ok(match.healthChanges.some((hit) => hit.target === target.slot && hit.amount < 0));
});

test('Vallet W fires forward and deals the same damage once along the actual recoil path', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createCombatEffects(scene);
  const { match } = new HeroPractice('vallet');
  const [vallet, forward, rear, outside, airborne, ...other] = match.combatants;
  Object.assign(forward, { x: 0, z: vallet.z + 4.5 });
  Object.assign(rear, { x: 0, z: vallet.z - 1.75 });
  Object.assign(outside, { x: 1, z: rear.z });
  Object.assign(airborne, { x: 0, z: rear.z, trainingDummy: false });
  for (const runner of other) Object.assign(runner, { x: 12, z: 10 });
  assert.ok(match.jump(airborne.slot));
  for (let i = 0; i < 8; i++) match.step(-1);
  assert.ok(combatantHeight(airborne) > 0.8);
  assert.ok(match.cast(0, 1, { dx: 0, dz: 1 }));
  assert.equal(match.projectiles.length, 3);
  assert.ok(match.projectiles.every((shot) => shot.dz > 0));
  assert.ok(vallet.dash.to.z < vallet.z);
  draw(match, 0);
  const lights = () =>
    scene.meshes.filter((m) => m.name === 'projectile release light' && m.isEnabled());
  assert.equal(lights().length, 1);
  assert.equal(lights()[0].material.emissiveColor.toHexString(), '#FFDB79');
  assert.deepEqual(lights()[0].position.asArray(), [vallet.x, 1, vallet.z]);
  assert.equal(match.healthChanges.length, 0);

  for (let i = 0; i < 10; i++) match.step(-1);
  draw(match, 0);
  assert.equal(lights().length, 0);
  const hits = match.healthChanges.filter((hit) => hit.from === 0 && hit.skill === 1);
  assert.deepEqual(
    hits.map(({ target, beforeDefense }) => [target, beforeDefense]),
    [
      [rear.slot, 150],
      [forward.slot, 150],
    ],
  );
  assert.ok(hits[0].tick >= 2 && hits[0].tick < hits[1].tick);
});

test('interrupting Vallet W stops the recoil collision but leaves its released pellets in flight', () => {
  const { match } = new HeroPractice('vallet');
  const [vallet, forward, rear, ...other] = match.combatants;
  Object.assign(forward, { x: 0, z: vallet.z + 4.5 });
  Object.assign(rear, { x: 0, z: vallet.z - 1.75 });
  for (const runner of other) Object.assign(runner, { x: 12, z: 10 });
  assert.ok(match.cast(0, 1, { dx: 0, dz: 1 }));
  match.step(-1);
  vallet.stunned = 2;
  for (let i = 0; i < 9; i++) match.step(-1);
  assert.equal(vallet.dash, null);
  assert.deepEqual(
    match.healthChanges.filter((hit) => hit.from === 0).map((hit) => hit.target),
    [forward.slot],
  );
});

test('Vallet R attenuates piercing rounds and flashes only on the two magical bleed pulses', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const match = new RaidMatch(['vallet', 'hammer', 'flare', 'longshot'], undefined, [], {
    2: { hp: 1000 },
    3: { hp: 1000 },
  });
  const [vallet, ally, near, far] = match.combatants;
  for (const runner of match.combatants) runner.basic = 9999;
  Object.assign(vallet, { x: 0, z: -28, rage: 100 });
  Object.assign(ally, { x: -6, z: -28 });
  Object.assign(near, { x: 0, z: -25 });
  Object.assign(far, { x: 0, z: -21 });
  assert.ok(match.cast(0, 3));
  const byVictim = new Map([
    [near.slot, []],
    [far.slot, []],
  ]);
  while (match.tick < 106) {
    match.step(0);
    for (const hit of match.healthChanges) {
      const contacts = byVictim.get(hit.target);
      if (!contacts || hit.from !== 0 || hit.skill !== 3 || hit.tick !== match.tick) continue;
      contacts.push(hit);
      draw(match, 0);
      const bursts = scene.meshes.filter((m) => m.name === 'skill contact burst' && m.isEnabled());
      if (hit.damageType === 'magic') {
        assert.ok(bursts.some((m) => m.material.emissiveColor.toHexString() === '#CF5242'));
      } else assert.equal(bursts.length, 0);
    }
  }
  for (const [slot, expected] of [
    [near.slot, 240],
    [far.slot, 120],
  ]) {
    const contacts = byVictim.get(slot);
    assert.deepEqual(
      contacts.map(({ damageType, beforeDefense }) => [damageType, beforeDefense]),
      [
        ['physical', expected],
        ['magic', 40],
        ['magic', 40],
      ],
    );
    const [direct, firstBleed, secondBleed] = contacts;
    assert.equal(firstBleed.tick - direct.tick, match.tickRate);
    assert.equal(secondBleed.tick - firstBleed.tick, match.tickRate);
  }
});

test('Flare W expands a fire rim and dome within the single damage footprint', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const match = new RaidMatch(['flare', 'hammer', 'alice', 'longshot']);
  for (const runner of match.combatants) Object.assign(runner, { basic: 999, z: -20 });
  const [caster, ally, inner, outer] = match.combatants;
  caster.x = 0;
  ally.x = -2;
  const { radius } = match.skillRange(0, 1);
  assert.equal(radius, 3);
  inner.x = radius - 0.1;
  outer.x = -(radius + 0.1);
  assert.ok(match.cast(0, 1));
  const cue = match.actions.at(-1);
  const draw = createRaidEffects(scene);
  draw(match, 0);
  const ground = scene.getMeshByName('raid field light');
  assert.ok(ground.isEnabled());
  assert.equal(ground.material.emissiveColor.toHexString(), '#FF9B30');
  const space = { groundPointAfter: raidGroundPointAfter };
  const dome = domeOf(accents(match, space));
  assert.equal(dome.ink.color.toUpperCase(), '#FFD26D');
  const domeToGround = dome.size.x / ground.scaling.x;
  assert.ok(domeToGround > 0 && domeToGround < 1);
  const motes = () =>
    scene.meshes.filter((mesh) => mesh.name === 'ground pulse particle' && mesh.isEnabled());
  const firstMotes = motes();
  assert.equal(firstMotes.length, 6);
  const positions = firstMotes.map((mesh) => mesh.position.asArray());
  draw(match, 0, [], 0, true);
  assert.equal(motes().length, 0);
  assert.equal(domeOf(accents(match, { ...space, reducedMotion: true })), undefined);
  draw(match, 0);
  assert.deepEqual(
    motes().map((mesh) => mesh.position.asArray()),
    positions,
  );
  assert.strictEqual(motes()[0], firstMotes[0]);
  const firstOpacity = ground.visibility;
  assert.ok(ground.scaling.x < 2 * radius);
  for (let i = 0; i < 12; i++) match.step();
  draw(match, 0);
  assert.ok(ground.isEnabled());
  assert.equal(ground.scaling.x, 2 * radius);
  const grown = domeOf(accents(match, space));
  assert.ok(Math.abs(grown.size.x / 2 - radius * domeToGround) < 1e-9);
  assert.equal(grown.center.z, ground.position.z);
  // The burst lies on the road. It was laid a little ahead of Flare, so it was around her
  // while it grew, and now falls behind with the road.
  const sinceCast = match.tick - cue.tick;
  assert.equal(ground.position.z, raidGroundPointAfter(cue.to, sinceCast - burstLeadTicks).z);
  assert.ok(ground.position.z < match.combatants[0].z);
  assert.ok(ground.visibility < firstOpacity);
  assert.ok(
    motes().every(
      ({ position }) =>
        Math.hypot(position.x - ground.position.x, position.z - ground.position.z) <= radius,
    ),
  );
  const hits = match.healthChanges.filter(
    ({ from, skill, amount }) => from === 0 && skill === 1 && amount < 0,
  );
  assert.deepEqual(
    hits.map(({ target }) => target),
    [inner.slot],
  );
  draw(match, 0, [], 0, true);
  assert.ok(ground.isEnabled());
  assert.equal(ground.scaling.x, 2 * radius);
  // The dome goes out first; the fire on the ground is gone by the original's +0.67 s frame.
  for (let i = 0; i < 6; i++) match.step();
  draw(match, 0);
  assert.ok(ground.isEnabled());
  assert.equal(domeOf(accents(match, space)), undefined);
  for (let i = 0; i < 3; i++) match.step();
  draw(match, 0);
  assert.ok(!ground.isEnabled());
  assert.equal(motes().length, 0);
});

test('Froze R spreads a pale ground light up to its recorded radius', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const match = new RaidMatch(['froze', 'hammer', 'flare', 'longshot']);
  for (const runner of match.combatants) Object.assign(runner, { x: 0, basic: 999 });
  const [froze, , inside, outside] = match.combatants;
  Object.assign(froze, { z: -24, rage: 100 });
  inside.z = -18.1;
  outside.z = -17.9;
  assert.ok(match.cast(0, 3));
  // Frozen Ground gathers for 21 ticks and strikes on the tick its windup ends.
  for (let i = 1; i < frozeTuning.r.windupFrames; i++) match.step();
  match.step();
  draw(match, 0);
  const light = scene.getMeshByName('raid field light');
  assert.ok(light?.isEnabled());
  assert.equal(light.material.emissiveColor.toHexString(), '#A9EBFF');
  // It bursts out of Froze: small on the tick it strikes, at its whole reach five ticks on.
  assert.ok(light.scaling.x > 0 && light.scaling.x < 12);
  assert.equal(scene.getMeshByName('raid impact rim').scaling.x, 6);
  assert.ok(inside.stunned && !outside.stunned);
  for (let i = 0; i < 5; i++) match.step();
  draw(match, 0);
  assert.equal(light.scaling.x, 12);
  assert.ok(scene.meshes.some((m) => m.name === 'ground pulse particle' && m.isEnabled()));
});

test('Theresa R distinguishes the cast column from its later healing and damage pulses', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const match = new RaidMatch(['theresa', 'hammer', 'flare', 'longshot']);
  for (const runner of match.combatants) Object.assign(runner, { x: 0, z: -25, basic: 999 });
  const [theresa, ally, enemy, outside] = match.combatants;
  theresa.rage = 100;
  ally.hp -= 348;
  enemy.z += 2;
  outside.x = 9;
  assert.ok(match.cast(0, 3));
  const cue = match.actions.at(-1);
  draw(match, 0);
  const column = scene.getMeshByName('ground pulse column');
  assert.ok(column?.isEnabled() && column.scaling.y > 2 * column.scaling.x);
  // A burst is laid a little ahead of its caster on the road.
  assert.equal(column.position.z, raidGroundPointAfter(cue.from, -burstLeadTicks).z);
  assert.equal(scene.getMeshByName('raid impact rim').scaling.x, 3);
  assert.ok(!match.healthChanges.some((hit) => hit.from === theresa.slot));
  draw(match, 0, [], 0, true);
  assert.ok(!column.isEnabled());
  for (let i = 0; i < 30; i++) match.step();
  draw(match, 0);
  assert.ok(!column.isEnabled());
  assert.equal(areaRims(match, raidGroundPointAfter)[0].color, '#FFE6A0');
  assert.ok(match.healthChanges.some((hit) => hit.target === ally.slot && hit.amount > 0));
  assert.ok(match.healthChanges.some((hit) => hit.target === enemy.slot && hit.amount < 0));
  assert.ok(!match.healthChanges.some((hit) => hit.target === outside.slot));
});

test('Vallet E reads the same skill footprint for damage and FX on moving and stationary terrain', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const practice = new HeroPractice('vallet');
  const raid = new RaidMatch(['vallet', 'hammer', 'alice', 'longshot']);
  const rule = practice.definition.skills[2];
  assert.equal(rule.id, 'vallet:e');
  assert.equal(rule.attack.kind, 'area');
  const radius = rule.attack.area.radius;
  for (const [match, inner, outer, groundPointAfter] of [
    [raid, 2, 3, raidGroundPointAfter],
    [practice.match, 1, 2, undefined],
  ]) {
    const [caster] = match.combatants;
    for (const actor of match.combatants) actor.basic = 999;
    Object.assign(match.combatants[inner], { x: caster.x + radius - 0.1, z: caster.z });
    Object.assign(match.combatants[outer], { x: caster.x - radius - 0.1, z: caster.z });
    assert.equal(match.skillRange(0, 2).radius, radius);
    assert.ok(match.cast(0, 2));
    assert.ok(match.cast(0, 2));
    // The recast starts the fall. The burst lands with Vallet.
    while (caster.heroView.escapeTicks) match.step();
    const impact = match.actions.at(-1);
    assert.equal(impact.skillId, rule.id);
    assert.equal(impact.footprint.radius, radius);
    const scene = new Scene(engine);
    const draw = createCombatEffects(scene, { groundPointAfter });
    draw(match, 0);
    const rim = scene.getMeshByName('ground pulse ring');
    assert.ok(rim.isEnabled());
    assert.equal(rim.scaling.x, radius);
    for (let i = 0; i < 4; i++) match.step();
    assert.ok(match.healthChanges.some(({ target, skill }) => target === inner && skill === 2));
    assert.ok(!match.healthChanges.some(({ target, skill }) => target === outer && skill === 2));
    draw(match, 0);
    assert.ok(rim.isEnabled());
    assert.equal(rim.scaling.x, radius);
    assert.equal(rim.position.z, groundPointAfter?.(impact.to, 4).z ?? impact.to.z);
    scene.dispose();
  }
});

test('Drizz E expands a violet landing shockwave within its damage and slow boundary', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createCombatEffects(scene);
  const { match } = new HeroPractice('drizz');
  const [caster, near, outside] = match.combatants;
  for (const actor of match.combatants) actor.basic = 999;
  const { radius } = match.skillRange(0, 2);
  assert.equal(radius, 3);
  Object.assign(near, { x: caster.x + radius - 0.1, z: caster.z });
  Object.assign(outside, { x: caster.x - radius - 0.1, z: caster.z });
  assert.equal(match.cast(0, 2), false);
  assert.ok(match.jump(0));
  match.step();
  draw(match, 0);
  assert.equal(scene.getMeshByName('ground pulse ring'), null);
  assert.ok(match.cast(0, 2));
  assert.equal(caster.jumping, 0);
  draw(match, 0);
  const ring = scene.getMeshByName('ground pulse ring');
  assert.ok(ring.isEnabled());
  assert.equal(ring.material.emissiveColor.toHexString(), '#DA61F4');
  assert.ok(ring.scaling.x < radius);
  for (let i = 0; i < 8; i++) match.step();
  draw(match, 0);
  assert.equal(ring.scaling.x, radius);
  assert.ok(crackLines(accents(match)).length > 0);
  assert.ok(near.slowed > 0);
  assert.equal(outside.slowed, 0);
  assert.deepEqual(
    match.healthChanges.filter(({ skill }) => skill === 2).map(({ target }) => target),
    [near.slot],
  );
});

test('Hof R draws a separate world-anchored blast using its deployment radius', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const { match, combatant: runner } = new HeroPractice('hof');
  const origin = { x: 0, z: 3 };
  assert.ok(match.cast(0, 0, origin));
  const { range, radius, areaCenter } = match.skillRange(0, 3);
  assert.equal(range, 0);
  assert.equal(areaCenter, 'deployment');
  assert.ok(match.cast(0, 3));
  const [blast] = hofTurretView(runner.heroView).blasts;
  assert.equal(blast.radius, radius);
  const draw = createCombatEffects(scene);
  for (let i = 0; i < 6; i++) match.step();
  draw(match, 0);
  const ring = scene.getMeshByName('Hof remote blast');
  assert.ok(ring.isEnabled());
  assert.equal(ring.position.z, origin.z);
  assert.equal(ring.scaling.x, radius);
  assert.ok(ring.visibility < 0.72);
});

test('Hammer E shows its damage boundary in both raid and practice', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const raid = new RaidMatch(['hammer', 'vallet', 'alice', 'longshot']);
  const { match: practice } = new HeroPractice('hammer');
  for (const [match, inside, outside] of [
    [raid, 2, 3],
    [practice, 1, 2],
  ]) {
    const scene = new Scene(engine);
    const draw = createCombatEffects(scene);
    const [caster] = match.combatants;
    const { radius } = match.previewSkill(0, 2, null);
    for (const runner of match.combatants) runner.basic = 999;
    Object.assign(match.combatants[inside], { x: caster.x + radius - 0.05, z: caster.z });
    Object.assign(match.combatants[outside], { x: caster.x - radius - 0.05, z: caster.z });
    assert.ok(match.cast(0, 2));
    assert.equal(caster.spin.radius, radius);
    for (let tick = 0; tick < caster.spin.interval; tick++) match.step();
    assert.ok(match.healthChanges.some(({ target, skill }) => target === inside && skill === 2));
    assert.ok(!match.healthChanges.some(({ target, skill }) => target === outside && skill === 2));
    draw(match, 0);
    const [rim] = areaRims(match);
    assert.deepEqual([rim.x, rim.z, rim.radius], [caster.x, caster.z, radius]);
    assert.ok(match.cast(0, 2));
    assert.deepEqual(areaRims(match), []);
    scene.dispose();
  }
});

test('Flare Q draws the splash at the actual projectile contact and keeps its radius while fading', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createCombatEffects(scene);
  const { match } = new HeroPractice('flare');
  for (const actor of match.combatants) actor.basic = 999;
  Object.assign(match.combatants[2], { x: 1.25, z: 2.25 });
  Object.assign(match.combatants[3], { x: -1.75, z: 2.25 });
  const { radius } = match.skillRange(0, 0);
  assert.ok(match.cast(0, 0, { dx: 0, dz: 1 }));
  draw(match, 0);
  assert.deepEqual(areaRims(match), []);
  for (let tick = 0; tick < 45 && !match.areaImpacts.length; tick++) match.step();
  const [impact] = match.areaImpacts;
  const [shot] = match.endedProjectiles;
  assert.deepEqual([impact.x, impact.z, impact.radius], [shot.x, shot.z, radius]);
  assert.ok(match.healthChanges.some(({ target, skill }) => target === 2 && skill === 0));
  assert.ok(!match.healthChanges.some(({ target, skill }) => target === 3 && skill === 0));
  draw(match, 0);
  const [rim] = areaRims(match);
  assert.deepEqual([rim.x, rim.z, rim.radius], [impact.x, impact.z, radius]);
  // The rim holds its peak for a third of the flames' life before it fades.
  for (let tick = 0; tick < 8; tick++) match.step();
  const [faded] = areaRims(match);
  assert.equal(faded.radius, radius);
  assert.ok(faded.opacity < rim.opacity);
});

test('an incoming orb keeps its shape at first contact, then its pooled mesh switches to the next skill', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine),
    draw = createRaidEffects(scene);
  for (const [hero, material] of [
    ['abyss', 'Abyss dark orb'],
    ['flare', 'Flare fireball'],
  ]) {
    const match = new RaidMatch(['hammer', 'hof', hero, 'jade']);
    const [target, , caster] = match.combatants;
    target.x = caster.x - 1.12;
    target.z = caster.z;
    target.stunned = 2;
    for (const runner of match.combatants) runner.basic = 999;
    assert.ok(match.cast(caster.slot, 0, { dx: -1, dz: 0 }));
    const release = match.actions.at(-1).releaseTick;
    while (match.tick < release) match.step();
    target.stunned = 2;
    match.step();
    draw(match, 0.9);
    const body = scene.getMeshByName('raid projectile');
    const [contact] = match.endedProjectiles;
    assert.ok(body.isEnabled());
    assert.equal(body.material.name, material);
    assert.deepEqual(body.position.asArray(), [contact.x, 1, contact.z]);
    if (hero === 'abyss') assert.equal(body.scaling.x, body.scaling.z);
    match.step();
    draw(match, 0);
    assert.ok(!body.isEnabled());
  }
  assert.equal(scene.meshes.filter((m) => m.name === 'raid projectile').length, 1);
});

test('a lunge cut is drawn where the lunge arrives and gives way to the blade trail', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  let rigReady = false;
  const scene = new Scene(engine),
    draw = createRaidEffects(scene, () => rigReady);
  const match = new RaidMatch('swift');
  assert.ok(match.cast(0, 1, 2));
  draw(match, 0);
  assert.ok(!scene.getMeshByName('melee sword trail')?.isEnabled());
  for (let i = 0; i < 6; i++) match.step();
  draw(match, 0);
  const cut = scene.getMeshByName('melee sword trail');
  const arrival = match.actions.find(
    (action) => action.slot === 0 && action.skill === 1,
  ).motionImpact;
  assert.ok(cut.isEnabled());
  assert.deepEqual([cut.position.x, cut.position.z], [arrival.point.x, arrival.point.z]);
  rigReady = true;
  draw(match, 0.5);
  assert.ok(!cut.isEnabled());
  draw(new RaidMatch(), 0);
  assert.ok(!cut.isEnabled());
  // A blade wave is drawn from the frame, not as a mesh of this renderer.
  assert.equal(scene.meshes.filter((m) => m.name === 'sword wave').length, 0);
});

test('Longshot uses the same skill arrow ink and scatters rain landings across the road circle', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine),
    draw = createRaidEffects(scene),
    match = new RaidMatch('longshot');
  const point = { x: 2, z: 3 };
  for (const runner of match.combatants) runner.basic = 1000;
  assert.ok(match.cast(0, 0, { dx: 1, dz: 0 }));
  assert.ok(match.cast(0, 1, point));
  const radius = match.skillRange(0, 1).radius;
  const { fieldTicks } = match.actions.at(-1);
  assert.equal(fieldTicks, arrowRain.firstPulseTicks + 3 * arrowRain.intervalTicks);
  draw(match, 0);
  const shots = scene.meshes.filter((m) => m.name === 'raid flying arrow' && m.isEnabled());
  assert.equal(shots.length, 7);
  const skillInk = shots[0].material;
  for (const [i, shot] of shots.entries()) {
    assert.equal(shot.material, skillInk);
    assert.deepEqual(shot.scaling.asArray(), [1.18, 1.28, 1.18]);
    const d = Vector3.TransformNormal(Vector3.Down(), shot.computeWorldMatrix(true)).normalize();
    assert.ok(Math.hypot(d.x - match.projectiles[i].dx, d.z - match.projectiles[i].dz) < 1e-6);
  }
  const landed = new Set();
  const landingTicks = new Set();
  const distances = [];
  for (let i = 0; i <= fieldTicks; i++) {
    draw(match, 0);
    const ring = scene.meshes.find((m) => m.name === 'raid impact rim' && m.isEnabled());
    const drops = scene.meshes.filter((m) => m.name === 'falling arrow' && m.isEnabled());
    if (i >= 8) assert.ok(drops.length > 0);
    assert.equal(ring.scaling.x, radius);
    assert.equal(ring.material, skillInk);
    assert.ok(
      scene.meshes.every(
        (m) => !['raid impact flash', 'raid ground sigil'].includes(m.name) || !m.isEnabled(),
      ),
    );
    for (const drop of drops) {
      assert.equal(drop.material, skillInk);
      const p = drop.position;
      const height = p.y - 0.06;
      const z = p.z + raidRoadTravel(i) + height * Math.tan(0.22);
      distances.push(Math.hypot(p.x - point.x, z - point.z));
      if (height > 1e-8) continue;
      const location = [p.x, z].map((axis) => axis.toFixed(5)).join(',');
      if (!landed.has(location)) landingTicks.add(i);
      landed.add(location);
    }
    match.step();
  }
  assert.ok(landingTicks.size >= 30);
  assert.ok(Math.max(...distances) <= radius && Math.max(...distances) > radius * 0.9);
  assert.ok(Math.min(...distances) < radius * 0.2);
  while (match.tick < fieldTicks + 5) match.step();
  draw(match, 0);
  assert.ok(
    scene.meshes
      .filter((m) => ['falling arrow', 'falling arrow wake', 'raid flying arrow'].includes(m.name))
      .every((m) => !m.isEnabled()),
  );
});

test('arrow rain picks a precomputed layout per cast and reproduces it after seeking', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const ink = new StandardMaterial('arrow rain', scene);
  const glow = new StandardMaterial('arrow glow', scene);
  const rain = createArrowRain(scene, ink, glow);
  const center = { x: 2, z: 3 };
  function snapshot(castId, tickRate = 30) {
    rain.draw(center, 6, 0.4 * tickRate, 2 * tickRate, castId, false, tickRate);
    return scene.meshes
      .filter((mesh) => mesh.name === 'falling arrow' && mesh.isEnabled())
      .map((mesh) => mesh.position.asArray());
  }
  const first = snapshot(3);
  assert.ok(first.length > 0);
  assert.ok(
    scene.meshes.some(
      (mesh) => mesh.name === 'falling arrow wake' && mesh.isEnabled() && mesh.material === glow,
    ),
  );
  assert.notDeepEqual(snapshot(4), first);
  assert.deepEqual(snapshot(3), first);
  assert.deepEqual(snapshot(3, 60), first);
});

test('survival uses the shared rain effect at its fixed ground position', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createCombatEffects(scene);
  const { match } = new HeroPractice('longshot');
  const aim = { x: 3, z: 5 };
  assert.ok(match.cast(0, 1, aim));
  for (let i = 0; i < 12; i++) match.step(-1);
  draw(match, 0);
  const ring = scene.getMeshByName('raid impact rim');
  assert.ok(ring?.isEnabled());
  assert.deepEqual([ring.position.x, ring.position.z], [aim.x, aim.z]);
  assert.equal(ring.material.name, 'Longshot skill arrow');
  assert.ok(scene.meshes.some((mesh) => mesh.name === 'falling arrow wake' && mesh.isEnabled()));
  assert.ok(!scene.getMeshByName('raid ground sigil')?.isEnabled());
});

test('Arrow Rain first damages on landing and pulses four times in the same footprint', () => {
  const { match } = new HeroPractice('longshot');
  const center = { x: 0, z: 4 };
  const [, inside, outside] = match.combatants;
  Object.assign(inside, { x: 2.9, z: center.z });
  Object.assign(outside, { x: 3.1, z: center.z });
  assert.ok(match.cast(0, 1, center));
  const ticks = [];
  for (let i = 0; i <= 2 * inside.tickRate + 1; i++) {
    for (const hit of match.healthChanges) {
      if (hit.from !== 0 || hit.skill !== 1 || hit.tick !== match.tick) continue;
      assert.notEqual(hit.target, outside.slot);
      if (hit.target === inside.slot) ticks.push(hit.tick);
    }
    match.step(-1);
  }
  assert.deepEqual(
    ticks,
    [0, 1, 2, 3]
      .map((k) => arrowRain.firstPulseTicks + k * arrowRain.intervalTicks)
      .map((ticks) => (ticks * inside.tickRate) / 30),
  );
});

test('Longshot basic attacks use a nonemissive arrow and Rolling Shot keeps the skill palette', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const practice = new HeroPractice('longshot');
  const input = { move: { x: 0, z: 0 }, jump: false, auto: true, shoot: false };
  practice.step(input);
  const release = practice.action.releaseTick;
  while (practice.tick < release) practice.step({ ...input, auto: false });
  draw(practice.match, 0);
  const basic = scene.getMeshByName('Longshot basic arrow');
  assert.ok(basic?.isEnabled());
  assert.equal(basic.material.emissiveColor.toHexString(), '#000000');
  assert.equal(basic.material.diffuseColor.toHexString(), '#E7E0CA');
  assert.ok(scene.meshes.every((mesh) => mesh.name !== 'Longshot arrow wake' || !mesh.isEnabled()));
  const shot = practice.match.homingShots[0];
  assert.equal(shot.impactTick, null);
  assert.equal(practice.damage, 0);
  for (let i = 0; i < 4 && shot.impactTick === null; i++) practice.step({ ...input, auto: false });
  assert.equal(shot.impactTick, practice.tick);
  assert.ok(practice.damage > 0);
  draw(practice.match, 0);
  assert.deepEqual(basic.position.asArray(), [shot.x, shot.height, shot.z]);
  assert.ok(
    practice.match.healthChanges.some(
      (hit) => hit.skill === 'basic' && hit.tick === shot.impactTick,
    ),
  );

  const dash = new RaidMatch('longshot');
  assert.ok(dash.cast(0, 2));
  for (let i = 0; i < 9; i++) dash.step();
  draw(dash, 0);
  const skill = scene.getMeshByName('descending arrow');
  assert.ok(skill?.isEnabled());
  assert.equal(skill.material.name, 'Longshot skill arrow');
  assert.equal(skill.getTotalVertices(), basic.getTotalVertices());
});

test('Longshot R uses the normal arrow geometry, trails its actual path and holds back basic fire', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const practice = new HeroPractice('longshot');
  const input = { move: { x: 0, z: 0 }, jump: false, auto: true, shoot: false };
  practice.step(input);
  const firstRelease = practice.action.releaseTick;
  while (practice.tick < firstRelease) practice.step({ ...input, auto: false });
  draw(practice.match, 0);
  const basic = scene.getMeshByName('Longshot basic arrow');
  const basicSpeed = practice.match.homingShots[0].metersPerTick;
  practice.combatant.basic = 0;
  practice.step({ ...input, skill: 'r', skillTarget: 2 });
  const cue = practice.action;
  draw(practice.match, 0);
  assert.equal(scene.getMeshByName('projectile release light'), null);
  const wind = scene.getMeshByName('charge wind arc');
  const core = scene.getMeshByName('charge wind core');
  assert.ok(wind?.isEnabled() && core?.isEnabled());
  draw(practice.match, 0, [], 0, true);
  assert.ok(!wind.isEnabled() && core.isEnabled());
  draw(practice.match, 0);
  const startingRadius = wind.scaling.x;
  const startingWidth = core.scaling.x;
  while (practice.tick < cue.releaseTick - 2) practice.step(input);
  draw(practice.match, 0);
  assert.ok(wind.scaling.x < startingRadius / 2);
  assert.ok(core.scaling.x > 2 * startingWidth);
  assert.equal(scene.getMeshByName('projectile release light'), null);
  while (practice.tick < cue.releaseTick) practice.step(input);
  const [shot] = practice.match.projectiles;
  assert.ok(shot.metersPerTick > 2 * basicSpeed);
  assert.ok(!practice.match.homingShots.length);
  assert.equal(cue.flightTrace, shot.trace);
  assert.equal(cue.flightTrace.tick, cue.releaseTick);
  draw(practice.match, 0);
  const arrow = scene.getMeshByName('raid flying arrow');
  assert.ok(arrow?.isEnabled());
  assert.equal(arrow.getTotalVertices(), basic.getTotalVertices());
  assert.deepEqual(arrow.scaling.asArray(), basic.scaling.asArray());
  assert.equal(arrow.material.name, 'Longshot ultimate arrow');
  assert.ok(arrow.material.emissiveColor.g > 1);
  assert.ok(!basic.isEnabled());
  assert.equal(scene.getMeshByName('Longshot laser trail'), null);
  const launch = scene.getMeshByName('projectile release light');
  assert.ok(launch?.isEnabled());
  assert.equal(launch.material.emissiveColor.toHexString(), '#D9F3FF');
  assert.deepEqual([launch.position.x, launch.position.z], [shot.x, shot.z]);
  assert.ok(wind.isEnabled());
  assert.ok(!core.isEnabled());
  const burstRadius = wind.scaling.x;
  assert.deepEqual([wind.position.x, wind.position.z], [shot.x, shot.z]);

  practice.step(input);
  draw(practice.match, 0);
  assert.ok(wind.scaling.x > burstRadius);
  const laser = scene.getMeshByName('Longshot laser trail');
  assert.ok(laser?.isEnabled());
  assert.equal(laser.scaling.z, shot.metersPerTick);
  assert.deepEqual(
    [laser.position.x, laser.position.z],
    [(cue.flightTrace.from.x + shot.x) / 2, (cue.flightTrace.from.z + shot.z) / 2],
  );
  while (practice.match.projectiles.length) {
    practice.step(input);
    assert.ok(!practice.match.homingShots.length);
  }
  practice.step(input);
  draw(practice.match, 0);
  assert.ok(!arrow.isEnabled());
  assert.ok(laser.isEnabled());
  assert.equal(laser.scaling.z, cue.flightTrace.stop.distance);
  // The arrow pierces its target and runs its whole reach.
  assert.ok(Math.abs(laser.scaling.z - shot.attack.flight.reach) < 1e-9);
  assert.ok(laser.visibility < 1);

  while (practice.tick < cue.recoveryUntil - 1) {
    practice.step(input);
    assert.ok(!practice.match.homingShots.length);
  }
  practice.step(input);
  draw(practice.match, 0);
  assert.ok(!laser.isEnabled());
  assert.ok(!launch.isEnabled());
  assert.ok(!wind.isEnabled());
  const basicCue = practice.action;
  assert.equal(basicCue.tick, cue.recoveryUntil);
  assert.equal(practice.match.homingShots.length, 0);
  while (practice.tick < basicCue.releaseTick) practice.step(input);
  assert.equal(practice.match.homingShots[0]?.launchTick, practice.tick);
});

test('an interrupted Longshot charge clears its wind without a release burst', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const match = new RaidMatch(['longshot', 'theresa', 'flare', 'jade']);
  const [caster, , target] = match.combatants;
  Object.assign(caster, { x: 0, z: -10, rage: 100 });
  Object.assign(target, { x: 0, z: -4 });
  assert.ok(match.cast(0, 3, target.slot));
  const cue = match.actions[0];
  draw(match, 0);
  const wind = scene.getMeshByName('charge wind arc');
  assert.ok(wind?.isEnabled());
  while (match.tick < cue.releaseTick - 1) match.step(3);
  caster.stunned = 3;
  match.step(3);
  draw(match, 0);
  assert.equal(cue.cancelledAt, cue.releaseTick);
  assert.ok(!wind.isEnabled());
  assert.equal(scene.getMeshByName('projectile release light'), null);
});

test('Ignite marks one target, flashes separately from periodic damage, and clears on expiry', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine),
    draw = createRaidEffects(scene);
  const match = new RaidMatch(['flare', 'hammer', 'hammer', 'jade']);
  for (const r of match.combatants) r.basic = 1000;
  const target = match.combatants[2];
  target.x = match.combatants[0].x;
  target.z = match.combatants[0].z + 2;
  assert.equal(match.skillRange(0, 2).range, 10);
  assert.ok(match.cast(0, 2, 2));
  draw(match, 0);
  const flames = scene.meshes.filter((m) => m.name === 'ignite flame');
  const flash = scene.getMeshByName('ignite mark flash');
  const ember = scene.getMeshByName('ignite ember');
  assert.equal(flames.length, 5);
  assert.ok(flash.isEnabled());
  assert.ok(ember.isEnabled());
  assert.equal(flash.position.x, target.x);
  assert.equal(flash.material.emissiveColor.toHexString(), '#FFF1AF');
  assert.equal(scene.getMeshByName('skill contact burst'), null);
  target.x += 4;
  match.step();
  draw(match, 0);
  assert.ok(flames.every((m) => m.isEnabled() && Math.abs(m.position.x - target.x) < 0.4));
  assert.equal(ember.position.x, flash.position.x);
  while (match.tick < 29) match.step();
  draw(match, 0);
  assert.ok(!flash.isEnabled());
  assert.equal(scene.getMeshByName('skill contact burst'), null);
  match.step();
  draw(match, 0);
  const pulse = scene.getMeshByName('skill contact burst');
  assert.ok(pulse.isEnabled());
  assert.equal(pulse.material.emissiveColor.toHexString(), '#FFAD50');
  draw(match, 0, [], 0, true);
  assert.equal(flames.filter((m) => m.isEnabled()).length, 1);
  assert.ok(pulse.isEnabled());
  const hits = match.healthChanges.filter((hit) => hit.skill === 2);
  assert.deepEqual(
    hits.map(({ tick, target: slot }) => [tick, slot]),
    [[30, 2]],
  );
  while (match.tick < 120) match.step();
  draw(match, 0);
  assert.ok(flames.every((m) => !m.isEnabled()));
  assert.ok(!ember.isEnabled());
  assert.ok(pulse.isEnabled());
});

test('Fire Pillar warns at its full radius, then hits the current occupants once', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const match = new RaidMatch(['flare', 'hammer', 'hammer', 'jade']);
  const [caster, , enters, leaves] = match.combatants;
  for (const runner of match.combatants) runner.basic = 1000;
  Object.assign(caster, { x: 0, z: -5, rage: 100 });
  const point = { x: 0, z: 0 };
  Object.assign(enters, { x: 0, z: -11 });
  Object.assign(leaves, { x: 1, z: -3 });
  assert.deepEqual(match.skillRange(0, 3), { range: 15, radius: 5 });
  assert.ok(match.cast(0, 3, point));
  const action = match.actions.at(-1);
  assert.equal(action.fieldImpactTick - action.tick, 18);
  assert.equal(action.sound.tick, action.fieldImpactTick);
  draw(match, 0);
  const ring = scene.getMeshByName('fire pillar footprint');
  const flames = scene.meshes.filter((mesh) => mesh.name === 'fire pillar tongue');
  const ribbons = scene.meshes.filter((mesh) => mesh.name === 'fire pillar ribbon');
  const debris = scene.meshes.filter((mesh) => mesh.name === 'fire pillar debris');
  assert.ok(ring.isEnabled());
  assert.equal(ring.scaling.x, 5);
  assert.ok(flames.every((mesh) => !mesh.isEnabled()));
  assert.ok(ribbons.length > 0 && ribbons.every((mesh) => !mesh.isEnabled()));
  assert.ok(debris.length > 0 && debris.every((mesh) => !mesh.isEnabled()));
  const hits = () =>
    match.healthChanges.filter((change) => change.from === 0 && change.skill === 3);
  while (match.tick < action.fieldImpactTick - 1) match.step();
  assert.deepEqual(hits(), []);
  const impactZ = point.z - raidRoadTravel(action.fieldImpactTick - action.tick);
  Object.assign(enters, { x: 0, z: impactZ - 4.5 });
  Object.assign(leaves, { x: 0, z: impactZ + 5.5 });
  caster.stunned = 3;
  match.step();
  draw(match, 0);
  assert.deepEqual(
    hits()
      .filter((hit) => hit.target !== 'wagon')
      .map((hit) => hit.target),
    [enters.slot],
  );
  assert.equal(enters.stunned, 45);
  assert.equal(ring.position.z, impactZ);
  assert.ok(flames.every((mesh) => mesh.isEnabled()));
  assert.ok(ribbons.every((mesh) => mesh.isEnabled() && mesh.rotation.y >= 0));
  const yaw = ribbons[0].rotation.y;
  while (match.tick < action.fieldImpactTick + 10) match.step();
  draw(match, 0);
  assert.ok(ribbons[0].rotation.y > yaw);
  assert.ok(debris.every((mesh) => mesh.isEnabled() && mesh.position.y > 0));
  draw(match, 0, [], 0, true);
  assert.ok(ring.isEnabled());
  assert.ok(debris.every((mesh) => !mesh.isEnabled()));
  assert.ok(ribbons.every((mesh) => !mesh.isEnabled()));
  while (match.tick < action.fieldImpactTick + 28) match.step();
  draw(match, 0);
  assert.ok(!ring.isEnabled());
  assert.ok(flames.every((mesh) => !mesh.isEnabled()));
  assert.ok(ribbons.every((mesh) => !mesh.isEnabled()));
  assert.ok(debris.every((mesh) => !mesh.isEnabled()));
});

test('Dark Blades follows the moving caster, layers two cuts and finishes with the pale sweep', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine),
    draw = createRaidEffects(scene),
    match = new RaidMatch('kali');
  const r = match.combatants[0];
  r.rage = 100;
  assert.ok(match.cast(0, 3, { dx: 1, dz: 0 }));
  for (const tick of [5, 21, 28]) {
    while (match.tick < tick) match.step();
    draw(match, 0);
    const root = scene.getTransformNodeByName('shadow blades');
    const active = root.getChildMeshes().filter((m) => m.isEnabled());
    if (tick === 28) assert.equal(active.length, 0);
    else {
      assert.deepEqual([root.position.x, root.position.z], [r.x, r.z]);
      assert.equal(active.length, tick === 5 ? 2 : 1);
      if (tick === 21) assert.equal(active[0].material.emissiveColor.toHexString(), '#FFF3FF');
    }
  }
});

test('Full Moon keeps its damage boundary on the runner with either weapon effect', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  let hasWeapon = false;
  const draw = createRaidEffects(scene, () => hasWeapon);
  const match = new RaidMatch('kaiken');
  assert.ok(match.cast(0, 0, { dx: 0, dz: -1 }));
  // Full Moon pressed during Half Moon's cast time would wait for it; start it after the release.
  const halfMoon = match.actions.at(-1);
  while (halfMoon.releaseTick > match.tick) match.step();
  assert.ok(match.cast(0, 2));
  for (let tick = 0; tick < 4; tick++) match.step();
  assert.ok(match.cast(0, 2));
  const spin = match.actions.at(-1);
  assert.equal(spin.phase, 'spin');
  for (let age = 0; age < 16; age++) {
    draw(match, 0.5);
    const ring = scene.meshes.find(
      (mesh) =>
        mesh.name === 'raid impact rim' &&
        mesh.isEnabled() &&
        mesh.material?.name === 'kaiken rim ink',
    );
    assert.ok(ring);
    assert.equal(ring.position.x, match.combatants[0].x);
    assert.equal(ring.position.z, match.combatants[0].z);
    assert.equal(ring.position.z, spin.to.z);
    hasWeapon = true;
    draw(match, 0.5);
    assert.ok(ring.isEnabled());
    assert.equal(ring.scaling.x, spin.footprint.radius);
    hasWeapon = false;
    if (age === 5) match.combatants[0].x += 0.25;
    if (age === 8) {
      match.combatants[0].stunned = 1;
      draw(match, 0.5);
      assert.ok(!ring.isEnabled());
    }
    match.step();
  }
  draw(match, 0);
  assert.ok(!scene.meshes.some((m) => m.name === 'raid impact rim' && m.isEnabled()));
});

test('Hammer slam follows the authored downswing; a completed impact stays on its road tile', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine),
    draw = createRaidEffects(scene);
  const match = new RaidMatch('hammer');
  const hammer = match.combatants[0],
    enemy = match.combatants[2];
  for (const r of match.combatants) r.basic = 999;
  enemy.x = hammer.x;
  enemy.z = hammer.z;
  const hp = enemy.hp;
  assert.ok(match.cast(0, 0));
  // The blue edge of the shared ground pulse; the white core fades first.
  const ring = () =>
    scene.meshes.find(
      (m) =>
        m.name === 'ground pulse ring' &&
        m.isEnabled() &&
        m.material.emissiveColor.toHexString() === '#5E9FF2',
    );
  while (match.tick < 10) {
    draw(match, 0.9);
    assert.equal(ring(), undefined);
    match.step();
  }
  assert.ok(enemy.hp < hp);
  const hit = { x: hammer.x, z: hammer.z };
  draw(match, 0.5);
  assert.equal(ring().position.x, hit.x);
  assert.equal(ring().position.z, hit.z - raidRoadTravel(0.5));
  assert.ok(ring().scaling.x > 0 && ring().scaling.x < 3);
  const flash = scene.meshes.find((m) => m.name === 'ground pulse flash' && m.isEnabled());
  assert.equal(flash.material.emissiveColor.toHexString(), '#EEF7FF');
  assert.ok(!scene.meshes.some((m) => m.name === 'raid impact rim' && m.isEnabled()));
  const air = () =>
    scene.meshes.filter((mesh) => mesh.name === 'ground pulse particle' && mesh.isEnabled());
  assert.equal(air().length, 5);
  assert.ok(air().every((mesh) => mesh.material.emissiveColor.toHexString() === '#CFE9F8'));
  const stamp = scene.getMeshByName('raid field light');
  assert.equal(stamp.material.emissiveColor.toHexString(), '#78AEF0');
  assert.ok(Math.abs(stamp.scaling.x - 2 * ring().scaling.x) < 1e-9);
  match.step();
  // Later skills can supersede the animating caster without lifting this wave off the ground.
  assert.ok(match.cast(0, 2));
  while (match.tick < 27) match.step();
  draw(match, 0.5);
  assert.equal(ring().position.z, hit.z - raidRoadTravel(17.5));
  assert.equal(ring().scaling.x, 3);
  assert.equal(air().length, 0);
  // The blue edge lingers for 0.8 s after contact, then nothing is left.
  while (match.tick < 34) match.step();
  draw(match, 0);
  assert.equal(ring(), undefined);
});

test('losing a Hammer swing during wind-up suppresses its cosmetic burst', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine),
    draw = createRaidEffects(scene);
  // A skill pressed during the swing's cast time waits for it instead of cancelling it
  // (docs/architecture/COMBAT.md#스킬-입력), so only a knockout loses the swing.
  const match = new RaidMatch('hammer'),
    hammer = match.combatants[0];
  for (const r of match.combatants) r.basic = 999;
  assert.ok(match.cast(0, 0));
  for (let i = 0; i < 6; i++) match.step();
  hammer.deaths = 1;
  hammer.respawn = raidRespawnTicks(hammer.deaths);
  while (match.tick < 12) match.step();
  draw(match, 0.5);
  assert.ok(
    !scene.meshes.some(
      (m) => (m.name === 'raid impact rim' || m.name.startsWith('ground pulse')) && m.isEnabled(),
    ),
  );
});

test('Hammer landing and melee effects appear on the authoritative impact tick', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine),
    draw = createRaidEffects(scene);
  const match = new RaidMatch('hammer');
  for (const r of match.combatants) r.basic = 999;
  assert.ok(match.cast(0, 1, { x: 0, z: 1 }));
  while (match.combatants[0].leap.elapsed < RAID_LEAP_TICKS - 1) match.step();
  const part = (name) => scene.meshes.find((m) => m.name === name && m.isEnabled());
  draw(match, 0.99);
  assert.ok(!part('ground pulse ring'));
  match.step();
  const landingTick = match.tick,
    landing = match.actions.at(-1);
  draw(match, 0);
  assert.equal(part('ground pulse ring').position.z, landing.to.z);
  assert.equal(part('ground pulse flash').position.z, landing.to.z);
  match.step();
  draw(match, 0.5);
  assert.equal(part('ground pulse ring').position.z, landing.to.z - raidRoadTravel(1.5));
  assert.equal(match.tick, landingTick + 1);

  for (const [hero, frame] of [
    ['hammer', 7],
    ['kaiken', 6],
  ]) {
    const melee = new RaidMatch(hero);
    for (const r of melee.combatants) r.basic = 999;
    const [caster, , target] = melee.combatants;
    target.x = caster.x;
    target.z = caster.z + 1;
    caster.basic = 0;
    melee.step();
    const basic = melee.actions.find((a) => a.slot === 0 && a.skill === 'basic');
    assert.ok(basic);
    const contact = basic.releaseTick;
    assert.equal(contact, basic.tick + frame);
    while (melee.tick < Math.floor(contact - 0.1)) melee.step();
    draw(melee, contact - 0.1 - melee.tick);
    assert.equal(part('raid impact flash'), undefined);
    while (melee.tick < Math.floor(contact)) melee.step();
    draw(melee, contact - melee.tick);
    const flash = part('raid impact flash');
    assert.deepEqual(flash.position.asArray(), [basic.to.x, basic.toY, basic.to.z]);
  }
});

test('Vallet E emits a ground burst only at actual arrival and leaves it on that patch of road', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const rim = () =>
    scene.meshes.find((mesh) => mesh.name === 'ground pulse ring' && mesh.isEnabled());
  const match = new RaidMatch('vallet');
  const cracks = () => crackLines(accents(match, { groundPointAfter: raidGroundPointAfter }));
  const [runner, , target] = match.combatants;
  for (const pawn of match.combatants) pawn.basic = 99;
  Object.assign(runner, { x: 0, z: 5 });
  Object.assign(target, { x: 0, z: 7, stunned: 29 });
  assert.ok(match.cast(0, 2));
  draw(match, 0.5);
  assert.ok(!rim());
  assert.deepEqual(cracks(), []);
  match.move(0, 1, 0);
  for (let i = 0; i < 8; i++) match.step();
  assert.ok(match.cast(0, 2));
  // Hold still through the short fall so the target stays inside the landing.
  match.move(0, 0, 0);
  while (runner.heroView.escapeTicks) match.step();
  const cue = match.actions.findLast((action) => action.slot === 0 && action.skill === 2);
  const { point, tick } = cue.motionImpact;
  const expectedZ = point.z - raidRoadTravel(match.tick - tick);
  draw(match, 0);
  assert.deepEqual([rim().position.x, rim().position.z], [point.x, expectedZ]);
  assert.equal(rim().material.emissiveColor.toHexString(), '#FFE198');
  assert.deepEqual(cracks(), []);
  const contact = match.healthChanges.find((hit) => hit.skill === 2 && hit.target === target.slot);
  assert.ok(contact && contact.amount < 0);
  draw(match, 0.5);
  assert.ok(Math.abs(rim().position.z - (expectedZ - raidRoadTravel(0.5))) < 1e-8);
  for (let i = 0; i < 9; i++) match.step();
  draw(match, 0);
  assert.ok(!rim());
  // The cracks start beside the landing, carried along with the road.
  const { near, far } = reachFrom(cracks(), {
    x: point.x,
    z: point.z - raidRoadTravel(match.tick - tick),
  });
  assert.ok(far > 0 && near < 0.03 * far);
  for (let i = 0; i < 21; i++) match.step();
  assert.deepEqual(cracks(), []);
});

test('Magnus shield Q hits along the charge at half-second intervals with contact light', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createCombatEffects(scene);
  const { match } = new HeroPractice('magnus');
  const [magnus, near, outside, ...other] = match.combatants;
  for (const runner of other) Object.assign(runner, { x: -12, z: -12 });
  assert.ok(match.cast(0, 3));
  for (let i = 0; i < match.tickRate; i++) match.step(-1);
  const started = match.tick;
  assert.ok(match.cast(0, 0));
  assert.equal(magnus.dash.ticks, match.tickRate * 2);
  assert.ok(!match.healthChanges.length);
  const hits = [];
  for (let i = 0; i < magnus.tickRate * 2 + 1; i++) {
    Object.assign(near, { x: 0, z: magnus.z + 0.25 });
    Object.assign(outside, { x: 1.05, z: magnus.z + 0.25 });
    match.step(-1);
    const current = match.healthChanges.filter((hit) => hit.skill === 0 && hit.tick === match.tick);
    if (!current.length) continue;
    assert.equal(current.length, 1);
    assert.equal(current[0].target, near.slot);
    assert.equal(current[0].beforeDefense, 50);
    assert.equal(near.slowed, magnus.tickRate);
    draw(match, 0);
    const glow = scene.getMeshByName('skill contact burst');
    assert.ok(glow?.isEnabled());
    assert.equal(glow.material.emissiveColor.toHexString(), '#FFDDA0');
    assert.ok(!scene.getMeshByName('raid impact rim')?.isEnabled());
    hits.push(match.tick - started);
  }
  assert.deepEqual(hits, [1, 16, 31, 46]);
  assert.equal(magnus.dash, null);
});

test('an interrupted targeted dash produces no arrival flash or contact damage', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const match = new RaidMatch('theresa');
  const [runner, , target] = match.combatants;
  Object.assign(target, { x: runner.x, z: runner.z + 3 });
  for (const pawn of match.combatants) pawn.basic = 99;
  assert.ok(match.cast(0, 1, target.slot));
  match.step();
  runner.stunned = 5;
  for (let i = 0; i < 15; i++) match.step();
  draw(match, 0);
  assert.equal(runner.dash, null);
  assert.ok(!match.healthChanges.some((hit) => hit.from === 0 && hit.skill === 1));
  assert.ok(!scene.meshes.some((mesh) => mesh.name === 'raid impact flash' && mesh.isEnabled()));
});

test('Chain Slash draws the frontal sector at its cast-time reach even after a later empowerment', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidEffects(scene);
  const match = new RaidMatch('rildin');
  assert.ok(match.cast(0, 0));
  const slash = match.actions[0];
  match.combatants[0].rage = 100;
  assert.ok(match.cast(0, 3));
  assert.equal(match.previewSkill(0, 0, null).radius, 4);
  assert.deepEqual(slash.footprint, { radius: 2.5, halfAngle: Math.PI / 4 });
  for (let tick = 0; tick < 6; tick++) match.step();
  draw(match, 0);
  const rim = scene.getMeshByName('skill sector rim');
  assert.ok(rim.isEnabled());
  assert.equal(rim.scaling.x, 2.5);
  // A cut around its caster lies on the road, laid a little ahead of where it was cast.
  assert.equal(rim.position.z, raidGroundPointAfter(slash.from, 6 - burstLeadTicks).z);
  assert.ok(Math.abs(rim.getBoundingInfo().boundingBox.maximum.x - Math.sin(Math.PI / 4)) < 1e-6);
  assert.equal(rim.getBoundingInfo().boundingBox.minimum.z, 0);
});

test('equipped swords replace the fallback particles while keeping the damage boundary', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  let equipped = false;
  const draw = createRaidEffects(scene, () => equipped);
  for (const hero of ['kali', 'rildin']) {
    equipped = false;
    const match = new RaidMatch(hero);
    assert.ok(match.cast(0, 0));
    draw(match, 0.25);
    const tracers = scene.meshes.filter((m) => m.name === 'raid tracer' && m.isEnabled());
    assert.ok(tracers.length > 0);
    equipped = true;
    draw(match, 0.25);
    const boundary = scene.getMeshByName(
      hero === 'rildin' ? 'skill sector rim' : 'raid impact rim',
    );
    assert.ok(boundary.isEnabled());
    assert.equal(boundary.scaling.x, match.actions[0].footprint.radius);
    for (const part of scene.meshes.filter((m) =>
      ['raid tracer', 'raid ground sigil', 'melee sword trail'].includes(m.name),
    ))
      assert.ok(!part.isEnabled(), hero + ': ' + part.name);
  }
});

test('electric tells follow road cells and reuse their meshes when switching between ground arcs and pillars', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidCounterVisual(scene);
  const { width, depth } = RAID_ELECTRIC_GRID;
  const cells = [
    { row: 10, column: 2, x: 0, z: 1.5, phase: 'impact', ticks: 3 },
    { row: 11, column: 3, x: width, z: 1.5 + depth, phase: 'warning', ticks: 10 },
  ];
  const counter = { kind: 'low', startedAt: 20, zigzag: false, cells };
  draw(counter, 0.5);
  const pools = cells.map((_, i) => scene.getMeshByName('wagon electric pool ' + i));
  const pillars = cells.map((_, i) => scene.getMeshByName('wagon electric pillar ' + i));
  function worldBox(mesh) {
    mesh.computeWorldMatrix(true);
    return mesh.getBoundingInfo().boundingBox;
  }
  function checkGroundArcs(subtick) {
    for (const [i, pool] of pools.entries()) {
      const cell = cells[i];
      assert.deepEqual(
        [pool.parent.position.x, pool.parent.position.z],
        [cell.x, cell.z - raidRoadTravel(subtick)],
      );
      assert.ok(pool.isEnabled() && !pool.isPickable && !pillars[i].isEnabled());
      const { minimumWorld, maximumWorld } = worldBox(pool);
      assert.ok(Math.abs(maximumWorld.x - minimumWorld.x - width) < 1e-6);
      assert.ok(Math.abs(maximumWorld.z - minimumWorld.z - depth) < 1e-6);
      const { groundAspect } = pool.material.serialize().floats;
      assert.equal(groundAspect, depth / width);
    }
  }
  checkGroundArcs(0.5);

  const warnings = cells.map((cell) => ({ ...cell, phase: 'warning' }));
  draw({ ...counter, kind: 'pillar', cells: warnings.reverse() }, 0.75);
  assert.ok(pillars[0].isEnabled() && !pillars[0].isPickable && !pillars[1].isEnabled());
  assert.ok(pools.every((pool) => !pool.isEnabled()));
  assert.equal(pillars[0].parent, pools[0].parent);
  assert.equal(pillars[0].parent.position.z, cells[0].z - raidRoadTravel(0.75));
  assert.equal(pillars[0].material, pools[0].material);
  const warningColumn = worldBox(pillars[0]);
  const warningWidth = warningColumn.maximumWorld.x - warningColumn.minimumWorld.x;
  const warningHeight = warningColumn.maximumWorld.y - warningColumn.minimumWorld.y;
  assert.ok(Math.abs(warningWidth - width) < 1e-6);
  assert.ok(Math.abs(warningColumn.maximumWorld.z - warningColumn.minimumWorld.z - depth) < 1e-6);
  assert.ok(warningHeight > warningWidth && warningColumn.minimumWorld.y > 0);

  draw({ ...counter, kind: 'pillar' }, 0.75);
  assert.ok(pillars[0].isEnabled() && !pillars[1].isEnabled());
  assert.ok(pools.every((pool) => !pool.isEnabled()));
  const impactColumn = worldBox(pillars[0]);
  assert.ok(
    Math.abs(impactColumn.maximumWorld.x - impactColumn.minimumWorld.x - warningWidth) < 1e-6,
  );
  assert.ok(impactColumn.maximumWorld.y - impactColumn.minimumWorld.y > warningHeight);
  assert.ok(impactColumn.minimumWorld.y > 0);
  // Only the contact at the foot is horizontal; v43 draws neither it nor a ground pool.
  const normals = pillars[0].getVerticesData('normal');
  const positions = pillars[0].getVerticesData('position');
  assert.ok(normals.some((n, i) => i % 3 === 1 && n > 0));
  const base = pillars[0].getBoundingInfo().boundingBox.minimum.y;
  assert.ok(normals.every((n, i) => i % 3 !== 1 || n === 0 || positions[i] === base));
  assert.equal(pillars[0].material.serialize().floats.groundMode, -1);

  // Motion reduction keeps the footprint legible while the road passes under it.
  const pillarWave = { ...counter, kind: 'pillar' };
  draw(pillarWave, 0.25, 0.25, true);
  const stillAge = pillars[0].material.serialize().floats.age;
  draw(pillarWave, 0.9, 0.9, true);
  assert.ok(!pools[0].isEnabled() && pillars[0].isEnabled());
  assert.equal(pillars[0].material.serialize().floats.age, stillAge);
  assert.equal(pillars[0].parent.position.z, cells[0].z - raidRoadTravel(0.9));
  draw(pillarWave, 0.9);
  assert.notEqual(pillars[0].material.serialize().floats.age, stillAge);

  draw({ ...counter, cells: cells.slice(0, 1) }, 0.75);
  assert.ok(pools[0].isEnabled() && !pools[1].isEnabled());
  assert.ok(pillars.every((pillar) => !pillar.isEnabled()));
  draw(null, 0);
  assert.ok(scene.meshes.every((mesh) => !mesh.isEnabled()));
  draw(counter, 0);
  checkGroundArcs(0);
  assert.equal(scene.meshes.length, 4);
});

test('road formations show every pillar in the next simultaneous tell and leave the gate open beside live strikes', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidCounterVisual(scene);
  const { width, depth } = RAID_ELECTRIC_GRID;
  const cell = (row, column, phase, ticks) => ({
    row,
    column,
    phase,
    ticks,
    x: column * width,
    z: row * depth,
  });
  const cells = [
    cell(1, 2, 'warning', 15), // Later in the sweep, on the same row.
    cell(1, 1, 'warning', 3),
    cell(1, 1, 'impact', 6), // Still live when the return sweep warns here.
    cell(1, 6, 'impact', 6),
    cell(1, 5, 'warning', 3),
    { ...cell(0, 2, 'warning', 3), green: false }, // Blue follow-up on a second road row.
    { ...cell(0, 3, 'warning', 3), green: false },
  ];
  draw({ kind: 'pillar', pattern: 'gate', zigzag: true, startedAt: 1, cells }, 0);
  const visible = scene.meshes.filter((m) => m.isEnabled());
  assert.ok(visible.every((m) => m.name.startsWith('wagon electric pillar')));
  for (const mesh of visible) {
    const { colors3, floats } = mesh.material.serialize();
    assert.equal(floats.groundMode, 1);
    assert.equal(colors3.glowColor[2] > colors3.glowColor[1], mesh.parent.position.z === 0);
  }
  assert.deepEqual(
    visible.map((m) => {
      const { strike, bankEdges } = m.material.serialize().floats;
      return [m.parent.position.z / depth, m.parent.position.x / width, strike, bankEdges];
    }),
    [
      [1, 1, 1, 3],
      [1, 6, 1, 3], // Neither border of the safe gap is joined.
      [1, 5, 0, 3],
      [0, 2, 0, 1],
      [0, 3, 0, 2],
    ],
  );
  draw(
    {
      kind: 'pillar',
      pattern: 'row',
      zigzag: false,
      startedAt: 90,
      cells: [cell(2, 4, 'impact', 8)],
    },
    0,
  );
  assert.equal(scene.meshes.filter((m) => m.isEnabled()).length, 1);
});

test('advancing lightning shows each launch and flashes on its current road tile', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createRaidCounterVisual(scene);
  function check(wave, visible) {
    const shape = wave.kind === 'low' ? 'pool' : 'pillar';
    draw(wave, 0.5);
    const meshes = scene.meshes.filter((mesh) => mesh.isEnabled());
    assert.equal(meshes.length, visible.length);
    assert.ok(meshes.every((mesh) => mesh.name.startsWith('wagon electric ' + shape)));
    for (const [i, mesh] of meshes.entries()) {
      const cell = visible[i];
      const strike = cell.phase === 'impact';
      const z = cell.z - raidRoadTravel(0.5);
      assert.equal(mesh.parent.position.x, cell.x);
      assert.ok(Math.abs(mesh.parent.position.z - z) < 1e-9);
      const {
        floats: { outline, bankEdges },
        colors3,
      } = mesh.material.serialize();
      assert.equal(outline, Number(!strike));
      const [red, green, blue] = colors3.glowColor;
      if (cell.green ?? wave.green) assert.ok(green > red && red > blue);
      else assert.ok(blue > green && green > red);
      if (wave.kind === 'pillar') {
        const neighbour = (side) =>
          visible.some(
            (c) => c.row === cell.row && c.phase === cell.phase && c.column === cell.column + side,
          );
        assert.equal(bankEdges, Number(!neighbour(-1)) + 2 * Number(!neighbour(1)));
      }
    }
  }

  const { firstWarningTick, attackIntervalTicks } = RAID_LIGHTNING;
  for (const [turn, kind, delay] of [
    [8, 'low', 0],
    [11, 'pillar', 0],
    [5, 'pillar', RAID_LIGHTNING.gateFollowupDelayTicks],
    [15, 'pillar', RAID_LIGHTNING.advancingHalfWaveDelay],
  ]) {
    const boss = new RaidBoss();
    const combatants = new RaidMatch().combatants;
    const start = firstWarningTick + turn * attackIntervalTicks;
    const { windup } = RAID_COUNTERS[kind];
    const ticksPerRow = raidElectricRowStepTicks(kind);
    const lastSample = windup + delay + 2 * ticksPerRow;
    const samples = new Set([0, 1 + ticksPerRow, delay, windup, windup + delay + 2, lastSample]);
    const launchRows = new Map();
    for (let offset = 0; offset <= lastSample; offset++) {
      boss.step(
        start + offset,
        combatants,
        () => 0,
        () => {},
      );
      if (!samples.has(offset)) continue;
      const wave = boss.counter;
      assert.ok(wave.advancing);
      if (offset === 0 || offset === delay) {
        // The follow-up starts on the farthest newly scheduled row.
        const fresh = wave.cells.filter(
          (cell) => cell.phase === 'warning' && cell.ticks === windup,
        );
        launchRows.set(offset, Math.max(...fresh.map((cell) => cell.row)));
      }
      const visible = wave.cells.filter(
        (cell) =>
          cell.phase === 'impact' || cell.row === launchRows.get(offset + cell.ticks - windup),
      );
      assert.ok(visible.length);
      if (turn === 5 && offset === windup + delay + 2)
        assert.deepEqual(
          new Set(visible.map((c) => c.green ?? wave.green)),
          new Set([true, false]),
        );
      check(wave, visible);
    }
  }
});

test('persistent ground rings and sigils stay on the same road tile between ticks and across bridge spans', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const renderEffects = createRaidEffects(scene);
  const match = new RaidMatch(['hammer', 'abyss', 'longshot', 'freesia']);
  while (match.tick < 38) match.step();
  const aim = { x: 0.8, z: 7 };
  const roadZ = aim.z + raidRoadTravel(match.tick);
  const casters = match.combatants.filter((runner) => runner.hero !== 'hammer');
  for (const caster of casters)
    assert.ok(match.cast(caster.slot, caster.hero === 'freesia' ? 0 : 1, aim));
  for (const now of [38, 38.5, 38.5, 40, 53, 66, 67, 68]) {
    while (match.tick < Math.floor(now)) match.step();
    renderEffects(match, now - match.tick);
    const pollenVisible = now < 67;
    const pollenRings = scene.meshes.filter((m) => m.name === 'ground pulse ring' && m.isEnabled());
    assert.equal(pollenRings.length, pollenVisible ? 3 : 0);
    for (const ring of pollenRings) {
      assert.equal(ring.position.x, aim.x);
      assert.ok(Math.abs(ring.position.z + raidRoadTravel(now) - roadZ) < 1e-6);
      assert.ok(ring.scaling.x <= 6);
    }
    for (const caster of casters.filter(({ hero }) => hero !== 'freesia')) {
      const parts =
        caster.hero === 'longshot'
          ? [['raid impact rim', 'Longshot skill arrow']]
          : [
              ['raid ground sigil', caster.hero + ' particle ink'],
              ['raid impact rim', caster.hero + ' rim ink'],
            ];
      for (const [name, material] of parts) {
        const part = scene.meshes.find(
          (mesh) => mesh.name === name && mesh.isEnabled() && mesh.material?.name === material,
        );
        assert.ok(part, caster.hero + ' ' + name);
        assert.equal(part.position.x, aim.x);
        assert.ok(Math.abs(part.position.z + raidRoadTravel(now) - roadZ) < 1e-6);
      }
    }
    const lights = scene.meshes.filter((m) => m.name === 'raid field light' && m.isEnabled());
    assert.equal(
      lights.length,
      pollenVisible ? 2 : 1,
      'the vortex remains after the pollen flash ends',
    );
    for (const light of lights) {
      assert.equal(light.position.x, aim.x);
      assert.ok(Math.abs(light.position.z + raidRoadTravel(now) - roadZ) < 1e-6);
      assert.ok(light.scaling.x <= 12, 'soft light stays inside the six metre radius');
    }
  }
  const meshCount = scene.meshes.length;
  renderEffects(match, 0, [], 0, true);
  assert.ok(!scene.meshes.some((m) => m.name === 'raid field light' && m.isEnabled()));
  assert.ok(scene.meshes.some((m) => m.name === 'raid impact rim' && m.isEnabled()));
  renderEffects(match, 0);
  assert.equal(scene.meshes.length, meshCount, 'toggling motion reuses the field lights');
});
