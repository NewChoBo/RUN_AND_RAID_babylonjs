import assert from 'node:assert/strict';
import test from 'node:test';
import { matchWithRules, bossWithRules, legacy } from '../raid-rules-fixtures.mjs';
import { RAID_LIGHTNING } from '../../src/content/raid/arena/boss-lightning.ts';
import { activeSlow, applyCrowdControl, slow } from '../../src/game/raid/combat/raid-control.ts';
import {
  RAID_COUNTERS,
  RAID_ELECTRIC_GRID,
  inElectricCell,
  raidElectricColumnX,
  raidElectricRowZ,
} from '../../src/game/raid/arena/raid-boss.ts';
import {
  RaidMatch,
  RAID_HZ,
  ROUND_TICKS,
  canUseRaidSkill,
  raidRunnerPositionAfter,
} from '../../src/game/raid/raid-match.ts';
import { RaidRound } from '../../src/game/raid/session/raid-round.ts';
import { driveRaidBots } from '../../src/game/raid/bots/raid-bots.ts';
import { RAID_ROAD_WIDTH, RAID_RUN_LIMIT_X } from '../../src/game/raid/raid-rules.ts';
import { RAID_FRONT_Z, RAID_REAR_Z } from '../../src/game/raid/movement/runner-motion.ts';
import { WAGON_BODY, wagonCenter } from '../../src/game/raid/arena/wagon.ts';
import {
  RAID_ADVANCING_LIGHTNING_VERSION,
  RAID_LANDING_IMPACT_VERSION,
  RAID_REFLECTING_LIGHTNING_VERSION,
  RAID_RILDIN_BACKSTEP_VERSION,
} from '../../src/game/raid/replay/legacy/versions.ts';

test('v53 low electricity warns and strikes on individual road cells', () => {
  const boss = bossWithRules(RAID_ADVANCING_LIGHTNING_VERSION);
  const runners = [8.4, 0, 0, -40, 0].map((z, slot) => ({
    slot,
    x: slot === 4 ? RAID_ELECTRIC_GRID.width : 0,
    z,
    respawn: 0,
  }));
  const hits = [];
  let first;
  for (let tick = 60; tick < 204; tick++) {
    boss.step(
      tick,
      runners,
      (r) => (r.slot === 2 ? 1.2 : 0),
      (slot, damage) => hits.push({ slot, tick, damage }),
    );
    const hazard = boss.counter;
    if (tick === 60) {
      assert.equal(hazard.kind, 'low');
      assert.equal(hazard.startedAt, tick);
      assert.equal(hazard.zigzag, false);
      assert.equal(hazard.cells.length, 1);
      [first] = hazard.cells;
      assert.equal(first.ticks, RAID_COUNTERS.low.windup);
    }
    if (tick < 60 + RAID_COUNTERS.low.windup) assert.deepEqual(hits, []);
    if (hazard) {
      for (const cell of hazard.cells) {
        if (cell.phase === 'warning' && cell.ticks === RAID_COUNTERS.low.windup) {
          const elapsedRows = first.row - cell.row;
          assert.equal(tick - hazard.startedAt, elapsedRows * RAID_LIGHTNING.ticksPerRow);
        }
      }
      assert.ok(
        hazard.cells.every((c) => c.x === first.x && c.z === raidElectricRowZ(c.row, tick)),
      );
      const leading = hazard.cells.find((c) => c.row === first.row);
      if (leading)
        assert.equal(leading.phase, tick < 60 + RAID_COUNTERS.low.windup ? 'warning' : 'impact');
    }
  }
  assert.deepEqual(
    hits.map((h) => h.slot),
    [0, 1, 3],
  );
  assert.ok(hits.every((h) => h.damage === RAID_COUNTERS.low.damage));
  assert.ok(hits[0].tick < hits[1].tick && hits[1].tick < hits[2].tick);
  assert.equal(first.phase, 'warning'); // A saved frame is never mutated by the next tick.
  assert.equal(boss.counter, null);
});

test('legacy pillar banks leave a safe flank and can hit airborne runners after the warning', () => {
  const boss = bossWithRules(43);
  const runners = [0, 1, 2, 3].map((slot) => ({ slot, x: 0, z: 0, respawn: slot === 3 ? 30 : 0 }));
  const hits = [];
  for (let tick = 204; tick < 348; tick++) {
    boss.step(
      tick,
      runners,
      () => 2.5,
      (slot, damage, stunTicks) => hits.push([slot, damage, stunTicks]),
    );
    if (tick === 204) {
      assert.equal(boss.counter.kind, 'pillar');
      assert.deepEqual(
        boss.counter.cells.map((c) => c.column),
        [0, 1, 2, 3, 4],
      );
      runners[1].x = 6.6;
      runners[2].x = -6.6;
    }
    if (tick < 204 + RAID_COUNTERS.pillar.windup) assert.deepEqual(hits, []);
  }
  assert.deepEqual(hits, [
    [0, RAID_COUNTERS.pillar.damage, RAID_COUNTERS.pillar.stunTicks],
    [2, RAID_COUNTERS.pillar.damage, RAID_COUNTERS.pillar.stunTicks],
  ]);
  assert.equal(boss.counter, null);
});

