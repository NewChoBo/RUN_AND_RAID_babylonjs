import assert from 'node:assert/strict';
import test from 'node:test';
import { thrownWeaponDraws } from '#presentation/combat/effects/motion/thrown-weapon-draws.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { combatSharedDraws } from '#presentation/combat/effects/combat-shared-draws.ts';
import { hammerFx } from '#content/combat/hero-fx/hammer.ts';

test('heroes borrowing Hammer’s ultimate deal its damage without animating his thrown prop', () => {
  for (const hero of ['orc', 'general']) {
    const match = new RaidMatch([hero, 'jade', 'flare', 'swift']);
    const [caster, ally, target, other] = match.combatants;
    for (const runner of match.combatants) runner.basic = 300;
    Object.assign(caster, { x: 0, z: -13, rage: 100 });
    Object.assign(ally, { x: -5, z: -13 });
    Object.assign(target, { x: 0, z: -6 });
    Object.assign(other, { x: 5, z: -6 });
    assert.ok(match.cast(0, 3, target.slot));
    const cue = match.actions.at(-1);
    for (let i = 0; i < 60; i++) match.step(3);
    assert.ok(
      match.healthChanges.some(
        (hit) => hit.from === 0 && hit.target === target.slot && hit.skill === 3 && hit.amount < 0,
      ),
    );
    assert.equal(cue.motionImpact, undefined);
  }
});

test('Hammer R gathers light, then throws a hammer that tumbles along its flight until contact', () => {
  const scene = (view, reducedMotion = false) =>
    thrownWeaponDraws({
      view,
      subtick: 0,
      positions: view.combatants,
      height: () => 0,
      camera: { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } },
      reducedMotion,
    });
  const shot = {
    hero: 'hammer',
    caster: 0,
    target: 'wagon',
    skill: 3,
    launchTick: 17,
    metersPerTick: 0.5,
    origin: { x: 0, height: 1.3, z: 0 },
    previous: { x: 0, height: 1.3, z: 0 },
    x: 0,
    height: 1.3,
    z: 0,
    impactTick: null,
  };
  const frame = (tick) => ({ tick, combatants: [], actions: [], homingShots: [shot] });
  assert.deepEqual(scene({ tick: 16, combatants: [], actions: [], homingShots: [] }), []);
  const parts = (draws) => draws.filter(({ kind }) => kind === 'shape');
  const launch = scene(frame(17));
  // A haft, an iron head and three bands, in a glow with a glint behind.
  assert.deepEqual(
    parts(launch).map(({ shape }) => shape),
    ['cylinder', 'box', 'box', 'box', 'box'],
  );
  assert.equal(launch.filter(({ kind }) => kind === 'sprite').length, 2);
  assert.equal(parts(launch)[2].ink.color, hammerFx.tint);
  shot.previous = { x: 0, height: 1.3, z: 0 };
  shot.x = 1;
  shot.z = 3;
  const flying = parts(scene(frame(21)));
  // The haft's middle and the head lie either side of where the shot is.
  const head = flying[1].center;
  assert.ok(Math.hypot(head.x - 1, head.y - 1.3, head.z - 3) - 0.56 < 1e-9);
  assert.notEqual(flying[0].pitch, parts(launch)[0].pitch);
  assert.equal(parts(scene(frame(21), true))[0].pitch, 0);
  shot.impactTick = 26;
  assert.deepEqual(scene(frame(26)), []);
});

for (const targetMovesAway of [false, true]) {
  test(`Hammer R keeps its burst on the contact tile ${targetMovesAway ? 'after a longer chase' : 'after a direct hit'}`, () => {
    const groundPointAfter = ({ x, z }, ticks) => ({ x, z: z - ticks / 4 });
    const match = new RaidMatch(['hammer', 'jade', 'flare', 'swift']);
    const [caster, ally, target, other] = match.combatants;
    for (const runner of match.combatants) runner.basic = 300;
    Object.assign(caster, { x: 0, z: -13, rage: 100 });
    Object.assign(ally, { x: -5, z: -13 });
    Object.assign(target, { x: 0, z: -6 });
    Object.assign(other, { x: 5, z: -6 });
    assert.ok(match.cast(0, 3, target.slot));
    const cue = match.actions.at(-1);
    const { shellColor, flashColor, ringColor } = hammerFx.skills.r.hammerImpact;
    /** The burst's shell, flash and outer ground ring, as every renderer draws them. */
    function burst(reducedMotion = false) {
      const draws = combatSharedDraws({
        view: match,
        subtick: 0,
        positions: match.combatants.map(({ x, z }) => ({ x, z })),
        height: () => 0,
        camera: { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } },
        reducedMotion,
        groundPointAfter,
      });
      const rings = draws.filter(({ kind, ink }) => kind === 'ring' && ink.color === ringColor);
      return {
        shell: draws.find(({ kind, ink }) => kind === 'shape' && ink.color === shellColor),
        flash: draws.find(({ kind, ink }) => kind === 'sprite' && ink.color === flashColor),
        ring: rings
          .map((ring) => ({ ...ring, outer: ring.radius + ring.thickness / 2 }))
          .sort((a, b) => b.outer - a.outer)[0],
      };
    }

    while (match.tick <= cue.releaseTick) match.step(3);
    assert.equal(burst().shell, undefined);
    if (targetMovesAway) target.z = 5;
    for (let i = 0; i < 2 * match.tickRate && !cue.motionImpact; i++) match.step(3);
    const { tick, point, height } = cue.motionImpact;
    if (targetMovesAway) assert.ok(tick >= 40);
    assert.equal(match.tick, tick);
    const { shell, ring, flash } = burst();
    assert.ok(shell && ring && flash);
    assert.deepEqual(shell.center, { x: point.x, y: height, z: point.z });
    const firstRadius = ring.outer;
    const still = burst(true);
    assert.ok(!still.shell && still.ring);
    assert.ok(Math.abs(still.ring.outer - 3) < 1e-9);

    const ringOnlyTick = Math.ceil(match.tickRate / 3);
    for (let i = 0; i < ringOnlyTick; i++) match.step(3);
    const later = burst();
    assert.ok(later.ring && !later.shell && !later.flash);
    assert.ok(later.ring.outer > firstRadius && later.ring.outer <= 6);
    assert.deepEqual(later.ring.center, { x: point.x, y: 0.1, z: point.z - ringOnlyTick / 4 });
    while (match.tick < tick + Math.ceil(match.tickRate * 0.6)) match.step(3);
    assert.equal(burst().ring, undefined);
  });
}
