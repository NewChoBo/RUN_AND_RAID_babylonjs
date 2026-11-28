import {
  Color3,
  Constants,
  MeshBuilder,
  ShaderMaterial,
  TransformNode,
  type Scene,
} from '@babylonjs/core';
import { RAID_LIGHTNING_ART } from '../../../content/raid/boss-lightning-art.ts';
import {
  RAID_COUNTERS,
  RAID_ELECTRIC_GRID,
  type RaidCounter,
} from '../../../game/raid/raid-boss.ts';
import { raidRoadTravel } from '../../../game/raid/runner-motion.ts';

const { straight, zigzag, pillar: pillarArt, brightness } = RAID_LIGHTNING_ART;
const straightColors = { glow: new Color3(...straight.glow), core: new Color3(...straight.core) };
const zigzagColors = { glow: new Color3(...zigzag.glow), core: new Color3(...zigzag.core) };

const electricShader = {
  vertexSource: `
    precision highp float;
    attribute vec3 position, normal;
    attribute vec2 uv;
    uniform mat4 worldViewProjection;
    varying vec2 coord;
    varying float upright;
    void main() {
      coord = uv;
      upright = 1.0 - abs(normal.y);
      gl_Position = worldViewProjection * vec4(position, 1.0);
    }`,
  fragmentSource: `
    precision highp float;
    varying vec2 coord;
    varying float upright;
    uniform float age, seed, strength, pillarWave, groundAspect, strike, bankEdges;
    uniform vec3 glowColor, coreColor;

    float hash(float x) { return fract(sin(x * 12.9898 + seed) * 4375.17); }
    // Piecewise linear segments keep the discharge angular even when it spans only a few pixels.
    float jag(float x, float frame) {
      float i = floor(x);
      return mix(hash(i + frame), hash(i + frame + 1.0), fract(x)) - 0.5;
    }
    bool hasOutsideEdge(float x) {
      return x < 0.0 ? mod(bankEdges, 2.0) > 0.5 : bankEdges >= 2.0;
    }
    vec3 pillarGround(vec2 p, float frame) {
      // A translucent fill and a bright outer edge cover exactly the collidable road.
      float edge = (1.0 - abs(p.y)) * groundAspect;
      if (hasOutsideEdge(p.x)) edge = min(edge, 1.0 - abs(p.x));
      float lip = exp(-9.0 * edge);
      float rim = exp(-35.0 * edge);
      float reach = abs(p.x);
      float bend = 4.0 * reach * (1.0 - reach);
      // Pin the ends at each cell centre and seam so currents meet across adjacent cells.
      float fork = bend * (0.31 + 0.32 * jag(p.x * 6.0, frame));
      float split = bend * (-0.21 + 0.20 * jag(p.x * 9.0, frame + 5.0));
      float spread = min(abs(p.y - fork), abs(p.y - split) * 1.6) * groundAspect;
      float taper = hasOutsideEdge(p.x) ? 1.0 - smoothstep(0.70, 1.0, reach) : 1.0;
      float current = exp(-18.0 * spread) * taper;
      vec2 road = vec2(p.x, p.y * groundAspect);
      float foot = exp(-7.5 * dot(road, road));
      float film = mix(0.30, 0.45, strike);
      vec3 color = glowColor * (film + 0.55 * lip + 0.64 * foot + current);
      return color + coreColor * (0.57 * rim + 0.64 * foot * foot
        + mix(0.18, 0.75, strike) * current * current);
    }
    void main() {
      vec2 p = coord * 2.0 - 1.0;
      float frame = 7.0 * floor(age / 3.0);
      float discharge = smoothstep(0.60, 0.92, strength);
      float d, fade, pool = 0.0;
      vec2 warningLight = vec2(0.78, 0.60);
      if (upright > 0.5) {
        float h = coord.y;
        float trunk = (0.32 * jag(h * 9.0, frame) + 0.09 * jag(h * 19.0, frame + 15.0))
          * min(h * 5.0, 1.0) * mix(0.42, 1.0, discharge);
        d = abs(p.x - trunk);
        if (discharge > 0.0) {
          float fork = abs(p.x - trunk - (0.63 - h) * 1.2 - 0.11 * jag(h * 18.0, frame + 3.0));
          if (h > 0.16 && h < 0.63) d = min(d, fork * 1.5);
          float spur = abs(p.x - trunk + (0.83 - h) * 1.05 + 0.08 * jag(h * 14.0, frame + 7.0));
          if (h > 0.45 && h < 0.83) d = min(d, spur * 1.7);
          // Only bridge to a neighbouring solid cell. The arc leaves the safe lane open.
          if (h < 0.40 && !hasOutsideEdge(p.x)) {
            float reach = abs(p.x);
            float bend = 4.0 * reach * (1.0 - reach);
            float arcHeight = mix(0.28, 0.17, reach) + bend * 0.12 * jag(p.x * 7.0, frame);
            d = min(d, 4.0 * abs(h - arcHeight));
          }
        }
        fade = 1.0 - smoothstep(0.78, 1.0, h);
      } else if (pillarWave > 0.5) {
        gl_FragColor = vec4(pillarGround(p, frame), min(1.0, strength + 0.23));
        return;
      } else {
        // Ground UVs span the rectangular damage cell. Measure the circle in road units.
        p.y *= groundAspect;
        float radius = length(p);
        pool = 0.75 * exp(-5.5 * radius * radius) + 0.28 * exp(-15.0 * abs(radius - 0.52));
        float arc = 0.52 * jag(p.x * 5.0, frame) + 0.16 * jag(p.x * 11.0, frame + 2.0);
        float fork = abs(p.y - arc - 0.56 * (p.x + 0.12) - 0.1 * jag(p.x * 13.0, frame + 8.0));
        d = min(abs(p.y - arc), p.x > -0.12 ? fork * 1.5 : 2.0);
        fade = 1.0 - smoothstep(0.64, 1.0, radius);
        warningLight = vec2(0.35, 0.23);
      }
      float glow = exp(-9.0 * d), core = exp(-42.0 * d);
      vec3 glowLight = glowColor * (pool + glow * mix(warningLight.x, 1.0, discharge));
      vec3 coreLight = coreColor * (0.28 * pool + core * mix(warningLight.y, 1.0, discharge));
      gl_FragColor = vec4((glowLight + coreLight) * fade, strength);
    }`,
};

