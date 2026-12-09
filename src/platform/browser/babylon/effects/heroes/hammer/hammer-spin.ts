import {
  Color3,
  Constants,
  Mesh,
  StandardMaterial,
  VertexBuffer,
  VertexData,
  type Scene,
  type Vector3,
} from '@babylonjs/core';
import type { CombatantView } from '#game/combat/combat-state.ts';
import { brushMaskTexture } from '../../brush-mask.ts';

// In the 2:29–2:31 LawSon sequence a broad ivory sweep leads two finer translucent gold bands.
const bands = [
  { radius: 1, height: 0, width: 0.56, rise: 0.44, lag: 0, opacity: 1 },
  { radius: 0.75, height: -0.58, width: 0.28, rise: 0.21, lag: 0.36, opacity: 0.8 },
  { radius: 0.58, height: -0.86, width: 0.2, rise: 0.12, lag: 0.68, opacity: 0.6 },
] as const;
const trailTicks = 6;
const sweepLimit = 1.8 * Math.PI;
const rows = 30;
const columns = 3;

/** The equipped weapon supplies both the starting angle and the direction of the swept arcs. */
export function createHammerSpinTrail(scene: Scene, roughness: number) {
  const mesh = new Mesh('hammer whirlwind bands', scene);
  const material = new StandardMaterial('hammer whirlwind ivory and gold', scene);
  material.disableLighting = material.disableDepthWrite = true;
  material.alphaMode = Constants.ALPHA_ADD;
  material.backFaceCulling = false;
  material.emissiveColor = Color3.White();
  // Each band is a dry stroke: the mask is pinned to the angle it was laid at, so its streaks
  // and gaps stay in place while the hammer passes over them.
  material.opacityTexture = brushMaskTexture(scene, roughness);
  mesh.isPickable = false;
  mesh.hasVertexAlpha = true;
  mesh.material = material;
  mesh.setEnabled(false);
  const vertices = bands.length * rows * columns;
  const positions = new Float32Array(vertices * 3);
  const colors = new Float32Array(vertices * 4);
  const uvs = new Float32Array(vertices * 2);
  const indices: number[] = [];
  const tints = [
    [1, 0.67, 0.22],
    [1, 0.97, 0.78],
    [1, 0.88, 0.46],
  ];
  for (let band = 0; band < bands.length; band++) {
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const v = (band * rows + row) * columns + col;
        colors.set(tints[col]!, v * 4);
        if (row && col) indices.push(v - columns - 1, v - columns, v, v - columns - 1, v, v - 1);
      }
    }
  }
  const data = new VertexData();
  data.indices = indices;
  data.positions = positions;
  data.colors = colors;
  data.uvs = uvs;
  data.applyToMesh(mesh, true);

  // Store caster-relative positions so moving the combatant doesn't stretch the rings down the road.
  const history = Array.from({ length: trailTicks * 2 + 2 }, () => ({
    at: 0,
    angle: 0,
    radius: 0,
    height: 0,
  }));
  let count = 0;
  let lastSpin: CombatantView['spin'] | undefined;
  function hide() {
    count = 0;
    lastSpin = undefined;
    mesh.setEnabled(false);
  }
  return {
    hide,
    dispose() {
      // The brush mask belongs to the scene; other trails still use it.
      material.opacityTexture = null;
      mesh.dispose(false, true);
    },
    draw(spin: NonNullable<CombatantView['spin']>, now: number, origin: Vector3, tip: Vector3) {
      const previous = history[0]!;
      const dt = now - previous.at;
      if (spin !== lastSpin || dt < 0 || dt >= trailTicks) hide();
      if (count && !dt) return;
      lastSpin = spin;
      const dx = tip.x - origin.x,
        dz = tip.z - origin.z;
      const heading = Math.atan2(dx, dz);
      const delta = heading - previous.angle;
      const angle = count ? previous.angle + Math.atan2(Math.sin(delta), Math.cos(delta)) : heading;
      if (count <= 1 || previous.at - history[1]!.at >= 0.5 - 1e-6) {
        history.unshift(history.pop()!);
        count = Math.min(count + 1, history.length);
      }
      const head = history[0]!;
      head.at = now;
      head.angle = angle;
      head.radius = Math.hypot(dx, dz);
      head.height = tip.y - origin.y;
      if (count < 2) return;
      mesh.position.copyFrom(origin);
      const duration = Math.min(trailTicks, now - history[count - 1]!.at);
      let k = 0;
      let visible = false;
      for (let row = 0; row < rows; row++) {
        const age = (duration * row) / (rows - 1);
        while (k < count - 2 && now - history[k + 1]!.at < age) k++;
        const a = history[k]!,
          b = history[k + 1]!;
        const t = (age - (now - a.at)) / (a.at - b.at);
        const pastAngle = a.angle + (b.angle - a.angle) * t;
        const swept = head.angle - pastAngle;
        const sweep = Math.abs(swept);
        const strength = Math.min(1, Math.abs(a.angle - b.angle) / (a.at - b.at) / 0.5);
        const tail = Math.min(1, (duration - age) / 0.6);
        const fade =
          (1 - (0.52 * age) / trailTicks) *
          Math.min(1, Math.max(0, (sweepLimit - sweep) / 0.6)) *
          strength *
          tail;
        for (let bandIndex = 0; bandIndex < bands.length; bandIndex++) {
          const band = bands[bandIndex]!;
          const phase = pastAngle + Math.sign(swept) * Math.min(band.lag, sweep);
          const radius = (a.radius + (b.radius - a.radius) * t) * band.radius;
          const weaponY = a.height + (b.height - a.height) * t;
          const height = bandIndex ? Math.max(0.15, weaponY + band.height) : weaponY;
          const taper = Math.min(1, sweep * 2.4 + 0.12) * (1 - (0.42 * age) / duration);
          const width = band.width * taper;
          for (let col = 0; col < columns; col++) {
            const v = (bandIndex * rows + row) * columns + col;
            const across = col / (columns - 1);
            const r = radius - width * (1 - across);
            positions[3 * v] = Math.sin(phase) * r;
            positions[3 * v + 1] = height + (across - 1) * band.rise * taper;
            positions[3 * v + 2] = Math.cos(phase) * r;
            // One and a half turns of the mask per turn, shifted per band so they do not line up.
            uvs[2 * v] = (1.5 * phase) / (2 * Math.PI) + 0.37 * bandIndex;
            uvs[2 * v + 1] = across;
            colors[4 * v + 3] = fade * band.opacity * (col === 0 ? 0.24 : col === 1 ? 1 : 0.79);
          }
        }
        visible ||= sweep > 0.08 && fade > 0.025;
      }
      mesh.setEnabled(visible);
      if (!visible) return;
      mesh.updateVerticesData(VertexBuffer.PositionKind, positions, true);
      mesh.updateVerticesData(VertexBuffer.ColorKind, colors);
      mesh.updateVerticesData(VertexBuffer.UVKind, uvs);
    },
  };
}
