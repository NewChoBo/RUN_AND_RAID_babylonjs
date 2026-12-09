import { wagonContact } from '../../arena/wagon.ts';
import type { RaidBotPolicy } from '../raid-bot-policy.ts';
import { planarDistance } from '../../../../shared/math.ts';
import { dischargeRadius, ultimateReach } from '../../../heroes/jade/tuning.ts';

export const jadeBot: RaidBotPolicy = ({
  runner,
  partner,
  target,
  tick,
  distance: gap,
  canShield,
}) => {
  const carrier = runner.lastWard === partner.slot && !partner.respawn ? partner : runner;
  const orbGap = planarDistance(carrier, target ?? wagonContact(carrier, tick));
  const partnerGap = planarDistance(partner, target ?? wagonContact(partner, tick));
  const canPass = canShield(partner.slot) && partnerGap + 2 < gap;
  const reposition =
    orbGap > dischargeRadius &&
    (gap <= dischargeRadius || (canPass && partnerGap <= dischargeRadius));
  return {
    skills: {
      0: reposition
        ? { eligible: true, aim: { kind: 'ally', slot: canPass ? partner.slot : runner.slot } }
        : undefined,
      1: { eligible: orbGap <= dischargeRadius },
      3: { eligible: orbGap <= ultimateReach },
    },
  };
};
