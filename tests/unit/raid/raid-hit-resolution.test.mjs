import assert from 'node:assert/strict';
import { withoutRegeneration } from '../../support/regeneration.mjs';
import test from 'node:test';
import { RaidHitResolution } from '../../../src/game/raid/combat/hit-resolution.ts';
import { championDamage } from '../../../src/content/combat/hero-defenses.ts';
import { HEROES } from '../../../src/game/heroes/hero-catalog.ts';
import { RaidMatch, RAID_HZ, WAGON_HP } from '../../../src/game/raid/raid-match.ts';
import { RaidBoss } from '../../../src/game/raid/arena/raid-boss.ts';
import { raidImpactCameraLift } from '#presentation/raid/raid-camera-impact.ts';
import { pawnConditions } from '../../../src/game/combat/pawn-feedback.ts';

function fight() {
  const { combatants } = new RaidMatch(['rime', 'rend', 'jade', 'bastion']);
  const hits = new RaidHitResolution(
    combatants.map((self) => ({ self, stats: HEROES[self.hero] })),
    () => ({}),
    () => {},
  );
  return { hits, combatants };
}

test('basic-hit skills use basic life steal and retain their skill damage record', () => {
  const { combatants } = new RaidMatch(['vallet', 'jade', 'hammer', 'flare']);
  const [attacker] = combatants;
  Object.assign(attacker.modifiers, { basicDrainPercent: 50, skillDrainPercent: 10 });
  attacker.hp -= 35;
  const before = attacker.hp;
  const hits = new RaidHitResolution(
    combatants.map((self) => ({ self, stats: self.stats, controlImmune: () => false })),
    () => ({}),
    () => {},
  );
  hits.enqueue({
    from: 0,
    target: 2,
    skill: 0,
    amount: 40,
    rule: { powerScale: 2, inheritsBasicHit: true },
  });
  hits.resolve(1);
  const damage = hits.healthChanges.find(({ target }) => target === 2);
  assert.equal(damage.skill, 0);
  assert.equal(damage.damageType, 'physical');
  assert.ok(damage.amount < 0);
  assert.equal(attacker.hp - before, Math.round(-damage.amount * 0.5));
});

test('armor and magic resistance use the damage damageType of each impact, including delayed hits', () => {
  const match = new RaidMatch(['magnus', 'flare', 'hammer', 'froze']);
  const { combatants } = match;
  assert.ok(match.cast(0, 3));
  const hits = new RaidHitResolution(
    combatants.map((self) => ({ self, stats: HEROES[self.hero], controlImmune: () => false })),
    () => ({}),
    () => {},
  );
  function impact(from, target, details = {}) {
    if (target !== 'wagon') combatants[target].hp = HEROES[combatants[target].hero].hp;
    hits.enqueue({ from, target, amount: 100, ...details });
    hits.resolve(1);
    return -hits.healthChanges.at(-1).amount;
  }
  // Shield-mode taunt and the lingering magnetic field can both hit from the W slot.
  assert.equal(impact(0, 2, { skill: 1, rule: { control: [{ kind: 'taunt', ticks: 30 }] } }), 58);
  assert.equal(impact(0, 2, { skill: 1, rule: { effectStage: 'periodic' } }), 79);
  assert.equal(impact(0, 3, { skill: 1, rule: { control: [{ kind: 'taunt', ticks: 30 }] } }), 66);
  assert.equal(impact(0, 3, { skill: 1, rule: { effectStage: 'periodic' } }), 71);
  // Flare's ordinary attack uses armor even though the impact is fire-colored.
  assert.equal(impact(1, 2), 58);
  assert.equal(impact(1, 2, { skill: 0 }), 79);
  assert.equal(impact(null, 2), 100);
  assert.equal(impact(1, 'wagon', { skill: 0 }), 100);
});

