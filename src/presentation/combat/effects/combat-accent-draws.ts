import type { Draw } from '@run-and-raid/engine-core/contract/frame.ts';
import { surfaceGuide } from '../aim/surface-guide.ts';
import { longshotEffectColors } from '#content/combat/effect-colors.ts';
import { sampleFieldPulseWaves } from './area/field-pulse.ts';
import { lightBlend, type LightPattern } from '@run-and-raid/engine-core/fx.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { combatAttackEffect } from '#content/combat/attack-effects.ts';
import { heroFx, skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { AuraWispStyle, StrayStrokeStyle } from '#content/combat/hero-fx/types.ts';
import {
  dashWakeSpeed,
  defaultDashWake,
  defaultFlightLines,
  flightLineSpeed,
} from '#content/combat/dash-wake.ts';
import { defaultHitBurst, hitBurstWeights } from '#content/combat/hit-burst.ts';
import { defaultSlashArc, slashArcReach } from '#content/combat/slash-arc.ts';
import { defaultShockwave } from '#content/combat/shockwave.ts';
import { burstStrays, whirlStrays } from '#content/combat/stray-strokes.ts';
import type { CombatAction, CombatPoint, Skill } from '#game/combat/combat-state.ts';
import { shotHeight } from '#game/combat/combat-ground.ts';
import { impactOutcome } from '#game/combat/pawn-feedback.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';
import {
  areaEffectColors,
  attackColor,
  groundPulseCenter,
  groundPulseLight,
  isFullMoonSpin,
  visibleActionEffect,
} from './action-effects.ts';
import { groundCrackLines } from './area/ground-cracks.ts';
import type { CombatEffectScene } from './combat-effect-draws.ts';
import { flatFxGround, fixedGroundPoint } from './effect-space.ts';
import {
  rangeLineMetres,
  ringBrushRoughness,
  sampleAreaImpactRim,
} from './area/area-impact-rim.ts';
import { sampleDecoyImpact } from './status/decoy.ts';
import { fitBarrierShell, sampleBarrierArcs } from './status/barrier-shell.ts';
import { bladeWaveAtDistance, sampleBladeWave } from './motion/blade-wave.ts';
import { sampleAuraWisps, sampleCastAura, type AuraWisp } from './status/cast-aura.ts';
import { sampleDashWake } from './motion/dash-wake.ts';
import { sampleGathering } from './gathering.ts';
import { sampleGuardMark } from './status/guard-mark.ts';
import { clockwise } from './grain.ts';
import { healthMeter } from '../hud/health-display.ts';
import { sampleHitBurst, type HitBurst } from './hit-burst.ts';
import { samplePillarLanes } from './pillar-lanes.ts';
import { projectileAdvance, projectileTravel } from '../projectile-view.ts';
import { sampleShockwave } from './area/shockwave.ts';
import { spinFieldOf } from './area/spin-field.ts';
import { sampleSlashArc, type SlashArcLayer } from './motion/slash-arc.ts';
import { sampleSpeedLines, type SpeedStreak } from './motion/speed-lines.ts';
import { sampleStrayStrokes } from './stray-strokes.ts';

/** The reach a gathering is drawn at when its skill records no radius, in metres. */
const gatheringReach = 3;
const cracks = groundCrackLines();
/** Cracks and the foot of a blast dome stand this far above the ground. */
const crackHeight = 0.08;

/** An ultimate throws half as many strokes again: a bigger hit reads as a busier one. */
const countFor = (style: StrayStrokeStyle, skill: Skill) =>
  Math.round(style.count * (skill === 3 ? 1.5 : 1));

function styleFor(skillId: CombatAction['skillId'], fallback: StrayStrokeStyle) {
  const own = skillFx(skillId)?.strays;
  return own === false ? undefined : (own ?? fallback);
}

/** The right and up of the plane that faces the camera, level with the ground across it. */
function facingPlane({ eye, look }: CombatEffectScene['camera']) {
  const depth = Math.hypot(look.x - eye.x, look.y - eye.y, look.z - eye.z) || 1;
  const toward = {
    x: (look.x - eye.x) / depth,
    y: (look.y - eye.y) / depth,
    z: (look.z - eye.z) / depth,
  };
  const level = Math.hypot(toward.x, toward.z) || 1;
  return {
    right: { x: toward.z / level, y: 0, z: -toward.x / level },
    up: {
      x: (-toward.x * toward.y) / level,
      y: (toward.x * toward.x + toward.z * toward.z) / level,
      z: (-toward.z * toward.y) / level,
    },
  };
}

/** The flash of a hit, whatever hit it. */
const hitFlash = { color: '#ffffff', pattern: 'glint' } as const;

/**
 * The accents of every effect in view that are drawn as plain beams: short rays out of the edge
 * of an area hit and the shockwave of one with no effect of its own, bent strokes flung off a
 * spinning weapon, the field a spin lays round its caster, the crescent of a cut, a blade wave,
 * the wake of a dash, the burst of a skill's hit, and the ribbons of a cast aura. They are plain beams on the frame, so every
 * renderer draws the same ones, including a renderer that draws the rest of the effect itself.
 */
/** The share of a pillar's width and the strength of each layer of its glow. */
const pillarGlowLayers = [
  [1, 0.2],
  [0.72, 0.24],
  [0.48, 0.32],
  [0.28, 0.5],
] as const;

export function combatAccentDraws(scene: CombatEffectScene): Draw[] {
  const draws: Draw[] = [];
  const { view, subtick, positions } = scene;
  const groundAt = scene.groundAt ?? flatFxGround;
  const groundPointAfter = scene.groundPointAfter ?? fixedGroundPoint;
  const now = view.tick + subtick;
  const groundTick = scene.groundTick ?? now;

  // Terrain hosts share the same surface geometry for the aim, the rain and each hit pulse.
  if (scene.groundAt) {
    for (const cue of view.actions) {
      if (cue.fx !== 'arrowRain' || !cue.footprint) continue;
      const effect = visibleActionEffect(view, cue, now);
      if (!effect) continue;
      const rate = view.combatants[cue.slot]!.tickRate;
      const center = groundPulseCenter(effect, groundTick, groundPointAfter, rate);
      const rim = (radius: number, thickness: number, y: number, color: string, opacity: number) =>
        draws.push(
          ...surfaceGuide(
            { kind: 'ring', center: { ...center, y }, radius, thickness, ink: { color, opacity } },
            groundAt,
          ),
        );
      rim(
        cue.footprint.radius,
        rangeLineMetres,
        0.07,
        longshotEffectColors.arrow,
        0.3 * Math.min(1, 4 * (1 - effect.age / effect.duration)),
      );
      for (const wave of sampleFieldPulseWaves(cue, now, rate, scene.reducedMotion))
        rim(wave.radius, wave.radius * wave.thickness, 0.09, wave.color, wave.opacity);
    }
  }
  /** Draws a burst on a body: its flash, and its rays out across the picture. */
  function bursts(
    body: Vec3,
    burst: HitBurst,
    flash: { readonly color: string; readonly pattern: LightPattern },
    rayColor: string,
  ) {
    const { right, up } = facingPlane(scene.camera);
    if (burst.flash)
      draws.push({
        kind: 'sprite',
        center: body,
        width: burst.flash.width,
        height: burst.flash.width,
        rotation: 0,
        ink: {
          color: flash.color,
          pattern: flash.pattern,
          opacity: burst.flash.opacity,
          blend: 'add',
        },
      });
    for (const ray of burst.rays) {
      const dx = right.x * Math.sin(ray.angle) + up.x * Math.cos(ray.angle);
      const dy = right.y * Math.sin(ray.angle) + up.y * Math.cos(ray.angle);
      const dz = right.z * Math.sin(ray.angle) + up.z * Math.cos(ray.angle);
      draws.push({
        kind: 'beam',
        from: { x: body.x + dx * ray.from, y: body.y + dy * ray.from, z: body.z + dz * ray.from },
        to: { x: body.x + dx * ray.to, y: body.y + dy * ray.to, z: body.z + dz * ray.to },
        width: ray.width,
        ink: { color: rayColor, opacity: ray.opacity, blend: 'add' },
      });
    }
  }

  // A spin that lays a field keeps light on the ground over its reach while it turns. On every
  // beat of its hits a flash bursts out of its caster's body and cuts curl out round it. With
  // reduced motion the light is alone.
  for (const combatant of view.combatants) {
    if (combatant.respawn || !combatant.spin) continue;
    const field = spinFieldOf(combatant, view.tick, subtick, scene.reducedMotion);
    if (!field) continue;
    const at = positions[combatant.slot] ?? combatant;
    const { ground, slashes } = field.style;
    if (field.ground.opacity > 0)
      draws.push({
        kind: 'disc',
        center: { x: at.x, y: groundAt(at.x, at.z) + 0.06, z: at.z },
        radius: field.ground.diameter / 2,
        ink: {
          color: ground.color,
          opacity: Math.min(1, field.ground.opacity),
          pattern: ground.pattern,
          ...(ground.roughness !== undefined && { roughness: ground.roughness }),
          blend: lightBlend(ground.pattern),
        },
      });
    const lift = scene.height(combatant.slot);
    const flash = field.style.flash;
    if (flash) {
      const body = { x: at.x, y: lift + flash.height, z: at.z };
      for (const { burst } of field.flashes) bursts(body, burst, flash, flash.color);
    }
    for (const slash of field.slashes)
      crescents(at, lift, slash.facing, slash.layers, slashes!.slashArc.color, field.echoColor);
  }
  if (scene.reducedMotion) return draws;

  function add(
    center: CombatPoint,
    lift: number,
    style: StrayStrokeStyle,
    color: string,
    strokes: ReturnType<typeof sampleStrayStrokes>,
  ) {
    // Beams, not flat lines: a stroke lying on the ground would vanish seen from behind the hero.
    // Each is a streak of light, widest and brightest at its head and thinning to its tail.
    for (const { points, opacity } of strokes)
      for (let index = 1; index < points.length; index++) {
        const from = points[index - 1]!;
        const to = points[index]!;
        const weight = 0.35 + 0.65 * to.along;
        draws.push({
          kind: 'beam',
          from: { x: center.x + from.x, y: lift + from.y, z: center.z + from.z },
          to: { x: center.x + to.x, y: lift + to.y, z: center.z + to.z },
          width: style.width * weight,
          ink: { color, opacity: opacity * weight, blend: 'add' },
        });
      }
  }

  const bursting = new Set<string>();
  for (const action of view.actions) {
    const combatant = view.combatants[action.slot];
    const radius = action.footprint?.radius;
    if (!combatant || action.skill === 'basic' || action.fx === 'custom') continue;
    if (!radius || action.footprint?.halfAngle !== undefined) continue;
    bursting.add(action.slot + '/' + action.skill);
    // A spin throws its own strokes for as long as it turns.
    if (combatant.spin?.skill === action.skill && !isFullMoonSpin(action)) continue;
    const style = styleFor(action.skillId, burstStrays);
    const effect = style && visibleActionEffect(view, action, now);
    if (!effect) continue;
    const center = isFullMoonSpin(action)
      ? (positions[action.slot] ?? action.to)
      : groundPulseCenter(effect, groundTick, groundPointAfter, combatant.tickRate);
    const age = (effect.age * authoredCombatHz) / combatant.tickRate;
    add(
      center,
      groundAt(center.x, center.z),
      style,
      areaEffectColors(combatant.hero, action.skillId, action.visual).boundary,
      sampleStrayStrokes(style, action.id, radius, age, countFor(style, action.skill)),
    );
  }

  for (const impact of view.areaImpacts) {
    const combatant = view.combatants[impact.slot];
    // The action of a burst already threw the strokes of its own hit.
    if (!combatant || bursting.has(impact.slot + '/' + impact.skill)) continue;
    const skillId = `${combatant.hero}:${skillKeys[impact.skill]}` as const;
    const style = styleFor(skillId, burstStrays);
    if (!style) continue;
    const point = groundPointAfter(
      impact,
      Math.max(0, groundTick - impact.tick),
      combatant.tickRate,
    );
    const age = ((now - impact.tick) * authoredCombatHz) / combatant.tickRate;
    add(
      point,
      groundAt(point.x, point.z),
      style,
      areaEffectColors(
        combatant.hero,
        skillId,
        combatAttackEffect(combatant.hero, impact.skill).visual,
      ).boundary,
      sampleStrayStrokes(
        style,
        impact.tick * 31 + impact.slot * 7 + impact.skill,
        impact.radius,
        age,
        countFor(style, impact.skill),
      ),
    );
  }

  for (const combatant of view.combatants) {
    const spin = combatant.spin;
    if (combatant.respawn || !spin) continue;
    const spinId = `${combatant.hero}:${skillKeys[spin.skill]}` as const;
    const style = styleFor(spinId, whirlStrays);
    if (!style) continue;
    const turned =
      ((spin.duration - spin.remaining + subtick) * authoredCombatHz) / combatant.tickRate;
    const round = Math.floor(turned / style.lifeTicks);
    add(
      positions[combatant.slot] ?? combatant,
      scene.height(combatant.slot),
      style,
      areaEffectColors(
        combatant.hero,
        spinId,
        combatAttackEffect(combatant.hero, spin.skill).visual,
      ).boundary,
      sampleStrayStrokes(
        style,
        combatant.slot * 97 + round * 13 + 5,
        spin.radius,
        turned - round * style.lifeTicks,
        countFor(style, spin.skill),
        // Flung the way the weapon turns.
        heroFx(combatant.hero)?.weaponTrail?.spinTurn ?? clockwise,
      ),
    );
  }

  /** Draws the crescents of a cut for a cutter standing at `at` and facing `facing`. */
  function crescents(
    at: CombatPoint,
    lift: number,
    facing: number,
    layers: readonly SlashArcLayer[],
    color: string,
    echoColor: string,
  ) {
    for (const { points, opacity, layer, lean, core } of layers) {
      const sin = Math.sin(facing);
      const cos = Math.cos(facing);
      const place = ({ ahead, right, up }: (typeof points)[number]) => ({
        x: at.x + sin * ahead + cos * right,
        y: lift + up,
        z: at.z + cos * ahead - sin * right,
      });
      const centre = points.map(place);
      // The crescent's plane: across it the cut has its width, so it reads from above and below.
      const normal = {
        x: -cos * Math.sin(lean),
        y: Math.cos(lean),
        z: sin * Math.sin(lean),
      };
      const across = (index: number, share: number) => {
        const before = centre[Math.max(0, index - 1)]!;
        const after = centre[Math.min(centre.length - 1, index + 1)]!;
        const tx = after.x - before.x;
        const ty = after.y - before.y;
        const tz = after.z - before.z;
        const ox = ty * normal.z - tz * normal.y;
        const oy = tz * normal.x - tx * normal.z;
        const oz = tx * normal.y - ty * normal.x;
        const reach = (share * points[index]!.width) / 2 / (Math.hypot(ox, oy, oz) || 1);
        return { x: ox * reach, y: oy * reach, z: oz * reach };
      };
      // One unbroken ribbon each, so no joins pile light on one another: the core at full
      // strength and, round a core narrower than the cut, a soft halo the full width.
      const tint = layer ? echoColor : color;
      const ribbons: (readonly [number, number])[] = [[core, 1]];
      if (core < 0.95) ribbons.unshift([1, 0.4]);
      for (const [share, strength] of ribbons)
        draws.push({
          kind: 'polyline',
          closed: false,
          width: 0,
          points: centre,
          offsets: centre.map((_, index) => across(index, share)),
          ink: { color: tint, opacity: opacity * strength, blend: 'add' },
        });
    }
  }
  /** Draws streaks that trail behind `at` against the unit direction of travel. */
  function trailing(
    at: CombatPoint,
    lift: number,
    aheadX: number,
    aheadZ: number,
    streaks: readonly SpeedStreak[],
    color: string,
  ) {
    for (const streak of streaks) {
      const point = (back: number) => ({
        x: at.x - aheadX * back - aheadZ * streak.side,
        y: lift + streak.height,
        z: at.z - aheadZ * back + aheadX * streak.side,
      });
      // Brightest by the mover, thinning to nothing at the tail.
      const pieces = 3;
      for (let piece = 0; piece < pieces; piece++) {
        const from = streak.near + ((streak.far - streak.near) * piece) / pieces;
        const to = streak.near + ((streak.far - streak.near) * (piece + 1)) / pieces;
        const weight = 1 - piece / pieces;
        draws.push({
          kind: 'beam',
          from: point(from),
          to: point(to),
          width: streak.width * (0.4 + 0.6 * weight),
          ink: { color, opacity: streak.opacity * weight, blend: 'add' },
        });
      }
    }
  }
  const arcStyle = (skillId: CombatAction['skillId']) => {
    const fx = skillFx(skillId);
    if (fx?.slashArc === false) return;
    return fx?.slashArc ?? (fx?.weaponImpact === 'slash' ? defaultSlashArc : undefined);
  };

  // An area hit with no effect of its own still sends a shockwave out to its edge.
  for (const action of view.actions) {
    const combatant = view.combatants[action.slot];
    const radius = action.footprint?.radius;
    if (!combatant || action.skill === 'basic' || action.fx === 'custom') continue;
    if (!radius || action.footprint?.halfAngle !== undefined) continue;
    if (combatant.spin?.skill === action.skill && !isFullMoonSpin(action)) continue;
    const fx = skillFx(action.skillId);
    const hasOwn =
      fx?.groundPulse || fx?.vortex || fx?.firePillar || fx?.pulseWave || fx?.hammerImpact;
    const style =
      fx?.shockwave === false
        ? undefined
        : (fx?.shockwave ?? (hasOwn ? undefined : defaultShockwave));
    const effect = style && visibleActionEffect(view, action, now);
    if (!effect) continue;
    const center = isFullMoonSpin(action)
      ? (positions[action.slot] ?? action.to)
      : groundPulseCenter(effect, groundTick, groundPointAfter, combatant.tickRate);
    const age = (effect.age * authoredCombatHz) / combatant.tickRate;
    if (age >= style.lifeTicks) continue;
    const { boundary } = areaEffectColors(
      combatant.hero,
      action.skillId,
      action.visual,
      action.attackKind === 'field',
    );
    for (const ring of sampleShockwave(style, radius, age, false)) {
      if (ring.opacity <= 0 || ring.radius <= 0) continue;
      // A width in metres if the style gives one, otherwise a share of the radius.
      const band = ring.width ?? (ring.thickness ?? 0.04) * ring.radius;
      // The outer edge of the ring is the wave; its band lies inside it.
      draws.push({
        kind: 'ring',
        center: { x: center.x, y: groundAt(center.x, center.z) + ring.height, z: center.z },
        radius: ring.radius - band / 2,
        thickness: band,
        ink: { color: ring.color ?? boundary, opacity: Math.min(1, ring.opacity), blend: 'add' },
      });
    }
  }

  // A cut leaves its crescent in the air in front of the cutter. A skill that throws a blade
  // wave is not cut here: the blade is its cut, drawn where the blade flies.
  for (const action of view.actions) {
    const combatant = view.combatants[action.slot];
    if (!combatant || combatant.respawn || action.skill === 'basic' || action.phase === 'dash')
      continue;
    if (skillFx(action.skillId)?.bladeWave) continue;
    const style = arcStyle(action.skillId);
    const effect = style && visibleActionEffect(view, action, now);
    if (!effect) continue;
    const footprint = action.footprint;
    // A hit with an angle is cut across that angle; a hit all round is cut nearly all round.
    const sweep =
      footprint?.halfAngle !== undefined
        ? 2 * footprint.halfAngle + 0.4
        : footprint && action.aimKind === 'pulse'
          ? 5.4
          : style.sweep;
    crescents(
      positions[action.slot] ?? combatant,
      scene.height(action.slot),
      action.facing ?? Math.atan2(action.to.x - action.from.x, action.to.z - action.from.z),
      sampleSlashArc(
        style,
        action.id,
        (effect.age * authoredCombatHz) / combatant.tickRate,
        footprint?.radius ?? slashArcReach,
        sweep,
        (action.comboStep ?? action.id) % 2 ? -1 : 1,
      ),
      style.color,
      style.echoColor ?? heroFx(combatant.hero)?.tint ?? attackColor(combatant.hero, action.visual),
    );
  }

  // What a skill sends flying trails speed lines. A blade wave is drawn here whole.
  for (const shot of view.projectiles) {
    const tickRate = view.combatants[shot.caster]?.tickRate ?? authoredCombatHz;
    const skillId = `${shot.hero}:${skillKeys[shot.skill]}` as const;
    const fx = skillFx(skillId);
    const travel = projectileAdvance(shot, subtick);
    const at = { x: shot.x + shot.dx * travel, z: shot.z + shot.dz * travel };
    const trace = shot.trace && view.actions.find((action) => action.flightTrace === shot.trace);
    const blade =
      fx?.bladeWave && bladeWaveAtDistance(fx.bladeWave, projectileTravel(shot, travel));
    const altitude =
      (shot.slope ?? 0) * travel +
      (blade
        ? (shot.height === undefined ? 0 : shot.height - shotHeight) + blade.height
        : (shot.height ?? trace?.fromY ?? 0.95));
    const speed = shot.metersPerTick * tickRate;
    // The line a shot flies along does not change, so it names the shot for as long as it flies.
    const seed =
      Math.round((shot.x * shot.dz - shot.z * shot.dx) * 37) + shot.caster * 11 + shot.skill * 5;
    if (blade) {
      const { lenses, ribbons, lines, linesFrom, setbackAt, glow } = sampleBladeWave(
        blade,
        shot.attack.flight.contact.halfWidth,
        seed,
      );
      // The blade gives off a little light: a soft halo around it and a patch on the ground.
      const light = { color: blade.glow.color, pattern: 'halo', blend: 'add' } as const;
      draws.push({
        kind: 'sprite',
        center: { x: at.x, y: altitude, z: at.z },
        width: glow.width,
        height: glow.height,
        rotation: 0,
        ink: { ...light, opacity: blade.glow.opacity },
      });
      draws.push({
        kind: 'disc',
        center: { x: at.x, y: groundAt(at.x, at.z) + 0.06, z: at.z },
        radius: glow.ground,
        ink: { ...light, opacity: 0.8 * blade.glow.opacity },
      });
      for (const ribbon of ribbons) {
        draws.push({
          kind: 'polyline',
          closed: false,
          width: 0,
          points: ribbon.points.map(({ x, y, z }) => ({
            x: at.x + shot.dz * x + shot.dx * z,
            y: altitude + y,
            z: at.z - shot.dx * x + shot.dz * z,
          })),
          offsets: ribbon.offsets.map(({ x, y, z }) => ({
            x: shot.dz * x + shot.dx * z,
            y,
            z: -shot.dx * x + shot.dz * z,
          })),
          ink: { color: ribbon.color, opacity: ribbon.opacity, blend: 'add' },
        });
      }
      for (const lens of lenses)
        draws.push({
          kind: 'shape',
          shape: lens.shape,
          // To the right of the flight is (dz, -dx).
          center: {
            x: at.x - shot.dx * lens.back + shot.dz * lens.side,
            y: altitude + lens.up,
            z: at.z - shot.dz * lens.back - shot.dx * lens.side,
          },
          size: lens.size,
          yaw: Math.atan2(shot.dx, shot.dz) + lens.yaw,
          pitch: lens.pitch,
          roll: lens.roll,
          surface: 'flat',
          ink: { color: lens.color, opacity: lens.opacity, blend: 'add' },
        });
      // The lines leave the blade in the colour of its edge.
      trailing(
        { x: at.x - shot.dx * linesFrom, z: at.z - shot.dz * linesFrom },
        altitude,
        shot.dx,
        shot.dz,
        sampleSpeedLines(lines, seed, now, speed, 0).map((line, index) => {
          const setback = setbackAt(line.side);
          const streak = { ...line, near: line.near + setback, far: line.far + setback };
          if (blade.form === 'cross' && index % 2 === 1)
            return {
              ...streak,
              side: blade.thickness - line.height,
              height: blade.thickness + line.side,
            };
          return streak;
        }),
        blade.color,
      );
      continue;
    }
    const lines = fx?.flightLines === false ? undefined : (fx?.flightLines ?? defaultFlightLines);
    if (lines && speed >= flightLineSpeed)
      trailing(
        at,
        altitude,
        shot.dx,
        shot.dz,
        sampleSpeedLines(lines, seed, now, speed, 0.12),
        heroFx(shot.hero)?.tint ?? '#eef7ff',
      );
  }

  // A dash leaves a wake behind the mover for as long as it is fast.
  for (const combatant of view.combatants) {
    const dash = combatant.dash;
    if (!dash || combatant.respawn) continue;
    const own = skillFx(`${combatant.hero}:${skillKeys[dash.skill]}`)?.dashWake;
    const style = own === false ? undefined : (own ?? defaultDashWake);
    const dx = dash.to.x - dash.from.x;
    const dz = dash.to.z - dash.from.z;
    const distance = Math.hypot(dx, dz);
    const speed = (distance * combatant.tickRate) / Math.max(1, dash.ticks);
    if (!style || speed < dashWakeSpeed) continue;
    trailing(
      positions[combatant.slot] ?? combatant,
      scene.height(combatant.slot),
      dx / distance,
      dz / distance,
      sampleDashWake(
        style,
        combatant.slot * 53 + dash.skill * 7 + 3,
        ((dash.elapsed + subtick) * authoredCombatHz) / combatant.tickRate,
        (dash.ticks * authoredCombatHz) / combatant.tickRate,
        speed,
      ),
      style.color,
    );
  }

  // A skill's hit bursts on whoever it hits: a flash and rays across the picture. A basic attack
  // has none.
  for (const hit of view.healthChanges) {
    const source = hit.from === null ? undefined : view.combatants[hit.from];
    if (!source || hit.skill === undefined || hit.skill === 'basic') continue;
    if (impactOutcome(hit) !== 'damage') continue;
    const own = skillFx(`${source.hero}:${skillKeys[hit.skill]}`)?.hitBurst;
    const style = own === false ? undefined : (own ?? defaultHitBurst);
    if (!style) continue;
    const weight = hitBurstWeights[hit.impact ?? 'light'] * (hit.skill === 3 ? 1.25 : 1);
    const burst = sampleHitBurst(
      style,
      hit.tick * 17 + (typeof hit.target === 'number' ? hit.target : 9) * 5 + hit.skill,
      ((now - hit.tick) * authoredCombatHz) / source.tickRate,
      weight,
    );
    const body = { x: hit.x, y: hit.elevation + 0.95, z: hit.z };
    bursts(body, burst, hitFlash, attackColor(source.hero, hit.visual));
  }

  /** Draws the wisps of an aura around a body standing at `at`. */
  function wisps(
    at: CombatPoint,
    lift: number,
    style: AuraWispStyle,
    samples: readonly AuraWisp[],
  ) {
    for (const wisp of samples)
      if (wisp.opacity > 0.01)
        draws.push({
          kind: 'sprite',
          center: { x: at.x + wisp.x, y: lift + wisp.y, z: at.z + wisp.z },
          width: wisp.width,
          height: wisp.width,
          rotation: 0,
          ink: {
            color: style.color,
            opacity: Math.min(1, wisp.opacity),
            pattern: style.pattern,
            blend: lightBlend(style.pattern),
          },
        });
  }

  // What hangs about a hero all the time.
  for (const combatant of view.combatants) {
    const aura = heroFx(combatant.hero)?.aura;
    if (!aura || combatant.respawn) continue;
    wisps(
      positions[combatant.slot] ?? combatant,
      scene.height(combatant.slot),
      aura,
      sampleAuraWisps(aura, combatant.slot * 41 + 7, (now * authoredCombatHz) / combatant.tickRate),
    );
  }

  // A guard the body holds itself stands in front of it; no shell closes around it.
  for (const combatant of view.combatants) {
    const style = heroFx(combatant.hero)?.guard;
    if (!style || combatant.respawn) continue;
    const { guarding, reducedDamage } = healthMeter(combatant, view.tick);
    if (!guarding && !reducedDamage) continue;
    const ticks = authoredCombatHz / combatant.tickRate;
    const left = Math.max(
      guarding ? (combatant.heroView.guardUntil ?? 0) - now : 0,
      reducedDamage ? combatant.shield - subtick : 0,
    );
    // The guard was taken up by the combatant's latest skill.
    let since = Infinity;
    for (const action of view.actions)
      if (action.slot === combatant.slot && action.skill !== 'basic' && action.tick <= now)
        since = Math.min(since, now - action.tick);
    const mark = sampleGuardMark(style, combatant.slot * 53 + 11, since * ticks, left * ticks);
    const at = positions[combatant.slot] ?? combatant;
    const lift = scene.height(combatant.slot);
    const facing = scene.facing?.(combatant.slot) ?? 0;
    const sin = Math.sin(facing);
    const cos = Math.cos(facing);
    const place = (point: { x: number; y: number; z: number }) => ({
      x: at.x + point.x * cos + point.z * sin,
      y: lift + point.y,
      z: at.z - point.x * sin + point.z * cos,
    });
    for (const stroke of mark.strokes)
      for (let index = 1; index < stroke.points.length; index++) {
        // Thin at both ends, like light along an edge.
        const weight = Math.sin((Math.PI * (index - 0.5)) / (stroke.points.length - 1));
        draws.push({
          kind: 'beam',
          from: place(stroke.points[index - 1]!),
          to: place(stroke.points[index]!),
          width: style.width * weight,
          ink: { color: style.color, opacity: stroke.opacity * weight, blend: 'add' },
        });
      }
    if (mark.glint)
      draws.push({
        kind: 'sprite',
        center: place(mark.glint.at),
        width: mark.glint.width,
        height: mark.glint.width,
        rotation: 0,
        ink: {
          color: style.glintColor,
          opacity: mark.glint.opacity,
          pattern: 'glint',
          blend: 'add',
        },
      });
  }

  // A charged shell crackles, and any shell flashes where it has just taken a hit.
  for (const combatant of view.combatants) {
    const { barrier, barrierSource } = healthMeter(combatant, view.tick);
    const style = barrier > 0 ? skillFx(barrierSource)?.barrier : undefined;
    if (!style || combatant.respawn) continue;
    const at = positions[combatant.slot] ?? combatant;
    const lift = scene.height(combatant.slot);
    const clock = (now * authoredCombatHz) / combatant.tickRate;
    // The shell every renderer stands around this body, turned as the body faces.
    const shell = fitBarrierShell(scene.shellBody?.(combatant.slot), style);
    const facing = scene.facing?.(combatant.slot) ?? 0;
    const cos = Math.cos(facing);
    const sin = Math.sin(facing);
    const place = (point: { x: number; y: number; z: number }) => ({
      x: at.x + point.x * cos + point.z * sin,
      y: lift + point.y,
      z: at.z - point.x * sin + point.z * cos,
    });
    // The latest hit this shell soaked up.
    let taken: (typeof view.healthChanges)[number] | undefined;
    for (const hit of view.healthChanges)
      if (
        hit.target === combatant.slot &&
        (hit.absorbed ?? 0) > 0 &&
        hit.tick >= (taken?.tick ?? 0)
      )
        taken = hit;
    const sinceHit = taken
      ? ((now - taken.tick) * authoredCombatHz) / combatant.tickRate
      : Infinity;
    if (sinceHit >= 0 && sinceHit < 5)
      draws.push({
        kind: 'sprite',
        center: { x: at.x, y: lift + shell.centre, z: at.z },
        width: 2.2 * Math.max(shell.halfWidth, shell.halfDepth) * (1 + 0.25 * (sinceHit / 5)),
        height: 2.2 * shell.halfHeight * (1 + 0.25 * (sinceHit / 5)),
        rotation: 0,
        ink: {
          color: style.glintColor,
          opacity: 0.7 * (1 - sinceHit / 5),
          pattern: 'halo',
          blend: 'add',
        },
      });
    if (!style.arcs) continue;
    // A hit sets more of them off for a moment.
    const surge = sinceHit >= 0 && sinceHit < 6 ? style.arcs.count : 0;
    const arcs = sampleBarrierArcs(style.arcs, combatant.slot * 71 + 9, clock, surge, shell);
    for (const arc of arcs) {
      for (let index = 1; index < arc.points.length; index++) {
        draws.push({
          kind: 'beam',
          from: place(arc.points[index - 1]!),
          to: place(arc.points[index]!),
          width: style.arcs.width,
          ink: { color: style.arcs.color, opacity: arc.opacity, blend: 'add' },
        });
      }
      const head = arc.points.at(-1)!;
      if (arc.struck)
        draws.push({
          kind: 'sprite',
          center: place(head),
          width: 0.34,
          height: 0.34,
          rotation: 0,
          ink: { color: style.arcs.color, opacity: arc.opacity, pattern: 'glint', blend: 'add' },
        });
    }
  }

  // A skill that strikes along lines sends an upright pillar of electricity out along each of
  // them, as wide as the hit. The pillars stand together where the lines start, then part.
  for (const action of view.actions) {
    const combatant = view.combatants[action.slot];
    const style = skillFx(action.skillId)?.pillarLanes;
    const lines = action.lines;
    if (!style || !combatant || !lines?.length) continue;
    const hold = style.holdTicks ?? 0;
    let age = ((now - action.tick) * authoredCombatHz) / combatant.tickRate;
    // While they gather the pillars stand on their carrier and move with them. Once they part, a
    // follow-up of the cast draws them from where the carrier stood then.
    let dx = 0,
      dz = 0;
    if (action.carriedBy !== undefined) {
      if (age >= hold) continue;
      const carrier = view.combatants[action.carriedBy];
      if (carrier && !carrier.respawn) {
        const at = positions[carrier.slot] ?? carrier;
        dx = at.x - lines[0]!.from.x;
        dz = at.z - lines[0]!.from.z;
      }
    } else if (action.followUp) age += hold;
    const lanes = samplePillarLanes(style, action.id + 23, age, lines.length);
    if (!lanes) continue;
    for (const [index, line] of lines.entries()) {
      const from = { x: line.from.x + dx, z: line.from.z + dz };
      const to = { x: line.to.x + dx, z: line.to.z + dz };
      const x = from.x + (to.x - from.x) * lanes.reach;
      const z = from.z + (to.z - from.z) * lanes.reach;
      // The way ahead shows on the ground until the pillar has passed.
      if (style.path && lanes.path > 0.01 && lanes.reach < 1)
        for (const [width, opacity] of [
          [style.width, 0.45 * lanes.path],
          [0.12 * style.width, lanes.path],
        ] as const)
          draws.push({
            kind: 'polyline',
            points: [
              { x, y: groundAt(x, z) + 0.05, z },
              { x: to.x, y: groundAt(to.x, to.z) + 0.05, z: to.z },
            ],
            closed: false,
            width,
            ink: { color: style.path.color, opacity, blend: 'add' },
          });
      // Together they are one pillar, drawn once.
      if (lanes.reach <= 0 && index > 0) continue;
      const ground = groundAt(x, z);
      // Narrower layers add up to a glow that is brightest down the middle and soft at its
      // sides and top, as a column the boss calls down is.
      for (const [share, strength] of pillarGlowLayers)
        for (const [bottom, top, fade] of [
          [0, 0.82, 1],
          [0.82, 1, 0.4],
        ] as const)
          draws.push({
            kind: 'beam',
            from: { x, y: ground + bottom * lanes.height, z },
            to: { x, y: ground + top * lanes.height, z },
            width: share * style.width,
            ink: { color: style.glowColor, opacity: lanes.halo * strength * fade, blend: 'add' },
          });
      draws.push({
        kind: 'sprite',
        center: { x, y: ground + 0.25, z },
        width: 2 * style.width,
        height: 2 * style.width,
        rotation: 0,
        ink: { color: style.coreColor, opacity: lanes.core, pattern: 'halo', blend: 'add' },
      });
      const pillar = lanes.pillars[index]!;
      const length = Math.hypot(to.x - from.x, to.z - from.z) || 1;
      const ux = (to.x - from.x) / length;
      const uz = (to.z - from.z) / length;
      const place = ({ up, side, forward }: (typeof pillar.spine)[number]) => ({
        x: x + ux * forward + uz * side,
        y: ground + up,
        z: z + uz * forward - ux * side,
      });
      const run = (
        points: readonly (typeof pillar.spine)[number][],
        width: number,
        color: string,
        opacity: number,
      ) => {
        for (let kink = 1; kink < points.length; kink++)
          draws.push({
            kind: 'beam',
            from: place(points[kink - 1]!),
            to: place(points[kink]!),
            width,
            ink: { color, opacity, blend: 'add' },
          });
      };
      for (const strand of pillar.strands)
        run(strand.points, 0.07, style.strandColor, strand.opacity);
      run(pillar.spine, 0.14, style.coreColor, lanes.core);
    }
  }

  // A skill that winds up gathers on its caster until it is released.
  for (const action of view.actions) {
    const combatant = view.combatants[action.slot];
    const style = skillFx(action.skillId)?.gathering;
    const release = action.releaseTick;
    if (!style || !combatant || combatant.respawn || release === undefined) continue;
    if (now >= release || now >= (action.cancelledAt ?? Infinity)) continue;
    const center = positions[action.slot] ?? combatant;
    const lift = scene.height(action.slot);
    const scale = authoredCombatHz / combatant.tickRate;
    const gathering = sampleGathering(
      style,
      action.id + 11,
      (now - action.tick) * scale,
      (release - action.tick) * scale,
      action.footprint?.radius ?? gatheringReach,
    );
    for (const { from, to, width, opacity } of gathering.streaks)
      draws.push({
        kind: 'beam',
        from: { x: center.x + from.x, y: lift + from.y, z: center.z + from.z },
        to: { x: center.x + to.x, y: lift + to.y, z: center.z + to.z },
        width,
        ink: { color: style.color, opacity, blend: 'add' },
      });
    if (gathering.ring && style.ring)
      draws.push({
        kind: 'ring',
        center: { x: center.x, y: lift + 0.07, z: center.z },
        radius: gathering.ring.radius - rangeLineMetres / 2,
        thickness: rangeLineMetres,
        ink: { color: style.ring.color, opacity: gathering.ring.opacity, blend: 'add' },
      });
    if (style.wisps)
      wisps(
        center,
        lift,
        style.wisps,
        sampleAuraWisps(
          style.wisps,
          action.id + 5,
          (now - action.tick) * scale,
          gathering.progress,
        ),
      );
  }

  // Cast auras wind around their caster from the cast, whatever the skill does afterwards.
  for (const action of view.actions) {
    const combatant = view.combatants[action.slot];
    const aura = skillFx(action.skillId)?.castAura;
    if (!aura || !combatant || combatant.respawn || now >= (action.cancelledAt ?? Infinity))
      continue;
    const center = positions[action.slot] ?? combatant;
    const lift = scene.height(action.slot);
    const age = ((now - action.tick) * authoredCombatHz) / combatant.tickRate;
    if (age < 0 || age >= aura.ticks) continue;
    for (const { points, opacity } of sampleCastAura(aura, action.id, age))
      for (let index = 1; index < points.length; index++) {
        const from = points[index - 1]!;
        const to = points[index]!;
        const weight = 0.25 + 0.75 * to.along;
        const ends = {
          from: { x: center.x + from.x, y: lift + from.y, z: center.z + from.z },
          to: { x: center.x + to.x, y: lift + to.y, z: center.z + to.z },
        };
        draws.push({
          kind: 'beam',
          ...ends,
          width: aura.width * weight,
          ink: { color: aura.color, opacity: opacity * weight, blend: aura.blend ?? 'add' },
        });
        if (aura.edgeColor)
          draws.push({
            kind: 'beam',
            ...ends,
            width: 0.28 * aura.width * weight,
            ink: { color: aura.edgeColor, opacity: 0.7 * opacity * weight, blend: 'add' },
          });
      }
    if (aura.wisps) {
      // The wisps come up with the aura and die away with it.
      const strength = Math.min(1, age / 3, (aura.ticks - age) / 5);
      wisps(center, lift, aura.wisps, sampleAuraWisps(aura.wisps, action.id + 3, age, strength));
    }
  }
  /**
   * The rim of an area: a band one range line wide whose outer edge is the reach, brushed on in
   * the area's boundary colour.
   */
  function areaRim(center: CombatPoint, radius: number, color: string, opacity: number) {
    if (radius <= 0 || opacity <= 0) return;
    draws.push({
      kind: 'ring',
      center: { x: center.x, y: groundAt(center.x, center.z) + 0.09, z: center.z },
      radius: radius - rangeLineMetres / 2,
      thickness: rangeLineMetres,
      ink: { color, opacity, roughness: ringBrushRoughness },
    });
  }
  // A ground pulse cracks the ground and may raise a dome of light over its blast.
  for (const action of view.actions) {
    const combatant = view.combatants[action.slot];
    const effect = combatant && visibleActionEffect(view, action, now);
    const pulse = effect && groundPulseLight(effect, scene.reducedMotion, combatant.tickRate);
    if (!pulse) continue;
    const { x, z } = groundPulseCenter(effect, groundTick, groundPointAfter, combatant.tickRate);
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
          offsets: line.across.map((side) => ({ x: side.x * reach, y: 0, z: side.z * reach })),
          closed: false,
          width: 0,
          ink: { color, opacity: Math.min(1, opacity) },
        });
    }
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
  }
  for (const impact of view.areaImpacts) {
    const combatant = view.combatants[impact.slot];
    if (!combatant) continue;
    const age = (now - impact.tick) / combatant.tickRate;
    const point = groundPointAfter(
      impact,
      Math.max(0, groundTick - impact.tick),
      combatant.tickRate,
    );
    const decoy = sampleDecoyImpact(combatant, impact, age);
    const rim = decoy ? undefined : sampleAreaImpactRim(combatant.hero, impact, age);
    const color =
      decoy?.rim.color ??
      rim?.color ??
      areaEffectColors(
        combatant.hero,
        `${combatant.hero}:${skillKeys[impact.skill]}`,
        combatAttackEffect(combatant.hero, impact.skill).visual,
      ).boundary;
    if (decoy) areaRim(point, impact.radius, color, decoy.rim.opacity);
    else if (rim) areaRim(point, rim.radius, color, rim.opacity);
  }
  // A spinning hero's reach, while the spin lasts. A concealed rival's spin stays hidden.
  for (const combatant of view.combatants) {
    const spin = combatant.spin;
    if (!spin || combatant.respawn) continue;
    if (
      scene.viewerTeam !== undefined &&
      combatant.team !== scene.viewerTeam &&
      (combatant.heroView.concealedUntil ?? 0) > view.tick
    )
      continue;
    const color = areaEffectColors(
      combatant.hero,
      `${combatant.hero}:${skillKeys[spin.skill]}`,
      combatAttackEffect(combatant.hero, spin.skill).visual,
    ).boundary;
    areaRim(positions[combatant.slot] ?? combatant, spin.radius, color, 0.48);
  }

  return draws;
}
