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
import {
  slimeHeadHeight,
  survivalGroundTexture,
  survivalPracticeTarget,
} from '#content/survivors/field-assets.ts';
import { SURVIVAL_FIELD_SIZE } from '#game/survivors/field-movement.ts';
import { createCombatEffects } from '../effects/combat-effects.ts';
import { createAimGuide } from '../aim/aim-guide.ts';
import { ModelMotion } from '../actors/model-motion.ts';
import { createHeroAttachments } from '../actors/hero-attachments.ts';
import { createSwordAfterimage } from '../effects/sword-afterimage.ts';
import { createCombatProtection } from '../effects/barrier.ts';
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
import { createSlimeView } from './slime-view.ts';
import { survivalCameraLens, survivalCameraPose } from '#presentation/survivors/survival-camera.ts';
import type { SurvivalFrame } from '#presentation/survivors/survival-frame.ts';
import type {
  SurvivalView,
  SurvivalViewOptions,
  SurvivalViewSource,
} from '../../rendering/survival-view.ts';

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
  const outside = MeshBuilder.CreateGround(
    'beyond field',
    { width: survivalTerrain.outsideSize, height: survivalTerrain.outsideSize },
    scene,
  );
  outside.position.y = survivalTerrain.outsideY;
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
  for (const { x, y, z, yaw, kind, width, height, depth } of survivalTerrainProps()) {
    const prop = (kind === 'scrub' ? bush : stone).createInstance('field detail');
    prop.position.set(x, y, z);
    prop.scaling.set(width, height, depth);
    prop.rotation.y = yaw;
  }
  bush.position.y = stone.position.y = -3;
}
export async function createSurvivalView(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  practice: SurvivalViewSource,
  options: SurvivalViewOptions,
): Promise<SurvivalView> {
  const hero = practice.hero;
  const { engine, runtime } = await createRenderRuntime(canvas, null, options.capture);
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
    const bladeTrail = createSwordAfterimage(hero, model.meshes);
    const attachments = createHeroAttachments(scene, hero, actor);
    const protection = createCombatProtection(scene, hero);
    const wardHeight = protection.mesh.position.y;
    const playerHeadHeight = size.y * rig.scaling.y;
    let healthBar: ReturnType<typeof createCombatHealthBar> | undefined;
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
    const { stand: targetStand, face: targetFace } = survivalPracticeTarget;
    const oak = material('target frame', targetStand.color);
    const bullseye = material('target face', targetFace.color);
    const hit = material('target hit', targetFace.hitColor);
    const targets: Mesh[] = [];
    const stands: Mesh[] = [];
    const enemy = practice.encounter === 'slime' ? await createSlimeView(scene, signal) : undefined;
    if (enemy) shadows.setShadowMeshes(enemy.root, enemy.meshes);
    const enemyHeadHeight = enemy ? slimeHeadHeight : survivalPracticeTarget.box.head;
    const effects = createCombatEffects(scene, {
      actorPosition: (runner, ticks) => practice.positionAfter(runner, ticks),
      hasBladeTrail: (id) => id === hero && !!bladeTrail,
      rigFor: (slot) => (slot === 0 ? rig : undefined),
      barHeight: (slot) => (slot === 0 ? playerHeadHeight : enemyHeadHeight),
    });
    const showAim = createAimGuide(scene);
    let shownAim: Parameters<typeof showAim>[0] = null;

    function present(frame: SurvivalFrame) {
      const { seconds, dt, subtick } = frame;
      const player = frame.actors[practice.playerSlot]!;
      const position = player.position;
      const height = position.y;
      const playerBarHeight = player.barHeight;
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
      actor.setEnabled(player.visible);
      if (!player.visible) shadow.hide();
      else shadow.draw(position.x, 0.015, position.z);
      attachments?.draw(runner, tick + subtick, position, player.visible);
      protection.mesh.position.set(position.x, height + wardHeight, position.z);
      protection.draw(player.vitals);
      if (player.bar) {
        const { width, thickness, ally } = player.bar;
        healthBar ??= createCombatHealthBar(scene, actor, hero, playerBarHeight, {
          width,
          height: thickness,
        });
        healthBar.draw(player.vitals, ally);
      }
      rig.rotation.y = player.yaw!;
      if (player.holdRunStart) motion.idle(seconds);
      else if (player.playback) motion.play(player.playback, dt);
      bladeTrail?.draw(
        frame.swing,
        tick + subtick,
        actor.position,
        (runner.heroView.empoweredUntil ?? 0) > tick,
      );
      if (enemy) enemy.draw(frame.actors[1]!, frame.tell, dt);
      for (const target of frame.actors) {
        if (target.kind !== 'target' || enemy) continue;
        const slot = target.slot;
        let face = targets[slot];
        let stand = stands[slot];
        if (!face || !stand) {
          stand = MeshBuilder.CreateCylinder(
            'target stand',
            { height: targetStand.height, diameter: targetStand.radius * 2 },
            scene,
          );
          stand.material = oak;
          stands[slot] = stand;
          face = MeshBuilder.CreateSphere(
            'practice target',
            { diameter: targetFace.diameter, segments: 12 },
            scene,
          );
          face.scaling.z = targetFace.depthScale;
          targets[slot] = face;
          shadows.setShadowMeshes(stand, [stand, face]);
        }
        const { x, y, z } = target.position;
        stand.setEnabled(target.visible);
        face.setEnabled(target.visible);
        stand.position.set(x, y + targetStand.height / 2, z);
        face.position.set(x, y + targetFace.centre, z);
        face.material = target.hit ? hit : bullseye;
      }
      effects(combatView, subtick, [source.outfitId], 0, frame.reducedMotion, undefined, [
        position,
        ...combatView.runners.slice(1),
      ]);
      const aim = frame.aim ?? null;
      if (shownAim !== aim) showAim((shownAim = aim));
      setPose(frame.camera);
      scene.render();
    }
    return {
      startRendering,
      models: {
        hero: motion,
        heroHeight: playerHeadHeight,
        slime: enemy?.motion,
        boxes: {
          hero: {
            foot: 0,
            head: playerHeadHeight,
            halfWidth: (size.x * rig.scaling.x) / 2,
            halfDepth: (size.z * rig.scaling.z) / 2,
          },
          slime: enemy?.box,
        },
      },
      present,
    };
  } catch (error) {
    signal.removeEventListener('abort', dispose);
    if (!scene.isDisposed) dispose();
    throw error;
  }
}
