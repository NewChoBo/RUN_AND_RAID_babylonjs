import {
  healthMeter,
  healthMeterPainter,
} from '../../../../features/raid/combat-feedback/raid-health-meter.ts';
import { isJetFiring } from '#game/raid/movement/air-movement.ts';
import { sacrificeRadius } from '#game/heroes/abyss/tuning.ts';
import { createSwordAfterimage } from '../effects/raid-sword-afterimage.ts';
import { heroKit } from '#game/raid/heroes/hero-id.ts';
import {
  appearance,
  RAID_FALLBACK_DEATH_SECONDS,
  RAID_MODEL_SCALE,
  RAID_RIG_SCALE,
  RAID_RUNNER_SCALE,
  RAID_TEAM_RING_DIAMETER,
} from './hero-appearance.ts';
import { heroModelSource } from './hero-model-source.ts';
import { applyRaidCharacterFinishes } from './raid-character-finishes.ts';
import { placeSourceModel } from './source-model-size.ts';
import { equipRaidGear } from './raid-equipment.ts';
import type { RaidSunShadows } from '../arena/raid-sun-shadows.ts';
import {
  Color3,
  FresnelParameters,
  DynamicTexture,
  Mesh,
  LoadAssetContainerAsync,
  MeshBuilder,
  type StandardMaterial,
  TransformNode,
  Vector3,
  type Scene,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import { raidColors, raidMaterial } from '../effects/raid-material.ts';
import {
  createRaidBarrier,
  raidBarrierDiameter,
} from '../../../../features/raid/combat-feedback/raid-barrier.ts';
import { ModelMotion } from '../../actors/model-motion.ts';
import { CombatMotion, sampleCombatPose } from '../../actors/combat-motion.ts';
import {
  raidActiveAction,
  raidActionFacing,
  raidMovementFacing,
} from '#game/raid/movement/raid-facing.ts';
import { raidBrakeAfter, raidCorpsePose } from '#game/raid/movement/runner-motion.ts';
import { createRaidJetFuel } from './raid-jet-fuel.ts';
import { raidGaitCycle } from './raid-gait.ts';
import {
  raidRunnerHeight,
  type RaidAction,
  type RaidHero,
  type RaidPoint,
  type RaidRunner,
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
    applyRaidCharacterFinishes(model, source.outfitId);
    const root = model.meshes[0]!;
    const modelSize = source.authored ? placeSourceModel(root, source.outfitId) : undefined;
    root.parent = rig;
    if (!source.authored) {
      const meshCount = scene.meshes.length;
      const materialCount = scene.materials.length;
      const cape = model.meshes.find((m) => m.name.endsWith('_Cape') || m.name.endsWith('_Cloak'));
      if (cape)
        cape.material = raidMaterial(scene, hero + ' mantle', appearance[heroKit(hero)].cape, 0.12);
      equipRaidGear(scene, hero, model.transformNodes, cape ?? rig);
      model.meshes.push(...scene.meshes.slice(meshCount));
      model.materials.push(...scene.materials.slice(materialCount));
    }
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
  sunShadows: RaidSunShadows,
) {
  const art = appearance[heroKit(hero)];
  const root = new TransformNode(hero + ' runner', scene);
  const body = new TransformNode(hero + ' body', scene);
  body.parent = root;
  body.scaling.setAll(RAID_RUNNER_SCALE);
  const rig = new TransformNode(hero + ' facing', scene);
  rig.parent = body;
  rig.scaling.setAll(RAID_RIG_SCALE);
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
          bar.position.y = height * RAID_RUNNER_SCALE + 0.26;
          const touchHeight = Math.max(capsuleHeight, height);
          hit.scaling.setAll(touchHeight / capsuleHeight);
          hit.position.y = touchHeight / 2;
          ward.parent = rig;
          ward.position.y = size.y / 2;
          ward.scaling
            .set(Math.max(size.x, size.y * 0.6), size.y, Math.max(size.z, size.y * 0.6))
            .scaleInPlace(1.15 / raidBarrierDiameter);
        } else bar.position.y = defaultBarHeight * RAID_MODEL_SCALE;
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
  ring.scaling.setAll(RAID_RUNNER_SCALE);
  if (hero === 'abyss') {
    const point = (angle: number) =>
      new Vector3(sacrificeRadius * Math.sin(angle), 0, sacrificeRadius * Math.cos(angle));
    const lines = Array.from({ length: 48 }, (_, i) => [
      point((i * Math.PI) / 24),
      point(((i + 0.65) * Math.PI) / 24),
    ]);
    const sacrifice = MeshBuilder.CreateLineSystem('Abyss sacrifice radius', { lines }, scene);
    sacrifice.parent = ring;
    sacrifice.scaling.setAll(1 / RAID_RUNNER_SCALE);
    sacrifice.color = Color3.FromHexString('#cc9aed');
    sacrifice.alpha = 0.65;
    sacrifice.isPickable = false;
  }
  const shadow = MeshBuilder.CreateDisc(
    hero + ' foot contact',
    { radius: 0.5, tessellation: 18 },
    scene,
  );
  shadow.rotation.x = Math.PI / 2;
  shadow.scaling.setAll(RAID_RUNNER_SCALE);
  shadow.material = shadowMat;
  const barSize = { width: 1.48, height: 0.22 };
  const bar = MeshBuilder.CreatePlane(hero + ' health', barSize, scene);
  bar.parent = root;
  bar.billboardMode = Mesh.BILLBOARDMODE_ALL;
  const defaultBarHeight = (art.barHeight ?? 2.2) * RAID_RUNNER_SCALE;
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
  const ward = createRaidBarrier(scene, hero);
  ward.parent = body;
  const shield = ward.material;
  // Light the silhouette so the freshly revived runner and its facing stay readable.
  const respawnWard = raidMaterial(scene, hero + ' respawn rim', '#ffdc88', 1);
  respawnWard.disableLighting = true;
  respawnWard.alpha = 0.07;
  respawnWard.opacityFresnelParameters = new FresnelParameters({
    leftColor: Color3.FromHexString('#c6c6c6'),
    rightColor: Color3.Black(),
    power: 1,
  });
  const exhaust =
    hero === 'hof'
      ? MeshBuilder.CreateCylinder(
          'Hof jet exhaust',
          { height: 0.85, diameterTop: 0.24, diameterBottom: 0, tessellation: 12 },
          scene,
        )
      : undefined;
  if (exhaust) {
    exhaust.parent = body;
    exhaust.position.set(0, 0.47, -0.24);
    exhaust.isPickable = false;
    exhaust.material = raidMaterial(scene, 'jet flame', '#7bdcff', 1);
    exhaust.setEnabled(false);
  }
  const orb =
    hero === 'alice'
      ? MeshBuilder.CreateSphere('Holy Orb', { diameter: 0.36, segments: 12 }, scene)
      : undefined;
  if (orb) {
    orb.parent = root;
    orb.isPickable = false;
    orb.material = raidMaterial(scene, 'Holy Orb light', raidColors.alice, 0.95);
    orb.setEnabled(false);
  }
  for (const part of [shadow, ring, bar, ward]) part.isPickable = false;
  function hide() {
    sunShadows.setShadowMeshes(root);
    bladeTrail?.hide();
    settledDeath = undefined;
    endingLeap = undefined;
    combatMotion = new CombatMotion(hero);
    root.setEnabled(false);
    shadow.setEnabled(false);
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
    localTeam = 0,
    waitingSeconds?: number,
    aimFacing?: number,
    endingSeconds?: number,
    localRing?: StandardMaterial,
  ) {
    const now = tick + subtick;
    if (orb) {
      orb.setEnabled(!r.respawn && !!r.heroView.orbTicks);
      orb.position.set(
        Math.cos(now * 0.08) * 0.56,
        1.5 + 0.12 * Math.sin(now * 0.12),
        Math.sin(now * 0.08) * 0.56,
      );
    }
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
    shadow.setEnabled(!sunShadows.active && !concealed);
    sunShadows.setShadowMeshes(
      root,
      concealed ? undefined : (current?.model.meshes ?? loadingCasters),
    );
    if (!root.isEnabled()) {
      bladeTrail?.hide();
      return;
    }
    bar.setEnabled(!r.respawn);
    const vitals = healthMeter(r, tick);
    jetFuel?.draw(vitals.hp > 0 ? r.jetFuel : undefined);
    ward.setEnabled(
      !corpse &&
        (vitals.invulnerable || vitals.reducedDamage || vitals.barrier > 0 || vitals.guarding),
    );
    ward.material = vitals.invulnerable ? respawnWard : shield;
    if (exhaust) {
      exhaust.setEnabled(isJetFiring(r) && !r.respawn);
      exhaust.scaling.y = 0.95 + 0.18 * Math.sin((tick + subtick) * 1.7);
    }
    const { x, z } = corpse ?? position;
    const elevation = corpse ? 0 : raidRunnerHeight(r, subtick);
    root.position.set(x, elevation, z);
    ring.position.set(x, 0.055, z);
    shadow.position.set(x, 0.032, z);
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
    const cue = frame.cue ?? raidActiveAction(actions, r.slot, now);
    const facing = groundedStun ? undefined : (aimFacing ?? raidActionFacing(r, cue));
    function drawGait(legsOnly = false) {
      if (!motion) return;
      const brake = groundedStun ? 0 : raidBrakeAfter(r, subtick);
      const run = combatMotion.stanceClip(motion, r, 'run', 'run');
      const walk = !groundedStun && (r.slowed > 0 || brake >= 0.5);
      const gait = walk && run === 'run' && motion.has('walk') ? 'walk' : run;
      const runSeconds = (run === 'run' ? current?.runCycle : undefined) ?? motion.duration(run);
      const takeSeconds = gait === run ? runSeconds : motion.duration(gait);
      motion.gait(
        gait,
        now / r.tickRate + r.slot * 0.13,
        dt,
        raidGaitCycle(runSeconds, takeSeconds, brake, r.side),
        legsOnly,
      );
    }
    if (groundedStun) {
      if (endingSeconds === undefined) drawGait();
      else motion?.idle(endingSeconds);
    } else if (frame.pose && motion) {
      sampleCombatPose(motion, frame.pose, dt);
      if (frame.stride && endingSeconds === undefined) drawGait(true);
    } else if (endingSeconds !== undefined) {
      if (motion?.has('idle')) motion.loop('idle', endingSeconds, dt);
      else motion?.seek('run', 0, dt);
    } else drawGait();
    // Align the release frame immediately. Basic attacks and the running gait keep their turn.
    if (
      facing !== undefined &&
      (aimFacing !== undefined || r.dash || r.leap || cue?.skill !== 'basic')
    )
      rig.rotation.y = facing;
    else {
      const turn = (groundedStun ? 0 : (facing ?? raidMovementFacing(r))) - rig.rotation.y;
      rig.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 20));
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
