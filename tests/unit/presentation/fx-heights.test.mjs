import assert from 'node:assert/strict';
import test from 'node:test';
import { HeroPractice } from '#game/session/hero-practice.ts';
import { feetHeight } from '#game/combat/combat-floor.ts';
import { combatEffectDraws } from '#presentation/combat/effects/combat-effect-draws.ts';
import { combatAccentDraws } from '#presentation/combat/effects/combat-accent-draws.ts';
import { flyingShotDraws } from '#presentation/combat/effects/motion/flying-shot-draws.ts';

import { createPracticeScene } from '#presentation/field/practice-scene.ts';
import { createFxHomingSampler } from '#presentation/combat/effects/effect-space.ts';

const ledge = 4.2;
const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };
const target = { x: 8, z: 15 };
const camera = { eye: { x: 7, y: 10, z: 5 }, look: { x: 7, y: 5, z: 15 } };

function field(hero) {
  const practice = new HeroPractice(hero, 'terrain', 1);
  const [runner, dummy] = practice.match.combatants;
  Object.assign(runner, { x: 7, z: 15, floor: ledge, rage: 100, basic: 0 });
  Object.assign(dummy, { ...target, floor: ledge });
  assert.equal(practice.terrain.groundAt(runner.x, runner.z), ledge);
  return practice;
}

// Render the same recorded combat in two world coordinate systems. Only absolute heights move:
// action offsets, recorded homing heights, artwork and camera-facing vectors stay identical.
function sceneAt(practice, zero = 0) {
  const match = practice.combatView;
  const combatants = match.combatants.map((r) => ({ ...r, floor: r.floor - zero }));
  const view = {
    tick: match.tick,
    combatants,
    actions: match.actions,
    knockouts: match.knockouts,
    homingShots: match.homingShots,
    areaImpacts: match.areaImpacts,
    healthChanges: match.healthChanges.map((h) => ({ ...h, elevation: h.elevation - zero })),
    projectiles: match.projectiles.map((p) => ({ ...p, height: p.height - zero })),
    endedProjectiles: match.endedProjectiles.map((p) => ({ ...p, height: p.height - zero })),
  };
  return {
    view,
    positions: combatants,
    camera,
    subtick: 0.5,
    reducedMotion: false,
    height: (slot) => feetHeight(combatants[slot], 0.5),
    groundAt: (x, z) => practice.terrain.groundAt(x, z) - zero,
  };
}

function points(draw) {
  return draw.points ?? (draw.from ? [draw.from, draw.to] : [draw.center]);
}
for (const hero of ['hammer', 'longshot', 'kali', 'alice', 'froze', 'hof']) {
  test(hero + ' combat FX follow the 4.2 metre ledge through basics and Q/W/E/R', () => {
    const seen = new Set();
    let checked = 0;
    for (const skill of ['basic', 'q', 'w', 'e', 'r']) {
      const practice = field(hero);
      if (hero === 'hof' && skill === 'r') {
        practice.step({ ...idle, skill: 'q', target });
        for (let i = 0; i < 20; i++) practice.step(idle);
        practice.match.combatants[0].rage = 100;
      }
      const slot = skill === 'basic' ? skill : 'qwer'.indexOf(skill);
      for (let i = 0; i < 64; i++) {
        practice.step({
          ...idle,
          auto: skill === 'basic',
          ...(i === 0 && skill !== 'basic' && { skill, target, skillTarget: 1 }),
        });
        if (practice.match.actions.some((a) => a.slot === 0 && a.skill === slot)) seen.add(skill);
        const scene = sceneAt(practice);
        const shifted = sceneAt(practice, ledge);
        for (const render of [combatEffectDraws, combatAccentDraws, flyingShotDraws]) {
          const high = render(scene);
          const low = render(shifted);
          assert.equal(high.length, low.length);
          for (const [j, draw] of high.entries()) {
            const reference = points(low[j]);
            for (const [k, point] of points(draw).entries()) {
              assert.ok(
                Math.abs(point.y - reference[k].y - ledge) < 1e-8,
                `${hero} ${skill} tick ${i} ${draw.kind} at ${point.y} (reference ${reference[k].y})`,
              );
              checked++;
            }
          }
        }
      }
    }
    assert.deepEqual([...seen], ['basic', 'q', 'w', 'e', 'r']);
    assert.ok(checked > 0);
  });
}

