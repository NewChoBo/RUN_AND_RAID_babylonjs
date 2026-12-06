import { Projectiles, type ProjectileView } from '../../../combat/projectiles/projectiles.ts';
import type { ShotDirection } from '../../../combat/projectiles/projectile-contact.ts';
import type { RaidHero } from '../../heroes/hero-id.ts';
import type { Skill } from '../../raid-view.ts';
import type { RaidDamageTarget } from '../raid-deployables.ts';

export { unitDirection } from '../../../combat/projectiles/projectile-contact.ts';
export type RaidDirection = ShotDirection;
export type RaidProjectile = ProjectileView<RaidHero, Skill, RaidDamageTarget>;
export const RaidProjectiles = Projectiles<RaidHero, Skill, RaidDamageTarget>;
