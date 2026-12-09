import assert from 'node:assert/strict';
import test from 'node:test';
import { monsterWarningLooks, monsterWarningStyle } from '#content/monsters/monster-warnings.ts';
import { monsterModels } from '#content/monsters/monster-models.ts';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import { monsterKinds } from '#game/monsters/monster-kinds.ts';
import { survivalRunField } from '#game/survivors/survival-practice.ts';
import { survivalStageOne } from '#content/survivors/survival-stage.ts';
import {
  fuseTint,
  monsterFuse,
  monsterWarningDraws,
} from '#presentation/actors/monster-warning-draws.ts';
import { createPracticeFrames } from '#presentation/field/practice-frame.ts';
import { fieldRunDraws, practiceStageSpec } from '#presentation/field/practice-scene.ts';

await loadHeroes(['hammer', 'rend']);

const base = { clock: 0, tickRate: 30, mended: [], ground: () => 0, bodyAt: () => undefined };
const draw = (warning, clock, more = {}) =>
  monsterWarningDraws({ ...base, ...more, warnings: [warning], clock });
const lane = {
  id: 1,
  slot: 4,
  act: 'charge',
  shape: 'line',
  from: { x: 0, z: 0 },
  to: { x: 0, z: 10 },
  halfWidth: 0.8,
  warnedTick: 0,
  strikeTick: 27,
  endTick: 48,
};
const ring = (act) => ({
  id: 2,
  slot: 5,
  act,
  shape: 'ring',
  x: 3,
  z: 4,
  radius: 2.5,
  warnedTick: 0,
  strikeTick: 30,
});
const shell = { ...ring('lob'), strikeTick: 54, launchTick: 15, from: { x: 3, z: 16 } };
const peak = (draws) => Math.max(0, ...draws.map((item) => item.ink.opacity));

test('a charge lane is drawn as wide as it strikes, fills as it nears and points its way', () => {
  const early = draw(lane, 1);
  const late = draw(lane, 26);
  const strips = late.filter((item) => item.kind === 'polyline');
  const [whole, filled] = strips;
  assert.equal(whole.width, lane.halfWidth * 2);
  assert.deepEqual(
    [whole.points[0].z, whole.points.at(-1).z].map((z) => Math.round(z * 100) / 100),
    [0, 10],
  );
  assert.ok(filled.points.at(-1).z > early[1].points.at(-1).z, 'the lane fills toward the run');
  assert.ok(filled.ink.opacity > early[1].ink.opacity);
  // The two edges lie exactly on the width that strikes.
  const edges = strips.filter((item) => item.width === monsterWarningStyle.rim.width);
  assert.deepEqual(
    edges.slice(0, 2).map((edge) => Math.round(Math.abs(edge.points[0].x) * 100) / 100),
    [lane.halfWidth, lane.halfWidth],
  );
  assert.ok(late.every((item) => item.ink.color.startsWith('#')));
  assert.ok(late.some((item) => item.ink.color === monsterWarningLooks.charge.color));
  // The arrow heads point from the start toward the end.
  const head = strips.find((item) => item.points.length === 3);
  assert.ok(head.points[1].z > head.points[0].z);
});

test('the run leaves a streak behind the body, and the lane fades once it is over', () => {
  const body = { position: { x: 0, y: 0, z: 6 }, head: 2 };
  const running = draw(lane, 36, { bodyAt: (slot) => (slot === lane.slot ? body : undefined) });
  const streak = running.find((item) => item.kind === 'beam');
  assert.ok(streak.to.z < streak.from.z, 'it trails the way it came');
  assert.equal(draw(lane, 30).filter((item) => item.kind === 'beam').length, 0);
  const life = monsterWarningStyle.blow.life * 30;
  assert.ok(peak(draw(lane, lane.endTick + life * 0.9)) < peak(draw(lane, lane.endTick + 1)));
  assert.equal(draw(lane, lane.endTick + life + 1).length, 0);
});

