import type { CombatView } from '#game/combat/combat-match.ts';
import {
  Color3,
  Color4,
  MeshBuilder,
  Quaternion,
  StandardMaterial,
  Vector3,
  type Mesh,
  type Scene,
  type TransformNode,
} from '@babylonjs/core';
import { heroKit } from '#game/heroes/hero-id.ts';
import { createFxHomingSampler } from '#presentation/combat/effects/effect-space.ts';
import type { CombatPoint, CombatantView, Team } from '#game/combat/combat-state.ts';
import { feetHeight } from '#game/combat/combat-floor.ts';
import { createFlightLights } from '../../flight-lights.ts';
import { lightSpriteMaterial } from '../../light-sprite.ts';
import { counterFx, crystalFx, lanceFx } from '#content/combat/hero-fx/froze.ts';
import { createFrostBladeOrbit } from './frost-blades.ts';
import { frozeTuning } from '#game/heroes/froze/tuning.ts';

// The Q icon has a broad spearhead above a narrow waist and a long, tapered shaft.
function lanceShape() {
  const ring = (y: number, radius: number) => [
    [radius, y, 0],
    [0, y, radius],
    [-radius, y, 0],
    [0, y, -radius],
  ];
  const vertex = [
    [0, 1, 0],
    ...ring(0.35, 1),
    ...ring(-0.06, 0.17),
    ...ring(-0.48, 0.39),
    [0, -1, 0],
  ];
  const face: number[][] = [];
  for (let k = 1; k <= 4; k++) {
    const next = (k % 4) + 1;
    face.push(
      [next, k, 0],
      [k + 4, k, next, next + 4],
      [k + 8, k + 4, next + 4, next + 8],
      [k + 8, next + 8, 13],
    );
  }
  return { vertex, face };
}