test('a contact records its skill, mitigation and barrier absorption separately from lost HP', () => {
  const { combatants } = new RaidMatch(['flare', 'rildin', 'hammer', 'jade']);
  const target = combatants[2];
  const hits = new RaidHitResolution(
    combatants.map((self) => ({ self, stats: HEROES[self.hero], controlImmune: () => false })),
    () => ({}),
    () => {},
  );
  const hp = target.hp;
  target.barrier = { amount: 83, until: 10 };
  hits.enqueue({ from: 0, target: 2, skill: 0, amount: 100 });
  hits.resolve(1);
  assert.equal(target.hp, hp);
  assert.equal(target.rage, 0);
  assert.equal(target.barrier.amount, 4);
  hits.enqueue({ from: 0, target: 2, amount: 100 });
  hits.resolve(2);
  assert.equal(target.hp, hp - 54);
  assert.equal(target.barrier, null);
  assert.deepEqual(
    hits.healthChanges.map(
      ({ tick, skill, visual, damageType, beforeDefense, afterDefense, absorbed, amount }) => [
        tick,
        skill,
        visual,
        damageType,
        beforeDefense,
        afterDefense,
        absorbed,
        amount,
      ],
    ),
    [
      [1, 0, 'fire', 'magic', 100, 79, 79, 0],
      [2, 'basic', 'fire', 'physical', 100, 58, 4, -54],
    ],
  );
});

test('equipment armor applies and skill lifesteal counts only HP lost after absorption', () => {
  const { combatants } = new RaidMatch(['kaiken', 'jade', 'hammer', 'flare'], undefined, [
    { gear: 'kaikenSet' },
  ]);
  const [kaiken, , hammer] = combatants;
  const hits = new RaidHitResolution(
    combatants.map((self) => ({ self, stats: self.stats, controlImmune: () => false })),
    () => ({}),
    () => {},
  );
  hits.enqueue({ from: 2, target: 0, amount: 100 });
  hits.resolve(1);
  assert.equal(kaiken.stats.hp - kaiken.hp, 59);

  const hp = kaiken.hp;
  hammer.barrier = { amount: 34, until: 30 };
  hits.enqueue({ from: 0, target: 2, skill: 0, amount: 100 });
  hits.resolve(2);
  assert.equal(hammer.stats.hp - hammer.hp, 45);
  assert.equal(kaiken.hp - hp, 4);
  hits.enqueue({ from: 0, target: 'wagon', skill: 0, amount: 100 });
  hits.resolve(3);
  assert.equal(kaiken.hp - hp, 4);
});

function stageDefenseFight(heroes, { loadouts } = {}) {
  const match = new RaidMatch(heroes, undefined, loadouts);
  for (const r of match.combatants)
    Object.assign(r, { x: 0, z: -10, brake: 0.4, appliedBrake: 0.4, basic: 1000 });
  return match;
}

test('Holy Armor protects Theresa and living teammates up to 6 metres against magic', () => {
  function hitWard({ support = 'theresa', distance = 6, knockedOut = false } = {}) {
    const match = stageDefenseFight([support, 'longshot', 'flare', 'jade']);
    const [source] = match.combatants;
    Object.assign(source, { x: 0, z: -10 - distance, respawn: knockedOut ? 150 : 0 });
    assert.ok(match.cast(2, 1));
    match.step();
    const hit = match.healthChanges.find(({ target, skill }) => target === 1 && skill === 1);
    assert.equal(hit.damageType, 'magic');
    return hit;
  }

  const protectedHit = hitWard();
  const expected = (hit, bonus) =>
    championDamage('longshot', 'magic', hit.beforeDefense, { magicResistance: bonus });
  assert.equal(protectedHit.afterDefense, expected(protectedHit, 8));
  for (const options of [{ distance: 6.01 }, { knockedOut: true }, { support: 'airi' }]) {
    const hit = hitWard(options);
    assert.equal(hit.afterDefense, expected(hit, 0));
    assert.ok(hit.afterDefense > protectedHit.afterDefense);
  }

  const match = stageDefenseFight(['theresa', 'theresa', 'flare', 'hammer']);
  assert.ok(match.cast(2, 1));
  match.step();
  const hits = match.healthChanges.filter(({ from, target }) => from === 2 && target !== 'wagon');
  assert.equal(hits.length, 2);
  for (const hit of hits) {
    // The source gets protection too, with no stacking from a second Theresa.
    assert.equal(
      hit.afterDefense,
      championDamage('theresa', 'magic', hit.beforeDefense, {
        magicResistance: 8,
      }),
    );
  }
  assert.ok(match.cast(3, 0));
  const release = match.actions.at(-1).releaseTick;
  while (match.tick < release) match.step();
  const impact = match.healthChanges.find(({ from, target }) => from === 3 && target === 0);
  assert.equal(impact.damageType, 'physical');
  assert.equal(impact.afterDefense, championDamage('theresa', 'physical', impact.beforeDefense));
});

