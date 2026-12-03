import type { BattleRenderer } from '../device/battle-settings.ts';
import type { OpenRaidCourse } from './raid-course.ts';
import type { CreateSurvivalView } from './survival-view.ts';

interface BattleRendererAdapter {
  openRaidCourse: OpenRaidCourse;
  createSurvivalView: CreateSurvivalView;
}

// Keep each scene lazy so entering one mode does not load the other's assets or code.
const renderers = {
  babylon: {
    openRaidCourse: async (...args) =>
      (await import('../babylon/raid/raid-course.ts')).openRaidCourse(...args),
    createSurvivalView: async (...args) =>
      (await import('../babylon/survivors/field-view.ts')).createSurvivalView(...args),
  },
  three: {
    openRaidCourse: async (...args) =>
      (await import('../three/raid/raid-course.ts')).openRaidCourse(...args),
    createSurvivalView: async (...args) =>
      (await import('../three/survivors/field-view.ts')).createSurvivalView(...args),
  },
} satisfies Record<BattleRenderer, BattleRendererAdapter>;

export function battleRendererAdapter(renderer: BattleRenderer): BattleRendererAdapter {
  return renderers[renderer];
}
