import assert from 'node:assert/strict';
import test from 'node:test';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { RAID_COUNTERS } from '../../../src/game/raid/arena/raid-boss.ts';
import { combatantHeight } from '../../../src/game/combat/combatant-height.ts';
import { raidRunnerPositionAfter } from '../../../src/game/raid/movement/runner-motion.ts';
import {
  createRaidEndingView,
  raidVisualRunnerPosition,
} from '#presentation/raid/raid-ending-view.ts';
import { hitDraws } from '#presentation/combat/effects/hit-draws.ts';
import { combatSharedDraws } from '#presentation/combat/effects/combat-shared-draws.ts';
import { raidRespawnTicks } from '../../../src/game/raid/raid-rules.ts';
import { createRaidPresentation } from '#presentation/raid/raid-presentation.ts';

/** What the effects of a view of the ending are drawn from, on a road stopped at `groundTick`. */
const endingScene = (view, subtick, groundTick) => ({
  view,
  subtick,
  positions: view.combatants.map(({ x, z }) => ({ x, z })),
  height: () => 0,
  camera: { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } },
  reducedMotion: false,
  ...raidEffectSpace,
  groundTick,
});

function terminal(match, extra = {}) {
  return {
    tick: match.tick,
    combatants: match.combatants,
    actions: match.actions,
    calls: match.calls,
    damage: match.damage,
    leadChanges: match.leadChanges,
    healthChanges: match.healthChanges,
    healingFlights: match.healingFlights,
    projectiles: match.projectiles,
    endedProjectiles: match.endedProjectiles,
    homingShots: match.homingShots,
    hazard: match.hazard,
    result: { reason: 'time', winner: 0 },
    ...extra,
  };
}

test('the shared raid frame holds the camera and road at the verdict while effects finish', () => {
  const match = new RaidMatch('hammer');
  for (let i = 0; i < 5; i++) match.step();
  let frame;
  const aimFrames = [];
  const presentation = createRaidPresentation(
    (next, aim) => {
      frame = next;
      aimFrames.push(aim);
    },
    () => true,
  );
  presentation.render(match, 0, 0.25, 0, []);
  const chase = frame.camera;
  assert.equal(frame.roadTick, match.tick + 0.25);
  presentation.showAim({ kind: 'target', origin: match.combatants[0], target: 'wagon' });
  presentation.render(match, 0, 0.25, 0, []);
  assert.ok(Math.abs(frame.camera.eye.z - chase.eye.z + 8.76) < 1e-9);
  assert.equal(frame.camera.eye.y, 4.48);

  const final = terminal(match, { result: { reason: 'destruction', winner: 0 } });
  presentation.renderEnding(final, 0, 0, 0, []);
  const ending = frame.camera;
  assert.equal(aimFrames.at(-1), null);
  presentation.renderEnding(final, 12.5, 0.1, 0, []);
  assert.equal(frame.roadTick, final.tick);
  assert.equal(frame.frameTick, final.tick + 12.5);
  assert.equal(frame.wreckTicks, 12.5);
  assert.deepEqual(frame.camera, ending);
});

test('ending presentation lands active leaps, dashes and jet flight, and never resurrects a defeated runner', () => {
  const match = new RaidMatch(['longshot', 'hof', 'hammer', 'jade']);
  const [archer, pilot, hammer, down] = match.combatants;
  assert.ok(match.move(archer.slot, 1, 0));
  assert.ok(match.cast(archer.slot, 2));
  assert.ok(match.jump(pilot.slot, true));
  assert.ok(match.cast(hammer.slot, 1, { x: hammer.x, z: hammer.z + 3 }));
  for (let i = 0; i < 5; i++) match.step();
  down.hp = 0;
  down.deaths = 2;
  down.respawn = 1;
  const final = terminal(match),
    saved = structuredClone(final);
  const sample = createRaidEndingView(final),
    view = sample(0);
  const end = raidRunnerPositionAfter(archer, archer.dash.ticks - archer.dash.elapsed);
  assert.ok(view.combatants[1].air && !view.combatants[1].air.thrust);
  assert.equal(sample(1.9), view);
  assert.equal(view.tick, final.tick + 1);
  assert.equal(view.combatants[0].dash.elapsed, archer.dash.elapsed + 1);
  assert.equal(view.combatants[2].leap.elapsed, hammer.leap.elapsed + 1);
  sample(90);
  assert.equal(view.combatants[0].dash, null);
  assert.ok(Math.hypot(view.combatants[0].x - end.x, view.combatants[0].z - end.z) < 1e-8);
  assert.equal(view.combatants[2].leap, null);
  assert.equal(view.combatants[1].air, null);
  assert.equal(combatantHeight(view.combatants[1]), 0);
  assert.equal(view.combatants[3].respawn, 1);
  assert.equal(raidVisualRunnerPosition(view.combatants[0], 0.5, true), view.combatants[0]);
  assert.equal(view.combatants[3].hp, 0);
  assert.deepEqual(structuredClone(final), saved);
  assert.equal(sample(0), view);
  assert.deepEqual(view.combatants[0].dash, archer.dash);
});

