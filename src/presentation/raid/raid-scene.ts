import type {
  Draw,
  Frame,
  NodeFrame,
  PoseLayer,
} from '@run-and-raid/engine-core/contract/frame.ts';
import type {
  ActorBox,
  AssetReport,
  ModelReport,
} from '@run-and-raid/engine-core/contract/report.ts';
import type { ModelSpec, StageSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import { clipTable } from '@run-and-raid/engine-core/runtime/clips.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { heroBodyScale, heroModelScale } from '#content/characters/catalogs/hero-scale.ts';
import { RAID_COURSE_LIGHTING } from '#content/raid/arena/course-lighting.ts';
import { DAYLIGHT_PROBE } from '#content/terrain/field-lighting.ts';
import { actorShadow } from '../combat/actor-shadow.ts';
import { heroBasicReach } from '#game/heroes/hero-catalog.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { BASIC_HALF_ANGLE } from '#game/combat/combat-ground.ts';
import { RAID_CAMERA, raidCameraPose, raidCameraRig } from '#game/raid/movement/raid-sight.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import { RAID_FRONT_Z, RAID_REAR_Z } from '#game/raid/movement/runner-motion.ts';
import { RAID_HZ, RAID_ROAD_WIDTH } from '#game/raid/raid-rules.ts';
import type { CombatAim, CombatantView } from '#game/combat/combat-state.ts';
import { createActorPoses, type ActorPoses } from '../actors/actor-poses.ts';
import type { MotionClips } from '../actors/combat-motion.ts';
import { heroModelSpec, type HeroModelSource } from '../actors/hero-model.ts';
import { combatAccentDraws } from '../combat/effects/combat-accent-draws.ts';
import { combatSharedDraws } from '../combat/effects/combat-shared-draws.ts';
import { createTurretFrames, createTurretModels } from '../combat/effects/deployed/turrets.ts';
import { createTrainingGallery } from './training/training-gallery.ts';
import { trainingDummy, trainingDummyDraws } from './training/training-dummy.ts';
import type { StatusName } from '../combat/effects/status/status-marks.ts';
import { combatDecoyStyle } from '../combat/effects/status/decoy.ts';
import { barrierShellDraws } from '../combat/effects/status/barrier-shell-draws.ts';
import { heroAttachmentDraws } from '../combat/effects/hero-attachment-draws.ts';
import {
  createWeaponTrails,
  hasWeaponTrail,
  heroShoulders,
  type WeaponTrailHost,
  type WeaponTrailWearer,
} from '../combat/effects/motion/weapon-trail.ts';
import { fuelGaugeDraws, fuelGaugeLift, jetFuelShare } from '../combat/hud/fuel-gauge.ts';
import {
  damageTrail,
  healthBarLook,
  healthMeter,
  type CombatVitals,
} from '../combat/hud/health-display.ts';
import { battleLightingSpec } from '../rendering/battle-lighting-levels.ts';
import {
  composeRotations,
  pitchRotation,
  rollRotation,
  turnOf,
  yawRotation,
} from '../rendering/turn.ts';
import { raidBearingDraws, raidPingDraws } from './raid-marks.ts';
import { raidHazardDraws } from './raid-hazard.ts';
import { raidArenaModels, raidArenaNodes } from './raid-arena-scenery.ts';
import { raidWagonMarkerHeight, raidWagonModels, raidWagonNodes } from './raid-wagon-rig.ts';
import { raidEffectSpace } from './raid-effect-space.ts';
import { raidAimGuideDraws } from './raid-aim.ts';
import { createSummonModels, summonPreviewFrame } from '../combat/aim/summon-preview.ts';
import { aimedCombatant, aimTargetMarkDraws } from '../combat/aim/target-mark.ts';
import type { RaidFrameSample, RaidPresentationFrame } from './raid-presentation.ts';
import {
  createRaidRunnerMotion,
  raidRunnerBody,
  raidRunnerGroundRing,
} from './raid-runner-presentation.ts';

/** What the stage draws for one runner in a frame. */
export interface RaidRunnerMark {
  readonly slot: number;
  readonly hero: HeroId;
  /** The node that shows the runner's model. Absent until the model has loaded. */
  readonly node: number | undefined;
  /** Where the runner stands, feet on this point. */
  readonly position: Vec3;
  readonly yaw: number;
  readonly ally: boolean;
  /** Whether the ground ring under the runner is drawn. */
  readonly ringed: boolean;
  /** Whether a cursor can pick the runner. */
  readonly pickable: boolean;
  /** The upright box a cursor picks. */
  readonly box: ActorBox;
  /** The height of everything over the runner's head, above its feet. */
  readonly barHeight: number;
  readonly vitals: CombatVitals;
  readonly corpseSeconds: number | undefined;
  /** Whether the runner's model plays takes. A model without a stride take stands still. */
  readonly animated: boolean;
  /** What the runner's motion plays this frame. Absent while it is thrown about or not shown. */
  readonly motion: ReturnType<ReturnType<typeof createRaidRunnerMotion>['draw']>;
}

/** What the raid stage drew in a frame, which the aim reads to find what a cursor is over. */
export interface RaidSceneState {
  readonly frame: RaidPresentationFrame;
  /** By slot. A runner out of sight has no mark. */
  readonly combatants: readonly (RaidRunnerMark | undefined)[];
  /** The height of everything over a runner's head, shown or not. */
  barHeight(slot: number): number;
  /** How high above the road a mark over the wagon floats. */
  readonly wagonMarkerHeight: number;
}

/** The model id of a hero. Every runner of that hero is a node of it. */
export const raidHeroModel = (hero: HeroId) => 'raid.hero.' + hero;
/** Node ids: a runner's is its slot, and its decoy's is this much higher. */
export const RAID_DECOY_NODE = 100;

const barSize = { width: 1.48, thickness: 0.22 } as const;
/** How far the bar is above the head of a model that carries its own size. */
const barLift = 0.26;
const standInBarHeight = 2.2 * heroBodyScale;
const standIn = { height: 1.86 * heroBodyScale, radius: 0.42 * heroBodyScale } as const;
/** The stand-in body takes the stage light; the rings glow as the lit team colours did. */
const teamColor = { ally: '#61dad0', rival: '#ff667a' } as const;
const ringInk = {
  ally: { color: '#c6ffff', opacity: 1 },
  rival: { color: '#ffcfea', opacity: 1 },
  local: { color: '#94bd42', opacity: 1 },
} as const;
const shadowInk = { color: '#1a1b23', opacity: 0.55 } as const;
const shadowRadius = 0.5 * heroBodyScale;
const reachInk = { color: '#98dccd', opacity: 0.62 } as const;
const reachEdge = Array.from({ length: 33 }, (_, index) => {
  const angle = BASIC_HALF_ANGLE * (index / 16 - 1);
  return { x: Math.sin(angle), z: Math.cos(angle) };
});

/** The raid course for a driver to prepare. Hero models are loaded as the roster is known. */
export function raidStageSpec(): StageSpec {
  const { fog, sun } = RAID_COURSE_LIGHTING;
  const { mapSize, frustumPadding, depthBias, normalBias, darkness } = sun.shadow;
  // Every caster the chase camera can see, from behind the rearmost runner to the far plane.
  const rear = raidCameraPose({ x: 0, z: RAID_REAR_Z }, raidCameraRig('target')).eye.z;
  const far = RAID_FRONT_Z + RAID_CAMERA.far;
  const halfWidth = RAID_ROAD_WIDTH / 2 + sun.shadow.roadsideMargin;
  const min = { x: -halfWidth, y: 0, z: rear };
  return {
    lens: RAID_CAMERA,
    environment: {
      background: '#7db8de',
      lighting: battleLightingSpec(RAID_COURSE_LIGHTING),
      probe: DAYLIGHT_PROBE,
      shadow: {
        min,
        max: { x: halfWidth, y: sun.shadow.sceneryHeight, z: far },
        mapSize,
        frustumPadding,
        depthBias,
        normalBias,
        darkness,
        enhanced: { min, max: { x: halfWidth, y: sun.shadow.enhancedSceneryHeight, z: far } },
      },
      fog: { color: fog.color, start: fog.startMetres, end: fog.endMetres },
    },
    models: [...raidArenaModels(), ...raidWagonModels()],
    statics: [],
  };
}

export interface RaidSceneHost {
  /** Where a hero's model is. */
  model(hero: HeroId, outfit: string | undefined): HeroModelSource;
  /** Load models into the stage. The report covers the ones that loaded. */
  prepare(models: readonly ModelSpec[]): Promise<AssetReport>;
  /** Where the stage posed the heroes' weapons, for their trails. No trails when absent. */
  readonly trails?: WeaponTrailHost;
  /** The words a status is named by over a combatant. No names when absent. */
  statusName?(name: StatusName): string;
}

interface HeroModel {
  readonly outfit: string | undefined;
  readonly copies: number;
  /** Whether the model carries its own size. */
  readonly authored: boolean;
  ready: Promise<boolean>;
  failed?: true;
  loaded?: {
    readonly clips: MotionClips | undefined;
    readonly box: ActorBox;
    readonly edges: ModelReport['edges'];
  };
}

interface RunnerActor {
  readonly hero: HeroId;
  readonly motion: ReturnType<typeof createRaidRunnerMotion>;
  /** The loaded model the poses are for. */
  model?: HeroModel;
  poses?: ActorPoses | undefined;
  decoyPoses?: ActorPoses | undefined;
  yaw: number;
  /** The pose the motion last asked for. A frame is a full snapshot, so it is sent again. */
  layers?: readonly PoseLayer[] | undefined;
}

/**
 * A runner that falls without a death take tips over backward on the course, whichever way it
 * faces, and one that staggers leans about its own forward axis.
 */
function runnerTurn(yaw: number, pitch: number, roll: number) {
  return pitch
    ? turnOf(composeRotations(pitchRotation(pitch), yawRotation(yaw), rollRotation(roll)))
    : { yaw, pitch: 0, roll };
}

/**
 * Build the frames a driver draws from the raid's presentation frames. It loads the model of
 * each hero it shows, and keeps each runner's motion between frames.
 */
export function createRaidScene(host: RaidSceneHost) {
  const models = new Map<HeroId, HeroModel>();
  const summons = createSummonModels((specs) => host.prepare(specs));
  const turretModels = createTurretModels((specs) => host.prepare(specs));
  const turrets = createTurretFrames();
  const gallery = createTrainingGallery();
  /** Ask for a hero's model. One that is held or on its way is not asked for again. */
  function want(hero: HeroId, outfit: string | undefined, combatants = 1, retry = false) {
    // A hero with a decoy shows a second copy of itself.
    const copies = combatants * (combatDecoyStyle(hero) ? 2 : 1);
    const held = models.get(hero);
    if (held && held.outfit === outfit && held.copies >= copies && !(retry && held.failed))
      return held;
    const source = host.model(hero, outfit);
    const id = raidHeroModel(hero);
    const entry: HeroModel = {
      outfit,
      copies,
      authored: source.authored,
      ready: Promise.resolve(false),
    };
    models.set(hero, entry);
    entry.ready = host
      .prepare([heroModelSpec(id, hero, source, { fitted: source.authored, instances: copies })])
      .then(
        (report) => {
          const model = report.models[id];
          if (models.get(hero) !== entry) return false;
          if (!model) {
            entry.failed = true;
            return false;
          }
          // A model without a stride take stands as it was made.
          entry.loaded = {
            clips: source.loop ? clipTable(model.clips) : undefined,
            box: model.box,
            edges: model.edges,
          };
          return true;
        },
        () => {
          if (models.get(hero) === entry) entry.failed = true;
          return false;
        },
      );
    return entry;
  }

  const actors: (RunnerActor | undefined)[] = [];
  function actorFor(slot: number, hero: HeroId) {
    const held = actors[slot];
    if (held?.hero === hero) return held;
    const show = (layers: readonly PoseLayer[] | undefined) => {
      // A take the model does not have leaves the pose it shows.
      if (layers) actor.layers = layers;
    };
    const actor: RunnerActor = {
      hero,
      yaw: 0,
      motion: createRaidRunnerMotion(hero, {
        yaw: () => actor.yaw,
        face: (yaw) => {
          actor.yaw = yaw;
        },
        idle: (seconds, blendSeconds) => show(actor.poses!.standby(seconds, blendSeconds)),
        death: (seconds, dt, settled) => show(actor.poses!.death(seconds, dt, settled)),
        combat: (take, dt) => show(actor.poses!.play(take, dt)),
      }),
    };
    actors[slot] = actor;
    return actor;
  }

  function barHeights(runner: CombatantView, model: HeroModel | undefined) {
    const bar = !model?.loaded
      ? standInBarHeight
      : model.authored
        ? model.loaded.box.head + barLift
        : standInBarHeight * heroModelScale;
    return {
      bar,
      top: bar + (runner.jetFuel === undefined ? 0 : fuelGaugeLift(barSize.thickness)),
    };
  }

  /** The box a cursor picks: as wide as the stand-in body and as tall as the model. */
  function touchBox(model: HeroModel | undefined): ActorBox {
    const head = Math.max(standIn.height, model?.loaded?.box.head ?? 0);
    const half = (standIn.radius * head) / standIn.height;
    return { foot: 0, head, halfWidth: half, halfDepth: half };
  }

  let shownMatch: RaidPresentationFrame['match'] | undefined;
  const trails = host.trails && createWeaponTrails(host.trails);

  return {
    /** Load a hero's model ahead of the frame that shows it. Resolves to whether it loaded. */
    prepare: (hero: HeroId, outfit?: string) => want(hero, outfit, 1, true).ready,

    aimTargets({ view, positions, subtick, player }: RaidFrameSample) {
      return view.combatants.map((runner) => {
        const { slot, hero } = runner;
        const dummy = slot === view.training?.dummySlot;
        if (runner.respawn && !dummy) return undefined;
        const body = raidRunnerBody(runner, positions[slot]!, view.tick, subtick, player.team);
        if (!body) return undefined;
        return {
          slot,
          position: body.position,
          ally: body.ally,
          box: dummy ? trainingDummy.box : touchBox(models.get(hero)),
          pickable: true,
        };
      });
    },

    frame(
      input: RaidPresentationFrame,
      aim: CombatAim | null,
    ): { frame: Frame; state: RaidSceneState } {
      const {
        view,
        match,
        player,
        positions,
        decoys,
        focus,
        subtick,
        dt,
        outfits,
        waitingSeconds,
        endingTicks,
        camera,
      } = input;
      const newMatch = shownMatch !== match;
      if (newMatch) {
        shownMatch = match;
        for (const actor of actors) actor?.motion.reset();
      }
      const dummySlot = match.training?.dummySlot;
      const sharing = new Map<HeroId, number>();
      for (const { hero, slot } of view.combatants)
        if (slot !== dummySlot) sharing.set(hero, (sharing.get(hero) ?? 0) + 1);
      const endingSeconds = endingTicks === undefined ? undefined : endingTicks / RAID_HZ;
      // What the runners set down loads as the roster is known.
      turretModels.want(
        view.combatants.flatMap(({ hero, slot }) =>
          slot === dummySlot ? [] : [{ hero, outfit: outfits[slot] }],
        ),
      );

      const nodes: NodeFrame[] = [];
      const draws: Draw[] = [];
      const marks: (RaidRunnerMark | undefined)[] = [];
      for (const runner of view.combatants) {
        const { slot, hero } = runner;
        const point = positions[slot]!;
        if (slot === dummySlot) {
          const feet = combatantHeight(runner, subtick);
          // The dummy rocks from the last hit it took.
          const lastHit = view.healthChanges.reduce(
            (last, change) =>
              change.target === slot && change.amount < 0 ? Math.max(last, change.tick) : last,
            -Infinity,
          );
          draws.push(
            ...trainingDummyDraws(
              point,
              feet,
              (input.frameTick - lastHit) / RAID_HZ,
              input.reducedMotion,
            ),
          );
          marks[slot] = {
            slot,
            hero,
            node: undefined,
            position: { x: point.x, y: feet, z: point.z },
            yaw: 0,
            ally: runner.team === player.team,
            ringed: false,
            pickable: true,
            box: trainingDummy.box,
            barHeight: trainingDummy.barHeight,
            vitals: healthMeter(runner, view.tick),
            corpseSeconds: undefined,
            animated: false,
            motion: undefined,
          };
          continue;
        }
        // A model that could not be loaded gets another try with each match.
        const model = want(hero, outfits[slot], sharing.get(hero), newMatch);
        summons.want(hero, outfits[slot]);
        const actor = actorFor(slot, hero);
        const loaded = model.loaded;
        if (actor.model !== (loaded && model)) {
          actor.model = loaded && model;
          actor.poses = loaded?.clips && createActorPoses(loaded.clips);
          actor.decoyPoses = loaded?.clips && createActorPoses(loaded.clips);
          actor.layers = undefined;
          actor.motion.resetPlayback();
        }
        const clips = loaded?.clips;
        const body = raidRunnerBody(
          runner,
          point,
          view.tick,
          subtick,
          player.team,
          endingSeconds,
          clips,
        );
        const heights = barHeights(runner, model);
        const decoy = decoys[slot];
        if (decoy && loaded) {
          const pose = actor.decoyPoses?.idle(decoy.poseSeconds);
          nodes.push({
            id: RAID_DECOY_NODE + slot,
            model: raidHeroModel(hero),
            visible: true,
            position: { x: decoy.point.x, y: 0, z: decoy.point.z },
            yaw: decoy.facing,
            ...(pose && { pose }),
          });
          if (decoy.hp > 0)
            draws.push({
              kind: 'bar',
              anchor: { x: decoy.point.x, y: heights.bar, z: decoy.point.z },
              width: barSize.width,
              thickness: barSize.thickness,
              ...healthBarLook(
                {
                  hp: decoy.hp,
                  barrier: 0,
                  total: decoy.hp,
                  max: decoy.maxHp,
                  invulnerable: false,
                  reducedDamage: false,
                  guarding: false,
                },
                decoy.ally,
              ),
            });
        }
        if (!body) continue;
        const { ally, position, pitch, corpseSeconds, vitals } = body;
        const local = slot === input.slot && !match.result;
        const ringed = local || !runner.respawn;
        const opacity = decoy?.casterOpacity ?? 1;
        const lean = runner.stunned ? 0 : 0.26 * Math.min(1, runner.staggered / 4);
        let motion: RaidRunnerMark['motion'];
        if (loaded) {
          motion = actor.motion.draw({
            runner,
            point,
            actions: view.actions,
            tick: view.tick,
            subtick,
            dt,
            targetPoint: (target) => input.targetPoint(slot, target),
            clips,
            outfit: model.outfit,
            corpseSeconds,
            aimFacing: local ? input.aimFacing : undefined,
            waitingSeconds,
            endingSeconds,
          });
          nodes.push({
            id: slot,
            model: raidHeroModel(hero),
            visible: true,
            position,
            ...runnerTurn(actor.yaw, pitch, lean),
            ...(actor.layers && { pose: actor.layers }),
            ...(opacity < 1 && { opacity }),
          });
        } else
          draws.push({
            kind: 'shape',
            shape: 'cylinder',
            center: { x: position.x, y: position.y + standIn.height / 2, z: position.z },
            size: { x: 2 * standIn.radius, y: standIn.height, z: 2 * standIn.radius },
            yaw: 0,
            ink: { color: ally ? teamColor.ally : teamColor.rival, opacity },
          });
        if (ringed)
          draws.push({
            kind: 'ring',
            center: { x: position.x, y: raidRunnerGroundRing.height, z: position.z },
            radius: (raidRunnerGroundRing.outerDiameter - raidRunnerGroundRing.bandWidth) / 2,
            thickness: raidRunnerGroundRing.bandWidth,
            ink: local ? ringInk.local : ally ? ringInk.ally : ringInk.rival,
          });
        draws.push(actorShadow(position, 0, 0.032, shadowRadius, shadowInk, opacity));
        if (vitals.hp > 0) {
          const anchor = { x: position.x, y: position.y + heights.bar, z: position.z };
          const { hp, max } = vitals;
          const now = view.tick + subtick;
          const trail = damageTrail(view.healthChanges, slot, hp, max, now, runner.tickRate);
          draws.push({
            kind: 'bar',
            anchor,
            width: barSize.width,
            thickness: barSize.thickness,
            ...healthBarLook(vitals, ally, trail),
          });
          const fuel = jetFuelShare(runner);
          if (fuel !== undefined)
            draws.push(...fuelGaugeDraws(anchor, barSize.width, barSize.thickness, fuel, camera));
        }
        // The body the aim is on is marked at its feet and over its head.
        if (aim && aimedCombatant(aim) === slot && !runner.respawn)
          draws.push(
            ...aimTargetMarkDraws(
              aim,
              { position, top: heights.top },
              camera,
              (view.tick + subtick) / runner.tickRate,
              input.reducedMotion,
            ),
          );
        marks[slot] = {
          slot,
          hero,
          node: loaded ? slot : undefined,
          position,
          yaw: actor.yaw,
          ally,
          ringed,
          pickable: !runner.respawn,
          box: touchBox(model),
          barHeight: heights.top,
          vitals,
          corpseSeconds,
          animated: !!clips,
          motion,
        };
      }

      // What each runner keeps with it: an orb, a jet's flames, a ring at its range.
      draws.push(
        ...heroAttachmentDraws(
          marks.flatMap((mark) => {
            if (!mark || mark.slot === dummySlot) return [];
            return [
              {
                combatant: view.combatants[mark.slot]!,
                at: mark.position,
                node: models.get(mark.hero)?.authored ? mark.node : undefined,
                outfit: outfits[mark.slot],
                showRange: mark.ringed,
              },
            ];
          }),
          view.tick + subtick,
        ),
      );
      // A swung weapon leaves a trail. A runner thrown about or out of sight has no motion.
      if (trails)
        draws.push(
          ...trails(
            marks.flatMap((mark): WeaponTrailWearer[] => {
              if (!mark || mark.node === undefined || !mark.animated || !mark.motion) return [];
              const runner = view.combatants[mark.slot]!;
              return [
                {
                  node: mark.node,
                  hero: mark.hero,
                  edges: models.get(mark.hero)?.loaded?.edges,
                  cue: mark.motion.swing,
                  origin: mark.position,
                  empowered: (runner.heroView.empoweredUntil ?? 0) > view.tick,
                },
              ];
            }),
            view.tick + subtick,
          ),
        );
      // Protections stand around the runners that are shown. A corpse has none.
      draws.push(
        ...barrierShellDraws(
          marks.flatMap((mark) => {
            if (!mark || mark.slot === dummySlot || mark.corpseSeconds !== undefined) return [];
            const model = models.get(mark.hero);
            return [
              {
                at: mark.position,
                facing: mark.yaw,
                vitals: mark.vitals,
                body: model?.authored ? model.loaded?.box : undefined,
                scale: heroBodyScale,
              },
            ];
          }),
          (view.tick + subtick) / player.tickRate,
        ),
      );

      if (!aim && !player.respawn && !match.result) {
        const reach = heroBasicReach(player, view.tick);
        const at = (x: number, z: number) => ({ x: focus.x + x, y: 0.065, z: focus.z + z });
        draws.push({
          kind: 'polyline',
          points: [at(0, 0), ...reachEdge.map(({ x, z }) => at(x * reach, z * reach)), at(0, 0)],
          closed: false,
          width: 0,
          ink: reachInk,
        });
      }
      if (aim) {
        draws.push(...raidAimGuideDraws(aim, input));
        const caster = view.combatants.find(({ x, z }) => x === aim.origin.x && z === aim.origin.z);
        const hologram = summonPreviewFrame({
          aim,
          hero: caster?.hero,
          outfit: caster && input.outfits[caster.slot],
          casterOnScreen: caster && input.positions[caster.slot],
          reducedMotion: input.reducedMotion,
          seconds: input.frameTick / RAID_HZ,
          model: summons.model,
        });
        nodes.push(...hologram.nodes);
        draws.push(...hologram.draws);
      }

      const state: RaidSceneState = {
        frame: input,
        combatants: marks,
        wagonMarkerHeight: raidWagonMarkerHeight,
        barHeight(slot) {
          if (slot === dummySlot) return trainingDummy.barHeight;
          const runner = view.combatants[slot];
          return runner ? barHeights(runner, models.get(runner.hero)).top : standInBarHeight;
        },
      };
      nodes.push(...raidArenaNodes(focus.z, input.roadTick, input.frameTick));
      nodes.push(...raidWagonNodes(input));
      draws.push(...raidHazardDraws(input));
      draws.push(...raidBearingDraws(input));
      draws.push(...raidPingDraws(input, state.barHeight, raidWagonMarkerHeight));
      if (view.training)
        draws.push(
          ...gallery({
            view,
            viewer: focus,
            subtick,
            camera,
            reducedMotion: input.reducedMotion,
            ...(host.statusName && { statusName: (name: StatusName) => host.statusName!(name) }),
          }),
        );
      const effects = {
        view,
        subtick,
        positions,
        height: (slot: number) => combatantHeight(view.combatants[slot]!, subtick),
        facing: (slot: number) => actors[slot]?.yaw,
        // A runner posed from its model swings a weapon that leaves its own trail.
        hasBladeTrail(slot: number) {
          const mark = marks[slot];
          return (
            !!trails &&
            mark?.node !== undefined &&
            !!mark.animated &&
            hasWeaponTrail(mark.hero, models.get(mark.hero)?.loaded?.edges)
          );
        },
        // A shell wraps the model that carries its own size; a stand-in body has none.
        shellBody(slot: number) {
          const model = models.get(view.combatants[slot]!.hero);
          return model?.authored ? model.loaded?.box : undefined;
        },
        camera,
        reducedMotion: input.reducedMotion,
        groundTick: input.roadTick,
        homing: raidEffectSpace.homing,
        groundPointAfter: raidEffectSpace.groundPointAfter,
        viewerTeam: player.team,
        dashPosition: raidEffectSpace.dashPosition,
        barHeight: state.barHeight,
        objectiveMark: raidEffectSpace.objectiveMark,
        objectiveContact: raidEffectSpace.objectiveContact,
        objectiveBody: raidEffectSpace.objectiveBody,
        ...(host.statusName && { statusName: (name: StatusName) => host.statusName!(name) }),
        shoulders(slot: number) {
          const node = marks[slot]?.node;
          return host.trails && node !== undefined && models.get(marks[slot]!.hero)?.authored
            ? heroShoulders(host.trails, node)
            : undefined;
        },
      };
      // Accents and shared effects are plain draws on the frame: every renderer draws them the same.
      draws.push(...combatAccentDraws(effects), ...combatSharedDraws(effects));
      // What the runners set down stands on the course and fires on its own.
      const set = turrets({ ...effects, outfits, model: turretModels.model });
      nodes.push(...set.nodes);
      draws.push(...set.draws);
      const { fog } = RAID_COURSE_LIGHTING;
      return {
        frame: {
          camera,
          nodes,
          draws,
          // The haze keeps its distance from the runner as the camera pulls back.
          fog: { start: fog.startMetres + input.fogOffset, end: fog.endMetres + input.fogOffset },
        },
        state,
      };
    },
  };
}
