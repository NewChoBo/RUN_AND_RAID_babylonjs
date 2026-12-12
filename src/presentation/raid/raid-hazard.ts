import type { Draw, Ink } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { RAID_LIGHTNING_ART } from '#content/raid/arena/boss-lightning-art.ts';
import {
  RAID_COUNTERS,
  RAID_ELECTRIC_GRID,
  type RaidCounter,
  type RaidCounterCell,
} from '#game/raid/arena/raid-boss.ts';
import { raidRoadTravel } from '#game/raid/movement/runner-motion.ts';
import { clamp01, smoothstep } from '../../shared/math.ts';
import type { RaidPresentationFrame } from './raid-presentation.ts';

/**
 * The boss's lightning on the road: which cells show a tell or a strike, and how each is drawn
 * from the shared draws. A ground strike is a forked arc over a pool of light. A pillar is a
 * jagged column of stacked ribbons with a contact at its foot and sparks at the exposed ends
 * of its bank.
 */

const { straight, zigzag, pillar: pillarArt, brightness, groundOffsetMetres } = RAID_LIGHTNING_ART;
type Rgb = readonly [number, number, number];

/** One road cell the lightning lights this frame. */
export interface RaidHazardTile {
  readonly x: number;
  readonly z: number;
  readonly row: number;
  readonly column: number;
  readonly pillar: boolean;
  readonly strike: boolean;
  /** A pale tell for a lane that will strike along the road. */
  readonly laneTell: boolean;
  /** A pillar wave's contact: none, or a footprint on its cell. */
  readonly footprint: boolean;
  /** A bright outline before the strike. */
  readonly outline: boolean;
  /** No pillar beside it on each side: 1 left, 2 right, 3 both. */
  readonly bankEdges: number;
  readonly heightScale: number;
  readonly strength: number;
  /** Ticks since the tell began. The jag of the light changes every three. */
  readonly age: number;
  readonly seed: number;
  readonly green: boolean;
}

function nextWarning(cells: RaidCounter['cells'], legacy: boolean) {
  let deadline = Infinity;
  for (const cell of cells) {
    if (cell.phase === 'warning') deadline = Math.min(deadline, cell.ticks);
    else if (legacy) return Infinity;
  }
  return deadline;
}

/** The cells the lightning lights, in the order the counter lists them. */
export function raidHazardTiles(
  counter: RaidCounter | null | undefined,
  subtick: number,
  roadSubtick = subtick,
  reducedMotion = false,
): RaidHazardTile[] {
  if (!counter) return [];
  const timing = RAID_COUNTERS[counter.kind];
  const windupTicks = counter.windupTicks ?? timing.windup;
  const activeTicks = counter.activeTicks ?? timing.active;
  const green = counter.green ?? counter.zigzag;
  const pillar = counter.kind === 'pillar';
  const warningDeadline =
    pillar && !counter.advancing ? nextWarning(counter.cells, !counter.pattern) : Infinity;
  const showWarning = (cell: RaidCounterCell) =>
    counter.advancing ? cell.launchWarning : !pillar || cell.ticks === warningDeadline;
  const impactColumns = new Map<number, number>();
  const warningColumns = new Map<number, number>();
  if (pillar) {
    for (const cell of counter.cells) {
      const columns = cell.phase === 'impact' ? impactColumns : warningColumns;
      if (cell.phase === 'impact' || showWarning(cell))
        columns.set(cell.row, (columns.get(cell.row) ?? 0) | (1 << cell.column));
    }
  }
  const travel = raidRoadTravel(roadSubtick);
  const tiles: RaidHazardTile[] = [];
  for (const cell of counter.cells) {
    const strike = cell.phase === 'impact';
    const column = 1 << cell.column;
    const impacts = impactColumns.get(cell.row) ?? 0;
    // An advancing wave shows its launch only. An overlapping live strike takes priority.
    if (!strike && (!showWarning(cell) || (impacts & column) !== 0)) continue;
    const elapsed = (strike ? activeTicks : windupTicks) - cell.ticks + subtick;
    let bankEdges = 0;
    let heightScale = 1;
    if (pillar) {
      const columns = strike ? impacts : (warningColumns.get(cell.row) ?? 0) & ~impacts;
      bankEdges =
        Number((columns & (column >> 1)) === 0) + 2 * Number((columns & (column << 1)) === 0);
      if (!strike)
        heightScale =
          pillarArt.warningHeightScale + pillarArt.warningHeightGrowth * (elapsed / windupTicks);
    }
    tiles.push({
      x: cell.x,
      z: cell.z - travel,
      row: cell.row,
      column: cell.column,
      pillar,
      strike,
      laneTell: counter.pattern === 'longitudinal' && !strike,
      footprint: pillar && counter.pattern !== undefined,
      outline: counter.outlinedWarnings === true && !strike,
      bankEdges,
      heightScale,
      // Each flash fades on the same road cell where it struck.
      strength: strike
        ? brightness.afterglow +
          brightness.impactGain * Math.min(1, (cell.ticks - subtick) / brightness.fadeTicks)
        : brightness.warningBase + brightness.warningGain * Math.min(1, elapsed / windupTicks),
      age: pillar && reducedMotion ? 0 : elapsed + (strike ? windupTicks : 0),
      seed: cell.row * 5 + cell.column * 13,
      green: cell.green ?? green,
    });
  }
  return tiles;
}

