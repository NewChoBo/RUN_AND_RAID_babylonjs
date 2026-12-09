import { wagonContact } from '../../arena/wagon.ts';
import type { RaidBotPolicy } from '../raid-bot-policy.ts';
import { planarDistance } from '../../../../shared/math.ts';
import { hofTurretView } from '../../../heroes/hof/hof-turret-view.ts';
import { hofTuning } from '../../../heroes/hof/tuning.ts';

export const hofBot: RaidBotPolicy = ({
  runner,
  combatants,
  tick,
  distance: gap,
  openingRange,
}) => {
  const turrets = hofTurretView(runner.heroView)?.turrets ?? [];
  const enemies = combatants.filter((enemy) => enemy.team !== runner.team && !enemy.respawn);
  const reach = hofTuning.r.radiusMetres;
  return {
    skills: {
      0: { eligible: gap <= openingRange.range + openingRange.radius },
      3: {
        eligible: turrets.some(
          (turret) =>
            planarDistance(turret, wagonContact(turret, tick)) <= reach ||
            enemies.some((enemy) => planarDistance(turret, enemy) <= reach),
        ),
      },
    },
  };
};
