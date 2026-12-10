import assert from 'node:assert/strict';
import test from 'node:test';
import { hofTurretView } from '../../../src/game/heroes/hof/hof-turret-view.ts';
import { championDamage } from '../../../src/content/combat/hero-defenses.ts';
import { Deployables } from '../../../src/game/combat/deployables.ts';
import { heroCatalog } from '../../../src/game/heroes/hero-catalog.ts';
import { combatantHeight } from '../../../src/game/combat/combatant-height.ts';
import { RaidMatch, WAGON } from '../../../src/game/raid/raid-match.ts';
import { RaidRound } from '../../../src/game/raid/session/raid-round.ts';
import { RAID_HZ, RAID_LOCOMOTION, RAID_RUN_LIMIT_X } from '../../../src/game/raid/raid-rules.ts';
import { wagonContact } from '../../../src/game/raid/arena/wagon.ts';
import {
  RAID_FRONT_Z,
  RAID_REAR_Z,
  raidRunnerPositionAfter,
} from '../../../src/game/raid/movement/runner-motion.ts';
import { movementInput } from '../../../src/game/combat/movement/movement-input.ts';
import { advance } from '../../support/match.mjs';

function arena(roster, loadouts = []) {
  const m = new RaidMatch(roster, undefined, loadouts);
  for (const r of m.combatants)
    Object.assign(r, { basic: 10000, x: 0, z: 0, brake: 0.4, appliedBrake: 0.4 });
  return m;
}

