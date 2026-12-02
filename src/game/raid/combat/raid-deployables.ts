import type { DeploymentTargetId } from '../../combat/deployables.ts';
import type { RaidTarget } from '../raid-view.ts';

export type RaidDamageTarget = RaidTarget | DeploymentTargetId;

export { isDeploymentTarget } from '../../combat/deployables.ts';
