import { ENGINE_CONTRACT_VERSION, type Capabilities, type WarmSpec } from '../contract/driver.ts';
import type {
  BarDraw,
  Draw,
  Frame,
  Ink,
  NodeFrame,
  Shape,
  ShapeSurface,
  TrailDraw,
} from '../contract/frame.ts';
import type { JsonValue } from '../contract/json.ts';
import {
  graphicsApis,
  graphicsFeatures,
  type GraphicsStrength,
  type MetalMode,
  type RenderOptions,
  type ShadowMode,
} from '../contract/options.ts';
import type { AssetReport, ModelReport } from '../contract/report.ts';
import type {
  InstancesSpec,
  ModelSpec,
  Rgb,
  StageSpec,
  StaticSpec,
  TextureSpec,
} from '../contract/stage.ts';
import type { Wire } from '../contract/wire.ts';
import type { LightPattern } from '../fx.ts';

const inkOut = ({ color, opacity, pattern, roughness, blend, texture }: Ink): Wire<'Ink'> => ({
  color,
  opacity,
  pattern: pattern ?? '',
  roughness: roughness ?? -1,
  add: blend === 'add',
  texture: texture ?? '',
});

const inkIn = ({ color, opacity, pattern, roughness, add, texture }: Wire<'Ink'>): Ink => ({
  color,
  opacity,
  ...(pattern && { pattern: pattern as LightPattern }),
  ...(roughness >= 0 && { roughness }),
  ...(add && { blend: 'add' as const }),
  ...(texture && { texture }),
});

function nodeOut(node: NodeFrame): Wire<'Node'> {
  return {
    id: node.id,
    model: node.model,
    visible: node.visible,
    position: node.position,
    yaw: node.yaw,
    pitch: node.pitch ?? 0,
    roll: node.roll ?? 0,
    scale: node.scale ?? 1,
    posed: !!node.pose,
    pose: (node.pose ?? []).map((layer) => ({ ...layer, mask: layer.mask ?? '' })),
    tint: node.tint ?? '',
    opacity: node.opacity ?? 1,
    flashColor: node.flash?.color ?? '',
    flashAmount: node.flash?.amount ?? 0,
    textureOffset: node.textureOffset ?? { u: 0, v: 0 },
    aims: [...(node.aims ?? [])],
  };
}

const nowhere = { x: 0, y: 0, z: 0 };

function trailOut({ rows, head, ramp, ...look }: TrailDraw): Wire<'Trail'> {
  return {
    rows,
    headNode: head?.socket.node ?? -1,
    headBone: head?.socket.bone ?? '',
    headInner: head?.inner ?? nowhere,
    headOuter: head?.outer ?? nowhere,
    headAlpha: head?.alpha ?? 0,
    headAlong: head?.along ?? 0,
    innerColor: look.innerColor,
    outerColor: look.outerColor,
    innerOpacity: look.innerOpacity,
    outerOpacity: look.outerOpacity,
    roughness: look.roughness,
    rampKey: ramp?.key ?? '',
    rampWidth: ramp?.width ?? 0,
    ramp: ramp ? Array.from(ramp.rgba) : [],
  };
}

function trailIn(wire: Wire<'Trail'>): TrailDraw {
  const { rows, headNode, headBone, headInner, headOuter, headAlpha, headAlong } = wire;
  return {
    kind: 'trail',
    rows,
    ...(headBone && {
      head: {
        socket: { node: headNode, bone: headBone },
        inner: headInner,
        outer: headOuter,
        alpha: headAlpha,
        along: headAlong,
      },
    }),
    innerColor: wire.innerColor,
    outerColor: wire.outerColor,
    innerOpacity: wire.innerOpacity,
    outerOpacity: wire.outerOpacity,
    roughness: wire.roughness,
    ...(wire.rampKey && { ramp: { key: wire.rampKey, width: wire.rampWidth, rgba: wire.ramp } }),
  };
}