test('Flower Grace uses equipped power and stacks with gear and Holy Armor', () => {
  function exchange(fighter) {
    const match = stageDefenseFight(['theresa', fighter, 'flare', 'jade'], {
      loadouts: [{}, { gear: 'kaikenSet' }],
    });
    assert.ok(match.cast(1, 1, 2));
    assert.ok(match.cast(2, 1));
    match.step();
    const magic = match.healthChanges.find(({ from, target }) => from === 2 && target === 1);
    const ally = match.combatants[1];
    const equipmentResistance = ally.modifiers.magicResistance;
    assert.ok(ally.stats.power > HEROES[fighter].power);
    const passive = fighter === 'freesia' ? ally.stats.power * 0.25 : 0;
    const aura = 8;
    assert.equal(
      magic.afterDefense,
      championDamage(fighter, 'magic', magic.beforeDefense, {
        magicResistance: equipmentResistance + passive + aura,
      }),
    );
    // The opposing Flare cannot receive Theresa's aura.
    const counter = match.healthChanges.find(({ from, target }) => from === 1 && target === 2);
    assert.equal(counter.afterDefense, championDamage('flare', 'magic', counter.beforeDefense));
    return magic.afterDefense;
  }

  const current = exchange('freesia');
  assert.ok(current < exchange('bird'));
});

test('Magnus gains two seconds of barrier scaled to max HP when switching either stance', () => {
  function changeStance(loadouts) {
    const match = stageDefenseFight(['magnus', 'longshot', 'flare', 'jade'], {
      loadouts,
    });
    const [magnus] = match.combatants;
    magnus.hp = 20;
    for (const shieldMode of [true, false]) {
      assert.ok(match.cast(0, 3));
      assert.equal(magnus.heroView.shieldMode, shieldMode);
      assert.equal(magnus.barrier.until, match.tick + 2 * RAID_HZ);
      magnus.cooldowns[3] = 0;
    }
    return magnus.barrier.amount;
  }

  assert.equal(changeStance([]), 72);
  assert.equal(changeStance([{ gear: 'darkKnight' }]), 112);
});

test('Steadfast adds armor per living rival within three metres and excludes the wagon', () => {
  function piercingDamage(archerZ, partnerX, knockedOut = false) {
    const match = stageDefenseFight(['longshot', 'flare', 'hammer', 'jade']);
    const [archer, partner, hammer, jade] = match.combatants;
    Object.assign(hammer, { x: 0, z: 6 });
    Object.assign(archer, { z: archerZ, rage: 100 });
    Object.assign(partner, { x: partnerX, z: 6, respawn: knockedOut ? 150 : 0 });
    jade.x = -5;
    const health = hammer.hp;
    assert.ok(match.cast(0, 3, hammer.slot));
    while (health === hammer.hp && match.tick < 55) match.step();
    return health - hammer.hp;
  }
  // The 400-point physical arrow crosses the same target; the wagon is nearby in all four cases.
  assert.equal(piercingDamage(-3, 3.1), 232);
  assert.equal(piercingDamage(3.5, 3.1), 224);
  assert.equal(piercingDamage(3.5, 3), 217);
  assert.equal(piercingDamage(3.5, 3, true), 224);
});