test('only already telegraphed cells discharge and expire on the stationary road without changing combat', () => {
  const match = new RaidMatch('hammer');
  const cell = { x: 1, z: 0, column: 3, row: 2 };
  const final = terminal(match, {
    hazard: {
      startedAt: 0,
      kind: 'pillar',
      zigzag: false,
      cells: [
        { ...cell, phase: 'warning', ticks: 2 },
        { ...cell, row: 1, z: -3.6, phase: 'impact', ticks: 1 },
      ],
    },
  });
  const saved = structuredClone(final),
    sample = createRaidEndingView(final);
  assert.equal(sample(1).hazard.cells.length, 1);
  const view = sample(2);
  assert.deepEqual(view.hazard.cells, [
    { ...cell, phase: 'impact', ticks: RAID_COUNTERS.pillar.active },
  ]);
  assert.equal(sample(2 + RAID_COUNTERS.pillar.active).hazard, null);
  assert.equal(sample(200).hazard, null);
  assert.deepEqual(
    view.combatants.map((r) => r.hp),
    final.combatants.map((r) => r.hp),
  );
  assert.deepEqual(structuredClone(final), saved);
});

test('released bolts, ice lances and healing finish on the presentation clock without enqueueing impacts', () => {
  const match = new RaidMatch(['kaiken', 'froze', 'hammer', 'jade']);
  const target = match.combatants[2];
  target.z = 2;
  assert.ok(match.cast(0, 0, { dx: 0, dz: 1 }));
  const release = match.actions.at(-1).releaseTick;
  while (match.tick < release) match.step();
  assert.ok(match.cast(1, 0, target.slot));
  const lanceRelease = match.actions.at(-1).releaseTick;
  while (match.tick < lanceRelease) match.step();
  const final = terminal(match, {
    healingFlights: [
      {
        started: match.tick,
        arrives: match.tick + 4,
        x: 0,
        z: 0,
        elevation: 0,
        victim: 2,
        killer: 0,
        target: 1,
      },
    ],
  });
  const saved = structuredClone(final),
    sample = createRaidEndingView(final);
  const before = final.projectiles[0],
    lance = final.homingShots[0];
  let view = sample(1);
  assert.equal(view.projectiles[0].z, before.z + before.metersPerTick);
  assert.notEqual(view.homingShots[0].x, lance.x);
  assert.equal(view.healingFlights.length, 1);
  assert.equal(sample(4).healingFlights.length, 0);
  const last = Math.ceil(before.remaining / before.metersPerTick);
  view = sample(last);
  assert.equal(view.projectiles.length, 0);
  assert.ok(view.endedProjectiles.length);
  assert.equal(view.homingShots.length, 0);
  assert.equal(sample(last + 1).endedProjectiles.length, 0);
  assert.deepEqual(view.damage, final.damage);
  assert.deepEqual(view.healthChanges, final.healthChanges);
  assert.deepEqual(view.actions, final.actions);
  assert.deepEqual(structuredClone(final), saved);
});

test('a final hit flash expands and fades at the same road coordinate after the wagon stops', () => {
  const match = new RaidMatch('kaiken');
  match.step();
  const final = terminal(match, {
    healthChanges: [
      { tick: 0, from: 0, amount: -5, target: 2, visual: 'physical', x: 1, z: 2, elevation: 0 },
    ],
  });
  const sample = createRaidEndingView(final);
  // Seen level, the pieces of a hit open in a plane across the road and keep its coordinate.
  const level = { eye: { x: 0, y: 1, z: -10 }, look: { x: 0, y: 1, z: 0 } };
  const pieces = (age, subtick) =>
    hitDraws({ ...endingScene(sample(age), subtick, final.tick), camera: level }).filter(
      (draw) => draw.kind === 'shape',
    );
  const first = pieces(0, 0);
  assert.ok(first.length);
  const later = pieces(4, 0.8);
  assert.equal(later.length, first.length);
  for (const [index, piece] of later.entries()) {
    assert.ok(Math.abs(piece.center.z - first[index].center.z) < 1e-9);
    assert.ok(piece.size.x > first[index].size.x);
    assert.ok(piece.ink.opacity < first[index].ink.opacity);
  }
  assert.deepEqual(pieces(7, 0), []);
});

test('a Hammer knocked out before the downswing cannot produce a new slam during the ending', () => {
  const match = new RaidMatch('hammer');
  assert.ok(match.cast(0, 0));
  match.step();
  Object.assign(match.combatants[0], { hp: 0, deaths: 1, respawn: raidRespawnTicks(1) });
  const final = terminal(match),
    sample = createRaidEndingView(final);
  for (const age of [1, 9, 18]) {
    const rings = combatSharedDraws(endingScene(sample(age), 0, final.tick)).filter(
      (draw) => draw.kind === 'ring',
    );
    assert.deepEqual(rings, [], 'age ' + age);
  }
});
