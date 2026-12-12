/**
 * The contract as it crosses a bridge to an engine in another process or language, such as Unity.
 * Readers like Unity's JsonUtility have no optional fields, unions or maps, so every field is
 * always present and each draw kind has its own list. A field's comment names the value that
 * stands for "absent".
 *
 * This schema is the single source: the TypeScript wire types below are derived from it, and
 * tools/engine/unity-contract.mjs writes the C# classes from it.
 */
export const wireSchema = {
  Vec3: { x: 'float', y: 'float', z: 'float' },
  Uv: { u: 'float', v: 'float' },
  Camera: { eye: 'Vec3', look: 'Vec3' },
  // mask: '' is the whole body.
  PoseLayer: { clip: 'string', seconds: 'float', loop: 'bool', weight: 'float', mask: 'string' },
  PartAim: { part: 'string', target: 'Vec3' },
  // tint: '' is none. flashAmount: 0 is no flash. textureOffset: 0, 0 is none. scale: 1 is
  // unscaled.
  Node: {
    id: 'int',
    model: 'string',
    visible: 'bool',
    position: 'Vec3',
    yaw: 'float',
    pitch: 'float',
    roll: 'float',
    scale: 'float',
    posed: 'bool',
    pose: 'PoseLayer[]',
    tint: 'string',
    opacity: 'float',
    flashColor: 'string',
    flashAmount: 'float',
    textureOffset: 'Uv',
    aims: 'PartAim[]',
  },
  // pattern: '' is none. roughness: -1 is unset. texture: '' is none.
  Ink: {
    color: 'string',
    opacity: 'float',
    pattern: 'string',
    roughness: 'float',
    add: 'bool',
    texture: 'string',
  },
  // thickness: 0 is a hairline.
  Ring: { center: 'Vec3', radius: 'float', thickness: 'float', ink: 'Ink' },
  // yaw: 0 is unturned.
  Disc: { center: 'Vec3', radius: 'float', ink: 'Ink', yaw: 'float' },
  Sector: { center: 'Vec3', yaw: 'float', halfAngle: 'float', radius: 'float', ink: 'Ink' },
  Polyline: { points: 'Vec3[]', offsets: 'Vec3[]', closed: 'bool', width: 'float', ink: 'Ink' },
  // socketBone: '' hangs the shape on no bone.
  Shape: {
    shape: 'string',
    center: 'Vec3',
    size: 'Vec3',
    yaw: 'float',
    pitch: 'float',
    roll: 'float',
    surface: 'string',
    ink: 'Ink',
    socketNode: 'int',
    socketBone: 'string',
  },
  Sprite: { center: 'Vec3', width: 'float', height: 'float', rotation: 'float', ink: 'Ink' },
  Beam: { from: 'Vec3', to: 'Vec3', width: 'float', ink: 'Ink' },
  // segment: 0 is no division marks. trail: 0 is no health just lost. top: '' is none.
  Bar: {
    anchor: 'Vec3',
    width: 'float',
    thickness: 'float',
    hp: 'float',
    barrier: 'float',
    max: 'float',
    ally: 'bool',
    segment: 'float',
    trail: 'float',
    top: 'string',
    bottom: 'string[]',
  },
  Blob: { center: 'Vec3', radius: 'float', ink: 'Ink', contact: 'float' },
  Veil: {
    minX: 'float',
    minZ: 'float',
    cell: 'float',
    columns: 'int',
    rows: 'int',
    color: 'string',
    heights: 'float[]',
    shade: 'float[]',
    version: 'int',
  },
  TrailRow: { inner: 'Vec3', outer: 'Vec3', alpha: 'float', along: 'float' },
  // headBone: '' is no live head. rampKey: '' is no colour ramp; ramp holds rampWidth RGBA pixels.
  Trail: {
    rows: 'TrailRow[]',
    headNode: 'int',
    headBone: 'string',
    headInner: 'Vec3',
    headOuter: 'Vec3',
    headAlpha: 'float',
    headAlong: 'float',
    innerColor: 'string',
    outerColor: 'string',
    innerOpacity: 'float',
    outerOpacity: 'float',
    roughness: 'float',
    rampKey: 'string',
    rampWidth: 'int',
    ramp: 'int[]',
  },
  // line: the index of the label line the span belongs to, from the first (bottom) line up.
  LabelSpan: { line: 'int', text: 'string', color: 'string' },
  // outline: '' is none.
  Label: { anchor: 'Vec3', size: 'float', spans: 'LabelSpan[]', outline: 'string' },
  StaticPlace: { id: 'string', offset: 'Vec3' },
  /** A bone of the model a node shows, by the bone's name. */
  BoneRef: { node: 'int', bone: 'string' },
  /**
   * One frame. Draws keep their order within a kind; order across kinds carries no meaning.
   * fogged: false keeps the stage's fog distances. bones: the bones whose pose the sender wants
   * back in a `Poses` message once the frame is drawn, for `EngineStage.bonePoints` across the
   * bridge. Empty asks for none.
   */
  Frame: {
    camera: 'Camera',
    nodes: 'Node[]',
    rings: 'Ring[]',
    discs: 'Disc[]',
    sectors: 'Sector[]',
    polylines: 'Polyline[]',
    shapes: 'Shape[]',
    sprites: 'Sprite[]',
    beams: 'Beam[]',
    bars: 'Bar[]',
    blobs: 'Blob[]',
    veils: 'Veil[]',
    trails: 'Trail[]',
    labels: 'Label[]',
    statics: 'StaticPlace[]',
    fogged: 'bool',
    fogStart: 'float',
    fogEnd: 'float',
    bones: 'BoneRef[]',
  },
  /**
   * Where a bone stood once a frame was drawn: its origin, and where a step of one along each
   * axis of the bone's own space (the space a `ShapeSocket` places points in) leads from it, in
   * world space.
   */
  BonePose: { node: 'int', bone: 'string', origin: 'Vec3', x: 'Vec3', y: 'Vec3', z: 'Vec3' },
  /** The poses of the bones a frame asked for. A bone the engine cannot reach is left out. */
  Poses: { bones: 'BonePose[]' },

  Lens: { fov: 'float', near: 'float', far: 'float' },
  LightLevels: {
    saturation: 'float',
    contrast: 'float',
    exposure: 'float',
    fillIntensity: 'float',
    sunIntensity: 'float',
    rimIntensity: 'float',
    vignetteWeight: 'float',
    bloomWeight: 'float',
    toneMapping: 'bool',
  },
  LightLevelSet: {
    off: 'LightLevels',
    weak: 'LightLevels',
    medium: 'LightLevels',
    strong: 'LightLevels',
  },
  Fill: { direction: 'float[]', color: 'float[]', ground: 'float[]' },
  DirectedLight: { direction: 'float[]', color: 'float[]' },
  Vignette: { stretch: 'float', color: 'float[]' },
  Bloom: { threshold: 'float', kernel: 'float', scale: 'float' },
  Lighting: {
    fill: 'Fill',
    sun: 'DirectedLight',
    rim: 'DirectedLight',
    vignette: 'Vignette',
    bloom: 'Bloom',
    levels: 'LightLevelSet',
  },
  // enabled: false is a stage without sun shadows.
  Shadow: {
    enabled: 'bool',
    min: 'Vec3',
    max: 'Vec3',
    mapSize: 'int',
    frustumPadding: 'float',
    depthBias: 'float',
    normalBias: 'float',
    darkness: 'float',
    enhanced: 'bool',
    enhancedMin: 'Vec3',
    enhancedMax: 'Vec3',
  },
  // enabled: false is a stage without fog.
  Fog: { enabled: 'bool', color: 'float[]', start: 'float', end: 'float' },
  Environment: {
    background: 'string',
    lighting: 'Lighting',
    probeUrl: 'string',
    probeIntensity: 'float',
    shadow: 'Shadow',
    fog: 'Fog',
  },
  Alias: { name: 'string', take: 'string' },
  EdgeRequest: { bone: 'string', axis: 'string', innerFraction: 'float' },
  AimPart: { name: 'string', pattern: 'string' },
  // ancestorsOf: '' is a mask without ancestors.
  BoneMask: {
    name: 'string',
    pattern: 'string',
    ancestorsOf: 'string',
    ancestorsWhile: 'string',
  },
  // glow: 0 is none. specular: '' is a matte part, and power is then 0.
  ModelPart: {
    bone: 'string',
    shape: 'string',
    center: 'Vec3',
    size: 'Vec3',
    yaw: 'float',
    pitch: 'float',
    roll: 'float',
    color: 'string',
    glow: 'float',
    specular: 'string',
    power: 'float',
  },
  // glow: 0 is none.
  ModelPaint: { mesh: 'string', color: 'string', glow: 'float' },
  // everyTake: true ignores `takes`. finishKey: '' is no finish; finishParameters is JSON text.
  // shadows: '' casts and receives.
  Model: {
    id: 'string',
    url: 'string',
    asset: 'string',
    scale: 'float',
    everyTake: 'bool',
    takes: 'string[]',
    aliases: 'Alias[]',
    masks: 'BoneMask[]',
    instances: 'int',
    finishKey: 'string',
    finishParameters: 'string',
    keepOrigin: 'bool',
    shadows: 'string',
    fog: 'bool',
    edges: 'EdgeRequest[]',
    aims: 'AimPart[]',
    parts: 'ModelPart[]',
    paints: 'ModelPaint[]',
  },
  // length: 0 is a square. color: '' is uncoloured. vertexColors and heights: empty is none.
  // textureUrl: '' is untextured.
  Ground: {
    id: 'string',
    centerX: 'float',
    centerZ: 'float',
    size: 'float',
    length: 'float',
    y: 'float',
    subdivisions: 'int',
    color: 'string',
    vertexColors: 'float[]',
    heights: 'float[]',
    textureUrl: 'string',
    textureAsset: 'string',
    textureRepeat: 'float',
    receiveShadows: 'bool',
  },
  Instance: { position: 'Vec3', yaw: 'float', size: 'Vec3' },
  Instances: { id: 'string', mesh: 'string', color: 'string', items: 'Instance[]' },
  Texture: { id: 'string', url: 'string', asset: 'string', mask: 'string' },
  // roughness: as an ink's, 0 when unset.
  WarmLight: { pattern: 'string', roughness: 'float' },
  /** What a match will draw (`WarmSpec`). The engine answers with a `Report` of no models. */
  Warm: { lights: 'WarmLight[]', textures: 'Texture[]' },
  /** The stage. Statics keep their order within a kind. */
  Stage: {
    version: 'string',
    lens: 'Lens',
    environment: 'Environment',
    models: 'Model[]',
    grounds: 'Ground[]',
    instances: 'Instances[]',
    textures: 'Texture[]',
  },

  // fpsLimit: 0 is unlimited.
  Options: {
    shadows: 'string',
    postProcessing: 'bool',
    antialiasing: 'bool',
    grading: 'string',
    rimLight: 'bool',
    surfaceRelief: 'string',
    characterFinish: 'string',
    metals: 'string',
    pixelRatio: 'float',
    fpsLimit: 'float',
    api: 'string',
    reducedMotion: 'bool',
    capture: 'bool',
    debug: 'string',
  },

  Clip: { name: 'string', seconds: 'float' },
  Box: { foot: 'float', head: 'float', halfWidth: 'float', halfDepth: 'float' },
  BoneEdge: { bone: 'string', inner: 'Vec3', tip: 'Vec3' },
  ModelReport: { id: 'string', clips: 'Clip[]', box: 'Box', edges: 'BoneEdge[]' },
  /** Models to load into a loaded stage. The engine answers with a report of them. */
  Models: { models: 'Model[]' },
  /** What the engine answers after loading a stage or more models. */
  Report: { models: 'ModelReport[]' },
  /** What the engine says about itself before a stage is loaded. */
  Hello: {
    version: 'string',
    finishes: 'string[]',
    assets: 'string[]',
    poseLayers: 'bool',
    features: 'string[]',
    apis: 'string[]',
  },
} as const;

export type WireSchema = typeof wireSchema;
export type WireName = keyof WireSchema;

/** The messages a bridge carries. Everything else in the schema is a part of one. */
export const wireMessages = [
  'Stage',
  'Models',
  'Warm',
  'Frame',
  'Options',
  'Report',
  'Poses',
  'Hello',
] as const;

type WireField<T extends string> = T extends `${infer Element}[]`
  ? readonly WireField<Element>[]
  : T extends 'float' | 'int'
    ? number
    : T extends 'bool'
      ? boolean
      : T extends 'string'
        ? string
        : T extends WireName
          ? Wire<T>
          : never;

/** The JSON value of one schema entry. */
export type Wire<Name extends WireName> = {
  readonly [Field in keyof WireSchema[Name]]: WireField<WireSchema[Name][Field] & string>;
};
