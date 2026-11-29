import {
  RAID_COUNTERS,
  RAID_ELECTRIC_GRID,
  RAID_LIGHTNING,
} from '../../../content/raid/arena/boss-lightning.ts';
import { RAID_ROAD_WIDTH, ROUND_TICKS, WAGON, raidRunLimitX } from '../raid-rules.ts';
import { RAID_FRONT_Z, RAID_REAR_Z, raidRoadTravel } from '../movement/runner-motion.ts';
import {
  RAID_ADVANCING_LIGHTNING_VERSION,
  RAID_BOSS_PATTERN_VERSION,
  RAID_REFLECTING_LIGHTNING_VERSION,
  RAID_RULES_VERSION,
} from '../raid-version.ts';
import type { RaidPoint, RaidRunner } from '../raid-view.ts';

export { RAID_COUNTERS, RAID_ELECTRIC_GRID };

const columnAt = (x: number) => Math.floor((x + RAID_ROAD_WIDTH / 2) / RAID_ELECTRIC_GRID.width);

export interface RaidCounterCell extends Readonly<RaidPoint> {
  readonly column: number;
  readonly row: number;
  readonly phase: 'warning' | 'impact';
  readonly ticks: number;
  readonly green?: boolean;
  readonly launchWarning?: true;
}
export interface RaidCounter {
  readonly startedAt: number;
  readonly kind: keyof typeof RAID_COUNTERS;
  readonly zigzag: boolean;
  readonly cells: readonly RaidCounterCell[];
  readonly casts?: readonly { readonly startsAt: number; readonly green: boolean }[];
  readonly pattern?: 'lane' | 'flank' | 'row' | 'longitudinal' | 'split' | 'crossing' | 'gate';
  readonly green?: boolean;
  readonly activeTicks?: number;
  readonly windupTicks?: number;
  readonly advancing?: true;
  readonly outlinedWarnings?: true;
}

export function raidElectricRowZ(row: number, tick: number) {
  return WAGON.z + row * RAID_ELECTRIC_GRID.depth - raidRoadTravel(tick);
}
export function raidElectricColumnX(column: number) {
  return (column - (RAID_ELECTRIC_GRID.columns - 1) / 2) * RAID_ELECTRIC_GRID.width;
}

export function inElectricCell(cell: RaidPoint, point: RaidPoint) {
  const dx = point.x - cell.x;
  const dz = point.z - cell.z;
  const halfX = RAID_ELECTRIC_GRID.width / 2;
  const halfZ = RAID_ELECTRIC_GRID.depth / 2;
  return dx >= -halfX && dx < halfX && dz >= -halfZ && dz < halfZ;
}

interface Discharge extends Omit<RaidCounter, 'cells'> {
  path: {
    columns: readonly number[];
    row: number;
    warningAt: number;
    wave?: number;
    green?: boolean;
    launch?: true;
  }[];
}

function dischargeCasts({ path, green, zigzag }: Discharge) {
  const starts = new Map<number, { startsAt: number; green: boolean }>();
  for (const entry of path) {
    const wave = entry.wave ?? 0;
    if (!starts.has(wave))
      starts.set(wave, { startsAt: entry.warningAt, green: entry.green ?? green ?? zigzag });
  }
  return [...starts.values()];
}

const rowAt = (z: number, tick: number) =>
  Math.round((z - WAGON.z + raidRoadTravel(tick)) / RAID_ELECTRIC_GRID.depth);
const columnRun = (first: number, span: number) =>
  Array.from({ length: span }, (_, i) => first + i);

function reflectingColumns(
  starts: readonly [number, number?],
  span: number,
  direction: number,
  min = 0,
  max = RAID_ELECTRIC_GRID.columns - 1,
) {
  let [left, right] = starts;
  let leftStep = direction;
  let rightStep = -direction;
  const beyondWall = (first: number) => first < min || first + span - 1 > max;
  return () => {
    const columns = columnRun(left, span);
    if (beyondWall(left + leftStep)) leftStep = -leftStep;
    if (right !== undefined) {
      columns.push(...columnRun(right, span));
      if (beyondWall(right + rightStep)) rightStep = -rightStep;
      // Check the swept step so adjacent tracks reflect instead of trading places.
      if (left + leftStep + span > right + rightStep) {
        leftStep = -leftStep;
        rightStep = -rightStep;
      }
      right += rightStep;
    }
    left += leftStep;
    return columns;
  };
}

