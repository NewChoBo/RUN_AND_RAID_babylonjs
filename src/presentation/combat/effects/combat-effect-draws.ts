import type { CameraPose } from '@run-and-raid/engine-core/camera.ts';
import type { Draw, Ink, Shape } from '@run-and-raid/engine-core/contract/frame.ts';
import { lightBlend, type LightPattern } from '@run-and-raid/engine-core/fx.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { combatAttackEffect } from '#content/combat/attack-effects.ts';
import { attackColors, longshotEffectColors as longshot } from '#content/combat/effect-colors.ts';
import { arrowColors, elementLook, skillFx } from '#content/combat/hero-fx/catalog.ts';
import { hammerFx } from '#content/combat/hero-fx/hammer.ts';
import { longshotFx } from '#content/combat/hero-fx/longshot.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatPoint, Skill } from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { impactOutcome } from '#game/combat/pawn-feedback.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import {
  areaEffectColors,
  attackColor,
  groundPulseCenter,
  groundPulseLight,
  isFullMoonSpin,
  sampleVortexField,
  visibleActionEffect,
} from './action-effects.ts';
import { airArrowPath, sampleAirVolleyArrow } from './motion/air-volley.ts';
import { sampleAreaFlames } from './area/area-flames.ts';
import { rangeLineMetres, sampleAreaImpactRim } from './area/area-impact-rim.ts';
import { sampleArrowRain } from './motion/arrow-rain-pattern.ts';
import { contactBurstLights, contactLight, sampleHammerImpact } from './burst-light.ts';
import {
  createFxHomingSampler,
  fixedGroundPoint,
  fxTraceHeight,
  flatFxGround,
  type FxGround,
  type FxHomingSampler,
} from './effect-space.ts';
import type { ShellBody } from './status/barrier-shell.ts';
import { sampleFieldPulseWaves } from './area/field-pulse.ts';
import { firePillarFrame } from './area/fire-pillar.ts';
import { groundCrackLines } from './area/ground-cracks.ts';
import { impactBurstDuration, impactFragments } from './impact-shape.ts';
import { projectileAdvance, shotElement, visibleProjectileTrace } from '../projectile-view.ts';

/** The shared-primitive look of the shot of a hero's skill. */
const shotDraw = ({ hero, skill }: { hero: HeroId; skill: Skill | 'basic' }) =>
  skill === 'basic' ? undefined : skillFx(`${hero}:${skillKeys[skill]}`)?.shotDraw;

type GroundPointAfter = (point: CombatPoint, ticks: number, tickRate?: number) => CombatPoint;

/** What the combat effects of one rendered frame are drawn from. */
export interface CombatEffectScene {
  readonly view: CombatView;
  readonly subtick: number;
  /** Where each combatant is drawn, by slot. A combatant's own position when absent. */
  readonly positions: readonly CombatPoint[];
  /** The world height of the combatant's feet. */
  height(slot: number): number;
  /** Where a combatant's body faces, in radians from +Z towards +X. Straight ahead when absent. */
  facing?(slot: number): number | undefined;
  /** The measured body a combatant's shell is fitted around. The unmeasured egg when absent. */
  shellBody?(slot: number): ShellBody | undefined;
  /** Hit fragments spread across the plane that faces this camera. */
  readonly camera: CameraPose;
  readonly reducedMotion: boolean;
  /** The clock of ground that moves under an effect. `view.tick + subtick` when absent. */
  readonly groundAt?: FxGround | undefined;
  readonly groundTick?: number;
  readonly homing?: FxHomingSampler;
  readonly groundPointAfter?: GroundPointAfter;
}

const volley = longshotFx.skills.e.airVolley;
const hammerStyle = hammerFx.skills.r.hammerImpact;
const hammerFlash = { color: hammerStyle.flashColor, pattern: 'haze' } as const;
/** Flames without a sprite sheet: the same flame samples as a warm haze light. */
const fireInk = { color: '#ff8a2c', pattern: 'haze' } as const;
const defaultHoming = createFxHomingSampler();
const cracks = groundCrackLines();
const crackHeight = 0.08;

