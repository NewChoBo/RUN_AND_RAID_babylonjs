import assert from 'node:assert/strict';
import test from 'node:test';
import { raidChampionDamage } from '../../../src/content/raid/balance/defenses.ts';
import {
  battleOutfits,
  battleOutfit,
  outfitCatalog,
} from '../../../src/content/characters/catalogs/battle-outfits.ts';
import { HERO_IDS, isOriginalRaidHero } from '../../../src/game/raid/heroes/hero-id.ts';
import { RaidSimulation } from '../../../src/game/raid/session/raid-simulation.ts';
import { HEROES, RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { RaidRound } from '../../../src/game/raid/session/raid-round.ts';
import { applyCrowdControl, stun } from '../../../src/game/raid/combat/raid-control.ts';
import { RAID_PING_VISIBLE_TICKS } from '../../../src/game/raid/raid-rules.ts';
import {
  advanceRaidDraft,
  isRaidRoster,
  isPlayableRaidRoster,
  applyPick,
  applyTurnPick,
  nextDraftClock,
  pickNumber,
  pickTimeMs,
  readDraftSnapshot,
  readDraftChoice,
  readyTimeMs,
  timeoutPick,
  draftMembers,
  draftTeammates,
} from '../../../src/game/raid/session/raid-draft.ts';
import { raidChatText, raidChatTextLimit } from '../../../src/game/raid/session/raid-chat.ts';

test('shared draft rules resolve pick and start deadlines before late selection changes', () => {
  const seats = draftMembers([], [1, 2]);
  const pick = (actor, hero) => ({ actor, action: 'pick', payload: hero && { hero } });
  const first = advanceRaidDraft(seats, null, 0, {
    actor: 1,
    action: 'prefer',
    payload: { hero: 'rildin' },
  });
  const second = advanceRaidDraft(seats, first.clock, first.clock.endsAt, pick(1, 'kali'));
  assert.equal(seats[0].hero, 'rildin');
  assert.equal(second.clock.actor, 2);
  const ready = advanceRaidDraft(seats, second.clock, second.clock.endsAt - 1, pick(2, 'kali'));
  assert.equal(ready.clock.actor, null);
  assert.equal(ready.start, false);
  const start = advanceRaidDraft(seats, ready.clock, ready.clock.endsAt, pick(1, null));
  assert.equal(start.start, true);
  assert.deepEqual(
    seats.map((s) => s.hero),
    ['rildin', 'kali'],
  );
});

const players = ['jade', 'rend', 'bastion', 'rime'].map((hero, i) => ({
  actor: [8, 12, 20, 25][i],
  hero,
}));
test('aimed casts notify host and guest only once the host admits the cast', () => {
  const seats = [
    { actor: 7, hero: 'froze' },
    { actor: 12, hero: 'hammer' },
  ];
  const hostCasts = [],
    guestCasts = [];
  const host = new RaidRound(seats, undefined, (...cast) => hostCasts.push(cast));
  const guest = new RaidRound(seats, undefined, (...cast) => guestCasts.push(cast));
  const slot = host.slot(7),
    enemy = host.slot(12);
  for (const { match } of [host, guest]) {
    Object.assign(match.combatants[slot], { x: 0, z: 6 });
    Object.assign(match.combatants[enemy], { x: 0, z: 7 });
  }
  const request = (seq, target, aimId = 1) => ({
    seq,
    aimId,
    action: 'cast',
    payload: { skill: 0, target },
  });
  assert.ok(host.enqueue(7, request(1, slot)));
  const denied = host.advance(1);
  assert.deepEqual(denied.frames, [[]]);
  assert.ok(guest.replay(denied));
  assert.deepEqual(hostCasts, []);
  assert.deepEqual(guestCasts, []);

  const cast = request(2, enemy);
  assert.ok(host.enqueue(7, cast));
  assert.equal(host.enqueue(7, cast), false);
  assert.ok(host.enqueue(7, request(3, enemy)));
  assert.deepEqual(hostCasts, []);
  const approved = host.advance(1);
  assert.deepEqual(approved.frames, [[{ slot, action: 'cast', payload: cast.payload }]]);
  assert.deepEqual(hostCasts, [[slot, 0, false]]);
  assert.deepEqual(guestCasts, []);
  assert.ok(guest.replay(approved));
  assert.equal(guest.replay(approved), false);
  assert.deepEqual(guestCasts, hostCasts);

  const waitForReady = () => {
    while (host.match.combatants[slot].cooldowns[0] > 0) assert.ok(guest.replay(host.advance(1)));
  };
  waitForReady();
  assert.ok(host.enqueue(7, request(4, enemy)));
  const late = host.advance(1);
  assert.deepEqual(late.frames, [[]]);
  assert.ok(guest.replay(late));
  assert.ok(host.enqueue(7, request(5, enemy, 2)));
  assert.ok(guest.replay(host.advance(1)));
  waitForReady();
  assert.ok(host.enqueue(7, { seq: 6, action: 'cast', payload: { skill: 0, repeat: true } }));
  assert.ok(guest.replay(host.advance(1)));
  assert.deepEqual(hostCasts, [
    [slot, 0, false],
    [slot, 0, false],
    [slot, 0, true],
  ]);
  assert.deepEqual(guestCasts, hostCasts);
});
test('a cast sent before stun cannot fire on a delayed arrival after recovery', () => {
  const seats = [
    { actor: 7, hero: 'kaiken' },
    { actor: 12, hero: 'hammer' },
  ];
  const host = new RaidRound(seats),
    guest = new RaidRound(seats);
  const slot = host.slot(7);
  const prior = host.match.combatants[slot].castInterruptions;
  const payload = { skill: 1, dx: 1, dz: 0 };
  for (const { match } of [host, guest])
    applyCrowdControl(match.combatants[slot], [stun(2)], match.tick, null);
  assert.ok(guest.replay(host.advance(2)));
  assert.equal(host.match.combatants[slot].stunned, 0);
  const current = host.match.combatants[slot].castInterruptions;
  assert.equal(current, prior + 1);
  assert.ok(
    host.enqueue(7, { seq: 1, aimId: 1, castInterruptions: prior, action: 'cast', payload }),
  );
  const rejected = host.advance(1);
  assert.deepEqual(rejected.frames, [[]]);
  assert.ok(guest.replay(rejected));
  assert.ok(
    host.enqueue(7, { seq: 2, aimId: 2, castInterruptions: current, action: 'cast', payload }),
  );
  const accepted = host.advance(1);
  assert.deepEqual(accepted.frames, [[{ slot, action: 'cast', payload }]]);
  assert.ok(guest.replay(accepted));
});
test('countdown steering keeps the latest input per seat for the first tick', () => {
  const host = new RaidRound(players);
  const peer = new RaidRound(players);
  const before = structuredClone(host.match.combatants);
  const [first, second] = players;
  for (let seq = 1; seq <= 30; seq++) {
    assert.ok(
      host.enqueue(
        first.actor,
        { seq, action: 'move', payload: { side: seq / 30, brake: 0.5 } },
        true,
      ),
    );
  }
  for (const action of ['jump', 'cast', 'call']) {
    assert.equal(host.enqueue(first.actor, { seq: 31, action }, true), false);
  }
  assert.ok(
    host.enqueue(second.actor, { seq: 1, action: 'move', payload: { side: -1, brake: 1 } }, true),
  );
  assert.ok(
    host.enqueue(second.actor, { seq: 2, action: 'move', payload: { side: 0, brake: 0 } }, true),
  );
  assert.equal(
    host.enqueue(second.actor, { seq: 1, action: 'move', payload: { side: -1, brake: 1 } }, true),
    false,
  );
  assert.equal(host.match.tick, 0);
  assert.deepEqual(host.match.combatants, before);
  const batch = host.advance(1);
  assert.equal(batch.frames[0].length, 2);
  const moving = host.match.combatants[host.slot(first.actor)];
  assert.ok(moving.x > before[moving.slot].x);
  assert.equal(moving.brake, 0.5);
  assert.equal(host.match.combatants[host.slot(second.actor)].side, 0);
  assert.ok(peer.replay(batch));
  assert.deepEqual(peer.match.combatants, host.match.combatants);
});

test('movement bursts leave room for casts and jumps and preserve steering around them', () => {
  const seats = ['longshot', 'rend', 'bastion', 'rime'].map((hero, i) => ({ hero, actor: i + 1 }));
  const host = new RaidRound(seats);
  const peer = new RaidRound(seats);
  const move = (seq, yaw) => ({ seq, action: 'move', payload: { side: 0, brake: 0, yaw } });
  const longshot = host.slot(1);
  const other = host.slot(2);

  for (let seq = 1; seq <= 12; seq++) {
    assert.ok(host.enqueue(1, move(seq, seq / 12)));
    assert.ok(host.enqueue(2, move(seq, -seq / 12)));
  }
  const cast = { skill: 2 };
  assert.ok(host.enqueue(1, { seq: 13, action: 'cast', payload: cast }));
  assert.ok(host.enqueue(2, { seq: 13, action: 'jump' }));
  assert.ok(host.enqueue(1, move(14, 0.75)));
  assert.ok(host.enqueue(1, move(15, 1)));
  const batch = host.advance(1);
  assert.deepEqual(batch.frames[0], [
    { slot: longshot, action: 'move', payload: move(12, 1).payload },
    { slot: other, action: 'move', payload: move(12, -1).payload },
    { slot: longshot, action: 'cast', payload: cast },
    { slot: other, action: 'jump', payload: null },
    { slot: longshot, action: 'move', payload: move(14, 0.75).payload },
    { slot: longshot, action: 'move', payload: move(15, 1).payload },
  ]);
  const cue = host.match.actions.find((action) => action.slot === longshot && action.skill === 2);
  assert.equal(cue?.facing, 1);
  assert.ok(peer.replay(batch));
  assert.equal(peer.inputCursor(1).seq, 15);
  assert.equal(peer.inputCursor(2).seq, 13);
  assert.deepEqual(peer.match.combatants, host.match.combatants);

  assert.ok(host.match.combatants[longshot].dash?.airSteering);
  assert.ok(host.enqueue(1, move(16, -0.75)));
  assert.ok(host.enqueue(1, move(17, 1)));
  const aerial = host.advance(1);
  assert.deepEqual(
    aerial.frames[0].map((order) => order.payload.yaw),
    [-0.75, 1],
  );
  assert.ok(peer.replay(aerial));
  assert.deepEqual(peer.match.combatants, host.match.combatants);
});

test('the three sword users and moving Hammer spin replay from the same four-player inputs', () => {
  const seats = ['rildin', 'kaiken', 'swift', 'hammer'].map((hero, i) => ({ hero, actor: i + 1 }));
  const host = new RaidRound(seats),
    guest = new RaidRound(seats);
  for (const [actor, payload] of [
    [1, { skill: 1 }],
    [2, { skill: 1, dx: -1, dz: 0 }],
    [3, { skill: 1, target: 2 }],
    [4, { skill: 2 }],
  ])
    assert.ok(host.enqueue(actor, { seq: 1, action: 'cast', payload }));
  const start = host.advance(1);
  assert.equal(start.frames[0].length, 4);
  assert.ok(guest.replay(start));
  assert.ok(host.enqueue(1, { seq: 2, action: 'cast', payload: { skill: 0 } }));
  for (let i = 0; i < 16; i++) {
    assert.ok(guest.replay(JSON.parse(JSON.stringify(host.advance(6)))));
    assert.deepEqual(guest.match.combatants, host.match.combatants);
    assert.deepEqual(guest.match.projectiles, host.match.projectiles);
    assert.deepEqual(guest.match.healthChanges, host.match.healthChanges);
    assert.deepEqual(guest.match.damage, host.match.damage);
  }
});
test('two Full Moon taps replay the forward dash and one spin at the interruption point', () => {
  const seats = ['kaiken', 'jade', 'rime', 'longshot'].map((hero, i) => ({ hero, actor: i + 1 }));
  const host = new RaidRound(seats);
  const guest = new RaidRound(seats);
  for (const seq of [1, 2]) {
    assert.ok(host.enqueue(1, { seq, action: 'cast', payload: { skill: 2 } }));
    const frames = host.advance(4);
    assert.equal(frames.frames[0].length, 1);
    assert.ok(guest.replay(JSON.parse(JSON.stringify(frames))));
    assert.deepEqual(guest.match.combatants, host.match.combatants);
    assert.deepEqual(guest.match.actions, host.match.actions);
  }
  const phases = host.match.actions.filter((a) => a.slot === host.slot(1) && a.skill === 2);
  assert.deepEqual(
    phases.map((a) => a.phase),
    ['dash', 'spin'],
  );
});
test('host and peer select the nearest basic target independently of pings, targeted skills and repeat casts', () => {
  const roster = ['rend', 'longshot', 'jade', 'hammer'].map((hero, index) => ({
    actor: index + 1,
    hero,
  }));
  const host = new RaidRound(roster);
  const peer = new RaidRound(roster);
  for (const { match } of [host, peer]) {
    for (const runner of match.combatants)
      Object.assign(runner, { x: 0, z: 6, brake: 0.4, appliedBrake: 0.4, basic: 1000 });
    match.combatants[0].basic = 0;
    match.combatants[2].z = 7;
    match.combatants[3].z = 7.6;
  }
  const legacy = { action: 'lock', payload: 'wagon' };
  assert.equal(host.enqueue(1, { ...legacy, seq: 1 }), false);
  assert.equal(peer.replay({ tick: 0, frames: [[{ ...legacy, slot: 0 }]] }), false);
  assert.ok(host.enqueue(1, { seq: 1, action: 'call', payload: 'wagon' }));
  assert.ok(host.enqueue(1, { seq: 2, action: 'cast', payload: { skill: 1, target: 3 } }));

  for (const repeat of [false, true]) {
    if (repeat) {
      for (const { match } of [host, peer]) {
        match.combatants[0].basic = 0;
        match.combatants[0].cooldowns[1] = 0;
      }
      assert.ok(host.enqueue(1, { seq: 3, action: 'cast', payload: { skill: 1, repeat: true } }));
    }
    assert.ok(peer.replay(host.advance(1)));
    assert.equal(host.match.calls[0].target, 'wagon');
    const start = host.match.tick;
    const basic = host.match.actions.findLast((cue) => cue.slot === 0 && cue.skill === 'basic');
    assert.equal(basic.tick, start);
    assert.ok(peer.replay(host.advance(basic.releaseTick - start)));
    const hits = host.match.healthChanges.filter((hit) => hit.tick >= start && hit.from === 0);
    assert.deepEqual(
      hits.map(({ target, amount }) => [target, amount]),
      [
        [
          3,
          -raidChampionDamage(host.match.combatants[3].hero, 'unconfirmed', 3 * HEROES.rend.power, {
            armor: 12,
          }),
        ],
        [
          2,
          -raidChampionDamage(
            host.match.combatants[2].hero,
            'unconfirmed',
            HEROES.rend.basicAttack,
          ),
        ],
      ],
    );
    assert.deepEqual(host.match.healthChanges, peer.match.healthChanges);
  }
});

test('the latest valid attack request guides its team bot, replays and expires', () => {
  const roster = players.slice(0, 2);
  const host = new RaidRound(roster),
    peer = new RaidRound(roster);
  const actor = roster[0].actor;
  const own = host.slot(actor),
    enemy = host.slot(roster[1].actor);
  for (const round of [host, peer]) {
    round.match.combatants[1].x = 0;
    round.match.combatants[enemy].x = 3;
  }
  for (const [seq, target] of [own, 'wagon', enemy, enemy].entries())
    assert.ok(host.enqueue(actor, { seq: seq + 1, action: 'call', payload: target }));
  const first = host.advance(6);
  assert.deepEqual(
    first.frames[0].map((o) => o.payload),
    ['wagon', enemy, enemy],
  );
  assert.ok(peer.replay(first));
  assert.equal(host.match.combatants[1].side, 1);
  assert.deepEqual(host.match.calls, peer.match.calls);
  assert.equal(host.match.calls[1], null);
  for (let i = 6; i < RAID_PING_VISIBLE_TICKS; i += 6) assert.ok(peer.replay(host.advance(6)));
  assert.equal(host.match.calls[0], null);
  assert.deepEqual(host.match.calls, peer.match.calls);
  assert.deepEqual(host.match.combatants, peer.match.combatants);
  for (const team of [0, 1])
    assert.equal(
      host.match.damage[team],
      host.match.combatants
        .filter((r) => r.team === team)
        .reduce((sum, r) => sum + r.wagonDamage, 0),
    );
});
test('drag pings address the two stable enemy seats from either team, even outside the camera', () => {
  for (const [actor, team, expected] of [
    [8, 0, [2, 3]],
    [12, 1, [0, 1]],
  ]) {
    for (const [index, intent] of ['enemy1', 'enemy2'].entries()) {
      const host = new RaidRound(players),
        peer = new RaidRound(players);
      for (const round of [host, peer]) round.match.combatants[expected[index]].z = -45;
      assert.equal(host.match.canTarget(host.slot(actor), expected[index]), false);
      assert.ok(host.enqueue(actor, { seq: 1, action: 'call', payload: intent }));
      assert.ok(peer.replay(host.advance(1)));
      assert.equal(host.match.calls[team].target, expected[index]);
      assert.equal(host.match.calls[1 - team], null);
      assert.deepEqual(peer.match.calls, host.match.calls);
    }
  }
});
test('movement pings survive replay, guide the team bot and leave human controls alone', () => {
  for (const movement of ['advance', 'retreat']) {
    const host = new RaidRound(players.slice(0, 2)),
      peer = new RaidRound(players.slice(0, 2));
    assert.equal(host.enqueue(8, { seq: 1, action: 'call', payload: 'invalid' }), false);
    for (const [seq, payload] of ['enemy1', movement, movement].entries())
      assert.ok(host.enqueue(8, { seq: seq + 1, action: 'call', payload }));
    const frames = host.advance(6);
    assert.deepEqual(
      frames.frames.flat().map((o) => o.payload),
      ['enemy1', movement, movement],
    );
    assert.ok(peer.replay(frames));
    assert.equal(host.match.calls[0].movement, movement);
    assert.equal(host.match.calls[1], null);
    assert.equal(host.match.combatants[1].brake, Number(movement === 'retreat'));
    assert.equal(host.match.combatants[0].brake, 0);
    for (let i = 6; i < RAID_PING_VISIBLE_TICKS; i += 6) assert.ok(peer.replay(host.advance(6)));
    assert.equal(host.match.calls[0], null);
    assert.deepEqual(peer.match.combatants, host.match.combatants);
  }
});
test('a focus ping requires a living enemy and clears when that target falls', () => {
  const match = new RaidRound(players).match;
  match.combatants[2].respawn = 5;
  assert.equal(match.callTarget(0, 'enemy1'), false);
  assert.ok(match.callTarget(0, 'enemy2'));
  match.combatants[3].respawn = 5;
  match.step();
  assert.equal(match.calls[0], null);
});

test('a knocked-out player can send team pings during respawn while combat commands stay blocked', () => {
  const host = new RaidRound(players);
  const peer = new RaidRound(players);
  for (const round of [host, peer]) {
    for (const r of round.match.combatants) r.basic = 1000;
    Object.assign(round.match.combatants[0], { hp: 1, x: 0, z: 2 });
    Object.assign(round.match.combatants[2], { x: 0, z: 0 });
    Object.assign(round.match.combatants[3], { x: 0, z: 6 });
  }
  assert.ok(host.enqueue(12, { seq: 1, action: 'cast', payload: { skill: 1, target: 0 } }));
  assert.ok(peer.replay(host.advance(1)));
  assert.ok(host.match.combatants[0].respawn > 0);
  assert.equal(host.match.canTarget(0, 3), false);
  assert.equal(host.match.canSeeTarget(0, 3), true);
  let seq = 0;
  for (const [action, payload] of [
    ['move', { side: 1, brake: 0 }],
    ['jump', true],
    ['cast', { skill: 0, ally: 1 }],
    ['call', 1],
  ])
    assert.ok(host.enqueue(8, { seq: ++seq, action, payload }));
  for (const [intent, expected] of [
    ['advance', { movement: 'advance' }],
    ['retreat', { movement: 'retreat' }],
    ['enemy1', { target: 2 }],
    ['enemy2', { target: 3 }],
    [3, { target: 3 }],
  ]) {
    assert.ok(host.enqueue(8, { seq: ++seq, action: 'call', payload: intent }));
    const tick = host.match.tick;
    const batch = host.advance(1);
    assert.deepEqual(batch.frames[0], [{ slot: 0, action: 'call', payload: intent }]);
    assert.ok(peer.replay(JSON.parse(JSON.stringify(batch))));
    assert.deepEqual(host.match.calls, [
      { from: 0, ...expected, until: tick + RAID_PING_VISIBLE_TICKS },
      null,
    ]);
    assert.deepEqual(peer.match.calls, host.match.calls);
    assert.ok(peer.match.combatants[0].respawn > 0);
  }
});

test('repeating the same ping creates a fresh cue and a teammate can immediately replace it', () => {
  const match = new RaidRound(players).match;
  for (const intent of ['advance', 'retreat', 'enemy1', 'enemy2']) {
    assert.ok(match.callTarget(0, intent));
    const first = match.calls[0];
    assert.equal(first.until, match.tick + RAID_PING_VISIBLE_TICKS);
    assert.ok(match.callTarget(0, intent));
    assert.deepEqual(match.calls[0], first);
    assert.notEqual(match.calls[0], first);
    match.step();
    assert.ok(match.callTarget(1, intent));
    const latest = match.calls[0];
    assert.equal(latest.from, 1);
    assert.equal(latest.until, first.until + 1);
    assert.equal(match.callTarget(0, 1), false);
    assert.equal(match.calls[0], latest);
    assert.equal(match.calls[1], null);
  }
});
test('two to four players alternate teams and each runner is assigned once', () => {
  for (const count of [2, 3, 4]) {
    const seats = players.slice(0, count);
    const round = new RaidRound(seats);
    assert.deepEqual(
      seats.map((s) => round.slot(s.actor)),
      [0, 2, 1, 3].slice(0, count),
    );
    assert.equal(seats[0].hero, 'jade');
    assert.equal(new Set(round.match.combatants.map((r) => r.hero)).size, 4);
  }
  for (const roster of [
    [],
    players.slice(0, 1),
    [...players, players[0]],
    [
      { actor: 3, hero: 'jade' },
      { actor: 3, hero: 'hammer' },
    ],
  ]) {
    assert.equal(isRaidRoster(roster), false);
  }
});
test('draft chat only targets the other current seat on the same team', () => {
  const seats = draftMembers([], [5, 7, 10, 18]);
  assert.deepEqual(draftTeammates(seats, 5), [10]);
  assert.deepEqual(draftTeammates(seats, 18), [7]);
  assert.deepEqual(draftTeammates(seats, 1), []);
  assert.deepEqual(draftTeammates(seats.slice(0, 2), 5), []);
  const afterLeave = draftMembers(seats, [5, 10, 18]);
  assert.deepEqual(draftTeammates(afterLeave, 5), [18]);
  assert.deepEqual(draftTeammates(afterLeave, 10), []);
});

test('raid chat accepts bounded plain text and discards invalid messages', () => {
  assert.equal(raidChatText('  후방\n지원  '), '후방 지원');
  assert.equal(raidChatText('<팀>'), '<팀>');
  assert.equal(raidChatText('x'.repeat(raidChatTextLimit)).length, raidChatTextLimit);
  for (const value of [null, 7, {}, '   ', 'x'.repeat(raidChatTextLimit + 1)])
    assert.equal(raidChatText(value), '');
});
test('the first lock wins, unlocking and leaving free a hero, and a join needs a fresh pick', () => {
  const seats = draftMembers([], [5, 2]);
  assert.equal(isRaidRoster(seats), false);
  assert.equal(applyPick(seats, 5, 'base'), false);
  assert.ok(applyPick(seats, 5, 'drizz'));
  assert.equal(applyPick(seats, 2, 'drizz'), false);
  assert.equal(applyPick(seats, 8, 'froze'), false);
  assert.ok(applyPick(seats, 2, 'froze'));
  assert.ok(isRaidRoster(seats));
  assert.ok(applyPick(seats, 5, null));
  assert.equal(isRaidRoster(seats), false);
  const next = draftMembers(seats, [2, 7]);
  assert.deepEqual(next, [
    { actor: 2, hero: 'froze' },
    { actor: 7, hero: null },
  ]);
  assert.ok(applyPick(next, 7, 'drizz'));
});
test('online turns follow the numbered seats; other players can preview but cannot ready early', () => {
  const seats = draftMembers([], [4, 7, 19, 58]);
  assert.deepEqual(
    seats.map((_, i) => pickNumber(i)),
    [1, 2, 4, 3],
  );
  let clock = null;
  for (const [actor, hero] of [
    [4, 'hammer'],
    [7, 'longshot'],
    [58, 'kali'],
    [19, 'drizz'],
  ]) {
    clock = nextDraftClock(seats, clock, 100);
    assert.deepEqual(clock, { actor, endsAt: 100 + pickTimeMs });
    assert.equal(nextDraftClock(seats, clock, 1000), clock);
    assert.equal(applyTurnPick(seats, clock, actor === 19 ? 4 : 19, hero), false);
    assert.ok(applyTurnPick(seats, clock, actor, hero));
  }
  clock = nextDraftClock(seats, clock, 2000);
  assert.deepEqual(clock, { actor: null, endsAt: 2000 + readyTimeMs });
  assert.equal(nextDraftClock(seats, clock, 2500), clock);
  assert.ok(applyTurnPick(seats, clock, 7, null));
  assert.equal(nextDraftClock(seats, clock, 3000).actor, 7);
});

test('only original runners use mapped outfits in the draft and timeouts keep eligible outfits', () => {
  for (const item of battleOutfits) {
    const hero = item.group;
    assert.ok(HERO_IDS.includes(hero));
    assert.equal(battleOutfit(hero, item.id)?.model, item.model);
    if (!isOriginalRaidHero(hero)) {
      assert.equal(readDraftChoice({ hero, outfit: item.id }), null);
      continue;
    }
    assert.deepEqual(readDraftChoice({ hero, outfit: item.id }), { hero, outfit: item.id });
    const seats = [
      { actor: 1, hero: null, preferred: hero, outfit: item.id },
      { actor: 2, hero: hero === 'hammer' ? 'longshot' : 'hammer' },
    ];
    timeoutPick(seats, 1);
    assert.ok(isPlayableRaidRoster(seats));
    assert.equal(seats[0].outfit, item.id);
  }
  const seats = [
    { actor: 1, hero: 'jade' },
    { actor: 2, hero: null, preferred: 'bird', outfit: 'bird/default' },
  ];
  assert.equal(readDraftSnapshot({ seats, turn: 2, remaining: 100 }, 0), null);
  assert.equal(isPlayableRaidRoster([seats[0], { ...seats[1], hero: 'bird' }]), false);
  timeoutPick(seats, 2);
  assert.equal(seats[1].hero, 'hammer');
  assert.equal(seats[1].outfit, undefined);
  assert.ok(isPlayableRaidRoster(seats));
  for (const item of outfitCatalog.filter((item) => !item.playable)) {
    const hero = item.group === 'base' ? 'bird' : item.group;
    assert.equal(battleOutfit(hero, item.id), undefined);
    assert.equal(readDraftChoice({ hero, outfit: item.id }), null);
  }
  for (const outfit of [
    'base/witchdoctor',
    'bird/bigbird#default',
    'kali/nurse',
    'https://example.com/test.glb',
    42,
  ])
    assert.equal(readDraftChoice({ hero: 'hammer', outfit }), null);
});
test('timeouts use the preview if free and preserve the active turn across joins and host changes', () => {
  let seats = draftMembers([], [5, 8, 15]);
  applyPick(seats, 5, 'hammer');
  seats[1].preferred = 'freesia';
  timeoutPick(seats, 8);
  assert.equal(seats[1].hero, 'freesia');
  const active = nextDraftClock(seats, null, 1000);
  seats = draftMembers(seats, [5, 8, 15, 23]);
  assert.equal(nextDraftClock(seats, active, 4000), active);
  const packet = { seats, turn: 15, remaining: active.endsAt - 4000 };
  const migrated = readDraftSnapshot(packet, 10);
  seats = draftMembers(migrated.seats, [8, 15, 23]);
  assert.deepEqual(nextDraftClock(seats, migrated.clock, 20), {
    actor: 15,
    endsAt: 10 + pickTimeMs - 3000,
  });
  seats[1].preferred = 'freesia';
  timeoutPick(seats, 15);
  assert.equal(seats[1].hero, 'hammer');
  assert.equal(nextDraftClock(seats, active, 5000).actor, 23);
  assert.equal(nextDraftClock(seats.slice(0, 1), active, 6000), null);
  for (const patch of [
    { turn: 5 },
    { turn: null },
    { remaining: -1 },
    { remaining: pickTimeMs + 1 },
  ])
    assert.equal(readDraftSnapshot({ ...packet, ...patch }, 0), null);
});
test('each player can fill their own input budget and submit again on the next tick', () => {
  const round = new RaidRound(players);
  const call = (seq) => ({ seq, action: 'call', payload: 'advance' });
  for (let seq = 1; seq <= 12; seq++) assert.ok(round.enqueue(8, call(seq)));
  assert.equal(round.enqueue(8, call(13)), false);
  assert.ok(round.enqueue(25, call(1)));
  assert.deepEqual(
    round.advance(2).frames.map((f) => f.length),
    [13, 0],
  );
  assert.ok(round.enqueue(8, call(13)));
});

test('local authority and network replay run the same commands, bots and combat through the result', () => {
  const round = new RaidRound(players.slice(0, 2));
  const local = new RaidSimulation(
    new RaidMatch(round.match.combatants.map((r) => r.hero)),
    new Set([0, 2]),
  );
  const guest = new RaidRound(players.slice(0, 2));
  const payload = { side: 0.5, brake: 0 };
  assert.ok(local.dispatch(2, 'move', payload));
  assert.ok(round.enqueue(players[1].actor, { seq: 1, action: 'move', payload }));
  while (!local.match.result) {
    const batch = round.advance(6);
    assert.ok(guest.replay(batch));
    for (const _frame of batch.frames) local.step();
    for (const match of [round.match, guest.match]) {
      assert.equal(match.tick, local.match.tick);
      assert.deepEqual(match.damage, local.match.damage);
      assert.equal(match.leadChanges, local.match.leadChanges);
      assert.deepEqual(match.combatants, local.match.combatants);
    }
  }
  assert.deepEqual(guest.match.result, local.match.result);
  assert.equal(local.dispatch(0, 'call', 'advance'), false);
});

test('the host binds input to the sender and a guest reproduces the same complete match with bots', () => {
  const seats = players.slice(0, 2);
  const host = new RaidRound(seats),
    guest = new RaidRound(seats);
  const move = { seq: 1, action: 'move', payload: { side: -0.75, brake: 0.5 }, slot: 0 };
  assert.equal(host.enqueue(300, move), false);
  assert.equal(host.enqueue(12, move), true);
  assert.equal(host.enqueue(12, move), false);
  assert.equal(host.enqueue(12, { seq: 2, action: 'cast', payload: { skill: 99 } }), false);
  const first = host.advance(1);
  assert.equal(first.frames[0].length, 1);
  assert.equal(first.frames[0][0].slot, 2);
  assert.equal(guest.replay(first), true);
  assert.equal(guest.replay(first), false);
  assert.equal(guest.match.combatants[2].side, -0.75);
  assert.equal(guest.match.combatants[0].side, 0);
  while (!host.match.result)
    assert.equal(guest.replay(JSON.parse(JSON.stringify(host.advance(6)))), true);
  for (const key of ['combatants', 'tick', 'damage', 'actions', 'result', 'projectiles'])
    assert.deepEqual(guest.match[key], host.match[key]);
});

test('mixed cast inputs are rejected before a sequence number or a peer tick is consumed', () => {
  const host = new RaidRound(players);
  const peer = new RaidRound(players);
  const { actor } = players[0];
  const slot = host.slot(actor);
  const move = { action: 'move', payload: { side: 0.5, brake: 1 } };
  const mixed = { action: 'cast', payload: { skill: 1, repeat: true, target: 'wagon' } };
  assert.equal(
    host.enqueue(actor, { seq: 1, action: 'move', payload: { side: 0.5, walk: true } }),
    false,
  );
  assert.equal(host.enqueue(actor, { seq: 1, ...mixed }), false);
  assert.ok(host.enqueue(actor, { seq: 1, ...move }));
  assert.equal(
    peer.replay({ tick: 0, frames: [[{ slot, ...move }], [{ slot, ...mixed }]] }),
    false,
  );
  assert.equal(peer.match.tick, 0);
  assert.equal(peer.match.combatants[slot].side, 0);
  const batch = host.advance(1);
  assert.deepEqual(batch.frames, [
    [{ slot, action: 'move', payload: { side: 0.5, brake: 1, yaw: Math.PI / 2 } }],
  ]);
  assert.ok(peer.replay(batch));
  assert.deepEqual(peer.match.combatants, host.match.combatants);
});
