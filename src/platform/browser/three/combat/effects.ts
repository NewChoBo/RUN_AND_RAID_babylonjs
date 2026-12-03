import { threeX } from '../game-coordinates.ts';
import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  RingGeometry,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Camera,
  type Scene,
} from 'three';
import { combatAttackEffect } from '#content/combat/attack-effects.ts';
import { attackColors, longshotEffectColors as longshot } from '#content/combat/effect-colors.ts';
import { impactOutcome } from '#game/combat/pawn-feedback.ts';
import { impactFragments, impactBurstDuration } from '#presentation/combat/impact-shape.ts';
import type { CombatPoint } from '#game/combat/combat-state.ts';
import {
  groundPulseCenter,
  groundPulseLight,
  visibleActionEffect,
} from '#presentation/combat/action-effects.ts';
import { projectileAdvance, visibleProjectileTrace } from '#presentation/combat/projectile-view.ts';
import { createFxHomingSampler, fixedGroundPoint } from '#presentation/combat/effect-space.ts';
import { airArrowPath, sampleAirVolleyArrow } from '#presentation/combat/air-volley.ts';
import { contactBurstLights, contactLight } from '#presentation/combat/burst-light.ts';
import { sampleAreaImpactRim } from '#presentation/combat/area-impact-rim.ts';
import { longshotFx } from '#content/combat/hero-fx/longshot.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import { createLightPools } from './light-pools.ts';

type GroundPointAfter = (point: CombatPoint, ticks: number, tickRate?: number) => CombatPoint;
const volley = longshotFx.skills.e.airVolley;

function effectPool(scene: Scene, geometry: BufferGeometry, signal: AbortSignal) {
  const meshes: Mesh<BufferGeometry, MeshBasicMaterial>[] = [];
  let count = 0;
  signal.addEventListener(
    'abort',
    () => {
      geometry.dispose();
      for (const mesh of meshes) mesh.material.dispose();
    },
    { once: true },
  );
  return {
    draw(color: string, opacity: number) {
      let mesh = meshes[count];
      if (!mesh) {
        mesh = new Mesh(geometry, new MeshBasicMaterial({ transparent: true, depthWrite: false }));
        meshes.push(mesh);
        scene.add(mesh);
      }
      count++;
      mesh.visible = true;
      mesh.material.color.set(color);
      mesh.material.opacity = opacity;
      return mesh;
    },
    finish() {
      for (let i = count; i < meshes.length; i++) meshes[i]!.visible = false;
      count = 0;
    },
  };
}