test('eight 2.25m columns cover the road with one owner per seam and keep the 3.6m row pitch', () => {
  const { columns, width, depth } = RAID_ELECTRIC_GRID;
  assert.equal(columns, 8);
  assert.equal(width, 2.25);
  assert.equal(width * columns, RAID_ROAD_WIDTH);
  assert.equal(depth, 3.6);
  const cells = Array.from({ length: columns }, (_, col) => ({
    x: raidElectricColumnX(col),
    z: 0,
  }));
  assert.equal(cells[0].x - width / 2, -RAID_ROAD_WIDTH / 2);
  assert.equal(cells.at(-1).x + width / 2, RAID_ROAD_WIDTH / 2);
  for (let col = 1; col < columns; col++) {
    const seam = { x: cells[col].x - width / 2, z: 0 };
    assert.deepEqual(
      cells.filter((cell) => inElectricCell(cell, seam)),
      [cells[col]],
    );
  }
  assert.equal(inElectricCell(cells[4], { x: 0, z: depth / 2 }), false);
  assert.equal(inElectricCell(cells[4], { x: 0, z: -depth / 2 }), true);
  assert.equal(raidElectricRowZ(0, 15), raidElectricRowZ(0, 0) - 3);
});

test('aiming at the centre seam, landing damage and bot jumps all include only the right-hand tile', () => {
  for (const x of [-0.001, 0, 0.001]) {
    const match = new RaidMatch(['hammer', 'rime', 'jade', 'longshot']);
    const runner = match.runners[0];
    for (const r of match.runners) r.basic = 9999;
    Object.assign(runner, { x: 0, z: RAID_FRONT_Z });
    while (match.tick < 80) match.step();
    assert.equal(match.hazard.cells[0].column, 4);
    runner.x = x;
    let wouldJump = false;
    driveRaidBots(
      match,
      (_, action) => {
        if (action === 'jump') wouldJump = true;
      },
      new Set([1, 2, 3]),
    );
    assert.equal(wouldJump, x >= 0);
    const hp = runner.hp;
    while (match.tick < 90) match.step();
    assert.equal(hp - runner.hp, x >= 0 ? RAID_COUNTERS.low.damage : 0);
  }
});

test('legacy four-slot targeting and alternating bank widths are preserved', () => {
  const boss = bossWithRules(43);
  const runners = [-6.6, -3.6, 3.6, 6.6].map((x, slot) => ({ slot, x, z: 0, respawn: 0 }));
  const low = [],
    pillar = [];
  for (let turn = 0; turn < 8; turn++) {
    boss.step(
      60 + 144 * turn,
      runners,
      () => 0,
      () => {},
    );
    const cells = boss.counter.cells.map((c) => c.column);
    if (boss.counter.kind === 'low') low.push(...cells);
    else pillar.push(cells);
  }
  assert.deepEqual(low, [1, 2, 5, 6]);
  assert.deepEqual(pillar, [
    [0, 1, 2, 3, 4],
    [5, 6, 7],
    [0, 1, 2],
    [3, 4, 5, 6, 7],
  ]);
  runners[0].respawn = 100;
  boss.step(
    60 + 8 * 144,
    runners,
    () => 0,
    () => {},
  );
  assert.equal(boss.counter.cells[0].column, low[2]);
});

test('legacy bots jump the low tile, hold the open flank and return to their attack positions', () => {
  const match = matchWithRules(['longshot', 'hammer', 'rime', 'jade'], undefined, [], 43);
  const bot = match.runners[1],
    humans = new Set([0, 2, 3]);
  for (const r of match.runners) r.basic = 9999;
  match.runners[2].respawn = match.runners[3].respawn = 9999;
  // The second runner takes the left wheel. Aim the first low arc into that runner's formation.
  match.runners[0].x = bot.x = -1.8;
  bot.z = RAID_FRONT_Z;
  const hp = bot.hp;
  let jumpedOverTile = false,
    dodgedPillars = false;
  while (match.tick < 330) {
    legacy.driveRaidBots(
      match,
      (slot, action, payload) => {
        if (action === 'move') match.move(slot, payload.side, payload.brake);
        if (action === 'jump') match.jump(slot, payload);
      },
      humans,
    );
    match.step();
    const hazard = match.hazard;
    const active = hazard?.cells.filter((c) => c.phase === 'impact') ?? [];
    if (hazard?.kind === 'low' && active.some((c) => inElectricCell(c, bot))) {
      assert.ok(bot.jumping);
      jumpedOverTile = true;
    }
    if (hazard?.kind === 'pillar' && active.some((c) => inElectricCell(c, { x: 0, z: bot.z }))) {
      assert.ok(bot.x >= RAID_ELECTRIC_GRID.width);
      assert.equal(bot.jumping, 0);
      dodgedPillars = true;
    }
  }
  assert.ok(jumpedOverTile && dodgedPillars);
  assert.equal(bot.hp, hp);
  const flank = bot.x - wagonCenter(match.tick).x;
  assert.ok(flank < 0 && Math.abs(flank) <= WAGON_BODY.halfWidth);
});