test('Rolling Shot moves on the selected course heading during the original flip and lands five separate arrows', () => {
  const m = arena(['longshot', 'hof', 'hammer', 'jade']);
  const [archer, , enemy, far] = m.combatants;
  enemy.x = 2.5;
  enemy.z = -0.6;
  far.x = -6;
  const farHealth = far.hp;
  const health = enemy.hp,
    start = { x: archer.x, z: archer.z };
  assert.ok(m.move(0, 1, 0));
  const aim = m.previewSkill(0, 2, null);
  const strafeX = (ticks) =>
    Math.min(start.x + (ticks / RAID_HZ) * RAID_LOCOMOTION.strafeMetresPerSecond, RAID_RUN_LIMIT_X);
  assert.equal(aim.dash.end.x, strafeX(aim.dash.ticks));
  assert.ok(Math.abs(aim.dash.end.z) < 1e-9);
  assert.ok(m.cast(0, 2));
  const releases = [],
    impacts = [];
  for (let i = 1; i <= 45; i++) {
    // Each arrow reaches 1.5 m around where it lands, so the rival keeps pace under the archer.
    Object.assign(enemy, { x: archer.x + 0.8, z: archer.z - 0.6 });
    m.step();
    if (archer.heroView.airArrows.some((a) => a.tick === i)) releases.push(i);
    if (m.healthChanges.some((h) => h.tick === i && h.from === 0 && h.target === 2))
      impacts.push(i);
    assert.ok(Math.abs(archer.x - strafeX(i)) < 1e-8);
    if (i === 18) assert.ok(combatantHeight(archer) > 1);
    if (i >= 36) assert.ok(combatantHeight(archer) < 0.02);
  }
  assert.deepEqual(releases, [7, 13, 19, 25, 31]);
  assert.deepEqual(
    impacts,
    releases.map((t) => t + 3),
  );
  assert.ok(Math.abs(archer.x - aim.dash.end.x) < 1e-8);
  assert.equal(archer.z, aim.dash.end.z);
  assert.equal(archer.dash, null);
  assert.equal(health - enemy.hp, 5 * championDamage(enemy.hero, 'magic', 55));
  assert.equal(far.hp, farHealth); // Jade stayed outside the flight path.
});
test('Rolling Shot starts on the ground, retreats on backward input and stops firing if interrupted', () => {
  const m = arena(['longshot', 'hof', 'hammer', 'jade']),
    r = m.combatants[0];
  assert.ok(m.jump(0));
  advance(m, 6);
  assert.ok(combatantHeight(r) > 0);
  assert.equal(m.previewSkill(0, 2, null).status, 'unavailable');
  assert.equal(m.cast(0, 2), false);
  assert.equal(r.cooldowns[2], 0);
  while (r.jumping) advance(m, 1);
  const startZ = r.z;
  assert.ok(m.move(0, 0, 1, true));
  assert.ok(m.cast(0, 2));
  assert.equal(combatantHeight(r), 0);
  advance(m, 7);
  assert.ok(combatantHeight(r) > 0);
  assert.ok(r.z < startZ && r.heroView.airArrows.length === 1);
  const [lastArrow] = r.heroView.airArrows;
  r.stunned = 5;
  advance(m, 12);
  assert.equal(r.dash, null);
  assert.deepEqual(r.heroView.airArrows, [lastArrow]);
  advance(m, 2);
  assert.equal(r.heroView.airArrows.length, 0);
  r.cooldowns[2] = 0;
  r.x = RAID_RUN_LIMIT_X - 0.5;
  assert.ok(m.move(0, 1, 0));
  const aim = m.previewSkill(0, 2, null);
  assert.equal(aim.dash.end.x, RAID_RUN_LIMIT_X);
  assert.ok(m.cast(0, 2));
  advance(m, 45);
  assert.equal(r.x, aim.dash.end.x);
});
test('Rolling Shot changes direction in flight and each arrow launches from the steered path', () => {
  const m = arena(['longshot', 'hof', 'hammer', 'jade']);
  const [r, , lead, far] = m.combatants;
  lead.x = far.x = -7;
  assert.ok(m.move(0, 0, 0));
  const idlePosition = { x: r.x, z: r.z };
  assert.deepEqual(m.previewSkill(0, 2, null).dash.end, idlePosition);
  assert.ok(m.cast(0, 2));
  advance(m, 8);
  const start = { x: r.x, z: r.z };
  assert.deepEqual(start, idlePosition);

  assert.ok(m.move(0, 1, 0));
  assert.deepEqual(raidRunnerPositionAfter(r, 0), start);
  assert.equal(r.dash.facing, Math.PI / 2);
  assert.ok(raidRunnerPositionAfter(r, 0.5).x > start.x);
  advance(m, 5);
  assert.ok(r.x > start.x);
  assert.equal(r.heroView.airArrows.at(-1).tick, 13);
  assert.equal(r.heroView.airArrows.at(-1).x, r.x);

  const right = r.x;
  assert.ok(m.move(0, -1, 0));
  advance(m, 6);
  assert.ok(r.x < right);
  assert.equal(r.heroView.airArrows.at(-1).x, r.x);

  const beforeRetreat = r.z;
  assert.ok(m.move(0, 0, 1, true));
  advance(m, 6);
  const behind = r.z;
  assert.ok(behind < beforeRetreat);
  assert.equal(r.heroView.airArrows.at(-1).z, behind);

  assert.ok(m.move(0, 0, 0));
  advance(m, 6);
  assert.equal(r.dash.facing, Math.PI);
  assert.equal(r.z, behind);
  assert.equal(r.heroView.airArrows.at(-1).tick, 31);
  assert.equal(r.heroView.airArrows.at(-1).z, r.z);
  assert.ok(m.applyMovement(0, { side: 0, brake: 0, yaw: 0, steeringStrength: 1 }));
  advance(m, 3);
  assert.ok(r.z > behind);
  assert.ok(m.move(0, 0, 0));
  const stopped = { x: r.x, z: r.z };
  advance(m, 11);
  assert.deepEqual({ x: r.x, z: r.z }, stopped);
  assert.equal(r.dash, null);
});

test('steering back in Rolling Shot retreats over the ground while the wagon pulls away', () => {
  const m = arena(['longshot', 'hof', 'hammer', 'jade']);
  const [r] = m.combatants;
  assert.ok(m.move(0, 0, 1, true));
  assert.ok(m.cast(0, 2));
  advance(m, 8);
  const from = r.z;
  advance(m, RAID_HZ);
  const { walkMetresPerSecond, roadMetresPerSecond } = RAID_LOCOMOTION;
  // One second in the wagon frame: the walk back plus the road the wagon covers.
  assert.ok(Math.abs(from - r.z - (roadMetresPerSecond - walkMetresPerSecond)) < 1e-6);
});

test('steered Rolling Shot can turn away from the parapet', () => {
  const roster = ['longshot', 'hof', 'hammer', 'jade'];
  const turn = (m) => {
    const [r] = m.combatants;
    r.x = RAID_RUN_LIMIT_X - 0.06;
    assert.ok(m.move(0, 0, 0));
    assert.ok(m.cast(0, 2));
    advance(m, 8);
    assert.ok(m.move(0, 1, 0));
    advance(m, 4);
    assert.ok(m.move(0, -1, 0));
    advance(m, 4);
    return r.x;
  };
  const current = arena(roster);
  assert.ok(turn(current) < RAID_RUN_LIMIT_X - 0.4);
});