function nodeIn(node: Wire<'Node'>): NodeFrame {
  return {
    id: node.id,
    model: node.model,
    visible: node.visible,
    position: node.position,
    yaw: node.yaw,
    ...(node.pitch && { pitch: node.pitch }),
    ...(node.roll && { roll: node.roll }),
    ...(node.scale !== 1 && { scale: node.scale }),
    ...(node.posed && {
      pose: node.pose.map(({ mask, ...layer }) => ({ ...layer, ...(mask && { mask }) })),
    }),
    ...(node.tint && { tint: node.tint }),
    ...(node.opacity !== 1 && { opacity: node.opacity }),
    ...(node.flashAmount && { flash: { color: node.flashColor, amount: node.flashAmount } }),
    ...((node.textureOffset.u || node.textureOffset.v) && { textureOffset: node.textureOffset }),
    ...(node.aims.length && { aims: node.aims }),
  };
}

/**
 * Flatten a frame for a bridge. `bones` are the bones whose pose the sender wants back in a
 * `Poses` message once the frame is drawn (`runtime/bone-poses.ts`).
 */
export function encodeFrame(frame: Frame, bones: readonly Wire<'BoneRef'>[] = []): Wire<'Frame'> {
  const wire = {
    camera: frame.camera,
    nodes: frame.nodes.map(nodeOut),
    rings: [] as Wire<'Ring'>[],
    discs: [] as Wire<'Disc'>[],
    sectors: [] as Wire<'Sector'>[],
    polylines: [] as Wire<'Polyline'>[],
    shapes: [] as Wire<'Shape'>[],
    sprites: [] as Wire<'Sprite'>[],
    beams: [] as Wire<'Beam'>[],
    bars: [] as Wire<'Bar'>[],
    blobs: [] as Wire<'Blob'>[],
    veils: [] as Wire<'Veil'>[],
    trails: [] as Wire<'Trail'>[],
    labels: [] as Wire<'Label'>[],
    statics: [...(frame.statics ?? [])],
    fogged: !!frame.fog,
    fogStart: frame.fog?.start ?? 0,
    fogEnd: frame.fog?.end ?? 0,
    bones: [...bones],
  };
  // An authored effect crosses as its fallback: no engine behind a bridge plays effects yet.
  for (const draw of frame.draws.flatMap((item) =>
    item.kind === 'effect' ? item.fallback : [item],
  )) {
    if (draw.kind === 'ring')
      wire.rings.push({
        center: draw.center,
        radius: draw.radius,
        thickness: draw.thickness ?? 0,
        ink: inkOut(draw.ink),
      });
    else if (draw.kind === 'disc')
      wire.discs.push({
        center: draw.center,
        radius: draw.radius,
        ink: inkOut(draw.ink),
        yaw: draw.yaw ?? 0,
      });
    else if (draw.kind === 'blob')
      wire.blobs.push({
        center: draw.center,
        radius: draw.radius,
        ink: inkOut(draw.ink),
        contact: draw.contact ?? -1,
      });
    else if (draw.kind === 'sector')
      wire.sectors.push({
        center: draw.center,
        yaw: draw.yaw,
        halfAngle: draw.halfAngle,
        radius: draw.radius,
        ink: inkOut(draw.ink),
      });
    else if (draw.kind === 'polyline')
      wire.polylines.push({
        points: draw.points,
        offsets: draw.offsets ?? [],
        closed: draw.closed,
        width: draw.width,
        ink: inkOut(draw.ink),
      });
    else if (draw.kind === 'shape')
      wire.shapes.push({
        shape: draw.shape,
        center: draw.center,
        size: draw.size,
        yaw: draw.yaw,
        pitch: draw.pitch ?? 0,
        roll: draw.roll ?? 0,
        surface: draw.surface ?? 'lit',
        ink: inkOut(draw.ink),
        socketNode: draw.socket?.node ?? -1,
        socketBone: draw.socket?.bone ?? '',
      });
    else if (draw.kind === 'sprite')
      wire.sprites.push({
        center: draw.center,
        width: draw.width,
        height: draw.height,
        rotation: draw.rotation,
        ink: inkOut(draw.ink),
      });
    else if (draw.kind === 'beam')
      wire.beams.push({ from: draw.from, to: draw.to, width: draw.width, ink: inkOut(draw.ink) });
    else if (draw.kind === 'bar')
      wire.bars.push({
        anchor: draw.anchor,
        width: draw.width,
        thickness: draw.thickness,
        hp: draw.hp,
        barrier: draw.barrier,
        max: draw.max,
        ally: draw.ally,
        segment: draw.segment ?? 0,
        trail: draw.trail ?? 0,
        top: draw.accents?.top ?? '',
        bottom: draw.accents?.bottom ?? [],
      });
    else if (draw.kind === 'veil')
      wire.veils.push({
        minX: draw.minX,
        minZ: draw.minZ,
        cell: draw.cell,
        columns: draw.columns,
        rows: draw.rows,
        color: draw.color,
        heights: Array.from(draw.heights),
        shade: Array.from(draw.shade),
        version: draw.version,
      });
    else if (draw.kind === 'trail') wire.trails.push(trailOut(draw));
    else
      wire.labels.push({
        anchor: draw.anchor,
        size: draw.size,
        spans: draw.lines.flatMap((spans, line) => spans.map((span) => ({ line, ...span }))),
        outline: draw.outline ?? '',
      });
  }
  return wire;
}

