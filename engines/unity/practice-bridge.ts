import { createHeroPractice } from '#game/survivors/hero-practice.ts';
import type { PracticeInput } from '#game/survivors/practice-session.ts';
import { SURVIVAL_FIELD_SIZE } from '#game/survivors/field-movement.ts';
import { heroBodyScale, heroRigScale } from '#content/characters/catalogs/hero-scale.ts';
import { survivalSlimeModel } from '#content/survivors/field-assets.ts';
import {
  survivalTerrain,
  survivalTerrainProps,
  terrainTint,
} from '#content/survivors/field-terrain.ts';
import { createSurvivalPlayerPresentation } from '#presentation/survivors/survival-player-presentation.ts';
import { survivalSlimeFrame } from '#presentation/survivors/survival-actor-frame.ts';
import {
  survivalCameraLens,
  survivalCameraPose,
  survivalFieldDirection,
} from '#presentation/survivors/survival-camera.ts';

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

function motionClips(clips: Clip[]) {
  const lengths = new Map(clips.map(({ name, length }) => [name, length]));
  return {
    has: (name: string) => lengths.has(name),
    duration: (name: string) => lengths.get(name) ?? 0,
  };
}

export async function open(models?: { hero: Clip[]; slime: Clip[]; heroHeight: number }) {
  const session = await createHeroPractice('hammer', 'slime');
  const heroMotion = motionClips(models?.hero ?? []);
  const slimeMotion = motionClips(models?.slime ?? []);
  const playerPresentation = createSurvivalPlayerPresentation(
    'hammer',
    session.playerSlot,
    heroMotion,
    (slot, target) => session.actionTargetPoint(slot, target),
  );
  const { subdivisions } = survivalTerrain;
  const terrain = Array.from({ length: (subdivisions + 1) ** 2 }, (_, index) =>
    terrainTint(
      ((index % (subdivisions + 1)) / subdivisions - 0.5) * SURVIVAL_FIELD_SIZE,
      (Math.floor(index / (subdivisions + 1)) / subdivisions - 0.5) * SURVIVAL_FIELD_SIZE,
    ),
  );
  let previous = session.position;
  let delta = { x: 0, z: 0 };
  const configuration = JSON.stringify({
    tickRate: session.tickRate,
    rulesVersion: session.rulesVersion,
    fieldSize: SURVIVAL_FIELD_SIZE,
    lens: survivalCameraLens,
    heroScale: heroBodyScale * heroRigScale,
    slimeScale: survivalSlimeModel.scale,
    subdivisions,
    terrain,
    grassColor: survivalTerrain.grass,
    pathColor: survivalTerrain.path,
    stoneColor: survivalTerrain.stone,
    scrubColor: survivalTerrain.edge,
    props: [...survivalTerrainProps()],
  });
  function read() {
    const snapshot = session.readSnapshot();
    const player = snapshot.runners[session.playerSlot]!;
    const view = session.combatView;
    const seconds = snapshot.tick / session.tickRate;
    const { yaw, playback } = playerPresentation({
      view,
      position: player,
      delta,
      height: snapshot.height,
      seconds,
      subtick: 0,
      action: session.action,
    });
    const gait = playback?.gait;
    const heroPose =
      playback?.pose ??
      (gait
        ? { clip: gait.clip, seconds: gait.seconds, loop: true }
        : { clip: 'idle', seconds, loop: true });
    const enemy = survivalSlimeFrame(
      view,
      view.runners[1]!,
      slimeMotion,
      snapshot.runners[1]!,
      0,
      false,
    );
    return JSON.stringify({
      tick: snapshot.tick,
      height: snapshot.height,
      facing: yaw,
      heroPose,
      slimePose: enemy.playback,
      slimeYaw: enemy.yaw,
      slimeHeight: enemy.position.y,
      camera: survivalCameraPose(
        player,
        models?.heroHeight ? models.heroHeight * heroBodyScale * heroRigScale : 2.28,
      ),
      runners: snapshot.runners.map((runner, slot) => ({
        ...runner,
        maxHp: session.combatView.runners[slot]!.stats.hp,
      })),
      playerTookHit: snapshot.hits.some(({ target, amount }) => target === 0 && amount < 0),
      enemyTookHit: snapshot.hits.some(({ target, amount }) => target === 1 && amount < 0),
    });
  }

  return {
    configuration,
    read,
    step(input: UnityInput) {
      const { x, z } = session.position;
      const target = input.aimWorld ? { x: input.aimX, z: input.aimZ } : { x, z: z + 3 };
      const skill = input.skill || undefined;
      const enemy = session.combatView.runners[1];
      session.step({
        move: survivalFieldDirection(input.right, input.forward),
        aim: { x: target.x - x, z: target.z - z },
        target,
        jump: input.jump,
        auto: input.auto,
        shoot: input.shoot,
        skill,
        skillTarget: skill === 'r' && enemy && enemy.hp > 0 ? enemy.slot : undefined,
      });
      const next = session.position;
      delta = { x: next.x - previous.x, z: next.z - previous.z };
      previous = next;
      return read();
    },
    releaseControls: () => session.releaseControls(),
  };
}