test('legacy late discharges reverse at both flanks and always leave room to dodge', () => {
  const firstLate = 60 + Math.ceil((ROUND_TICKS / 2 - 60) / 144) * 144;
  for (const start of [firstLate, firstLate + 144]) {
    const boss = bossWithRules(43);
    const rows = new Map();
    for (let tick = start; tick < start + 144; tick++) {
      boss.step(
        tick,
        [{ slot: 0, x: 0, z: 0, respawn: 0 }],
        () => 0,
        () => {},
      );
      if (!boss.counter) continue;
      assert.ok(boss.counter.zigzag);
      const active = boss.counter.cells.filter((c) => c.phase === 'impact');
      for (const cell of active) {
        if (!rows.has(cell.row))
          rows.set(
            cell.row,
            active.filter((c) => c.row === cell.row).map((c) => c.column),
          );
      }
    }
    const indices = [...rows.keys()],
      path = [...rows.values()];
    assert.ok(indices.length > 8);
    assert.ok(indices.slice(1).every((row, i) => row === indices[i] - 1));
    // Low arcs reflect at the outermost reachable columns; a wide pillar bank extends to the rail.
    const pillar = start === firstLate;
    const first = pillar ? 0 : 1;
    const last = pillar ? 7 : 6;
    assert.ok(
      path.some((cols) => cols.includes(first)) && path.some((cols) => cols.includes(last)),
    );
    for (const cols of path) {
      assert.equal(cols.length, pillar ? 5 : 1);
      assert.ok(cols[0] >= first && cols.at(-1) <= last);
      const xMin = raidElectricColumnX(cols[0]) - RAID_ELECTRIC_GRID.width / 2;
      const xMax = raidElectricColumnX(cols.at(-1)) + RAID_ELECTRIC_GRID.width / 2;
      assert.ok(xMin < RAID_RUN_LIMIT_X && xMax > -RAID_RUN_LIMIT_X);
      assert.ok(xMin > -RAID_RUN_LIMIT_X || xMax < RAID_RUN_LIMIT_X);
    }
    const steps = path.slice(1).map((cols, i) => cols[0] - path[i][0]);
    assert.ok(steps.every((step) => Math.abs(step) === 1));
    assert.ok(steps.filter((step, i) => i && step !== steps[i - 1]).length >= 2);
  }
});

function formation(turn, runners, height = () => 0, rulesVersion) {
  const boss = bossWithRules(rulesVersion);
  const { firstWarningTick, attackIntervalTicks } = RAID_LIGHTNING;
  const start = firstWarningTick + turn * attackIntervalTicks;
  const frames = [];
  const hits = [];
  for (let t = 0; t < attackIntervalTicks; t++) {
    boss.step(start + t, runners, height, (slot, damage, stun) =>
      hits.push({ slot, t, damage, stun }),
    );
    frames.push(boss.counter);
  }
  return { frames, hits };
}
const columnsOf = (cells) => [...new Set(cells.map((c) => c.column))].sort((a, b) => a - b);

test('a runner on the newly reachable outside lane can be targeted by a straight low discharge', () => {
  for (const [x, column, oldColumn] of [
    [-RAID_RUN_LIMIT_X, 0, 1],
    [RAID_RUN_LIMIT_X, 7, 6],
  ]) {
    const target = { slot: 0, x, z: 0, respawn: 0 };
    assert.deepEqual(columnsOf(formation(0, [target]).frames[0].cells), [column]);
    const replay = formation(0, [target], undefined, RAID_REFLECTING_LIGHTNING_VERSION);
    assert.deepEqual(columnsOf(replay.frames[0].cells), [oldColumn]);
  }
});

test('the longitudinal pillars warn and strike front and rear together in three successive layouts', () => {
  const at = (slot, column, z) => ({ slot, x: raidElectricColumnX(column), z, respawn: 0 });
  const runners = [at(0, 1, RAID_FRONT_Z), at(1, 6, -29), at(2, 4, 0), at(3, 5, -5)];
  const { frames, hits } = formation(1, runners, () => 2);
  for (const [wave, lanes] of [
    [1, 6],
    [2, 5],
    [1, 2],
  ].entries()) {
    const offset = wave * 45;
    const warning = frames[offset];
    assert.equal(warning.pattern, 'longitudinal');
    assert.ok(warning.cells.every((cell) => cell.phase === 'warning' && cell.ticks === 33));
    const impact = frames[offset + 33].cells;
    assert.ok(impact.every((cell) => cell.phase === 'impact' && cell.ticks === 9));
    assert.deepEqual(
      impact.map((c) => [c.row, c.column]),
      warning.cells.map((c) => [c.row, c.column]),
    );
    for (const row of new Set(impact.map((c) => c.row))) {
      assert.deepEqual(columnsOf(impact.filter((c) => c.row === row)), lanes);
    }
    assert.ok(new Set(impact.map((c) => c.row)).size >= 6);
    assert.equal(frames[offset + 42], null);
  }
  assert.deepEqual(
    hits.map(({ slot, t }) => [slot, t]),
    [
      [0, 33],
      [1, 33],
      [3, 78],
      [0, 123],
    ],
  );
  assert.ok(
    hits.every(
      (h) => h.damage === RAID_COUNTERS.pillar.damage && h.stun === RAID_COUNTERS.pillar.stunTicks,
    ),
  );
});

