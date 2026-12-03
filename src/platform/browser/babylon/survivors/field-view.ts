import {
  Color3,
  Color4,
  LoadAssetContainerAsync,
  MeshBuilder,
  Scene,
  StandardMaterial,
  Texture,
  TransformNode,
  Vector3,
  VertexBuffer,
  type Mesh,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import { SURVIVAL_FIELD_LIGHTING } from '#content/survivors/field-lighting.ts';
import {
  survivalTerrain,
  terrainTint,
  survivalTerrainProps,
} from '#content/survivors/field-terrain.ts';
import { survivalGroundTexture, slimeHeadHeight } from '#content/survivors/field-assets.ts';
import type { HealthChange } from '#game/combat/combat-state.ts';
import { SURVIVAL_FIELD_SIZE, type SurvivalPosition } from '#game/survivors/field-movement.ts';
import { combatAimFacing } from '#game/combat/combat-facing.ts';
import { createCombatEffects } from '../effects/combat-effects.ts';
import { createAimGuide } from '../aim/aim-guide.ts';
import { groundPointAt, pickGroundAim } from '#presentation/combat/ground-aim.ts';
import { nearestTarget, type AimTargetBody } from '../aim/target-pick.ts';
import { ModelMotion } from '../actors/model-motion.ts';
import { createSurvivalPlayerPresentation } from '#presentation/survivors/survival-player-presentation.ts';
import { survivalTargetHit } from '#presentation/survivors/survival-actor-frame.ts';
import { createHeroAttachments } from '../actors/hero-attachments.ts';
import { createSwordAfterimage } from '../effects/sword-afterimage.ts';
import { createCombatProtection } from '../effects/barrier.ts';
import { healthMeter } from '#presentation/combat/health-display.ts';
import { createCombatHealthBar } from '../actors/combat-health-bar.ts';
import { createCombatDecoy } from '../actors/combat-decoy.ts';
import { combatBodyOpacity } from '../actors/body-opacity.ts';
import { combatDecoyStyle, sampleCombatDecoy } from '#presentation/combat/decoy.ts';
import { HERO_RIG_SCALE, HERO_BODY_SCALE } from '../actors/hero-appearance.ts';
import { equipFallbackHero } from '../actors/hero-equipment.ts';
import { heroModelSource } from '../../assets/hero-model-source.ts';
import { applyCharacterFinishes } from '../actors/character-finishes.ts';
import { placeSourceModel } from '../actors/source-model-size.ts';
import { createRenderRuntime } from '../rendering/renderer.ts';
import { createSceneCamera } from '../rendering/scene-camera.ts';
import { createBattleGraphics } from '../rendering/battle-graphics.ts';
import { createContactShadow } from '../rendering/contact-shadow.ts';
import { createViewportProjection } from '../rendering/viewport-projection.ts';
import { createSceneViewport } from '../rendering/scene-viewport.ts';
import { createSlimeView } from './slime-view.ts';
import { survivalCameraLens, survivalCameraPose } from '#presentation/survivors/survival-camera.ts';
import type { ScreenPoint } from '#engine-interface/viewport.ts';
import type { SurvivalView, SurvivalViewSource } from '../../rendering/survival-view.ts';

const targetCenter = 1.3;
const targetDiameter = 1.25;

function createTerrain(scene: Scene) {
  const moss = new Texture(survivalGroundTexture, scene);
  moss.uScale = moss.vScale = SURVIVAL_FIELD_SIZE / survivalTerrain.repeatMetres;
  const soil = new StandardMaterial('meadow soil', scene);
  soil.diffuseTexture = moss;
  soil.specularColor.setAll(0);
  const field = MeshBuilder.CreateGround(
    'meadow',
    {
      width: SURVIVAL_FIELD_SIZE,
      height: SURVIVAL_FIELD_SIZE,
      subdivisions: survivalTerrain.subdivisions,
    },
    scene,
  );
  field.material = soil;
  field.receiveShadows = true;
  const grass = Color3.FromHexString(survivalTerrain.grass);
  const path = Color3.FromHexString(survivalTerrain.path);
  const vertices = field.getVerticesData(VertexBuffer.PositionKind)!;
  const colors = [];
  for (let i = 0; i < vertices.length; i += 3) {
    const x = vertices[i]!;
    const z = vertices[i + 2]!;
    const { blend, shade } = terrainTint(x, z);
    const color = Color3.Lerp(grass, path, blend).scale(shade);
    colors.push(color.r, color.g, color.b, 1);
  }
  field.setVerticesData(VertexBuffer.ColorKind, colors);
  const outside = MeshBuilder.CreateGround('beyond field', { width: 200, height: 200 }, scene);
  outside.position.y = -0.12;
  const mossEdge = new StandardMaterial('meadow edge', scene);
  mossEdge.diffuseColor = Color3.FromHexString(survivalTerrain.edge);
  mossEdge.specularColor.setAll(0);
  outside.material = mossEdge;
  const bush = MeshBuilder.CreateIcoSphere('scrub', { radius: 1, subdivisions: 1 }, scene);
  bush.material = mossEdge;
  const stone = MeshBuilder.CreateIcoSphere('field stone', { radius: 1, subdivisions: 1 }, scene);
  const rock = new StandardMaterial('stone', scene);
  rock.diffuseColor = Color3.FromHexString(survivalTerrain.stone);
  rock.specularColor.setAll(0);
  stone.material = rock;
  for (const { x, z, yaw, kind, width, height } of survivalTerrainProps()) {
    const prop = (kind === 'scrub' ? bush : stone).createInstance('field detail');
    prop.position.set(x, 0.06, z);
    prop.scaling.set(width, height, 0.43);
    prop.rotation.y = yaw;
  }
  bush.position.y = stone.position.y = -3;
}
export async function createSurvivalView(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  practice: SurvivalViewSource,
): Promise<SurvivalView> {
  const hero = practice.hero;
  const { engine, runtime } = await createRenderRuntime(canvas);
  const scene = new Scene(engine);
  const { dispose, startRendering } = runtime;
  signal.addEventListener('abort', dispose, { once: true });
  try {
    signal.throwIfAborted();
    // The field uses its own aim rays and target picker.
    scene.preventDefaultOnPointerDown = false;
    scene.skipPointerMovePicking = scene.skipPointerDownPicking = scene.skipPointerUpPicking = true;
    scene.clearColor = new Color4(0.13, 0.18, 0.15, 1);
    const { camera, setPose } = createSceneCamera(
      scene,
      'field camera',
      survivalCameraLens,
      survivalCameraPose({ x: 0, z: 0 }, 0).eye,
    );
    const project = createViewportProjection(scene, camera);
    const viewport = createSceneViewport(camera, canvas);
    const halfField = SURVIVAL_FIELD_SIZE / 2;
    const shadows = createBattleGraphics(scene, camera, canvas, SURVIVAL_FIELD_LIGHTING, {
      ...SURVIVAL_FIELD_LIGHTING.shadow,
      bounds: {
        min: new Vector3(-halfField, 0, -halfField),
        max: new Vector3(halfField, 8, halfField),
      },
    });
    createTerrain(scene);

    const actor = new TransformNode(hero + ' actor', scene);
    const rig = new TransformNode(hero, scene);
    rig.parent = actor;
    rig.scaling.setAll(HERO_RIG_SCALE * HERO_BODY_SCALE);
    const source = heroModelSource(hero);
    const model = await LoadAssetContainerAsync(source.url, scene, {
      pluginOptions: { gltf: { animationStartMode: 0 } },
    });
    if (signal.aborted) {
      model.dispose();
      signal.throwIfAborted();
    }
    model.addAllToScene();
    applyCharacterFinishes(model, source.outfitId);
    const root = model.meshes[0]!;
    const size = placeSourceModel(root, source.outfitId);
    root.parent = rig;
    if (!source.authored) equipFallbackHero(model, hero, rig);
    shadows.setShadowMeshes(rig, model.meshes);
    const motion = new ModelMotion(
      model.animationGroups,
      source.clips ?? model.animationGroups.map((group) => group.name),
      source.loop,
    );
    const playerPresentation = createSurvivalPlayerPresentation(
      hero,
      practice.playerSlot,
      motion,
      (slot, target) => practice.actionTargetPoint(slot, target),
    );
    const bladeTrail = createSwordAfterimage(hero, model.meshes);
    const attachments = createHeroAttachments(scene, hero, actor);
    const protection = createCombatProtection(scene, hero);
    const wardHeight = protection.mesh.position.y;
    const playerHeadHeight = size.y * rig.scaling.y;
    const playerBarHeight = playerHeadHeight + 0.31;
    const healthBar = createCombatHealthBar(scene, actor, hero, playerBarHeight);
    const decoy = combatDecoyStyle(hero) && createCombatDecoy(scene, hero);
    const setBodyOpacity = decoy && combatBodyOpacity(model.meshes);
    await decoy?.prepare(undefined, () => !signal.aborted);
    signal.throwIfAborted();
    const ink = new StandardMaterial('shadow', scene);
    ink.diffuseColor = Color3.FromHexString('#152016');
    ink.disableLighting = true;
    ink.emissiveColor = ink.diffuseColor;
    ink.alpha = 0.55;
    const shadow = createContactShadow(scene, 'runner shadow', 0.56, ink, shadows);
    const material = (name: string, color: string) => {
      const finish = new StandardMaterial(name, scene);
      finish.diffuseColor = Color3.FromHexString(color);
      finish.specularColor.setAll(0);
      return finish;
    };
    const oak = material('target frame', '#745233');
    const bullseye = material('target face', '#d5a667');
    const hit = material('target hit', '#ff7554');
    const targets: Mesh[] = [];
    const stands: Mesh[] = [];
    const targetBodies: AimTargetBody[] = [{ target: 0, meshes: model.meshes }];
    const enemy =
      practice.encounter === 'slime' ? await createSlimeView(scene, practice, signal) : undefined;
    if (enemy) {
      shadows.setShadowMeshes(enemy.root, enemy.meshes);
      targetBodies.push({ target: 1, meshes: enemy.meshes });
    }
    const enemyHeadHeight = enemy ? slimeHeadHeight : targetCenter + targetDiameter / 2;
    const effects = createCombatEffects(scene, {
      actorPosition: (runner, ticks) => practice.positionAfter(runner, ticks),
      hasBladeTrail: (id) => id === hero && !!bladeTrail,
      rigFor: (slot) => (slot === 0 ? rig : undefined),
      barHeight: (slot) => (slot === 0 ? playerHeadHeight : enemyHeadHeight),
    });
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const showAim = createAimGuide(scene);
    let skillAimYaw: number | undefined;

    function draw(
      position: SurvivalPosition,
      delta: SurvivalPosition,
      height: number,
      seconds: number,
      dt: number,
      subtick: number,
    ) {
      actor.position.set(position.x, height, position.z);
      const { combatView } = practice;
      const { tick } = combatView;
      const runner = combatView.runners[practice.playerSlot]!;
      if (decoy) {
        const now = tick + subtick;
        const sample = sampleCombatDecoy(runner, runner.team, now, now);
        decoy.draw(sample, playerBarHeight);
        setBodyOpacity?.(sample?.casterOpacity ?? 1);
      }
      actor.setEnabled(!runner.respawn);
      if (runner.respawn) shadow.hide();
      else shadow.draw(position.x, 0.015, position.z);
      attachments?.draw(runner, tick + subtick, position, !runner.respawn);
      protection.mesh.position.set(position.x, height + wardHeight, position.z);
      const vitals = healthMeter(runner, tick);
      protection.draw(vitals);
      healthBar.draw(vitals, true);
      const { yaw, playback, swing } = playerPresentation({
        view: combatView,
        position,
        delta,
        height,
        seconds,
        subtick,
        aimYaw: skillAimYaw,
        action: practice.action,
      });
      rig.rotation.y = yaw;
      if (playback) motion.play(playback, dt);
      else if (motion.has('idle')) motion.loop('idle', seconds, dt);
      else motion.idle(seconds);
      bladeTrail?.draw(
        swing,
        tick + subtick,
        actor.position,
        (runner.heroView.empoweredUntil ?? 0) > tick,
      );
      enemy?.draw(subtick, dt, reducedMotion.matches);
      for (const runner of enemy ? [] : combatView.runners.slice(1)) {
        const slot = runner.slot;
        let face = targets[slot];
        if (!face) {
          const stand = MeshBuilder.CreateCylinder(
            'target stand',
            { height: 1.4, diameter: 0.18 },
            scene,
          );
          stand.material = oak;
          stands[slot] = stand;
          face = MeshBuilder.CreateSphere(
            'practice target',
            { diameter: targetDiameter, segments: 12 },
            scene,
          );
          face.scaling.z = 0.42;
          targets[slot] = face;
          shadows.setShadowMeshes(stand, [stand, face]);
          targetBodies.push({ target: slot, meshes: [face] });
        }
        stands[slot]!.position.set(runner.x, 0.7, runner.z);
        face.position.set(runner.x, targetCenter, runner.z);
        face.material = survivalTargetHit(combatView, slot) ? hit : bullseye;
      }
      effects(combatView, subtick, [source.outfitId], 0, reducedMotion.matches, undefined, [
        position,
        ...combatView.runners.slice(1),
      ]);
      setPose(survivalCameraPose(position, playerHeadHeight));
      scene.render();
    }
    return {
      draw,
      projectHealthChange: (change: HealthChange) => {
        const barHeight = change.target === practice.playerSlot ? playerBarHeight : enemyHeadHeight;
        return project(change.x, change.elevation + barHeight + 0.25, change.z);
      },
      aimAt: (clientX: number, clientY: number) => groundPointAt(viewport, { clientX, clientY }),
      showAim(aim: Parameters<typeof showAim>[0]) {
        skillAimYaw = aim ? combatAimFacing(aim) : undefined;
        showAim(aim);
      },
      pickTarget: (cursor: ScreenPoint, radius: number, eligible: (index: number) => boolean) => {
        const picked = nearestTarget(
          scene,
          targetBodies,
          canvas.getBoundingClientRect(),
          cursor,
          radius,
          (index) => typeof index === 'number' && eligible(index),
          undefined,
        );
        return typeof picked === 'number' ? picked : undefined;
      },
      placement: (
        cursor: { clientX: number; clientY: number },
        caster: SurvivalPosition,
        range: number,
      ) => pickGroundAim(viewport, cursor, caster, range),
      startRendering,
    };
  } catch (error) {
    signal.removeEventListener('abort', dispose);
    if (!scene.isDisposed) dispose();
    throw error;
  }
}
