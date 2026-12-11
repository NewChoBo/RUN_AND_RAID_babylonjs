import type { Draw, ShapeDraw, SpriteDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { combatAttackEffect } from '#content/combat/attack-effects.ts';
import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import type { CombatantView, Skill } from '#game/combat/combat-state.ts';
import { heroKit, type HeroId } from '#game/heroes/hero-id.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import { attackColor } from '../action-effects.ts';
import type { CombatEffectScene } from '../combat-effect-draws.ts';
import { lightSprite } from '../draw-kit.ts';

/** The colour of the mist a thrown hand trails. */
const mistColor = '#503d61';
/** A hand's palm: as wide as a hand, thin, and longer along its reach. */
const palm = { x: 0.34, y: 0.16, z: 0.44 } as const;

/** Whether a hero's skill throws a hand. */
const throwsHand = (hero: HeroId, skill: Skill) =>
  heroFx(heroKit(hero)).skills?.[skillKeys[skill]]?.projectile === 'hand';

/**
 * A thrown hand: a palm turned by `yaw`, in the colour of the attack that threw it, fading by
 * `opacity`.
 */
export function handDraws(
  center: Vec3,
  yaw: number,
  hero: HeroId,
  skill: Skill,
  opacity = 1,
): ShapeDraw[] {
  if (opacity <= 0) return [];
  const kit = heroKit(hero);
  return [
    {
      kind: 'shape',
      shape: 'sphere',
      center,
      size: palm,
      yaw,
      surface: 'flat',
      ink: { color: attackColor(kit, combatAttackEffect(kit, skill).visual), opacity },
    },
  ];
}

/**
 * The mist behind a hand at `center` facing `yaw`: three puffs over as much of `length` as it
 * has flown, curling as they fall behind with `age`, fading by `opacity`.
 */
export function handMistDraws(
  center: Vec3,
  yaw: number,
  availableLength: number,
  age: number,
  opacity = 1,
): SpriteDraw[] {
  const length = Math.min(1.7, availableLength);
  if (length < 0.18 || opacity <= 0) return [];
  const ahead = { x: Math.sin(yaw), z: Math.cos(yaw) };
  return [1, 2, 3].flatMap((index) => {
    const t = index / 3;
    const behind = length * t;
    const curl = Math.sin(age * 0.14 - t * 3) * behind;
    return lightSprite(
      {
        x: center.x - ahead.x * behind + 0.14 * curl * ahead.z,
        y: center.y + 0.2 * behind + 0.08 * curl,
        z: center.z - ahead.z * behind - 0.14 * curl * ahead.x,
      },
      (0.76 + 0.6 * t) * Math.min(1, 0.58 + length),
      (0.38 - 0.2 * t) * opacity * Math.min(1, length / 0.65),
      { color: mistColor, pattern: 'mist' },
    );
  });
}

/**
 * Hands that hold what they caught, and the mist of a rush by a skill that throws a hand, as
 * draws every driver shows the same. A body pulled by a hero whose hand caught it is held by the
 * hand just behind it, trailing mist back to its caster, until it arrives. Nothing shows on a
 * body the watcher cannot see.
 */
export function graspDraws(scene: CombatEffectScene): Draw[] {
  const { view, subtick, positions, reducedMotion } = scene;
  const team = scene.viewerTeam ?? 0;
  const age = view.tick + subtick;
  const draws: Draw[] = [];
  const visible = (combatant: CombatantView) =>
    !combatant.respawn &&
    combatant.hp > 0 &&
    (combatant.team === team || (combatant.heroView.concealedUntil ?? 0) <= view.tick);
  const standing = (combatant: CombatantView) => positions[combatant.slot] ?? combatant;
  for (const combatant of view.combatants) {
    if (!visible(combatant)) continue;
    const dash = combatant.dash;
    if (dash && !reducedMotion && throwsHand(combatant.hero, dash.skill)) {
      const target = typeof dash.target === 'number' ? view.combatants[dash.target] : undefined;
      if (!target || visible(target)) {
        const at = standing(combatant);
        const yaw = Math.atan2(dash.to.x - dash.from.x, dash.to.z - dash.from.z);
        draws.push(
          ...handMistDraws(
            {
              x: at.x + 0.48 * Math.sin(yaw),
              y: scene.height(combatant.slot) + 1,
              z: at.z + 0.48 * Math.cos(yaw),
            },
            yaw,
            0.6 + (dash.elapsed + subtick) * 0.32,
            age,
            Math.max(0, Math.min(1, dash.ticks - dash.elapsed - subtick)),
          ),
        );
      }
    }
    const grip = combatant.displacement;
    const caster = grip && view.combatants[grip.from];
    if (!grip || !caster || !visible(caster)) continue;
    const skill = ([0, 1, 2, 3] as const).find((index) => throwsHand(caster.hero, index));
    if (skill === undefined) continue;
    const remaining = grip.remaining - subtick;
    if (remaining <= 0) continue;
    // The hand still flies on the tick it catches its target.
    if (view.endedProjectiles.some((shot) => shot.caster === caster.slot && shot.skill === skill))
      continue;
    const from = standing(caster);
    const to = standing(combatant);
    const yaw = Math.atan2(to.x - from.x, to.z - from.z);
    const hand = {
      x: to.x - 0.2 * Math.sin(yaw),
      y: scene.height(combatant.slot) + 1,
      z: to.z - 0.2 * Math.cos(yaw),
    };
    const fade = Math.min(1, remaining);
    draws.push(...handDraws(hand, yaw, caster.hero, skill, fade));
    if (!reducedMotion)
      draws.push(
        ...handMistDraws(hand, yaw, Math.hypot(hand.x - from.x, hand.z - from.z), age, fade),
      );
  }
  return draws;
}
