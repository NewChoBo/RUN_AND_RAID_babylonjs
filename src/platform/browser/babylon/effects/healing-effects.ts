import { type FxGround, fixedGroundPoint } from '#presentation/combat/effects/effect-space.ts';
import {
  Color3,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  Texture,
  Vector3,
  VertexBuffer,
  VertexData,
  type Scene,
} from '@babylonjs/core';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatPoint, Team } from '#game/combat/combat-state.ts';
import { feetHeight } from '#game/combat/combat-floor.ts';
import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import { sampleAlliedHealPulse } from '#presentation/combat/effects/action-effects.ts';
import { createFlightLights } from './flight-lights.ts';
import { lightSpriteMaterial } from './light-sprite.ts';
import { fadeOut, heldFade } from '@run-and-raid/engine-core/runtime/envelope.ts';

const segments = 10;
const pulseTicks = 16;

function makeRibbon(scene: Scene, material: StandardMaterial) {
  const mesh = new Mesh('healing energy trail', scene);
  const data = new VertexData();
  const vertices = new Float32Array((segments + 1) * 6);
  data.positions = vertices;
  data.indices = [];
  data.colors = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    for (let side = 0; side < 2; side++)
      data.colors.push(0.18 + t * 0.5, 1, 0.16 + t * 0.35, 0.1 + t * 0.85);
    const j = i * 2;
    if (i > 0) data.indices.push(j - 2, j - 1, j, j, j - 1, j + 1);
  }
  data.applyToMesh(mesh, true);
  mesh.material = material;
  mesh.hasVertexAlpha = true;
  mesh.isPickable = false;
  return { mesh, vertices };
}

// Three crosses around the torso stay legible against both the road and the character's outfit.
function makeCrosses(scene: Scene, material: StandardMaterial) {
  const mesh = new Mesh('healing pulse', scene);
  const positions: number[] = [];
  const indices: number[] = [];
  function rect(x: number, y: number, w: number, h: number) {
    const j = positions.length / 3;
    positions.push(x - w, y - h, 0, x + w, y - h, 0, x + w, y + h, 0, x - w, y + h, 0);
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3);
  }
  for (const [x, y, s] of [
    [-0.52, 0.02, 0.19],
    [0.5, 0.25, 0.15],
    [0.23, -0.26, 0.1],
  ] as const) {
    rect(x, y, s, s * 0.32);
    rect(x, y, s * 0.32, s);
  }
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.applyToMesh(mesh);
  mesh.material = material;
  mesh.isPickable = false;
  mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
  return mesh;
}