function barIn(bar: Wire<'Bar'>): BarDraw {
  const { segment, trail, top, bottom, ...rest } = bar;
  const accents = top || bottom.length ? { ...(top && { top }), bottom } : undefined;
  return {
    kind: 'bar',
    ...rest,
    ...(segment > 0 && { segment }),
    ...(trail > 0 && { trail }),
    ...(accents && { accents }),
  };
}

/** The frame a bridge carried, with its draws grouped by kind. */
export function decodeFrame(wire: Wire<'Frame'>): Frame {
  return {
    camera: wire.camera,
    nodes: wire.nodes.map(nodeIn),
    draws: [
      ...wire.rings.map(({ thickness, ink, ...ring }): Draw => ({
        kind: 'ring',
        ...ring,
        ...(thickness > 0 && { thickness }),
        ink: inkIn(ink),
      })),
      ...wire.discs.map(({ ink, yaw, ...disc }): Draw => ({
        kind: 'disc',
        ...disc,
        ink: inkIn(ink),
        ...(yaw && { yaw }),
      })),
      ...wire.sectors.map(({ ink, ...sector }): Draw => ({
        kind: 'sector',
        ...sector,
        ink: inkIn(ink),
      })),
      ...wire.polylines.map(({ ink, offsets, ...line }): Draw => ({
        kind: 'polyline',
        ...line,
        ...(offsets?.length && { offsets }),
        ink: inkIn(ink),
      })),
      ...wire.shapes.map(
        ({ ink, shape, pitch, roll, surface, socketNode, socketBone, ...rest }): Draw => ({
          kind: 'shape',
          shape: shape as Shape,
          ...rest,
          ...(pitch && { pitch }),
          ...(roll && { roll }),
          ...(surface !== 'lit' && { surface: surface as ShapeSurface }),
          ink: inkIn(ink),
          ...(socketBone && { socket: { node: socketNode, bone: socketBone } }),
        }),
      ),
      ...wire.sprites.map(({ ink, ...sprite }): Draw => ({
        kind: 'sprite',
        ...sprite,
        ink: inkIn(ink),
      })),
      ...wire.beams.map(({ ink, ...beam }): Draw => ({ kind: 'beam', ...beam, ink: inkIn(ink) })),
      ...wire.bars.map(barIn),
      ...wire.blobs.map(({ ink, contact, ...blob }): Draw => ({
        kind: 'blob',
        ...blob,
        ink: inkIn(ink),
        ...(contact >= 0 && { contact }),
      })),
      ...wire.veils.map((veil): Draw => ({ kind: 'veil', ...veil })),
      ...wire.trails.map(trailIn),
      ...wire.labels.map(({ anchor, size, spans, outline }): Draw => {
        const lines: { text: string; color: string }[][] = [];
        for (const { line, text, color } of spans) (lines[line] ??= []).push({ text, color });
        return {
          kind: 'label',
          anchor,
          size,
          lines: Array.from(lines, (spans) => spans ?? []),
          ...(outline && { outline }),
        };
      }),
    ],
    ...(wire.statics.length && { statics: wire.statics }),
    ...(wire.fogged && { fog: { start: wire.fogStart, end: wire.fogEnd } }),
  };
}

