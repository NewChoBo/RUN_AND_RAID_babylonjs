import { wagonCenter, wagonContact } from '#game/raid/arena/wagon.ts';
import { raidAimFacing } from '#game/raid/movement/raid-facing.ts';
import { raidCameraRig, raidCameraPose } from '#game/raid/movement/raid-sight.ts';
import { raidGroundPointAfter, raidRunnerHeight } from '#game/raid/movement/runner-motion.ts';
import {
  raidHasWagon,
  type RaidAim,
  type RaidHealthChange,
  type RaidPoint,
  type RaidTarget,
  type RaidView,
} from '#game/raid/raid-view.ts';
import { createRaidEndingView, raidVisualRunnerPosition } from './raid-ending-view.ts';
import { raidImpactCameraLift } from './raid-camera-impact.ts';
import { presentRaidTakeoffs } from './raid-jump-view.ts';
import { sampleCombatDecoy } from '../combat/effects/status/decoy.ts';

function raidRenderFrame(
  source: RaidView,
  match: RaidView,
  slot: number,
  subtick: number,
  endingTicks: number | undefined,
  immediateJumpSlot: number | null,
) {
  const view = presentRaidTakeoffs(source, subtick, immediateJumpSlot);
  const player = view.combatants[slot]!;
  const frameTick = view.tick + subtick;
  const ending = endingTicks !== undefined;
  // Finish existing visual actions while the road and chase camera stay at the verdict.
  const roadTick = ending ? match.tick : frameTick;
  const positions = view.combatants.map((runner) =>
    raidVisualRunnerPosition(runner, subtick, ending),
  );
  const focus = ending
    ? raidVisualRunnerPosition(match.combatants[slot]!, 0, true)
    : positions[slot]!;
  const wagon = wagonCenter(roadTick);
  const wagonActive = raidHasWagon(match);
  const lastWagonHit = view.healthChanges.reduce(
    (last, change) =>
      change.target === 'wagon' && change.amount < 0 ? Math.max(last, change.tick) : last,
    -Infinity,
  );
  return {
    view,
    match,
    slot,
    player,
    positions,
    decoys: view.combatants.map((r) =>
      sampleCombatDecoy(r, player.team, frameTick, roadTick, raidGroundPointAfter),
    ),
    focus,
    frameTick,
    roadTick,
    wagon,
    wagonActive,
    wagonHitAge: frameTick - lastWagonHit,
    wreckTicks: match.result?.reason === 'destruction' ? endingTicks : undefined,
    targetPoint(from: number, target: RaidTarget): RaidPoint | undefined {
      if (typeof target === 'number') {
        const runner = view.combatants[target];
        if (!runner || runner.respawn || target === from) return;
        if (runner.team !== player.team && (runner.heroView.concealedUntil ?? 0) > view.tick)
          return;
        return positions[target];
      }
      return target === 'wagon' && wagonActive
        ? wagonContact(positions[from]!, roadTick)
        : match.actionTargetPoint?.(from, target);
    },
  };
}

type DrawRaidFrame = (frame: RaidPresentationFrame) => void;
export type RaidPresentationFrame = ReturnType<typeof raidRenderFrame> & {
  dt: number;
  subtick: number;
  outfits: readonly (string | undefined)[];
  waitingSeconds?: number;
  endingTicks?: number;
  aimKind: RaidAim['kind'] | undefined;
  aimFacing: number | undefined;
  reducedMotion: boolean;
  camera: ReturnType<typeof raidCameraPose>;
  fogOffset: number;
};

export function createRaidPresentation(
  draw: DrawRaidFrame,
  drawAim: (aim: RaidAim | null) => void,
  prefersReducedMotion: () => boolean,
) {
  let match: RaidView | undefined;
  let ending: { final: RaidView; sample: ReturnType<typeof createRaidEndingView> } | undefined;
  let aim: RaidAim | null = null;
  const chaseRig = raidCameraRig();
  let rig = chaseRig;
  function showAim(next: RaidAim | null) {
    aim = next;
    drawAim(next);
  }
  function present(
    source: RaidView,
    dt: number,
    subtick: number,
    slot: number,
    outfits: readonly (string | undefined)[],
    waitingSeconds: number | undefined,
    endingTicks: number | undefined,
    cameraShake: boolean,
    immediateJumpSlot: number | null,
  ) {
    const final = ending?.final ?? source;
    if (match !== final) {
      match = final;
      rig = chaseRig;
    }
    const frame = raidRenderFrame(source, final, slot, subtick, endingTicks, immediateJumpSlot);
    const reducedMotion = prefersReducedMotion();
    if (!final.result) {
      const goal = frame.player.respawn ? chaseRig : raidCameraRig(aim?.kind);
      const remaining = reducedMotion ? 0 : Math.exp(-dt / 0.1);
      rig = {
        height: goal.height + (rig.height - goal.height) * remaining,
        distance: goal.distance + (rig.distance - goal.distance) * remaining,
        pitch: goal.pitch + (rig.pitch - goal.pitch) * remaining,
      };
    }
    const pose = raidCameraPose(frame.focus, rig);
    const lift =
      cameraShake && !reducedMotion && !aim && waitingSeconds === undefined && !final.result
        ? raidImpactCameraLift(frame.view.healthChanges, frame.frameTick, slot)
        : 0;
    draw({
      ...frame,
      dt,
      subtick,
      outfits,
      waitingSeconds,
      endingTicks,
      reducedMotion,
      aimKind: aim?.kind,
      aimFacing: aim && !final.result ? raidAimFacing(aim) : undefined,
      camera: {
        eye: { ...pose.eye, y: pose.eye.y + lift },
        look: { ...pose.look, y: pose.look.y + lift },
      },
      fogOffset: rig.distance - chaseRig.distance + Math.max(0, frame.wagon.z - frame.focus.z - 36),
    });
  }
  return {
    showAim,
    render(
      view: RaidView,
      dt: number,
      subtick: number,
      slot = 0,
      outfits: readonly (string | undefined)[] = [],
      waitingSeconds?: number,
      cameraShake = false,
      immediateJumpSlot: number | null = slot,
    ) {
      ending = undefined;
      present(
        view,
        dt,
        subtick,
        slot,
        outfits,
        waitingSeconds,
        undefined,
        cameraShake,
        immediateJumpSlot,
      );
    },
    renderEnding(
      final: RaidView,
      elapsedTicks: number,
      dt: number,
      slot: number,
      outfits: readonly (string | undefined)[],
      immediateJumpSlot: number | null = slot,
    ) {
      if (ending?.final !== final) {
        ending = { final, sample: createRaidEndingView(final) };
        showAim(null);
      }
      const age = Math.max(0, elapsedTicks);
      present(
        ending.sample(age),
        dt,
        age % 1,
        slot,
        outfits,
        undefined,
        age,
        false,
        immediateJumpSlot,
      );
    },
  };
}

export function raidHealthAnchor(
  change: RaidHealthChange,
  view: RaidView | undefined,
  runnerHeight: (slot: number) => number,
) {
  const recipient =
    change.displayTick !== undefined && typeof change.target === 'number'
      ? view?.combatants[change.target]
      : undefined;
  if (recipient?.respawn) return null;
  return {
    x: recipient?.x ?? change.x,
    y:
      (recipient ? raidRunnerHeight(recipient) : change.elevation) +
      (typeof change.target === 'number' ? runnerHeight(change.target) : 3.75),
    z: recipient?.z ?? change.z,
  };
}
