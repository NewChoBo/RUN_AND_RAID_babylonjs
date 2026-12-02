import {
  healthMeter,
  healthMeterPainter,
} from '../../../../features/raid/combat-feedback/raid-health-meter.ts';
import { createHeroAttachments } from '../../actors/hero-attachments.ts';
import { createSwordAfterimage } from '../../effects/sword-afterimage.ts';
import { heroKit } from '#game/raid/heroes/hero-id.ts';
import { RAID_FALLBACK_DEATH_SECONDS, RAID_TEAM_RING_DIAMETER } from './hero-appearance.ts';
import {
  HERO_MODEL_SCALE,
  HERO_RIG_SCALE,
  HERO_BODY_SCALE,
  appearance,
} from '../../actors/hero-appearance.ts';
import { heroModelSource } from '../../actors/hero-model-source.ts';
import { applyCharacterFinishes } from '../../actors/character-finishes.ts';
import { placeSourceModel } from '../../actors/source-model-size.ts';
import { equipFallbackHero } from '../../actors/hero-equipment.ts';
import { createContactShadow } from '../../rendering/contact-shadow.ts';
import type { SunShadows } from '../../rendering/sun-shadows.ts';
import {
  Color3,
  DynamicTexture,
  Mesh,
  LoadAssetContainerAsync,
  MeshBuilder,
  type StandardMaterial,
  TransformNode,
  type Scene,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import { raidMaterial } from '../effects/raid-material.ts';
import { createCombatProtection, raidBarrierDiameter } from '../../effects/barrier.ts';
import { ModelMotion } from '../../actors/model-motion.ts';
import {
  CombatHeading,
  CombatMotion,
  combatPoseFacing,
  sampleCombatPose,
} from '../../actors/combat-motion.ts';
import { raidActiveAction, raidMovementFacing } from '#game/raid/movement/raid-facing.ts';
import { raidBrakeAfter, raidCorpsePose } from '#game/raid/movement/runner-motion.ts';
import { createRaidJetFuel } from './raid-jet-fuel.ts';
import { raidGaitCycle, raidGaitMovement } from './raid-gait.ts';
import {
  raidRunnerHeight,
  type RaidAction,
  type RaidHero,
  type RaidPoint,
  type RaidRunner,
  type RaidTarget,
} from '#game/raid/raid-match.ts';

const clips = ['pulse', 'bolt', 'field', 'fury'] as const;

async function loadModel(scene: Scene, hero: RaidHero, rig: TransformNode, outfit?: string) {
  const source = heroModelSource(hero, outfit);
  const model = await LoadAssetContainerAsync(source.url, scene, {
    pluginOptions: { gltf: { animationStartMode: 0 } },
  });
  try {
    if (scene.isDisposed) throw new Error('Raid scene disposed');
    const motion = source.loop
      ? new ModelMotion(
          model.animationGroups,
          source.clips ?? [
            ...new Set([
              'run',
              'walk',
              'jump',
              'death',
              'basic',
              ...clips,
              ...model.animationGroups.map((g) => g.name),
            ]),
          ],
          source.loop,
        )
      : undefined;
    model.addAllToScene();
    applyCharacterFinishes(model, source.outfitId);
    const root = model.meshes[0]!;
    const modelSize = source.authored ? placeSourceModel(root, source.outfitId) : undefined;
    root.parent = rig;
    if (!source.authored) equipFallbackHero(model, hero, rig, raidMaterial);
    for (const mesh of rig.getChildMeshes()) mesh.isPickable = false;
    // Rildin's default run repeats in about 0.70 s in match footage (see ORIGINAL-ROSTER).
    const runCycle =
      hero === 'rildin' && (!outfit || outfit === 'rildin/default') ? 0.7 : undefined;
    const left = model.transformNodes.find((node) => node.name === 'Bip001 L UpperArm');
    const right = model.transformNodes.find((node) => node.name === 'Bip001 R UpperArm');
    const dashShoulders = left && right ? { left, right } : undefined;
    return { model, motion, modelSize, runCycle, dashShoulders };
  } catch (error) {
    model.dispose();
    throw error;
  }
}

export function createRaidActor(
  scene: Scene,
  hero: RaidHero,
  blue: StandardMaterial,
  red: StandardMaterial,
  shadowMat: StandardMaterial,
  sunShadows: SunShadows,
) {
  const art = appearance[heroKit(hero)];
  const root = new TransformNode(hero + ' runner', scene);
  const body = new TransformNode(hero + ' body', scene);
  body.parent = root;
  body.scaling.setAll(HERO_BODY_SCALE);
  const rig = new TransformNode(hero + ' facing', scene);
  rig.parent = body;
  rig.scaling.setAll(HERO_RIG_SCALE);
  // The moving hand, cape and weapon do not change the touch target's size.
  const capsuleHeight = 1.86;
  const hit = MeshBuilder.CreateCapsule(
    hero + ' body target',
    { height: capsuleHeight, radius: 0.42 },
    scene,
  );
  hit.parent = body;
  hit.position.y = capsuleHeight / 2;
  const placeholder = hit.clone(hero + ' loading body', body);
  const loadingCasters = [placeholder];
  placeholder.isPickable = false;
  hit.visibility = 0;
  let motion: ModelMotion | undefined;
  let settledDeath: ModelMotion | undefined;
  let endingLeap: { clip: string; start: number } | undefined;
  let combatMotion = new CombatMotion(hero);
  let heading = new CombatHeading();
  let bladeTrail: ReturnType<typeof createSwordAfterimage>;
  let current: Awaited<ReturnType<typeof loadModel>> | undefined;
  let requested: string | undefined;
  let generation = 0;
  let loading: Promise<boolean> | undefined;
  // The team-colored body remains visible and pickable until its model is ready.
  function prepareModel(outfit?: string) {
    if ((current || loading) && requested === outfit) return loading ?? true;
    const version = ++generation;
    sunShadows.setShadowMeshes(root, root.isEnabled() ? loadingCasters : undefined);
    bladeTrail?.dispose();
    bladeTrail = undefined;
    current?.model.dispose();
    current = undefined;
    motion = undefined;
    endingLeap = undefined;
    combatMotion = new CombatMotion(hero);
    placeholder.setEnabled(true);
    hit.scaling.setAll(1);
    hit.position.y = capsuleHeight / 2;
    ward.parent = body;
    ward.position.y = 0.99;
    ward.scaling.set(1, 1.39, 1);
    bar.position.y = defaultBarHeight;
    requested = outfit;
    loading = loadModel(scene, hero, rig, outfit).then(
      (loaded) => {
        if (version !== generation) {
          loaded.model.dispose();
          return false;
        }
        current = loaded;
        if (root.isEnabled()) sunShadows.setShadowMeshes(root, loaded.model.meshes);
        motion = loaded.motion;
        if (motion) bladeTrail = createSwordAfterimage(hero, loaded.model.meshes);
        const size = loaded.modelSize;
        if (size) {
          const height = size.y * rig.scaling.y;
          bar.position.y = height * HERO_BODY_SCALE + 0.26;
          const touchHeight = Math.max(capsuleHeight, height);
          hit.scaling.setAll(touchHeight / capsuleHeight);
          hit.position.y = touchHeight / 2;
          ward.parent = rig;
          ward.position.y = size.y / 2;
          ward.scaling
            .set(Math.max(size.x, size.y * 0.6), size.y, Math.max(size.z, size.y * 0.6))
            .scaleInPlace(1.15 / raidBarrierDiameter);
        } else bar.position.y = defaultBarHeight * HERO_MODEL_SCALE;
        loading = undefined;
        placeholder.setEnabled(false);
        return true;
      },
      (error: unknown) => {
        if (version !== generation) return false;
        loading = undefined;
        if (!scene.isDisposed) console.warn('Could not load raid model', hero, error);
        return false;
      },
    );
    return loading;
  }
  const ring = MeshBuilder.CreateTorus(
    hero + ' team marking',
    { diameter: RAID_TEAM_RING_DIAMETER, thickness: 0.07, tessellation: 28 },
    scene,
  );
  ring.scaling.setAll(HERO_BODY_SCALE);
  const attachments = createHeroAttachments(scene, hero, root);
  const shadow = createContactShadow(
    scene,
    hero + ' foot contact',
    0.5 * HERO_BODY_SCALE,
    shadowMat,
    sunShadows,
  );
  const barSize = { width: 1.48, height: 0.22 };
  const bar = MeshBuilder.CreatePlane(hero + ' health', barSize, scene);
  bar.parent = root;
  bar.billboardMode = Mesh.BILLBOARDMODE_ALL;
  const defaultBarHeight = (art.barHeight ?? 2.2) * HERO_BODY_SCALE;
  bar.position.y = defaultBarHeight;
  const texture = new DynamicTexture(
    hero + ' health meter',
    { width: 256, height: 32 },
    scene,
    false,
  );
  texture.hasAlpha = true;
  const material = raidMaterial(scene, hero + ' health meter', '#ffffff');
  material.diffuseTexture = texture;
  material.useAlphaFromDiffuseTexture = true;
  material.disableLighting = true;
  material.emissiveColor = Color3.White();
  material.backFaceCulling = false;
  bar.material = material;
  const jetFuel = hero === 'hof' ? createRaidJetFuel(bar, barSize) : undefined;
  const paintHp = healthMeterPainter(texture.getContext(), 256, 32);
  const protection = createCombatProtection(scene, hero);
  const ward = protection.mesh;
  ward.parent = body;
  for (const part of [ring, bar, ward]) part.isPickable = false;
  function hide() {
    sunShadows.setShadowMeshes(root);
    bladeTrail?.hide();
    attachments?.hide();
    settledDeath = undefined;
    endingLeap = undefined;
    combatMotion = new CombatMotion(hero);
    heading = new CombatHeading();
    root.setEnabled(false);
    shadow.hide();
    ring.setEnabled(false);
  }
  hide();
  function draw(
    r: RaidRunner,
    position: RaidPoint,
    actions: readonly RaidAction[],
    tick: number,
    subtick: number,
    dt: number,
    localTeam: number,
    targetPoint: (target: RaidTarget) => RaidPoint | undefined,
    waitingSeconds?: number,
    aimFacing?: number,
    endingSeconds?: number,
    localRing?: StandardMaterial,
  ) {
    const now = tick + subtick;
    const corpse = raidCorpsePose(r, endingSeconds === undefined ? subtick : 0);
    // On the stopped road the final tile stays fixed while the death take settles.
    if (corpse && endingSeconds !== undefined) corpse.seconds += endingSeconds;
    if (!corpse) settledDeath = undefined;
    const concealed = r.team !== localTeam && (r.heroView.concealedUntil ?? 0) > tick;
    root.setEnabled(!concealed);
    hit.setEnabled(!r.respawn && !concealed);
    placeholder.material = r.team === localTeam ? blue : red;
    ring.material = localRing ?? placeholder.material;
    ring.setEnabled((!!localRing || !r.respawn) && !concealed);
    sunShadows.setShadowMeshes(
      root,
      concealed ? undefined : (current?.model.meshes ?? loadingCasters),
    );
    if (!root.isEnabled()) {
      attachments?.hide();
      bladeTrail?.hide();
      return;
    }
    bar.setEnabled(!r.respawn);
    const vitals = healthMeter(r, tick);
    jetFuel?.draw(vitals.hp > 0 ? r.jetFuel : undefined);
    protection.draw(vitals, !corpse);
    const { x, z } = corpse ?? position;
    const elevation = corpse ? 0 : raidRunnerHeight(r, subtick);
    root.position.set(x, elevation, z);
    ring.position.set(x, 0.055, z);
    attachments?.draw(r, now, { x, z }, ring.isEnabled());
    shadow.draw(x, 0.032, z, !concealed);
    if (paintHp(vitals, r.team === localTeam)) texture.update();
    // Archive models without a death take and the loading capsule tip onto the road.
    body.rotation.x =
      corpse && !motion?.has('death')
        ? (-Math.PI / 2) * Math.min(1, corpse.seconds / RAID_FALLBACK_DEATH_SECONDS)
        : 0;
    rig.rotation.z = r.stunned ? 0 : 0.26 * Math.min(1, r.staggered / 4);
    if (!current) return;
    if (waitingSeconds !== undefined) {
      bladeTrail?.hide();
      endingLeap = undefined;
      rig.rotation.y = 0;
      motion?.idle(waitingSeconds);
      return;
    }
    if (corpse) {
      bladeTrail?.hide();
      if (motion && corpse.seconds < motion.duration('death')) {
        settledDeath = undefined;
        motion.once('death', corpse.seconds, dt);
      } else if (motion && motion !== settledDeath) {
        // Keep the last pose on its road tile without sampling every bone until respawn.
        motion.seek('death', 1, 0, false);
        settledDeath = motion;
      }
      return;
    }
    if (r.staggered && !r.stunned && !r.leap && !r.jumping) {
      bladeTrail?.hide();
      motion?.idle(0);
      return;
    }
    if (r.leap && motion)
      endingLeap = {
        clip: combatMotion.skillClip(motion, r.leap.skill),
        start: tick - r.leap.elapsed,
      };
    else if (endingSeconds === undefined) endingLeap = undefined;
    const frame = combatMotion.resolve(motion, r, actions, {
      tick,
      subtick,
      settlingLeap: endingSeconds === undefined ? undefined : endingLeap,
    });
    const { groundedStun } = frame;
    const actionFacing = combatPoseFacing(
      r,
      frame,
      position,
      targetPoint,
      raidActiveAction(actions, r.slot, now),
    );
    const front = heading.update(r, tick, raidMovementFacing(r), actionFacing);
    const facing = actionFacing ?? (groundedStun ? undefined : aimFacing);
    if (facing !== undefined) rig.rotation.y = facing;
    else {
      const turn = front - rig.rotation.y;
      rig.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 20));
    }
    function runningPose(model: ModelMotion) {
      if (!raidGaitMovement(r, !!frame.pose)) return;
      const brake = raidBrakeAfter(r, subtick);
      const run = combatMotion.stanceClip(model, r, 'run', 'run');
      const walk = r.slowed > 0 || brake >= 0.5;
      const clip = walk && run === 'run' && model.has('walk') ? 'walk' : run;
      const runSeconds = (run === 'run' ? current?.runCycle : undefined) ?? model.duration(run);
      const takeSeconds = clip === run ? runSeconds : model.duration(clip);
      return {
        clip,
        seconds: now / r.tickRate + r.slot * 0.13,
        cycleSeconds: raidGaitCycle(runSeconds, takeSeconds, brake, r.side),
      };
    }
    if (motion) {
      const gait =
        endingSeconds === undefined && !groundedStun && (!frame.pose || frame.stride)
          ? runningPose(motion)
          : undefined;
      if (!sampleCombatPose(motion, frame, dt, gait)) {
        if (!groundedStun && endingSeconds !== undefined && motion.has('idle'))
          motion.loop('idle', endingSeconds, dt);
        else motion.idle(endingSeconds ?? 0);
      }
    }
    bladeTrail?.draw(frame.swing, now, root.position, (r.heroView.empoweredUntil ?? 0) > tick);
  }
  return {
    draw,
    hide,
    prepareModel,
    facingNode: rig,
    get hasBladeTrail() {
      return !!bladeTrail;
    },
    get dashShoulders() {
      return current?.dashShoulders;
    },
    hit,
    get barHeight() {
      return bar.position.y + (jetFuel?.offset ?? 0);
    },
  };
}
