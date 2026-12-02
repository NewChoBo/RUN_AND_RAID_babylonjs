import {
  Color3,
  Color4,
  FreeCamera,
  LoadAssetContainerAsync,
  Matrix,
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
import { arenaTexture } from '#content/raid/catalogs/texture-url.ts';
import type { HealthChange } from '#game/combat/combat-state.ts';
import { SURVIVAL_FIELD_SIZE, type SurvivalPosition } from '#game/survivors/field-movement.ts';
import type { HeroPractice } from '#game/survivors/hero-practice.ts';
import { combatAimFacing } from '#game/combat/combat-facing.ts';
import { createCombatEffects } from '../effects/combat-effects.ts';
import { createRaidAimGuide } from '../../../features/raid/aim/raid-aim-guide.ts';
import { pickRaidGroundAim } from '../../../features/raid/aim/raid-ground-aim.ts';
import {
  nearestRaidTarget,
  type RaidTargetBody,
} from '../../../features/raid/aim/raid-target-pick.ts';
import { ModelMotion } from '../actors/model-motion.ts';
import {
  CombatHeading,
  CombatMotion,
  combatPoseFacing,
  sampleCombatPose,
} from '../actors/combat-motion.ts';
import { createHeroAttachments } from '../actors/hero-attachments.ts';
import { createSwordAfterimage } from '../effects/sword-afterimage.ts';
import { createCombatProtection } from '../effects/barrier.ts';
import { healthMeter } from '../../../ui/combat-health-meter.ts';
import { createCombatHealthBar } from '../actors/combat-health-bar.ts';
import { HERO_RIG_SCALE, HERO_BODY_SCALE } from '../actors/hero-appearance.ts';
import { equipFallbackHero } from '../actors/hero-equipment.ts';
import { heroModelSource } from '../actors/hero-model-source.ts';
import { applyCharacterFinishes } from '../actors/character-finishes.ts';
import { placeSourceModel } from '../actors/source-model-size.ts';
import { createRenderer } from '../rendering/renderer.ts';
import { createBattleGraphics } from '../rendering/battle-graphics.ts';
import { createContactShadow } from '../rendering/contact-shadow.ts';
import { createViewportProjection } from '../rendering/viewport-projection.ts';
import { createSlimeView, slimeHeadHeight } from './slime-view.ts';

const cameraOffset = new Vector3(-7, 13, -11);
const forward = new Vector3(-cameraOffset.x, 0, -cameraOffset.z).normalize();
const targetCenter = 1.3;
const targetDiameter = 1.25;

export function fieldDirection(right: number, up: number): SurvivalPosition {
  return { x: forward.z * right + forward.x * up, z: forward.z * up - forward.x * right };
}

function createTerrain(scene: Scene) {
  const moss = new Texture(arenaTexture('rock_pitted_mossy_diff_1k.webp'), scene);
  moss.uScale = moss.vScale = SURVIVAL_FIELD_SIZE / 5;
  const soil = new StandardMaterial('meadow soil', scene);
  soil.diffuseTexture = moss;
  soil.specularColor.setAll(0);
  const field = MeshBuilder.CreateGround(
    'meadow',
    { width: SURVIVAL_FIELD_SIZE, height: SURVIVAL_FIELD_SIZE, subdivisions: 120 },
    scene,
  );
  field.material = soil;
  field.receiveShadows = true;
  const grass = Color3.FromHexString('#8ca66e');
  const path = Color3.FromHexString('#b0a07a');
  const vertices = field.getVerticesData(VertexBuffer.PositionKind)!;
  const colors = [];
  const pathDistance = (x: number, z: number) =>
    Math.min(Math.abs(x - 4 * Math.sin(z / 13)), Math.abs(z - 3 * Math.sin(x / 10)));
  for (let i = 0; i < vertices.length; i += 3) {
    const x = vertices[i]!;
    const z = vertices[i + 2]!;
    const boundary = pathDistance(x, z) + 0.25 * Math.sin(x * 1.7 + z * 0.9);
    const pathBlend = Math.max(0, Math.min(1, (2.9 - boundary) / 1.6));
    const shade = 0.88 + 0.07 * Math.sin(x * 0.42 + z * 0.18) + 0.05 * Math.cos(z * 0.7);
    const color = Color3.Lerp(grass, path, pathBlend).scale(shade);
    colors.push(color.r, color.g, color.b, 1);
  }
  field.setVerticesData(VertexBuffer.ColorKind, colors);
  const outside = MeshBuilder.CreateGround('beyond field', { width: 200, height: 200 }, scene);
  outside.position.y = -0.12;
  const mossEdge = new StandardMaterial('meadow edge', scene);
  mossEdge.diffuseColor = Color3.FromHexString('#64794e');
  mossEdge.specularColor.setAll(0);
  outside.material = mossEdge;
  const bush = MeshBuilder.CreateIcoSphere('scrub', { radius: 1, subdivisions: 1 }, scene);
  bush.material = mossEdge;
  const stone = MeshBuilder.CreateIcoSphere('field stone', { radius: 1, subdivisions: 1 }, scene);
  const rock = new StandardMaterial('stone', scene);
  rock.diffuseColor = Color3.FromHexString('#7d796a');
  rock.specularColor.setAll(0);
  stone.material = rock;
  for (let index = 0; index < 132; index++) {
    const spread = index < 24 ? 30 : 114;
    const x = ((index * 37 + 19) % spread) - spread / 2;
    const z = ((index * 73 + 11) % spread) - spread / 2;
    if (pathDistance(x, z) < 3 || Math.hypot(x, z) < 4) continue;
    const prop = (index % 3 ? bush : stone).createInstance('field detail');
    prop.position.set(x, 0.06, z);
    prop.scaling.set(0.37 + (index % 4) * 0.18, 0.16 + (index % 5) * 0.08, 0.43);
    prop.rotation.y = index;
  }
  bush.position.y = stone.position.y = -3;
}
export async function createSurvivalView(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  practice: HeroPractice,
) {
  const hero = practice.hero;
  const engine = await createRenderer(canvas, new URLSearchParams(location.search), {
    antialias: true,
  });
  const scene = new Scene(engine);
  const dispose = () => engine.dispose();
  signal.addEventListener('abort', dispose, { once: true });
  try {
    signal.throwIfAborted();
    // The field uses its own aim rays and target picker.
    scene.preventDefaultOnPointerDown = false;
    scene.skipPointerMovePicking = scene.skipPointerDownPicking = scene.skipPointerUpPicking = true;
    scene.clearColor = new Color4(0.13, 0.18, 0.15, 1);
    const camera = new FreeCamera('field camera', cameraOffset.clone(), scene);
    const project = createViewportProjection(scene, camera);
    camera.fov = 0.68;
    camera.minZ = 0.2;
    camera.maxZ = 100;
    const target = Vector3.Zero();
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
    const combatMotion = new CombatMotion(hero);
    const heading = new CombatHeading();
    const bladeTrail = createSwordAfterimage(hero, model.meshes);
    const attachments = createHeroAttachments(scene, hero, actor);
    const protection = createCombatProtection(scene, hero);
    const wardHeight = protection.mesh.position.y;
    const playerHeadHeight = size.y * rig.scaling.y;
    const playerBarHeight = playerHeadHeight + 0.31;
    const healthBar = createCombatHealthBar(scene, actor, hero, playerBarHeight);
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
    const targetBodies: RaidTargetBody[] = [{ target: 0, meshes: model.meshes }];
    const enemy =
      practice.encounter === 'slime'
        ? await createSlimeView(scene, practice.match, signal)
        : undefined;
    if (enemy) {
      shadows.setShadowMeshes(enemy.root, enemy.meshes);
      targetBodies.push({ target: 1, meshes: enemy.meshes });
    }
    const enemyHeadHeight = enemy ? slimeHeadHeight : targetCenter + targetDiameter / 2;
    const effects = createCombatEffects(scene, {
      actorPosition: (runner, ticks) => practice.match.positionAfter(runner, ticks),
      hasBladeTrail: (id) => id === hero && !!bladeTrail,
      rigFor: (slot) => (slot === 0 ? rig : undefined),
      barHeight: (slot) => (slot === 0 ? playerHeadHeight : enemyHeadHeight),
    });
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const identity = Matrix.Identity();
    const showAim = createRaidAimGuide(scene);
    let skillAimYaw: number | undefined;

    function aimAt(clientX: number, clientY: number): SurvivalPosition | undefined {
      const rect = canvas.getBoundingClientRect();
      const ray = scene.createPickingRay(
        (clientX - rect.left) * (canvas.clientWidth / rect.width),
        (clientY - rect.top) * (canvas.clientHeight / rect.height),
        identity,
        camera,
      );
      if (ray.direction.y >= -0.001) return;
      const distance = -ray.origin.y / ray.direction.y;
      return {
        x: ray.origin.x + ray.direction.x * distance,
        z: ray.origin.z + ray.direction.z * distance,
      };
    }

    function draw(
      position: SurvivalPosition,
      delta: SurvivalPosition,
      height: number,
      seconds: number,
      dt: number,
      subtick: number,
    ) {
      actor.position.set(position.x, height, position.z);
      const runner = practice.runner;
      actor.setEnabled(!runner.respawn);
      if (runner.respawn) shadow.hide();
      else shadow.draw(position.x, 0.015, position.z);
      attachments?.draw(runner, practice.tick + subtick, position, !runner.respawn);
      protection.mesh.position.set(position.x, height + wardHeight, position.z);
      const vitals = healthMeter(runner, practice.tick);
      protection.draw(vitals);
      healthBar.draw(vitals, true);
      const frame = combatMotion.resolve(motion, runner, practice.match.actions, {
        tick: practice.tick,
        subtick,
      });
      const actionFacing = combatPoseFacing(
        runner,
        frame,
        position,
        (target) => practice.match.actionTargetPoint(runner.slot, target),
        practice.action,
      );
      const front = heading.update(runner, practice.tick, runner.yaw, actionFacing);
      const aimFacing = frame.groundedStun ? undefined : skillAimYaw;
      rig.rotation.y = actionFacing ?? aimFacing ?? front;
      const run = combatMotion.stanceClip(motion, runner, 'run', 'run');
      const moving = Math.hypot(delta.x, delta.z) * runner.tickRate >= 0.05;
      const gait =
        moving && !frame.groundedStun && height === 0 ? { clip: run, seconds } : undefined;
      if (!sampleCombatPose(motion, frame, dt, gait)) {
        if (motion.has('idle')) motion.loop('idle', seconds, dt);
        else motion.idle(seconds);
      }
      bladeTrail?.draw(
        frame.swing,
        practice.tick + subtick,
        actor.position,
        (runner.heroView.empoweredUntil ?? 0) > practice.tick,
      );
      enemy?.draw(subtick, dt, reducedMotion.matches);
      for (const runner of enemy ? [] : practice.match.runners.slice(1)) {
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
        face.material = practice.match.healthChanges.some(
          ({ tick, target, amount }) => target === slot && amount < 0 && practice.tick - tick < 6,
        )
          ? hit
          : bullseye;
      }
      effects(practice.match, subtick, [source.outfitId], 0, reducedMotion.matches, undefined, [
        position,
        ...practice.match.runners.slice(1),
      ]);
      target.set(position.x, size.y * rig.scaling.y * 0.42, position.z);
      target.addToRef(cameraOffset, camera.position);
      camera.setTarget(target);
      scene.render();
    }
    return {
      draw,
      projectHealthChange: (change: HealthChange) => {
        const barHeight =
          change.target === practice.runner.slot ? playerBarHeight : enemyHeadHeight;
        return project(change.x, change.elevation + barHeight + 0.25, change.z);
      },
      fieldDirection,
      aimAt,
      showAim(aim: Parameters<typeof showAim>[0]) {
        skillAimYaw = aim ? combatAimFacing(aim) : undefined;
        showAim(aim);
      },
      pickTarget: (
        cursor: { clientX: number; clientY: number },
        radius: number,
        eligible: (index: number) => boolean,
      ) =>
        nearestRaidTarget(
          scene,
          targetBodies,
          canvas.getBoundingClientRect(),
          cursor,
          radius,
          (index) => typeof index === 'number' && eligible(index),
          undefined,
        ),
      placement: (
        cursor: { clientX: number; clientY: number },
        caster: SurvivalPosition,
        range: number,
      ) => pickRaidGroundAim(camera, canvas.getBoundingClientRect(), cursor, caster, range),
      start: (render: () => void) => engine.runRenderLoop(render),
    };
  } catch (error) {
    signal.removeEventListener('abort', dispose);
    if (!scene.isDisposed) dispose();
    throw error;
  }
}