test('Ice Shield lets a physical skill land and still blocks the following elemental spell', () => {
  const match = stageDefenseFight(['hammer', 'flare', 'froze', 'jade']);
  const [, , victim] = match.combatants;
  const hp = victim.hp;
  assert.ok(match.cast(2, 2));
  assert.ok(match.cast(0, 0));
  const release = match.actions.at(-1).releaseTick;
  while (match.tick < release) match.step();
  assert.equal(hp - victim.hp, 59);
  assert.ok(victim.heroView.guardUntil > match.tick);
  assert.ok(match.cast(1, 1));
  match.step();
  assert.equal(hp - victim.hp, 59);
  assert.equal(victim.heroView.guardUntil, 0);
});

test('Jade gains magic resistance and penetration exactly while she carries her orb', () => {
  const match = stageDefenseFight(['jade', 'longshot', 'flare', 'hammer']);
  const [jade, ally, flare] = match.combatants;
  function tradeSpells() {
    jade.cooldowns[1] = flare.cooldowns[1] = 0;
    assert.ok(match.cast(0, 1));
    assert.ok(match.cast(2, 1));
    const before = [jade.hp, flare.hp];
    match.step();
    return [before[0] - jade.hp, before[1] - flare.hp];
  }
  assert.deepEqual(tradeSpells(), [81, 104]);
  assert.ok(match.cast(0, 0, 1));
  assert.ok(ally.barrier);
  ally.barrier = null; // Losing the granted shield does not return the orb.
  assert.deepEqual(tradeSpells(), [89, 102]);
  jade.cooldowns[0] = 0;
  assert.ok(match.cast(0, 0, 0));
  jade.barrier = null;
  assert.deepEqual(tradeSpells(), [81, 104]);

  // While carrying the orb Jade still uses her plain armor against Hammer's physical Q.
  const before = jade.hp;
  assert.ok(match.cast(3, 0));
  const release = match.actions.at(-1).releaseTick;
  while (match.tick < release) match.step();
  assert.equal(before - jade.hp, 59);
});

test('Jade discharges from either carrier without damaging the ally or piercing the wagon', () => {
  const match = stageDefenseFight(['jade', 'longshot', 'flare', 'hammer']);
  const [jade, ally] = match.combatants;
  jade.z = ally.z = 7;
  for (const carrier of [jade, ally]) {
    jade.cooldowns[0] = jade.cooldowns[1] = 0;
    assert.ok(match.cast(0, 0, carrier.slot));
    const before = match.damage[0];
    const shield = carrier.barrier.amount;
    assert.ok(match.cast(0, 1));
    match.step();
    assert.equal(match.damage[0] - before, 120);
    assert.equal(ally.hp, HEROES.longshot.hp);
    assert.equal(carrier.barrier.amount, shield);
  }
});

test('Kali’s armed basic hits armor and each following poison tick hits magic resistance', () => {
  const match = stageDefenseFight(['kali', 'longshot', 'hammer', 'flare']);
  const [kali, ally, hammer, flare] = match.combatants;
  hammer.z = kali.z + 1;
  ally.x = flare.x = 7;
  assert.ok(match.cast(0, 1));
  assert.equal(pawnConditions(match, hammer).poison, false);
  kali.basic = 0;
  match.step();
  const basic = match.actions.findLast((cue) => cue.slot === 0 && cue.skill === 'basic');
  while (match.tick < basic.releaseTick) match.step();
  kali.basic = 1000;
  assert.equal(HEROES.hammer.hp - hammer.hp, 58);
  assert.equal(pawnConditions(match, hammer).poison, true);
  assert.equal(pawnConditions(match, flare).poison, false);
  for (let pulse = 1; pulse <= 3; pulse++) {
    for (let i = 0; i < RAID_HZ; i++) match.step();
    assert.equal(HEROES.hammer.hp - hammer.hp, 58 + 40 * pulse);
    assert.equal(pawnConditions(match, hammer).poison, pulse < 3);
  }
});