const modelOut = (model: ModelSpec): Wire<'Model'> => ({
  id: model.id,
  url: model.url,
  asset: model.asset,
  scale: model.scale,
  everyTake: !model.takes,
  takes: model.takes ?? [],
  aliases: Object.entries(model.aliases ?? {}).map(([name, take]) => ({ name, take })),
  masks: Object.entries(model.masks ?? {}).map(([name, { pattern, ancestors }]) => ({
    name,
    pattern,
    ancestorsOf: ancestors?.of ?? '',
    ancestorsWhile: ancestors?.while ?? '',
  })),
  instances: model.instances ?? 1,
  finishKey: model.finish?.key ?? '',
  finishParameters: JSON.stringify(model.finish?.params ?? null),
  keepOrigin: !!model.keepOrigin,
  shadows: model.shadows ?? '',
  fog: model.fog ?? true,
  edges: [...(model.edges ?? [])],
  aims: Object.entries(model.aims ?? {}).map(([name, pattern]) => ({ name, pattern })),
  parts: (model.parts ?? []).map(({ pitch, roll, glow, metal, ...part }) => ({
    ...part,
    pitch: pitch ?? 0,
    roll: roll ?? 0,
    glow: glow ?? 0,
    specular: metal?.specular ?? '',
    power: metal?.power ?? 0,
  })),
  paints: (model.paints ?? []).map(({ glow, ...paint }) => ({ ...paint, glow: glow ?? 0 })),
});

const partIn = ({ shape, pitch, roll, glow, specular, power, ...part }: Wire<'ModelPart'>) => ({
  ...part,
  shape: shape as Shape,
  ...(pitch && { pitch }),
  ...(roll && { roll }),
  ...(glow && { glow }),
  ...(specular && { metal: { specular, power } }),
});

const modelIn = (model: Wire<'Model'>): ModelSpec => ({
  id: model.id,
  url: model.url,
  asset: model.asset,
  scale: model.scale,
  ...(!model.everyTake && { takes: model.takes }),
  ...(model.aliases.length && {
    aliases: Object.fromEntries(model.aliases.map(({ name, take }) => [name, take])),
  }),
  ...(model.masks.length && {
    masks: Object.fromEntries(
      model.masks.map(({ name, pattern, ancestorsOf, ancestorsWhile }) => [
        name,
        {
          pattern,
          ...(ancestorsOf && { ancestors: { of: ancestorsOf, while: ancestorsWhile } }),
        },
      ]),
    ),
  }),
  ...(model.instances > 1 && { instances: model.instances }),
  ...(model.finishKey && {
    finish: { key: model.finishKey, params: JSON.parse(model.finishParameters) as JsonValue },
  }),
  ...(model.keepOrigin && { keepOrigin: true }),
  ...(model.shadows && { shadows: model.shadows as NonNullable<ModelSpec['shadows']> }),
  ...(!model.fog && { fog: false }),
  ...(model.edges.length && {
    edges: model.edges.map(({ bone, axis, innerFraction }) => ({
      bone,
      axis: axis as 'x' | 'z',
      innerFraction,
    })),
  }),
  ...(model.aims.length && {
    aims: Object.fromEntries(model.aims.map(({ name, pattern }) => [name, pattern])),
  }),
  ...(model.parts.length && { parts: model.parts.map(partIn) }),
  ...(model.paints.length && {
    paints: model.paints.map(({ glow, ...paint }) => ({ ...paint, ...(glow && { glow }) })),
  }),
});

/** Models to load into a loaded stage, for a bridge. */
export const encodeModels = (models: readonly ModelSpec[]): Wire<'Models'> => ({
  models: models.map(modelOut),
});

export const decodeModels = (wire: Wire<'Models'>): ModelSpec[] => wire.models.map(modelIn);