test('the v52 single transverse row can appear directly on the rear road', () => {
  for (const z of [RAID_FRONT_Z, -29]) {
    const runners = [{ slot: 0, x: raidElectricColumnX(1), z, respawn: 0 }];
    const { frames, hits } = formation(3, runners, () => 3, RAID_LANDING_IMPACT_VERSION);
    const start = frames[0];
    assert.equal(start.pattern, 'row');
    assert.deepEqual(columnsOf(start.cells), [0, 1, 2]);
    assert.equal(new Set(start.cells.map((c) => c.row)).size, 1);
    if (z < 0) assert.ok(start.cells[0].z < 0);
    assert.ok(inElectricCell(frames[42].cells[1], runners[0]));
    assert.deepEqual(
      hits.map((h) => h.t),
      [42],
    );
    assert.equal(frames[42 + start.activeTicks], null);
  }
  for (const [turn, expected] of [
    [7, [3, 4, 5, 6, 7]],
    [11, [1, 2, 5, 6]],
  ]) {
    const { frames } = formation(
      turn,
      [{ slot: 0, x: 0, z: -10, respawn: 0 }],
      undefined,
      RAID_LANDING_IMPACT_VERSION,
    );
    assert.deepEqual(columnsOf(frames[0].cells), expected);
    assert.ok(frames[0].cells.every((c) => c.row === frames[0].cells[0].row));
  }
});

test('v53 advancing pillar banks warn each depth and strike one row at a time', () => {
  const runners = [
    { slot: 0, x: raidElectricColumnX(1), z: RAID_FRONT_Z, respawn: 0 },
    { slot: 1, x: raidElectricColumnX(1), z: -29, respawn: 0 },
    { slot: 2, x: raidElectricColumnX(4), z: -29, respawn: 0 },
  ];
  const { frames, hits } = formation(3, runners, () => 2, RAID_ADVANCING_LIGHTNING_VERSION);
  const first = frames[0].cells[0];
  assert.ok(first.z > RAID_FRONT_Z);
  const { windup, active } = RAID_COUNTERS.pillar;
  for (let row = 0; row < 8; row++) {
    const warningTick = row * active;
    const warning = frames[warningTick].cells.filter((cell) => cell.ticks === windup);
    const impact = frames[warningTick + windup].cells.filter((cell) => cell.phase === 'impact');
    assert.deepEqual(columnsOf(warning), [0, 1, 2]);
    assert.deepEqual(
      impact.map((cell) => [cell.row, cell.column]),
      warning.map((cell) => [cell.row, cell.column]),
    );
    assert.ok(impact.every((cell) => cell.row === first.row - row && cell.ticks === active));
  }
  assert.deepEqual(
    hits.map(({ slot }) => slot),
    [0, 1],
  );
  assert.ok(hits[0].t < hits[1].t);
});

test('pillar banks and wide ground waves flash on successive tiles through the last playable metre', () => {
  for (const [turn, kind, column] of [
    [3, 'pillar', 1],
    [8, 'low', 4],
    [19, 'pillar', 6],
  ]) {
    const runners = [RAID_FRONT_Z, RAID_REAR_Z + 0.5, RAID_REAR_Z, RAID_REAR_Z + 0.5].map(
      (z, slot) => ({ slot, x: raidElectricColumnX(column), z, respawn: 0 }),
    );
    const { frames, hits } = formation(turn, runners, (r) => (r.slot === 3 ? 2 : 0));
    const first = frames[0];
    assert.ok(first.advancing);
    assert.ok(first.outlinedWarnings);
    assert.equal(first.kind, kind);
    const start = RAID_LIGHTNING.firstWarningTick + turn * RAID_LIGHTNING.attackIntervalTicks;
    const rows = [];
    for (const [t, frame] of frames.entries()) {
      for (const cell of frame?.cells ?? []) {
        assert.equal(cell.z, raidElectricRowZ(cell.row, start + t));
        if (cell.phase === 'impact' && cell.row !== rows.at(-1)) rows.push(cell.row);
      }
    }
    assert.ok(rows.length > 8);
    assert.ok(rows.slice(1).every((row, i) => row === rows[i] - 1));
    assert.deepEqual(
      hits.map(({ slot }) => slot).sort((a, b) => a - b),
      kind === 'low' ? [0, 1, 2] : [0, 1, 2, 3],
    );
    assert.ok(hits.at(-1).t > hits[0].t);
    assert.equal(frames.at(-1), null);
  }
});

test('v55 replays the late blue ground wave closing and reopening its tracks', () => {
  const runners = [
    { slot: 0, x: 0, z: -5, respawn: 0 },
    { slot: 1, x: 0, z: -5, respawn: 0 },
  ];
  const { frames, hits } = formation(
    42,
    runners,
    (r) => (r.slot === 1 ? 2 : 0),
    RAID_RILDIN_BACKSTEP_VERSION,
  );
  const initialRow = frames[0].cells[0].row;
  const { windup } = RAID_COUNTERS.low;
  const expectedRows = [
    [0, 1, 6, 7],
    [1, 6],
    [2, 5],
    [3, 4],
    [2, 5],
    [1, 6],
  ];
  for (const [step, columns] of expectedRows.entries()) {
    const firstImpact = windup + step * RAID_LIGHTNING.ticksPerRow;
    const hazard = frames[firstImpact];
    assert.equal(hazard.green, false);
    assert.equal(hazard.zigzag, true);
    const row = hazard.cells.filter(
      (cell) => cell.row === initialRow - step && cell.phase === 'impact',
    );
    assert.deepEqual(columnsOf(row), columns);
  }
  assert.deepEqual(
    hits.map(({ slot, t }) => [slot, t]),
    [[0, windup + 3 * RAID_LIGHTNING.ticksPerRow]],
  );
});

