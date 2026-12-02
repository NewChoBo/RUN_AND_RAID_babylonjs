import type { CombatView } from '#game/combat/combat-match.ts';
import {
  Color3,
  FresnelParameters,
  MeshBuilder,
  Quaternion,
  StandardMaterial,
  Vector3,
  type Mesh,
  type Scene,
} from '@babylonjs/core';
import { heroKit, type HeroKit } from '#game/raid/heroes/hero-id.ts';
import type { Skill } from '#game/raid/raid-view.ts';
import { raidRunnerHeight } from '#game/raid/movement/runner-motion.ts';
import {
  raidHomingAimPoint,
  raidHomingShotPosition,
} from '#game/raid/combat/projectiles/raid-homing-shots.ts';
import { appearance } from '../actors/hero-appearance.ts';
import { createArrow } from '../../effects/arrow.ts';
import { createFlyingBlade } from './raid-blade-wave.ts';
import { createDrizzHand } from '../../../../features/raid/characters/drizz/raid-drizz-hand.ts';
import { createDrizzMist } from '../../../../features/raid/characters/drizz/raid-drizz-mist.ts';
import { longshotArrowPalette } from '../../../../features/raid/characters/longshot/arrow-palette.ts';
import { createFlightLights } from './raid-flight-lights.ts';
import { raidLightMaterial } from './raid-light-sprite.ts';
import { raidColors, raidMaterial } from './raid-material.ts';

// The original skill icons show a dark sphere with a violet rim and a hot orange fireball.
function orbMaterial(scene: Scene, name: string, rim: string, center: string) {
  const material = new StandardMaterial(name, scene);
  material.disableLighting = true;
  material.emissiveColor = Color3.White();
  material.emissiveFresnelParameters = new FresnelParameters({
    leftColor: Color3.FromHexString(rim),
    rightColor: Color3.FromHexString(center),
    power: 3,
  });
  return material;
}

const arrowHeight = 0.95;

function createLongshotLaser(scene: Scene) {
  const palette = longshotArrowPalette(scene);
  const line = (name: string, material: StandardMaterial) => {
    const mesh = MeshBuilder.CreateBox(name, { size: 1 }, scene);
    mesh.isPickable = false;
    material.disableLighting = true;
    material.disableDepthWrite = true;
    mesh.material = material;
    return mesh;
  };
  return {
    core: line('Longshot laser trail', palette.laser),
    glow: line('Longshot laser halo', palette.laserGlow),
  };
}

