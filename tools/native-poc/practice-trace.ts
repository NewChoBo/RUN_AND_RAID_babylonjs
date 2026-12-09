import type { HeroId } from '../../src/game/heroes/hero-id.ts';
import { createHeroPractice } from '../../src/game/survivors/hero-practice.ts';
import type { FieldSessionView } from '../../src/game/session/field-session.ts';
import type {
  PracticeEncounter,
  PracticeInput,
} from '../../src/game/survivors/practice-session.ts';
import { groundAimInRange } from '#presentation/combat/aim/ground-aim.ts';
import { healthMeter } from '#presentation/combat/hud/health-display.ts';
import { survivalFieldDirection } from '#presentation/survivors/survival-camera.ts';

const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };

export async function runPresentationProbe() {
  const practice = await createHeroPractice('hammer', 'slime');
  return {
    direction: survivalFieldDirection(0, 1),
    aim: groundAimInRange({ x: 1, y: 4, z: 0 }, { x: 0, y: -1, z: 1 }, { x: 0, z: 0 }, 10),
    vitals: healthMeter(practice.match.combatants[practice.playerSlot]!, practice.tick),
  };
}

export async function openPracticeSession(
  hero: HeroId,
  encounter?: PracticeEncounter,
): Promise<FieldSessionView<PracticeInput>> {
  const practice = await createHeroPractice(hero, encounter);
  return {
    playerSlot: practice.playerSlot,
    rulesVersion: practice.rulesVersion,
    tickRate: practice.tickRate,
    step: (input) => practice.step(input),
    releaseControls: () => practice.releaseControls(),
    previewSkill: (slot, point, target) => practice.previewSkill(slot, point, target),
    previewRepeat: (slot) => practice.previewRepeat(slot),
    readSnapshot: () => practice.readSnapshot(),
  };
}

export async function runPracticeTrace() {
  const hammer = await openPracticeSession('hammer', 'slime');
  const longshot = await openPracticeSession('longshot');

  return {
    rulesVersion: hammer.rulesVersion,
    tickRate: hammer.tickRate,
    hammer: Array.from({ length: 150 }, (_, tick) => {
      hammer.step({ ...idle, skill: tick === 65 ? 'q' : undefined });
      return hammer.readSnapshot();
    }),
    longshot: Array.from({ length: 150 }, (_, tick) => {
      longshot.step({
        ...idle,
        move: tick >= 50 && tick < 70 ? { x: 0.6, z: 0.8 } : idle.move,
        skill: tick === 0 ? 'r' : tick === 50 ? 'e' : undefined,
        skillTarget: tick === 0 ? 2 : undefined,
      });
      return longshot.readSnapshot();
    }),
  };
}
