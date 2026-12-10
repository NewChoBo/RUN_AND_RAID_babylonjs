import type { CameraPose } from '@run-and-raid/engine-core/camera.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { slimeHeadHeight } from '#content/monsters/slime.ts';
import { fieldHealthBars, practiceTarget } from '#content/combat/field-assets.ts';
import { combatAimFacing } from '#game/combat/combat-facing.ts';
import type { CombatMatch, CombatView } from '#game/combat/combat-match.ts';
import type {
  CombatAction,
  CombatAim,
  CombatantView,
  CombatTarget,
} from '#game/combat/combat-state.ts';
import { feetHeight } from '#game/combat/combat-floor.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import type { TerrainQuery } from '#game/terrain/terrain.ts';
import { visibleSlots, type VisionRules } from '#game/vision/vision.ts';
import type { SightGrid } from '../vision/veil.ts';
import { resolveFieldMap, type FieldMapSource } from '#content/terrain/field-maps.ts';
import type { GroundAt } from '../combat/aim/ground-aim.ts';
import type { FieldPoint } from '#game/session/field-movement.ts';
import type { PracticeEncounter } from '#game/session/practice-session.ts';
import type { FieldRunView } from '#game/session/field-run.ts';
import { FIELD_DORMANT_TICKS } from '#game/session/field-match.ts';
import { monsterKinds, type MonsterKind } from '#game/monsters/monster-kinds.ts';
import { monsterLook, monsterModelId } from '#content/monsters/monster-models.ts';
import { fuseTint, monsterFuse } from '../actors/monster-warning-draws.ts';
import { monsterMotion } from '../actors/slime-motion.ts';
import { slime } from '#game/monsters/slime.ts';
import type { MotionClips, MotionPlayback } from '../actors/combat-motion.ts';
import { LayeredPoseResolver, type LayeredPose } from '../actors/layered-pose.ts';
import type { ActorBox } from '@run-and-raid/engine-core/contract/report.ts';
import { jetFuelShare } from '../combat/hud/fuel-gauge.ts';
import { fxBodyScale, type FxBodyScale } from '../combat/effects/body-scale.ts';
import { healthMeter, type CombatVitals } from '../combat/hud/health-display.ts';
import { practiceSlimeFrame, practiceTargetHit } from './practice-actor-frame.ts';
import { practiceCameraPose } from './practice-camera.ts';
import type { FieldFrameInput } from '../actors/field-look.ts';
import { createFieldPlayerPresentation } from '../actors/field-player-presentation.ts';

/** What the practice scene reads from the running practice session. */
export interface PracticeSceneSource {
  readonly structures?: { readonly removedPlacements: ReadonlySet<number> };
  readonly terrain?: Pick<TerrainQuery, 'groundAt' | 'rayBlocked' | 'placed'>;
  /** The fog of war: how far the player's side sees. Absent where everything is seen. */
  readonly vision?: VisionRules;
  /** What the player's side sees, cell by cell, while the fog is on. */
  readonly sight?: SightGrid;
  readonly hero: HeroId;
  readonly playerSlot: number;
  readonly encounter: PracticeEncounter;
  /** The map the field stands on, by its id. Absent on the open meadow. */
  readonly map?: FieldMapSource;
  readonly combatView: CombatView & Partial<Pick<CombatMatch, 'basicProjectiles'>>;
  readonly action: CombatAction | undefined;
  readonly facing: number;
  /** The rounds, monsters, gems and lightning of a run. */
  readonly run?: FieldRunView;
  positionAfter(combatant: CombatantView, ticks: number): FieldPoint;
  actionTargetPoint(slot: number, target: CombatTarget): Readonly<FieldPoint> | undefined;
}

/** What a renderer reports about the models it loaded. Lengths are in metres. */
export interface PracticeModels {
  readonly hero: MotionClips;
  readonly heroHeight: number;
  readonly slime?: MotionClips;
  /** Aim boxes around each model's origin. The practice target's box is shared content. */
  readonly boxes: { readonly hero: ActorBox; readonly slime?: ActorBox };
  /** A run's monster models by model id: their clips and aim boxes. */
  readonly monsters?: Readonly<
    Record<string, { readonly clips: MotionClips; readonly box: ActorBox }>
  >;
}

export interface PracticeFrameInput extends FieldFrameInput {
  readonly aim?: CombatAim | null;
  readonly reducedMotion: boolean;
}