test('v53 strikes the left and right halves on two individual tiles', () => {
  const runners = [1, 5].map((c, slot) => ({ slot, x: raidElectricColumnX(c), z: 0, respawn: 0 }));
  const { frames, hits } = formation(15, runners, undefined, RAID_ADVANCING_LIGHTNING_VERSION);
  assert.deepEqual(columnsOf(frames[0].cells), [0, 1, 2, 3]);
  assert.equal(frames[70], null);
  assert.deepEqual(columnsOf(frames[72].cells), [4, 5, 6, 7]);
  assert.deepEqual(
    hits.map((h) => [h.slot, h.t]),
    [
      [0, 42],
      [1, 114],
    ],
  );
});

test('the right bank follows the approaching left bank and both flash all the way to the rear', () => {
  const runners = [
    [1, RAID_FRONT_Z],
    [5, RAID_FRONT_Z],
    [1, RAID_REAR_Z],
    [5, RAID_REAR_Z],
  ].map(([column, z], slot) => ({ slot, x: raidElectricColumnX(column), z, respawn: 0 }));
  const { frames, hits } = formation(15, runners);
  const delay = RAID_LIGHTNING.advancingHalfWaveDelay;
  assert.ok(frames[0].advancing);
  assert.deepEqual(columnsOf(frames[0].cells), RAID_LIGHTNING.columns.left);
  assert.ok(
    frames[delay].cells.some(
      (cell) => cell.column === 5 && cell.ticks === RAID_COUNTERS.pillar.windup,
    ),
  );
  assert.deepEqual(
    hits.map(({ slot }) => slot),
    [0, 1, 2, 3],
  );
  assert.ok(hits.every((hit, i) => !i || hits[i - 1].t < hit.t));
});

test('an adjacent pillar pair gives way to four on the left and a lonely right edge, then the right three', () => {
  const runners = [0, 1, 2, 3].map((slot) => ({
    slot,
    x: raidElectricColumnX([3, 4, 5, 7][slot]),
    z: -8,
    respawn: 0,
  }));
  const { frames, hits } = formation(17, runners);
  assert.deepEqual(columnsOf(frames[0].cells), [3, 4]);
  assert.deepEqual(columnsOf(frames[84].cells), [0, 1, 2, 3, 7]);
  assert.deepEqual(
    hits.map((h) => [h.slot, h.t]),
    [
      [0, 42],
      [1, 42],
      [0, 126],
      [3, 126],
    ],
  );
  assert.deepEqual(columnsOf(formation(19, runners).frames[0].cells), [5, 6, 7]);
});

test('v55 low electricity can sweep either flank, leave a centre gap or stretch across a jumpable row', () => {
  const runners = [0, 0].map((z, slot) => ({ slot, z, x: 0, respawn: 0 }));
  for (const [turn, columns] of [
    [2, [4, 5, 6, 7]],
    [4, [0, 1, 2, 3]],
    [6, [0, 1, 6, 7]],
    [8, [0, 1, 2, 3, 4, 5, 6, 7]],
  ]) {
    const { frames, hits } = formation(
      turn,
      runners,
      (r) => (r.slot === 1 ? 1.3 : 0),
      RAID_RILDIN_BACKSTEP_VERSION,
    );
    assert.deepEqual(columnsOf(frames[0].cells), columns);
    assert.equal(frames[0].green, turn !== 8);
    assert.equal(new Set(frames[0].cells.map((c) => c.row)).size, 1);
    assert.deepEqual(
      hits.map((h) => h.slot),
      columns.includes(4) ? [0] : [],
    );
  }
});

test('v55 green pillars cross one road row and the two-sided gate precedes the blue bank', () => {
  const r = { slot: 0, x: raidElectricColumnX(4), z: RAID_FRONT_Z, respawn: 0 };
  const crossing = formation(9, [r], undefined, RAID_RILDIN_BACKSTEP_VERSION);
  const landing = RAID_COUNTERS.pillar.windup;
  for (let i = 0; i < 6; i++) {
    const active = crossing.frames[landing + i * 9].cells.filter((c) => c.phase === 'impact');
    assert.deepEqual(
      active.map((c) => c.column),
      [2 + i],
    );
    assert.equal(active[0].row, crossing.frames[0].cells[0].row);
  }
  assert.equal(crossing.frames[0].green, true);
  assert.deepEqual(
    crossing.hits.map((h) => h.t),
    [landing + 18],
  );
  const { frames } = formation(5, [r], undefined, RAID_RILDIN_BACKSTEP_VERSION);
  const attackAt = (t) => frames[t].cells.filter((c) => c.phase === 'impact');
  assert.deepEqual(columnsOf(attackAt(landing)), [1, 6]);
  assert.deepEqual(columnsOf(attackAt(landing + 9)), [2, 5]);
  assert.deepEqual(columnsOf(attackAt(landing + 18)), [1, 6]);
  const blue = attackAt(landing + 27);
  assert.deepEqual(columnsOf(blue), [3, 4, 5, 6, 7]);
  assert.ok(blue.every((c) => c.green === false && c.row > attackAt(landing)[0].row));
  assert.ok(frames[landing].cells.some((c) => c.green === false && c.phase === 'warning'));
});

