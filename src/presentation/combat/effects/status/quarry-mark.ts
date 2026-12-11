import type { SpriteDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import { combatParticle } from '#content/combat/asset-paths.ts';
import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatPoint, CombatTarget } from '#game/combat/combat-state.ts';

/** Where the mark over a target that is not a combatant stands, such as the wagon. */
export type FxObjectiveMark = (
  target: CombatTarget,
  tick: number,
) => (CombatPoint & { height: number }) | undefined;

/**
 * The mark a hunter keeps over its quarry's head while the hunt lasts: an upright light of the
 * hunter's particle with a bright line down its middle, over the quarry's health bar.
 */
export function quarryMarkDraws(
  view: CombatView,
  positions: readonly CombatPoint[],
  subtick: number,
  /** The world height of a combatant's feet. */
  height: (slot: number) => number,
  barHeight: (slot: number) => number,
  objectiveMark?: FxObjectiveMark,
): SpriteDraw[] {
  const draws: SpriteDraw[] = [];
  for (const caster of view.combatants) {
    const target = caster.heroView.quarry;
    const style = heroFx(caster.hero)?.quarryMark;
    if (target === undefined || target === null || !style || caster.respawn) continue;
    const combatant = typeof target === 'number' ? view.combatants[target] : undefined;
    const objective =
      typeof target === 'string' ? objectiveMark?.(target, view.tick + subtick) : undefined;
    const point = combatant ? (positions[combatant.slot] ?? combatant) : objective;
    if (combatant?.respawn || !point) continue;
    const y = combatant ? barHeight(combatant.slot) + height(combatant.slot) : objective!.height;
    const sheet = heroFx(caster.hero)?.sprite;
    const texture = sheet ? { texture: combatParticle(sheet) } : {};
    const center = { x: point.x, y, z: point.z };
    draws.push(
      {
        kind: 'sprite',
        center,
        width: style.width,
        height: style.height,
        rotation: 0,
        ink: { color: style.color, opacity: 1, pattern: 'glint', ...texture },
      },
      {
        kind: 'sprite',
        center,
        width: style.coreWidth,
        height: 1,
        rotation: 0,
        ink: { color: style.core, opacity: 1, pattern: 'glint', ...texture },
      },
    );
  }
  return draws;
}
