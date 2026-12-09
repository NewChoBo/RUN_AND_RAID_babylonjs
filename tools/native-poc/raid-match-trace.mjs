import { raidRunnerHeight } from '../../src/game/raid/movement/runner-motion.ts';

/** Sample the match after each step, before the inputs for its next tick. */
export function traceRaidMatch(match, step, sampleTicks) {
  const ticks = new Set(sampleTicks);
  const checkpoints = [];
  // The HUD retains recent contacts for several ticks. Record each contact once, in order.
  const seen = new WeakSet();
  let contacts = [];
  while (!match.result) {
    step();
    for (const hit of match.healthChanges) {
      if (seen.has(hit)) continue;
      seen.add(hit);
      contacts.push([
        hit.tick,
        hit.from,
        hit.target,
        hit.skill ?? null,
        hit.amount,
        hit.absorbed ?? 0,
      ]);
    }
    if (!ticks.has(match.tick) && !match.result) continue;
    checkpoints.push({
      tick: match.tick,
      wagonDamage: [...match.damage],
      runners: match.combatants.map((runner) => ({
        slot: runner.slot,
        position: { x: runner.x, z: runner.z, height: raidRunnerHeight(runner) },
        hp: runner.hp,
        respawn: runner.respawn,
        cooldowns: [...runner.cooldowns],
      })),
      contacts,
    });
    contacts = [];
  }
  return {
    rulesVersion: match.rulesVersion,
    ticksPerSecond: match.tickRate,
    durationTicks: match.tick,
    result: match.result,
    damage: [...match.damage],
    checkpoints,
  };
}
