import { combatHealthBarSize, createCombatHealthBar } from '../../actors/combat-health-bar.ts';
import { createHeroAttachments } from '../../actors/hero-attachments.ts';
import { createSwordAfterimage } from '../../effects/sword-afterimage.ts';
import { heroKit } from '#game/raid/heroes/hero-id.ts';
import { RAID_TEAM_RING_DIAMETER } from './hero-appearance.ts';
import {
  HERO_MODEL_SCALE,
  HERO_RIG_SCALE,
  HERO_BODY_SCALE,
  appearance,
} from '../../actors/hero-appearance.ts';
import { heroModelSource } from '../../../assets/hero-model-source.ts';
import { applyCharacterFinishes } from '../../actors/character-finishes.ts';
import { placeSourceModel } from '../../actors/source-model-size.ts';
import { equipFallbackHero } from '../../actors/hero-equipment.ts';
import { createContactShadow } from '../../rendering/contact-shadow.ts';
import type { SunShadows } from '../../rendering/sun-shadows.ts';
import {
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
  createRaidRunnerMotion,
  raidRunnerBody,
} from '#presentation/raid/raid-runner-presentation.ts';
import { createRaidJetFuel } from './raid-jet-fuel.ts';
import {
  type RaidAction,
  type RaidHero,
  type RaidPoint,
  type RaidRunner,
  type RaidTarget,
} from '#game/raid/raid-match.ts';
import type { Team } from '#game/raid/raid-view.ts';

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
    const left = model.transformNodes.find((node) => node.name === 'Bip001 L UpperArm');
    const right = model.transformNodes.find((node) => node.name === 'Bip001 R UpperArm');
    const dashShoulders = left && right ? { left, right } : undefined;
    return { model, motion, modelSize, dashShoulders };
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
  const playback = createRaidRunnerMotion(hero, {
    yaw: () => rig.rotation.y,
    face: (yaw) => {
      rig.rotation.y = yaw;
    },
    idle(seconds, blendSeconds) {
      if (blendSeconds !== undefined && motion!.has('idle'))
        motion!.loop('idle', seconds, blendSeconds);
      else motion!.idle(seconds);
    },
    death(seconds, dt, settled) {
      if (settled) motion!.seek('death', 1, 0, false);
      else motion!.once('death', seconds, dt);
    },
    combat(take, dt) {
      motion!.play(take, dt);
    },
  });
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
    playback.resetPlayback();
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
  const defaultBarHeight = (art.barHeight ?? 2.2) * HERO_BODY_SCALE;
  const healthBar = createCombatHealthBar(scene, root, hero, defaultBarHeight);
  const bar = healthBar.mesh;
  const jetFuel = hero === 'hof' ? createRaidJetFuel(bar, combatHealthBarSize) : undefined;
  const protection = createCombatProtection(scene, hero);
  const ward = protection.mesh;
  ward.parent = body;
  for (const part of [ring, ward]) part.isPickable = false;
  function hide() {
    sunShadows.setShadowMeshes(root);
    bladeTrail?.hide();
    attachments?.hide();
    playback.reset();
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
    localTeam: Team,
    targetPoint: (target: RaidTarget) => RaidPoint | undefined,
    waitingSeconds?: number,
    aimFacing?: number,
    endingSeconds?: number,
    localRing?: StandardMaterial,
  ) {
    const state = raidRunnerBody(r, position, tick, subtick, localTeam, endingSeconds, motion);
    root.setEnabled(!!state);
    hit.setEnabled(!!state && !r.respawn);
    sunShadows.setShadowMeshes(root, state ? (current?.model.meshes ?? loadingCasters) : undefined);
    if (!state) {
      ring.setEnabled(false);
      attachments?.hide();
      bladeTrail?.hide();
      return;
    }
    const {
      ally,
      position: { x, y, z },
      pitch,
      corpseSeconds,
      vitals,
    } = state;
    placeholder.material = ally ? blue : red;
    ring.material = localRing ?? placeholder.material;
    ring.setEnabled(!!localRing || !r.respawn);
    jetFuel?.draw(vitals.hp > 0 ? r.jetFuel : undefined);
    protection.draw(vitals, corpseSeconds === undefined);
    root.position.set(x, y, z);
    ring.position.set(x, 0.055, z);
    const now = tick + subtick;
    attachments?.draw(r, now, { x, z }, ring.isEnabled());
    shadow.draw(x, 0.032, z, true);
    healthBar.draw(vitals, ally);
    body.rotation.x = pitch;
    rig.rotation.z = r.stunned ? 0 : 0.26 * Math.min(1, r.staggered / 4);
    if (!current) return;
    const animation = playback.draw({
      runner: r,
      point: position,
      actions,
      tick,
      subtick,
      dt,
      targetPoint,
      clips: motion,
      outfit: requested,
      corpseSeconds,
      aimFacing,
      waitingSeconds,
      endingSeconds,
    });
    if (animation)
      bladeTrail?.draw(
        animation.swing,
        now,
        root.position,
        (r.heroView.empoweredUntil ?? 0) > tick,
      );
    else bladeTrail?.hide();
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
