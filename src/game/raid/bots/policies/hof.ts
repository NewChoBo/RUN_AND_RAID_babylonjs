import { wagonContact } from '../../arena/wagon.ts';
import type { RaidBotPolicy } from '../raid-bot-policy.ts';
import { distance } from '../../raid-rules.ts';
import { hofTurretView } from '../../characters/hof/hof-turret-view.ts';
import { hofTuning } from '../../characters/hof/tuning.ts';

export const hofBot: RaidBotPolicy = ({ runner, runners, tick, distance: gap, openingRange }) => {
  const turrets = hofTurretView(runner.heroView)?.turrets ?? [];
  const enemies = runners.filter((enemy) => enemy.team !== runner.team && !enemy.respawn);
  const reach = hofTuning.r.radiusMetres;
  return {
    skills: {
      0: { eligible: gap <= openingRange.range + openingRange.radius },
      3: {
        eligible: turrets.some(
          (turret) =>
            distance(turret, wagonContact(turret, tick)) <= reach ||
            enemies.some((enemy) => distance(turret, enemy) <= reach),
        ),
      },
    },
  };
};
