import { threeX, threeYaw } from '@run-and-raid/engine-driver-three/game-coordinates.ts';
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
  createRaidRunnerMotion,
  raidRunnerBody,
  raidRunnerGroundRing,
} from '#presentation/raid/raid-runner-presentation.ts';
import { heroModelSource } from '../../assets/hero-model-source.ts';
import { createCombatHealthBar } from '../actors/health-bar.ts';
import { loadActorModel } from '../actors/actor-model.ts';
import { LayeredPoseResolver } from '#presentation/actors/layered-pose.ts';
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
  const ringRadius = raidRunnerGroundRing.outerDiameter / 2;
  const ring = new Mesh(
    new RingGeometry(ringRadius - raidRunnerGroundRing.bandWidth, ringRadius, 36).rotateX(
      -Math.PI / 2,
    ),
    new MeshBasicMaterial({ color: '#77ded1', depthWrite: false }),
  );
  const bar = createCombatHealthBar(document, 1.65, 0.18, signal);
  root.add(body, bar.sprite);
  scene.add(root, ring);
  root.visible = ring.visible = false;
  let model: Awaited<ReturnType<typeof loadActorModel>> | undefined;
  let poses: LayeredPoseResolver | undefined;
  const source = heroModelSource(hero, outfit);
  const ready = loadActorModel(source.url, heroBodyScale * heroRigScale, signal, source.loop).then(
    (asset) => {
      model = asset;
      poses = new LayeredPoseResolver(asset.motion);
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
  const playback = createRaidRunnerMotion(hero, {
    yaw: () => threeYaw(body.rotation.y),
    face: (yaw) => {
      body.rotation.y = threeYaw(yaw);
    },
    idle(seconds) {
      // A clip sampled outside the resolver ends the stride it was carrying.
      poses!.interrupt();
      if (model!.motion.has('idle')) model!.sample('idle', seconds, true);
      else model!.sample('run', 0);
    },
    death(seconds) {
      poses!.interrupt();
      model!.sample('death', seconds);
    },
    combat(take) {
      const pose = poses!.resolve(take);
      if (pose) model!.apply(pose);
    },
  });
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
      playback.reset();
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
      const clips = model?.motion;
      const state = raidRunnerBody(
        runner,
        point,
        view.tick,
        subtick,
        view.runners[slot]!.team,
        endingSeconds,
        clips,
      );
      root.visible = !!state;
      ring.visible = !!state && !runner.respawn;
      if (!state) return;
      const { ally, position, pitch, corpseSeconds, vitals } = state;
      root.position.set(threeX(position.x), position.y, position.z);
      ring.position.set(threeX(position.x), raidRunnerGroundRing.height, position.z);
      const tint = ally ? '#77ded1' : '#ff7386';
      color.color.set(tint);
      ring.material.color.set(slot === runner.slot ? '#a6cf4f' : tint);
      bar.sprite.position.y = this.head + 0.24;
      bar.draw(vitals, ally);
      if (corpseSeconds !== undefined) bar.sprite.visible = false;
      body.rotation.x = pitch;
      if (!clips) return;
      playback.draw({
        runner,
        point,
        actions: view.actions,
        tick: view.tick,
        subtick,
        dt,
        targetPoint,
        clips,
        outfit,
        corpseSeconds,
        aimFacing,
        waitingSeconds,
        endingSeconds,
      });
    },
  };
}