function travellingRows(
  tick: number,
  kind: Discharge['kind'],
  columnsForRow: (index: number) => readonly number[],
  ticksPerRow: number = RAID_LIGHTNING.ticksPerRow,
): Discharge['path'] {
  const { windup } = RAID_COUNTERS[kind];
  const rearEdge = RAID_REAR_Z - RAID_ELECTRIC_GRID.depth / 2;
  // Windup is attached to the same patch of road as the later strike.
  const firstImpact = tick + windup;
  let row = rowAt(RAID_FRONT_Z, firstImpact);
  const path: Discharge['path'] = [];
  for (
    let warningAt = tick;
    raidElectricRowZ(row, warningAt + windup) >= rearEdge;
    warningAt += ticksPerRow
  ) {
    path.push({
      columns: columnsForRow(path.length),
      row,
      warningAt,
      ...(!path.length && { launch: true }),
    });
    row--;
  }
  return path;
}

function advancingDischarge(discharge: Discharge, cadence: number): Discharge {
  // Keep each flash on its own tile long enough for the road to carry it to the next tile's edge.
  const activeTicks = Math.max(RAID_COUNTERS[discharge.kind].active, cadence + 1);
  return { ...discharge, activeTicks, advancing: true };
}

// The travelling attacks also reproduce the complete v39–43 schedule for saved matches.
function travellingDischarge(
  tick: number,
  turn: number,
  targetX: number,
  rulesVersion: number,
): Discharge {
  const kind = turn % 2 === 0 ? 'low' : 'pillar';
  const zigzag = tick >= ROUND_TICKS * RAID_LIGHTNING.zigzagFromRoundFraction;
  const { columns } = RAID_ELECTRIC_GRID;
  const { pillarBanks } = RAID_LIGHTNING;
  const bank = pillarBanks[Math.floor(turn / 2) % pillarBanks.length]!;
  const span = kind === 'low' ? 1 : bank.span;
  const useRunnerLanes =
    kind === 'low' && !(zigzag && rulesVersion >= RAID_REFLECTING_LIGHTNING_VERSION);
  const limit = raidRunLimitX(rulesVersion);
  const left = useRunnerLanes ? columnAt(-limit) : 0;
  const right = useRunnerLanes ? columnAt(limit) : columns - span;
  // Pillar banks alternate flanks. The open side can be read from the first row.
  const bankStart = bank.side === 'left' ? left : right;
  const firstColumn =
    kind === 'pillar' ? bankStart : Math.min(right, Math.max(left, columnAt(targetX)));
  const direction = turn % 4 < 2 ? 1 : -1;
  const staticColumns = columnRun(firstColumn, span);
  const nextColumns = zigzag
    ? reflectingColumns([firstColumn], span, direction, left, right + span - 1)
    : () => staticColumns;
  const path = travellingRows(tick, kind, nextColumns);
  return { startedAt: tick, kind, zigzag, path };
}

