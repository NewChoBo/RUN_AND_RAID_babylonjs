import { summonPreview } from '#content/combat/hero-fx/catalog.ts';
import type { CombatAim } from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import type { CustomDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { GroundAt } from './ground-aim.ts';

/** The key of the custom draw for a summon's hologram. Its fallback is a ring at its feet. */
export const AIM_SUMMON = 'aim.summon';

/** The red of a guide on a point the skill cannot take. */
const blockedRed = '#ff727b';

/** Parameters of an `AIM_SUMMON` draw: where the model stands and how it glows. */
export interface SummonPreviewParams {
  readonly model: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly color: string;
  readonly opacity: number;
  /** Whether the scan lines move. They hold still for reduced motion. */
  readonly scan: boolean;
}

/** What a renderer makes ready before a match so the first aim does not wait on it. */
export interface SummonPreviewWarm {
  readonly models: readonly string[];
}

/**
 * The hologram of what an aimed skill sets down, where it will stand. Nothing when the skill
 * sets nothing down or has no point yet. A point the skill cannot take turns it red. The point
 * is moved with the caster as it is drawn, like the rest of the guide (`aimGuideDraws`).
 */
export function summonPreviewDraws({
  aim,
  hero,
  outfit,
  casterOnScreen,
  groundAt,
  reducedMotion = false,
}: {
  aim: CombatAim;
  hero: HeroId | undefined;
  outfit?: string | null;
  casterOnScreen?: { x: number; z: number };
  groundAt?: GroundAt;
  reducedMotion?: boolean;
}): CustomDraw[] {
  if (!hero || aim.skill === undefined || !aim.point) return [];
  const style = summonPreview(hero, outfit, aim.skill);
  if (!style) return [];
  const x = aim.point.x + (casterOnScreen ? casterOnScreen.x - aim.origin.x : 0);
  const z = aim.point.z + (casterOnScreen ? casterOnScreen.z - aim.origin.z : 0);
  const y = groundAt?.(x, z) ?? 0;
  const color = aim.status === 'ready' ? style.color : (style.blockedColor ?? blockedRed);
  const params: SummonPreviewParams = {
    model: style.model,
    x,
    y,
    z,
    color,
    opacity: style.opacity,
    scan: !reducedMotion,
  };
  return [
    {
      kind: 'custom',
      key: AIM_SUMMON,
      params: { ...params },
      fallback: [
        {
          kind: 'ring',
          center: { x, y: y + 0.14, z },
          radius: 0.5,
          thickness: 0.05,
          ink: { color, opacity: 0.9 },
        },
      ],
    },
  ];
}
