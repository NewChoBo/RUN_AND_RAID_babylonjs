import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { combatantHeight } from '../../../src/game/combat/combatant-height.ts';
import { wagonCenter } from '../../../src/game/raid/arena/wagon.ts';
import { WAGON_BODY } from '../../../src/game/structures/wagon.ts';
import { RaidRound } from '../../../src/game/raid/session/raid-round.ts';
import { raidPingDraws } from '#presentation/raid/raid-marks.ts';

const camera = { eye: { x: 0, y: 3, z: -8 }, look: { x: 0, y: 1, z: 4 } };
const arrowColor = '#ffb72f';

function render(view, positions, subtick, slot, barHeight, wagon, wagonHeight) {
  const draws = raidPingDraws(
    { view, positions, slot, subtick, wagon, camera },
    barHeight,
    wagonHeight,
  );
  assert.ok(
    draws.every((draw) => draw.kind === 'polyline' && draw.offsets?.length === draw.points.length),
  );
  return {
    arrow: draws.filter(({ ink }) => ink.color === arrowColor),
    blade: draws.filter(({ ink }) => ink.color !== arrowColor),
  };
}

/** The blade's tip: its lowest point. */
const bladeTip = (blade) => {
  const points = blade.flatMap(({ points }) => points);
  return points.reduce((low, point) => (point.y < low.y ? point : low));
};

test('the focus pointer follows its marked enemy above the health bar, changes targets and clears with the call', () => {
  const match = new RaidMatch(['hammer', 'rildin', 'magnus', 'kali']);
  const [, , giant, assassin] = match.combatants;
  const positions = match.combatants.map(({ x, z }) => ({ x, z }));
  const barHeight = (slot) => (slot === giant.slot ? 3.2 : 2);
  const draw = (view = match, slot = 0) =>
    render(view, positions, 0.5, slot, barHeight, wagonCenter(view.tick + 0.5), 5.85);
  assert.equal(draw().blade.length, 0);
  assert.ok(match.callTarget(1, 'enemy1'));
  let shown = draw();
  assert.ok(shown.blade.length > 0);
  const restingHeight = bladeTip(shown.blade).y;
  assert.ok(restingHeight > barHeight(giant.slot));
  const top = Math.max(...shown.blade.flatMap(({ points }) => points.map(({ y }) => y)));
  const nearSize = top - restingHeight;
  positions[giant.slot] = { x: 3, z: 24 };
  giant.jumping = 8;
  shown = draw();
  const tip = bladeTip(shown.blade);
  assert.equal(tip.x, 3);
  assert.equal(tip.z, 24);
  assert.ok(Math.abs(tip.y - (restingHeight + combatantHeight(giant, 0.5))) < 1e-9);
  const lifted = Math.max(...shown.blade.flatMap(({ points }) => points.map(({ y }) => y)));
  assert.ok(Math.abs(lifted - tip.y - nearSize) < 1e-9, 'the blade keeps its size');
  assert.equal(draw(match, assassin.slot).blade.length, 0, 'the other team sees no call');
  assert.ok(match.callTarget(1, 'enemy2'));
  shown = draw();
  assert.equal(bladeTip(shown.blade).x, positions[assassin.slot].x);
  assert.ok(bladeTip(shown.blade).y < restingHeight);
  assassin.heroView.concealedUntil = match.tick + 10;
  shown = draw();
  assert.equal(shown.blade.length + shown.arrow.length, 0);
  assassin.heroView.concealedUntil = match.tick;
  shown = draw();
  assert.ok(shown.blade.length > 0);
  assert.equal(shown.arrow.length, 0);
  assassin.respawn = 30;
  assert.equal(draw().blade.length, 0);
  assert.ok(match.callTarget(0, 'wagon'));
  shown = draw();
  const carriage = wagonCenter(match.tick + 0.5);
  assert.deepEqual(bladeTip(shown.blade), { x: carriage.x, y: 5.85, z: carriage.z });
  assert.equal(shown.arrow.length, 0);
  assert.equal(
    draw({ calls: match.calls, combatants: match.combatants, tick: match.calls[0].until }).blade
      .length,
    0,
  );
  assert.ok(match.callTarget(1, 'retreat'));
  shown = draw();
  assert.equal(shown.blade.length, 0);
  assert.ok(shown.arrow.length > 0);
});

