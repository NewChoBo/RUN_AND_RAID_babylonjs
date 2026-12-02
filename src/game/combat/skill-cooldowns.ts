export interface SkillCooldowns {
  cooldowns: number[];
  cooldownDurations: number[];
}

export function createSkillCooldowns(slots: number): SkillCooldowns {
  return {
    cooldowns: Array<number>(slots).fill(0),
    cooldownDurations: Array<number>(slots).fill(0),
  };
}

export function startSkillCooldown(state: SkillCooldowns, slot: number, ticks: number) {
  state.cooldowns[slot] = ticks;
  state.cooldownDurations[slot] = ticks;
}

export function advanceSkillCooldowns({ cooldowns }: Pick<SkillCooldowns, 'cooldowns'>) {
  for (let slot = 0; slot < cooldowns.length; slot++) {
    const ticks = cooldowns[slot];
    if (ticks) cooldowns[slot] = ticks - 1;
  }
}

export const defaultSkillCooldowns = [150, 105, 210, 30] as const;
