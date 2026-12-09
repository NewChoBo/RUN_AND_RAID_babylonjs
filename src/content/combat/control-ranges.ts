/**
 * Allowed ranges of the HUD and aim settings every mode's screen reads. The keys are the names the
 * settings are stored under on the device, so they keep the prefix they were first saved with.
 */
export const CONTROL_RANGES = {
  raidSkillSize: { min: 80, max: 140, step: 5, defaultValue: 100 },
  raidHudPadding: { min: 0, max: 24, step: 2, defaultValue: 0 },
  sensitivity: { min: 0.25, max: 3, step: 0.05, defaultValue: 1 },
} as const;
