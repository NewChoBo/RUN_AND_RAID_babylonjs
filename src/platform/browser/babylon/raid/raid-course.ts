import { TransformNode, type Scene } from '@babylonjs/core';
import type {
  BabylonCustom,
  BabylonCustomEntry,
} from '@run-and-raid/engine-driver-babylon/babylon-driver.ts';
import type { LoadedBabylonModel } from '@run-and-raid/engine-driver-babylon/models.ts';
import type { CustomDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { JsonValue } from '@run-and-raid/engine-core/contract/json.ts';
import { RAID_HZ } from '#game/raid/raid-rules.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import type { HeroModelFinish } from '#presentation/actors/hero-model.ts';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import {
  RAID_ARENA,
  RAID_COMBAT_FX,
  RAID_HAZARD,
  RAID_MARKS,
  RAID_TRAINING,
  RAID_WAGON,
  type RaidRunnerMark,
  type RaidSceneLocal,
} from '#presentation/raid/raid-scene.ts';
import { createHeroAttachments } from '../actors/hero-attachments.ts';
import { HERO_BODY_SCALE } from '../actors/hero-appearance.ts';
import { createCombatProtection } from '../effects/barrier.ts';
import { createCombatEffects } from '../effects/combat-effects.ts';
import { createSwordAfterimage, playTrailLook } from '../effects/sword-afterimage.ts';
import { createRunnerBearings } from './actors/raid-runner-bearings.ts';
import { createRaidCauseway } from './arena/raid-causeway.ts';
import { createRaidCounterVisual } from './arena/raid-counter-visual.ts';
import { createRaidHorizon } from './arena/raid-horizon.ts';
import { setRaidSurfaceQuality } from './arena/raid-surface-light.ts';
import { createRaidTeamPings } from './arena/raid-team-pings.ts';
import { createRaidWagonVisual, raidWagonMarkerHeight } from './arena/raid-wagon-visual.ts';
import { createRaidTrainingDummy } from './training/raid-training-dummy.ts';
import { createRaidTrainingGallery } from './training/raid-training-gallery.ts';

/**
 * What Babylon draws of the raid course itself, from the scene the frame was built from. The
 * runners' models, rings and bars are the frame's own nodes and draws.
 */
const sceneOf = (draws: readonly CustomDraw[]) => draws[0]?.local as RaidSceneLocal | undefined;

/** The causeway scrolling under the formation and the canyon at its far end. */
const arena: BabylonCustom = async ({ scene, shadows, watchLook }) => {
  const { gate, update } = createRaidCauseway(scene, watchLook, shadows);
  const horizon = createRaidHorizon(scene, gate);
  watchLook(({ quality }) => setRaidSurfaceQuality(scene, quality));
  // Every custom draw of the stage has made its materials by now.
  await scene.whenReadyAsync();
  return (draws) => {
    const local = sceneOf(draws);
    if (!local) return;
    const { focus, roadTick, frameTick } = local.frame;
    update(focus.z, roadTick, frameTick);
    horizon.position.z = focus.z;
  };
};

const wagon: BabylonCustom = async ({ scene, shadows, watchLook }) => {
  const visual = createRaidWagonVisual(scene, watchLook, shadows);
  // The course loads with its wagon whole, not filling in after the match starts.
  await visual.loadCommander().catch(() => {
    // Keep the temporary rig if the optional asset cannot be loaded.
  });
  let shown: boolean | undefined;
  return (draws) => {
    const local = sceneOf(draws);
    const active = !!local?.frame.wagonActive;
    if (shown !== active) visual.setVisible((shown = active));
    if (!local || !active) return;
    const { view, wagon: carriage, roadTick, frameTick, wagonHitAge, wreckTicks } = local.frame;
    const { reducedMotion, waitingSeconds } = local.frame;
    const flash = Math.max(0, 1 - wagonHitAge / 3) * (reducedMotion ? 0.22 : 0.65);
    visual.draw(carriage, roadTick, flash, wreckTicks, reducedMotion);
    visual.drawCommander(wreckTicks === undefined ? frameTick : roadTick, view.hazard, {
      reducedMotion,
      idleTick:
        wreckTicks !== undefined
          ? roadTick
          : waitingSeconds === undefined
            ? frameTick
            : waitingSeconds * RAID_HZ,
      hitAge: wagonHitAge - (wreckTicks === undefined ? 0 : frameTick - roadTick),
    });
  };
};