function electricTile(scene: Scene, index: number) {
  const { width, depth } = RAID_ELECTRIC_GRID;
  const root = new TransformNode('wagon electric cell ' + index, scene);
  const material = new ShaderMaterial('wagon electricity ' + index, scene, electricShader, {
    attributes: ['position', 'normal', 'uv'],
    uniforms: [
      'worldViewProjection',
      'age',
      'seed',
      'strength',
      'pillarWave',
      'groundAspect',
      'bankEdges',
      'strike',
      'glowColor',
      'coreColor',
    ],
    needAlphaBlending: true,
  });
  material.setFloat('groundAspect', depth / width);
  material.backFaceCulling = false;
  material.disableDepthWrite = true;
  material.alphaMode = Constants.ALPHA_ADD;
  const floor = MeshBuilder.CreateGround(
    'wagon electric pool ' + index,
    { width, height: depth },
    scene,
  );
  floor.position.y = RAID_LIGHTNING_ART.groundOffsetMetres;
  const pillar = MeshBuilder.CreatePlane(
    'wagon electric pillar ' + index,
    { width, height: pillarArt.heightMetres },
    scene,
  );
  for (const mesh of [floor, pillar]) {
    mesh.parent = root;
    mesh.material = material;
    mesh.isPickable = false;
  }
  return { root, floor, pillar, material };
}

function firstPillarWarning(cells: RaidCounter['cells']) {
  let first: (typeof cells)[number] | undefined;
  for (const cell of cells) {
    if (cell.phase === 'impact') return undefined;
    if (!first || cell.ticks < first.ticks) first = cell;
  }
  return first?.row;
}

export function createRaidCounterVisual(scene: Scene) {
  const tiles: ReturnType<typeof electricTile>[] = [];
  const rowColumns = new Map<number, number>();
  return (
    counter: RaidCounter | null,
    subtick: number,
    roadSubtick = subtick,
    reducedMotion = false,
  ) => {
    if (!counter) {
      for (const tile of tiles) tile.root.setEnabled(false);
      return;
    }
    const timing = RAID_COUNTERS[counter.kind];
    const palette = counter.zigzag ? zigzagColors : straightColors;
    const pillar = counter.kind === 'pillar';
    const warningRow = pillar ? firstPillarWarning(counter.cells) : undefined;
    rowColumns.clear();
    if (pillar) {
      for (const cell of counter.cells) {
        if (cell.phase === 'impact' || cell.row === warningRow)
          rowColumns.set(cell.row, (rowColumns.get(cell.row) ?? 0) | (1 << cell.column));
      }
    }
    let count = 0;
    for (const cell of counter.cells) {
      const strike = cell.phase === 'impact';
      if (pillar && !strike && cell.row !== warningRow) continue;
      const i = count++;
      const tile = (tiles[i] ??= electricTile(scene, i));
      tile.root.setEnabled(true);
      tile.root.position.set(cell.x, 0, cell.z - raidRoadTravel(roadSubtick));
      const elapsed = (strike ? timing.active : timing.windup) - cell.ticks + subtick;
      tile.pillar.setEnabled(pillar);
      if (pillar) {
        const columns = rowColumns.get(cell.row)!;
        const column = 1 << cell.column;
        const leftEdge = (columns & (column >> 1)) === 0;
        const rightEdge = (columns & (column << 1)) === 0;
        tile.material.setFloat('bankEdges', Number(leftEdge) + 2 * Number(rightEdge));
        const heightScale = strike
          ? 1
          : pillarArt.warningHeightScale +
            pillarArt.warningHeightGrowth * (elapsed / timing.windup);
        tile.pillar.scaling.set(strike ? 1 : pillarArt.warningWidthScale, heightScale, 1);
        tile.pillar.position.y = tile.floor.position.y + (pillarArt.heightMetres * heightScale) / 2;
      }
      // The discharge fades on the same hazardous cell.
      const strength = strike
        ? brightness.afterglow +
          brightness.impactGain * Math.min(1, (cell.ticks - subtick) / brightness.fadeTicks)
        : brightness.warningBase + brightness.warningGain * Math.min(1, elapsed / timing.windup);
      tile.material.setColor3('glowColor', palette.glow);
      tile.material.setColor3('coreColor', palette.core);
      tile.material.setFloat('pillarWave', pillar ? 1 : 0);
      tile.material.setFloat('strike', strike ? 1 : 0);
      tile.material.setFloat('strength', strength);
      tile.material.setFloat(
        'age',
        pillar && reducedMotion ? 0 : elapsed + (strike ? timing.windup : 0),
      );
      tile.material.setFloat('seed', cell.row * 5 + cell.column * 13);
    }
    for (let i = count; i < tiles.length; i++) tiles[i]!.root.setEnabled(false);
  };
}