export interface PracticeActorFrame {
  readonly slot: number;
  readonly kind: 'hero' | 'slime' | 'target' | 'monster';
  /** The stage model of a run's monster. */
  readonly model?: string;
  readonly visible: boolean;
  readonly position: Vec3;
  /** Absent while the actor keeps the facing it had. */
  readonly yaw?: number;
  /** Clip samples to apply to the model's bones this frame. */
  readonly pose?: LayeredPose;
  readonly vitals: CombatVitals;
  readonly hit: boolean;
  /** Whether the actor stands on the field and darkens the ground under it. */
  readonly shadow: boolean;
  /** Height of the ground under the body, where its shadow lies. */
  readonly ground?: number;
  /** How much of the actor shows while it fades into or out of the fog. Whole when absent. */
  readonly opacity?: number;
  /** sRGB hex multiplied into the model's colours: a monster kind's tint, or its fuse's blink. */
  readonly tint?: string;
  /** Height of the health bar and damage numbers above `position`. */
  readonly barHeight: number;
  /** How much status effects around a monster's body grow to it. A hero's size when absent. */
  readonly bodyScale?: FxBodyScale;
  /** Size of the health bar. Practice targets have none. */
  readonly bar?: { readonly width: number; readonly thickness: number; readonly ally: boolean };
  /** How full the jet is, from 0 to 1, for a hero with one: a thin gauge over the health bar. */
  readonly fuel?: number;
}

export interface PracticeFrame {
  readonly groundAt?: GroundAt;
  readonly rayBlocked?: TerrainQuery['rayBlocked'];
  /** The ground the player's side sees, around the player: darkness lies beyond it. */
  readonly fog?: { readonly center: Vec3; readonly radius: number };
  /** Whether the player's side sees the ground at a point now. Absent without a fog. */
  readonly sees?: (x: number, z: number) => boolean;
  readonly camera: CameraPose;
  /** Indexed by combat slot. */
  readonly actors: readonly PracticeActorFrame[];
  /** Ground ring warning of the slime's melee attack. */
  readonly tell?: { readonly position: Vec3; readonly radius: number; readonly opacity: number };
  /** Ground rings warning of the bites a run's monsters are winding up. */
  readonly tells?: readonly {
    readonly position: Vec3;
    readonly radius: number;
    readonly opacity: number;
  }[];
  readonly aim?: CombatAim;
  /** Weapon swing for blade trails. */
  readonly swing: ReturnType<ReturnType<typeof createFieldPlayerPresentation>>['swing'];
  /** The clock values the frame was built for, for effects that sample the combat view. */
  readonly seconds: number;
  readonly dt: number;
  readonly subtick: number;
  readonly reducedMotion: boolean;
}

/** Seconds for a body to fade halfway into or out of the fog. */
const revealHalfLife = 0.06;

/** Cross-fade length when an actor's body take changes. */
export const PRACTICE_POSE_TRANSITION = 0.1;

/**
 * The practice scene for one rendered frame: camera, actors with resolved poses, vitals, bars and
 * the aim preview. Every renderer applies the same frame with its own SDK objects.
 */