/** 0 at edge0, 1 at edge1, smooth between. */
const smoothBetween = (edge0: number, edge1: number, value: number) =>
  smoothstep(clamp01((value - edge0) / (edge1 - edge0)));
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const scaleRgb = (a: Rgb, s: number): Rgb => [a[0] * s, a[1] * s, a[2] * s];
const hex = ([r, g, b]: Rgb) =>
  '#' +
  [r, g, b]
    .map((channel) =>
      Math.round(255 * clamp01(channel))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
const glowInk = (color: Rgb, opacity: number): Ink => ({
  color: hex(color),
  opacity: clamp01(opacity),
  blend: 'add',
});

/** Angular noise that keeps a discharge jagged at any size: straight runs between hashed points. */
function jagger(seed: number) {
  const hash = (x: number) => {
    const value = Math.sin(x * 12.9898 + seed) * 4375.17;
    return value - Math.floor(value);
  };
  return (x: number, frame: number) => {
    const i = Math.floor(x);
    const t = x - i;
    return hash(i + frame) * (1 - t) + hash(i + frame + 1) * t - 0.5;
  };
}

const { width, depth } = RAID_ELECTRIC_GRID;
const half = width / 2;
/** Ground draws sit just above the road so they never fight it. */
const ground = groundOffsetMetres;

function groundStrike(tile: RaidHazardTile, glow: Rgb, core: Rgb, jag: ReturnType<typeof jagger>) {
  const draws: Draw[] = [];
  const at = (u: number, v: number, lift = 0): Vec3 => ({
    x: tile.x + u * half,
    y: ground + lift,
    z: tile.z + v * half,
  });
  const { strength } = tile;
  if (tile.outline) {
    draws.push(
      {
        kind: 'ring',
        center: at(0, 0),
        radius: 0.78 * half,
        thickness: 0.07,
        ink: glowInk(mixRgb(glow, core, 0.76), 0.84),
      },
      {
        kind: 'disc',
        center: at(0, 0, 0.002),
        radius: 0.4 * half,
        ink: { ...glowInk(mixRgb(glow, core, 0.76), 0.62), pattern: 'halo' },
      },
    );
    return draws;
  }
  const frame = 7 * Math.floor(tile.age / 3);
  const discharge = smoothBetween(0.6, 0.92, strength);
  draws.push(
    {
      kind: 'disc',
      center: at(0, 0),
      radius: 0.85 * half,
      ink: { ...glowInk(glow, 0.75 * strength), pattern: 'halo' },
    },
    {
      kind: 'ring',
      center: at(0, 0, 0.001),
      radius: 0.52 * half,
      thickness: 0.06,
      ink: glowInk(glow, 0.28 * strength),
    },
  );
  // The arc crosses the cell and forks once past its middle.
  const arc: Vec3[] = [];
  const fork: Vec3[] = [];
  const steps = 18;
  for (let i = 0; i <= steps; i++) {
    const u = -0.92 + (1.84 * i) / steps;
    const v = 0.52 * jag(u * 5, frame) + 0.16 * jag(u * 11, frame + 2);
    arc.push(at(u, v, 0.003));
    if (u > -0.12) fork.push(at(u, v + 0.56 * (u + 0.12) + 0.1 * jag(u * 13, frame + 8), 0.003));
  }
  for (const path of [arc, fork]) {
    if (path.length < 2) continue;
    draws.push(
      {
        kind: 'polyline',
        points: path,
        closed: false,
        width: 0.3,
        ink: glowInk(glow, strength * (0.35 + 0.65 * discharge)),
      },
      {
        kind: 'polyline',
        points: path,
        closed: false,
        width: 0.06,
        ink: glowInk(core, strength * (0.23 + 0.77 * discharge)),
      },
    );
  }
  return draws;
}

function pillarStrike(tile: RaidHazardTile, glow: Rgb, core: Rgb, jag: ReturnType<typeof jagger>) {
  const draws: Draw[] = [];
  const frame = 7 * Math.floor(tile.age / 3);
  const strike = tile.strike ? 1 : 0;
  const { strength } = tile;
  const outsideLeft = (tile.bankEdges & 1) !== 0;
  const outsideRight = (tile.bankEdges & 2) !== 0;
  const height = pillarArt.heightMetres * tile.heightScale;
  const base = ground;
  const point = (u: number, h: number): Vec3 => ({
    x: tile.x + u * half,
    y: base + h * height,
    z: tile.z,
  });
  const across = (reach: number): Vec3 => ({ x: reach, y: 0, z: 0 });
  /**
   * An upright ribbon through `u(h)`, `reach` metres to each side, up to `top` of the column.
   * It narrows to a point over its last part, as the light thins out.
   */
  const column = (u: (h: number) => number, reach: number, top: number, ink: Ink) => {
    const points: Vec3[] = [];
    const offsets: Vec3[] = [];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const h = (top * i) / steps;
      points.push(point(u(h), h));
      offsets.push(across(reach * (1 - smoothBetween(0.7 * top, top, h))));
    }
    draws.push({
      kind: 'polyline',
      points,
      offsets,
      closed: false,
      width: 2 * reach,
      ink,
    });
  };

  if (tile.laneTell) {
    // A thin stem over a pale oval marks a file that will strike along the road.
    const stem = mixRgb(glow, core, 0.45);
    column(
      (h) => 0.025 * jag(6 * h, frame),
      0.11 * half,
      0.8,
      glowInk(stem, 0.3 + 0.16 * strength),
    );
    draws.push(
      {
        kind: 'disc',
        center: { x: tile.x, y: ground, z: tile.z },
        radius: 0.6 * half,
        ink: {
          ...glowInk(scaleRgb(mixRgb(core, [1, 1, 1], 0.58), 1.34), 0.68 + 0.3 * strength),
          pattern: 'halo',
        },
      },
      {
        kind: 'ring',
        center: { x: tile.x, y: ground + 0.001, z: tile.z },
        radius: 0.74 * half,
        thickness: 0.05,
        ink: glowInk(mixRgb(glow, core, 0.25), 0.3),
      },
    );
    return draws;
  }

  const widthScale = tile.strike ? 1 : pillarArt.warningWidthScale;
  const alpha = (strength + 0.16 * (1 - strike)) * (tile.outline ? 0.55 : 1);
  const trunk = (h: number) =>
    widthScale *
    (0.14 * jag(h * 7, frame) + 0.07 * jag(h * 19, frame + 15)) *
    smoothBetween(0, 0.15, h);
  // A blue column has a violet fringe; a zigzag one keeps its yellow-green glow.
  const blue = glow[2] - glow[0] > 0.5;
  const corona: Rgb = blue ? [0.08, 0.38, 1] : scaleRgb(glow, 1.45);
  const strand: Rgb = blue ? [0.64, 0.25, 1] : glow;
  const top = 0.9;
  // The halo falls off in nested layers instead of a hard-edged sheet.
  for (const [reach, share] of [
    [0.62, 0.07],
    [0.4, 0.09],
    [0.22, 0.14],
  ] as const)
    column((h) => 0.4 * trunk(h), reach * half * widthScale, top, glowInk(corona, share * alpha));
  column(
    (h) => trunk(h) + widthScale * (0.15 + 0.18 * jag(13 * h, frame + 7)),
    0.025 * half,
    top,
    glowInk(strand, 0.54 * alpha),
  );
  column(
    (h) => trunk(h) + widthScale * (-0.21 + 0.13 * jag(19 * h, frame + 9)),
    0.022 * half,
    top,
    glowInk(strand, 0.37 * alpha),
  );
  column(trunk, 0.09 * half * widthScale, top, glowInk(mixRgb(glow, core, 0.5), 0.7 * alpha));
  column(trunk, 0.035 * half * widthScale, top, glowInk(core, Math.min(1, 1.27 * alpha)));

  // A short upright spark at each exposed end marks the bank's depth without painting the road.
  const sparkReach = 0.68;
  for (const side of [-1, 1]) {
    if (side < 0 ? !outsideLeft : !outsideRight) continue;
    const edge = tile.x + side * (half - 0.08 * width);
    for (const end of [-1, 1]) {
      const z = tile.z + (end * depth) / 2;
      const spark: Vec3[] = [];
      for (let i = 0; i <= 4; i++) {
        const h = i / 4;
        const lean = side * (0.92 - 1.35 * h + 0.35 * jag(h * 5, frame)) * 0.08 * width;
        spark.push({ x: edge + lean, y: base + 0.14 + h * sparkReach, z });
      }
      draws.push({
        kind: 'polyline',
        points: spark,
        offsets: spark.map(() => across(0.03)),
        closed: false,
        width: 0.06,
        ink: glowInk(mixRgb(glow, core, 0.6), (0.34 + 0.21 * strike) * strength),
      });
    }
  }

  // The contact on the road: a footprint, or the outline that comes before the strike.
  const contact = mixRgb(glow, core, 0.76);
  if (tile.outline) {
    for (const side of [-1, 1]) {
      if (side < 0 ? !outsideLeft : !outsideRight) continue;
      for (const end of [-1, 1]) {
        const corner = (u: number, v: number): Vec3 => ({
          x: tile.x + side * u * half,
          y: ground + 0.002,
          z: tile.z + end * v * (depth / 2),
        });
        draws.push({
          kind: 'polyline',
          points: [corner(0.65, 0.93), corner(0.94, 0.93), corner(0.94, 0.65)],
          closed: false,
          width: 0.07,
          ink: glowInk(contact, 0.84 * 0.62),
        });
      }
    }
  } else if (tile.footprint) {
    draws.push(
      {
        kind: 'disc',
        center: { x: tile.x, y: ground, z: tile.z },
        radius: 0.5 * half,
        ink: { ...glowInk(core, strength + 0.2 * (1 - strike)), pattern: 'halo' },
      },
      {
        kind: 'ring',
        center: { x: tile.x, y: ground + 0.001, z: tile.z },
        radius: 0.46 * half,
        thickness: 0.06,
        ink: glowInk(glow, 0.25 * (strength + 0.2 * (1 - strike))),
      },
    );
  }
  draws.push({
    kind: 'disc',
    center: { x: tile.x, y: ground + 0.003, z: tile.z },
    radius: 0.28 * half,
    ink: { ...glowInk(mixRgb(glow, core, 0.5), alpha), pattern: 'halo' },
  });
  return draws;
}

/** The boss's lightning as shared draws. */
export function raidHazardDraws({
  view,
  subtick,
  endingTicks,
  reducedMotion,
}: Pick<RaidPresentationFrame, 'view' | 'subtick' | 'endingTicks' | 'reducedMotion'>): Draw[] {
  const tiles = raidHazardTiles(
    view.hazard,
    subtick,
    endingTicks === undefined ? subtick : 0,
    reducedMotion,
  );
  const draws: Draw[] = [];
  for (const tile of tiles) {
    const palette = tile.green ? zigzag : straight;
    const jag = jagger(tile.seed);
    draws.push(
      ...(tile.pillar ? pillarStrike : groundStrike)(tile, palette.glow, palette.core, jag),
    );
  }
  return draws;
}
