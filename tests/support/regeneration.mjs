/**
 * Turn off natural health regeneration for a test that measures exact damage or healing over
 * several seconds: every combatant's regeneration is cut by 100%, which also empties Alice's
 * Holy Aura. Regeneration itself is tested in tests/integration/combat/regeneration.test.mjs.
 */
export function withoutRegeneration(match) {
  for (const runner of match.combatants)
    runner.modifiers = { ...runner.modifiers, regenPercent: -100 };
  return match;
}