test('host and peer resolve Rolling Shot steering and arrow releases on the same ticks', () => {
  const seats = ['longshot', 'hof', 'hammer', 'jade'].map((hero, index) => ({
    actor: index + 1,
    hero,
  }));
  const host = new RaidRound(seats),
    peer = new RaidRound(seats);
  const slot = host.slot(1);
  assert.ok(host.enqueue(1, { seq: 1, action: 'cast', payload: { skill: 2 } }));
  assert.ok(peer.replay(host.advance(6)));
  for (const [i, input] of [
    [1, 0],
    [-0.6, 0],
    [0, 1],
    [0, 0],
  ].entries()) {
    assert.ok(
      host.enqueue(1, { seq: i + 2, action: 'move', payload: movementInput(...input, true) }),
    );
    assert.ok(peer.replay(host.advance(6)));
    const a = host.match.combatants[slot],
      b = peer.match.combatants[slot];
    assert.equal(a.x, b.x);
    assert.equal(a.z, b.z);
    assert.deepEqual(a.heroView.airArrows, b.heroView.airArrows);
  }
});
test('three independent Hof installations fire from range, apply frost on arrival and overload after three uninterrupted seconds', () => {
  const m = arena(['hof', 'longshot', 'hammer', 'jade']),
    r = m.combatants[0],
    enemy = m.combatants[2];
  enemy.hp = 1000;
  enemy.z = 4;
  m.combatants[3].x = 100;
  const point = { x: 0, z: 6 };
  assert.equal(m.cast(0, 0, { x: 0, z: 6.1 }), false);
  for (const slot of [0, 1, 2]) assert.ok(m.cast(0, slot, point));
  assert.deepEqual(
    m.actions.map((action) => action.sound.clip),
    ['shot', 'ice', 'spark'],
  );
  assert.deepEqual(
    hofTurretView(r.heroView).turrets.map((t) => t.slot),
    [0, 1, 2],
  );
  advance(m, 30);
  assert.ok(m.jump(enemy.slot));
  advance(m, 5);
  assert.ok(hofTurretView(r.heroView).turrets.every((t) => !t.shot));
  m.step();
  assert.deepEqual(
    hofTurretView(r.heroView).turrets.map((t) => t.shot.tick),
    [36, 36, 36],
  );
  const shots = [...hofTurretView(r.heroView).turretShots];
  assert.deepEqual(
    shots,
    hofTurretView(r.heroView).turrets.map((t) => t.shot),
  );
  const cues = r.heroView.soundCues;
  for (const [index, cue] of cues.entries()) assert.equal(cue, shots[index]);
  assert.deepEqual(
    cues.map((cue) => cue.clip),
    ['shot', 'ice', 'spark'],
  );
  assert.ok(shots.every((s) => s.target === enemy.slot && !s.overload));
  assert.ok(shots.every((s) => s.toY === 1 + combatantHeight(enemy) && s.toY > 1));
  assert.deepEqual(
    m.healthChanges.filter((h) => h.tick === 36 && h.from === r.slot).map((h) => h.visual),
    ['lightning'],
  );
  assert.equal(enemy.slows.length, 0);
  assert.ok(shots[1].impactTick > 36);
  assert.ok(shots[0].impactTick > 36);
  advance(m, Math.max(shots[0].impactTick, shots[1].impactTick) - m.tick);
  assert.ok(
    m.healthChanges.some(
      (h) => h.tick === shots[0].impactTick && h.from === r.slot && h.visual === 'physical',
    ),
  );
  assert.ok(
    m.healthChanges.some(
      (h) => h.tick === shots[1].impactTick && h.from === r.slot && h.visual === 'ice',
    ),
  );
  assert.equal(enemy.slows[0].percent, 15);
  advance(m, 125 - m.tick);
  assert.equal(enemy.silenced, 0);
  m.step();
  assert.equal(enemy.silenced, 30);
  const pulses = hofTurretView(r.heroView).turretShots.filter(
    (s) => s.tick === 126 && s.slot === 2,
  );
  assert.equal(pulses.length, 1);
  assert.equal(pulses[0].overload, true);
  assert.equal(
    m.healthChanges.filter((h) => h.tick === 126 && h.from === r.slot && h.visual === 'lightning')
      .length,
    2,
  );
  advance(m, 31);
  assert.equal(enemy.silenced, 0);
  assert.ok(hofTurretView(r.heroView).turrets.length === 3);
  advance(m, 31);
  assert.ok(hofTurretView(r.heroView).turrets.every((t) => t.x === 0 && t.z === 6));
  r.cooldowns[0] = 0;
  assert.ok(m.cast(0, 0, { x: 1, z: 1 }));
  assert.equal(hofTurretView(r.heroView).turrets.length, 3);
  assert.equal(hofTurretView(r.heroView).turrets.find((t) => t.slot === 0).x, 1);
});
test('Remote Detonation originates at each owned turret, applies overlap and boss reductions, and refunds the remaining cooldown', () => {
  const m = arena(['hof', 'hof', 'hammer', 'jade']),
    [r, ally, enemy] = m.combatants;
  r.z = ally.z = 6;
  enemy.z = 8;
  enemy.hp = 1740;
  assert.equal(m.cast(0, 3), false);
  // A blast reaches 3 m, so the turrets stand within that of the hull and of the rival.
  for (const slot of [0, 1, 2]) assert.ok(m.cast(0, slot, { x: slot - 1, z: 7 }));
  assert.ok(m.cast(1, 0, { x: -1, z: 7 }));
  r.z = -15;
  r.rage = 100;
  assert.ok(m.cast(0, 3));
  assert.equal(hofTurretView(r.heroView).turrets.length, 0);
  assert.equal(hofTurretView(ally.heroView).turrets.length, 1);
  assert.deepEqual(r.cooldowns.slice(0, 3), [225, 225, 240]);
  assert.equal(hofTurretView(r.heroView).blasts.length, 3);
  m.step();
  assert.equal(m.damage[0], 323);
  assert.equal(enemy.hp, 1740 - championDamage(enemy.hero, 'magic', 646));
  assert.equal(
    m.healthChanges.filter((h) => h.tick === 1 && h.from === 0 && h.target === 'wagon').length,
    1,
  );
  assert.ok(WAGON.z - r.z > 6);
});
test('Hof turrets use their own skill ranks, refresh on replacement, and expire', () => {
  const roster = ['hof', 'longshot', 'hammer', 'jade'];
  const pos = { x: 0, z: 3 };
  const lifetime = 15 * RAID_HZ;
  const m = arena(roster, [{ ranks: [4, 1, 1] }]);
  const [owner] = m.combatants;
  owner.hp = 10000;
  assert.ok(m.cast(0, 0, pos));
  assert.ok(m.cast(0, 1, pos));
  const [gun, ice] = hofTurretView(owner.heroView).turrets;
  assert.deepEqual(
    [gun.vitals.hp, ice.vitals.hp, gun.vitals.expiresAt, ice.vitals.expiresAt],
    [360, 195, lifetime, lifetime],
  );
  advance(m, 30);
  assert.equal(gun.vitals.hp, gun.vitals.maxHp);
  owner.cooldowns[0] = 0;
  assert.ok(m.cast(0, 0, pos));
  const replacement = hofTurretView(owner.heroView).turrets.at(-1);
  assert.notEqual(replacement.id, gun.id);
  assert.equal(replacement.vitals.expiresAt, lifetime + 30);
  advance(m, lifetime - m.tick - 1);
  assert.deepEqual(
    hofTurretView(owner.heroView).turrets.map((t) => t.id),
    [ice.id, replacement.id],
  );
  m.step();
  assert.deepEqual(
    hofTurretView(owner.heroView).turrets.map((t) => t.id),
    [replacement.id],
  );
  advance(m, 30);
  assert.equal(hofTurretView(owner.heroView).turrets.length, 0);
  owner.rage = 100;
  assert.equal(m.cast(0, 3), false);
});