test('only substantial resolved direct hits trigger a short local camera response', () => {
  const { hits, combatants } = fight();
  const victim = combatants[2];
  const strike = (overrides) =>
    hits.enqueue({ from: 0, target: 'wagon', amount: 30, ...overrides });
  strike({});
  strike({ skill: 0, amount: 230 });
  strike({ skill: 0, amount: 231 });
  strike({ skill: 1, rule: { recurring: true } });
  strike({ from: null, target: victim.slot, amount: 209 });
  hits.resolve(40);
  const [basic, weak, heavy, repeated, boss] = hits.healthChanges;
  assert.deepEqual(
    hits.healthChanges.map((hit) => hit.impact),
    ['light', 'light', 'heavy', 'repeated', 'heavy'],
  );
  assert.equal(raidImpactCameraLift([basic, weak, repeated], 40, 0), 0);
  assert.equal(raidImpactCameraLift([heavy], 40, 1), 0);
  assert.equal(raidImpactCameraLift([heavy], 39.9, 0), 0);
  const peak = raidImpactCameraLift([heavy], 40, 0);
  assert.ok(peak > 0 && peak < 0.06);
  assert.equal(raidImpactCameraLift([heavy, heavy], 40, 0), peak);
  assert.equal(raidImpactCameraLift([boss], 40, victim.slot), peak);
  assert.ok(Math.abs(raidImpactCameraLift([heavy], 41.25, 0)) < peak);
  assert.equal(raidImpactCameraLift([heavy], 44, 0), 0);
  victim.barrier = { amount: 208, ticks: 20 };
  strike({ from: null, target: victim.slot, amount: 209 });
  hits.resolve(45);
  assert.equal(hits.healthChanges.at(-1).amount, -1);
  assert.equal(hits.healthChanges.at(-1).impact, 'light');
});

test('a full-health Longshot survives Hammer’s opening combo and falls to sustained basics', (t) => {
  t.mock.method(RaidBoss.prototype, 'step', () => {});
  const match = new RaidMatch(['hammer', 'jade', 'longshot', 'jade']);
  const [hammer, ally, target, other] = match.combatants;
  for (const r of match.combatants) Object.assign(r, { brake: 0.4, appliedBrake: 0.4, basic: 300 });
  Object.assign(hammer, { x: 0, z: -22, basic: 0 });
  Object.assign(target, { x: 0, z: -20.5 });
  Object.assign(ally, { x: -5, z: -40 });
  Object.assign(other, { x: 5, z: -40 });

  assert.ok(match.cast(0, 0));
  let firstHit;
  while (!target.respawn && match.tick < 14 * RAID_HZ) {
    if (match.tick === 10) assert.ok(match.cast(0, 1, { x: target.x, z: target.z + 3 }));
    if (match.tick === 26) assert.ok(match.cast(0, 2));
    match.step();
    for (const hit of match.healthChanges) {
      if (hit.tick === match.tick && hit.target === target.slot) {
        assert.equal(hit.from, hammer.slot);
        firstHit ??= hit.tick;
      }
    }
  }
  assert.equal(hammer.kills, 1);
  assert.equal(target.deaths, 1);
  assert.ok(match.tick - firstHit >= 5 * RAID_HZ);
});