export function createFrozeEffects(scene: Scene, homing = createFxHomingSampler()) {
  const lights = createFlightLights(scene, 'Froze lance glint');
  const orbit: Mesh[] = [];
  const lances: Mesh[] = [];
  const counters: TransformNode[] = [];
  const direction = new Vector3();
  let material: StandardMaterial | undefined;
  function piece(kind: 'orbit' | 'lance') {
    const lance = kind === 'lance';
    const name = lance ? 'Froze ice lance' : 'Froze orbit crystal';
    const source = (lance ? lances : orbit)[0];
    if (source) return source.clone(name);
    const facets = lance
      ? [
          '#F0FFFE',
          '#8CE6FB',
          '#D9FFFC',
          '#B0F8FF',
          '#ADF8FB',
          '#5CB9E5',
          '#C6FCFF',
          '#7FDAF8',
          '#86DCFF',
          '#4192CA',
          '#B2F8FF',
          '#62BDDD',
          '#DFFFEE',
          '#ACEBFA',
          '#E9FFFE',
          '#A4F4FF',
        ]
      : ['#E7FFFB', '#96F5FF', '#4DB7E0', '#AFFAFF', '#69D1EC', '#37A4D0', '#D5FFFA', '#71DDF2'];
    const shape = lance ? { custom: lanceShape() } : { type: 1, size: Math.SQRT1_2 };
    const mesh = MeshBuilder.CreatePolyhedron(
      name,
      { ...shape, faceColors: facets.map((hex) => Color4.FromHexString(hex + 'FF')) },
      scene,
    );
    if (!material) {
      material = new StandardMaterial('Froze faceted ice', scene);
      material.disableLighting = true;
      material.emissiveColor = Color3.White();
    }
    mesh.material = material;
    mesh.isPickable = false;
    return mesh;
  }
  return (
    view: CombatView,
    positions: readonly CombatPoint[],
    subtick: number,
    team: Team,
    reducedMotion: boolean,
  ) => {
    let counterCount = 0,
      crystalCount = 0,
      lanceCount = 0;
    const concealed = (r: CombatantView) =>
      r.team !== team && (r.heroView.concealedUntil ?? 0) > view.tick;
    if (!view.result) {
      for (const r of view.combatants) {
        const phase = reducedMotion
          ? 0
          : ((view.tick + subtick) / r.tickRate) * crystalFx.turnRadiansPerSecond;
        const count = r.heroView.iceCrystals ?? 0;
        const left = (r.heroView.iceBladesUntil ?? 0) - view.tick - subtick;
        if ((!count && left <= 0) || r.respawn || r.hp <= 0 || concealed(r)) continue;
        const center = positions[r.slot]!;
        const elevation = feetHeight(r, subtick);
        if (left > 0) {
          const ring = (counters[counterCount++] ??= createFrostBladeOrbit(scene));
          const age = frozeTuning.e.counter.durationTicks - left;
          ring.position.set(center.x, elevation + counterFx.hipHeightMetres, center.z);
          ring.rotation.y = reducedMotion
            ? 0
            : -(age * counterFx.turnRadiansPerSecond) / r.tickRate;
          ring.setEnabled(true);
        }
        if (!count) continue;
        const height = elevation + crystalFx.heightMetres;
        for (let i = 0; i < count; i++) {
          const mesh = (orbit[crystalCount++] ??= piece('orbit'));
          // Each reserve keeps its own orbit slot as other crystals are spent or restored.
          const angle = phase + (i * 2 * Math.PI) / frozeTuning.passive.crystalCapacity;
          mesh.position.set(
            center.x + crystalFx.radiusMetres * Math.cos(angle),
            height + crystalFx.bobMetres * Math.sin(angle),
            center.z + crystalFx.radiusMetres * Math.sin(angle),
          );
          mesh.scaling.set(...crystalFx.scale);
          mesh.rotation.set(0, -angle, 0.17);
          mesh.setEnabled(true);
        }
      }
      for (const recorded of view.homingShots) {
        if (heroKit(recorded.hero) !== 'froze') continue;
        const { shot, point: sample } = homing.frame(
          recorded,
          view.combatants,
          view.tick,
          subtick || 1,
        );
        const caster = view.combatants[shot.caster]!;
        const target = typeof shot.target === 'number' ? view.combatants[shot.target] : undefined;
        if (concealed(caster) || (target && concealed(target))) continue;
        const mesh = (lances[lanceCount++] ??= piece('lance'));

        direction.set(sample.x - shot.x, sample.height - shot.height, sample.z - shot.z);
        if (direction.lengthSquared() < 1e-10)
          direction.set(
            shot.x - shot.previous.x,
            shot.height - shot.previous.height,
            shot.z - shot.previous.z,
          );
        if (direction.lengthSquared() < 1e-10) direction.set(0, 0, 1);
        direction.normalize();
        const tip = subtick ? sample : shot;
        const halfLength = lanceFx.halfLengthMetres;
        mesh.position.set(
          tip.x - halfLength * direction.x,
          tip.height - halfLength * direction.y,
          tip.z - halfLength * direction.z,
        );
        mesh.scaling.set(lanceFx.widthScale, halfLength, lanceFx.widthScale);
        Quaternion.FromUnitVectorsToRef(
          Vector3.UpReadOnly,
          direction,
          (mesh.rotationQuaternion ??= Quaternion.Identity()),
        );
        mesh.setEnabled(true);
        // Catch light on the spearhead, leaving the simulated tip and long, faceted shaft visible.
        const glint = reducedMotion ? 0 : Math.sin((view.tick - shot.launchTick + subtick) * 0.36);
        lights.draw(
          tip.x - direction.x * lanceFx.glintBehindTipMetres,
          tip.height - direction.y * lanceFx.glintBehindTipMetres,
          tip.z - direction.z * lanceFx.glintBehindTipMetres,
          lanceFx.glintDiameterMetres + lanceFx.glintPulseMetres * glint,
          lanceFx.glintOpacity,
          lightSpriteMaterial(scene, lanceFx.glintColor, 'glint'),
        );
      }
    }
    lights.end();
    for (let i = crystalCount; i < orbit.length; i++) orbit[i]!.setEnabled(false);
    for (let i = lanceCount; i < lances.length; i++) lances[i]!.setEnabled(false);
    for (let i = counterCount; i < counters.length; i++) counters[i]!.setEnabled(false);
  };
}
