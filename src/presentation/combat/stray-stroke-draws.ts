import type { Draw } from '@run-and-raid/engine-core/contract/frame.ts';
import { combatAttackEffect } from '#content/combat/attack-effects.ts';
import { heroFx, skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { StrayStrokeStyle } from '#content/combat/hero-fx/types.ts';
import { dashWakeSpeed, defaultDashWake } from '#content/combat/dash-wake.ts';
import { defaultSlashArc, slashArcReach } from '#content/combat/slash-arc.ts';
import { burstStrays, whirlStrays } from '#content/combat/stray-strokes.ts';
import type { CombatAction, CombatPoint, Skill } from '#game/combat/combat-state.ts';
import { skillKeys } from '#game/combat/skill-rule.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';
import {
  areaEffectColors,
  attackColor,
  groundPulseCenter,
  isFullMoonSpin,
  visibleActionEffect,
} from './action-effects.ts';
import type { CombatEffectScene } from './combat-effect-draws.ts';
import { fixedGroundPoint } from './effect-space.ts';
import { sampleCastAura } from './cast-aura.ts';
import { sampleDashWake } from './dash-wake.ts';
import { sampleSlashArc } from './slash-arc.ts';
import { sampleStrayStrokes } from './stray-strokes.ts';

/** An ultimate throws half as many strokes again: a bigger hit reads as a busier one. */
const countFor = (style: StrayStrokeStyle, skill: Skill) =>
  Math.round(style.count * (skill === 3 ? 1.5 : 1));

function styleFor(skillId: CombatAction['skillId'], fallback: StrayStrokeStyle) {
  const own = skillFx(skillId)?.strays;
  return own === false ? undefined : (own ?? fallback);
}

/**
 * The accents of every effect in view that are drawn as plain beams: short rays out of the edge
 * of an area hit, bent strokes flung off a spinning weapon, the crescent of a cut, the wake of
 * a dash, and the ribbons of a cast aura. They are plain beams on the frame, so every
 * renderer draws the same ones, including a renderer that draws the rest of the effect itself.
 */
export function combatStrayDraws(scene: CombatEffectScene): Draw[] {
  const draws: Draw[] = [];
  if (scene.reducedMotion) return draws;
  const { view, subtick, positions } = scene;
  const groundPointAfter = scene.groundPointAfter ?? fixedGroundPoint;
  const now = view.tick + subtick;
  const roadTick = scene.roadTick ?? now;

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
    const runner = view.runners[action.slot];
    const radius = action.footprint?.radius;
    if (!runner || action.skill === 'basic' || action.fx === 'custom') continue;
    if (!radius || action.footprint?.halfAngle !== undefined) continue;
    bursting.add(action.slot + '/' + action.skill);
    // A spin throws its own strokes for as long as it turns.
    if (runner.spin?.skill === action.skill && !isFullMoonSpin(action)) continue;
    const style = styleFor(action.skillId, burstStrays);
    const effect = style && visibleActionEffect(view, action, now);
    if (!effect) continue;
    const center = isFullMoonSpin(action)
      ? (positions[action.slot] ?? action.to)
      : groundPulseCenter(effect, roadTick, groundPointAfter, runner.tickRate);
    const age = (effect.age * authoredCombatHz) / runner.tickRate;
    add(
      center,
      0,
      style,
      areaEffectColors(runner.hero, action.skillId, action.visual).boundary,
      sampleStrayStrokes(style, action.id, radius, age, countFor(style, action.skill)),
    );
  }

  for (const impact of view.areaImpacts) {
    const runner = view.runners[impact.slot];
    // The action of a burst already threw the strokes of its own hit.
    if (!runner || bursting.has(impact.slot + '/' + impact.skill)) continue;
    const skillId = `${runner.hero}:${skillKeys[impact.skill]}` as const;
    const style = styleFor(skillId, burstStrays);
    if (!style) continue;
    const point = groundPointAfter(impact, Math.max(0, roadTick - impact.tick), runner.tickRate);
    const age = ((now - impact.tick) * authoredCombatHz) / runner.tickRate;
    add(
      point,
      0,
      style,
      areaEffectColors(runner.hero, skillId, combatAttackEffect(runner.hero, impact.skill).visual)
        .boundary,
      sampleStrayStrokes(
        style,
        impact.tick * 31 + impact.slot * 7 + impact.skill,
        impact.radius,
        age,
        countFor(style, impact.skill),
      ),
    );
  }

  for (const runner of view.runners) {
    const spin = runner.spin;
    if (runner.respawn || !spin) continue;
    const spinId = `${runner.hero}:${skillKeys[spin.skill]}` as const;
    const style = styleFor(spinId, whirlStrays);
    if (!style) continue;
    const turned =
      ((spin.duration - spin.remaining + subtick) * authoredCombatHz) / runner.tickRate;
    const round = Math.floor(turned / style.lifeTicks);
    add(
      positions[runner.slot] ?? runner,
      scene.height(runner.slot),
      style,
      areaEffectColors(runner.hero, spinId, combatAttackEffect(runner.hero, spin.skill).visual)
        .boundary,
      sampleStrayStrokes(
        style,
        runner.slot * 97 + round * 13 + 5,
        spin.radius,
        turned - round * style.lifeTicks,
        countFor(style, spin.skill),
      ),
    );
  }

  // A cut leaves its crescent in the air in front of the cutter.
  for (const action of view.actions) {
    const runner = view.runners[action.slot];
    if (!runner || runner.respawn || action.skill === 'basic') continue;
    const fx = skillFx(action.skillId);
    const own = fx?.slashArc;
    const style =
      own === false
        ? undefined
        : (own ?? (fx?.weaponImpact === 'slash' ? defaultSlashArc : undefined));
    const effect = style && visibleActionEffect(view, action, now);
    if (!effect) continue;
    const footprint = action.footprint;
    const reach = footprint?.radius ?? slashArcReach;
    // A hit with an angle is cut across that angle; a hit all round is cut nearly all round.
    const sweep =
      footprint?.halfAngle !== undefined
        ? 2 * footprint.halfAngle + 0.4
        : footprint && action.aimKind === 'pulse'
          ? 5.4
          : style.sweep;
    const facing =
      action.facing ?? Math.atan2(action.to.x - action.from.x, action.to.z - action.from.z);
    const at = positions[action.slot] ?? runner;
    const lift = scene.height(action.slot);
    const age = (effect.age * authoredCombatHz) / runner.tickRate;
    const turn = (action.comboStep ?? action.id) % 2 ? -1 : 1;
    // The echoes carry the hero's own colour; the main crescent is near white.
    const echoColor = heroFx(runner.hero)?.tint ?? attackColor(runner.hero, action.visual);
    for (const { points, opacity, layer } of sampleSlashArc(
      style,
      action.id,
      age,
      reach,
      sweep,
      turn,
    )) {
      const place = ({ ahead, right, up }: (typeof points)[number]) => ({
        x: at.x + Math.sin(facing) * ahead + Math.cos(facing) * right,
        y: lift + up,
        z: at.z + Math.cos(facing) * ahead - Math.sin(facing) * right,
      });
      for (let index = 1; index < points.length; index++) {
        const from = points[index - 1]!;
        const to = points[index]!;
        const width = (from.width + to.width) / 2;
        if (width < 0.01) continue;
        draws.push({
          kind: 'beam',
          from: place(from),
          to: place(to),
          width,
          // The leading end of the cut is its brightest.
          ink: {
            color: layer ? echoColor : style.color,
            opacity: opacity * (0.55 + 0.45 * to.along),
            blend: 'add',
          },
        });
      }
    }
  }

  // A dash leaves a wake behind the mover for as long as it is fast.
  for (const runner of view.runners) {
    const dash = runner.dash;
    if (!dash || runner.respawn) continue;
    const own = skillFx(`${runner.hero}:${skillKeys[dash.skill]}`)?.dashWake;
    const style = own === false ? undefined : (own ?? defaultDashWake);
    const dx = dash.to.x - dash.from.x;
    const dz = dash.to.z - dash.from.z;
    const distance = Math.hypot(dx, dz);
    const speed = (distance * runner.tickRate) / Math.max(1, dash.ticks);
    if (!style || speed < dashWakeSpeed) continue;
    const at = positions[runner.slot] ?? runner;
    const lift = scene.height(runner.slot);
    const elapsed = ((dash.elapsed + subtick) * authoredCombatHz) / runner.tickRate;
    const ticks = (dash.ticks * authoredCombatHz) / runner.tickRate;
    // Behind the mover is against the way it travels; to its side is across that.
    const backX = -dx / distance;
    const backZ = -dz / distance;
    const seed = runner.slot * 53 + dash.skill * 7 + 3;
    for (const streak of sampleDashWake(style, seed, elapsed, ticks, speed)) {
      const point = (back: number) => ({
        x: at.x + backX * back + backZ * streak.side,
        y: lift + streak.height,
        z: at.z + backZ * back - backX * streak.side,
      });
      // Brightest and widest by the body, thinning to nothing at the tail.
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
          ink: { color: style.color, opacity: streak.opacity * weight, blend: 'add' },
        });
      }
    }
  }

  // Cast auras wind around their caster from the cast, whatever the skill does afterwards.
  for (const action of view.actions) {
    const runner = view.runners[action.slot];
    const aura = skillFx(action.skillId)?.castAura;
    if (!aura || !runner || runner.respawn || now >= (action.cancelledAt ?? Infinity)) continue;
    const center = positions[action.slot] ?? runner;
    const lift = scene.height(action.slot);
    const age = ((now - action.tick) * authoredCombatHz) / runner.tickRate;
    for (const { points, opacity } of sampleCastAura(aura, action.id, age))
      for (let index = 1; index < points.length; index++) {
        const from = points[index - 1]!;
        const to = points[index]!;
        const weight = 0.25 + 0.75 * to.along;
        draws.push({
          kind: 'beam',
          from: { x: center.x + from.x, y: lift + from.y, z: center.z + from.z },
          to: { x: center.x + to.x, y: lift + to.y, z: center.z + to.z },
          width: aura.width * weight,
          ink: { color: aura.color, opacity: opacity * weight, blend: 'add' },
        });
      }
  }
  return draws;
}
