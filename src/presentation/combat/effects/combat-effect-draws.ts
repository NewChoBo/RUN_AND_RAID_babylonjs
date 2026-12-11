import type { CameraPose } from '@run-and-raid/engine-core/camera.ts';
import type { Draw, Shape } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { combatAttackEffect } from '#content/combat/attack-effects.ts';
import { elementLook, heroFx, skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatPoint, Skill, Team } from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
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
import { rangeLineMetres, ringBrushRoughness } from './area/area-impact-rim.ts';
import {
  createFxHomingSampler,
  fixedGroundPoint,
  flatFxGround,
  type FxActorPosition,
  type FxGround,
  type FxHomingSampler,
  type FxObjectiveBodyOf,
  type FxObjectiveContact,
} from './effect-space.ts';
import type { ShellBody } from './status/barrier-shell.ts';
import type { FxBodyScale } from './body-scale.ts';
import type { StatusName } from './status/status-marks.ts';
import type { FxObjectiveMark } from './status/quarry-mark.ts';
import { firePillarFrame } from './area/fire-pillar.ts';
import { showsActionBody } from './action-body.ts';
import { shotElement } from '../projectile-view.ts';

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
  /**
   * Whether a combatant's swung weapon leaves its own trail on this stage. A swing that leaves none
   * shows a cut of light instead. None leaves a trail when absent.
   */
  hasBladeTrail?(slot: number): boolean;
  /** Hit fragments spread across the plane that faces this camera. */
  readonly camera: CameraPose;
  readonly reducedMotion: boolean;
  /** The clock of ground that moves under an effect. `view.tick + subtick` when absent. */
  readonly groundAt?: FxGround | undefined;
  readonly groundTick?: number;
  readonly homing?: FxHomingSampler;
  readonly groundPointAfter?: GroundPointAfter;
  /** The team of whoever watches. A concealed rival's marks are hidden from it. All shown when absent. */
  readonly viewerTeam?: Team;
  /**
   * Where a rushing combatant stands some ticks from now, which its wind trails from. Its own
   * position when absent.
   */
  readonly dashPosition?: FxActorPosition;
  /**
   * Where the shoulders of a combatant's posed body stood in the last frame, left then right.
   * A body that is not posed, or a stage that cannot say, gives none.
   */
  shoulders?(slot: number): readonly [Vec3, Vec3] | undefined;
  /** How high a combatant's health bar stands above its feet. 2.2 m when absent. */
  barHeight?(slot: number): number;
  /** How much the marks around a body bigger than a hero's grow. A hero's size when absent. */
  bodyScale?(slot: number): FxBodyScale | undefined;
  /** The words a status is named by over a combatant. No names are written when absent. */
  statusName?(name: StatusName): string;
  /** Where marks over a target that is not a combatant stand. None when absent. */
  readonly objectiveMark?: FxObjectiveMark;
  /** Where an effect on a target that is not a combatant touches it. None when absent. */
  readonly objectiveContact?: FxObjectiveContact;
  /** The body of a target that is not a combatant, which effects on it grow around. */
  readonly objectiveBody?: FxObjectiveBodyOf;
}

const defaultHoming = createFxHomingSampler();

/**
 * The plainest marks of a combat view: the brushed rim of each area an action strikes and the
 * outline of a sector, streaks of light circling a spin whose weapon leaves no trail of its own,
 * and a ball for a shot that follows its target and has no flight of its own. The shared draws
 * (`combatSharedDraws`) include them.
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
  /**
   * The line that marks where a range ends: thin, as wide whatever the radius and brushed on, with
   * its outer edge at `radius`.
   */
  function rim(point: CombatPoint, radius: number, color: string, opacity: number, y = 0.055) {
    if (radius <= 0 || opacity <= 0) return;
    draws.push({
      kind: 'ring',
      center: onGround(point, y),
      radius: radius - rangeLineMetres / 2,
      thickness: rangeLineMetres,
      ink: { color, opacity, roughness: ringBrushRoughness },
    });
  }

  for (const action of view.actions) {
    // A laser along a shot's path is drawn for every renderer (combatSharedDraws).
    const effect = visibleActionEffect(view, action, now);
    if (!effect) continue;
    const { age, duration } = effect;
    const radius = action.footprint?.radius ?? 0;
    const fade = 1 - age / duration;
    const tickRate = view.combatants[action.slot]!.tickRate;
    // A burst on the ground is drawn for every renderer (combatSharedDraws).
    if (groundPulseLight(effect, reducedMotion, tickRate)) continue;
    // A pillar of fire is drawn for every renderer (combatSharedDraws).
    if (firePillarFrame(action, now, tickRate, reducedMotion)) continue;
    // A thrown hammer's burst is drawn for every renderer (combatSharedDraws).
    if (action.fx === 'hammerThrow' && action.motionImpact && action.motionImpact !== 'pending')
      continue;
    if (action.fx === 'hammerSlam' && action.impactOrigin) {
      rim(action.impactOrigin, radius, '#ffd17a', 0.9 * fade);
      rim(action.impactOrigin, radius * Math.min(1, 0.3 + age / 8), '#ffd17a', fade);
    } else if (action.fx === 'hammerLeap' && action.phase === 'ground') {
      rim(action.to, radius, '#ffd17a', fade);
    } else if (action.fx === 'arrowRain') {
      // A rain of arrows is drawn for every renderer (combatSharedDraws).
    } else if (showsActionBody(view, action)) {
      // Every other area whose body is shown marks the boundary it hits. A finishing spin turns
      // around its combatant.
      const center = isFullMoonSpin(action)
        ? (positions[action.slot] ?? action.to)
        : groundPulseCenter(effect, groundTick, groundPointAfter, tickRate);
      const vortex = sampleVortexField(effect, tickRate, reducedMotion);
      if (vortex) {
        // A pulling field is drawn for every renderer (combatSharedDraws).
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
    // A spin whose weapon leaves its own trail shows the trail instead.
    if (!combatant.respawn && combatant.spin && !scene.hasBladeTrail?.(combatant.slot)) {
      const point = positions[combatant.slot] ?? combatant;
      const color = areaEffectColors(
        combatant.hero,
        `${combatant.hero}:${skillKeys[combatant.spin.skill]}`,
        combatAttackEffect(combatant.hero, combatant.spin.skill).visual,
      ).boundary;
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
    // Arrows shot into the air are drawn for every renderer (combatSharedDraws).
  }

  // The flames of a splash are drawn for every renderer (combatSharedDraws); its rim is an accent.

  // Shots in flight are drawn for every renderer (combatSharedDraws).

  for (const recorded of view.homingShots) {
    const { shot, point } = homing.frame(recorded, view.combatants, view.tick, subtick);
    if (shot.impactTick !== null) continue;
    // Basic shots and the balls of skills that follow their targets are drawn for every renderer
    // (combatSharedDraws).
    if (shot.skill === 'basic' || skillFx(`${shot.hero}:${skillKeys[shot.skill]}`)?.homingFlight)
      continue;
    // Lances of ice are drawn for every renderer (combatSharedDraws).
    if (heroFx(shot.hero)?.ice) continue;
    // A thrown weapon is drawn for every renderer (combatSharedDraws).
    if (shotDraw(shot)?.block) continue;
    // A shot laid over with an element takes the element's colour.
    const element = shotElement(view.combatants, shot);
    ball(
      at(point, point.height),
      0.17,
      element
        ? elementLook(element).color
        : attackColor(shot.hero, combatAttackEffect(shot.hero, shot.skill).visual),
      0.9,
    );
  }

  // Hits burst for every renderer (combatSharedDraws).
  return draws;
}