export function createCombatEffects(
  scene: Scene,
  signal: AbortSignal,
  homing = createFxHomingSampler(),
  groundPointAfter: GroundPointAfter = fixedGroundPoint,
) {
  const lights = createLightPools(scene, signal);
  const rims = effectPool(scene, new RingGeometry(0.96, 1, 48).rotateX(-Math.PI / 2), signal);
  const flashes = effectPool(scene, new SphereGeometry(1, 12, 8), signal);
  const shards = effectPool(scene, new OctahedronGeometry(1), signal);
  const trails = effectPool(scene, new CylinderGeometry(1, 1, 1, 6), signal);
  const arrows = effectPool(scene, new ConeGeometry(0.12, 0.66, 5), signal);
  const hammers = effectPool(scene, new BoxGeometry(0.45, 0.22, 0.29), signal);
  const up = new Vector3(0, 1, 0);
  const direction = new Vector3();
  const facing = new Vector3();
  const right = new Vector3();
  const rise = new Vector3();
  const location = (point: CombatPoint, y: number) => new Vector3(threeX(point.x), y, point.z);

  function streak(from: Vector3, to: Vector3, color: string, opacity: number, width: number) {
    direction.subVectors(to, from);
    const length = direction.length();
    if (length < 0.001) return;
    const mesh = trails.draw(color, opacity);
    mesh.position.copy(from).lerp(to, 0.5);
    mesh.scale.set(width, length, width);
    mesh.quaternion.setFromUnitVectors(up, direction.multiplyScalar(1 / length));
  }
  function arrow(point: Vector3, dx: number, dy: number, dz: number, color: string, opacity = 1) {
    direction.set(dx, dy, dz);
    if (!direction.lengthSq()) direction.z = 1;
    const mesh = arrows.draw(color, opacity);
    mesh.position.copy(point);
    mesh.scale.setScalar(1);
    mesh.quaternion.setFromUnitVectors(up, direction.normalize());
  }
  function rim(point: CombatPoint, radius: number, color: string, opacity: number, height = 0.055) {
    if (radius <= 0 || opacity <= 0) return;
    const mesh = rims.draw(color, opacity);
    mesh.position.set(threeX(point.x), height, point.z);
    mesh.scale.setScalar(radius);
  }

  return (
    view: CombatView,
    subtick: number,
    positions: readonly CombatPoint[],
    height: (slot: number) => number,
    camera: Camera,
    reducedMotion: boolean,
    roadTick = view.tick + subtick,
  ) => {
    const now = view.tick + subtick;
    for (const action of view.actions) {
      if (action.flightTrace && action.hero === 'longshot' && action.skill === 3) {
        const trace = action.flightTrace;
        const sample = visibleProjectileTrace(trace, now);
        if (sample) {
          const { length, opacity } = sample;
          const from = location(trace.from, action.fromY);
          const to = from.clone().add(new Vector3(threeX(trace.dx * length), 0, trace.dz * length));
          streak(from, to, longshot.trail, 0.45 * opacity, 0.16);
          streak(from, to, longshot.beam, opacity, 0.052);
        }
      }
      const effect = visibleActionEffect(view, action, now);
      if (!effect) continue;
      const { age, duration } = effect;
      const radius = action.footprint?.radius ?? 0;
      const fade = 1 - age / duration;
      const tickRate = view.runners[action.slot]!.tickRate;
      const pulse = groundPulseLight(effect, reducedMotion, tickRate);
      if (pulse) {
        const { x, z } = groundPulseCenter(effect, roadTick, groundPointAfter, tickRate);
        const ground = { color: pulse.color, pattern: pulse.pattern, roughness: pulse.roughness };
        if (pulse.cracks)
          lights.cracks(x, z, pulse.cracks.radius, pulse.cracks.color, pulse.cracks.opacity);
        lights.flat(x, z, 0.065, pulse.diameter, pulse.opacity, ground);
        const rimColor = pulse.impactColor ?? pulse.color;
        for (const ring of pulse.rings ?? [])
          lights.ring(
            x,
            z,
            ring.height,
            ring.radius,
            ring.thickness ?? 0.014,
            ring.color ?? rimColor,
            ring.opacity,
          );
        if (!pulse.rings) rim({ x, z }, radius, rimColor, 0.65 * fade);
        if (pulse.dome)
          lights.dome(
            x,
            z,
            pulse.dome.radius,
            pulse.dome.height,
            pulse.dome.color,
            pulse.dome.opacity,
          );
        if (pulse.flash)
          lights.sprite(
            x,
            pulse.flash.height,
            z,
            pulse.flash.width,
            pulse.flash.width,
            pulse.flash.opacity,
            pulse.flash,
            pulse.flash.rotation,
          );
        const streakInk = pulse.streakColor && {
          color: pulse.streakColor,
          pattern: pulse.streakPattern!,
          roughness: pulse.streakRoughness,
        };
        if (streakInk)
          for (const streak of pulse.streaks)
            lights.sprite(
              x + streak.x,
              streak.y,
              z + streak.z,
              streak.width,
              streak.height,
              streak.opacity,
              streakInk,
            );
        if (pulse.column)
          lights.sprite(
            x,
            pulse.column.height / 2,
            z,
            pulse.column.width,
            pulse.column.height,
            pulse.column.opacity,
            pulse.column,
          );
        const particleInk = {
          color: pulse.particleColor,
          pattern: pulse.particlePattern,
          roughness: pulse.particleRoughness,
        };
        for (const particle of pulse.particles)
          lights.sprite(
            x + particle.x,
            particle.y,
            z + particle.z,
            particle.width,
            particle.width,
            particle.opacity,
            particleInk,
          );
        continue;
      }
      if (action.fx === 'hammerSlam' && action.impactOrigin) {
        rim(action.impactOrigin, radius, '#ffd17a', 0.9 * fade);
        rim(action.impactOrigin, radius * Math.min(1, 0.3 + age / 8), '#ffd17a', fade);
      } else if (action.fx === 'hammerLeap' && action.phase === 'ground') {
        rim(action.to, radius, '#ffd17a', fade);
      } else if (action.fx === 'arrowRain') {
        const center = action.to;
        rim(center, radius, longshot.arrow, fade);
        for (let i = 0; i < 9; i++) {
          const progress = ((age + i * 7) % 15) / 15;
          const angle = i * 2.4;
          const distance = radius * Math.sqrt((i + 0.5) / 9);
          const point = {
            x: center.x + Math.cos(angle) * distance,
            z: center.z + Math.sin(angle) * distance,
          };
          const ground = location(point, 0.08);
          const tip = ground.clone().add(new Vector3(0, 4 * (1 - progress), 0));
          arrow(tip, 0, -1, 0, longshot.arrow, fade);
          streak(tip, tip.clone().add(new Vector3(0, 0.8, 0)), longshot.trail, 0.4 * fade, 0.045);
        }
      }
    }
    for (const runner of view.runners) {
      if (!runner.respawn && runner.spin) {
        const point = positions[runner.slot] ?? runner;
        const color = attackColors[combatAttackEffect(runner.hero, runner.spin.skill).visual];
        rim(point, runner.spin.radius, color, 0.7);
        const rotation = now * 0.26;
        const altitude = height(runner.slot);
        for (let i = 0; i < 3; i++) {
          const angle = rotation + (i * Math.PI * 2) / 3;
          const x = point.x + runner.spin.radius * Math.sin(angle);
          const z = point.z + runner.spin.radius * Math.cos(angle);
          const previous = {
            x: point.x + runner.spin.radius * Math.sin(angle - 0.7),
            z: point.z + runner.spin.radius * Math.cos(angle - 0.7),
          };
          streak(
            location(previous, altitude + 0.8),
            location({ x, z }, altitude + 0.8),
            color,
            0.68,
            0.085,
          );
        }
      }
      for (const shot of runner.heroView.airArrows ?? []) {
        const age = now - shot.tick;
        const path = airArrowPath(shot, age, roadTick, groundPointAfter, runner.tickRate);
        const sample = sampleAirVolleyArrow(volley, age, path, reducedMotion);
        if (!sample) continue;
        const { from, end } = path;
        arrow(
          location(sample.arrow, sample.arrow.y),
          threeX(end.x - from.x),
          end.y - from.y,
          end.z - from.z,
          longshot.arrow,
          sample.arrow.opacity,
        );
        for (const light of sample.beam)
          lights.sprite(
            light.x,
            light.y,
            light.z,
            light.width,
            light.height,
            light.opacity,
            sample.beamInk,
          );
        if (sample.glow)
          lights.flat(
            sample.glow.x,
            sample.glow.z,
            0.07,
            sample.glow.width,
            sample.glow.opacity,
            sample.glowInk,
          );
        for (const blade of sample.blades)
          lights.sprite(
            blade.x,
            blade.y,
            blade.z,
            blade.width,
            blade.height,
            blade.opacity,
            sample.splayInk,
            blade.rotation,
          );
      }
    }
    for (const impact of view.areaImpacts) {
      const runner = view.runners[impact.slot];
      if (!runner) continue;
      // Same rim style, strength and road anchor as the Babylon area rim.
      const sample = sampleAreaImpactRim(
        runner.hero,
        impact.skill,
        (now - impact.tick) / runner.tickRate,
      );
      if (!sample) continue;
      rim(
        groundPointAfter(impact, Math.max(0, roadTick - impact.tick), runner.tickRate),
        impact.radius,
        sample.color ?? attackColors[combatAttackEffect(runner.hero, impact.skill).visual],
        sample.opacity,
      );
    }
    for (const shot of view.projectiles) {
      const travel = projectileAdvance(shot, subtick);
      const point = {
        x: shot.x + shot.dx * travel,
        z: shot.z + shot.dz * travel,
      };
      const trace = shot.trace && view.actions.find((action) => action.flightTrace === shot.trace);
      const altitude = trace?.fromY ?? 0.95;
      const tip = location(point, altitude);
      const color =
        shot.hero === 'longshot'
          ? shot.skill === 3
            ? longshot.ultimate
            : longshot.arrow
          : attackColors[combatAttackEffect(shot.hero, shot.skill).visual];
      if (shot.hero === 'longshot') arrow(tip, threeX(shot.dx), 0, shot.dz, color);
      else {
        const mesh = flashes.draw(color, 0.95);
        mesh.position.copy(tip);
        mesh.scale.setScalar(0.19);
      }
      streak(
        location({ x: point.x - shot.dx * 1.05, z: point.z - shot.dz * 1.05 }, altitude),
        tip,
        shot.hero === 'longshot' ? longshot.trail : color,
        0.5,
        0.055,
      );
    }
    for (const shot of view.homingShots) {
      if (shot.impactTick !== null) continue;
      const point = homing.sample(shot, view.runners, view.tick, subtick);
      const tip = location(point, point.height);
      if (shot.hero === 'longshot') {
        arrow(
          tip,
          threeX(point.x - shot.previous.x),
          point.height - shot.previous.height,
          point.z - shot.previous.z,
          longshot.basic,
        );
      } else if (shot.hero === 'hammer' && shot.skill === 3) {
        const mesh = hammers.draw('#ffd17a', 1);
        mesh.position.copy(tip);
        mesh.rotation.set(now * 0.48, now * 0.22, 0.3);
        streak(location(shot.previous, shot.previous.height), tip, '#ffd17a', 0.55, 0.11);
      } else {
        const color = attackColors[combatAttackEffect(shot.hero, shot.skill).visual];
        const mesh = flashes.draw(color, 0.9);
        mesh.position.copy(tip);
        mesh.scale.setScalar(0.17);
      }
    }
    camera.getWorldDirection(facing);
    right.crossVectors(facing, up).normalize();
    rise.crossVectors(right, facing);
    for (const hit of view.healthChanges) {
      const outcome = impactOutcome(hit);
      if (!outcome || hit.visual === 'heal' || hit.visual === 'support') continue;
      const age = now - hit.tick;
      // Skill contact lights come from the same shared sample and placement as Babylon.
      const source = hit.from === null ? undefined : view.runners[hit.from];
      const skillContact = contactLight(hit, source?.hero, age, reducedMotion);
      if (skillContact) {
        const point = groundPointAfter(hit, Math.max(0, roadTick - hit.tick));
        const onRunner = typeof hit.target === 'number';
        for (const sample of contactBurstLights(hit, point, source, onRunner, skillContact))
          lights.sprite(
            sample.x,
            sample.y,
            sample.z,
            sample.width,
            sample.width,
            sample.opacity,
            sample,
            sample.rotation,
          );
        if (skillContact.only) continue;
      }
      const duration = impactBurstDuration(hit.visual);
      if (age < 0 || age >= duration) continue;
      const life = age / duration;
      const opacity = Math.min(1, (1 - life) * 2);
      const size = reducedMotion ? 0.95 : 0.55 + 1.05 * Math.sin((life * Math.PI) / 2);
      const color = outcome === 'damage' ? attackColors[hit.visual] : '#74cef5';
      const contact = location(hit, hit.elevation + 0.85);
      if (hit.visual === 'physical') {
        for (const { angle, width, height } of impactFragments(hit.visual)) {
          const mesh = shards.draw(color, opacity);
          const angleAtFrame = angle + (reducedMotion ? 0 : life * 0.17);
          mesh.position
            .copy(contact)
            .addScaledVector(right, 0.34 * size * Math.sin(angleAtFrame))
            .addScaledVector(rise, 0.34 * size * Math.cos(angleAtFrame));
          mesh.scale.set(size * width, size * height, size * width);
          direction
            .copy(right)
            .multiplyScalar(Math.sin(angleAtFrame))
            .addScaledVector(rise, Math.cos(angleAtFrame));
          mesh.quaternion.setFromUnitVectors(up, direction);
        }
      } else {
        const mesh = flashes.draw(color, opacity * 0.65);
        mesh.position.copy(contact);
        mesh.scale.setScalar(size * 0.44);
      }
    }
    for (const pool of [rims, flashes, shards, trails, arrows, hammers]) pool.finish();
    lights.finish();
  };
}
