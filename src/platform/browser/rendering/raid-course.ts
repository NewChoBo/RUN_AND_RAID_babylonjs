import type { RaidHero } from '#game/raid/heroes/hero-id.ts';
import type {
  RaidAim,
  RaidHealthChange,
  RaidPoint,
  RaidTarget,
  RaidView,
} from '#game/raid/raid-view.ts';
import type { BattleRenderer } from '../device/battle-settings.ts';
import type { ScreenPoint } from './screen-point.ts';
import type { Vec3 } from '../../../shared/vec3.ts';
export interface RaidCourse {
  render(
    view: RaidView,
    dt: number,
    subtick: number,
    slot: number,
    outfits: readonly (string | undefined)[],
    waitingSeconds?: number,
    cameraShake?: boolean,
    immediateJumpSlot?: number | null,
  ): void;
  renderEnding(
    view: RaidView,
    elapsedTicks: number,
    dt: number,
    slot: number,
    outfits: readonly (string | undefined)[],
    immediateJumpSlot?: number | null,
  ): void;
  prepareRunner(hero: RaidHero, outfit?: string, slot?: number): Promise<boolean>;
  placement(
    cursor: ScreenPoint,
    caster: RaidPoint,
    range: number,
  ): {
    point: RaidPoint;
    limitedCursor?: ScreenPoint;
  };
  directionPoint(cursor: ScreenPoint): RaidPoint | null;
  pickTarget(
    cursor: ScreenPoint,
    side: 'allies' | 'enemies' | 'either',
    radius: number,
    eligible: (target: RaidTarget) => boolean,
  ): { point: RaidPoint | null; target?: RaidTarget };
  showAim(aim: RaidAim | null): void;
  projectHealthChange(change: RaidHealthChange): { x: number; y: number } | null;
  cameraPosition(): Vec3;
  viewAspect(): number;
  startRendering(frame: () => void): void;
  stopRendering(frame: () => void): void;
  dispose(): void;
}

type OpenRaidCourse = (
  canvas: HTMLCanvasElement,
  fpsLimit: number | null,
  onResize: () => void,
  signal: AbortSignal,
) => Promise<RaidCourse>;

const renderers = {
  babylon: () => import('../babylon/raid/raid-course.ts'),
  three: () => import('../three/raid/raid-course.ts'),
} satisfies Record<BattleRenderer, () => Promise<{ openRaidCourse: OpenRaidCourse }>>;

export const loadRaidRenderer = (renderer: BattleRenderer) => renderers[renderer]();