interface LightInk {
  readonly color: string;
  readonly pattern: LightPattern;
  readonly roughness?: number | undefined;
}

/** Light of a pattern. Every pattern adds to the scene except mist, which lies over it. */
const lightInk = ({ color, pattern, roughness }: LightInk, opacity: number): Ink => ({
  color,
  opacity: Math.min(1, opacity),
  pattern,
  ...(roughness !== undefined && { roughness }),
  blend: lightBlend(pattern),
});

/** The turn that points a shape's upward axis along a direction. */
function along(dx: number, dy: number, dz: number) {
  const length = Math.hypot(dx, dy, dz);
  return length
    ? { yaw: Math.atan2(dx, dz), pitch: Math.acos(Math.max(-1, Math.min(1, dy / length))) }
    : { yaw: 0, pitch: Math.PI / 2 };
}

/**
 * Attack, flight and hit effects of a combat view as draws any driver can show. It decides what
 * is drawn and where; each driver only draws the primitives.
 */
export function combatEffectDraws(scene: CombatEffectScene): Draw[] {
  const { view, subtick, positions, height, reducedMotion } = scene;
  const groundAt = scene.groundAt ?? flatFxGround;
  const homing =
    scene.homing ??
    (scene.groundAt ? createFxHomingSampler(undefined, undefined, groundAt) : defaultHoming);
  const groundPointAfter = scene.groundPointAfter ?? fixedGroundPoint;
  const now = view.tick + subtick;
  const groundTick = scene.groundTick ?? now;
  const draws: Draw[] = [];
  const at = (point: CombatPoint, y: number): Vec3 => ({ x: point.x, y, z: point.z });
  const onGround = (point: CombatPoint, offset: number) =>
    at(point, groundAt(point.x, point.z) + offset);
  /** The position of a sample, without the sample's other fields. */
  const spot = ({ x, y, z }: Vec3): Vec3 => ({ x, y, z });

  function streak(from: Vec3, to: Vec3, color: string, opacity: number, radius: number) {
    if (Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) < 0.001) return;
    draws.push({ kind: 'beam', from, to, width: 2 * radius, ink: { color, opacity } });
  }
  function solid(
    shape: Shape,
    center: Vec3,
    size: Vec3,
    color: string,
    opacity: number,
    turn: { yaw: number; pitch?: number; roll?: number } = { yaw: 0 },
  ) {
    draws.push({
      kind: 'shape',
      shape,
      center,
      size,
      ...turn,
      surface: 'flat',
      ink: { color, opacity },
    });
  }
  const ball = (center: Vec3, radius: number, color: string, opacity: number) =>
    solid('sphere', center, { x: 2 * radius, y: 2 * radius, z: 2 * radius }, color, opacity);
  const arrow = (point: Vec3, dx: number, dy: number, dz: number, color: string, opacity = 1) =>
    solid('cone', point, { x: 0.24, y: 0.66, z: 0.24 }, color, opacity, along(dx, dy, dz));
  /** A thin ring whose outer edge is `radius`. */
  /** The line that marks where a range ends: thin, and as wide whatever the radius. */
  function rim(point: CombatPoint, radius: number, color: string, opacity: number, y = 0.055) {
    if (radius <= 0 || opacity <= 0) return;
    draws.push({
      kind: 'ring',
      center: onGround(point, y),
      radius: radius - rangeLineMetres / 2,
      thickness: rangeLineMetres,
      ink: { color, opacity },
    });
  }
  /** A ring whose outer edge is `radius` and whose band is `band` of that radius. */
  function ring(center: Vec3, radius: number, band: number, color: string, opacity: number) {
    if (opacity <= 0 || radius <= 0) return;
    draws.push({
      kind: 'ring',
      center,
      radius: radius * (1 - band / 2),
      thickness: band * radius,
      ink: { color, opacity: Math.min(1, opacity) },
    });
  }
  function sprite(
    center: Vec3,
    width: number,
    tall: number,
    opacity: number,
    ink: LightInk,
    rotation = 0,
  ) {
    if (opacity <= 0 || width <= 0 || tall <= 0) return;
    draws.push({
      kind: 'sprite',
      center,
      width,
      height: tall,
      rotation,
      ink: lightInk(ink, opacity),
    });
  }
  /** A light lying on the ground. */
  function glow(center: Vec3, diameter: number, opacity: number, ink: LightInk) {
    if (opacity <= 0 || diameter <= 0) return;
    draws.push({ kind: 'disc', center, radius: diameter / 2, ink: lightInk(ink, opacity) });
  }

  for (const action of view.actions) {
    const beam = action.flightTrace && shotDraw(action)?.beam;
    if (beam) {
      const trace = action.flightTrace!;
      const sample = visibleProjectileTrace(trace, now);
      if (sample) {
        const { length, opacity } = sample;
        const from = at(trace.from, fxTraceHeight(trace.from, groundAt, action.fromY));
        const to = { x: from.x + trace.dx * length, y: from.y, z: from.z + trace.dz * length };
        streak(from, to, beam.glow, 0.45 * opacity, 0.16);
        streak(from, to, beam.color, opacity, 0.052);
      }
    }
    const effect = visibleActionEffect(view, action, now);
    if (!effect) continue;
    const { age, duration } = effect;
    const radius = action.footprint?.radius ?? 0;
    const fade = 1 - age / duration;
    const tickRate = view.combatants[action.slot]!.tickRate;
    const pulse = groundPulseLight(effect, reducedMotion, tickRate);
    if (pulse) {
      const { x, z } = groundPulseCenter(effect, groundTick, groundPointAfter, tickRate);
      const floor = groundAt(x, z);
      if (pulse.cracks && pulse.cracks.opacity > 0) {
        const { radius: reach, color, opacity } = pulse.cracks;
        for (const line of cracks)
          draws.push({
            kind: 'polyline',
            points: line.points.map((point) => ({
              x: x + point.x * reach,
              y: floor + crackHeight,
              z: z + point.z * reach,
            })),
            closed: false,
            width: line.width * reach,
            ink: { color, opacity: Math.min(1, opacity) },
          });
      }
      glow({ x, y: floor + 0.065, z }, pulse.diameter, pulse.opacity, pulse);
      const rimColor = pulse.impactColor ?? pulse.color;
      for (const wave of pulse.rings ?? [])
        ring(
          { x, y: floor + wave.height, z },
          wave.radius,
          wave.thickness ?? 0.014,
          wave.color ?? rimColor,
          wave.opacity,
        );
      if (!pulse.rings) rim({ x, z }, radius, rimColor, 0.65 * fade);
      if (pulse.dome && pulse.dome.opacity > 0)
        draws.push({
          kind: 'shape',
          shape: 'dome',
          center: { x, y: floor + crackHeight + pulse.dome.height / 2, z },
          size: { x: 2 * pulse.dome.radius, y: pulse.dome.height, z: 2 * pulse.dome.radius },
          yaw: 0,
          surface: 'shell',
          ink: { color: pulse.dome.color, opacity: pulse.dome.opacity, blend: 'add' },
        });
      if (pulse.flash)
        sprite(
          { x, y: floor + pulse.flash.height, z },
          pulse.flash.width,
          pulse.flash.width,
          pulse.flash.opacity,
          pulse.flash,
          pulse.flash.rotation,
        );
      if (pulse.streakColor) {
        const streakInk = {
          color: pulse.streakColor,
          pattern: pulse.streakPattern!,
          roughness: pulse.streakRoughness,
        };
        for (const line of pulse.streaks)
          sprite(
            { x: x + line.x, y: floor + line.y, z: z + line.z },
            line.width,
            line.height,
            line.opacity,
            streakInk,
          );
      }
      if (pulse.column)
        sprite(
          { x, y: floor + pulse.column.height / 2, z },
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
        sprite(
          { x: x + particle.x, y: floor + particle.y, z: z + particle.z },
          particle.width,
          particle.width,
          particle.opacity,
          particleInk,
        );
      continue;
    }
    const pillar = firePillarFrame(action, now, tickRate, reducedMotion);
    if (pillar) {
      // Flare R: the warning rim, hit flare, curtain and fade.
      const { x, z } = groundPulseCenter(effect, groundTick, groundPointAfter, tickRate);
      const floor = groundAt(x, z);
      const { style } = pillar;
      rim({ x, z }, pillar.radius, style.warning.color, pillar.rimOpacity, 0.09);
      glow({ x, y: floor + 0.07, z }, 2 * pillar.radius, pillar.glowOpacity, style.glow);
      for (const flame of [...pillar.flames, ...pillar.curtain])
        sprite(
          { x: x + flame.x, y: floor + flame.height / 2, z: z + flame.z },
          flame.width,
          flame.height,
          flame.opacity,
          fireInk,
        );
      for (const flame of pillar.flames)
        sprite(
          { x: x + flame.x, y: floor + flame.height / 2, z: z + flame.z },
          style.core.width,
          flame.height,
          flame.coreOpacity,
          style.core,
        );
      for (const piece of pillar.debris)
        solid(
          'octahedron',
          { x: x + piece.x, y: floor + piece.y, z: z + piece.z },
          { x: piece.size, y: piece.size, z: piece.size },
          style.debris.color,
          piece.opacity,
          { yaw: piece.yaw, pitch: piece.roll },
        );
      continue;
    }
    if (action.fx === 'hammerThrow' && action.motionImpact && action.motionImpact !== 'pending') {
      // Hammer R: shell, flash and ground rings on the splash.
      const impact = sampleHammerImpact(age, tickRate, radius, reducedMotion);
      if (impact) {
        const { x, z } = groundPulseCenter(effect, groundTick, groundPointAfter, tickRate);
        const floor = groundAt(x, z);
        const y = floor + action.motionImpact.height;
        ball({ x, y, z }, impact.shellRadius, hammerStyle.shellColor, impact.shellOpacity);
        sprite(
          { x, y, z },
          impact.shellRadius * 2.45,
          impact.shellRadius * 2.45,
          impact.flashOpacity,
          hammerFlash,
        );
        // The wave under the hammer is an effect, not a range line: it keeps its weight.
        ring(
          { x, y: floor + 0.1, z },
          impact.radius,
          0.05,
          hammerStyle.ringColor,
          impact.groundOpacity,
        );
        ring(
          { x, y: floor + 0.13, z },
          impact.innerRadius,
          0.05,
          hammerStyle.ringColor,
          impact.innerOpacity,
        );
      }
      continue;
    }
    if (action.fx === 'hammerSlam' && action.impactOrigin) {
      rim(action.impactOrigin, radius, '#ffd17a', 0.9 * fade);
      rim(action.impactOrigin, radius * Math.min(1, 0.3 + age / 8), '#ffd17a', fade);
    } else if (action.fx === 'hammerLeap' && action.phase === 'ground') {
      rim(action.to, radius, '#ffd17a', fade);
    } else if (action.fx === 'arrowRain') {
      // Longshot W: the field's ground-anchored centre, the drop layout and pulse rings.
      const center = groundPulseCenter(effect, groundTick, groundPointAfter, tickRate);
      if (!scene.groundAt) {
        rim(center, radius, longshot.arrow, 0.3 * Math.min(1, fade * 4), 0.07);
        for (const wave of sampleFieldPulseWaves(action, now, tickRate, reducedMotion))
          ring(onGround(center, 0.09), wave.radius, wave.thickness, wave.color, wave.opacity);
      }
      const drops = sampleArrowRain(
        radius,
        age,
        action.fieldTicks ?? duration,
        action.id,
        reducedMotion,
        tickRate,
      );
      for (const drop of drops) {
        const floor = groundAt(center.x + drop.end.x, center.z + drop.end.z);
        const from = {
          x: center.x + drop.from.x,
          y: floor + drop.from.y,
          z: center.z + drop.from.z,
        };
        const end = { x: center.x + drop.end.x, y: floor + drop.end.y, z: center.z + drop.end.z };
        const between = (share: number): Vec3 => ({
          x: from.x + (end.x - from.x) * share,
          y: from.y + (end.y - from.y) * share,
          z: from.z + (end.z - from.z) * share,
        });
        const tip = between(drop.progress);
        arrow(tip, end.x - from.x, end.y - from.y, end.z - from.z, longshot.arrow, drop.opacity);
        if (drop.progress < 1)
          streak(between(Math.max(0, drop.progress - 0.16)), tip, longshot.trail, 0.5, 0.045);
      }
    } else if (action.fx !== 'custom') {
      // Every other area shows the boundary it hits. A finishing spin turns around its combatant.
      const center = isFullMoonSpin(action)
        ? (positions[action.slot] ?? action.to)
        : groundPulseCenter(effect, groundTick, groundPointAfter, tickRate);
      const vortex = sampleVortexField(effect, tickRate, reducedMotion);
      if (vortex) {
        // A pulling field: the reach of the pull, and inside it the circle that hurts.
        const { fieldPattern, fieldOpacity } = vortex.style;
        if (fieldPattern)
          glow(onGround(center, 0.06), 2 * vortex.outer, (fieldOpacity ?? 0.55) * vortex.fade, {
            color: vortex.style.field,
            pattern: fieldPattern,
          });
        rim(center, vortex.outer, vortex.style.outerBoundary, 0.34 * vortex.fade, 0.07);
        rim(center, vortex.inner, vortex.style.innerBoundary, 0.82 * vortex.fade, 0.1);
      } else if (radius > 0 && action.footprint?.halfAngle !== undefined) {
        // A sector: its two edges and the arc at full reach, turned to the cast's facing.
        const { halfAngle } = action.footprint;
        const facing = action.facing ?? 0;
        const arc = Array.from({ length: 17 }, (_, index) => {
          const angle = facing + halfAngle * (index / 8 - 1);
          return onGround(
            { x: center.x + Math.sin(angle) * radius, z: center.z + Math.cos(angle) * radius },
            0.1,
          );
        });
        draws.push({
          kind: 'polyline',
          points: [onGround(center, 0.1), ...arc],
          closed: true,
          width: rangeLineMetres,
          ink: {
            color: areaEffectColors(
              view.combatants[action.slot]!.hero,
              action.skillId,
              action.visual,
            ).boundary,
            opacity: 0.7 * fade,
          },
        });
      } else if (radius > 0) {
        const isField = action.attackKind === 'field';
        const field = isField ? skillFx(action.skillId)?.fieldLight : undefined;
        const hero = view.combatants[action.slot]!.hero;
        rim(
          center,
          radius,
          areaEffectColors(hero, action.skillId, action.visual, isField).boundary,
          (field?.rimOpacity ?? 0.65) * fade,
          0.1,
        );
      }
    }
  }

  for (const combatant of view.combatants) {
    if (!combatant.respawn && combatant.spin) {
      const point = positions[combatant.slot] ?? combatant;
      const color = areaEffectColors(
        combatant.hero,
        `${combatant.hero}:${skillKeys[combatant.spin.skill]}`,
        combatAttackEffect(combatant.hero, combatant.spin.skill).visual,
      ).boundary;
      rim(point, combatant.spin.radius, color, 0.7);
      const rotation = now * 0.26;
      const y = height(combatant.slot) + 0.8;
      const onCircle = (angle: number): Vec3 => ({
        x: point.x + combatant.spin!.radius * Math.sin(angle),
        y,
        z: point.z + combatant.spin!.radius * Math.cos(angle),
      });
      for (let blade = 0; blade < 3; blade++) {
        const angle = rotation + (blade * Math.PI * 2) / 3;
        streak(onCircle(angle - 0.7), onCircle(angle), color, 0.68, 0.085);
      }
    }
    for (const shot of combatant.heroView.airArrows ?? []) {
      const age = now - shot.tick;
      const path = airArrowPath(
        shot,
        age,
        groundTick,
        groundPointAfter,
        combatant.tickRate,
        undefined,
        groundAt,
      );
      const sample = sampleAirVolleyArrow(volley, age, path, reducedMotion);
      if (!sample) continue;
      const { from, end } = path;
      arrow(
        at(sample.arrow, sample.arrow.y),
        end.x - from.x,
        end.y - from.y,
        end.z - from.z,
        longshot.arrow,
        sample.arrow.opacity,
      );
      for (const light of sample.beam)
        sprite(spot(light), light.width, light.height, light.opacity, sample.beamInk);
      if (sample.glow)
        glow(
          { x: sample.glow.x, y: groundAt(sample.glow.x, sample.glow.z) + 0.07, z: sample.glow.z },
          sample.glow.width,
          sample.glow.opacity,
          sample.glowInk,
        );
      for (const blade of sample.blades)
        sprite(
          spot(blade),
          blade.width,
          blade.height,
          blade.opacity,
          sample.splayInk,
          blade.rotation,
        );
    }
  }

  for (const impact of view.areaImpacts) {
    const combatant = view.combatants[impact.slot];
    if (!combatant) continue;
    const point = groundPointAfter(
      impact,
      Math.max(0, groundTick - impact.tick),
      combatant.tickRate,
    );
    const seconds = (now - impact.tick) / combatant.tickRate;
    const areaFlames = skillFx(`${combatant.hero}:${skillKeys[impact.skill]}`)?.areaFlames;
    if (areaFlames && seconds >= 0 && seconds < areaFlames.seconds)
      // Flare Q: flames inside the recorded splash circle.
      for (const flame of sampleAreaFlames(areaFlames, impact.radius, seconds, reducedMotion)
        .flames)
        sprite(
          {
            x: point.x + flame.x,
            y: groundAt(point.x + flame.x, point.z + flame.z) + flame.height / 2,
            z: point.z + flame.z,
          },
          flame.width,
          flame.height,
          flame.opacity,
          fireInk,
        );
    const sample = sampleAreaImpactRim(combatant.hero, impact, seconds);
    if (!sample) continue;
    rim(
      point,
      sample.radius,
      sample.color ??
        areaEffectColors(
          combatant.hero,
          `${combatant.hero}:${skillKeys[impact.skill]}`,
          combatAttackEffect(combatant.hero, impact.skill).visual,
        ).boundary,
      sample.opacity,
    );
  }

  for (const shot of view.projectiles) {
    const travel = projectileAdvance(shot, subtick);
    const point = { x: shot.x + shot.dx * travel, z: shot.z + shot.dz * travel };
    const trace = shot.trace && view.actions.find((action) => action.flightTrace === shot.trace);
    const altitude = (shot.height ?? trace?.fromY ?? 0.95) + (shot.slope ?? 0) * travel;
    const tip = at(point, altitude);
    const arrows = arrowColors(shot.hero, shotElement(view.combatants, shot));
    const color = arrows
      ? (shotDraw(shot)?.color ?? arrows.arrow)
      : attackColor(shot.hero, combatAttackEffect(shot.hero, shot.skill).visual);
    if (arrows) arrow(tip, shot.dx, shot.slope ?? 0, shot.dz, color);
    else ball(tip, 0.19, color, 0.95);
    streak(
      at(
        { x: point.x - shot.dx * 1.05, z: point.z - shot.dz * 1.05 },
        altitude - (shot.slope ?? 0) * 1.05,
      ),
      tip,
      arrows?.trail ?? color,
      0.5,
      0.055,
    );
  }

  for (const recorded of view.homingShots) {
    const { shot, point } = homing.frame(recorded, view.combatants, view.tick, subtick);
    if (shot.impactTick !== null) continue;

    const tip = at(point, point.height);
    const arrows = arrowColors(shot.hero, shotElement(view.combatants, shot));
    const block = shotDraw(shot)?.block;
    if (arrows) {
      arrow(
        tip,
        point.x - shot.previous.x,
        point.height - shot.previous.height,
        point.z - shot.previous.z,
        arrows.basic,
      );
    } else if (block) {
      // The thrown hammer tumbles as it flies.
      solid('box', tip, block.size, block.color, 1, {
        yaw: -now * 0.22,
        pitch: now * 0.48,
        roll: -0.3,
      });
      streak(at(shot.previous, shot.previous.height), tip, block.color, 0.55, 0.11);
    } else {
      // A shot laid over with an element takes the element's colour.
      const element = shotElement(view.combatants, shot);
      ball(
        tip,
        0.17,
        element
          ? elementLook(element).color
          : attackColor(shot.hero, combatAttackEffect(shot.hero, shot.skill).visual),
        0.9,
      );
    }
  }

  // Hit fragments spread across the plane that faces the camera.
  const { eye, look } = scene.camera;
  const reach = Math.hypot(look.x - eye.x, look.y - eye.y, look.z - eye.z) || 1;
  const facing = {
    x: (look.x - eye.x) / reach,
    y: (look.y - eye.y) / reach,
    z: (look.z - eye.z) / reach,
  };
  const level = Math.hypot(facing.x, facing.z) || 1;
  const right = { x: facing.z / level, y: 0, z: -facing.x / level };
  const rise = {
    x: (-facing.x * facing.y) / level,
    y: (facing.x * facing.x + facing.z * facing.z) / level,
    z: (-facing.z * facing.y) / level,
  };
  for (const hit of view.healthChanges) {
    const outcome = impactOutcome(hit);
    if (!outcome || hit.visual === 'heal' || hit.visual === 'support') continue;
    const age = now - hit.tick;
    const source = hit.from === null ? undefined : view.combatants[hit.from];
    const skillContact = contactLight(hit, source?.hero, age, reducedMotion);
    if (skillContact) {
      const point = groundPointAfter(hit, Math.max(0, groundTick - hit.tick));
      const onCombatant = typeof hit.target === 'number';
      for (const sample of contactBurstLights(hit, point, source, onCombatant, skillContact))
        sprite(spot(sample), sample.width, sample.width, sample.opacity, sample, sample.rotation);
      if (skillContact.only) continue;
    }
    const duration = impactBurstDuration(hit.visual);
    if (age < 0 || age >= duration) continue;
    const life = age / duration;
    const opacity = Math.min(1, (1 - life) * 2);
    const size = reducedMotion ? 0.95 : 0.55 + 1.05 * Math.sin((life * Math.PI) / 2);
    const color = outcome === 'damage' ? attackColors[hit.visual] : '#74cef5';
    const contact = at(hit, hit.elevation + 0.85);
    if (hit.visual !== 'physical') {
      ball(contact, size * 0.44, color, opacity * 0.65);
      continue;
    }
    for (const { angle, width, height: tall } of impactFragments(hit.visual)) {
      const turned = angle + (reducedMotion ? 0 : life * 0.17);
      const out = {
        x: right.x * Math.sin(turned) + rise.x * Math.cos(turned),
        y: right.y * Math.sin(turned) + rise.y * Math.cos(turned),
        z: right.z * Math.sin(turned) + rise.z * Math.cos(turned),
      };
      const spread = 0.34 * size;
      solid(
        'octahedron',
        {
          x: contact.x + out.x * spread,
          y: contact.y + out.y * spread,
          z: contact.z + out.z * spread,
        },
        { x: 2 * size * width, y: 2 * size * tall, z: 2 * size * width },
        color,
        opacity,
        along(out.x, out.y, out.z),
      );
    }
  }
  return draws;
}
