import type { RaidBotPolicy } from '../raid-bot-policy.ts';
import type { Skill } from '../../raid-view.ts';
import { frozeTuning } from '../../characters/froze/tuning.ts';

export const frozeBot: RaidBotPolicy = ({ runner, nearestDistance, distance }) => {
  const crystals = runner.heroView.iceCrystals;
  const prefer: Skill[] = [];
  if (crystals !== undefined) {
    if (nearestDistance <= 8) prefer.push(2);
    if (crystals < frozeTuning.passive.crystalCapacity && distance <= 6) prefer.push(1);
  }
  return { prefer };
};
