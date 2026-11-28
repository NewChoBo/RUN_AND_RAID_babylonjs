import { Color3, Mesh, StandardMaterial, Vector3, VertexData, type Scene } from '@babylonjs/core';
import { RAID_IMPACT_FEEDBACK } from '../../../content/raid/impact-feedback.ts';
import { heroKit, type RaidHero } from '../../../game/raid/heroes/hero-id.ts';
import type { RaidRunner, RaidView, Team } from '../../../game/raid/raid-view.ts';
import { raidRunnerHeight } from '../../../game/raid/runner-motion.ts';
import type { DashShoulders } from './raid-dash-wind.ts';
import { createDrizzHand } from './raid-drizz-hand.ts';
import { raidVisualRunnerPosition } from './raid-ending-view.ts';
import { createFlightLights } from './raid-flight-lights.ts';
import { raidLightMaterial } from './raid-light-sprite.ts';

// Crossed strips keep the bright cores visible when a pull points into the chase camera.
function createTendons(scene: Scene) {
  const mesh = new Mesh('Drizz grasp tendons', scene);
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const crossSection = [
    [-1, 0.52, 0.22, 0.85, 0.05],
    [-0.67, 0.65, 0.31, 0.95, 0.75],
    [-0.3, 0.99, 0.87, 1, 1],
    [0.3, 0.95, 0.8, 1, 1],
    [0.67, 0.51, 0.19, 0.82, 0.86],
    [1, 0.29, 0.09, 0.47, 0.18],
  ] as const;
  function addStrip(strand: number, widthX: number, widthY: number) {
    for (let segment = 0; segment <= 12; segment++) {
      const t = segment / 12,
        arch = Math.sin(Math.PI * t);
      const x = arch * (strand * 0.33 + 0.32 * Math.cos(Math.PI * t));
      const y = arch * (strand === 1 ? 0.5 : 0.05);
      const width = (0.09 + arch * 0.16) * (strand === 1 ? 1 : 0.63);
      for (const [edge, [offset, ...color]] of crossSection.entries()) {
        const i = positions.length / 3;
        positions.push(x + widthX * width * offset, y + widthY * width * offset, t);
        colors.push(...color);
        if (segment && edge) {
          const prev = i - crossSection.length;
          indices.push(prev - 1, prev, i - 1, i - 1, prev, i);
        }
      }
    }
  }
  for (const strand of [-1, 1]) {
    addStrip(strand, 1, 0);
    addStrip(strand, 0, 1);
  }
  const shape = new VertexData();
  shape.positions = positions;
  shape.colors = colors;
  shape.indices = indices;
  shape.applyToMesh(mesh);
  const material = new StandardMaterial('Drizz grasp silk', scene);
  material.disableLighting = material.disableDepthWrite = true;
  material.backFaceCulling = false;
  material.emissiveColor = Color3.White();
  mesh.material = material;
  mesh.hasVertexAlpha = true;
  mesh.isPickable = false;
  return mesh;
}

export function createDrizzGrasp(
  scene: Scene,
  shoulders?: (hero: RaidHero) => DashShoulders | undefined,
) {
  const cords: Mesh[] = [];
  const hands: ReturnType<typeof createDrizzHand>[] = [];
  const lights = createFlightLights(scene, 'Drizz hand contact light');
  const start = Vector3.Zero();
  return (
    view: RaidView,
    subtick: number,
    team: Team,
    reducedMotion: boolean,
    roadTick: number,
  ) => {
    let used = 0;
    const stopped = roadTick < view.tick + subtick;
    const visible = (r: RaidRunner) =>
      !r.respawn && r.hp > 0 && (r.team === team || (r.heroView.concealedUntil ?? 0) <= view.tick);
    for (const r of view.runners) {
      if (!visible(r)) continue;
      const dash = r.dash;
      if (dash?.skill === 3 && heroKit(r.hero) === 'drizz' && !reducedMotion) {
        const age = dash.elapsed + subtick;
        const target = typeof dash.target === 'number' ? view.runners[dash.target] : undefined;
        if (age < 3 && (!target || visible(target))) {
          // This is the fist driving the caster forward; never attach R to a moving victim.
          const p = raidVisualRunnerPosition(r, subtick, stopped);
          const yaw = Math.atan2(dash.to.x - dash.from.x, dash.to.z - dash.from.z);
          lights.draw(
            p.x + 0.48 * Math.sin(yaw),
            1 + raidRunnerHeight(r, subtick),
            p.z + 0.48 * Math.cos(yaw),
            1.25,
            0.85 * (1 - age / 3),
            raidLightMaterial(scene, '#ffe3ba', 'glint'),
          );
        }
      }
      const grip = r.displacement;
      const caster = grip && view.runners[grip.from];
      if (!grip || !caster || heroKit(caster.hero) !== 'drizz' || !visible(caster)) continue;
      const remaining = grip.remaining - subtick;
      if (remaining <= 0) continue;
      const fraction = remaining / RAID_IMPACT_FEEDBACK.displacementTicks;
      const from = raidVisualRunnerPosition(caster, subtick, stopped);
      const to = raidVisualRunnerPosition(r, subtick, stopped);
      const yaw = Math.atan2(to.x - from.x, to.z - from.z);
      const shoulder = shoulders?.(caster.hero)?.right;
      if (shoulder) shoulder.computeWorldMatrix(true).getTranslationToRef(start);
      else
        start.set(
          from.x + 0.22 * Math.cos(yaw),
          1 + raidRunnerHeight(caster, subtick),
          from.z - 0.22 * Math.sin(yaw),
        );
      const x = to.x - 0.2 * Math.sin(yaw),
        z = to.z - 0.2 * Math.cos(yaw);
      const height = 1 + raidRunnerHeight(r, subtick);
      const dx = x - start.x,
        dy = height - start.y,
        dz = z - start.z;
      const span = Math.hypot(dx, dz);
      const cord = (cords[used] ??= cords[0]?.clone('Drizz grasp tendons') ?? createTendons(scene));
      const hand = (hands[used++] ??= createDrizzHand(scene, 'Drizz grasping hand'));
      const fade = Math.min(1, remaining);
      const width = (reducedMotion ? 0.7 : 0.55 + 0.6 * fraction) * Math.min(1, span);
      cord.position.copyFrom(start);
      cord.rotation.set(-Math.atan2(dy, span), Math.atan2(dx, dz), 0);
      cord.scaling.set(width, width, Math.hypot(span, dy));
      cord.visibility = fade;
      cord.setEnabled(true);
      // The flight renderer owns the last contact sample. Transfer the original hand on the next tick.
      if (view.endedProjectiles.some((shot) => shot.caster === caster.slot && shot.skill === 0))
        hand.hide();
      else hand.draw(caster.hero, x, z, yaw, height, fade);
      if (!reducedMotion)
        lights.draw(
          x,
          height,
          z,
          0.75 + 0.8 * fraction,
          fade * (0.42 + 0.5 * fraction),
          raidLightMaterial(scene, '#d9a7ff', 'halo'),
        );
    }
    for (let i = used; i < cords.length; i++) {
      cords[i]!.setEnabled(false);
      hands[i]!.hide();
    }
    lights.end();
  };
}