test('a burst ring fills from its middle, then blows to its full size at once and fades', () => {
  const warning = ring('explode');
  const discOf = (clock) => draw(warning, clock).find((item) => item.kind === 'disc');
  assert.ok(discOf(25).radius > discOf(5).radius);
  assert.ok(discOf(25).ink.opacity > discOf(5).ink.opacity);
  assert.ok(discOf(29).radius <= warning.radius);
  const rim = draw(warning, 5).find((item) => item.kind === 'polyline');
  const reach = Math.hypot(rim.points[0].x - warning.x, rim.points[0].z - warning.z);
  assert.ok(Math.abs(reach - warning.radius) < 1e-9, 'the rim is the area that is struck');
  // The blow: its dome is full within the first quarter of its life, holds, then fades to none.
  const dome = (clock) => draw(warning, clock).find((item) => item.shape === 'dome');
  const { spread, life } = monsterWarningStyle.blow;
  assert.ok(spread <= life / 4);
  assert.equal(dome(30 + spread * 30).size.x, warning.radius * 2);
  assert.ok(dome(31).size.x < warning.radius * 2);
  assert.equal(dome(30 + life * 30 * 0.3).ink.opacity, dome(31).ink.opacity, 'it holds');
  assert.ok(dome(30 + life * 30 * 0.8).ink.opacity < dome(31).ink.opacity);
  assert.equal(dome(30 + life * 30 + 1), undefined);
  // The flash lies flat on the ground, so the ground never cuts it.
  const flash = draw(warning, 32).find((item) => item.ink.pattern === 'burst');
  assert.equal(flash.kind, 'disc');
  // A dark trace stays a little longer than the light.
  const after = draw(warning, 30 + life * 30 + 1);
  assert.deepEqual(
    after.map((item) => item.kind),
    ['disc'],
  );
  assert.equal(after[0].ink.color, monsterWarningStyle.scorch.color);
});

test('a body on a fuse glows and blinks faster until it bursts; reduced motion keeps it still', () => {
  const warning = ring('explode');
  const body = { position: { x: 3, y: 0, z: 4 }, head: 1.2 };
  const glow = (clock) =>
    draw(warning, clock, { bodyAt: () => body }).find((item) => item.kind === 'sprite');
  assert.ok(glow(25).width > glow(5).width);
  assert.ok(glow(5).center.y > body.head, 'over its head, not inside its body');
  assert.equal(monsterFuse([warning], 9, 10, 30), undefined);
  assert.equal(monsterFuse([warning], warning.slot, 31, 30), undefined);
  const tints = (from, to) => {
    let changes = 0;
    let last;
    for (let clock = from; clock < to; clock += 0.25) {
      const tint = fuseTint('#ff9a3d', monsterFuse([warning], warning.slot, clock, 30), false);
      if (last !== undefined && tint !== last) changes++;
      last = tint;
    }
    return changes;
  };
  assert.ok(tints(0, 15) >= 2, 'it blinks');
  assert.ok(tints(15, 30) > tints(0, 15), 'faster near the end');
  assert.equal(fuseTint('#ff9a3d', { share: 0.5, seconds: 0.4 }, true), '#ff9a3d');
});

test('a shell is gathered, flies an arc to its mark and bursts there', () => {
  const gathering = draw(shell, 5);
  assert.ok(gathering.some((item) => item.kind === 'sprite' && item.center.z === shell.from.z));
  assert.equal(gathering.filter((item) => item.shape === 'sphere').length, 0);
  const ball = (clock) => draw(shell, clock).find((item) => item.shape === 'sphere').center;
  const heights = [16, 25, 34, 44, 53].map((clock) => ball(clock).y);
  assert.ok(heights[2] > heights[0] && heights[2] > heights[4], 'it rises and comes down');
  assert.ok(heights[2] > 2.5 && heights[2] < 5, 'high enough to read, low enough to stay in view');
  // Its shadow runs along the ground under it.
  const shadow = draw(shell, 34).findLast((item) => item.kind === 'disc');
  assert.equal(shadow.ink.color, monsterWarningStyle.shell.shadow.color);
  assert.ok(Math.abs(shadow.center.z - ball(34).z) < 1e-9 && shadow.center.y < 0.1);
  assert.ok(Math.abs(ball(53.9).z - shell.z) < 0.5 && ball(53.9).y < 1);
  assert.ok(ball(16).z > 15);
  // The mark is on the ground the whole time, from before the shell leaves.
  for (const clock of [1, 20, 50])
    assert.ok(draw(shell, clock).some((item) => item.kind === 'disc'));
  assert.ok(draw(shell, 55).some((item) => item.shape === 'dome'));
});