const origin = { x: 0, y: 0, z: 0 };

/** Flatten a stage for a bridge. */
export function encodeStage(spec: StageSpec): Wire<'Stage'> {
  const { background, lighting, probe, shadow, fog } = spec.environment;
  const grounds: Wire<'Ground'>[] = [];
  const instances: Wire<'Instances'>[] = [];
  for (const item of spec.statics) {
    if (item.kind === 'instances') {
      instances.push({ id: item.id, mesh: item.mesh, color: item.color, items: item.items });
      continue;
    }
    grounds.push({
      id: item.id,
      centerX: item.center?.x ?? 0,
      centerZ: item.center?.z ?? 0,
      size: item.size,
      length: item.length ?? 0,
      y: item.y,
      subdivisions: item.subdivisions,
      color: item.color ?? '',
      vertexColors: item.vertexColors ?? [],
      heights: item.heights ?? [],
      textureUrl: item.texture?.url ?? '',
      textureAsset: item.texture?.asset ?? '',
      textureRepeat: item.texture?.repeat ?? 1,
      receiveShadows: item.receiveShadows,
    });
  }
  return {
    version: ENGINE_CONTRACT_VERSION,
    lens: spec.lens,
    environment: {
      background,
      lighting,
      probeUrl: probe?.url ?? '',
      probeIntensity: probe?.intensity ?? 0,
      shadow: shadow
        ? {
            enabled: true,
            min: shadow.min,
            max: shadow.max,
            mapSize: shadow.mapSize,
            frustumPadding: shadow.frustumPadding,
            depthBias: shadow.depthBias,
            normalBias: shadow.normalBias,
            darkness: shadow.darkness,
            enhanced: !!shadow.enhanced,
            enhancedMin: shadow.enhanced?.min ?? origin,
            enhancedMax: shadow.enhanced?.max ?? origin,
          }
        : {
            enabled: false,
            min: origin,
            max: origin,
            mapSize: 0,
            frustumPadding: 0,
            depthBias: 0,
            normalBias: 0,
            darkness: 1,
            enhanced: false,
            enhancedMin: origin,
            enhancedMax: origin,
          },
      fog: fog
        ? { enabled: true, color: [...fog.color], start: fog.start, end: fog.end }
        : { enabled: false, color: [0, 0, 0], start: 0, end: 0 },
    },
    models: spec.models.map(modelOut),
    grounds,
    instances,
    textures: spec.textures ?? [],
  };
}

const rgb = ([red, green, blue]: readonly number[]): Rgb => [red ?? 0, green ?? 0, blue ?? 0];

function requireContractVersion(version: string) {
  if (version !== ENGINE_CONTRACT_VERSION)
    throw new Error(`Expected engine contract ${ENGINE_CONTRACT_VERSION}, received ${version}`);
}

