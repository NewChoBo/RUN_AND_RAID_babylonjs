import assert from 'node:assert/strict';
import test from 'node:test';
import { NullEngine, Scene } from '@babylonjs/core';
import { combatAccentDraws } from '#presentation/combat/effects/combat-accent-draws.ts';
import { combatEffectDraws } from '#presentation/combat/effects/combat-effect-draws.ts';
import { combatSharedDraws } from '#presentation/combat/effects/combat-shared-draws.ts';
import { statusMarkDraws } from '#presentation/combat/effects/status/status-marks.ts';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { usesSteering } from '../../../src/game/combat/skills/skill-input.ts';
import { ORIGINAL_HERO_IDS } from '../../../src/game/heroes/hero-id.ts';
import { heroSkill } from '../../../src/game/heroes/hero-catalog.ts';
import { raidGroundPointAfter } from '../../../src/game/raid/movement/runner-motion.ts';
import { RAID_FRONT_Z, RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { createCombatEffects } from '../../../src/platform/browser/babylon/effects/combat-effects.ts';

// A skill's effect shows the circle it hits: the widest ground boundary each renderer draws is the
// radius the rules used, to within the thickness of a rim.
const tolerance = 0.07;
const boundary = /rim|ring|field light|footprint|dome|wave|blast/i;
const decoration = /status|sword wave|particle|streak|crack|placement/i;

/** Casts one skill beside a rival and returns the radius it hit with and the widest boundary drawn. */
function measure(hero, shield, skill) {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const babylon = createCombatEffects(scene, raidEffectSpace);
  const match = new RaidMatch([hero, 'theresa', 'flare', 'jade'], undefined, [], {
    2: { hp: 10000 },
  });
  const [player, ally, target, other] = match.combatants;
  for (const runner of match.combatants) runner.basic = 10000;
  const cast = (key) => {
    const rule = heroSkill(hero, key);
    if (rule.kind === 'target') return match.cast(0, key, target.slot);
    if (rule.kind === 'ward') return match.cast(0, key, 0);
    if (rule.kind === 'field' || rule.kind === 'leap')
      return match.cast(0, key, { x: target.x, z: target.z });
    if (rule.kind === 'direction' && !usesSteering(rule))
      return match.cast(0, key, { dx: 0, dz: 1 });
    return match.cast(0, key);
  };
  const step = (ticks) => {
    for (let i = 0; i < ticks; i++) match.step(3);
  };
  player.rage = 100;
  if (shield) {
    cast(3);
    step(player.cooldowns[3]);
    player.rage = 100;
  }
  const z = RAID_FRONT_Z - 4;
  Object.assign(player, { x: 0, z });
  Object.assign(ally, { x: -5, z });
  Object.assign(target, { x: 0, z: z + 2 });
  Object.assign(other, { x: 5, z: z + 2 });
  if (hero === 'froze' && skill === 1 && cast(0)) step(22);
  if (heroSkill(hero, skill).requiresJump) {
    match.jump(0);
    step(3);
  }
  let radius = match.skillRange(0, skill).radius;
  const result = { radius: 0, shared: 0, babylon: 0, custom: false };
  if (!cast(skill)) {
    engine.dispose();
    return result;
  }
  for (let tick = 0; tick <= 150; tick++) {
    for (const impact of match.areaImpacts)
      if (impact.slot === 0 && impact.skill === skill) radius = Math.max(radius, impact.radius);
    const cue = match.actions.findLast((action) => action.slot === 0 && action.skill === skill);
    if (cue?.fx === 'custom' || cue?.footprint?.halfAngle !== undefined) result.custom = true;
    if (cue?.footprint) radius = Math.max(radius, cue.footprint.radius);
    babylon(match, 0);
    const frame = {
      view: match,
      subtick: 0,
      positions: match.combatants.map((runner) => ({ x: runner.x, z: runner.z })),
      height: () => 0,
      camera: { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } },
      reducedMotion: false,
      homing: raidEffectSpace.homing,
      groundPointAfter: raidGroundPointAfter,
    };
    // Every renderer draws the accents and the shared effects: Babylon over its own meshes, the
    // rest over the fallback.
    const marks = new Set(
      statusMarkDraws({ ...frame, viewerTeam: player.team }).map((draw) => JSON.stringify(draw)),
    );
    const widest = (draws) => {
      let widest = 0;
      for (const draw of draws) {
        if ((draw.kind !== 'ring' && draw.kind !== 'disc') || draw.ink.opacity < 0.02) continue;
        // The marks of the statuses a skill leaves show the statuses, not its reach.
        if (marks.has(JSON.stringify(draw))) continue;
        const extent = draw.kind === 'ring' ? draw.radius + (draw.thickness ?? 0) / 2 : draw.radius;
        widest = Math.max(widest, extent);
      }
      return widest;
    };
    const accents = Math.max(
      widest(combatAccentDraws(frame)),
      widest(combatSharedDraws({ ...frame, viewerTeam: player.team })),
    );
    result.shared = Math.max(result.shared, accents, widest(combatEffectDraws(frame)));
    result.babylon = Math.max(result.babylon, accents);
    for (const mesh of scene.meshes) {
      if (!mesh.isEnabled() || mesh.visibility < 0.02 || !mesh.getTotalVertices()) continue;
      if (!boundary.test(mesh.name) || decoration.test(mesh.name)) continue;
      mesh.computeWorldMatrix(true);
      const box = mesh.getBoundingInfo().boundingBox;
      // A round light on a square that turns about the vertical is no wider for turning: measure
      // it in its own frame. The corners of the square carry no light.
      const half = mesh.parent
        ? box.extendSizeWorld
        : { x: box.extendSize.x * mesh.scaling.x, z: box.extendSize.z * mesh.scaling.z };
      result.babylon = Math.max(result.babylon, Math.min(half.x, half.z));
    }
    match.step(3);
  }
  engine.dispose();
  result.radius = radius;
  return result;
}

test('every circular skill draws its boundary at the radius it hits, in both renderers', () => {
  let checked = 0;
  for (const hero of ORIGINAL_HERO_IDS)
    for (const shield of hero === 'magnus' ? [false, true] : [false])
      for (const skill of [0, 1, 2, 3]) {
        const { radius, shared, babylon, custom } = measure(hero, shield, skill);
        // A hero's own module draws turrets and their blasts; a sector is outlined, not ringed.
        if (!radius || custom) continue;
        checked++;
        const name = `${hero}${shield ? ' (shield)' : ''} skill ${skill}, radius ${radius}`;
        for (const [renderer, extent] of [
          ['the shared draw list', shared],
          ['Babylon', babylon],
        ])
          assert.ok(
            Math.abs(extent / radius - 1) <= tolerance,
            `${name}: ${renderer} draws its widest boundary at ${extent.toFixed(2)} m`,
          );
      }
  assert.ok(checked >= 30, `${checked} circular skills checked`);
});
