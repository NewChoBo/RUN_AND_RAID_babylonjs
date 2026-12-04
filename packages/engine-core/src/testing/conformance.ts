import type { Draw, Frame, NodeFrame } from '../contract/frame.ts';
import type { ModelSpec, StageSpec } from '../contract/stage.ts';
import type { Vec3 } from '../vec3.ts';

const levels = {
  saturation: 0,
  contrast: 1,
  exposure: 1,
  fillIntensity: 0.7,
  sunIntensity: 0.65,
  rimIntensity: 0,
  vignetteWeight: 0,
  bloomWeight: 0,
  toneMapping: false,
};

/** The colour of each ground marker in the conformance scene, by column. */
export const conformanceColors = ['#ff4d4d', '#ffd24d', '#4dff88', '#4db8ff', '#c44dff'] as const;

/**
 * A stage that exercises every part of the contract: a marked ground grid, one draw of each
 * kind and, when a model is given, nodes with layered poses. A driver that passes shows each
 * marker at the screen position the shared viewport predicts.
 */
export function conformanceStage(model?: ModelSpec): StageSpec {
  return {
    lens: { fov: 0.68, near: 0.2, far: 100 },
    environment: {
      background: '#20242c',
      lighting: {
        fill: { direction: [0, 1, 0], color: [1, 1, 1], ground: [0.2, 0.2, 0.2] },
        sun: { direction: [0.5, -0.9, 0.3], color: [1, 1, 1] },
        rim: { direction: [-0.6, -0.3, -0.7], color: [1, 1, 1] },
        vignette: { stretch: 0, color: [0, 0, 0, 0] },
        bloom: { threshold: 1, kernel: 32, scale: 0.5 },
        levels: { off: levels, weak: levels, medium: levels, strong: levels },
      },
    },
    models: model ? [model] : [],
    statics: [
      {
        kind: 'ground',
        id: 'floor',
        size: 24,
        y: 0,
        subdivisions: 1,
        color: '#4a4f58',
        receiveShadows: false,
      },
      {
        kind: 'instances',
        id: 'corners',
        mesh: 'rock',
        color: '#d8d8d8',
        items: [-6, 6].flatMap((x) =>
          [-4, 4].map((z) => ({
            position: { x, y: 0.2, z },
            yaw: 0,
            size: { x: 0.2, y: 0.2, z: 0.2 },
          })),
        ),
      },
    ],
  };
}

/** Ground positions of the marker grid: five columns along X, three rows along Z. */
export function conformanceMarkers(): Vec3[] {
  const markers: Vec3[] = [];
  for (let row = 0; row < 3; row++)
    for (let column = 0; column < 5; column++)
      markers.push({ x: (column - 2) * 2.5, y: 0.05, z: (row - 1) * 3 });
  return markers;
}

/**
 * The conformance frame with the model `seconds` into its stride. `look` tints the model and
 * makes it see-through.
 */
