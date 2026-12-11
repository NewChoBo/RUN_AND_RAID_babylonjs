import {
  Color3,
  Constants,
  Matrix,
  Mesh,
  MeshBuilder,
  ShaderLanguage,
  ShaderMaterial,
  TransformNode,
  VertexData,
  type Scene,
} from '@babylonjs/core';
import { RAID_LIGHTNING_ART } from '#content/raid/arena/boss-lightning-art.ts';
import {
  RAID_COUNTERS,
  RAID_ELECTRIC_GRID,
  type RaidCounter,
  type RaidCounterCell,
} from '#game/raid/arena/raid-boss.ts';
import { raidRoadTravel } from '#game/raid/movement/runner-motion.ts';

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
    uniform float age, seed, strength, groundAspect, strike, bankEdges, groundMode, outline;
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
      bool laneTell = groundMode > 1.5;
      if (abs(cornerSide) > 0.5) {
        // A short upright spark at each exposed corner marks depth without painting the road.
        if (laneTell || !hasOutsideEdge(cornerSide)) discard;
        float h = coord.y;
        float tip = cornerSide * (0.92 - 1.35 * h + 0.35 * jag(h * 5.0, frame));
        d = abs(p.x - tip) * 0.27;
        fade = mix(0.34, 0.55, strike) * (1.0 - smoothstep(0.4, 1.0, h));
      } else if (upright > 0.5) {
        // Reference columns have a nearly straight white spine, frayed halo and a tiny contact spark.
        float h = coord.y;
        if (laneTell) {
          float x = abs(p.x - 0.025 * jag(6.0 * h, frame));
          float stem = 1.0 - smoothstep(0.045, ${pillarArt.laneWarningWidth}, x);
          float fadeUp = 1.0 - smoothstep(0.55, 1.0, h);
          gl_FragColor = vec4(mix(glowColor, coreColor, 0.45) * stem * fadeUp, 0.30 + 0.16 * strength);
          return;
        }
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
        gl_FragColor = vec4(color, (strength + 0.16 * (1.0 - strike)) * mix(1.0, 0.55, outline));
        return;
      } else {
        if (outline > 0.5 && !laneTell) {
          // Bright contacts precede the columns. Small outer corners show the ends of each bank.
          float line;
          if (groundMode > 0.5) {
            vec2 edge = abs(p);
            float endLine = (1.0 - smoothstep(0.025, 0.09, abs(edge.y - 0.93)))
              * smoothstep(0.65, 0.88, edge.x);
            float sideLine = (1.0 - smoothstep(0.025, 0.09, abs(edge.x - 0.94)))
              * smoothstep(0.65, 0.88, edge.y);
            line = hasOutsideEdge(p.x) ? 0.62 * max(endLine, sideLine) : 0.0;
          } else {
            float rim = abs(length(vec2(p.x, p.y * groundAspect)) - 0.78);
            line = 1.0 - smoothstep(0.025, 0.11, rim);
          }
          float foot = exp(-20.0 * dot(p, p));
          gl_FragColor = vec4(mix(glowColor, coreColor, 0.76) * (line + 0.74 * foot), 0.84);
          return;
        }
        // Ground UVs span the rectangular damage cell. Measure the circle in road units.
        p.y *= groundAspect;
        float radius = length(p);
        if (groundMode < 0.0) discard;
        if (laneTell) {
          // Pale ovals precede the tall flashes in the two longitudinal files at 2:51.
          float spot = 1.0 - smoothstep(0.20, 0.69, radius);
          float ripple = 0.28 * exp(-21.0 * abs(radius - 0.74));
          vec3 light = mix(coreColor, vec3(1.0), 0.58) * 1.34 * spot
            + mix(glowColor, coreColor, 0.25) * (ripple + 0.34 * exp(-3.9 * radius * radius));
          gl_FragColor = vec4(light, 0.68 + 0.30 * strength);
          return;
        }
        if (groundMode > 0.5) {
          // Footprints in the Kaiken footage stay separate, even down the length of the road.
          float spot = exp(-19.0 * radius * radius);
          float edge = exp(-22.0 * abs(radius - 0.46));
          float feather = 1.0 - smoothstep(0.51, 0.75, radius);
          vec3 light = coreColor * spot + glowColor * (0.48 * spot + 0.25 * edge);
          gl_FragColor = vec4(light * feather, strength + 0.20 * (1.0 - strike));
          return;
        }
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

/** A number as a float literal in a WGSL shader. */
const wgslFloat = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value));

