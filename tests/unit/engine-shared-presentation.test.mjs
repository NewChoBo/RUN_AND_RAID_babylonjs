import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import { groundPointAt } from '#presentation/combat/aim/ground-aim.ts';
import {
  perspectiveViewport,
  projectActorBox,
  visibleProjectedPoint,
} from '@run-and-raid/engine-core/runtime/viewport.ts';
import { LayeredPoseResolver } from '#presentation/actors/layered-pose.ts';
import { battleLightingLevels } from '#presentation/rendering/battle-lighting-levels.ts';
import { SURVIVAL_FIELD_LIGHTING } from '#content/survivors/field-lighting.ts';
import { survivalCameraLens, survivalCameraPose } from '#presentation/survivors/survival-camera.ts';
import { slimeHeadHeight } from '#content/monsters/slime.ts';
import { survivalHealthBars, survivalPracticeTarget } from '#content/survivors/field-assets.ts';
import {
  createSurvivalFrames,
  SURVIVAL_POSE_TRANSITION,
} from '#presentation/survivors/survival-frame.ts';
import {
  encodeSurvivalFrame,
  survivalEngineStage,
} from '#presentation/survivors/survival-transport.ts';

const rect = { left: 10, top: 20, width: 1280, height: 720 };
const close = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual} != ${expected}`);

test('overlay projection includes the viewport edges and rejects clipped points', () => {
  const corner = { x: 0, y: 1, depth: -1 };
  assert.equal(visibleProjectedPoint(corner), corner);
  assert.equal(visibleProjectedPoint({ ...corner, x: -0.01 }), null);
  assert.equal(visibleProjectedPoint({ ...corner, y: 1.01 }), null);
  assert.equal(visibleProjectedPoint({ ...corner, depth: 1.01 }), null);
  assert.equal(visibleProjectedPoint({ ...corner, depth: NaN }), null);
});

test('the shared perspective viewport projects like a Three camera with the same pose', () => {
  const pose = survivalCameraPose({ x: 3, z: -2 }, 2.28);
  const viewport = perspectiveViewport(
    () => pose,
    survivalCameraLens,
    () => rect,
  );
  // Three is right-handed, so the browser adapter mirrors X; game space stays left-handed.
  const camera = new PerspectiveCamera(
    (survivalCameraLens.fov * 180) / Math.PI,
    rect.width / rect.height,
    survivalCameraLens.near,
    survivalCameraLens.far,
  );
  camera.position.set(-pose.eye.x, pose.eye.y, pose.eye.z);
  camera.lookAt(-pose.look.x, pose.look.y, pose.look.z);
  camera.updateMatrixWorld();
  for (const point of [
    { x: 3, y: 0, z: -2 },
    { x: 7, y: 1.5, z: 4 },
    { x: -2, y: 0, z: 1 },
  ]) {
    const three = new Vector3(-point.x, point.y, point.z).project(camera);
    const shared = viewport.project(point);
    close(shared.x, (1 + three.x) / 2, 'x');
    close(shared.y, (1 - three.y) / 2, 'y');
    close(shared.depth, three.z, 'depth');
  }
  // Aiming at a projected ground point returns the same world point.
  const ground = { x: 5.5, y: 0, z: 1.25 };
  const cursor = viewport.projectToScreen(ground);
  const aimed = groundPointAt(viewport, cursor);
  close(aimed.x, ground.x, 'aim x');
  close(aimed.z, ground.z, 'aim z');

  const box = projectActorBox(viewport.project, rect, { x: 3, y: 0, z: -2 }, 0.7, {
    foot: 0,
    head: 2,
    halfWidth: 0.4,
    halfDepth: 0.3,
  });
  const centre = viewport.projectToScreen({ x: 3, y: 1, z: -2 });
  assert.ok(box.bounds.left < centre.clientX && centre.clientX < box.bounds.right);
  assert.ok(box.bounds.top < centre.clientY && centre.clientY < box.bounds.bottom);
});

test('layered poses keep the stride phase, plant feet and fade like the browser mixers', () => {
  const clips = {
    has: (name) => ['idle', 'run', 'basic'].includes(name),
    duration: (name) => ({ idle: 2, run: 1, basic: 0.8 })[name] ?? 0,
  };
  const poses = new LayeredPoseResolver(clips);
  const stride = { clip: 'run', seconds: 0.25, loop: true };
  assert.deepEqual(poses.resolve({ gait: { clip: 'run', seconds: 0.25 } }), {
    layers: [{ ...stride, weight: 1 }],
    body: stride,
  });
  // An attack over the stride keeps the legs' phase and layers them under the swing.
  const layered = poses.resolve({
    pose: { clip: 'basic', seconds: 0.1 },
    gait: { clip: 'run', seconds: 0.5 },
  });
  assert.deepEqual(layered.body, { clip: 'basic', seconds: 0.1, loop: false });
  assert.deepEqual(layered.legs, { clip: 'run', seconds: 0.5, loop: true });
  assert.deepEqual(layered.layers, [
    { ...layered.body, weight: 1 },
    { ...layered.legs, weight: 1, mask: 'legs' },
  ]);
  // Braking mid-stride continues from the current phase instead of the clock.
  const braking = poses.resolve({ gait: { clip: 'run', seconds: 0.6, cycleSeconds: 2 } });
  close(braking.body.seconds, 0.55, 'continued phase');
  const planted = poses.resolve({ pose: { clip: 'basic', seconds: 0.2 }, plantFeet: true });
  assert.deepEqual(planted.legs, { clip: 'idle', seconds: 0, loop: false });

  const fading = new LayeredPoseResolver(clips, 0.1);
  fading.resolve({ gait: { clip: 'run', seconds: 0.2 } }, 0.016);
  const start = fading.resolve(
    { pose: { clip: 'basic', seconds: 0 }, gait: { clip: 'run', seconds: 0.25 } },
    0.05,
  );
  assert.equal(start.fade.from.clip, 'run');
  close(start.fade.weight, 0.5, 'fade weight');
  assert.equal(start.fade.legs, false, 'the continuing stride does not fade');
  // The take fades in over the stride that was on screen, and the legs keep striding.
  assert.deepEqual(
    start.layers.map(({ clip, weight, mask }) => [clip, weight, mask]),
    [
      ['run', 1, undefined],
      ['basic', 0.5, undefined],
      ['run', 1, 'legs'],
    ],
  );
  close(start.layers[0].seconds, 0.2, 'the stride underneath holds its last pose');
  const ended = fading.resolve(
    { pose: { clip: 'basic', seconds: 0.1 }, gait: { clip: 'run', seconds: 0.3 } },
    0.06,
  );
  assert.equal(ended.fade, undefined);
  assert.equal(ended.layers.length, 2);

  // The stride resumes under the swing it carried on through: only the upper body fades.
  const resumed = fading.resolve({ gait: { clip: 'run', seconds: 0.35 } }, 0.02);
  assert.deepEqual(
    resumed.layers.map(({ clip, weight, mask }) => [clip, mask, +weight.toFixed(3)]),
    [
      ['basic', undefined, 1],
      ['run', undefined, 0.2],
      ['run', 'legs', 1],
    ],
  );
  // A take that starts during a fade blends from the pose on screen, not from one clip.
  const interrupted = fading.resolve({ pose: { clip: 'idle', seconds: 0, loop: true } }, 0.02);
  assert.deepEqual(
    interrupted.layers.map(({ clip, mask, weight }) => [clip, mask, +weight.toFixed(3)]),
    [
      ['basic', undefined, 1],
      ['run', undefined, 0.2],
      ['run', 'legs', 1],
      ['idle', undefined, 0.2],
    ],
  );
  // Without a cross-fade the new take replaces the pose at once.
  assert.deepEqual(fading.resolve({ pose: { clip: 'basic', seconds: 0.3 } }, 0.02, true).layers, [
    { clip: 'basic', seconds: 0.3, loop: false, weight: 1 },
  ]);
});

test('battle lighting levels are one set of numbers for every renderer', () => {
  const off = battleLightingLevels(SURVIVAL_FIELD_LIGHTING, 0);
  assert.equal(off.fillIntensity, SURVIVAL_FIELD_LIGHTING.fill.intensity);
  assert.equal(off.rimIntensity, 0);
  const weak = battleLightingLevels(SURVIVAL_FIELD_LIGHTING, 0.3);
  close(weak.sunIntensity, 0.65 + (0.83 - 0.65) * 0.3, 'sun');
  close(weak.exposure, 1 + 0.07 * 0.3, 'exposure');
  close(weak.vignetteWeight, 0.46 * 0.3, 'vignette');
});

test('one survival frame carries poses, bars and the aim for every renderer', () => {
  const practice = new HeroPractice('hammer', 'slime');
  const clips = { has: () => true, duration: () => 1 };
  const models = { hero: clips, heroHeight: 2.28, slime: clips };
  const scene = createSurvivalFrames(practice, models);
  const input = {
    position: practice.position,
    delta: { x: 0, z: 0 },
    height: 0,
    seconds: 1.5,
    dt: 1 / 60,
    subtick: 0.5,
    reducedMotion: false,
  };
  const frame = scene(input);
  assert.deepEqual(frame.camera, survivalCameraPose(practice.position, 2.28));
  assert.deepEqual(
    frame.actors.map(({ kind }) => kind),
    ['hero', 'slime'],
  );
  const [hero, slime] = frame.actors;
  // A standing hero without a take samples its idle loop on the presentation clock.
  assert.deepEqual(hero.pose, {
    layers: [{ clip: 'idle', seconds: 1.5, loop: true, weight: 1 }],
    body: { clip: 'idle', seconds: 1.5, loop: true },
  });
  assert.equal(hero.barHeight, 2.28 + survivalHealthBars.hero.lift);
  assert.deepEqual(hero.bar, { width: 1.48, thickness: 0.22, ally: true });
  assert.equal(slime.barHeight, slimeHeadHeight);
  assert.deepEqual(slime.bar, { width: 1.1, thickness: 0.16, ally: false });
  assert.ok(hero.shadow && slime.shadow);
  assert.deepEqual(
    { x: slime.position.x, z: slime.position.z },
    practice.positionAfter(practice.combatView.runners[1], 0.5),
  );
  assert.equal(frame.aim, undefined);
  assert.deepEqual(
    { seconds: frame.seconds, dt: frame.dt, subtick: frame.subtick },
    { seconds: 1.5, dt: 1 / 60, subtick: 0.5 },
  );

  const withoutIdle = createSurvivalFrames(practice, {
    ...models,
    hero: { has: (clip) => clip !== 'idle', duration: () => 1 },
  });
  const standing = withoutIdle(input).actors[0];
  // A standing rig without an idle clip holds the first frame of its run.
  assert.deepEqual(standing.pose.body, { clip: 'run', seconds: 0, loop: true });
  const moving = withoutIdle({ ...input, delta: { x: 0.2, z: 0 } }).actors[0];
  assert.equal(moving.pose.body.clip, 'run');
  assert.equal(moving.pose.legs, undefined);
  // A take that replaces another fades in over the shared transition.
  const striding = scene({ ...input, delta: { x: 0.2, z: 0 } }).actors[0];
  assert.equal(striding.pose.fade.from.clip, 'idle');
  close(striding.pose.fade.weight, 1 / 60 / SURVIVAL_POSE_TRANSITION, 'fade weight');

  // The hero turns to face a previewed aim, and the frame carries the aim for the guide.
  const leap = practice.previewSkill(1, { x: practice.position.x + 3, z: practice.position.z + 4 });
  const aiming = createSurvivalFrames(practice, models)({ ...input, aim: leap });
  assert.equal(aiming.aim, leap);
  close(aiming.actors[0].yaw, Math.atan2(3, 4), 'aim facing');

  // A practice target has a head height for damage numbers but no bar.
  const range = new HeroPractice('hammer', 'target');
  const target = createSurvivalFrames(range, models)(input).actors[1];
  assert.equal(target.kind, 'target');
  assert.equal(target.bar, undefined);
  assert.equal(target.barHeight, survivalPracticeTarget.box.head);
});

test('JSON hosts receive the survival frame with every field present', () => {
  const practice = new HeroPractice('hammer', 'slime');
  const clips = { has: () => true, duration: () => 1 };
  const frames = createSurvivalFrames(practice, { hero: clips, heroHeight: 2.28, slime: clips });
  const input = {
    position: practice.position,
    delta: { x: 0, z: 0 },
    height: 0,
    seconds: 1.5,
    dt: 1 / 60,
    subtick: 0.5,
    reducedMotion: false,
  };
  const frame = frames(input);
  const flat = encodeSurvivalFrame(frame);
  assert.equal(flat.actors[0].body.clip, 'idle');
  assert.equal(flat.actors[0].legs.clip, '');
  assert.equal(flat.actors[0].fade.weight, 0);
  assert.equal(flat.actors[0].hasYaw, true);
  assert.deepEqual(
    flat.actors.map(({ ally, barHeight, barWidth, barThickness }) => ({
      ally,
      barHeight,
      barWidth,
      barThickness,
    })),
    [
      { ally: true, barHeight: 2.28 + 0.31, barWidth: 1.48, barThickness: 0.22 },
      { ally: false, barHeight: 1.5, barWidth: 1.1, barThickness: 0.16 },
    ],
  );
  assert.equal(flat.aim.color, '');
  assert.deepEqual(flat.aim.lines, []);
  assert.deepEqual(flat.tell, { x: 0, z: 0, opacity: 0, radius: 0 });
  assert.deepEqual(flat.camera, frame.camera);
  assert.deepEqual(JSON.parse(JSON.stringify(flat)), flat);

  const stage = survivalEngineStage();
  const leap = practice.previewSkill(1, { x: 3, z: 4 });
  const aimed = encodeSurvivalFrame(frames({ ...input, dt: 0, aim: leap }));
  assert.equal(aimed.aim.lines[0].id, stage.aimPolylines[0].id);
  assert.equal(stage.aimPolylines[0].points.length, 25);
  const { position, yaw, length } = aimed.aim.lines[0];
  close(position.x + Math.sin(yaw) * length, leap.landingImpact.x, 'leap end x');
  close(position.z + Math.cos(yaw) * length, leap.landingImpact.z, 'leap end z');
  assert.equal(stage.terrain.length, (stage.subdivisions + 1) ** 2);
  assert.ok(stage.props.length > 0);
  close(stage.lighting.levels.sunIntensity, weakSun(), 'stage uses the weak web default');
});

function weakSun() {
  return battleLightingLevels(SURVIVAL_FIELD_LIGHTING, 0.3).sunIntensity;
}