function advancingStrikes(frames, green) {
  const strikes = [];
  for (const [t, frame] of frames.entries()) {
    const cells = frame?.cells.filter(
      (cell) =>
        cell.phase === 'impact' &&
        cell.ticks === frame.activeTicks &&
        (cell.green ?? frame.green) === green,
    );
    if (!cells?.length) continue;
    const { row, z } = cells[0];
    assert.ok(frame.advancing);
    assert.ok(cells.every((cell) => cell.row === row));
    if (strikes.length) {
      assert.equal(row, strikes.at(-1).row - 1);
      assert.ok(z < strikes.at(-1).z);
    }
    const { windup } = RAID_COUNTERS[frame.kind];
    const warning = frames[t - windup].cells.filter(
      (cell) => cell.row === row && cell.ticks === windup && (cell.green ?? frame.green) === green,
    );
    if (!strikes.length)
      assert.ok(warning[0].z > wagonCenter(frame.startedAt).z + WAGON_BODY.halfDepth);
    assert.deepEqual(columnsOf(warning), columnsOf(cells));
    strikes.push({ row, z, t, columns: columnsOf(cells) });
  }
  assert.ok(strikes.length > 8);
  assert.ok(strikes.at(-1).z <= RAID_REAR_Z + RAID_ELECTRIC_GRID.depth);
  return strikes;
}

test('blue rows advance without changing lanes, including after a reflecting green pair', () => {
  const runner = { slot: 0, x: 0, z: -5, respawn: 0 };
  for (const [turn, columns] of [
    [5, [3, 4, 5, 6, 7]],
    [42, [0, 1, 6, 7]],
  ]) {
    const { frames, hits } = formation(turn, [runner]);
    const strikes = advancingStrikes(frames, false);
    assert.deepEqual(
      strikes.map((row) => row.columns),
      strikes.map(() => columns),
    );
    if (turn === 5) {
      assert.equal(
        strikes[0].t,
        RAID_COUNTERS.pillar.windup + RAID_LIGHTNING.gateFollowupDelayTicks,
      );
    } else {
      assert.equal(frames[0].zigzag, false);
      assert.deepEqual(hits, [], 'the central gap stays open');
    }
  }
});

test('green pillars and low arcs reflect on contact and continue through successive road rows', () => {
  const runner = { slot: 0, x: 0, z: -5, respawn: 0 };
  for (const [turn, expected] of [
    [9, [[2], [3], [4], [5], [6], [7], [6], [5]]],
    [
      5,
      [
        [1, 6],
        [2, 5],
        [3, 4],
        [2, 5],
        [1, 6],
        [0, 7],
        [1, 6],
        [2, 5],
      ],
    ],
    [
      6,
      [
        [0, 1, 6, 7],
        [1, 2, 5, 6],
        [2, 3, 4, 5],
        [1, 2, 5, 6],
        [0, 1, 6, 7],
      ],
    ],
  ]) {
    const { frames } = formation(turn, [runner]);
    assert.ok(frames[0].zigzag);
    const strikes = advancingStrikes(frames, true);
    assert.deepEqual(
      strikes.slice(0, expected.length).map((row) => row.columns),
      expected,
    );
    const contact = strikes[expected.length - 2];
    const column = contact.columns[0];
    const targets = [column, column, 7 - column].map((col, slot) => ({
      slot,
      x: raidElectricColumnX(col),
      z: contact.z,
      respawn: 0,
    }));
    // The advancing row that actually overlaps the target determines damage and jump clearance.
    const { hits } = formation(turn, targets, (target) => (target.slot === 1 ? 2 : 0));
    assert.ok(hits.some(({ slot, t }) => slot === 0 && t === contact.t));
    assert.equal(
      hits.some(({ slot }) => slot === 1),
      turn !== 6,
    );
  }
});

function beforeFirstLowImpact(hero) {
  const match = new RaidMatch(hero);
  const [runner] = match.runners;
  for (const r of match.runners)
    Object.assign(r, {
      x: r.slot ? 6 : 0,
      z: RAID_FRONT_Z,
      basic: 1000,
      brake: 0.4,
      appliedBrake: 0.4,
    });
  while (!match.hazard) match.step();
  const impactTick = match.hazard.startedAt + RAID_COUNTERS.low.windup;
  while (match.tick < impactTick - 1) match.step();
  assert.equal(runner.stunned, 0);
  return { match, runner, hp: runner.hp };
}

test('one electric contact deals damage and stuns for exactly the configured ticks before held movement resumes', () => {
  const { match, runner, hp } = beforeFirstLowImpact('hammer');
  const { damage, stunTicks } = RAID_COUNTERS.low;
  match.step();
  assert.equal(runner.hp, hp - damage);
  assert.equal(runner.stunned, 0.6 * RAID_HZ);
  assert.ok(match.move(runner.slot, 1, 1));
  const { x, z } = runner;
  for (let remaining = stunTicks; remaining > 0; remaining--) {
    assert.equal(runner.stunned, remaining);
    assert.deepEqual(raidRunnerPositionAfter(runner, 0.5), { x, z });
    assert.equal(canUseRaidSkill(runner, 0), false);
    assert.equal(match.cast(runner.slot, 0), false);
    assert.equal(match.jump(runner.slot), false);
    match.step();
    assert.deepEqual({ x: runner.x, z: runner.z }, { x, z });
    assert.equal(runner.hp, hp - damage);
  }
  assert.equal(runner.stunned, 0);
  assert.ok(match.cast(runner.slot, 0));
  match.step();
  assert.ok(runner.x > x);
  assert.ok(runner.z < z);
});

