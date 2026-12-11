import assert from 'node:assert/strict';
import test from 'node:test';
import { raidHazardDraws, raidHazardTiles } from '#presentation/raid/raid-hazard.ts';
import {
  RaidBoss,
  RAID_COUNTERS,
  RAID_ELECTRIC_GRID,
  raidElectricRowStepTicks,
} from '#game/raid/arena/raid-boss.ts';
import { RaidMatch, raidRoadTravel } from '#game/raid/raid-match.ts';
import { RAID_LIGHTNING } from '#content/raid/arena/boss-lightning.ts';

const { width, depth } = RAID_ELECTRIC_GRID;

test('electric tells follow road cells and switch between ground arcs and pillars', () => {
  const cells = [
    { row: 10, column: 2, x: 0, z: 1.5, phase: 'impact', ticks: 3 },
    { row: 11, column: 3, x: width, z: 1.5 + depth, phase: 'warning', ticks: 10 },
  ];
  const counter = { kind: 'low', startedAt: 20, zigzag: false, cells };
  const arcs = raidHazardTiles(counter, 0.5);
  assert.deepEqual(
    arcs.map((tile) => [tile.x, tile.z, tile.pillar]),
    cells.map((cell) => [cell.x, cell.z - raidRoadTravel(0.5), false]),
  );

  // A pillar wave without a pattern tells only its next strike, and has no ground contact.
  const warnings = cells.map((cell) => ({ ...cell, phase: 'warning' })).reverse();
  const tell = raidHazardTiles({ ...counter, kind: 'pillar', cells: warnings }, 0.75);
  assert.equal(tell.length, 1);
  assert.ok(tell[0].pillar && !tell[0].strike && !tell[0].footprint);
  assert.equal(tell[0].z, cells[0].z - raidRoadTravel(0.75));
  assert.ok(tell[0].heightScale < 1);
  const strikes = raidHazardTiles({ ...counter, kind: 'pillar' }, 0.75);
  assert.equal(strikes.length, 1);
  assert.ok(strikes[0].strike && strikes[0].heightScale === 1);

  // Motion reduction keeps the footprint still while the road passes under it.
  const wave = { ...counter, kind: 'pillar' };
  const [still] = raidHazardTiles(wave, 0.25, 0.25, true);
  const [later] = raidHazardTiles(wave, 0.9, 0.9, true);
  assert.equal(later.age, still.age);
  assert.equal(later.z, cells[0].z - raidRoadTravel(0.9));
  assert.notEqual(raidHazardTiles(wave, 0.9)[0].age, still.age);

  assert.deepEqual(raidHazardTiles(null, 0), []);
  assert.equal(raidHazardTiles({ ...counter, cells: cells.slice(0, 1) }, 0.75).length, 1);
});

test('road formations show every pillar in the next simultaneous tell and leave the gate open beside live strikes', () => {
  const cell = (row, column, phase, ticks) => ({
    row,
    column,
    phase,
    ticks,
    x: column * width,
    z: row * depth,
  });
  const cells = [
    cell(1, 2, 'warning', 15), // Later in the sweep, on the same row.
    cell(1, 1, 'warning', 3),
    cell(1, 1, 'impact', 6), // Still live when the return sweep warns here.
    cell(1, 6, 'impact', 6),
    cell(1, 5, 'warning', 3),
    { ...cell(0, 2, 'warning', 3), green: false }, // Blue follow-up on a second road row.
    { ...cell(0, 3, 'warning', 3), green: false },
  ];
  const tiles = raidHazardTiles(
    { kind: 'pillar', pattern: 'gate', zigzag: true, startedAt: 1, cells },
    0,
  );
  assert.ok(tiles.every((tile) => tile.pillar && tile.footprint));
  for (const tile of tiles) assert.equal(tile.green, tile.z !== 0);
  assert.deepEqual(
    tiles.map((tile) => [tile.row, tile.column, Number(tile.strike), tile.bankEdges]),
    [
      [1, 1, 1, 3],
      [1, 6, 1, 3], // Neither border of the safe gap is joined.
      [1, 5, 0, 3],
      [0, 2, 0, 1],
      [0, 3, 0, 2],
    ],
  );
  const single = raidHazardTiles(
    {
      kind: 'pillar',
      pattern: 'row',
      zigzag: false,
      startedAt: 90,
      cells: [cell(2, 4, 'impact', 8)],
    },
    0,
  );
  assert.equal(single.length, 1);
});