test('combat numbers report applied health changes, including lethal hits, overheal and the last wagon HP', () => {
  const { combatants } = new RaidMatch(['jade', 'rend', 'rime', 'bastion']);
  const resolution = new RaidHitResolution(
    combatants.map((self) => ({ self, stats: HEROES[self.hero] })),
    (slot) => (slot === 3 ? { onIncomingHit: () => true } : {}),
    () => {},
  );
  const [caster, ally, rival] = combatants;
  ally.hp -= 3;
  rival.hp = 5;
  rival.shield = 10;
  resolution.damage[0] = WAGON_HP - 2;
  resolution.heal(10, caster, ally.slot, 20);
  resolution.heal(10, caster, ally.slot, 20);
  for (const hit of [
    { from: null, target: 2, amount: 5 },
    { from: 0, target: 2, amount: 50 },
    { from: 0, target: 3, amount: 50 },
    { from: 0, target: 'wagon', amount: 50 },
    { from: 0, target: 'wagon', amount: 50 },
  ])
    resolution.enqueue(hit);
  resolution.resolve(10);
  assert.deepEqual(
    resolution.healthChanges.map(({ from, target, amount }) => [from, target, amount]),
    [
      [0, 1, 3],
      [null, 2, -3],
      [0, 2, -2],
      [0, 'wagon', -2],
    ],
  );
  const impact = resolution.healthChanges[1];
  rival.z += 10;
  assert.notEqual(impact.z, rival.z);
  resolution.resolve(10 + RAID_HZ);
  assert.deepEqual(resolution.healthChanges, []);
});

test('life steal shows the actual self-heal alongside the hit without charging its caster', () => {
  const match = new RaidMatch(['rend', 'jade', 'rime', 'bastion']);
  const [rend, , victim, other] = match.combatants;
  rend.hp -= 2;
  other.x = 5;
  for (const r of match.combatants) r.basic = 30;
  assert.ok(match.cast(0, 0));
  match.step();
  assert.deepEqual(
    match.healthChanges.map(({ target, amount }) => [target, amount]),
    [
      [victim.slot, -championDamage(victim.hero, 'unconfirmed', 2 * HEROES.rend.power)],
      [rend.slot, 2],
    ],
  );
  assert.equal(rend.rage, 0);
});

test('assist credit and the recovery flight share the same inclusive five-second window', () => {
  for (const [age, assists] of [
    [5 * RAID_HZ, 1],
    [5 * RAID_HZ + 1, 0],
  ]) {
    const {
      hits,
      combatants: [ally, killer, victim],
    } = fight();
    Object.assign(ally, { hp: 1, rage: 26 });
    Object.assign(killer, { hp: 1, rage: 18 });
    hits.enqueue({ from: ally.slot, target: victim.slot, amount: 1 });
    hits.resolve(10);
    hits.enqueue({ from: killer.slot, target: victim.slot, amount: 2 * victim.hp });
    const knockout = 10 + age;
    hits.resolve(knockout);
    assert.equal(ally.assists, assists);
    assert.equal(killer.kills, 1);
    assert.deepEqual(
      hits.healingFlights.map((f) => f.target),
      assists ? [1, 0] : [1],
    );
    assert.ok(
      hits.healingFlights.every((f) => f.started === knockout && f.arrives === knockout + 42),
    );
    const killerRecovery = Math.round(HEROES[killer.hero].hp * 0.16);
    const allyRecovery = assists * Math.round(HEROES[ally.hero].hp * 0.08);
    assert.deepEqual([killer.hp, ally.hp], [1 + killerRecovery, 1 + allyRecovery]);
    const recovery = hits.healthChanges.filter((h) => h.amount > 0);
    assert.ok(recovery.every((h) => h.tick === knockout && h.displayTick === knockout + 42));
    assert.deepEqual(
      recovery.map((h) => [h.target, h.amount]),
      assists
        ? [
            [1, killerRecovery],
            [0, allyRecovery],
          ]
        : [[1, killerRecovery]],
    );
    hits.resolve(knockout);
    assert.deepEqual([killer.hp, ally.hp], [1 + killerRecovery, 1 + allyRecovery]);
    assert.deepEqual(
      hits.healthChanges.filter((h) => h.amount > 0),
      recovery,
    );
    hits.resolve(knockout + 41);
    assert.equal(hits.healingFlights.length, 1 + assists);
    hits.resolve(knockout + 42);
    assert.deepEqual([killer.hp, ally.hp], [1 + killerRecovery, 1 + allyRecovery]);
    assert.equal(hits.healingFlights.length, 0);
    assert.deepEqual([killer.rage, ally.rage], [18, 26]);
  }
});

