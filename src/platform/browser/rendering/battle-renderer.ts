import { babylonBattleEngine } from '../babylon/battle-engine.ts';
import { battleRenderers, type BattleRenderer } from '../device/battle-settings.ts';
import { threeBattleEngine } from '../three/battle-engine.ts';
import { unityBattleEngine } from '../unity/battle-engine.ts';
import type { BattleEngine } from './battle-engine.ts';
import type { OpenRaidCourse } from './raid-course.ts';

const engines: Readonly<Record<BattleRenderer, BattleEngine>> = {
  babylon: babylonBattleEngine,
  three: threeBattleEngine,
  unity: unityBattleEngine,
};

const raidCourses = new Map<BattleRenderer, OpenRaidCourse>();

/** Opens the raid on a renderer's stage driver. One opener for each renderer that has a driver. */
function raidCourseOpener(renderer: BattleRenderer) {
  const driver = engines[renderer].raid?.driver;
  if (!driver || raidCourses.has(renderer)) return raidCourses.get(renderer);
  const open: OpenRaidCourse = async (canvas, fpsLimit, onResize, signal) => {
    const [{ openRaidStage }, stage] = await Promise.all([import('./raid-stage.ts'), driver()]);
    return openRaidStage(stage, canvas, fpsLimit, onResize, signal);
  };
  raidCourses.set(renderer, open);
  return open;
}

/** How to open the raid course on a renderer, or on Babylon when it cannot draw the raid. */
export function raidEngine(preferred: BattleRenderer) {
  const openRaidCourse = raidCourseOpener(preferred);
  return openRaidCourse
    ? { renderer: preferred, openRaidCourse }
    : { renderer: 'babylon' as const, openRaidCourse: raidCourseOpener('babylon')! };
}

export function survivalEngine(renderer: BattleRenderer) {
  const engine = engines[renderer].survival;
  if (!engine) throw new Error(`${renderer} does not support survival`);
  return engine;
}

export async function survivalRenderers(hero: string, encounter: string) {
  const available = await Promise.all(
    battleRenderers.map(async (renderer) => {
      const engine = engines[renderer].survival;
      if (!engine) return undefined;
      if (engine.supports && !(await engine.supports(hero, encounter))) return undefined;
      return renderer;
    }),
  );
  return available.filter((renderer) => renderer !== undefined);
}