const hazard: BabylonCustom = ({ scene }) => {
  const draw = createRaidCounterVisual(scene);
  return (draws) => {
    const local = sceneOf(draws);
    if (!local) return draw(null, 0);
    const { view, subtick, endingTicks, reducedMotion } = local.frame;
    draw(view.hazard, subtick, endingTicks === undefined ? subtick : 0, reducedMotion);
  };
};

/** Team pings, and arrows around the local runner that point at the others. */
const marks: BabylonCustom = ({ scene }) => {
  const drawPings = createRaidTeamPings(scene);
  const drawBearings = createRunnerBearings(scene);
  return (draws) => {
    const local = sceneOf(draws);
    if (!local) return;
    const { view, match, positions, slot, subtick, waitingSeconds, wagon: carriage } = local.frame;
    drawBearings(view, positions, slot, waitingSeconds === undefined && !match.result, subtick);
    drawPings(view, positions, subtick, slot, local.barHeight, carriage, raidWagonMarkerHeight);
  };
};

const training: BabylonCustom = ({ scene, shadows }) => {
  let gallery: ReturnType<typeof createRaidTrainingGallery> | undefined;
  let dummy: ReturnType<typeof createRaidTrainingDummy> | undefined;
  return (draws) => {
    const local = sceneOf(draws);
    if (!local) {
      gallery?.hide();
      dummy?.hide();
      return;
    }
    const { view, match, focus, positions, subtick, frameTick, reducedMotion } = local.frame;
    gallery ??= createRaidTrainingGallery(scene);
    gallery.draw(view, focus, subtick, reducedMotion);
    const target = view.combatants[match.training?.dummySlot ?? -1];
    if (!target) return dummy?.hide();
    const lastHit = view.healthChanges.reduce(
      (last, change) =>
        change.target === target.slot && change.amount < 0 ? Math.max(last, change.tick) : last,
      -Infinity,
    );
    dummy ??= createRaidTrainingDummy(scene, shadows);
    dummy.draw(
      positions[target.slot]!,
      combatantHeight(target, subtick),
      frameTick - lastHit,
      reducedMotion,
    );
  };
};

/** What one hero wears in a fight. It follows whichever runner plays the hero. */
function createHeroWear(scene: Scene, hero: HeroId) {
  // Attachments follow the runner without turning with it.
  const anchor = new TransformNode(hero + ' runner', scene);
  const attachments = createHeroAttachments(scene, hero, anchor);
  const protection = createCombatProtection(scene, hero);
  const ward = protection.mesh;
  let model: LoadedBabylonModel | undefined;
  let trail: ReturnType<typeof createSwordAfterimage>;
  let shoulders: { left: TransformNode; right: TransformNode } | undefined;
  /** The ward wraps the model that carries its own size, or the stand-in body. */
  function wear(next: LoadedBabylonModel | undefined, animated: boolean) {
    if (model === next) return;
    model = next;
    trail?.dispose();
    trail =
      next && animated
        ? createSwordAfterimage(hero, next.container.meshes, playTrailLook)
        : undefined;
    const left = next?.container.transformNodes.find((node) => node.name === 'Bip001 L UpperArm');
    const right = next?.container.transformNodes.find((node) => node.name === 'Bip001 R UpperArm');
    shoulders = left && right ? { left, right } : undefined;
    const { authored, outfit } = (next?.spec.finish?.params ?? {}) as Partial<HeroModelFinish>;
    attachments?.wear?.(next?.container.transformNodes, outfit ?? null);
    if (next && authored) protection.wear(next.parent, next.report.box);
    else protection.wear(anchor, undefined, HERO_BODY_SCALE);
  }
  wear(undefined, false);
  function hide() {
    anchor.setEnabled(false);
    ward.setEnabled(false);
    attachments?.hide();
    trail?.hide();
  }
  hide();
  return {
    get rig() {
      return model?.parent;
    },
    get hasBladeTrail() {
      return !!trail;
    },
    get shoulders() {
      return shoulders;
    },
    hide,
    draw(mark: RaidRunnerMark, shown: LoadedBabylonModel | undefined, local: RaidSceneLocal) {
      const { view, subtick } = local.frame;
      const runner = view.combatants[mark.slot]!;
      const { x, y, z } = mark.position;
      wear(shown, mark.animated);
      anchor.setEnabled(true);
      anchor.position.set(x, y, z);
      const now = view.tick + subtick;
      protection.draw(mark.vitals, mark.corpseSeconds === undefined, now / runner.tickRate);
      attachments?.draw(runner, now, { x, z }, mark.ringed);
      if (mark.motion)
        trail?.draw(
          mark.motion.swing,
          now,
          anchor.position,
          (runner.heroView.empoweredUntil ?? 0) > view.tick,
        );
      else trail?.hide();
    },
  };
}