/** The same electricity in WGSL, so WebGPU draws it without loading a GLSL translator. */
const electricShaderWgsl = {
  vertexSource: `
    attribute position : vec3<f32>;
    attribute normal : vec3<f32>;
    attribute uv : vec2<f32>;
    uniform worldViewProjection : mat4x4<f32>;
    varying coord : vec2<f32>;
    varying upright : f32;
    varying cornerSide : f32;

    @vertex
    fn main(input : VertexInputs) -> FragmentInputs {
      let up = 1.0 - abs(vertexInputs.normal.y);
      vertexOutputs.coord = vertexInputs.uv;
      vertexOutputs.upright = up;
      vertexOutputs.cornerSide = select(
        0.0,
        sign(vertexInputs.position.x),
        up > 0.5 && abs(vertexInputs.position.z) > 0.01,
      );
      vertexOutputs.position = uniforms.worldViewProjection * vec4<f32>(vertexInputs.position, 1.0);
    }`,
  fragmentSource: `
    varying coord : vec2<f32>;
    varying upright : f32;
    varying cornerSide : f32;
    uniform age : f32;
    uniform seed : f32;
    uniform strength : f32;
    uniform groundAspect : f32;
    uniform strike : f32;
    uniform bankEdges : f32;
    uniform groundMode : f32;
    uniform outline : f32;
    uniform glowColor : vec3<f32>;
    uniform coreColor : vec3<f32>;

    fn hash(x : f32) -> f32 { return fract(sin(x * 12.9898 + uniforms.seed) * 4375.17); }
    fn jag(x : f32, frame : f32) -> f32 {
      let i = floor(x);
      return mix(hash(i + frame), hash(i + frame + 1.0), fract(x)) - 0.5;
    }
    fn hasOutsideEdge(x : f32) -> bool {
      if (x < 0.0) { return uniforms.bankEdges % 2.0 > 0.5; }
      return uniforms.bankEdges >= 2.0;
    }

    @fragment
    fn main(input : FragmentInputs) -> FragmentOutputs {
      let coord = fragmentInputs.coord;
      let upright = fragmentInputs.upright;
      let cornerSide = fragmentInputs.cornerSide;
      let strength = uniforms.strength;
      let strike = uniforms.strike;
      let groundMode = uniforms.groundMode;
      let groundAspect = uniforms.groundAspect;
      let outline = uniforms.outline;
      let glowColor = uniforms.glowColor;
      let coreColor = uniforms.coreColor;
      var p = coord * 2.0 - 1.0;
      let frame = 7.0 * floor(uniforms.age / 3.0);
      let discharge = smoothstep(0.60, 0.92, strength);
      var d = 0.0;
      var fade = 0.0;
      var pool = 0.0;
      var warningLight = vec2<f32>(0.78, 0.60);
      let laneTell = groundMode > 1.5;
      // A shape that lights itself sets its colour and skips the shared discharge below.
      var color = vec4<f32>(0.0);
      var lit = false;
      if (abs(cornerSide) > 0.5) {
        if (laneTell || !hasOutsideEdge(cornerSide)) { discard; }
        let h = coord.y;
        let tip = cornerSide * (0.92 - 1.35 * h + 0.35 * jag(h * 5.0, frame));
        d = abs(p.x - tip) * 0.27;
        fade = mix(0.34, 0.55, strike) * (1.0 - smoothstep(0.4, 1.0, h));
      } else if (upright > 0.5) {
        let h = coord.y;
        if (laneTell) {
          let x = abs(p.x - 0.025 * jag(6.0 * h, frame));
          let stem = 1.0 - smoothstep(0.045, ${wgslFloat(pillarArt.laneWarningWidth)}, x);
          let fadeUp = 1.0 - smoothstep(0.55, 1.0, h);
          color = vec4<f32>(mix(glowColor, coreColor, 0.45) * stem * fadeUp, 0.30 + 0.16 * strength);
        } else {
          let x = p.x / mix(${wgslFloat(pillarArt.warningWidthScale)}, 1.0, strike);
          let trunk = (0.14 * jag(h * 7.0, frame) + 0.07 * jag(h * 19.0, frame + 15.0))
            * smoothstep(0.0, 0.15, h);
          let distanceToSpine = abs(x - trunk);
          let spine = exp(-30.0 * distanceToSpine);
          let halo = exp(-4.3 * distanceToSpine) * (1.0 - smoothstep(0.65, 1.0, abs(p.x)));
          let fringe = 0.15 + 0.18 * jag(13.0 * h, frame + 7.0);
          let fringe2 = -0.21 + 0.13 * jag(19.0 * h, frame + 9.0);
          let filament = exp(-39.0 * abs(x - trunk - fringe))
            + 0.68 * exp(-38.0 * abs(x - trunk - fringe2));
          let blue = step(0.5, glowColor.b - glowColor.r);
          let corona = mix(1.45 * glowColor, vec3<f32>(0.08, 0.38, 2.10), blue);
          let strand = mix(glowColor, vec3<f32>(0.64, 0.25, 1.0), blue);
          let beam = corona * halo + 0.54 * strand * filament
            + coreColor * (1.27 * spine + 0.14 * halo);
          let foot = exp(-5.6 * abs(p.x) - 195.0 * abs(h - 0.013));
          let light = beam * (1.0 - smoothstep(0.83, 1.0, h)) + (glowColor + coreColor) * foot;
          color = vec4<f32>(light, (strength + 0.16 * (1.0 - strike)) * mix(1.0, 0.55, outline));
        }
        lit = true;
      } else if (outline > 0.5 && !laneTell) {
        var line = 0.0;
        if (groundMode > 0.5) {
          let edge = abs(p);
          let endLine = (1.0 - smoothstep(0.025, 0.09, abs(edge.y - 0.93)))
            * smoothstep(0.65, 0.88, edge.x);
          let sideLine = (1.0 - smoothstep(0.025, 0.09, abs(edge.x - 0.94)))
            * smoothstep(0.65, 0.88, edge.y);
          line = select(0.0, 0.62 * max(endLine, sideLine), hasOutsideEdge(p.x));
        } else {
          let rim = abs(length(vec2<f32>(p.x, p.y * groundAspect)) - 0.78);
          line = 1.0 - smoothstep(0.025, 0.11, rim);
        }
        let foot = exp(-20.0 * dot(p, p));
        color = vec4<f32>(mix(glowColor, coreColor, 0.76) * (line + 0.74 * foot), 0.84);
        lit = true;
      } else {
        p.y = p.y * groundAspect;
        let radius = length(p);
        if (groundMode < 0.0) { discard; }
        if (laneTell) {
          let spot = 1.0 - smoothstep(0.20, 0.69, radius);
          let ripple = 0.28 * exp(-21.0 * abs(radius - 0.74));
          let light = mix(coreColor, vec3<f32>(1.0), 0.58) * 1.34 * spot
            + mix(glowColor, coreColor, 0.25) * (ripple + 0.34 * exp(-3.9 * radius * radius));
          color = vec4<f32>(light, 0.68 + 0.30 * strength);
          lit = true;
        } else if (groundMode > 0.5) {
          let spot = exp(-19.0 * radius * radius);
          let edge = exp(-22.0 * abs(radius - 0.46));
          let feather = 1.0 - smoothstep(0.51, 0.75, radius);
          let light = coreColor * spot + glowColor * (0.48 * spot + 0.25 * edge);
          color = vec4<f32>(light * feather, strength + 0.20 * (1.0 - strike));
          lit = true;
        } else {
          pool = 0.75 * exp(-5.5 * radius * radius) + 0.28 * exp(-15.0 * abs(radius - 0.52));
          let arc = 0.52 * jag(p.x * 5.0, frame) + 0.16 * jag(p.x * 11.0, frame + 2.0);
          let fork = abs(p.y - arc - 0.56 * (p.x + 0.12) - 0.1 * jag(p.x * 13.0, frame + 8.0));
          d = min(abs(p.y - arc), select(2.0, fork * 1.5, p.x > -0.12));
          fade = 1.0 - smoothstep(0.64, 1.0, radius);
          warningLight = vec2<f32>(0.35, 0.23);
        }
      }
      if (!lit) {
        let glow = exp(-9.0 * d);
        let core = exp(-42.0 * d);
        let glowLight = glowColor * (pool + glow * mix(warningLight.x, 1.0, discharge));
        let coreLight = coreColor * (0.28 * pool + core * mix(warningLight.y, 1.0, discharge));
        let alpha = select(strength, strength + 0.16, upright > 0.5 && strike < 0.5);
        color = vec4<f32>((glowLight + coreLight) * fade, alpha);
      }
      fragmentOutputs.color = color;
    }`,
};