export function createPracticeFrames(
  source: PracticeSceneSource,
  models: Pick<PracticeModels, 'hero' | 'heroHeight' | 'slime' | 'monsters'>,
) {
  const present = createFieldPlayerPresentation(
    source.hero,
    source.playerSlot,
    models.hero,
    (slot, target) => source.actionTargetPoint(slot, target),
  );
  const resolvers = new Map<number, LayeredPoseResolver>();
  function pose(slot: number, clips: MotionClips, playback: MotionPlayback, dt: number) {
    let resolver = resolvers.get(slot);
    if (!resolver)
      resolvers.set(slot, (resolver = new LayeredPoseResolver(clips, PRACTICE_POSE_TRANSITION)));
    const layers = resolver.resolve(playback, dt);
    return layers && { pose: layers };
  }
  const bars = fieldHealthBars;
  const elimination = resolveFieldMap(source.map)?.battle?.elimination;
  const groundAt = source.terrain?.groundAt;
  let cameraFloor: number | undefined;
  /** How much of each actor shows, by slot, as it fades with the fog. */
  const reveal: number[] = [];

  return (input: PracticeFrameInput): PracticeFrame => {
    const view = source.combatView;
    const { tick, combatants } = view;
    const { position, subtick, dt } = input;
    const aimYaw = input.look ? source.facing : input.aim ? combatAimFacing(input.aim) : undefined;
    let tell: PracticeFrame['tell'];
    const tells: NonNullable<PracticeFrame['tells']>[number][] = [];
    let swing: PracticeFrame['swing'];
    // In a fog, a body of another side shows only while the player's side sees it: where the
    // grid sees its ground, or, without a grid, where its eyes reach it.
    const player = combatants[source.playerSlot];
    const sight = source.vision && player ? source.sight : undefined;
    const seen =
      source.vision && player && !sight
        ? visibleSlots(combatants, player.team, source.vision, source.terrain?.rayBlocked)
        : undefined;
    const unseen = (slot: number) => {
      if (sight) {
        const combatant = combatants[slot]!;
        return combatant.team !== player!.team && !sight.seen(combatant.x, combatant.z);
      }
      return !!seen && !seen.has(slot);
    };
    const fogged = !!sight || !!seen;
    const shown = combatants.map((combatant): PracticeActorFrame => {
      const slot = combatant.slot;
      if (slot === source.playerSlot) {
        const frame = present({
          ...input,
          aimYaw,
          view,
          action: source.action,
          turnDt: input.look ? dt : undefined,
        });
        swing = frame.swing;
        const idle = models.hero.has('idle');
        // A standing rig without an idle clip holds the first frame of its run.
        const playback: MotionPlayback = frame.playback ?? {
          pose: {
            clip: idle ? 'idle' : frame.run,
            seconds: idle ? input.seconds : 0,
            loop: true,
          },
        };
        return {
          slot,
          kind: 'hero',
          visible: !combatant.respawn,
          position: { x: position.x, y: input.height, z: position.z },
          yaw: frame.yaw,
          ...pose(slot, models.hero, playback, dt),
          vitals: healthMeter(combatant, tick),
          hit: practiceTargetHit(view, slot),
          shadow: !combatant.respawn,
          ground: combatant.floor,
          barHeight: models.heroHeight + bars.hero.lift,
          // Over the shoulder the hero's own bar would stand in the middle of the view; the HUD
          // shows its health.
          ...(!input.look && {
            bar: { width: bars.hero.width, thickness: bars.hero.thickness, ally: true },
          }),
          fuel: jetFuelShare(combatant),
        };
      }
      const point = combatant.respawn ? combatant : source.positionAfter(combatant, subtick);
      const run = source.run;
      const reserved = run?.reserveKind(slot);
      if (run && reserved) {
        const model = monsterModelId(reserved);
        const clips = models.monsters?.[model];
        const kind = run.enemyKind(slot);
        const body: MonsterKind = monsterKinds[reserved];
        const look = monsterLook(reserved);
        const fuse = combatant.respawn
          ? undefined
          : monsterFuse(run.telegraphs, slot, tick + subtick, combatant.tickRate);
        const tint = fuse ? fuseTint(look.tint, fuse, input.reducedMotion) : look.tint;
        // A boss and a champion always show their health; the rest show it once they are hurt.
        const marked = slot === run.bossSlot || !!body.elite;
        const motion =
          kind && clips
            ? monsterMotion(look.clips, clips.clips, view, combatant, subtick, FIELD_DORMANT_TICKS)
            : undefined;
        if (motion?.charge !== undefined && !unseen(slot))
          tells.push({
            position: { x: point.x, y: combatant.floor, z: point.z },
            radius: body.projectile ? 0.55 : body.reach,
            opacity: 0.42 + motion.charge * 0.58,
          });
        const playback: MotionPlayback | undefined = motion && {
          pose: motion.loop
            ? {
                clip: motion.clip,
                seconds: input.reducedMotion ? 0 : motion.seconds,
                loop: true,
              }
            : { clip: motion.clip, seconds: motion.seconds },
        };
        return {
          slot,
          kind: 'monster',
          model,
          visible: !!playback,
          position: { x: point.x, y: feetHeight(combatant, subtick), z: point.z },
          ...(!combatant.respawn && { yaw: combatant.yaw }),
          ...(playback && clips && pose(slot, clips.clips, playback, dt)),
          vitals: healthMeter(combatant, tick),
          hit: practiceTargetHit(view, slot),
          shadow: !!playback && !combatant.respawn,
          ground: combatant.floor,
          barHeight: look.headHeight,
          bodyScale: fxBodyScale({ height: body.bodyHeight, radius: body.bodyRadius }),
          ...(tint && { tint }),
          ...((marked || combatant.hp < combatant.stats.hp) && {
            bar: {
              width:
                slot === run.bossSlot
                  ? bars.enemy.width * 2
                  : body.elite
                    ? bars.enemy.width * 1.5
                    : bars.enemy.width,
              thickness: bars.enemy.thickness,
              ally: false,
            },
          }),
        };
      }
      if (
        (source.encounter === 'map-battle' || (slot === 1 && source.encounter === 'slime')) &&
        models.slime
      ) {
        const enemy = practiceSlimeFrame(
          view,
          combatant,
          models.slime,
          point,
          subtick,
          input.reducedMotion,
          elimination ? FIELD_DORMANT_TICKS : undefined,
        );
        if (enemy.tellOpacity !== undefined && !unseen(slot)) {
          const ring = {
            position: { ...enemy.position, y: combatant.floor },
            radius: slime.reach,
            opacity: enemy.tellOpacity,
          };
          if (source.encounter === 'map-battle') tells.push(ring);
          else tell = ring;
        }
        const playback: MotionPlayback | undefined = enemy.playback && {
          pose: enemy.playback.loop
            ? { ...enemy.playback, loop: true }
            : { clip: enemy.playback.clip, seconds: enemy.playback.seconds },
        };
        return {
          slot,
          kind: 'slime',
          visible: !!playback,
          position: enemy.position,
          ...(enemy.yaw !== undefined && { yaw: enemy.yaw }),
          ...(playback && pose(slot, models.slime, playback, dt)),
          vitals: enemy.vitals,
          hit: practiceTargetHit(view, slot),
          shadow: !combatant.respawn,
          ground: combatant.floor,
          barHeight: slimeHeadHeight,
          bodyScale: fxBodyScale({
            height: monsterKinds.slime.bodyHeight,
            radius: monsterKinds.slime.bodyRadius,
          }),
          bar: { width: bars.enemy.width, thickness: bars.enemy.thickness, ally: false },
        };
      }
      return {
        slot,
        kind: 'target',
        visible: !combatant.respawn,
        position: { x: point.x, y: feetHeight(combatant, subtick), z: point.z },
        vitals: healthMeter(combatant, tick),
        hit: practiceTargetHit(view, slot),
        shadow: !combatant.respawn,
        ground: combatant.floor,
        barHeight: practiceTarget.box.head,
      };
    });
    // A body coming into sight fades in over a few frames, and one leaving it fades out.
    const keep = input.reducedMotion ? 0 : Math.pow(0.5, dt / revealHalfLife);
    const actors = shown.map((actor) => {
      const target = fogged && unseen(actor.slot) ? 0 : 1;
      const from = reveal[actor.slot] ?? target;
      const amount = Math.abs(target - from) < 0.02 ? target : target + (from - target) * keep;
      reveal[actor.slot] = amount;
      if (amount === 1) return actor;
      if (amount === 0) return { ...actor, visible: false, shadow: false, bar: undefined };
      return { ...actor, opacity: amount, ...(amount < 0.5 && { bar: undefined }) };
    });
    const floor = combatants[source.playerSlot]?.floor ?? 0;
    cameraFloor =
      cameraFloor === undefined || input.reducedMotion
        ? floor
        : floor + (cameraFloor - floor) * Math.exp(-dt / 0.15);
    return {
      ...(groundAt && { groundAt, rayBlocked: source.terrain?.rayBlocked }),
      ...(sight && { sees: (x: number, z: number) => sight.seen(x, z) }),
      ...(source.vision &&
        player && {
          fog: {
            center: { x: position.x, y: player.floor, z: position.z },
            radius: source.vision.radius,
          },
        }),
      camera: input.look
        ? input.look.camera(
            position,
            models.heroHeight,
            input.height,
            source.terrain && ((from, to) => source.terrain!.rayBlocked(from, to)),
            dt,
          )
        : practiceCameraPose(position, models.heroHeight, cameraFloor),
      actors,
      ...(tell && { tell }),
      ...(tells.length && { tells }),
      ...(input.aim && { aim: input.aim }),
      swing,
      seconds: input.seconds,
      dt,
      subtick,
      reducedMotion: input.reducedMotion,
    };
  };
}
