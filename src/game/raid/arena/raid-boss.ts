import {
  RAID_COUNTERS,
  RAID_ELECTRIC_GRID,
  RAID_LIGHTNING,
} from '../../../content/raid/arena/boss-lightning.ts';
import { RAID_ROAD_WIDTH, RAID_RUN_LIMIT_X, ROUND_TICKS, WAGON } from '../raid-rules.ts';
import { RAID_FRONT_Z, RAID_REAR_Z, raidRoadTravel } from '../movement/runner-motion.ts';
import {
  RAID_ADVANCING_LIGHTNING_VERSION,
  RAID_BOSS_PATTERN_VERSION,
  RAID_RULES_VERSION,
} from '../raid-version.ts';
import type { RaidPoint, RaidRunner } from '../raid-view.ts';

export { RAID_COUNTERS, RAID_ELECTRIC_GRID };

const columnAt = (x: number) => Math.floor((x + RAID_ROAD_WIDTH / 2) / RAID_ELECTRIC_GRID.width);
// A single low arc must stay on a lane the runner can reach. Pillar banks can extend to the rails.
const leftRunColumn = columnAt(-RAID_RUN_LIMIT_X);
const rightRunColumn = columnAt(RAID_RUN_LIMIT_X);

export interface RaidCounterCell extends Readonly<RaidPoint> {
  readonly column: number;
  readonly row: number;
  readonly phase: 'warning' | 'impact';
  readonly ticks: number;
  readonly green?: boolean;
}
export interface RaidCounter {
  readonly startedAt: number;
  readonly kind: keyof typeof RAID_COUNTERS;
  readonly zigzag: boolean;
  readonly cells: readonly RaidCounterCell[];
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
  }[];
}

const rowAt = (z: number, tick: number) =>
  Math.round((z - WAGON.z + raidRoadTravel(tick)) / RAID_ELECTRIC_GRID.depth);
const columnRun = (first: number, span: number) =>
  Array.from({ length: span }, (_, i) => first + i);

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
    path.push({ columns: columnsForRow(path.length), row, warningAt });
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
function travellingDischarge(tick: number, turn: number, targetX: number): Discharge {
  const kind = turn % 2 === 0 ? 'low' : 'pillar';
  const zigzag = tick >= ROUND_TICKS * RAID_LIGHTNING.zigzagFromRoundFraction;
  const { columns } = RAID_ELECTRIC_GRID;
  const { pillarBanks } = RAID_LIGHTNING;
  const bank = pillarBanks[Math.floor(turn / 2) % pillarBanks.length]!;
  const span = kind === 'low' ? 1 : bank.span;
  const left = kind === 'low' ? leftRunColumn : 0;
  const right = kind === 'low' ? rightRunColumn : columns - span;
  // Pillar banks alternate flanks. The open side can be read from the first row.
  const bankStart = bank.side === 'left' ? left : right;
  let firstColumn =
    kind === 'pillar' ? bankStart : Math.min(right, Math.max(left, columnAt(targetX)));
  let direction = turn % 4 < 2 ? 1 : -1;
  const path = travellingRows(tick, kind, () => {
    const lanes = columnRun(firstColumn, span);
    if (zigzag) {
      if (firstColumn + direction < left || firstColumn + direction > right) direction *= -1;
      firstColumn += direction;
    }
    return lanes;
  });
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
  if (formation === 'lane' || formation === 'bank' || startsZigzag) {
    const travelling = travellingDischarge(tick, turn, target.x);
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
    const crossing = kind === 'low' && formation === 'split' && tick >= late;
    const rows = crossing ? RAID_LIGHTNING.lowCrossingRows : [columns];
    const cadence = kind === 'pillar' ? timing.active : RAID_LIGHTNING.ticksPerRow;
    const discharge: Discharge = {
      ...base,
      pattern,
      zigzag: crossing,
      green: green && !crossing,
      path: travellingRows(tick, kind, (index) => rows[index % rows.length]!, cadence),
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
        this.#discharge =
          this.#rulesVersion >= 44
            ? roadFormation(tick, turn, target, this.#rulesVersion)
            : travellingDischarge(tick, turn, target.x);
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
    for (const { columns, row, warningAt, wave = 0, green } of path) {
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