export function createFlyingShots(
  scene: Scene,
  light: (kit: HeroKit, skill: Skill) => StandardMaterial,
) {
  const bodies: Mesh[] = [],
    arrows: Mesh[] = [],
    basics: Mesh[] = [],
    basicRounds: Mesh[] = [];
  const lights = createFlightLights(scene, 'orb flight light');
  const arrowWake = createFlightLights(scene, 'Longshot arrow wake');
  const down = Vector3.Down();
  const direction = new Vector3();
  const basicInks = new Map<HeroKit, StandardMaterial>();
  const handMist = createDrizzMist(scene, 'Drizz flying hand mist');
  const waves: ReturnType<typeof createFlyingBlade>[] = [];
  const hands: ReturnType<typeof createDrizzHand>[] = [];
  const lasers: ReturnType<typeof createLongshotLaser>[] = [];
  let arrowSource: Mesh | undefined;
  let darkOrb: StandardMaterial | undefined,
    fireball: StandardMaterial | undefined,
    brass: StandardMaterial | undefined;

  return (view: CombatView, subtick: number, reducedMotion = false) => {
    let bodyCount = 0,
      arrowCount = 0,
      basicCount = 0,
      basicRoundCount = 0,
      waveCount = 0,
      handCount = 0,
      laserCount = 0;
    const active = view.projectiles,
      ended = view.endedProjectiles;
    const now = view.tick + subtick;
    for (const shot of view.homingShots) {
      if (shot.skill === 'basic') {
        const kit = heroKit(shot.hero);
        const position = raidHomingShotPosition(shot, view.runners, view.tick, subtick);
        const target =
          shot.launchTick === view.tick
            ? (raidHomingAimPoint(shot, view.runners, view.tick, subtick) ?? position)
            : position;
        direction.set(
          target.x - shot.previous.x,
          target.height - shot.previous.height,
          target.z - shot.previous.z,
        );
        if (!direction.lengthSquared()) direction.set(0, 0, 1);
        if (kit === 'longshot') {
          arrowSource ??= createArrow(scene);
          const arrow = (basics[basicCount++] ??= arrowSource.clone('Longshot basic arrow'));
          arrow.material = longshotArrowPalette(scene).basic;
          arrow.position.set(position.x, position.height, position.z);
          Quaternion.FromUnitVectorsToRef(
            down,
            direction.normalize(),
            (arrow.rotationQuaternion ??= Quaternion.Identity()),
          );
          arrow.setEnabled(true);
        } else {
          const body = (basicRounds[basicRoundCount++] ??= MeshBuilder.CreateSphere(
            'basic projectile',
            { diameter: 1, segments: 12 },
            scene,
          ));
          const bullet = kit === 'vallet' || kit === 'hof';
          let ink = basicInks.get(kit);
          if (!ink) {
            ink = raidMaterial(
              scene,
              kit + ' basic projectile',
              bullet ? '#ffce78' : raidColors[kit],
              0.7,
            );
            basicInks.set(kit, ink);
          }
          body.material = ink;
          body.isPickable = false;
          body.position.set(position.x, position.height, position.z);
          body.scaling.set(0.24, 0.24, bullet ? 0.5 : 0.28);
          body.rotation.y = Math.atan2(direction.x, direction.z);
          body.setEnabled(true);
        }
      } else if (shot.hero === 'vallet' && shot.skill === 0 && shot.impactTick === null) {
        const { x, z, height } = raidHomingShotPosition(shot, view.runners, view.tick, subtick);
        lights.draw(x, height, z, 0.64, 0.95, raidLightMaterial(scene, '#ffcf7a'));
      }
    }
    for (const hit of view.healthChanges) {
      if (hit.from === null || hit.skill !== 0 || (hit.amount >= 0 && !hit.absorbed)) continue;
      if (view.runners[hit.from]?.hero !== 'vallet') continue;
      const age = now - hit.tick;
      if (age >= 7 || age < 0) continue;
      lights.draw(
        hit.x,
        hit.elevation + 0.9,
        hit.z,
        0.75 + age * 0.14,
        1 - age / 7,
        raidLightMaterial(scene, '#ffb267'),
      );
    }
    for (const cue of view.actions) {
      const trace = cue.flightTrace;
      if (trace && cue.skill === 3 && heroKit(cue.hero) === 'longshot') {
        const age = now - trace.tick;
        const length = Math.min(trace.stop?.distance ?? trace.range, age * trace.metresPerTick);
        const end = trace.stop?.tick ?? trace.tick + Math.ceil(trace.range / trace.metresPerTick);
        const sinceEnd = Math.max(0, now - end);
        const opacity = 1 - sinceEnd / Math.max(1, trace.fadeTicks);
        if (length > 0 && opacity > 0) {
          const laser = (lasers[laserCount++] ??= createLongshotLaser(scene));
          const { core, glow } = laser;
          core.position.set(
            trace.from.x + trace.dx * length * 0.5,
            arrowHeight,
            trace.from.z + trace.dz * length * 0.5,
          );
          core.rotation.y = Math.atan2(trace.dx, trace.dz);
          core.scaling.set(0.045, 0.045, length);
          core.visibility = opacity;
          core.setEnabled(true);
          glow.position.copyFrom(core.position);
          glow.rotation.y = core.rotation.y;
          glow.scaling.set(0.15, 0.15, length);
          glow.visibility = opacity * 0.32;
          glow.setEnabled(true);
        }
      }
      if (cue.hero !== 'vallet' || cue.skill !== 3 || cue.releaseTick === undefined) continue;
      if (cue.cancelledAt !== undefined && cue.cancelledAt <= now) continue;
      const runner = view.runners[cue.slot];
      if (!runner || runner.respawn) continue;
      const sinceRelease = now - cue.releaseTick;
      if (sinceRelease >= 3) continue;
      const charging = sinceRelease < 0;
      const progress = (now - cue.tick) / (cue.releaseTick - cue.tick);
      const intensity = charging ? 0.28 + 0.42 * progress : 1 - sinceRelease / 3;
      const yaw = Math.atan2(cue.to.x - cue.from.x, cue.to.z - cue.from.z);
      lights.draw(
        runner.x + 0.65 * Math.sin(yaw),
        raidRunnerHeight(runner, subtick) + 1.25,
        runner.z + 0.65 * Math.cos(yaw),
        charging ? 0.4 + 0.28 * progress : 1.2,
        intensity,
        raidLightMaterial(scene, '#ffcb7c'),
      );
    }
    for (let i = 0; i < active.length + ended.length; i++) {
      const p = active[i] ?? ended[i - active.length]!;
      const kit = heroKit(p.hero),
        form = appearance[kit].projectile?.[p.skill];
      const advance = Math.min(p.remaining, p.metersPerTick * subtick);
      const x = p.x + p.dx * advance,
        z = p.z + p.dz * advance,
        yaw = Math.atan2(p.dx, p.dz);
      if (form === 'horizontal' || form === 'upright' || form === 'cross') {
        const wave = (waves[waveCount++] ??= createFlyingBlade(scene));
        wave.draw(form, x, z, yaw, p.attack.flight.contact.halfWidth);
        continue;
      }
      if (form === 'arrow') {
        arrowSource ??= createArrow(scene);
        const arrow = (arrows[arrowCount++] ??= arrowSource.clone('raid flying arrow'));
        arrow.setEnabled(true);
        const palette = kit === 'longshot' ? longshotArrowPalette(scene) : undefined;
        const ultimate = kit === 'longshot' && p.skill === 3;
        arrow.material = ultimate ? palette!.ultimate : (palette?.skill ?? light(kit, p.skill));
        arrow.position.set(x, arrowHeight, z);
        arrow.rotation.set(-Math.PI / 2, yaw, 0);
        // Keep the shaft and arrowhead readable when the point is facing the chase camera.
        if (palette) {
          arrow.scaling.setAll(1);
          if (!reducedMotion && p.remaining > 0) {
            const trail = Math.min(0.7, p.attack.flight.reach - p.remaining + advance);
            if (trail > 0 || ultimate)
              arrowWake.draw(
                x - p.dx * trail,
                arrowHeight,
                z - p.dz * trail,
                ultimate ? 1.28 : 0.48,
                ultimate ? 0.9 : 0.65,
                ultimate ? palette.ultimateWake : palette.wake,
              );
          }
        } else {
          const size = p.skill === 3 ? 1.6 : 1;
          arrow.scaling.set(2.2 * size, size, 2.2 * size);
        }
        continue;
      }
      if (form === 'hand') {
        const hand = (hands[handCount++] ??= createDrizzHand(scene));
        if (hand.draw(p.hero, x, z, yaw)) {
          if (!reducedMotion)
            handMist.draw(
              x,
              1,
              z,
              yaw,
              p.attack.flight.reach - p.remaining + advance,
              view.tick + subtick,
            );
          continue;
        }
      }
      const body = (bodies[bodyCount++] ??= MeshBuilder.CreateSphere(
        'raid projectile',
        { diameter: 1, segments: 12 },
        scene,
      ));
      body.isPickable = false;
      body.setEnabled(true);
      body.position.set(x, 1, z);
      body.rotation.y = yaw;
      if (form === 'orb') {
        body.scaling.setAll(0.72);
        body.material = darkOrb ??= orbMaterial(scene, 'Abyss dark orb', '#ECB6FF', '#301445');
      } else if (form === 'fireball') {
        body.scaling.set(0.65, 0.65, 0.85);
        body.material = fireball ??= orbMaterial(scene, 'Flare fireball', '#FF6622', '#FFE99E');
      } else if (form === 'pellet' || form === 'slug') {
        const width = form === 'slug' ? 0.38 : 0.24;
        body.scaling.set(width, width, form === 'slug' ? 1.25 : 0.65);
        body.material = brass ??= raidMaterial(scene, 'Vallet shot', '#FFCE78', 0.75);
      } else {
        body.scaling.set(0.32, 0.32, 0.7);
        body.material = light(kit, p.skill);
      }
      if (form === 'fireball' || form === 'orb') {
        const fire = form === 'fireball';
        const phase = (view.tick + subtick) * 0.28 + p.caster;
        const ripple = reducedMotion ? 0 : Math.sin(phase);
        lights.draw(
          x,
          1,
          z,
          (fire ? 1.7 : 1.6) + 0.09 * ripple,
          fire ? 0.82 : 0.68,
          raidLightMaterial(scene, fire ? '#ff751f' : '#ad5aff'),
        );
        // Wake follows the shot's bearing even when fired back at the camera. The dark core stays clear.
        if (fire && !reducedMotion && p.remaining > 0) {
          const trail = Math.min(0.78, p.attack.flight.reach - p.remaining + advance);
          const bend = 0.07 * ripple * trail;
          lights.draw(
            x - p.dx * trail + p.dz * bend,
            1 + 0.16 * trail,
            z - p.dz * trail - p.dx * bend,
            1.04 + 0.1 * ripple,
            0.58 * Math.min(1, trail / 0.45),
            raidLightMaterial(scene, '#ff902f', 'haze'),
          );
        }
      }
    }
    lights.end();
    arrowWake.end();
    handMist.end();
    for (let i = bodyCount; i < bodies.length; i++) bodies[i]!.setEnabled(false);
    for (let i = arrowCount; i < arrows.length; i++) arrows[i]!.setEnabled(false);
    for (let i = basicCount; i < basics.length; i++) basics[i]!.setEnabled(false);
    for (let i = basicRoundCount; i < basicRounds.length; i++) basicRounds[i]!.setEnabled(false);
    for (let i = waveCount; i < waves.length; i++) waves[i]!.hide();
    for (let i = handCount; i < hands.length; i++) hands[i]!.hide();
    for (let i = laserCount; i < lasers.length; i++) {
      lasers[i]!.core.setEnabled(false);
      lasers[i]!.glow.setEnabled(false);
    }
  };
}
