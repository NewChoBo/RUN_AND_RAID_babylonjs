import assert from 'node:assert/strict';
import test from 'node:test';
import { matchWithRules, legacy } from '../raid-rules-fixtures.mjs';
import {
  draftBattleLoadout,
  draftPreset,
  draftRageLoadout,
} from '../../src/content/raid/draft/draft-loadout.ts';
import { isRaidReplayTape } from '../../src/game/raid/replay/raid-replay.ts';
import { RaidReplayRecorder } from '../../src/game/raid/replay/raid-replay-recorder.ts';
import { createRaidReplayPlayer } from '../../src/game/raid/replay/raid-replay-player.ts';
import { healthMeter } from '../../src/features/raid/combat-feedback/raid-health-meter.ts';
import {
  applyTurnPick,
  draftMembers,
  isRaidRoster,
  nextDraftClock,
  readDraftChoice,
  readDraftSnapshot,
  timeoutPick,
} from '../../src/game/raid/session/raid-draft.ts';
import { RaidRound } from '../../src/game/raid/session/raid-round.ts';

test('Swift’s selected option is independent of her equipped outfit; Rildin uses the W rank', () => {
  const bunny = '바니걸 스위프트';
  const normal = draftPreset('swift');
  const defaultArtWithBonus = draftPreset('swift', { ...normal, option: bunny });
  assert.equal(defaultArtWithBonus.art, normal.art);
  assert.deepEqual(draftRageLoadout('swift', defaultArtWithBonus), { swiftRageBonus: true });
  assert.equal(
    draftRageLoadout('swift', draftPreset('swift', { ...normal, art: bunny })),
    undefined,
  );
  for (let rank = 1; rank <= 4; rank++) {
    const preset = draftPreset('rildin', { ranks: [1, rank, 1] });
    assert.deepEqual(
      draftRageLoadout('rildin', preset),
      rank === 1 ? undefined : { counterRank: rank },
    );
  }
  assert.equal(draftRageLoadout('hammer', draftPreset('hammer', { ranks: [1, 4, 1] })), undefined);
});

test('Froze’s E rank transfers from the draft to both peers and sets her shield cooldown', () => {
  for (const rank of [1, 2, 3, 4]) {
    const preset = draftPreset('froze', { ranks: [1, 1, rank] });
    const rageLoadout = draftRageLoadout('froze', preset);
    assert.deepEqual(rageLoadout, rank === 1 ? undefined : { iceShieldRank: rank });
    const host = [
      { actor: 1, hero: 'froze', rageLoadout },
      { actor: 2, hero: 'flare' },
    ];
    for (const seats of [host, JSON.parse(JSON.stringify(host))]) {
      assert.ok(isRaidRoster(seats));
      const { match } = new RaidRound(seats);
      assert.ok(match.cast(0, 2));
      assert.equal(match.runners[0].cooldowns[2], (11 - rank) * 30);
    }
  }
});

test('a roster transfers ready and timed-out selections to the actor’s simulation slots on every peer', () => {
  const seats = draftMembers([], [9, 12]);
  const ready = readDraftChoice({
    hero: 'rildin',
    outfit: 'rildin/default',
    rageLoadout: { counterRank: 4 },
  });
  assert.ok(
    applyTurnPick(
      seats,
      nextDraftClock(seats, null, 100),
      9,
      ready.hero,
      ready.outfit,
      ready.rageLoadout,
    ),
  );
  const preview = readDraftChoice({
    hero: 'swift',
    outfit: 'swift/default',
    rageLoadout: { swiftRageBonus: true },
  });
  Object.assign(seats[1], {
    preferred: preview.hero,
    outfit: preview.outfit,
    rageLoadout: preview.rageLoadout,
  });
  const snapshot = readDraftSnapshot(
    JSON.parse(JSON.stringify({ seats, turn: 12, remaining: 750 })),
    500,
  );
  timeoutPick(snapshot.seats, 12);
  const host = new RaidRound(snapshot.seats);
  const guest = new RaidRound(JSON.parse(JSON.stringify(snapshot.seats)));
  for (const round of [host, guest]) {
    assert.deepEqual(
      round.match.runners.map((runner) => runner.rageLoadout),
      [{ counterRank: 4 }, {}, { swiftRageBonus: true }, {}],
    );
  }
});

