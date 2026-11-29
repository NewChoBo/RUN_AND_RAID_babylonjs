import type { RaidBotPolicy } from '../raid-bot-policy.ts';

export const longshotBot: RaidBotPolicy = ({ target, nearest, distance, needsEvasion }) => {
  const closeShot = distance <= 3 && !needsEvasion;
  return {
    prefer: closeShot ? [2] : undefined,
    skills: {
      2: {
        eligible: closeShot || needsEvasion || (!!target && distance <= 7),
        aim: needsEvasion && nearest ? { kind: 'away', from: nearest } : undefined,
      },
    },
  };
};