/** The stage a bridge carried, with its statics grouped by kind. */
export function decodeStage(wire: Wire<'Stage'>): StageSpec {
  requireContractVersion(wire.version);
  const { lighting, shadow, fog } = wire.environment;
  const { enabled, enhanced, enhancedMin, enhancedMax, ...sun } = shadow;
  const [red = 0, green = 0, blue = 0, alpha = 0] = lighting.vignette.color;
  const statics: StaticSpec[] = [
    ...wire.grounds.map((ground): StaticSpec => ({
      kind: 'ground',
      id: ground.id,
      ...((ground.centerX || ground.centerZ) && {
        center: { x: ground.centerX, z: ground.centerZ },
      }),
      size: ground.size,
      ...(ground.length > 0 && { length: ground.length }),
      y: ground.y,
      subdivisions: ground.subdivisions,
      ...(ground.color && { color: ground.color }),
      ...(ground.vertexColors.length && { vertexColors: ground.vertexColors }),
      ...(ground.heights.length && { heights: ground.heights }),
      ...(ground.textureUrl && {
        texture: {
          url: ground.textureUrl,
          asset: ground.textureAsset,
          repeat: ground.textureRepeat,
        },
      }),
      receiveShadows: ground.receiveShadows,
    })),
    ...wire.instances.map(({ id, mesh, color, items }): StaticSpec => ({
      kind: 'instances',
      id,
      mesh: mesh as InstancesSpec['mesh'],
      color,
      items,
    })),
  ];
  return {
    lens: wire.lens,
    environment: {
      background: wire.environment.background,
      ...(wire.environment.probeUrl && {
        probe: { url: wire.environment.probeUrl, intensity: wire.environment.probeIntensity },
      }),
      lighting: {
        fill: {
          direction: rgb(lighting.fill.direction),
          color: rgb(lighting.fill.color),
          ground: rgb(lighting.fill.ground),
        },
        sun: { direction: rgb(lighting.sun.direction), color: rgb(lighting.sun.color) },
        rim: { direction: rgb(lighting.rim.direction), color: rgb(lighting.rim.color) },
        vignette: { stretch: lighting.vignette.stretch, color: [red, green, blue, alpha] },
        bloom: lighting.bloom,
        levels: lighting.levels,
      },
      ...(enabled && {
        shadow: { ...sun, ...(enhanced && { enhanced: { min: enhancedMin, max: enhancedMax } }) },
      }),
      ...(fog.enabled && { fog: { color: rgb(fog.color), start: fog.start, end: fog.end } }),
    },
    models: wire.models.map(modelIn),
    statics,
    ...(wire.textures.length && { textures: wire.textures.map(textureIn) }),
  };
}

export const encodeOptions = (options: RenderOptions): Wire<'Options'> => ({
  ...options,
  fpsLimit: options.fpsLimit ?? 0,
});

export const decodeOptions = (wire: Wire<'Options'>): RenderOptions => ({
  ...wire,
  shadows: wire.shadows as ShadowMode,
  grading: wire.grading as GraphicsStrength,
  surfaceRelief: wire.surfaceRelief as GraphicsStrength,
  characterFinish: wire.characterFinish as GraphicsStrength,
  metals: wire.metals as MetalMode,
  api: wire.api as RenderOptions['api'],
  fpsLimit: wire.fpsLimit || null,
});

const textureIn = ({ mask, ...texture }: Wire<'Texture'>): TextureSpec => ({
  ...texture,
  mask: mask === 'alpha' ? 'alpha' : 'luminance',
});

/** What a match will draw, for a bridge. */
export const encodeWarm = ({ lights = [], textures = [] }: WarmSpec): Wire<'Warm'> => ({
  lights: lights.map(({ pattern, roughness }) => ({ pattern, roughness: roughness ?? 0 })),
  textures: [...textures],
});

export const decodeWarm = (wire: Wire<'Warm'>): WarmSpec => ({
  ...(wire.lights.length && {
    lights: wire.lights.map(({ pattern, roughness }) => ({
      pattern: pattern as LightPattern,
      ...(roughness && { roughness }),
    })),
  }),
  ...(wire.textures.length && { textures: wire.textures.map(textureIn) }),
});

export const encodeReport = (report: AssetReport): Wire<'Report'> => ({
  models: Object.entries(report.models).map(([id, { clips, box, edges }]) => ({
    id,
    clips,
    box,
    edges: Object.entries(edges ?? {}).map(([bone, edge]) => ({ bone, ...edge })),
  })),
});

export const decodeReport = (wire: Wire<'Report'>): AssetReport => ({
  models: Object.fromEntries(
    wire.models.map(({ id, clips, box, edges }): [string, ModelReport] => [
      id,
      {
        clips,
        box,
        ...(edges.length && {
          edges: Object.fromEntries(edges.map(({ bone, inner, tip }) => [bone, { inner, tip }])),
        }),
      },
    ]),
  ),
});

/** What a bridged engine says about itself, as the capabilities of its driver. */
export function decodeHello(wire: Wire<'Hello'>): Capabilities {
  requireContractVersion(wire.version);
  return {
    finishes: wire.finishes,
    poseLayers: wire.poseLayers,
    features: graphicsFeatures.filter((feature) => wire.features.includes(feature)),
    apis: graphicsApis.filter((api) => wire.apis.includes(api)),
  };
}
