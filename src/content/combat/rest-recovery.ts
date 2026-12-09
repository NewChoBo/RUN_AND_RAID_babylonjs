import type { RestRecovery } from '#game/combat/rest-recovery.ts';

/**
 * A hero who has taken no damage for a while slowly gets its health back. docs/architecture/DAMAGE.md
 */
export const heroRestRecovery: RestRecovery = {
  afterSeconds: 5,
  percentPerSecond: 2,
};
