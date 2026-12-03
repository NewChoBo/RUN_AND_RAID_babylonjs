import { createHeroPractice } from '#game/survivors/hero-practice.ts';
import type { PracticeInput } from '#game/survivors/practice-session.ts';
import {
  createSurvivalEngineFrames,
  survivalEngineStage,
} from '#presentation/survivors/survival-engine-frame.ts';
import { survivalFieldDirection } from '#presentation/survivors/survival-camera.ts';

interface UnityInput {
  right: number;
  forward: number;
  jump: boolean;
  auto: boolean;
  shoot: boolean;
  aimWorld: boolean;
  aimX: number;
  aimZ: number;
  skill: PracticeInput['skill'] | '';
}

interface Clip {
  name: string;
  length: number;
}

export interface UnityModels {
  hero: Clip[];
  slime: Clip[];
  /** Model-space height before the shared hero scale. */
  heroHeight: number;
}

export function motionClips(clips: readonly Clip[]) {
  const lengths = new Map(clips.map(({ name, length }) => [name, length]));
  return {
    has: (name: string) => lengths.has(name),
    duration: (name: string) => lengths.get(name) ?? 0,
  };
}

/**
 * Native Unity host: the TS session runs inside PuerTS. Unity steps it at the session tick
 * rate and reads one shared engine frame per rendered frame, as the web host does.
 */
export async function open(models?: UnityModels) {
  const session = await createHeroPractice('hammer', 'slime');
  const stage = survivalEngineStage();
  const frames = createSurvivalEngineFrames(session, {
    hero: motionClips(models?.hero ?? []),
    heroHeight: models?.heroHeight ? models.heroHeight * stage.heroScale : 2.28,
    slime: motionClips(models?.slime ?? []),
  });
  let previous = session.position;
  let previousHeight = session.height;
  let seconds = 0;
  let hits = { player: false, enemy: false };
  const configuration = JSON.stringify({
    ...stage,
    tickRate: session.tickRate,
    rulesVersion: session.rulesVersion,
  });

  function frame(subtick: number, dt: number) {
    seconds += dt;
    const position = session.position;
    const delta = { x: position.x - previous.x, z: position.z - previous.z };
    const snapshot = session.readSnapshot();
    return JSON.stringify({
      ...frames({
        position: { x: previous.x + delta.x * subtick, z: previous.z + delta.z * subtick },
        delta,
        height: previousHeight + (session.height - previousHeight) * subtick,
        seconds,
        subtick,
        dt,
        reducedMotion: false,
      }),
      hud: {
        tick: snapshot.tick,
        runners: snapshot.runners.map((runner, slot) => ({
          ...runner,
          maxHp: session.combatView.runners[slot]!.stats.hp,
        })),
        playerTookHit: hits.player,
        enemyTookHit: hits.enemy,
      },
    });
  }

  return {
    configuration,
    frame,
    read: () => frame(0, 0),
    step(input: UnityInput) {
      const { x, z } = session.position;
      // Without a cursor on the field, send no aim, as the web field does.
      const target = input.aimWorld ? { x: input.aimX, z: input.aimZ } : undefined;
      const skill = input.skill || undefined;
      const enemy = session.combatView.runners[1];
      previous = session.position;
      previousHeight = session.height;
      session.step({
        move: survivalFieldDirection(input.right, input.forward),
        aim: target && { x: target.x - x, z: target.z - z },
        target,
        jump: input.jump,
        auto: input.auto,
        shoot: input.shoot,
        skill,
        skillTarget: skill === 'r' && enemy && enemy.hp > 0 ? enemy.slot : undefined,
      });
      const { hits: taken, tick, height } = session.readSnapshot();
      hits = {
        player: taken.some(({ target, amount }) => target === 0 && amount < 0),
        enemy: taken.some(({ target, amount }) => target === 1 && amount < 0),
      };
      return JSON.stringify({ tick, height, ...hits });
    },
    releaseControls: () => session.releaseControls(),
  };
}