test('a capped knockout heal applies at the kill and its delayed number survives until the single flight arrives', () => {
  const match = withoutRegeneration(new RaidMatch(['hammer', 'jade', 'longshot', 'bastion']));
  const [killer, ally, victim, other] = match.combatants;
  for (const runner of match.combatants) Object.assign(runner, { x: 0, z: 0, basic: 999 });
  other.x = 6.5;
  ally.hp = 1;
  victim.hp = 1;
  killer.hp -= 3;
  assert.ok(match.cast(killer.slot, 0));
  const release = match.actions.at(-1).releaseTick;
  while (match.tick < release) match.step();
  assert.equal(match.healingFlights.length, 1);
  const flight = match.healingFlights[0];
  assert.deepEqual(
    [flight.victim, flight.killer, flight.target],
    [victim.slot, killer.slot, killer.slot],
  );
  assert.deepEqual([flight.x, flight.z], [victim.x, victim.z]);
  assert.equal(killer.hp, HEROES.hammer.hp);
  const healed = match.healthChanges.filter((h) => h.amount > 0);
  assert.deepEqual(
    healed.map((h) => [h.tick, h.displayTick, h.from, h.target, h.amount]),
    [[flight.started, flight.arrives, killer.slot, killer.slot, 3]],
  );
  while (match.tick < flight.arrives - 1) match.step();
  killer.hp -= 5;
  match.step();
  assert.equal(killer.hp, HEROES.hammer.hp - 5);
  assert.equal(ally.hp, 1);
  assert.equal(match.healingFlights.length, 0);
  assert.deepEqual(
    match.healthChanges.filter((h) => h.amount > 0),
    healed,
  );
  match.step();
  assert.deepEqual(
    match.healthChanges.filter((h) => h.amount > 0),
    healed,
  );
  assert.equal(killer.rage, 0);
});

test('a recipient dying in flight or on arrival cancels their pending effects without reviving or healing twice', () => {
  for (const [downedSlot, deathTick] of [
    [0, 22],
    [1, 43],
  ]) {
    const { hits, combatants } = fight();
    const [killer, ally, victim] = combatants;
    killer.hp = ally.hp = 1;
    hits.enqueue({ from: ally.slot, target: victim.slot, amount: 1 });
    hits.enqueue({ from: killer.slot, target: victim.slot, amount: 2 * victim.hp });
    hits.resolve(1);
    assert.equal(hits.healingFlights.length, 2);
    hits.enqueue({ from: null, target: downedSlot, amount: combatants[downedSlot].hp });
    hits.resolve(deathTick);
    const downed = combatants[downedSlot];
    assert.ok(downed.respawn && downed.hp === 0);
    assert.ok(hits.healingFlights.every((f) => f.target !== downedSlot));
    if (deathTick < 43) {
      downed.respawn = 0;
      downed.hp = 1;
      hits.resolve(43);
      assert.equal(downed.hp, 1);
    }
    const survivor = combatants[1 - downedSlot];
    assert.equal(
      survivor.hp,
      1 + Math.round(HEROES[survivor.hero].hp * (survivor === killer ? 0.16 : 0.08)),
    );
    assert.equal(hits.healingFlights.length, 0);
  }
});

