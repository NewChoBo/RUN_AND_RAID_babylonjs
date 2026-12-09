import assert from 'node:assert/strict';
import test from 'node:test';
import { provingGround } from '#content/terrain/proving-ground.ts';
import { buildTerrain } from '#game/terrain/build-terrain.ts';
import { createVisionGrid } from '#game/vision/vision-grid.ts';
import { visibleSlots } from '#game/vision/vision.ts';

const map = buildTerrain(provingGround);
const flat = { bounds: { minX: -60, maxX: 60, minZ: -60, maxZ: 60 }, groundAt: () => 0 };
const rules = { radius: 14 };
const body = (x, z, floor = 0) => ({ slot: 0, team: 0, respawn: 0, x, z, floor });
const observer = (x, z) => body(x, z, map.groundAt(x, z));
const index = (grid, x, z) =>
  Math.floor((z - grid.minZ) / grid.cell) * grid.columns + Math.floor((x - grid.minX) / grid.cell);

test('open ground keeps exploration and combines only standing allies', () => {
  const grid = createVisionGrid(flat, { radius: 2 }, { cell: 1 });
  assert.deepEqual([grid.columns, grid.rows], [120, 120]);
  const ally = body(0.5, 0.5);
  const other = { ...body(10.5, 0.5), team: 1 };
  assert.equal(grid.update([ally, other], 0), true);
  assert.equal(grid.state[index(grid, 2.5, 0.5)], 2);
  assert.equal(grid.state[index(grid, 2.5, 1.5)], 0);
  assert.equal(grid.seen(10.5, 0.5), false);
  assert.equal(grid.update([ally, { ...other, team: 0 }], 0), true);
  assert.equal(grid.seen(10.5, 0.5), true);
  assert.equal(grid.seen(0.5, 0.5), true);
  const version = grid.version;
  assert.equal(
    grid.update(
      [
        { ...other, team: 0, x: 10.9 },
        { ...ally, x: 0.9 },
      ],
      0,
    ),
    false,
  );
  assert.equal(grid.version, version);
  grid.update([{ ...ally, x: 5.5 }], 0);
  assert.equal(grid.state[index(grid, 0.5, 0.5)], 1);
  assert.equal(grid.seen(5.5, 0.5), true);
  grid.update([{ ...ally, x: 5.5, respawn: 5 }], 0);
  assert.equal(grid.state[index(grid, 5.5, 0.5)], 1);
  grid.update([ally], 0);
  assert.equal(grid.seen(0.5, 0.5), true);
  assert.equal(grid.seen(-61, 0), false);
  assert.equal(grid.seen(60, 0), false);
});

test('the north wall casts a shadow and the platform rim cuts sight to its interior', () => {
  const grid = createVisionGrid(map, rules);
  grid.update([observer(0, 17)], 0);
  assert.equal(grid.seen(0, 23), false);
  assert.equal(grid.seen(8, 23), true);
  grid.update([observer(-2.75, 8.25)], 0);
  assert.equal(grid.seen(-6.25, 8.25), false);
  grid.update([observer(-3.25, 8.25)], 0);
  assert.equal(grid.seen(-0.25, 8.25), true);
});

test('corner samples catch a 0.3 m wall between cell centres', () => {
  const thin = buildTerrain({
    ...provingGround,
    shapes: [{ kind: 'wall', x: 0, z: 0, halfX: 4, halfZ: 0.15, top: 4 }],
  });
  const grid = createVisionGrid(thin, rules);
  grid.update([body(0.25, -3.25)], 0);
  assert.equal(grid.heights[index(grid, 0.25, 0.25)], 0);
  assert.equal(grid.seen(0.25, 3.25), false);
  assert.equal(grid.seen(0.25, -1.25), true);
});

test('the cell and floor gate updates, and only changed fog advances the version', () => {
  const grid = createVisionGrid(map, rules);
  grid.update([body(0.1, 17.1)], 0);
  const version = grid.version;
  assert.equal(grid.update([body(0.4, 17.4)], 0), false);
  assert.equal(grid.version, version);
  assert.equal(grid.update([body(0.1, 17.1, 15)], 0), true);
  assert.equal(grid.seen(0, 23), true);
  assert.equal(grid.version, version + 1);
  assert.equal(grid.update([body(0.1, 17.1, 15), body(0.1, 17.1, 15)], 0), false);
  assert.equal(grid.version, version + 1);
});