test('all Hof turrets use the runner bounds for preview and cast, including the exact edge', () => {
  const roster = ['hof', 'longshot', 'hammer', 'jade'];
  const cases = [
    [
      { x: -RAID_RUN_LIMIT_X, z: 0 },
      { x: -0.01, z: 0 },
    ],
    [
      { x: RAID_RUN_LIMIT_X, z: 0 },
      { x: 0.01, z: 0 },
    ],
    [
      { x: 0, z: RAID_FRONT_Z },
      { x: 0, z: 0.01 },
    ],
    [
      { x: 0, z: RAID_REAR_Z },
      { x: 0, z: -0.01 },
    ],
  ];
  for (const [edge, offset] of cases) {
    const m = arena(roster);
    const [owner, ally] = m.combatants;
    Object.assign(owner, edge);
    Object.assign(ally, edge);
    const outside = { x: edge.x + offset.x, z: edge.z + offset.z };
    for (const skill of [0, 1, 2]) {
      assert.equal(m.previewSkill(0, skill, outside).status, 'invalidGround');
      assert.equal(m.cast(0, skill, outside), false);
      assert.equal(owner.cooldowns[skill], 0);
      assert.equal(m.previewSkill(0, skill, edge).status, 'ready');
      assert.ok(m.cast(0, skill, edge));
    }
    assert.deepEqual(
      hofTurretView(owner.heroView).turrets.map(({ x, z }) => ({ x, z })),
      [edge, edge, edge],
    );
    assert.equal(m.previewSkill(1, 1, outside).status, 'ready'); // Longshot's ranged field.
  }
});