test('advancing lightning shows each launch and flashes on its current road tile', () => {
  function check(wave, visible) {
    const tiles = raidHazardTiles(wave, 0.5);
    assert.equal(tiles.length, visible.length);
    for (const [i, tile] of tiles.entries()) {
      const cell = visible[i];
      const strike = cell.phase === 'impact';
      assert.equal(tile.pillar, wave.kind === 'pillar');
      assert.equal(tile.x, cell.x);
      assert.ok(Math.abs(tile.z - (cell.z - raidRoadTravel(0.5))) < 1e-9);
      assert.equal(tile.outline, !strike);
      assert.equal(tile.green, Boolean(cell.green ?? wave.green));
      if (wave.kind === 'pillar') {
        const neighbour = (side) =>
          visible.some(
            (c) => c.row === cell.row && c.phase === cell.phase && c.column === cell.column + side,
          );
        assert.equal(tile.bankEdges, Number(!neighbour(-1)) + 2 * Number(!neighbour(1)));
      }
    }
  }

  const { firstWarningTick, attackIntervalTicks } = RAID_LIGHTNING;
  for (const [turn, kind, delay] of [
    [8, 'low', 0],
    [11, 'pillar', 0],
    [5, 'pillar', RAID_LIGHTNING.gateFollowupDelayTicks],
    [15, 'pillar', RAID_LIGHTNING.advancingHalfWaveDelay],
  ]) {
    const boss = new RaidBoss();
    const combatants = new RaidMatch().combatants;
    const start = firstWarningTick + turn * attackIntervalTicks;
    const { windup } = RAID_COUNTERS[kind];
    const ticksPerRow = raidElectricRowStepTicks(kind);
    const lastSample = windup + delay + 2 * ticksPerRow;
    const samples = new Set([0, 1 + ticksPerRow, delay, windup, windup + delay + 2, lastSample]);
    const launchRows = new Map();
    for (let offset = 0; offset <= lastSample; offset++) {
      boss.step(
        start + offset,
        combatants,
        () => 0,
        () => {},
      );
      if (!samples.has(offset)) continue;
      const wave = boss.counter;
      assert.ok(wave.advancing);
      if (offset === 0 || offset === delay) {
        // The follow-up starts on the farthest newly scheduled row.
        const fresh = wave.cells.filter(
          (cell) => cell.phase === 'warning' && cell.ticks === windup,
        );
        launchRows.set(offset, Math.max(...fresh.map((cell) => cell.row)));
      }
      const visible = wave.cells.filter(
        (cell) =>
          cell.phase === 'impact' || cell.row === launchRows.get(offset + cell.ticks - windup),
      );
      assert.ok(visible.length);
      if (turn === 5 && offset === windup + delay + 2)
        assert.deepEqual(
          new Set(visible.map((c) => c.green ?? wave.green)),
          new Set([true, false]),
        );
      check(wave, visible);
    }
  }
});

test('the lightning draws only shared primitives, lit by addition, on and above its cells', () => {
  const cell = (column, phase, ticks, extra = {}) => ({
    row: 3,
    column,
    phase,
    ticks,
    x: (column - 3.5) * width,
    z: 12,
    ...extra,
  });
  const frame = (hazard, reducedMotion = false) => ({
    view: { hazard },
    subtick: 0.4,
    endingTicks: undefined,
    reducedMotion,
  });
  const waves = [
    {
      kind: 'low',
      startedAt: 0,
      zigzag: false,
      cells: [cell(2, 'impact', 3), cell(3, 'warning', 9)],
    },
    {
      kind: 'low',
      startedAt: 0,
      zigzag: true,
      outlinedWarnings: true,
      cells: [cell(2, 'warning', 9)],
    },
    {
      kind: 'pillar',
      startedAt: 0,
      zigzag: false,
      pattern: 'row',
      cells: [cell(2, 'impact', 3), cell(3, 'impact', 3)],
    },
    {
      kind: 'pillar',
      startedAt: 0,
      zigzag: false,
      pattern: 'longitudinal',
      cells: [cell(4, 'warning', 6)],
    },
    {
      kind: 'pillar',
      startedAt: 0,
      zigzag: true,
      outlinedWarnings: true,
      advancing: true,
      cells: [cell(5, 'warning', 6, { launchWarning: true })],
    },
  ];
  for (const wave of waves) {
    const draws = raidHazardDraws(frame(wave));
    assert.ok(draws.length, wave.kind);
    for (const draw of draws) {
      assert.notEqual(draw.kind, 'custom');
      assert.equal(draw.ink.blend, 'add');
      assert.match(draw.ink.color, /^#[0-9a-f]{6}$/);
      assert.ok(draw.ink.opacity > 0 && draw.ink.opacity <= 1);
      const points = draw.points ?? [draw.center];
      for (const point of points) {
        assert.ok(point.y > 0, 'above the road');
        assert.ok(Math.abs(point.z - (12 - raidRoadTravel(0.4))) <= depth / 2 + 1e-9);
      }
    }
  }
  // A pillar stands up from its cell; a ground strike stays on the road.
  const tallest = (draws) =>
    Math.max(...draws.flatMap((d) => (d.points ?? [d.center]).map((p) => p.y)));
  assert.ok(tallest(raidHazardDraws(frame(waves[2]))) > 5);
  assert.ok(tallest(raidHazardDraws(frame(waves[0]))) < 0.1);
  // Two pillars side by side share a bank, so only its outer ends spark.
  const sparks = (draws) =>
    draws.filter((d) => d.kind === 'polyline' && d.points.length === 5 && d.offsets).length;
  assert.equal(sparks(raidHazardDraws(frame(waves[2]))), 4);
  // Motion reduction holds a pillar's jag still between frames.
  const held = (subtick) =>
    raidHazardDraws({ ...frame(waves[2], true), subtick }).map((d) => d.points?.[3]?.x);
  assert.deepEqual(held(0.1), held(0.9));
  assert.deepEqual(raidHazardDraws(frame(undefined)), []);
});
