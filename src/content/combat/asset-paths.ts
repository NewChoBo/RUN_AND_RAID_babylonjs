/**
 * Public paths of the combat art every mode draws. The files still sit under `assets/raid/`
 * (docs/architecture/STRUCTURE.md); code asks here, so moving them changes this file alone.
 */
export const combatParticle = (sprite: string) =>
  './assets/raid/combat-feedback/particles/' + sprite + '.png';
/** The skill FX captures, under the site's base path. */
export const skillFxDirectory = 'assets/raid/skill-fx/';
/** An icon drawn over a combatant with a status, such as silence. */
export const combatStatusIcon = (name: string) =>
  './assets/raid/combat-feedback/status-icons/' + name + '.svg';