test('a counter blocks the electric hit, Whirlwind resists its stun and a damage barrier only absorbs its damage', () => {
  const guarded = beforeFirstLowImpact('rildin');
  assert.ok(guarded.match.cast(0, 1));
  guarded.match.step();
  assert.equal(guarded.runner.hp, guarded.hp);
  assert.equal(guarded.runner.stunned, 0);
  assert.equal(guarded.runner.heroView.guardUntil, 0);

  const spinning = beforeFirstLowImpact('hammer');
  assert.ok(spinning.match.cast(0, 2));
  spinning.match.step();
  assert.equal(spinning.runner.hp, spinning.hp - RAID_COUNTERS.low.damage);
  assert.equal(spinning.runner.stunned, 0);
  assert.ok(spinning.runner.spinTicks > 0);

  const protectedRunner = beforeFirstLowImpact('hammer');
  protectedRunner.runner.barrier = {
    amount: RAID_COUNTERS.low.damage,
    until: protectedRunner.match.tick + 2,
  };
  protectedRunner.match.step();
  assert.equal(protectedRunner.runner.barrier, null);
  assert.equal(protectedRunner.runner.hp, protectedRunner.hp);
  assert.equal(protectedRunner.runner.stunned, RAID_COUNTERS.low.stunTicks);
});

test('a damage ward halves electric damage and a shorter discharge cannot replace a longer stun', () => {
  const { damage, stunTicks } = RAID_COUNTERS.low;
  for (const previousStun of [0, stunTicks + 8]) {
    const { match, runner, hp } = beforeFirstLowImpact('hammer');
    runner.shield = 45;
    runner.stunned = previousStun;
    match.step();
    assert.equal(runner.hp, hp - Math.ceil(damage / 2));
    assert.equal(runner.stunned, Math.max(previousStun - 1, stunTicks));
  }
});

test('respawn invulnerability blocks both damage and stun from a live road discharge', () => {
  const { match, runner, hp } = beforeFirstLowImpact('hammer');
  runner.respawnInvulnerableUntil = match.tick + 2;
  const rage = runner.rage;
  match.step();
  assert.equal(runner.hp, hp);
  assert.equal(runner.rage, rage);
  assert.equal(runner.stunned, 0);
  assert.ok(
    !match.healthChanges.some((change) => change.tick === match.tick && change.target === 0),
  );
});

test('stagger holds steering and basic attacks, denies jumps and casts, then restores held movement while a subsequent stun bypasses stagger recovery', () => {
  const match = new RaidMatch(['bastion', 'theresa', 'rime', 'jade']);
  const [bastion, theresa, victim] = match.runners;
  Object.assign(theresa, { x: 0, z: 0 });
  for (const runner of match.runners) runner.basic = 100;
  assert.ok(match.cast(bastion.slot, 0));
  match.step();
  const { x, z } = victim;
  assert.equal(victim.staggered, 12);
  assert.equal(theresa.staggered, 0);
  assert.equal(match.jump(victim.slot), false);
  assert.equal(canUseRaidSkill(victim, 0), false);
  assert.equal(match.cast(victim.slot, 0), false);
  assert.equal(victim.cooldowns[0], 0);
  assert.ok(match.move(victim.slot, 1, 0));
  assert.deepEqual(raidRunnerPositionAfter(victim, 0.9), { x, z });
  victim.basic = 0;
  for (let i = 0; i < 12; i++) match.step();
  assert.deepEqual({ x: victim.x, z: victim.z }, { x, z });
  assert.equal(victim.basic, 0);
  assert.equal(victim.staggered, 0);
  assert.ok(match.jump(victim.slot));
  theresa.x = victim.x;
  theresa.z = victim.z - 2;
  assert.ok(match.cast(theresa.slot, 1, victim.slot));
  assert.equal(victim.stunned, 0);
  while (theresa.dash) match.step();
  assert.equal(victim.staggered, 0);
  assert.ok(victim.hp < 98 && victim.x > x && victim.basic > 0);
  assert.equal(victim.stunned, 23);
  assert.equal(canUseRaidSkill(victim, 0), false);
});

test('frost slows opponents without blocking casts; a shorter frost hit preserves the longer slow', () => {
  const match = new RaidMatch(['rime', 'hammer', 'bastion', 'jade']);
  const [rime, ally, victim] = match.runners;
  rime.rage = 100;
  assert.ok(match.cast(0, 3, 2));
  match.step();
  assert.equal(victim.slowed, 90);
  assert.ok(match.cast(0, 0));
  assert.ok(match.move(2, 1, 0));
  const x = victim.x;
  match.step();
  assert.equal(victim.slowed, 89);
  assert.ok(Math.abs(victim.x - x - (4.8 / 30) * 0.55) < 1e-8);
  assert.equal(ally.slowed, 0);
  assert.ok(match.cast(2, 0));
  for (let i = 0; i < 89; i++) match.step();
  assert.equal(victim.slowed, 0);
});

