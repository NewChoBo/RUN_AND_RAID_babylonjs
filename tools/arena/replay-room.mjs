import { readArenaBatch } from '#game/arena/arena-commands.ts';
import { Deathmatch, deathmatchRoom, teamDeathmatchSeats } from '#game/arena/deathmatch.ts';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';

/** Replay the accepted commands saved by verify-room, without Photon or a wall clock. */
export async function replayRoom(record) {
  const { room, heroes, inputs, changes, durationTicks } = record;
  if (
    room.mode !== deathmatchRoom.mode ||
    room.version !== deathmatchRoom.version ||
    room.tickRate !== deathmatchRoom.tickRate ||
    !Number.isSafeInteger(durationTicks) ||
    durationTicks < 1 ||
    changes[0]?.[0] !== 1
  )
    throw new Error('Incompatible arena recording');
  const limits = { seats: heroes.length, targetLimit: 64 };
  const frames = changes.map(([tick, ids], i) => {
    if (!Number.isSafeInteger(tick) || tick > durationTicks || (i && tick <= changes[i - 1][0]))
      throw new Error('Invalid arena recording tick');
    const orders = ids.map((id) => (Number.isSafeInteger(id) && id >= 0 ? inputs[id] : undefined));
    const batch = readArenaBatch({ first: tick, frames: [orders] }, tick - 1, limits);
    if (!batch) throw new Error('Invalid recorded arena command');
    return { tick, orders: batch[0] };
  });
  await loadHeroes(heroes);
  const game = new Deathmatch(teamDeathmatchSeats(heroes));
  let cursor = 0;
  return {
    game,
    step() {
      const tick = game.match.tick + 1;
      if (frames[cursor + 1]?.tick === tick) cursor++;
      game.step(frames[cursor].orders);
      if (game.match.tick !== tick || Boolean(game.match.result) !== (tick === durationTicks))
        throw new Error('Arena ended at a different tick');
    },
    verify() {
      if (
        game.match.tick !== durationTicks ||
        game.match.result?.reason !== record.result.reason ||
        game.match.result?.winner !== record.result.winner ||
        JSON.stringify(game.readStandings()) !== JSON.stringify(record.standings)
      )
        throw new Error('Arena result or individual K/D/A differs from the recording');
    },
  };
}