test('recovery uses HP after all hits in the KO tick, including zero missing HP', () => {
  for (const incoming of ['before', 'after', 'none']) {
    const {
      hits,
      combatants: [killer, , rival, other],
    } = fight();
    const wound = { from: other.slot, target: killer.slot, amount: 5 };
    if (incoming === 'before') hits.enqueue(wound);
    hits.enqueue({ from: killer.slot, target: rival.slot, amount: 2 * rival.hp });
    if (incoming === 'after') hits.enqueue(wound);
    hits.resolve(10);
    assert.equal(killer.hp, HEROES[killer.hero].hp);
    assert.equal(hits.healingFlights.length, incoming === 'none' ? 0 : 1);
    const gains = hits.healthChanges.filter((h) => h.amount > 0);
    assert.deepEqual(
      gains.map((h) => h.amount),
      incoming === 'none' ? [] : [championDamage(killer.hero, 'unconfirmed', wound.amount)],
    );
  }
});

test('traded kills, duplicate lethal hits, wagon destruction and environmental KOs do not award extra recovery', () => {
  const {
    hits,
    combatants: [killer, ally, rival, other],
  } = fight();
  hits.enqueue({ from: ally.slot, target: other.slot, amount: 1 });
  hits.enqueue({ from: null, target: other.slot, amount: other.hp });
  hits.enqueue({ from: killer.slot, target: 'wagon', amount: WAGON_HP });
  hits.resolve(1);
  assert.equal(hits.damage[0], Math.round(WAGON_HP * 0.905));
  assert.equal(other.deaths, 1);
  assert.equal(ally.assists, 0);
  assert.deepEqual(hits.healingFlights, []);
  killer.hp = rival.hp = 1;
  hits.enqueue({ from: killer.slot, target: rival.slot, amount: rival.hp });
  hits.enqueue({ from: killer.slot, target: rival.slot, amount: rival.hp });
  hits.enqueue({ from: rival.slot, target: killer.slot, amount: killer.hp });
  hits.resolve(2);
  assert.deepEqual([killer.kills, rival.kills, killer.deaths, rival.deaths], [1, 1, 1, 1]);
  assert.deepEqual(hits.healingFlights, []);
  assert.ok(hits.healthChanges.every((h) => h.amount <= 0));
  hits.resolve(44);
  assert.ok(hits.healthChanges.every((h) => h.amount <= 0));
});

test('the caster’s skill rank sets the crowd control the official table lists per rank', () => {
  function silenceTicks(rank) {
    const match = stageDefenseFight(['alice', 'longshot', 'flare', 'jade'], {
      loadouts: [{ ranks: [1, rank, 1] }],
    });
    const [, , flare] = match.combatants;
    assert.ok(match.cast(0, 1, flare.slot));
    while (!flare.silenced && match.tick < 60) match.step();
    return flare.silenced;
  }
  // Alice W silences for 0.5/1/1.5/2 s (guide 5737).
  assert.equal(silenceTicks(4) - silenceTicks(1), 45);
  assert.equal(silenceTicks(2) - silenceTicks(1), 15);
});

test('an opponent Magnus taunts deals him only half its damage while the taunt lasts', () => {
  function basicOnMagnus(taunted) {
    // Rank 4 taunts for 2.5 s, long enough for Hammer's first swing to land.
    const match = stageDefenseFight(['magnus', 'longshot', 'hammer', 'jade'], {
      loadouts: [{ ranks: [1, 4, 1] }],
    });
    const [magnus, ally, hammer] = match.combatants;
    Object.assign(ally, { x: 20 });
    assert.ok(match.cast(0, 3));
    magnus.barrier = null;
    if (taunted) {
      assert.ok(match.cast(0, 1));
      match.step();
      assert.equal(hammer.taunt?.from, magnus.slot);
    }
    hammer.basic = 0;
    while (match.tick < 90) {
      match.step();
      const hit = match.healthChanges.find((h) => h.from === hammer.slot && h.skill === 'basic');
      if (hit) return -hit.amount;
    }
    assert.fail('Hammer never struck Magnus');
  }
  const open = basicOnMagnus(false);
  assert.ok(open > 0);
  assert.equal(basicOnMagnus(true), Math.round(open / 2));
});