function roadFormation(
  tick: number,
  turn: number,
  target: RaidPoint,
  rulesVersion: number,
): Discharge {
  const volley = Math.floor(turn / 2);
  const kind = turn % 2 === 0 ? 'low' : 'pillar';
  const formation =
    kind === 'low'
      ? RAID_LIGHTNING.lowFormations[volley % RAID_LIGHTNING.lowFormations.length]!
      : RAID_LIGHTNING.pillarFormations[volley % RAID_LIGHTNING.pillarFormations.length]!;
  const late = ROUND_TICKS * RAID_LIGHTNING.zigzagFromRoundFraction;
  const startsZigzag = tick >= late && tick - 2 * RAID_LIGHTNING.attackIntervalTicks < late;
  const restored = rulesVersion >= RAID_BOSS_PATTERN_VERSION;
  const reflects = rulesVersion >= RAID_REFLECTING_LIGHTNING_VERSION;
  if (formation === 'lane' || formation === 'bank' || startsZigzag) {
    const travelling = travellingDischarge(tick, turn, target.x, rulesVersion);
    const discharge = { ...travelling, pattern: 'lane', green: travelling.zigzag } as const;
    return restored ? advancingDischarge(discharge, RAID_LIGHTNING.ticksPerRow) : discharge;
  }
  const timing = RAID_COUNTERS[kind];
  const impact = tick + timing.windup;
  const path: Discharge['path'] = [];
  const base = { startedAt: tick, kind, zigzag: false, path } as const;
  if (formation === 'longitudinal') {
    // Each pair of longitudinal files appears at every depth at once; preserve the gaps between them.
    const { windupTicks, intervalTicks, columns } = RAID_LIGHTNING.longitudinalWaves;
    columns.forEach((lanes, wave) => {
      const warningAt = tick + wave * intervalTicks;
      const front = rowAt(RAID_FRONT_Z, warningAt + windupTicks);
      const rear = rowAt(RAID_REAR_Z, warningAt);
      for (let row = front; row >= rear; row--) path.push({ columns: lanes, row, warningAt, wave });
    });
    return { ...base, pattern: 'longitudinal', windupTicks };
  }
  // Some formations appear directly in the running field, then travel with the paving.
  const row = rowAt(target.z, impact);
  const lanes = RAID_LIGHTNING.columns;
  if (formation === 'halves' && restored) {
    // The second bank starts on the other side while the first is still on the road.
    const first = travellingRows(tick, kind, () => lanes.left);
    const followup = travellingRows(
      tick + RAID_LIGHTNING.advancingHalfWaveDelay,
      kind,
      () => lanes.right,
    );
    const waves = [...first, ...followup.map((entry) => ({ ...entry, wave: 1 }))];
    waves.sort((a, b) => a.warningAt - b.warningAt);
    return advancingDischarge(
      { ...base, path: waves, pattern: 'flank' },
      RAID_LIGHTNING.ticksPerRow,
    );
  }
  if (formation === 'halves' || formation === 'pairAndEdge') {
    const halves = formation === 'halves';
    const { intervalTicks, activeTicks } = halves
      ? RAID_LIGHTNING.halfRoadWaves
      : RAID_LIGHTNING.pairAndEdgeWaves;
    path.push({ columns: halves ? lanes.left : lanes.pair, row, warningAt: tick });
    path.push({
      columns: halves ? lanes.right : lanes.fourAndOne,
      row: rowAt(target.z, impact + intervalTicks),
      warningAt: tick + intervalTicks,
      wave: 1,
    });
    return { ...base, pattern: halves ? 'flank' : 'row', activeTicks };
  }
  if (reflects && (formation === 'crossing' || formation === 'gate')) {
    const starts = formation === 'crossing' ? ([lanes.crossingStart] as const) : lanes.gate[0];
    const greenPath = travellingRows(tick, kind, reflectingColumns(starts, 1, 1));
    if (formation === 'gate') {
      const followup = travellingRows(
        tick + RAID_LIGHTNING.gateFollowupDelayTicks,
        kind,
        () => lanes.five,
      );
      greenPath.push(...followup.map((entry) => ({ ...entry, wave: 1, green: false })));
      greenPath.sort((a, b) => a.warningAt - b.warningAt);
    }
    return advancingDischarge(
      { ...base, path: greenPath, pattern: formation, green: true, zigzag: true },
      RAID_LIGHTNING.ticksPerRow,
    );
  }
  if (formation === 'crossing') {
    const start = lanes.crossingStart;
    const targetColumn = Math.max(
      start,
      Math.min(RAID_ELECTRIC_GRID.columns - 1, columnAt(target.x)),
    );
    const crossingRow = rowAt(target.z, impact + (targetColumn - start) * timing.active);
    for (let column = start; column < RAID_ELECTRIC_GRID.columns; column++) {
      path.push({
        columns: [column],
        row: crossingRow,
        warningAt: tick + (column - start) * timing.active,
      });
    }
    return { ...base, pattern: 'crossing', green: true };
  }
  if (formation === 'gate') {
    const gateRow = rowAt(target.z, impact + timing.active);
    const gates = lanes.gate;
    gates.forEach((columns, i) =>
      path.push({ columns, row: gateRow, warningAt: tick + i * timing.active }),
    );
    // The blue bank follows behind the green pair and is visible while the near pillars are lit.
    path.push({
      columns: lanes.five,
      row: gateRow + RAID_LIGHTNING.gateFollowupRows,
      warningAt: tick + gates.length * timing.active,
      green: false,
      wave: 1,
    });
    return { ...base, pattern: 'gate', green: true };
  }
  const split = kind === 'low' ? lanes.lowSplit : lanes.pillarSplit;
  const columns =
    formation === 'row'
      ? columnRun(0, RAID_ELECTRIC_GRID.columns)
      : formation === 'split'
        ? split
        : lanes[formation];
  const pattern =
    formation === 'left' || formation === 'right'
      ? 'flank'
      : formation === 'split'
        ? 'split'
        : 'row';
  const green = kind === 'low' && formation !== 'row';
  // On v53 the full-width ground wave and the rightmost bank used one stationary road tile.
  if (
    restored ||
    (rulesVersion >= RAID_ADVANCING_LIGHTNING_VERSION &&
      formation !== 'row' &&
      formation !== 'rightThree')
  ) {
    const lateSplit = kind === 'low' && formation === 'split' && tick >= late;
    const zigzag = reflects ? green && !lateSplit : lateSplit;
    const rows = !reflects && lateSplit ? RAID_LIGHTNING.legacyLowCrossingRows : [columns];
    const span = formation === 'split' ? columns.length / 2 : columns.length;
    const starts: readonly [number, number?] =
      formation === 'split' ? [columns[0]!, columns[span]!] : [columns[0]!];
    const nextColumns =
      reflects && zigzag
        ? reflectingColumns(starts, span, formation === 'right' ? -1 : 1)
        : (index: number) => rows[index % rows.length]!;
    const cadence = kind === 'pillar' ? timing.active : RAID_LIGHTNING.ticksPerRow;
    const discharge: Discharge = {
      ...base,
      pattern,
      zigzag,
      green: green && !lateSplit,
      path: travellingRows(tick, kind, nextColumns, cadence),
    };
    return restored ? advancingDischarge(discharge, cadence) : discharge;
  }
  path.push({ columns, row, warningAt: tick });
  return { ...base, pattern, green, activeTicks: RAID_LIGHTNING.rowLifetimeTicks };
}