export function createHealingEffects(
  scene: Scene,
  groundPointAfter: (point: CombatPoint, ticks: number) => CombatPoint = fixedGroundPoint,
  groundAt?: FxGround,
) {
  const ribbonMaterial = new StandardMaterial('recovery green', scene);
  ribbonMaterial.disableLighting = ribbonMaterial.disableDepthWrite = true;
  ribbonMaterial.backFaceCulling = false;
  ribbonMaterial.emissiveColor = Color3.White();
  const spark = new Texture('./assets/raid/combat-feedback/particles/spark_05.png', scene);
  spark.getAlphaFromRGB = true;
  const light = ribbonMaterial.clone('recovery energy')!;
  light.opacityTexture = spark;
  light.emissiveColor = Color3.FromHexString('#abff74');
  const gold = light.clone('recovery arrival glow')!;
  gold.emissiveColor = Color3.FromHexString('#ffda72');
  const ivory = ribbonMaterial.clone('recovery crosses')!;
  ivory.emissiveColor = Color3.FromHexString('#fff6bf');
  function billboard(name: string, size: number, material: StandardMaterial) {
    const mesh = MeshBuilder.CreatePlane(name, { size }, scene);
    mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
    mesh.material = material;
    mesh.isPickable = false;
    return mesh;
  }
  function makeFlight() {
    return {
      mote: billboard('healing energy mote', 0.68, light),
      ...makeRibbon(scene, ribbonMaterial),
    };
  }
  function makePulse() {
    return {
      crosses: makeCrosses(scene, ivory),
      glow: billboard('healing arrival glow', 1.6, gold),
    };
  }
  function makeCastSeal() {
    const ground = MeshBuilder.CreateGround('allied healing glow', { width: 1, height: 1 }, scene);
    const outer = MeshBuilder.CreateTorus(
      'allied healing ring',
      { diameter: 1, thickness: 0.018, tessellation: 40 },
      scene,
    );
    const inner = outer.clone('allied healing inner ring');
    for (const mesh of [ground, outer, inner]) mesh.isPickable = false;
    return { ground, outer, inner };
  }
  const flights: ReturnType<typeof makeFlight>[] = [];
  const pulses: ReturnType<typeof makePulse>[] = [];
  const castSeals: ReturnType<typeof makeCastSeal>[] = [];
  const sealInks = new Map<string, StandardMaterial>();
  const castStars = createFlightLights(scene, 'allied healing star');
  const lastHeal: number[] = [];
  const point = Vector3.Zero();
  function flightPoint(
    origin: CombatPoint,
    target: number,
    startY: number,
    end: CombatPoint,
    endY: number,
    t: number,
  ) {
    const bend = Math.sin(Math.PI * t);
    const side = target % 2 ? 1 : -1;
    point.set(
      origin.x + (end.x - origin.x) * t + side * 1.15 * bend,
      startY + (endY - startY) * t + 1.4 * bend,
      origin.z + (end.z - origin.z) * t,
    );
  }
  return (
    view: Pick<CombatView, 'combatants' | 'tick' | 'result' | 'healthChanges' | 'healingFlights'> &
      Partial<Pick<CombatView, 'actions'>>,
    positions: readonly CombatPoint[],
    subtick: number,
    localTeam: Team,
    barHeight: (slot: number) => number,
    reducedMotion: boolean,
    groundTick = view.tick + subtick,
  ) => {
    const now = view.tick + subtick;
    function visible(slot: number) {
      const r = view.combatants[slot]!;
      return !r.respawn && (r.team === localTeam || (r.heroView.concealedUntil ?? 0) <= view.tick);
    }
    let count = 0;
    if (!view.result && !reducedMotion)
      for (const flight of view.healingFlights) {
        if (!visible(flight.target)) continue;
        const fx = (flights[count] ??= makeFlight());
        count++;
        const age = now - flight.started;
        const t = Math.min(1, Math.max(0, age / (flight.arrives - flight.started)));
        const end = positions[flight.target]!;
        const startY = flight.elevation + 0.5 * barHeight(flight.victim);
        const origin = groundPointAfter(flight, Math.max(0, groundTick - flight.started));
        const endY =
          feetHeight(view.combatants[flight.target]!, subtick) + 0.5 * barHeight(flight.target);
        fx.mote.setEnabled(true);
        fx.mesh.setEnabled(true);
        for (let i = 0; i <= segments; i++) {
          const u = i / segments;
          flightPoint(origin, flight.target, startY, end, endY, Math.max(0, t - 0.24 * (1 - u)));
          const w = 0.07 * Math.sin(Math.PI * u);
          const j = i * 6;
          fx.vertices[j] = fx.vertices[j + 3] = point.x;
          fx.vertices[j + 1] = point.y - w;
          fx.vertices[j + 4] = point.y + w;
          fx.vertices[j + 2] = fx.vertices[j + 5] = point.z;
        }
        fx.mesh.updateVerticesData(VertexBuffer.PositionKind, fx.vertices, true);
        fx.mote.position.copyFrom(point);
      }
    for (let i = count; i < flights.length; i++) {
      flights[i]!.mote.setEnabled(false);
      flights[i]!.mesh.setEnabled(false);
    }
    let ringCount = 0;
    if (!view.result)
      for (const cue of view.actions ?? []) {
        const pulse = sampleAlliedHealPulse(view, cue, now, reducedMotion);
        if (!pulse || !visible(pulse.target.slot)) continue;
        const { x, z } = positions[pulse.target.slot]!;
        const y = feetHeight(pulse.target, subtick);
        const floor = groundAt?.(x, z) ?? y;
        const { ground, outer, inner } = (castSeals[ringCount++] ??= makeCastSeal());
        let ink = sealInks.get(pulse.color);
        if (!ink) {
          ink = new StandardMaterial('allied healing seal', scene);
          ink.disableLighting = ink.disableDepthWrite = true;
          ink.emissiveColor = Color3.FromHexString(pulse.color);
          sealInks.set(pulse.color, ink);
        }
        ground.material = lightSpriteMaterial(scene, pulse.color, pulse.pattern, pulse.roughness);
        ground.position.set(x, floor + 0.045, z);
        ground.scaling.set(pulse.diameter, 1, pulse.diameter);
        ground.visibility = 0.5 * pulse.opacity;
        ground.setEnabled(true);
        for (const ring of [outer, inner]) {
          const diameter = pulse.diameter * (ring === outer ? 1 : 0.71);
          ring.material = ink;
          ring.position.set(x, floor + 0.07, z);
          ring.scaling.set(diameter, 1, diameter);
          ring.visibility = pulse.opacity * (ring === outer ? 1 : 0.65);
          ring.setEnabled(true);
        }
        const starInk = lightSpriteMaterial(scene, pulse.particleColor, pulse.particlePattern);
        for (const star of pulse.particles)
          castStars.draw(x + star.x, y + star.y, z + star.z, star.width, star.opacity, starInk);
      }
    for (let i = ringCount; i < castSeals.length; i++) {
      const { ground, outer, inner } = castSeals[i]!;
      for (const mesh of [ground, outer, inner]) mesh.setEnabled(false);
    }
    castStars.end();
    lastHeal.fill(-Infinity);
    if (!view.result)
      for (const change of view.healthChanges) {
        const displayTick = change.displayTick ?? change.tick;
        if (change.amount <= 0 || typeof change.target !== 'number' || displayTick > now) continue;
        const source = change.from === null ? undefined : view.combatants[change.from];
        const customCast =
          source && typeof change.skill === 'number'
            ? skillFx(`${source.hero}:${skillKeys[change.skill]}`)?.alliedHealPulse
            : undefined;
        if (!customCast)
          lastHeal[change.target] = Math.max(lastHeal[change.target] ?? -Infinity, displayTick);
      }
    for (const r of view.combatants) {
      const age = now - (lastHeal[r.slot] ?? -Infinity);
      if (age < 0 || age >= pulseTicks || !visible(r.slot)) {
        pulses[r.slot]?.crosses.setEnabled(false);
        pulses[r.slot]?.glow.setEnabled(false);
        continue;
      }
      const fx = (pulses[r.slot] ??= makePulse());
      const { x, z } = positions[r.slot]!;
      const t = age / pulseTicks;
      const y = feetHeight(r, subtick) + 0.5 * barHeight(r.slot);
      fx.crosses.setEnabled(true);
      fx.crosses.position.set(x, y + (reducedMotion ? 0 : 0.6 * t), z);
      fx.crosses.visibility = heldFade(t, 1, 2 / 3);
      fx.glow.setEnabled(!reducedMotion);
      fx.glow.position.set(x, y, z);
      fx.glow.scaling.setAll(1.1 + 0.5 * t);
      fx.glow.visibility = 0.85 * fadeOut(t);
    }
    for (let slot = view.combatants.length; slot < pulses.length; slot++) {
      pulses[slot]?.crosses.setEnabled(false);
      pulses[slot]?.glow.setEnabled(false);
    }
  };
}