test('four-player replay reproduces contact stuns from both discharges and late zigzags alongside PvP stagger', () => {
  const seats = ['bastion', 'rime', 'jade', 'hammer'].map((hero, i) => ({ hero, actor: i + 1 }));
  const host = new RaidRound(seats),
    guest = new RaidRound(seats);
  assert.ok(host.enqueue(1, { seq: 1, action: 'cast', payload: { skill: 0 } }));
  const impacts = new Set();
  for (let i = 0; i < ROUND_TICKS && impacts.size < 4; i++) {
    const frames = host.advance(1);
    assert.ok(guest.replay(JSON.parse(JSON.stringify(frames))));
    if (i === 0) assert.equal(guest.match.runners[2].staggered, 12);
    assert.deepEqual(guest.match.hazard, host.match.hazard);
    assert.deepEqual(guest.match.runners, host.match.runners);
    const hazard = guest.match.hazard;
    if (!hazard) continue;
    for (const hit of guest.match.healthChanges) {
      if (hit.tick !== guest.match.tick || hit.from !== null || hit.amount >= 0) continue;
      const victim = guest.match.runners[hit.target];
      if (victim.respawn) continue;
      assert.equal(victim.stunned, 0.6 * RAID_HZ);
      impacts.add(hazard.kind + (hazard.zigzag ? '-zigzag' : ''));
    }
  }
  assert.deepEqual(impacts, new Set(['low', 'pillar', 'low-zigzag', 'pillar-zigzag']));
});

test('each slow has its own expiry and only the strongest active slow changes steering', () => {
  for (const order of [
    [slow(10, 20), slow(4, 50)],
    [slow(4, 50), slow(10, 20)],
  ]) {
    const match = new RaidMatch('hammer');
    const victim = match.runners[0];
    for (const r of match.runners) r.basic = 90;
    match.move(0, 1, 0);
    applyCrowdControl(victim, order, match.tick, null);
    for (let tick = 0; tick <= 10; tick++) {
      const percent = tick < 4 ? 50 : tick < 10 ? 20 : 0;
      assert.equal(activeSlow(victim)?.percent ?? 0, percent);
      const x = victim.x;
      match.step();
      assert.ok(Math.abs(victim.x - x - (4.8 / 30) * (1 - percent / 100)) < 1e-8);
    }
  }
});

test('Frozen Ground locks actions for fifteen ticks before its two-second slow starts', () => {
  const match = new RaidMatch(['froze', 'jade', 'hammer', 'bastion']);
  const [caster, , target, immune] = match.runners;
  for (const r of match.runners) Object.assign(r, { basic: 1000, x: 0, z: 0 });
  caster.rage = 100;
  immune.x = 15;
  assert.ok(match.cast(0, 3));
  match.step();
  assert.equal(target.stunned, 15);
  assert.equal(immune.stunned, 0);
  assert.equal(activeSlow(target), undefined);
  assert.ok(match.move(2, 1, 0));
  const x = target.x;
  target.basic = 0;
  for (let i = 0; i < 15; i++) {
    assert.equal(match.jump(2), false);
    assert.equal(match.cast(2, 0), false);
    match.step();
  }
  assert.equal(target.x, x);
  assert.equal(target.basic, 0);
  assert.deepEqual(activeSlow(target), { percent: 40, ticks: 60, delay: 0 });
  assert.ok(match.cast(2, 0));
  for (let i = 0; i < 60; i++) match.step();
  assert.equal(activeSlow(target), undefined);
});

test('Whirlwind ignores a ground stun and Leap cannot land after a direct stun', () => {
  const match = new RaidMatch(['flare', 'hammer', 'hammer', 'hammer']);
  for (const r of match.runners) Object.assign(r, { basic: 1000, x: 0, z: 0, rage: 100 });
  assert.ok(match.cast(2, 2));
  assert.ok(match.cast(3, 1, { x: 1, z: 1 }));
  assert.ok(match.cast(0, 3, { x: 0, z: 0 }));
  match.step();
  assert.equal(match.runners[2].stunned, 0);
  assert.equal(match.runners[3].stunned, 45);
  for (let i = 0; i < 16; i++) match.step();
  assert.equal(match.runners[3].leap, null);
  assert.ok(!match.actions.some((a) => a.slot === 3 && a.skill === 1 && a.phase === 'ground'));
});

test('online replay agrees on a stun, expiry tick and the casting slot cooldown', () => {
  const seats = ['theresa', 'jade', 'hammer', 'longshot'].map((hero, i) => ({
    hero,
    actor: i + 1,
  }));
  const host = new RaidRound(seats),
    peer = new RaidRound(seats);
  assert.ok(host.enqueue(1, { seq: 1, action: 'cast', payload: { skill: 1, target: 2 } }));
  for (let tick = 1; tick <= 33; tick++) {
    assert.ok(peer.replay(JSON.parse(JSON.stringify(host.advance(1)))));
    assert.deepEqual(peer.match.runners, host.match.runners);
    assert.equal(peer.match.runners[2].stunned, tick < 9 ? 0 : Math.max(0, 32 - tick));
    assert.equal(peer.match.runners[0].cooldowns[1], 390 - tick);
  }
});