test('a non-Hof deployment participates in combat and expires without a hero-specific hook', (t) => {
  const deployment = new Deployables();
  const create = heroCatalog.alice.create;
  t.mock.method(heroCatalog.alice, 'create', () => {
    const runtime = create();
    return { ...runtime, events: Object.assign(runtime.events, { deployment }) };
  });
  const m = arena(['alice', 'jade', 'flare', 'hammer']);
  m.combatants[0].x = m.combatants[1].x = -6;
  deployment.place(
    { x: 0, z: 3 },
    m.tick,
    m.combatants[0],
    { maxHp: 870, lifetimeTicks: 10, contactRadius: 0.4 },
    { purpose: 'healing' },
  );
  const [placed] = deployment.items;
  assert.ok(m.cast(2, 1));
  m.step();
  assert.equal(placed.vitals.hp, 765);
  assert.equal(deployment.items.length, 1);
  advance(m, 9);
  assert.equal(deployment.items.length, 0);
});
test('enemy projectiles, area attacks and basics damage a turret without crediting a knockout', () => {
  const m = arena(['hof', 'flare', 'flare', 'jade']);
  const [owner, ally, enemy, far] = m.combatants;
  far.x = -6;
  assert.ok(m.cast(0, 0, { x: 0, z: 3 }));
  owner.x = -6;
  ally.x = -5;
  const [turret] = hofTurretView(owner.heroView).turrets;
  // Give the installation enough HP to exercise several hits before the final blow.
  turret.vitals.hp = 700;
  assert.ok(m.cast(1, 1));
  assert.ok(m.cast(2, 1));
  m.step();
  const afterArea = 700 - 105;
  assert.equal(turret.vitals.hp, afterArea);
  assert.ok(m.cast(2, 0, { dx: 0, dz: 1 }));
  advance(m, 20);
  assert.equal(turret.vitals.hp, afterArea - 110);
  turret.vitals.hp = enemy.stats.basicAttack;
  enemy.basic = 0;
  m.step();
  assert.equal(turret.vitals.hp, enemy.stats.basicAttack);
  const basic = m.actions.findLast((cue) => cue.slot === enemy.slot && cue.skill === 'basic');
  advance(m, basic.releaseTick - m.tick);
  while (m.homingShots.some((shot) => shot.target === turret.targetId && shot.impactTick === null))
    m.step();
  assert.equal(turret.vitals.hp, 0);
  assert.equal(hofTurretView(owner.heroView).turrets.length, 0);
  assert.equal(enemy.kills, 0);
  assert.equal(owner.deaths, 0);
  assert.equal(m.knockouts.length, 0);
});
test('each turret hits its own wagon contact and a completed shot survives replacement and detonation', () => {
  const m = arena(['hof', 'alice', 'hammer', 'jade']);
  const owner = m.combatants[0];
  owner.z = 6;
  m.combatants[2].z = m.combatants[3].z = -15;
  const positions = [
    { x: -4, z: 7 },
    { x: 4, z: 7 },
    { x: 0, z: 7 },
  ];
  for (const [slot, point] of positions.entries()) assert.ok(m.cast(owner.slot, slot, point));
  owner.x = 5;
  advance(m, 36);
  const shots = [...hofTurretView(owner.heroView).turretShots];
  assert.equal(shots.length, 3);
  assert.equal(m.healthChanges.filter((h) => h.from === owner.slot && h.tick === 36).length, 1);
  advance(m, Math.max(...shots.map((shot) => shot.impactTick)) - m.tick);
  for (const [i, s] of shots.entries()) {
    assert.equal(s.slot, i);
    assert.equal(s.turretId, hofTurretView(owner.heroView).turrets[i].id);
    assert.deepEqual(s.from, positions[i]);
    assert.equal(s.target, 'wagon');
    assert.equal(s.toY, 1.9);
    const contact = wagonContact(s.from, s.impactTick);
    assert.deepEqual({ x: s.x, z: s.z }, contact);
    const hit = m.healthChanges.find(
      (h) =>
        h.from === owner.slot &&
        h.tick === s.impactTick &&
        h.visual === ['physical', 'ice', 'lightning'][i],
    );
    assert.deepEqual({ x: hit.x, z: hit.z }, contact);
  }
  owner.cooldowns[0] = 0;
  assert.ok(m.cast(owner.slot, 0, { x: 5, z: 7 }));
  const replacement = hofTurretView(owner.heroView).turrets.find((t) => t.slot === 0);
  assert.notEqual(replacement.id, shots[0].turretId);
  assert.equal(replacement.shot, undefined);
  owner.rage = 100;
  assert.ok(m.cast(owner.slot, 3));
  assert.equal(hofTurretView(owner.heroView).turrets.length, 0);
  assert.deepEqual(hofTurretView(owner.heroView).turretShots, shots);
  assert.deepEqual(
    hofTurretView(owner.heroView).blasts.map((b) => b.turretId),
    [shots[1].turretId, shots[2].turretId, replacement.id],
  );
  assert.deepEqual(
    hofTurretView(owner.heroView).blasts.map((b) => b.slot),
    [1, 2, 0],
  );
  m.step();
  const blast = m.healthChanges.filter((h) => h.tick === m.tick && h.from === owner.slot);
  assert.equal(blast.length, 1);
  assert.deepEqual({ x: blast[0].x, z: blast[0].z }, wagonContact(positions[2], 36));
  advance(m, 66 - m.tick);
  assert.deepEqual(hofTurretView(owner.heroView).turretShots, []);
  assert.deepEqual(hofTurretView(owner.heroView).blasts, []);
});
test('batched private-room replay preserves each installation and its independent shots', () => {
  const seats = ['hof', 'longshot', 'alice', 'hammer'].map((hero, i) => ({ actor: i + 1, hero }));
  const host = new RaidRound(seats),
    guest = new RaidRound(seats);
  const slot = host.slot(1);
  for (const { match } of [host, guest]) {
    for (const r of match.combatants)
      Object.assign(r, { x: 0, z: 0, brake: 0.4, appliedBrake: 0.4, basic: 1000 });
  }
  for (const skill of [0, 1, 2])
    assert.ok(
      host.enqueue(1, { seq: skill + 1, action: 'cast', payload: { skill, x: skill - 1, z: 2 } }),
    );
  const fired = new Set();
  for (let i = 0; i < 22; i++) {
    const batch = JSON.parse(JSON.stringify(host.advance(6)));
    assert.ok(guest.replay(batch));
    const view = host.match.combatants[slot].heroView;
    assert.deepEqual(guest.match.combatants[slot].heroView, view);
    assert.deepEqual(guest.match.healthChanges, host.match.healthChanges);
    for (const s of hofTurretView(view).turretShots) fired.add(s.slot);
  }
  assert.deepEqual([...fired].sort(), [0, 1, 2]);
});
test('electric contact breaks on range loss, concealment and KO, and overload follows the new contact clock', () => {
  const m = arena(['hof', 'alice', 'freesia', 'hammer']);
  const [owner, , target, other] = m.combatants;
  owner.z = -10;
  target.z = -9;
  target.hp = 1000;
  other.z = 7;
  assert.ok(m.cast(owner.slot, 2, { x: 0, z: -10 }));
  const turret = hofTurretView(owner.heroView).turrets[0];
  advance(m, 40);
  assert.deepEqual([turret.target, turret.contactSince], [target.slot, 36]);
  target.z = 7;
  m.step();
  assert.equal(turret.target, undefined);
  assert.equal(turret.contactSince, undefined);
  target.z = -9;
  m.step();
  assert.equal(turret.contactSince, 42);
  assert.ok(m.cast(target.slot, 2));
  other.z = -8;
  m.step();
  assert.deepEqual([turret.target, turret.contactSince], [other.slot, 43]);
  other.respawn = 150;
  m.step();
  assert.equal(turret.target, undefined);
  advance(m, target.heroView.concealedUntil - m.tick);
  assert.deepEqual([turret.target, turret.contactSince], [target.slot, m.tick]);
  other.respawn = 0;
  other.z = -10;
  m.step();
  assert.equal(turret.target, other.slot);
  other.z = 7;
  m.step();
  const start = m.tick;
  assert.deepEqual([turret.target, turret.contactSince], [target.slot, start]);
  for (let i = 0; i < 2; i++) {
    advance(m, 89);
    assert.equal(target.silenced, 0);
    m.step();
    assert.equal(turret.shot.overload, true);
    assert.equal(turret.shot.tick, start + 90 * (i + 1));
    assert.equal(target.silenced, 30);
    // A target change between regular pulses never adds an extra ordinary pulse.
    const electricHits = m.healthChanges.filter((h) => h.from === owner.slot && h.tick === m.tick);
    assert.deepEqual(
      electricHits.map((h) => h.amount),
      [-championDamage(target.hero, 'magic', 34)],
    );
  }
});
test('a frost round follows its selected recipient through replacement and detonation, drops a lost target and never transfers its slow', () => {
  for (const lost of [false, true]) {
    const m = arena(['hof', 'alice', 'hammer', 'jade']);
    const [owner, , target, other] = m.combatants;
    owner.z = -9;
    target.z = -2;
    other.z = 5;
    assert.ok(m.cast(owner.slot, 1, { x: 0, z: -9 }));
    advance(m, 36);
    const shot = hofTurretView(owner.heroView).turretShots[0];
    const arrival = shot.impactTick;
    assert.equal(shot.target, target.slot);
    assert.ok(arrival > m.tick + 1);
    owner.cooldowns[1] = 0;
    assert.ok(m.cast(owner.slot, 1, { x: -3, z: -9 }));
    owner.rage = 100;
    assert.ok(m.cast(owner.slot, 3));
    assert.deepEqual(hofTurretView(owner.heroView).turrets, []);
    assert.equal(hofTurretView(owner.heroView).turretShots[0], shot);
    target.x = 3;
    other.z = -6;
    if (lost) target.respawn = 90;
    advance(m, arrival - m.tick - 1);
    assert.equal(target.slowed, 0);
    const before = target.hp;
    m.step();
    const hits = m.healthChanges.filter((h) => h.visual === 'ice' && h.from === owner.slot);
    assert.equal(shot.impactTick, arrival);
    assert.equal(other.slowed, 0);
    if (lost) assert.deepEqual(hits, []);
    else {
      assert.equal(before - target.hp, championDamage(target.hero, 'magic', 65));
      assert.equal(target.slowed, 30);
      assert.deepEqual(
        hits.map(({ tick, target, x, z }) => ({ tick, target, x, z })),
        [{ tick: arrival, target: target.slot, x: shot.x, z: shot.z }],
      );
      assert.deepEqual({ x: shot.x, z: shot.z }, { x: target.x, z: target.z });
    }
  }
});
test('a frost round already in flight still arrives after its owner is knocked out', () => {
  const m = arena(['hof', 'alice', 'jade', 'rime']);
  const [owner, , target, attacker] = m.combatants;
  owner.z = -9;
  owner.hp = 1;
  target.z = -2;
  attacker.z = 5;
  assert.ok(m.cast(owner.slot, 1, { x: 0, z: -9 }));
  advance(m, 36);
  const shot = hofTurretView(owner.heroView).turretShots[0];
  assert.equal(shot.target, target.slot);
  attacker.z = owner.z;
  assert.ok(m.cast(attacker.slot, 0));
  m.step();
  assert.ok(owner.respawn > 0);
  assert.deepEqual(hofTurretView(owner.heroView).turrets, []);
  assert.equal(target.slowed, 0);
  advance(m, shot.impactTick - m.tick);
  assert.equal(target.slowed, 30);
  assert.ok(
    m.healthChanges.some(
      (h) => h.tick === shot.impactTick && h.from === owner.slot && h.target === target.slot,
    ),
  );
});
