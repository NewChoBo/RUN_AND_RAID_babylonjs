import { threeX, threeYaw } from '../game-coordinates.ts';
import {
  CapsuleGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RingGeometry,
  type Scene,
} from 'three';
import type { RaidHero } from '#game/raid/heroes/hero-id.ts';
import type { RaidPoint, RaidRunner, RaidTarget, RaidView } from '#game/raid/raid-view.ts';
import {
  raidBrakeAfter,
  raidCorpsePose,
  raidRunnerHeight,
} from '#game/raid/movement/runner-motion.ts';
import { raidActiveAction, raidMovementFacing } from '#game/raid/movement/raid-facing.ts';
import {
  CombatHeading,
  CombatMotion,
  combatPoseFacing,
} from '../../../../presentation/actors/combat-motion.ts';
import { raidGaitCycle, raidGaitMovement } from '../../../../presentation/raid/raid-gait.ts';
import { healthMeter } from '../../../../presentation/combat/health-display.ts';
import { heroModelSource } from '../../assets/hero-model-source.ts';
import { createCombatHealthBar } from '../actors/health-bar.ts';
import { loadActorModel } from '../actors/actor-model.ts';
import { heroBodyScale, heroRigScale } from '#content/characters/catalogs/hero-scale.ts';

export function createRaidRunnerView(
  scene: Scene,
  document: Document,
  hero: RaidHero,
  outfit: string | undefined,
  signal: AbortSignal,
) {
  const root = new Group();
  const body = new Group();
  const color = new MeshStandardMaterial({ color: '#63bbbe', roughness: 0.9 });
  const fallback = new Mesh(new CapsuleGeometry(0.42, 1.04), color);
  fallback.position.y = 0.94;
  body.add(fallback);
  const ring = new Mesh(
    new RingGeometry(0.84, 0.94, 36).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: '#77ded1', depthWrite: false }),
  );
  const bar = createCombatHealthBar(document, 1.65, 0.18, signal);
  root.add(body, bar.sprite);
  scene.add(root, ring);
  root.visible = ring.visible = false;
  let model: Awaited<ReturnType<typeof loadActorModel>> | undefined;
  const source = heroModelSource(hero, outfit);
  const ready = loadActorModel(source.url, heroBodyScale * heroRigScale, signal).then(
    (asset) => {
      model = asset;
      body.add(asset.root);
      fallback.visible = false;
      return true;
    },
    () => false,
  );
  signal.addEventListener(
    'abort',
    () => {
      fallback.geometry.dispose();
      color.dispose();
      ring.geometry.dispose();
      ring.material.dispose();
      root.removeFromParent();
      ring.removeFromParent();
    },
    { once: true },
  );
  const combat = new CombatMotion(hero);
  const heading = new CombatHeading();

  return {
    hero,
    outfit,
    ready,
    root,
    get head() {
      return model?.height ?? 1.95;
    },
    get halfWidth() {
      return Math.max(0.37, Math.min(0.84, model?.halfWidth ?? 0.42));
    },
    get halfDepth() {
      return Math.max(0.32, Math.min(0.65, model?.halfDepth ?? 0.42));
    },
    hide() {
      root.visible = ring.visible = false;
    },
    draw(
      runner: RaidRunner,
      point: RaidPoint,
      view: RaidView,
      subtick: number,
      dt: number,
      slot: number,
      targetPoint: (target: RaidTarget) => RaidPoint | undefined,
      waitingSeconds?: number,
      aimFacing?: number,
      endingSeconds?: number,
    ) {
      const { tick } = view;
      const now = tick + subtick;
      const ally = runner.team === view.runners[slot]!.team;
      const visible = ally || (runner.heroView.concealedUntil ?? 0) <= tick;
      root.visible = visible;
      ring.visible = visible && !runner.respawn;
      if (!visible) return;
      const corpse = raidCorpsePose(runner, endingSeconds === undefined ? subtick : 0);
      const position = corpse ?? point;
      root.position.set(
        threeX(position.x),
        corpse ? 0 : raidRunnerHeight(runner, subtick),
        position.z,
      );
      ring.position.set(threeX(position.x), 0.035, position.z);
      const tint = ally ? '#77ded1' : '#ff7386';
      color.color.set(tint);
      ring.material.color.set(slot === runner.slot ? '#a6cf4f' : tint);
      bar.sprite.position.y = this.head + 0.24;
      bar.draw(healthMeter(runner, tick), ally);
      if (corpse) bar.sprite.visible = false;
      const clips = model?.motion;
      const idle = clips?.has('idle') ? 'idle' : (source.loop ?? 'run');
      body.rotation.x =
        corpse && !clips?.has('death')
          ? (-Math.PI / 2) * Math.min(1, (corpse.seconds + (endingSeconds ?? 0)) / 0.4)
          : 0;
      if (!model || !clips) return;
      if (corpse) {
        model.sample('death', corpse.seconds + (endingSeconds ?? 0));
        return;
      }
      if (waitingSeconds !== undefined) {
        body.rotation.y = 0;
        model.sample(idle, idle === 'idle' ? waitingSeconds : 0, true);
        return;
      }
      const frame = combat.resolve(clips, runner, view.actions, { tick, subtick });
      const actionFacing = combatPoseFacing(
        runner,
        frame,
        point,
        targetPoint,
        raidActiveAction(view.actions, runner.slot, now),
      );
      const front = heading.update(runner, tick, raidMovementFacing(runner), actionFacing);
      const facing = actionFacing ?? (frame.groundedStun ? undefined : aimFacing);
      const turn = threeYaw(front) - body.rotation.y;
      body.rotation.y =
        facing === undefined
          ? body.rotation.y + Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 20))
          : threeYaw(facing);
      const gait =
        endingSeconds === undefined &&
        !frame.groundedStun &&
        (!frame.pose || frame.stride) &&
        raidGaitMovement(runner, !!frame.pose);
      const brake = raidBrakeAfter(runner, subtick);
      const run = combat.stanceClip(clips, runner, 'run', source.loop ?? 'run');
      const walk = (runner.slowed > 0 || brake >= 0.5) && clips.has('walk') ? 'walk' : run;
      const elapsed = now / runner.tickRate + runner.slot * 0.13;
      const cycle = raidGaitCycle(clips.duration(run), clips.duration(walk), brake, runner.side);
      const stride = {
        clip: walk,
        seconds: cycle > 0 ? (elapsed / cycle) * clips.duration(walk) : 0,
        loop: true,
      };
      if (frame.pose)
        model.sample(
          frame.pose.clip,
          frame.pose.seconds,
          frame.pose.loop,
          gait ? stride : undefined,
        );
      else if (gait) model.sample(stride.clip, stride.seconds, true);
      else model.sample(idle, idle === 'idle' ? (endingSeconds ?? 0) : 0, true);
    },
  };
}
