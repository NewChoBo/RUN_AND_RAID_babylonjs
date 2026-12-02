import type { DeploymentTargetId } from '../../combat/deployables.ts';
import type { RaidTarget } from '../raid-view.ts';

export type RaidDamageTarget = RaidTarget | DeploymentTargetId;

export function isDeploymentTarget(target: RaidDamageTarget): target is DeploymentTargetId {
  return typeof target === 'string' && target !== 'wagon';
}
