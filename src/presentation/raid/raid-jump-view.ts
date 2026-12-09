import { RAID_JUMP_TICKS } from '#game/raid/movement/air-movement.ts';
import type { CombatantView } from '#game/combat/combat-state.ts';
import type { RaidView } from '#game/raid/raid-view.ts';

/** The first published tick of a bot or network jump already includes one full physics step. */
export function presentRaidTakeoffs(view: RaidView, subtick: number, immediateSlot: number | null) {
  let combatants: CombatantView[] | undefined;
  const apex = RAID_JUMP_TICKS / 2;
  for (const r of view.combatants) {
    if (
      !r.jumping ||
      r.slot === immediateSlot ||
      r.air ||
      r.launchDuration ||
      r.leap ||
      r.dash ||
      r.heroView.escapeTicks
    )
      continue;
    const age = RAID_JUMP_TICKS - r.jumping + subtick;
    if (age >= apex || age < 1) continue;
    // Start at the takeoff tick boundary. Rejoin the recorded curve at its apex
    // with matching speed, so the descent and the exact landing time stay intact.
    const left = (apex - age) / (apex - 1);
    const skipped = left * left * (3 - 2 * left);
    combatants ??= [...view.combatants];
    combatants[r.slot] = { ...r, jumping: r.jumping + skipped };
  }
  if (!combatants) return view;
  // RaidMatch exposes its state through getters. Only the rendered runners are copied.
  return {
    tick: view.tick,
    ...(view.training && { training: view.training }),
    combatants,
    actions: view.actions,
    areaImpacts: view.areaImpacts,
    healthChanges: view.healthChanges,
    knockouts: view.knockouts,
    healingFlights: view.healingFlights,
    damage: view.damage,
    leadChanges: view.leadChanges,
    calls: view.calls,
    result: view.result,
    projectiles: view.projectiles,
    endedProjectiles: view.endedProjectiles,
    homingShots: view.homingShots,
    hazard: view.hazard,
  } satisfies RaidView;
}