function rainRim(draw, target) {
  return (
    draw.kind === 'polyline' &&
    draw.offsets &&
    draw.points.every((p) => Math.abs(Math.hypot(p.x - target.x, p.z - target.z) - 3) < 0.05)
  );
}

function rimFloors(draw, terrain) {
  return draw.points.flatMap((p, i) =>
    [-1, 1].map((sign) => {
      const edge = draw.offsets[i];
      const floor = terrain.groundAt(p.x + sign * edge.x, p.z + sign * edge.z);
      assert.ok(Math.abs(p.y + sign * edge.y - floor - 0.07) < 1e-6);
      return floor;
    }),
  );
}

test('arrow rain marks each surface across the ledge edge', () => {
  const practice = field('longshot');
  const target = { x: 3, z: 15 };
  practice.step({ ...idle, skill: 'w', target });
  const heights = new Set();
  for (let i = 0; i < 65; i++) {
    practice.step(idle);
    for (const draw of combatAccentDraws(sceneAt(practice))) {
      if (rainRim(draw, target))
        for (const floor of rimFloors(draw, practice.terrain)) heights.add(floor);
    }
  }
  assert.ok(heights.has(0) && heights.has(ledge));
});

test('the survival scene puts the arrow rain boundary on the raised terrace', () => {
  const practice = field('longshot');
  const scene = createPracticeScene(practice, {
    models: {
      hero: {
        clips: [],
        box: { foot: 0, head: 2, halfWidth: 0.5, halfDepth: 0.5 },
      },
    },
  });
  practice.step({ ...idle, skill: 'w', target });
  for (let i = 0; i < 25; i++) {
    practice.step(idle);
    const { frame } = scene({
      position: practice.position,
      delta: idle.move,
      height: practice.height,
      seconds: i / 30,
      dt: 1 / 30,
      subtick: 0.5,
      reducedMotion: false,
    });
    const rim = frame.draws.find((draw) => rainRim(draw, target));
    if (rim) {
      assert.ok(rimFloors(rim, practice.terrain).includes(ledge));
      return;
    }
  }
  assert.fail('no arrow rain rim at the target');
});

test('homing release and aim use the separate floors of the shooter and airborne target', () => {
  const practice = field('longshot');
  const { combatants } = practice.match;
  const [shooter, victim] = combatants;
  Object.assign(victim, { x: 3, z: 15, floor: 0, jumping: 10 });
  const shot = {
    x: shooter.x,
    z: shooter.z,
    height: 1,
    target: 1,
    metersPerTick: 1,
    impactTick: null,
  };
  shot.origin = shot.previous = { x: shot.x, z: shot.z, height: 1 };
  const homing = createFxHomingSampler(undefined, undefined, practice.terrain.groundAt);
  assert.equal(homing.sample(shot, combatants, 0, 0).height, feetHeight(shooter) + 1);
  assert.equal(homing.aim(shot, combatants, 0, 0.5).height, feetHeight(victim, 0.5) + 1);
});

test('straight arrows and their wakes keep their launch height over lower ground', () => {
  const practice = field('longshot');
  const runner = practice.match.combatants[0];
  Object.assign(runner, { x: 5.5, z: 15 });
  practice.step({ ...idle, skill: 'q', target: { x: 0, z: 15 } });
  for (let i = 0; i < 35; i++) {
    practice.step(idle);
    const scene = sceneAt(practice);
    const draws = flyingShotDraws(scene);
    const tip = draws.find(
      (d) => d.shape === 'cone' && scene.groundAt(d.center.x, d.center.z) === 0,
    );
    if (!tip) continue;
    assert.equal(tip.center.y, ledge + 1);
    // The wake behind it flies as high.
    assert.ok(draws.some((d) => d.kind === 'sprite' && d.center.y === tip.center.y));
    return;
  }
  assert.fail('no arrow observed beyond the terrace');
});