export class RaidBoss {
  readonly #rulesVersion: number;
  #discharge: Discharge | null = null;
  #counter: RaidCounter | null = null;
  readonly #struck = new Set<number>();

  constructor(rulesVersion = RAID_RULES_VERSION) {
    this.#rulesVersion = rulesVersion;
  }

  get counter() {
    return this.#counter;
  }

  step(
    tick: number,
    runners: readonly RaidRunner[],
    height: (r: RaidRunner) => number,
    hit: (slot: number, damage: number, stunTicks: number) => void,
  ) {
    const { firstWarningTick, attackIntervalTicks } = RAID_LIGHTNING;
    if (tick >= firstWarningTick && (tick - firstWarningTick) % attackIntervalTicks === 0) {
      const turn = (tick - firstWarningTick) / attackIntervalTicks;
      const alive = runners.filter((r) => !r.respawn);
      if (alive.length) {
        const volley = Math.floor(turn / 2);
        const target =
          alive.find((r) => r.slot === volley % runners.length) ?? alive[volley % alive.length]!;
        const discharge =
          this.#rulesVersion >= 44
            ? roadFormation(tick, turn, target, this.#rulesVersion)
            : travellingDischarge(tick, turn, target.x, this.#rulesVersion);
        this.#discharge = { ...discharge, casts: dischargeCasts(discharge) };
        this.#struck.clear();
      }
    }
    if (!this.#discharge) return;
    const { path, ...counter } = this.#discharge;
    const { kind } = counter;
    const { damage, stunTicks } = RAID_COUNTERS[kind];
    const windup = counter.windupTicks ?? RAID_COUNTERS[kind].windup;
    const active = counter.activeTicks ?? RAID_COUNTERS[kind].active;
    const cells: RaidCounterCell[] = [];
    const live: { cell: RaidCounterCell; wave: number }[] = [];
    for (const { columns, row, warningAt, wave = 0, green, launch } of path) {
      const age = tick - warningAt;
      if (age < 0) break;
      if (age >= windup + active) continue;
      const warning = age < windup;
      const phase = warning ? 'warning' : 'impact';
      const ticks = (warning ? windup : windup + active) - age;
      const z = raidElectricRowZ(row, tick);
      for (const column of columns) {
        const cell: RaidCounterCell = {
          column,
          row,
          x: raidElectricColumnX(column),
          z,
          phase,
          ticks,
          ...(green === undefined ? {} : { green }),
          ...(counter.advancing && warning && launch && { launchWarning: true }),
        };
        cells.push(cell);
        if (!warning) live.push({ cell, wave });
      }
    }
    if (!cells.length) {
      this.#counter = null;
      if (tick >= path[path.length - 1]!.warningAt) this.#discharge = null;
      return;
    }
    this.#counter = {
      ...counter,
      cells,
      ...(this.#rulesVersion >= RAID_BOSS_PATTERN_VERSION && { outlinedWarnings: true }),
    };
    for (const r of runners) {
      if (r.respawn || (kind === 'low' && height(r) >= RAID_LIGHTNING.lowJumpClearance)) continue;
      for (const { cell, wave } of live) {
        const hitId = wave * runners.length + r.slot;
        if (this.#struck.has(hitId) || !inElectricCell(cell, r)) continue;
        this.#struck.add(hitId);
        hit(r.slot, damage, stunTicks);
      }
    }
  }
}