test('grid and body sight agree across the proving ground', (t) => {
  const grid = createVisionGrid(map, rules);
  const views = [
    [0, 17],
    [1.25, 22.75],
    [-2.75, 8.25],
    [-6.25, 8.25],
    [-6.75, -1.25],
    [15.25, -9.25],
    [8.25, 15.25],
    [-16.25, -8.25],
  ];
  let pairs = 0;
  let differences = 0;
  let rampDifferences = 0;
  let ledgeDifferences = 0;
  for (const [x, z] of views) {
    const seer = observer(x, z);
    grid.update([seer], 0);
    // Sample standing targets throughout the disc, including cells immediately behind walls.
    const targets = [];
    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.columns; c++) {
        const tx = grid.minX + (c + 0.5) * grid.cell;
        const tz = grid.minZ + (r + 0.5) * grid.cell;
        const target = observer(tx, tz);
        if (Math.hypot(tx - x, tz - z) > rules.radius || !map.standable(tx, tz, target.floor))
          continue;
        targets.push({ ...target, slot: targets.length + 1, team: 1 });
      }
    }
    const slots = visibleSlots([seer, ...targets], 0, rules, map.rayBlocked);
    for (const target of targets) {
      pairs++;
      if (grid.seen(target.x, target.z) === slots.has(target.slot)) continue;
      differences++;
      // Sharp corners are compared in plan view. Ramps also have a height approximation:
      // their baked maximum can exceed the actual surface by one cell's rise.
      const dx = target.x - x,
        dz = target.z - z;
      const grazesCorner = provingGround.shapes.some((shape) => {
        if (shape.kind === 'hazard') return false;
        for (const cx of [shape.x - shape.halfX, shape.x + shape.halfX]) {
          for (const cz of [shape.z - shape.halfZ, shape.z + shape.halfZ]) {
            const along = Math.max(
              0,
              Math.min(1, ((cx - x) * dx + (cz - z) * dz) / (dx * dx + dz * dz)),
            );
            if (Math.hypot(cx - x - along * dx, cz - z - along * dz) <= grid.cell) return true;
          }
        }
        return false;
      });
      if (!grazesCorner) {
        if (grid.seen(target.x, target.z)) {
          // The destination cell is excluded from occlusion, even at the lip of a ledge.
          const atLip = provingGround.shapes.some((shape) => {
            if (shape.kind !== 'platform' || shape.top !== target.floor) return false;
            const edgeX = shape.halfX - Math.abs(target.x - shape.x);
            const edgeZ = shape.halfZ - Math.abs(target.z - shape.z);
            return edgeX >= 0 && edgeZ >= 0 && Math.min(edgeX, edgeZ) <= grid.cell / 2;
          });
          assert.ok(atLip, JSON.stringify({ seer, target }));
          ledgeDifferences++;
          continue;
        }
        const ramp = provingGround.shapes.find((shape) => shape.kind === 'ramp');
        const rise = (grid.cell * Math.abs(ramp.to - ramp.from)) / (2 * ramp.halfZ);
        const grazesRim = [ramp.x - ramp.halfX, ramp.x + ramp.halfX].some((edgeX) => {
          const t = (edgeX - x) / dx;
          const edgeZ = z + t * dz;
          if (!(t >= 0 && t <= 1 && Math.abs(edgeZ - ramp.z) <= ramp.halfZ)) return false;
          const eye = seer.floor + 1.5;
          const y = eye + t * (target.floor + 1 - eye);
          return Math.abs(y - map.groundAt(edgeX, edgeZ)) <= rise + 1e-6;
        });
        assert.ok(grazesRim, JSON.stringify({ seer, target }));
        rampDifferences++;
      }
    }
  }
  t.diagnostic(
    `${pairs - differences}/${pairs} pairs agree (${(100 * (1 - differences / pairs)).toFixed(2)}%)`,
  );
  t.diagnostic(
    `${differences - ledgeDifferences - rampDifferences} differences at corners, ${ledgeDifferences} at platform lips, ${rampDifferences} at ramp rims`,
  );
  assert.ok(differences <= pairs * 0.01);
});

test('the same route reproduces the grid and stays within the update budget', (t) => {
  const route = Array.from({ length: 32 }, (_, i) => [observer((i - 16) * 0.5 + 0.25, 17.25)]);
  const a = createVisionGrid(map, rules);
  const b = createVisionGrid(map, rules);
  for (const combatants of route) {
    a.update(combatants, 0);
    b.update(combatants, 0);
    assert.deepEqual(a.state, b.state);
    assert.equal(a.version, b.version);
  }
  const start = performance.now();
  const cycles = 8;
  for (let i = 0; i < cycles; i++) {
    for (const combatants of route) a.update(combatants, 0);
  }
  const average = (performance.now() - start) / (cycles * route.length);
  t.diagnostic(`${average.toFixed(3)} ms per moving observer update`);
  assert.ok(average < 10, `average update took ${average} ms`);
});
