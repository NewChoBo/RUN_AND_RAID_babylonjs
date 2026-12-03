import type { BattleRenderer } from '../device/battle-settings.ts';
import type { OpenRaidCourse } from './raid-course.ts';
import type { CreateSurvivalView } from './survival-view.ts';

/** Raid keeps its chase camera, replays and ending in the browser engines only. */
export type RaidRenderer = Exclude<BattleRenderer, 'unity'>;

// Keep each scene lazy so entering one mode does not load the other's assets or code.
const raidCourses = {
  babylon: async (...args) =>
    (await import('../babylon/raid/raid-course.ts')).openRaidCourse(...args),
  three: async (...args) => (await import('../three/raid/raid-course.ts')).openRaidCourse(...args),
} satisfies Record<RaidRenderer, OpenRaidCourse>;

const survivalViews = {
  babylon: async (...args) =>
    (await import('../babylon/survivors/field-view.ts')).createSurvivalView(...args),
  three: async (...args) =>
    (await import('../three/survivors/field-view.ts')).createSurvivalView(...args),
  unity: async (...args) => (await import('../unity/survival-view.ts')).createSurvivalView(...args),
} satisfies Record<BattleRenderer, CreateSurvivalView>;

/** Modes without an engine adapter fall back to the web default. */
export const raidRenderer = (renderer: BattleRenderer): RaidRenderer =>
  renderer === 'unity' ? 'babylon' : renderer;

export function battleRendererAdapter(renderer: BattleRenderer) {
  return {
    openRaidCourse: raidCourses[raidRenderer(renderer)],
    createSurvivalView: survivalViews[renderer],
  };
}

/** Renderers a survival session can switch to on this deployment and hero. */
export async function survivalRenderers(
  hero: string,
  encounter: string,
): Promise<readonly BattleRenderer[]> {
  if (hero !== 'hammer' || encounter !== 'slime') return ['babylon', 'three'];
  const { unityWebAvailable } = await import('../unity/unity-web.ts');
  return (await unityWebAvailable()) ? ['babylon', 'three', 'unity'] : ['babylon', 'three'];
}