/** Every corner of the ribbons. */
const corners = (draws) =>
  draws.flatMap(({ points, offsets }) =>
    points.flatMap((point, index) => {
      const { x, y, z } = offsets[index];
      return [
        { x: point.x + x, y: point.y + y, z: point.z + z },
        { x: point.x - x, y: point.y - y, z: point.z - z },
      ];
    }),
  );

test('both movement arrows stay in the centre lane as the viewer, sender and wagon change lanes', () => {
  const match = new RaidMatch(['hammer', 'rildin', 'magnus', 'kali']);
  const positions = match.combatants.map(({ x, z }) => ({ x, z }));
  for (const movement of ['advance', 'retreat']) {
    assert.ok(match.callTarget(1, movement));
    let fixed;
    for (const side of [-1, 1]) {
      positions[0] = { x: side * 6.5, z: side * 8 };
      positions[1] = { x: -side * 3, z: side * 2 };
      const { arrow } = render(match, positions, 0, 0, () => 2, { x: -side * 1.8, z: 11 }, 5.85);
      const points = corners(arrow);
      if (fixed) assert.deepEqual(points, fixed);
      fixed = points;
      const xs = points.map((p) => p.x);
      const zs = points.map((p) => p.z);
      assert.ok(Math.abs(Math.max(...xs) + Math.min(...xs)) < 1e-5);
      assert.ok(Math.max(...zs) < wagonCenter(0).z - WAGON_BODY.halfDepth);
      // The point is on the middle line, at the end the arrow points to.
      const far = movement === 'advance' ? Math.max(...zs) : Math.min(...zs);
      const ends = points.filter((p) => Math.abs(p.z - far) < 1e-5);
      assert.ok(ends.every((p) => Math.abs(p.x) < 1e-5));
    }
    // Falling while a teammate's call is active keeps the road marker visible.
    match.combatants[0].respawn = 60;
    const { arrow } = render(match, positions, 0, 0, () => 2, wagonCenter(match.tick), 5.85);
    assert.deepEqual(corners(arrow), fixed);
    match.combatants[0].respawn = 0;
  }
});

test('each team sees its own replayed call and a fresh round clears a previously visible arrow', () => {
  const seats = ['hammer', 'jade', 'rend', 'rime'].map((hero, index) => ({
    actor: index + 1,
    hero,
  }));
  const host = new RaidRound(seats);
  const guest = new RaidRound(seats);
  assert.ok(host.enqueue(1, { seq: 1, action: 'call', payload: 'retreat' }));
  assert.ok(host.enqueue(2, { seq: 1, action: 'call', payload: 'enemy1' }));
  assert.ok(guest.replay(host.advance(1)));
  function draw(round, actor) {
    const { match } = round;
    return render(
      match,
      match.combatants,
      0,
      round.slot(actor),
      () => 2,
      wagonCenter(match.tick),
      5.85,
    );
  }
  // Both peers accepted the same calls. Only the appropriate visual reaches each allied viewer.
  assert.deepEqual(guest.match.calls, host.match.calls);
  let shown = draw(guest, 3);
  assert.ok(shown.arrow.length > 0);
  assert.equal(shown.blade.length, 0);
  shown = draw(guest, 4);
  assert.equal(shown.arrow.length, 0);
  assert.ok(shown.blade.length > 0);
  const rival = guest.match.combatants[guest.slot(1)];
  const tip = bladeTip(shown.blade);
  assert.equal(tip.x, rival.x);
  assert.equal(tip.z, rival.z);
  shown = draw(new RaidRound(seats), 4);
  assert.equal(shown.arrow.length + shown.blade.length, 0);
});