export function conformanceFrame(
  model?: ModelSpec,
  seconds = 0,
  look: Pick<NodeFrame, 'tint' | 'opacity'> = {},
): Frame {
  const markers = conformanceMarkers();
  const ink = (column: number, opacity = 1) => ({ color: conformanceColors[column]!, opacity });
  const draws: Draw[] = markers.map((center, index) => ({
    kind: 'disc',
    center,
    radius: 0.12,
    ink: ink(index % 5),
  }));
  const at = (column: number, row: number, y: number): Vec3 => ({
    ...markers[row * 5 + column]!,
    y,
  });
  draws.push(
    { kind: 'ring', center: at(0, 0, 0.1), radius: 0.9, ink: ink(0) },
    { kind: 'ring', center: at(1, 0, 0.1), radius: 0.9, thickness: 0.12, ink: ink(1, 0.86) },
    { kind: 'disc', center: at(2, 0, 0.08), radius: 0.9, ink: ink(2, 0.3) },
    {
      kind: 'sector',
      center: at(3, 0, 0.1),
      yaw: Math.PI / 4,
      halfAngle: Math.PI / 6,
      radius: 1.1,
      ink: ink(3, 0.4),
    },
    {
      kind: 'polyline',
      points: [at(4, 0, 0.1), at(4, 0, 1.2), { ...at(4, 0, 1.2), x: at(4, 0, 0).x + 0.8 }],
      closed: true,
      width: 0,
      ink: ink(4),
    },
    {
      kind: 'shape',
      shape: 'box',
      center: at(0, 1, 0.4),
      size: { x: 0.8, y: 0.8, z: 0.4 },
      yaw: Math.PI / 6,
      ink: ink(0),
    },
    {
      kind: 'shape',
      shape: 'sphere',
      center: at(1, 1, 0.5),
      size: { x: 1, y: 1, z: 0.42 },
      yaw: 0,
      ink: ink(1),
    },
    {
      kind: 'shape',
      shape: 'cylinder',
      center: at(2, 1, 0.7),
      size: { x: 0.18, y: 1.4, z: 0.18 },
      yaw: 0,
      ink: ink(2),
    },
    {
      kind: 'shape',
      shape: 'cone',
      center: at(3, 1, 0.5),
      size: { x: 0.8, y: 1, z: 0.8 },
      yaw: 0,
      ink: ink(3),
    },
    {
      kind: 'shape',
      shape: 'dome',
      center: at(4, 1, 0),
      size: { x: 1.2, y: 0.6, z: 1.2 },
      yaw: 0,
      ink: ink(4, 0.5),
    },
    // Light and oriented shapes float over the middle row, clear of the markers that are checked.
    {
      kind: 'disc',
      center: at(2, 1, 0.07),
      radius: 0.7,
      ink: { ...ink(2, 0.7), pattern: 'halo', blend: 'add' },
    },
    {
      kind: 'sprite',
      center: at(0, 1, 1.5),
      width: 0.5,
      height: 0.5,
      rotation: 0.4,
      ink: { ...ink(0, 0.9), pattern: 'glint', roughness: 0.5, blend: 'add' },
    },
    { kind: 'beam', from: at(1, 1, 1.3), to: at(2, 1, 1.7), width: 0.08, ink: ink(1, 0.9) },
    {
      kind: 'shape',
      shape: 'octahedron',
      center: at(3, 1, 1.5),
      size: { x: 0.3, y: 0.6, z: 0.3 },
      yaw: 0.5,
      pitch: 0.6,
      roll: 0.2,
      surface: 'flat',
      ink: ink(3, 0.8),
    },
    {
      kind: 'shape',
      shape: 'dome',
      center: at(3, 1, 0.45),
      size: { x: 1.3, y: 0.9, z: 1.3 },
      yaw: 0,
      surface: 'shell',
      ink: { ...ink(3, 0.8), blend: 'add' },
    },
    {
      kind: 'bar',
      anchor: at(0, 2, 1.6),
      width: 1.48,
      thickness: 0.22,
      hp: 60,
      barrier: 20,
      max: 100,
      ally: true,
      segment: 25,
      accents: { top: '#fff1b9', bottom: ['#f9cb73'] },
    },
    {
      kind: 'bar',
      anchor: at(1, 2, 1.6),
      width: 1.1,
      thickness: 0.16,
      hp: 35,
      barrier: 0,
      max: 100,
      ally: false,
    },
    {
      kind: 'blob',
      center: at(2, 2, 0.015),
      radius: 0.56,
      ink: { color: '#152016', opacity: 0.55 },
    },
    {
      kind: 'custom',
      key: 'conformance.unknown',
      params: null,
      fallback: [
        { kind: 'ring', center: at(3, 2, 0.1), radius: 0.5, thickness: 0.08, ink: ink(3) },
      ],
    },
  );
  // One node per model: drivers are not asked to duplicate a loaded model yet.
  const nodes: NodeFrame[] = model
    ? [
        {
          id: 0,
          model: model.id,
          visible: true,
          position: at(4, 2, 0),
          yaw: Math.PI / 2,
          pose: [
            { clip: 'basic', seconds: 0.2, loop: false, weight: 1 },
            { clip: 'run', seconds, loop: true, weight: 1, mask: 'legs' },
          ],
          ...look,
        },
      ]
    : [];
  return {
    camera: { eye: { x: -7, y: 13, z: -11 }, look: { x: 0, y: 0.9, z: 0 } },
    nodes,
    draws,
  };
}
