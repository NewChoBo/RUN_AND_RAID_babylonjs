import type { RaidBotPolicy } from '../raid-bot-policy.ts';
import type { Skill } from '../../../combat/combat-state.ts';
import { frozeTuning } from '../../../heroes/froze/tuning.ts';

export const frozeBot: RaidBotPolicy = ({ runner, nearestDistance, distance }) => {
  const crystals = runner.heroView.iceCrystals;
  const prefer: Skill[] = [];
  if (crystals !== undefined) {
    if (nearestDistance <= 8) prefer.push(2);
    if (crystals < frozeTuning.passive.crystalCapacity && distance <= 6) prefer.push(1);
  }
  return { prefer };
};
