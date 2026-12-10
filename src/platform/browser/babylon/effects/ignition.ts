import {
  Color3,
  Mesh,
  MeshBuilder,
  RawTexture,
  StandardMaterial,
  Texture,
  type Scene,
} from '@babylonjs/core';
import { feetHeight } from '#game/combat/combat-floor.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import { sampleBurnFlames } from '#presentation/combat/effects/status/burn-flames.ts';
import {
  currentActorPosition,
  type FxActorPosition,
  type FxObjectiveBodyOf,
  type FxObjectiveContact,
} from '#presentation/combat/effects/effect-space.ts';
import { createFlightLights } from './flight-lights.ts';
import { lightSpriteMaterial } from './light-sprite.ts';

export function createFlameMaterial(scene: Scene) {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const height = (y + 0.5) / size;
    // A broad ember bed narrows into an off-centre, curling tongue.
    const width = Math.sin(Math.PI * height) ** 0.47 * (1 - 0.78 * height);
    const bend = height * (0.23 * Math.sin(7 * height) + 0.16 * Math.sin(14 * height));
    for (let x = 0; x < size; x++) {
      const offset = (((x + 0.5) / size) * 2 - 1 - bend) / width;
      const heat = Math.max(0, 1 - offset * offset);
      const core = heat ** 2 * (1 - height);
      const i = (y * size + x) * 4;
      pixels[i] = 255;
      pixels[i + 1] = 48 + 190 * core;
      pixels[i + 2] = 8 + 86 * core ** 2;
      pixels[i + 3] = 220 * heat * Math.min(1, height * 14, (1 - height) * 7);
    }
  }
  const texture = RawTexture.CreateRGBATexture(
    pixels,
    size,
    size,
    scene,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  texture.hasAlpha = true;
  const material = new StandardMaterial('Flare fire', scene);
  material.diffuseTexture = texture;
  material.useAlphaFromDiffuseTexture = true;
  material.emissiveColor = Color3.White();
  material.disableLighting = material.disableDepthWrite = true;
  material.alpha = 0.78;
  return material;
}

export function createFlame(scene: Scene, name: string, material: StandardMaterial) {
  const mesh = MeshBuilder.CreatePlane(name, { size: 1 }, scene);
  mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
  mesh.material = material;
  mesh.isPickable = false;
  return mesh;
}

export interface IgnitionFxOptions {
  readonly actorPosition?: FxActorPosition;
  readonly objectiveContact?: FxObjectiveContact;
  /** How much the flames grow around the body in a slot that is bigger than a hero's. */
  readonly bodyScale?: (slot: number) => Parameters<typeof sampleBurnFlames>[3];
  /** The body of a target that is not a combatant, such as a wagon: its floor and growth. */
  readonly objectiveBody?: FxObjectiveBodyOf;
}

/** Where a burn stands on a target whose body the mode does not give. */
const objectiveFloor = 1.4;

/** Draw the burn at its current target, including the opening flash on a new mark. */
export function createIgnitionFx(
  scene: Scene,
  material: StandardMaterial,
  {
    actorPosition = currentActorPosition,
    objectiveContact = () => undefined,
    bodyScale = () => undefined,
    objectiveBody = () => undefined,
  }: IgnitionFxOptions = {},
) {
  const flames = createFlightLights(scene, 'ignite flame');
  const embers = createFlightLights(scene, 'ignite ember');
  const flashes = createFlightLights(scene, 'ignite mark flash');
  return (
    view: Pick<CombatView, 'combatants' | 'tick'>,
    subtick: number,
    groundTick = view.tick + subtick,
    reducedMotion = false,
  ) => {
    for (const caster of view.combatants) {
      for (const burn of caster.afflictions) {
        if (burn.element !== 'fire') continue;
        const target = typeof burn.target === 'number' ? view.combatants[burn.target] : undefined;
        if (target?.respawn) continue;
        const center = target
          ? actorPosition(target, subtick, groundTick < view.tick + subtick)
          : objectiveContact(burn.target, caster, groundTick);
        if (!center) continue;
        const objective = target ? undefined : objectiveBody(burn.target);
        const floor = target ? feetHeight(target, subtick) : (objective?.floor ?? objectiveFloor);
        const age = (view.tick + subtick - burn.started) / caster.tickRate;
        const body = target ? bodyScale(target.slot) : objective?.scale;
        const sample = sampleBurnFlames(caster.hero, age, reducedMotion, body);
        if (!sample) continue;
        const { ignition, ember } = sample;
        embers.draw(
          center.x,
          floor + ember.height,
          center.z,
          ember.diameter,
          ember.opacity,
          lightSpriteMaterial(scene, ember.color, ember.pattern, ember.roughness),
        );
        if (ignition)
          flashes.draw(
            center.x,
            floor + ember.height,
            center.z,
            ignition.width,
            ignition.opacity,
            lightSpriteMaterial(scene, ignition.color, ignition.pattern, ignition.roughness),
          );
        for (const flame of sample.flames)
          flames.draw(
            center.x + flame.x,
            floor + flame.y,
            center.z + flame.z,
            flame.width,
            flame.opacity,
            material,
            { height: flame.height, rotation: flame.rotation },
          );
      }
    }
    flames.end();
    embers.end();
    flashes.end();
  };
}