/** What the match's heroes cast, from `combatFxPreload`, and who they are. */
type CombatWarm = Parameters<ReturnType<typeof createCombatEffects>['warm']>[0] & {
  readonly heroes: readonly HeroId[];
};

/**
 * Every combat effect, and what a hero wears in a fight: attachments, ward and blade trail.
 * It becomes ordinary draws as the FX step of the roadmap lands
 * (docs/architecture/ENGINE-ROADMAP.md).
 */
const combat: BabylonCustom = ({ scene, node }) => {
  const wears = new Map<HeroId, ReturnType<typeof createHeroWear>>();
  /** The wear of the hero each slot plays in the frame being drawn. */
  const worn: (ReturnType<typeof createHeroWear> | undefined)[] = [];
  let shown: RaidSceneLocal | undefined;
  const effects = createCombatEffects(scene, {
    hasBladeTrail: (hero) => wears.get(hero)?.hasBladeTrail ?? false,
    shoulders: (hero) => wears.get(hero)?.shoulders,
    ...raidEffectSpace,
    rigFor: (slot) => worn[slot]?.rig,
    barHeight: (slot) => shown!.barHeight(slot),
  });
  const paint = (draws: readonly CustomDraw[]) => {
    const local = sceneOf(draws);
    worn.length = 0;
    if (local)
      for (const mark of local.combatants) {
        // The practice dummy is drawn with the training ground.
        if (!mark || mark.slot === local.frame.match.training?.dummySlot) continue;
        let wear = wears.get(mark.hero);
        if (!wear) wears.set(mark.hero, (wear = createHeroWear(scene, mark.hero)));
        worn[mark.slot] = wear;
        wear.draw(mark, mark.node === undefined ? undefined : node(mark.node), local);
      }
    for (const wear of wears.values()) if (!worn.includes(wear)) wear.hide();
    if (!local) return;
    shown = local;
    const { view, subtick, outfits, player, reducedMotion, roadTick, positions } = local.frame;
    effects(view, subtick, outfits, player.team, reducedMotion, roadTick, positions);
  };
  /** What the roster's heroes wear and cast, made while the match loads. */
  async function warm(params: JsonValue) {
    const preload = params as unknown as CombatWarm;
    for (const hero of preload.heroes)
      if (!wears.has(hero)) wears.set(hero, createHeroWear(scene, hero));
    await effects.warm(preload);
  }
  return Object.assign(paint, { warm });
};

export const raidCustoms: readonly BabylonCustomEntry[] = [
  [RAID_ARENA, arena],
  [RAID_WAGON, wagon],
  [RAID_HAZARD, hazard],
  [RAID_MARKS, marks],
  [RAID_TRAINING, training],
  [RAID_COMBAT_FX, combat],
];