test('claimed previews discard their expired loadout on fallback and invalid wire settings cannot start a round', () => {
  const seats = [
    { actor: 1, hero: 'swift', rageLoadout: { swiftRageBonus: true } },
    {
      actor: 2,
      hero: null,
      preferred: 'swift',
      outfit: 'swift/default',
      rageLoadout: { swiftRageBonus: true },
    },
  ];
  timeoutPick(seats, 2);
  assert.ok(isRaidRoster(seats));
  assert.notEqual(seats[1].hero, 'swift');
  assert.equal(seats[1].rageLoadout, undefined);
  for (const [hero, rageLoadout] of [
    ['rildin', { counterRank: 5 }],
    ['rildin', { counterRank: 1.5 }],
    ['rildin', { counterRank: '4' }],
    ['swift', { swiftRageBonus: 1 }],
    ['swift', { counterRank: 4 }],
    ['froze', { iceShieldRank: 0 }],
    ['froze', { iceShieldRank: 1.5 }],
    ['rildin', { iceShieldRank: 4 }],
    ['hammer', { swiftRageBonus: true }],
    ['hammer', []],
    ['rildin', null],
    ['swift', { swiftRageBonus: true, extra: 'value' }],
  ]) {
    assert.equal(readDraftChoice({ hero, rageLoadout }), null);
    assert.equal(
      isRaidRoster([
        { actor: 1, hero, rageLoadout },
        { actor: 2, hero: 'jade' },
      ]),
      false,
    );
  }
});

test('equipment and skill ranks use the same values on both room peers and in the saved replay', async () => {
  const preset = draftPreset('hammer', {
    ranks: [4, 1, 1],
    gear: 'darkKnight',
    option: '해머 기본',
  });
  const choices = draftBattleLoadout('hammer', preset);
  assert.ok(readDraftChoice({ hero: 'hammer', rageLoadout: choices }));
  assert.equal(readDraftChoice({ hero: 'hammer', rageLoadout: { ranks: [4, 4, 4] } }), null);
  assert.equal(
    readDraftChoice({ hero: 'longshot', rageLoadout: { skinOption: '해머 기본' } }),
    null,
  );
  assert.equal(readDraftChoice({ hero: 'hammer', rageLoadout: { gear: 'unknown' } }), null);

  const seats = [
    { actor: 1, hero: 'hammer', rageLoadout: choices },
    { actor: 2, hero: 'kaiken' },
  ];
  const tapeRecorder = new RaidReplayRecorder();
  const host = new RaidRound(seats, tapeRecorder);
  const guest = new RaidRound(JSON.parse(JSON.stringify(seats)));
  assert.ok(host.enqueue(1, { seq: 1, action: 'cast', payload: { skill: 0 } }));
  assert.ok(guest.replay(host.advance(1)));
  for (const { match } of [host, guest]) {
    const runner = match.runners[0];
    assert.equal(runner.stats.hp, 273.5);
    assert.equal(healthMeter(runner, 1).max, 273.5);
    assert.equal(runner.stats.basicAttack, 23.65);
    assert.equal(runner.cooldownDurations[0], 150);
  }
  while (!host.match.result) assert.ok(guest.replay(host.advance(6)));
  const tape = tapeRecorder.finish(host.match);
  assert.ok(isRaidReplayTape(tape));
  assert.equal(isRaidReplayTape({ ...tape, version: 46 }), false);
  const replay = await createRaidReplayPlayer(JSON.parse(JSON.stringify(tape)));
  replay.seek(1);
  assert.equal(replay.match.runners[0].cooldownDurations[0], 150);
  assert.equal(replay.match.runners[0].stats.hp, 273.5);
  replay.seek(tape.durationTicks);
  assert.deepEqual(replay.match.damage, guest.match.damage);
});

test('v46 uses its rank-one cooldowns and playback keeps the legacy tape valid', async () => {
  const match = matchWithRules(['hammer', 'kaiken', 'longshot', 'jade'], undefined, [], 46);
  const tapeRecorder = new RaidReplayRecorder();
  const solo = new legacy.RaidSimulation(match, new Set([0]), tapeRecorder);
  assert.ok(solo.dispatch(0, 'cast', { skill: 0 }));
  assert.equal(match.runners[0].hp, 140);
  assert.equal(match.runners[0].cooldowns[0], 240);
  while (!match.result) solo.step();
  const tape = tapeRecorder.finish(match);
  assert.ok(isRaidReplayTape(tape));
  const replay = await createRaidReplayPlayer(tape);
  replay.seek(tape.durationTicks);
  assert.deepEqual(replay.match.damage, match.damage);
});
