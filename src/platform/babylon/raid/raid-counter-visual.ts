import {
  Color3,
  Constants,
  Matrix,
  Mesh,
  MeshBuilder,
  ShaderMaterial,
  TransformNode,
  VertexData,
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
    varying float upright, cornerSide;
    void main() {
      coord = uv;
      upright = 1.0 - abs(normal.y);
      cornerSide = upright > 0.5 && abs(position.z) > 0.01 ? sign(position.x) : 0.0;
      gl_Position = worldViewProjection * vec4(position, 1.0);
    }`,
  fragmentSource: `
    precision highp float;
    varying vec2 coord;
    varying float upright, cornerSide;
    uniform float age, seed, strength, groundAspect, strike, bankEdges;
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
    void main() {
      vec2 p = coord * 2.0 - 1.0;
      float frame = 7.0 * floor(age / 3.0);
      float discharge = smoothstep(0.60, 0.92, strength);
      float d, fade, pool = 0.0;
      vec2 warningLight = vec2(0.78, 0.60);
      if (abs(cornerSide) > 0.5) {
        // A short upright spark at each exposed corner marks depth without painting the road.
        if (!hasOutsideEdge(cornerSide)) discard;
        float h = coord.y;
        float tip = cornerSide * (0.92 - 1.35 * h + 0.35 * jag(h * 5.0, frame));
        d = abs(p.x - tip) * 0.27;
        fade = mix(0.34, 0.55, strike) * (1.0 - smoothstep(0.4, 1.0, h));
      } else if (upright > 0.5) {
        // Reference columns have a nearly straight white spine, frayed halo and a tiny contact spark.
        float h = coord.y;
        float x = p.x / mix(${pillarArt.warningWidthScale}, 1.0, strike);
        float trunk = (0.14 * jag(h * 7.0, frame) + 0.07 * jag(h * 19.0, frame + 15.0))
          * smoothstep(0.0, 0.15, h);
        float distanceToSpine = abs(x - trunk);
        float spine = exp(-30.0 * distanceToSpine);
        float halo = exp(-4.3 * distanceToSpine) * (1.0 - smoothstep(0.65, 1.0, abs(p.x)));
        float fringe = 0.15 + 0.18 * jag(13.0 * h, frame + 7.0);
        float fringe2 = -0.21 + 0.13 * jag(19.0 * h, frame + 9.0);
        float filament = exp(-39.0 * abs(x - trunk - fringe)) + 0.68 * exp(-38.0 * abs(x - trunk - fringe2));
        // A blue column also has a violet fringe; zigzag keeps its yellow-green glow.
        float blue = step(0.5, glowColor.b - glowColor.r);
        vec3 corona = mix(1.45 * glowColor, vec3(0.08, 0.38, 2.10), blue);
        vec3 strand = mix(glowColor, vec3(0.64, 0.25, 1.0), blue);
        vec3 beam = corona * halo + 0.54 * strand * filament + coreColor * (1.27 * spine + 0.14 * halo);
        float foot = exp(-5.6 * abs(p.x) - 195.0 * abs(h - 0.013));
        vec3 color = beam * (1.0 - smoothstep(0.83, 1.0, h)) + (glowColor + coreColor) * foot;
        gl_FragColor = vec4(color, strength + 0.16 * (1.0 - strike));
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
      float alpha = upright > 0.5 && strike < 0.5 ? strength + 0.16 : strength;
      gl_FragColor = vec4((glowLight + coreLight) * fade, alpha);
    }`,
};

function pillarMesh(scene: Scene, index: number) {
  const { width, depth } = RAID_ELECTRIC_GRID;
  const height = pillarArt.heightMetres;
  const data = VertexData.CreatePlane({ width, height });
  const sparkWidth = width * 0.16;
  const sparkHeight = 0.68;
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const spark = VertexData.CreatePlane({ width: sparkWidth, height: sparkHeight });
      spark.transform(
        Matrix.Translation(
          (side * (width - sparkWidth)) / 2,
          (sparkHeight - height) / 2 + 0.14,
          (end * depth) / 2,
        ),
      );
      data.merge(spark);
    }
  }
  const pillar = new Mesh('wagon electric pillar ' + index, scene);
  data.applyToMesh(pillar);
  return pillar;
}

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
  const pillar = pillarMesh(scene, index);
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
      tile.floor.setEnabled(!pillar);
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
        tile.pillar.scaling.y = heightScale;
        tile.pillar.position.y = tile.floor.position.y + (pillarArt.heightMetres * heightScale) / 2;
      }
      // The discharge fades on the same hazardous cell.
      const strength = strike
        ? brightness.afterglow +
          brightness.impactGain * Math.min(1, (cell.ticks - subtick) / brightness.fadeTicks)
        : brightness.warningBase + brightness.warningGain * Math.min(1, elapsed / timing.windup);
      tile.material.setColor3('glowColor', palette.glow);
      tile.material.setColor3('coreColor', palette.core);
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