test('a mending closes a ring over its reach and lights those it mends', () => {
  const warning = ring('mend');
  const rings = draw(warning, 15).filter((item) => item.kind === 'polyline');
  assert.equal(rings.length, 2);
  const radius = (item) => Math.hypot(item.points[0].x - warning.x, item.points[0].z - warning.z);
  assert.ok(Math.abs(radius(rings[0]) - warning.radius) < 1e-9);
  assert.ok(radius(rings[1]) < warning.radius);
  const lit = monsterWarningDraws({
    ...base,
    warnings: [],
    mended: [{ slot: 7, tick: 30 }],
    clock: 32,
    bodyAt: (slot) => (slot === 7 ? { position: { x: 1, y: 2, z: 1 }, head: 1.5 } : undefined),
  });
  assert.deepEqual(lit.map((item) => item.kind).sort(), ['beam', 'sprite']);
  assert.ok(lit.every((item) => (item.center ?? item.from).y >= 3.5, 'over its head'));
  assert.ok(lit.every((item) => item.ink.color.startsWith('#') && item.ink.blend === 'add'));
});

test('marks lie on the ground they cross, up a ledge too', () => {
  const ground = (x) => (x > 3 ? 3.5 : 0);
  const draws = monsterWarningDraws({ ...base, ground, warnings: [ring('explode')], clock: 10 });
  const heights = new Set(draws[0].points.map(({ y }) => Math.round(y * 10) / 10));
  assert.ok(heights.has(0.1) && heights.has(3.6), [...heights].join(', '));
});

/** A run whose monster of `kind` stands beside the player, with the frame built from it. */
function shown(kind, at = { x: 0, z: 1.5 }) {
  const stage = {
    ...survivalStageOne,
    introSeconds: 0.1,
    rounds: [
      {
        kind: 'horde',
        seconds: 60,
        wave: { monsters: [kind], minimum: 1, maximum: 1, intervalSeconds: 50 },
      },
    ],
  };
  const practice = survivalRunField('hammer', 4, undefined, 'assisted', stage);
  const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };
  for (let i = 0; i < 6; i++) practice.step(idle);
  const monster = practice.match.combatants.find(
    (body) => !body.respawn && practice.run.enemyKind(body.slot) === kind,
  );
  practice.match.relocate(monster.slot, at);
  const clips = { has: () => true, duration: () => 1 };
  const frames = createPracticeFrames(practice, {
    hero: clips,
    heroHeight: 2,
    monsters: Object.fromEntries(
      Object.keys(monsterModels).map((id) => ['monster.' + id, { clips, box: {} }]),
    ),
  });
  const frame = (reducedMotion = false) =>
    frames({
      position: practice.position,
      delta: { x: 0, z: 0 },
      height: 0,
      seconds: practice.tick / 30,
      dt: 1 / 30,
      subtick: 0,
      reducedMotion,
    });
  return { practice, monster, frame, step: () => practice.step(idle) };
}

test('a monster is drawn with its kind’s tint, and a champion always shows its health', () => {
  const brute = shown('brute', { x: 0, z: 12 });
  const actor = brute.frame().actors[brute.monster.slot];
  assert.equal(actor.tint, monsterModels.brute.tint);
  assert.equal(brute.monster.hp, monsterKinds.brute.hp);
  assert.ok(actor.bar, 'unhurt, its bar still shows');
  const slime = shown('slime', { x: 0, z: 12 });
  const plain = slime.frame().actors[slime.monster.slot];
  assert.equal(plain.tint, undefined);
  assert.equal(plain.bar, undefined);
  assert.ok(actor.bar.width > 1);
});

test('the scene draws an exploder’s ring and blinks its body while the fuse burns', () => {
  const { practice, monster, frame, step } = shown('exploder');
  step();
  step();
  assert.equal(practice.run.telegraphs.length, 1);
  const seen = new Set();
  let rings = 0;
  for (let i = 0; i < 20; i++) {
    const state = frame();
    seen.add(state.actors[monster.slot].tint);
    const draws = fieldRunDraws(practice.run, practice.tick, state, 30);
    rings += draws.filter((item) => item.kind === 'disc').length ? 1 : 0;
    step();
  }
  assert.deepEqual(
    [...seen].sort(),
    [monsterWarningStyle.fuse.tint, monsterModels.exploder.tint].sort(),
  );
  assert.equal(rings, 20);
  assert.equal(frame(true).actors[monster.slot].tint, monsterModels.exploder.tint);
});

test('the stage loads one model for each kind it reserves, at that kind’s size', () => {
  const spec = practiceStageSpec(
    'hammer',
    'run',
    { kind: 'glb', url: 'hero.glb' },
    undefined,
    survivalStageOne.pool,
  );
  for (const [kind, count] of Object.entries(survivalStageOne.pool)) {
    const model = spec.models.find(({ id }) => id === 'monster.' + kind);
    assert.equal(model.instances, count, kind);
    assert.equal(model.scale, monsterModels[kind].scale);
    assert.equal(model.url, monsterModels[kind].url);
  }
});