function pillarMesh(scene: Scene, index: number) {
  const { width, depth } = RAID_ELECTRIC_GRID;
  const height = pillarArt.heightMetres;
  const data = VertexData.CreatePlane({ width, height });
  // The stem, its little ground contact and all four outer sparks share one draw call.
  const contact = VertexData.CreateGround({ width, height: depth, subdivisions: 1 });
  contact.transform(Matrix.Translation(0, -height / 2, 0));
  data.merge(contact);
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
  const wgsl = scene.getEngine().isWebGPU;
  const shader = wgsl ? electricShaderWgsl : electricShader;
  const material = new ShaderMaterial('wagon electricity ' + index, scene, shader, {
    shaderLanguage: wgsl ? ShaderLanguage.WGSL : ShaderLanguage.GLSL,
    attributes: ['position', 'normal', 'uv'],
    uniforms: [
      'worldViewProjection',
      'age',
      'seed',
      'strength',
      'groundAspect',
      'groundMode',
      'bankEdges',
      'strike',
      'outline',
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

function nextWarning(cells: RaidCounter['cells'], legacy: boolean) {
  let deadline = Infinity;
  for (const cell of cells) {
    if (cell.phase === 'warning') deadline = Math.min(deadline, cell.ticks);
    else if (legacy) return Infinity;
  }
  return deadline;
}

export function createRaidCounterVisual(scene: Scene) {
  const tiles: ReturnType<typeof electricTile>[] = [];
  const impactColumns = new Map<number, number>();
  const warningColumns = new Map<number, number>();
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
    const windupTicks = counter.windupTicks ?? timing.windup;
    const activeTicks = counter.activeTicks ?? timing.active;
    const green = counter.green ?? counter.zigzag;
    const pillar = counter.kind === 'pillar';
    const groundMode = pillar ? (counter.pattern ? 1 : -1) : 0;
    const warningDeadline =
      pillar && !counter.advancing ? nextWarning(counter.cells, !counter.pattern) : Infinity;
    const showWarning = (cell: RaidCounterCell) =>
      counter.advancing ? cell.launchWarning : !pillar || cell.ticks === warningDeadline;
    impactColumns.clear();
    warningColumns.clear();
    if (pillar) {
      for (const cell of counter.cells) {
        const columns = cell.phase === 'impact' ? impactColumns : warningColumns;
        if (cell.phase === 'impact' || showWarning(cell))
          columns.set(cell.row, (columns.get(cell.row) ?? 0) | (1 << cell.column));
      }
    }
    let count = 0;
    for (const cell of counter.cells) {
      const strike = cell.phase === 'impact';
      const column = 1 << cell.column;
      const impacts = impactColumns.get(cell.row) ?? 0;
      // An advancing wave shows its launch only. An overlapping live strike takes priority.
      if (!strike && (!showWarning(cell) || (impacts & column) !== 0)) continue;
      const i = count++;
      const tile = (tiles[i] ??= electricTile(scene, i));
      tile.root.setEnabled(true);
      tile.root.position.set(cell.x, 0, cell.z - raidRoadTravel(roadSubtick));
      const elapsed = (strike ? activeTicks : windupTicks) - cell.ticks + subtick;
      tile.floor.setEnabled(!pillar);
      tile.pillar.setEnabled(pillar);
      const laneTell = counter.pattern === 'longitudinal' && !strike;
      tile.material.setFloat('groundMode', laneTell ? 2 : groundMode);
      if (pillar) {
        const columns = strike ? impacts : (warningColumns.get(cell.row) ?? 0) & ~impacts;
        const leftEdge = (columns & (column >> 1)) === 0;
        const rightEdge = (columns & (column << 1)) === 0;
        tile.material.setFloat('bankEdges', Number(leftEdge) + 2 * Number(rightEdge));
        const heightScale = strike
          ? 1
          : pillarArt.warningHeightScale + pillarArt.warningHeightGrowth * (elapsed / windupTicks);
        tile.pillar.scaling.y = heightScale;
        tile.pillar.position.y = tile.floor.position.y + (pillarArt.heightMetres * heightScale) / 2;
      }
      // Each flash fades on the same road cell where it struck.
      const strength = strike
        ? brightness.afterglow +
          brightness.impactGain * Math.min(1, (cell.ticks - subtick) / brightness.fadeTicks)
        : brightness.warningBase + brightness.warningGain * Math.min(1, elapsed / windupTicks);
      const palette = (cell.green ?? green) ? zigzagColors : straightColors;
      tile.material.setColor3('glowColor', palette.glow);
      tile.material.setColor3('coreColor', palette.core);
      tile.material.setFloat('strike', strike ? 1 : 0);
      tile.material.setFloat('outline', counter.outlinedWarnings && !strike ? 1 : 0);
      tile.material.setFloat('strength', strength);
      tile.material.setFloat(
        'age',
        pillar && reducedMotion ? 0 : elapsed + (strike ? windupTicks : 0),
      );
      tile.material.setFloat('seed', cell.row * 5 + cell.column * 13);
    }
    for (let i = count; i < tiles.length; i++) tiles[i]!.root.setEnabled(false);
  };
}
