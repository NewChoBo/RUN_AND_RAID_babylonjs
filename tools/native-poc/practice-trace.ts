import { createHeroPractice } from '../../src/game/survivors/hero-practice.ts';

const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };

export async function runPracticeTrace() {
  const hammer = await createHeroPractice('hammer', 'slime');
  const longshot = await createHeroPractice('longshot');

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
