// The raid ping gesture measures its dead zone in CSS pixels.
export const RAID_TOUCH = {
  pingDeadZonePx: 12,
} as const;

export const RAID_CONTROL_RANGES = {
  raidSkillSize: { min: 80, max: 140, step: 5, defaultValue: 100 },
  raidHudPadding: { min: 0, max: 24, step: 2, defaultValue: 0 },
  sensitivity: { min: 0.25, max: 3, step: 0.05, defaultValue: 1 },
} as const;

export const RAID_SHORTCUTS = {
  skills: ['Digit1', 'Digit2', 'Digit3', 'Digit4'],
  repeatModifier: 'Shift',
  ping: 'KeyG',
} as const;
