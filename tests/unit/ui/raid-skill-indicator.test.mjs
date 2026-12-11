import assert from 'node:assert/strict';
import { CAST_BUFFER_SECONDS } from '../../../src/game/combat/skills/cast-buffer.ts';
import test from 'node:test';
import { RaidMatch, RAID_HZ } from '../../../src/game/raid/raid-match.ts';
import { raidSkillIndicator } from '../../../src/features/raid/battle/raid-skill-indicator.ts';
import { formatSkillCooldown } from '../../../src/ui/skill-cooldown.ts';

test('the shared timer rounds up to a tenth below one second at the mode tick rate', () => {
  assert.equal(formatSkillCooldown(61, 60), '2');
  assert.equal(formatSkillCooldown(60, 60), '1');
  assert.equal(formatSkillCooldown(54, 60), '0.9');
  assert.equal(formatSkillCooldown(12, 60), '0.2');
  assert.equal(formatSkillCooldown(1, 60), '0.1');
  assert.equal(formatSkillCooldown(0, 60), '');
});

const CAST_BUFFER_TICKS = Math.round(CAST_BUFFER_SECONDS * RAID_HZ);

test('a cooldown counts down through its last visible tenth and stays locked until the final tick', () => {
  const match = new RaidMatch('hammer');
  const runner = match.combatants[0];
  assert.ok(match.cast(0, 0));
  runner.cooldowns[0] = RAID_HZ + 1;
  for (let ticks = RAID_HZ + 1; ticks > 0; ticks--) {
    const status = raidSkillIndicator(runner, 0);
    assert.equal(status.ready, false);
    assert.equal(status.ticks, ticks);
    assert.equal(status.value, ticks > RAID_HZ ? '2' : String(Math.ceil(ticks / 3) / 10));
    // Within the last quarter second a press is held instead (docs/architecture/COMBAT.md#스킬-입력).
    if (ticks > CAST_BUFFER_TICKS) assert.ok(!match.cast(0, 0));
    match.step();
  }
  assert.equal(raidSkillIndicator(runner, 0).value, '');
  assert.equal(raidSkillIndicator(runner, 0).ready, true);
  assert.ok(match.cast(0, 0));
});

test('combo charges and rage never cover a running cooldown', () => {
  const rildin = new RaidMatch('rildin'),
    runner = rildin.combatants[0];
  assert.ok(rildin.cast(0, 0));
  assert.equal(raidSkillIndicator(runner, 0).value, '0.3');
  assert.equal(raidSkillIndicator(runner, 0).ready, false);
  while (runner.cooldowns[0]) rildin.step();
  assert.equal(raidSkillIndicator(runner, 0).value, '3/4');
  assert.equal(raidSkillIndicator(runner, 0).ready, true);

  const kali = new RaidMatch('kali'),
    assassin = kali.combatants[0];
  assassin.rage = 100;
  assert.ok(kali.cast(0, 3, { dx: 1, dz: 0 }));
  assert.equal(raidSkillIndicator(assassin, 3).value, '3');
  assert.equal(raidSkillIndicator(assassin, 3).ready, false);
  while (assassin.cooldowns[3]) kali.step();
  assert.equal(raidSkillIndicator(assassin, 3).ready, true);
  assert.match(raidSkillIndicator(assassin, 3).value, /2/);

  const hammer = new RaidMatch('hammer').combatants[0];
  hammer.rage = 100;
  hammer.cooldowns[3] = hammer.cooldownDurations[3] = 1;
  assert.equal(raidSkillIndicator(hammer, 3).value, '0.1');
  assert.equal(raidSkillIndicator(hammer, 3).ready, false);
  hammer.cooldowns[3] = 0;
  assert.equal(raidSkillIndicator(hammer, 3).ready, true);
  assert.equal(raidSkillIndicator(hammer, 3).value, '');
  hammer.stunned = 1;
  assert.equal(raidSkillIndicator(hammer, 3).ready, false);
  assert.equal(raidSkillIndicator(hammer, 3).value, '');
  hammer.stunned = 0;
  hammer.rage = 65;
  assert.equal(raidSkillIndicator(hammer, 3).usesRage, true);
  assert.equal(raidSkillIndicator(hammer, 3).value, '');
  assert.equal(raidSkillIndicator(hammer, 3).ready, false);
});

test('a knockout keeps counting cooldowns and only unlocks elapsed skills on respawn', () => {
  const match = new RaidMatch(['hammer', 'jade', 'rend', 'longshot']);
  const runner = match.combatants[0];
  for (const r of match.combatants) r.basic = 1000;
  assert.ok(match.cast(0, 0));
  // Whirlwind pressed during Crush's cast time would wait for it; start it after the release.
  const crush = match.actions.at(-1);
  while (crush.releaseTick > match.tick) match.step();
  assert.ok(match.cast(0, 2));
  runner.hp = 1;
  assert.ok(match.cast(2, 1, 0));
  match.step();
  const wait = runner.respawn;
  assert.equal(wait, 10 * RAID_HZ);
  const start = [...runner.cooldowns];
  for (let elapsed = 1; elapsed <= wait; elapsed++) {
    match.step();
    assert.deepEqual(
      runner.cooldowns,
      start.map((ticks) => Math.max(0, ticks - elapsed)),
    );
    assert.equal(runner.respawn, wait - elapsed);
    if (elapsed < wait) {
      assert.equal(raidSkillIndicator(runner, 0).ready, false);
      assert.equal(match.cast(0, 0), false);
    }
    if (elapsed === RAID_HZ) assert.equal(raidSkillIndicator(runner, 2).value, '13');
  }
  assert.equal(raidSkillIndicator(runner, 0).ready, true);
  assert.ok(match.cast(0, 0));
  assert.equal(raidSkillIndicator(runner, 2).value, '4');
  assert.equal(match.cast(0, 2), false);
});

test('immediate follow-ups display their actionable state despite the underlying cooldown', () => {
  for (const hero of ['kaiken', 'vallet']) {
    const match = new RaidMatch(hero),
      runner = match.combatants[0];
    assert.ok(match.cast(0, 2));
    assert.ok(runner.cooldowns[2] > 0);
    const followup = raidSkillIndicator(runner, 2);
    assert.equal(followup.ready, true);
    assert.equal(followup.ticks, 0);
    assert.equal(followup.degrees, 0);
    assert.equal(followup.value, '');
    assert.ok(match.cast(0, 2));
    assert.ok(raidSkillIndicator(runner, 2).ticks > 0);
  }
  const drizz = new RaidMatch('drizz').combatants[0];
  assert.equal(raidSkillIndicator(drizz, 2).ready, false);
  assert.equal(raidSkillIndicator(drizz, 2).value, '');
});

test('the mode switch has a normal timer and other skill requirements still dim ready timers', () => {
  const match = new RaidMatch('magnus'),
    runner = match.combatants[0];
  assert.ok(raidSkillIndicator(runner, 3).ready);
  assert.ok(match.cast(0, 3));
  assert.equal(raidSkillIndicator(runner, 3).usesRage, false);
  assert.equal(raidSkillIndicator(runner, 3).value, '6');

  const hof = new RaidMatch('hof').combatants[0];
  hof.rage = 100;
  const ultimate = raidSkillIndicator(hof, 3);
  assert.equal(ultimate.ticks, 0);
  assert.equal(ultimate.ready, false);
  assert.equal(ultimate.value, '');
});
