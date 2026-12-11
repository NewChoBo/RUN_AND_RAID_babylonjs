import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { raidRespawnTicks } from '../../../src/game/raid/raid-rules.ts';
import { raidBearingDraws } from '#presentation/raid/raid-marks.ts';

function field() {
  const match = new RaidMatch(['kaiken', 'hammer', 'freesia', 'longshot']);
  const positions = [
    { x: 3, z: 4 },
    { x: 3, z: 12 },
    { x: -2, z: -18 },
    { x: 5, z: 4 },
  ];
  return {
    match,
    positions,
    draw: (slot = 0, active = true, subtick = 0) =>
      raidBearingDraws({
        view: match,
        match,
        positions,
        slot,
        subtick,
        waitingSeconds: active ? undefined : 1,
      }),
  };
}

/** The arrow among `arrows` that points from `from` toward `to`, checked to sit on the foot ring. */
function arrowToward(arrows, from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distance = Math.hypot(dx, dz);
  const found = arrows.filter(({ points: [base, tip] }) => {
    const ax = tip.x - base.x;
    const az = tip.z - base.z;
    const length = Math.hypot(ax, az);
    return (
      Math.abs(ax / length - dx / distance) < 1e-6 && Math.abs(az / length - dz / distance) < 1e-6
    );
  });
  assert.equal(found.length, 1, 'one arrow points at the runner');
  const [arrow] = found;
  const [base] = arrow.points;
  const x = base.x - from.x;
  const z = base.z - from.z;
  const radius = Math.hypot(x, z);
  assert.ok(radius > 0 && radius < 2, 'arrow sits beside the foot ring');
  assert.ok(Math.abs(x / radius - dx / distance) < 1e-6);
  assert.ok(Math.abs(z / radius - dz / distance) < 1e-6);
  return { arrow, radius };
}

const green = ({ ink }) =>
  parseInt(ink.color.slice(3, 5), 16) > parseInt(ink.color.slice(1, 3), 16);

test('foot arrows track the displayed bearings of all three runners from either team', () => {
  const { positions, draw } = field();
  let arrows = draw();
  assert.equal(arrows.length, 3);
  assert.ok(arrows.every((arrow) => arrow.kind === 'polyline' && arrow.offsets?.length === 2));
  assert.ok(green(arrowToward(arrows, positions[0], positions[1]).arrow), 'the ally is green');
  for (const slot of [2, 3])
    assert.ok(!green(arrowToward(arrows, positions[0], positions[slot]).arrow), 'rivals are red');
  // Allies come first, so a rival's arrow is drawn over them.
  assert.ok(green(arrows[0]) && !green(arrows.at(-1)));

  positions[2] = { x: 0, z: 2 };
  arrows = draw(2);
  assert.equal(arrows.length, 3);
  for (const slot of [0, 1])
    assert.ok(!green(arrowToward(arrows, positions[2], positions[slot]).arrow));
  assert.ok(green(arrowToward(arrows, positions[2], positions[3]).arrow));
});

test('overlapping rear bearings stay on the foot ring and retain their headings', () => {
  const { positions, draw } = field();
  const local = positions[0];
  const { radius } = arrowToward(draw(), local, positions[1]);
  for (const slot of [1, 2, 3]) positions[slot] = { x: local.x, z: local.z - slot * 4 };
  for (const offset of [0, 0.2]) {
    // The last enemy crosses the -PI/+PI seam beside the other rear-facing arrowheads.
    positions[2].x = local.x - offset;
    positions[3].x = local.x + offset;
    const arrows = draw();
    // Arrows pointing the same way overlap; with no offset two rivals share one heading.
    assert.equal(arrows.length, 3);
    if (offset === 0) continue;
    for (const slot of [1, 2, 3]) {
      const actual = arrowToward(arrows, local, positions[slot]).radius;
      assert.ok(Math.abs(actual - radius) < 1e-6);
    }
  }
});

test('bearings follow fallen bodies, hide concealed rivals and clear after the match', () => {
  const { match, positions, draw } = field();
  assert.equal(draw().length, 3);
  assert.ok(match.cast(2, 2));
  assert.equal(draw().length, 2, 'a rival that slips out of sight has no arrow');
  arrowToward(draw(3), positions[3], positions[2]);

  match.combatants[2].heroView.concealedUntil = match.tick;
  Object.assign(match.combatants[2], { x: 6, z: 6, deaths: 1, respawn: raidRespawnTicks(1) - 12 });
  positions[1] = { ...positions[0] };
  let arrows = draw(0, true, 0.5);
  assert.equal(arrows.length, 2, 'a runner on the same spot has no arrow');
  // In 12.5 ticks the fallen body has travelled 2.5 m rearward with the ground.
  arrowToward(arrows, positions[0], { x: 6, z: 3.5 });
  Object.assign(match.combatants[0], {
    ...positions[0],
    deaths: 1,
    respawn: raidRespawnTicks(1) - 7,
  });
  arrows = draw(0, true, 0.5);
  assert.equal(arrows.length, 3);
  const localCorpse = { x: 3, z: 2.5 };
  arrowToward(arrows, localCorpse, { x: 6, z: 3.5 });
  arrowToward(arrows, localCorpse, positions[1]);
  match.combatants[0].respawn = 0;
  assert.equal(draw(0, false).length, 0);
});
