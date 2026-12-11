import test from 'node:test';
import { clipStrikeSeconds } from '../../../src/content/combat/attack-timing.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  Animation,
  AnimationGroup,
  LoadAssetContainerAsync,
  NullEngine,
  Scene,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import { ModelMotion } from '../../../src/platform/browser/babylon/actors/model-motion.ts';
import {
  CombatActionPlayback,
  combatTakeSeconds,
} from '#presentation/actors/combat-action-playback.ts';
import {
  CombatHeading,
  CombatMotion,
  combatPoseFacing,
  airJumpTime,
  selectMotionPlayback,
} from '#presentation/actors/combat-motion.ts';
import { selectFreeMovementPlayback } from '#presentation/actors/free-movement-playback.ts';
import { raidGaitCycle } from '#presentation/raid/raid-gait.ts';
import { createRaidRunnerMotion } from '#presentation/raid/raid-runner-presentation.ts';
import { RaidMatch, RAID_HZ, raidRespawnTicks } from '../../../src/game/raid/raid-match.ts';
import {
  combatAirMovementAt,
  combatantHeight,
  combatJumpApexMetres,
} from '../../../src/game/combat/combatant-height.ts';
import {
  RAID_FRONT_Z,
  raidCorpsePose,
  raidGroundPointAfter,
  raidRunnerPositionAfter,
} from '../../../src/game/raid/movement/runner-motion.ts';
import { raidCameraPose } from '../../../src/game/raid/movement/raid-sight.ts';
import { fuelGaugeDraws, fuelGaugeLift } from '#presentation/combat/hud/fuel-gauge.ts';
import { hofTuning } from '../../../src/game/heroes/hof/tuning.ts';
import { HeroPractice } from '#game/session/hero-practice.ts';

const JET_CAPACITY = hofTuning.jet.capacity;

function matchMotion(match, rig) {
  const runner = match.combatants[0];
  let yaw = 0;
  let playback;
  const presenter = createRaidRunnerMotion(runner.hero, {
    yaw: () => yaw,
    face: (next) => (yaw = next),
    idle: (seconds) => rig.idle(seconds),
    death: () => assert.fail('expected a live runner'),
    combat(take, dt) {
      playback = take;
      rig.play(take, dt);
    },
  });
  return () => {
    playback = undefined;
    presenter.draw({
      runner,
      point: runner,
      actions: match.actions,
      tick: match.tick,
      subtick: 0,
      dt: 0.1,
      targetPoint: (target) => match.actionTargetPoint(0, target),
      clips: rig,
    });
    return { playback, yaw };
  };
}

test('Hammer and Longshot play their authored full-body basic in Raid and plant feet on static terrain', async (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  for (const hero of ['hammer', 'longshot']) {
    const base = new URL(`../../../public/assets/raid/characters/${hero}/`, import.meta.url);
    const asset = await LoadAssetContainerAsync(
      new Uint8Array(readFileSync(new URL(`models/${hero}-default.glb`, base))),
      scene,
      {
        pluginExtension: '.glb',
        pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
      },
    );
    const makeMotion = () => new ModelMotion(asset.animationGroups, ['run', 'idle', 'basic']);
    const leg = asset.transformNodes.find((node) => node.name === 'Bip001 L Thigh');
    const arm = asset.transformNodes.find((node) => node.name === 'Bip001 R UpperArm');
    const feet = ['L', 'R'].map((side) =>
      asset.transformNodes.find((node) => node.name === `Bip001 ${side} Foot`),
    );
    const footPositions = () =>
      feet.map((foot) => {
        foot.computeWorldMatrix(true);
        return foot.getAbsolutePosition().clone();
      });
    const close = (a, b) => Math.abs(a.dot(b)) > 1 - 1e-6;
    const raid = new RaidMatch(hero);
    const runner = raid.combatants[0];
    for (const teammate of raid.combatants.slice(1)) teammate.basic = 999;
    runner.z = RAID_FRONT_Z;
    runner.appliedBrake = 0;
    assert.ok(raid.move(0, 0, 0));
    assert.equal(raidRunnerPositionAfter(runner, 1).z, runner.z);
    raid.step();
    const action = raid.actions.find((cue) => cue.slot === 0 && cue.skill === 'basic');
    assert.equal(action?.trackedTarget, 'wagon');
    const raidModel = makeMotion();
    const draw = matchMotion(raid, raidModel);
    const frames = [];
    while (raid.tick <= action.releaseTick) {
      const { playback } = draw();
      assert.equal(playback.pose.clip, 'basic');
      assert.equal(playback.gait, undefined);
      assert.equal(playback.plantFeet, undefined);
      frames.push({ seconds: playback.pose.seconds, rotation: leg.rotationQuaternion.clone() });
      raid.step();
    }
    const authored = makeMotion();
    for (const { seconds, rotation } of frames) {
      authored.seek('basic', seconds / authored.duration('basic'), 0, false);
      assert.ok(close(leg.rotationQuaternion, rotation), hero + ' raid lower-body track');
    }

    const standing = makeMotion();
    standing.idle(0);
    const planted = footPositions();
    const pose = (seconds) => ({
      pose: { clip: 'basic', seconds },
      stride: true,
      groundedStun: false,
    });
    const standingArms = [];
    for (const seconds of [0.06, 0.24, 0.45, 0.62]) {
      standing.play(selectFreeMovementPlayback(pose(seconds)), 0.1);
      for (const [i, foot] of footPositions().entries())
        assert.ok(Vector3.Distance(foot, planted[i]) < 1e-5, `${hero} ${seconds} foot ${i}`);
      standingArms.push(arm.rotationQuaternion.clone());
    }
    assert.ok(!close(standingArms[0], standingArms[2]), hero);

    asset.dispose();
  }
});

for (const [hero, skill, clip, basicHit] of [
  ['rildin', 0, 'pulse', 3],
  ['swift', 3, 'fury', 7],
]) {
  test(`${hero} finishes its raid skill pose while its automatic basic hits on time`, async (t) => {
    const engine = new NullEngine();
    t.after(() => engine.dispose());
    const url = new URL(
      `../../../public/assets/raid/characters/${hero}/models/${hero}-default.glb`,
      import.meta.url,
    );
    const asset = await LoadAssetContainerAsync(
      new Uint8Array(readFileSync(url)),
      new Scene(engine),
      {
        pluginExtension: '.glb',
        pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
      },
    );
    const match = new RaidMatch([hero, 'theresa', 'flare', 'jade'], undefined, [], {
      2: { hp: 10000 },
    });
    const [player, ally, target, other] = match.combatants;
    for (const runner of match.combatants) Object.assign(runner, { brake: 0.4, appliedBrake: 0.4 });
    Object.assign(player, { x: 0, z: -19, rage: 100, basic: 0 });
    Object.assign(ally, { x: -7, z: -24 });
    Object.assign(target, { x: 0, z: -17.5 });
    Object.assign(other, { x: 7, z: -15 });
    assert.ok(match.cast(0, skill, skill === 3 ? target.slot : undefined));
    const rig = new ModelMotion(asset.animationGroups, ['run', 'basic', clip]);
    const draw = matchMotion(match, rig);
    const first = draw().playback.pose;
    assert.equal(first.clip, clip);
    const poseEnd = Math.ceil((rig.duration(clip) - first.seconds) * RAID_HZ);
    for (let tick = 1; tick < poseEnd; tick++) {
      match.step(0);
      const pose = draw().playback.pose;
      assert.equal(pose.clip, clip, `tick ${tick}`);
      assert.ok(Math.abs(pose.seconds - first.seconds - tick / RAID_HZ) < 1e-6);
      if (tick === 1 || tick === basicHit) {
        assert.ok(
          match.healthChanges.some(
            (hit) =>
              hit.tick === tick &&
              hit.from === 0 &&
              hit.target === 2 &&
              hit.amount < 0 &&
              hit.skill === (tick === 1 ? skill : 'basic'),
          ),
        );
      }
    }
    match.step(0);
    const next = draw().playback.pose;
    assert.equal(next.clip, 'basic');
    assert.ok(next.seconds > 0, 'the overlapping basic resumes at its live pose');
  });
}

test('a stunned or staggered chaser retains leg motion at the same wagon-relative position', async (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const url = new URL(
    '../../../public/assets/raid/characters/hammer/models/hammer-default.glb',
    import.meta.url,
  );
  const asset = await LoadAssetContainerAsync(new Uint8Array(readFileSync(url)), scene, {
    pluginExtension: '.glb',
    pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
  });
  const thigh = asset.transformNodes.find((node) => node.name === 'Bip001 L Thigh');
  for (const control of ['stunned', 'staggered']) {
    const match = new RaidMatch('hammer');
    const runner = match.combatants[0];
    for (const r of match.combatants) r.basic = 999;
    runner[control] = 15;
    const draw = matchMotion(match, new ModelMotion(asset.animationGroups, ['idle', 'run']));
    const position = { x: runner.x, z: runner.z };
    const { playback } = draw();
    assert.equal(playback.pose.clip, 'idle');
    assert.equal(playback.gait.clip, 'run');
    const first = thigh.rotationQuaternion.clone();
    match.step();
    assert.deepEqual({ x: runner.x, z: runner.z }, position);
    draw();
    assert.ok(Math.abs(first.dot(thigh.rotationQuaternion)) < 1 - 1e-6, control);
  }
});

test('Kali preserves the authored pelvis rotation through basic, Q and R while keeping world heading', async (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const url = new URL(
    '../../../public/assets/raid/characters/kali/models/kali-default.glb',
    import.meta.url,
  );
  const asset = await LoadAssetContainerAsync(new Uint8Array(readFileSync(url)), scene, {
    pluginExtension: '.glb',
    pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
  });
  const pelvis = asset.transformNodes.find((node) => node.name === 'Bip001 Pelvis');
  const names = ['run', 'idle', 'basic', 'pulse', 'fury'];
  for (const [skill, clip] of [
    ['basic', 'basic'],
    [0, 'pulse'],
    [3, 'fury'],
  ]) {
    const match = new RaidMatch('kali');
    const runner = match.combatants[0];
    for (const r of match.combatants) r.basic = 999;
    runner.z = RAID_FRONT_Z;
    if (skill === 'basic') {
      runner.basic = 0;
      match.step();
      assert.equal(match.actions.find((cue) => cue.slot === 0)?.skill, 'basic');
    } else {
      runner.rage = 100;
      assert.ok(match.cast(0, skill, skill === 3 ? { dx: 1, dz: 0 } : undefined));
    }
    const model = new ModelMotion(asset.animationGroups, names);
    const draw = matchMotion(match, model);
    const poses = [];
    for (let i = 0; i < 18; i++) {
      const { playback, yaw } = draw();
      assert.equal(playback.pose.clip, clip);
      assert.equal(playback.gait, undefined);
      assert.equal(playback.plantFeet, undefined);
      if (skill === 3) assert.ok(Math.abs(yaw - Math.PI / 2) < 1e-6);
      poses.push({ seconds: playback.pose.seconds, rotation: pelvis.rotationQuaternion.clone() });
      match.step();
    }
    assert.ok(poses.some(({ rotation }) => Math.abs(rotation.dot(poses[0].rotation)) < 0.95));
    for (const { seconds, rotation } of poses) {
      model.seek(clip, seconds / model.duration(clip), 0, false);
      assert.ok(Math.abs(rotation.dot(pelvis.rotationQuaternion)) > 1 - 1e-6, clip);
    }
  }
});

test('Longshot uses the authored jump pose on takeoff and a distinct pose on the airborne jump', async (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const url = new URL(
    '../../../public/assets/raid/characters/longshot/models/longshot-default.glb',
    import.meta.url,
  );
  const model = await LoadAssetContainerAsync(new Uint8Array(readFileSync(url)), scene, {
    pluginExtension: '.glb',
    pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
  });
  const motion = new ModelMotion(model.animationGroups, ['jump', 'airJump']);
  const practice = new HeroPractice('longshot');
  const { tickRate } = practice.match;
  const input = { move: { x: 0, z: 0 }, auto: false, shoot: false };
  const legs = model.transformNodes.filter((node) => /^Bip001 [LR] (Thigh|Calf)$/.test(node.name));
  assert.equal(legs.length, 4);

  const jumpTime = () => airJumpTime(motion, practice.combatant.air, tickRate, 0.5);
  practice.step({ ...input, jump: true });
  assert.equal(jumpTime(), undefined);
  for (let i = 0; i < 7; i++) practice.step({ ...input, jump: false });
  motion.once('jump', 8.5 / tickRate, 0.1);
  const takeoff = legs.map((leg) => leg.rotationQuaternion.clone());

  practice.step({ ...input, jump: true });
  assert.equal(jumpTime(), 1.5 / tickRate);
  for (let i = 0; i < 7; i++) practice.step({ ...input, jump: false });
  assert.equal(jumpTime(), 8.5 / tickRate);
  motion.once('airJump', jumpTime(), 0.1);
  assert.ok(legs.some((leg, i) => Math.abs(leg.rotationQuaternion.dot(takeoff[i])) < 0.999));

  for (let i = 0; i < 40; i++) practice.step({ ...input, jump: false });
  assert.equal(jumpTime(), undefined);
});

test('Hof jet fuel sits over the health bar and drains toward its left edge on screen', () => {
  const size = { width: 1.48, height: 0.22 };
  const bar = { x: 2, y: 2.6, z: 5 };
  // The raid camera looks down the road from behind and above, a little off to one side.
  const camera = raidCameraPose({ x: 0.5, z: 3 });
  const forward = ['x', 'y', 'z'].map((axis) => camera.look[axis] - camera.eye[axis]);
  const length = Math.hypot(...forward);
  const right = [forward[2], 0, -forward[0]].map((v) => v / Math.hypot(forward[0], forward[2]));
  const along = (point, axis) => point.x * axis[0] + point.y * axis[1] + point.z * axis[2];
  const gauge = (fuel) => fuelGaugeDraws(bar, size.width, size.height, fuel / JET_CAPACITY, camera);
  const [track, full] = gauge(JET_CAPACITY);
  assert.ok(gauge(JET_CAPACITY).every((draw) => draw.kind === 'sprite'));
  assert.equal(track.width, size.width);
  // The gauge is lifted along the screen's up, clear of the bar's top edge.
  const lift = Math.hypot(track.center.x - bar.x, track.center.y - bar.y, track.center.z - bar.z);
  assert.ok(Math.abs(lift - fuelGaugeLift(size.height)) < 1e-9);
  assert.ok(lift - track.height / 2 > size.height / 2);
  assert.ok(track.center.y > bar.y);
  assert.ok(Math.abs(along(track.center, right) - along(bar, right)) < 1e-9);
  const left = (fill) => along(fill.center, right) - fill.width / 2;
  const [, quarter] = gauge(JET_CAPACITY / 4);
  assert.ok(Math.abs(quarter.width - full.width / 4) < 1e-9);
  assert.ok(Math.abs(left(quarter) - left(full)) < 1e-9);
  assert.ok(left(full) > along(track.center, right) - track.width / 2);
  // The fill is nearer the camera than its track, so it is never hidden by it.
  const depth = (point) => along(point, forward) / length;
  assert.ok(depth(quarter.center) < depth(track.center));
  assert.equal(gauge(0).length, 1);
  assert.equal(gauge(JET_CAPACITY * 2)[1].width, full.width);
});

test('Wanderer boot tips stay bound to the foot and a slash can overlay continuing strides', async (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const url = new URL(
    '../../../public/assets/raid/characters/rildin/models/rildin-rugged.glb',
    import.meta.url,
  );
  const model = await LoadAssetContainerAsync(new Uint8Array(readFileSync(url)), scene, {
    pluginExtension: '.glb',
    pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
  });
  model.addAllToScene();
  const node = (name) => model.transformNodes.find((part) => part.name === 'Bip001 ' + name);
  const toes = ['L Toe0', 'R Toe0'].map(node);
  assert.ok(toes.every(Boolean));
  const bind = toes.map((toe) => ({
    offset: toe.position.clone(),
    rotation: toe.rotationQuaternion.clone(),
  }));
  const motion = new ModelMotion(model.animationGroups, ['idle', 'run', 'pulse', 'field']);
  for (const clip of ['run', 'pulse', 'field']) {
    for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
      motion.seek(clip, fraction, 0, false);
      toes.forEach((toe, i) => {
        assert.ok(toe.position.equalsWithEpsilon(bind[i].offset, 1e-6), clip);
        assert.ok(Math.abs(toe.rotationQuaternion.dot(bind[i].rotation)) > 1 - 1e-6, clip);
      });
    }
  }
  const weapon = node('Prop1');
  const shin = node('L Calf');
  motion.seek('pulse', 0.25, 0, false);
  const swing = weapon.rotationQuaternion.clone();
  const frame = { pose: { clip: 'pulse', seconds: motion.duration('pulse') * 0.25 }, stride: true };
  const gait = { clip: 'run', cycleSeconds: 0.8 };
  motion.play(selectMotionPlayback(frame, { ...gait, seconds: 0.18 }), 1 / 30);
  const stride = shin.rotationQuaternion.clone();
  motion.play(selectMotionPlayback(frame, { ...gait, seconds: 0.28 }), 1 / 30);
  assert.ok(Math.abs(weapon.rotationQuaternion.dot(swing)) > 1 - 1e-6);
  assert.ok(!shin.rotationQuaternion.equals(stride));
  const groundedAttackLeg = shin.rotationQuaternion.clone();
  motion.play(selectFreeMovementPlayback(frame), 1 / 30);
  assert.ok(!shin.rotationQuaternion.equals(groundedAttackLeg));
  const plantedLeg = shin.rotationQuaternion.clone();
  motion.seek('pulse', 0.25, 0, false);
  const fullBodyLeg = shin.rotationQuaternion.clone();
  assert.ok(!shin.rotationQuaternion.equals(plantedLeg));
  motion.play(selectMotionPlayback({ pose: frame.pose }, { ...gait, seconds: 0.38 }), 1 / 30);
  assert.ok(Math.abs(shin.rotationQuaternion.dot(fullBodyLeg)) > 1 - 1e-6);
});

test('a knock-up starts at the current jump or knock-up height and lands on its last tick', () => {
  const m = new RaidMatch(['theresa', 'theresa', 'longshot', 'hammer']);
  const target = m.combatants[2];
  for (const r of m.combatants) {
    r.basic = 9999;
    r.x = r.z = 0;
  }
  assert.ok(m.jump(target.slot));
  for (let i = 0; i < 6; i++) m.step();
  for (const caster of [0, 1]) {
    const heightAtHit = combatantHeight(target, 1);
    assert.ok(heightAtHit > 2);
    assert.ok(m.cast(caster, 2));
    m.step();
    // Thrown a jump's height above where it was hit, it falls the whole way under gravity.
    const { ticks } = combatAirMovementAt(RAID_HZ).launch(heightAtHit, combatJumpApexMetres);
    assert.equal(target.launchDuration, ticks);
    assert.equal(combatantHeight(target), heightAtHit);
    assert.ok(combatantHeight(target, 0.5) > heightAtHit);
    m.step();
  }
  while (target.jumping > 1) m.step();
  // Gravity brings it down somewhere inside the last tick.
  assert.ok(combatantHeight(target) > 0);
  assert.equal(combatantHeight(target, 1), 0);
  m.step();
  assert.equal(target.launchDuration, 0);
  assert.equal(combatantHeight(target), 0);
});

test('a thrown hammer interrupts airborne Rolling Shot and lets the archer fall from impact', () => {
  const m = new RaidMatch(['hammer', 'theresa', 'longshot', 'hammer']);
  const archer = m.combatants[2];
  for (const r of m.combatants) {
    r.basic = 9999;
    r.x = 0;
  }
  m.combatants[0].rage = 100;
  assert.ok(m.cast(0, 3, archer.slot));
  const release = m.actions.at(-1).releaseTick;
  while (m.tick < release - 5) m.step();
  assert.ok(m.cast(archer.slot, 2));
  let impactHeight;
  while (!archer.stunned && m.tick < release + 20) {
    impactHeight = combatantHeight(archer, 1);
    m.step();
  }
  assert.ok(impactHeight > 0);
  assert.ok(archer.stunned > 0);
  assert.equal(archer.dash, null);
  assert.equal(combatantHeight(archer), impactHeight);
  let y = impactHeight;
  for (let i = 0; i < 20 && archer.jumping; i++) {
    const predicted = combatantHeight(archer, 1);
    assert.ok(predicted < y);
    m.step();
    y = combatantHeight(archer);
    assert.equal(y, predicted);
  }
  assert.equal(y, 0);
  assert.equal(archer.air, null);
});

test('a knocked-out runner stays on the same paving while the chase camera continues with the wagon', () => {
  const match = new RaidMatch(['rend', 'rime', 'longshot', 'abyss']);
  const [attacker, , victim] = match.combatants;
  for (const runner of match.combatants) runner.basic = 9999;
  victim.hp = 1;
  victim.deaths = 1;
  assert.equal(raidCorpsePose(victim), null);
  assert.ok(match.canTarget(attacker.slot, victim.slot));
  assert.ok(match.cast(attacker.slot, 1, victim.slot));
  match.step();
  const atDeath = { x: victim.x, z: victim.z };
  const wait = raidRespawnTicks(2);
  assert.equal(victim.respawn, wait);
  const camera = raidCameraPose(atDeath);
  let elapsed = 0;
  for (const age of [0, 4 * RAID_HZ, wait - 1]) {
    for (; elapsed < age; elapsed++) match.step();
    for (const subtick of [0, 0.5]) {
      const chasePosition = raidRunnerPositionAfter(victim, subtick);
      assert.deepEqual(raidCameraPose(chasePosition), camera);
      assert.deepEqual(raidCorpsePose(victim, subtick), {
        ...raidGroundPointAfter(atDeath, age + subtick),
        seconds: (age + subtick) / RAID_HZ,
      });
    }
    assert.equal(match.canTarget(attacker.slot, victim.slot), false);
  }
  match.step();
  assert.equal(victim.respawn, 0);
  assert.equal(raidCorpsePose(victim, 0.5), null);
  assert.notDeepEqual(raidRunnerPositionAfter(victim, 0), atDeath);
});

test('starting-line models loop their own idle or hold their first pose until the race starts', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const node = new TransformNode('wing', scene);
  function take(name, start) {
    const group = new AnimationGroup(name, scene);
    const animation = new Animation(name, 'position', 30, Animation.ANIMATIONTYPE_VECTOR3);
    animation.setKeys([
      { frame: 0, value: new Vector3(start, 0, 0) },
      { frame: 60, value: new Vector3(start + 12, 0, 0) },
    ]);
    group.addTargetedAnimation(animation, node);
    return group;
  }
  const idle = take('idle', 1);
  const run = take('run', 10);
  const runner = new ModelMotion([idle, run], ['idle', 'run']);
  runner.gait('run', 1, 1);
  runner.idle(0);
  assert.equal(node.position.x, 1);
  runner.idle(2.5);
  assert.equal(node.position.x, 4);

  const bird = new ModelMotion([run], ['run']);
  bird.gait('run', 1, 1);
  for (const seconds of [0, 0.5, 2.9]) {
    bird.idle(seconds);
    assert.equal(node.position.x, 10);
  }
  bird.gait('run', 0.5, 1);
  assert.equal(node.position.x, 13);
});

test('a take samples its authored time and clamps at its last key', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine),
    node = new TransformNode('hand', scene);
  const group = new AnimationGroup('basic', scene);
  const animation = new Animation('move', 'position', 30, Animation.ANIMATIONTYPE_VECTOR3);
  animation.setKeys([
    { frame: 10, value: Vector3.Zero() },
    { frame: 70, value: new Vector3(12, 0, 0) },
  ]);
  group.addTargetedAnimation(animation, node);
  const motion = new ModelMotion([group], ['basic']);
  assert.equal(motion.duration('basic'), 2);
  motion.once('basic', 0.5, 1);
  assert.equal(node.position.x, 3);
  motion.once('basic', 3, 1);
  assert.equal(node.position.x, 12);
  group.name = 'fall';
  for (const clipName of ['fall', 'death']) {
    const death = new ModelMotion([group], [clipName]);
    assert.equal(death.duration('death'), 2);
    death.once('death', 0.5, 1);
    assert.equal(node.position.x, 3);
  }
  group.name = 'death';
  assert.equal(new ModelMotion([group], ['death']).duration('death'), 2);
  // Some archive models retain a single source take without designated gait names.
  group.name = 'Animation';
  const archive = new ModelMotion([group], ['Animation'], 'Animation');
  assert.equal(archive.duration('run'), 2);
  archive.loop('walk', 2.5, 1);
  assert.equal(node.position.x, 3);
  archive.gait('run', 0.35, 1, 0.7);
  assert.equal(node.position.x, 6);
  // Apply braking halfway through the stride, then continue at the source clip's speed.
  archive.gait('walk', 0.35, 1);
  assert.equal(node.position.x, 6);
  archive.gait('walk', 0.85, 1);
  assert.equal(node.position.x, 9);
});

test('holding WALK slows repeated locomotion keys and releasing it keeps the current foot phase', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const foot = new TransformNode('foot', scene);
  function take(name) {
    const group = new AnimationGroup(name, scene);
    const animation = new Animation(name, 'position', 30, Animation.ANIMATIONTYPE_VECTOR3);
    animation.setKeys([
      { frame: 0, value: Vector3.Zero() },
      { frame: 30, value: new Vector3(100, 0, 0) },
    ]);
    group.addTargetedAnimation(animation, foot);
    return group;
  }
  const motion = new ModelMotion([take('run'), take('walk')], ['run', 'walk']);
  const runCycle = motion.duration('run');
  function sample(name, seconds, brake) {
    motion.gait(name, seconds, 0.1, raidGaitCycle(runCycle, motion.duration(name), brake, 0));
    return foot.position.x;
  }

  assert.equal(sample('run', 0.25, 0), 25);
  assert.equal(sample('walk', 0.25, 1), 25);
  const walked = 25 * (1.8 / 8.8);
  assert.ok(Math.abs(sample('walk', 0.5, 1) - (25 + walked)) < 1e-9);
  assert.ok(Math.abs(sample('run', 0.5, 0.25) - (25 + walked)) < 1e-9);
  assert.ok(Math.abs(sample('run', 0.75, 0) - (50 + walked)) < 1e-9);
  assert.equal(raidGaitCycle(1, 2, 0.5, 0), 2);
  const diagonal = Math.hypot(8.8, 4.8) / Math.hypot(1.8, 4.8);
  assert.ok(Math.abs(raidGaitCycle(1, 1, 1, 1) - diagonal) < 1e-9);
});

test('attack speed modifies only the affected take and a cancelled charge stops between frames', () => {
  const player = new CombatActionPlayback();
  const resolve = (cue) => ({ clip: String(cue.skill), duration: 1, start: cue.tick });
  const buffed = { id: 1, slot: 0, tick: 0, skill: 'basic', basicSpeed: 2 };
  assert.equal(player.update([buffed], 0, 0, RAID_HZ, resolve).end, 15);
  const normal = { id: 2, slot: 0, tick: 15, skill: 'basic' };
  assert.equal(player.update([normal], 0, 15, RAID_HZ, resolve).end, 45);
  const charge = { id: 3, slot: 0, tick: 22, skill: 3 };
  assert.equal(player.update([charge], 0, 23, RAID_HZ, resolve).cue, charge);
  charge.cancelledAt = 26;
  assert.equal(player.update([], 0, 28, RAID_HZ, resolve), undefined);
});

test('a take survives action-history expiry and a new cast can interrupt recovery', () => {
  const player = new CombatActionPlayback();
  const resolve = (cue) => ({ clip: String(cue.skill), duration: 2, start: cue.tick });
  const cast = { id: 1, slot: 0, tick: 0, skill: 2 };
  assert.equal(player.update([cast], 0, 5, RAID_HZ, resolve).cue.id, 1);
  assert.equal(player.update([], 0, 40, RAID_HZ, resolve).cue.id, 1);
  assert.equal(player.update([], 0, 45, RAID_HZ, resolve).cue.id, 1);
  assert.equal(player.update([], 0, 60, RAID_HZ, resolve), undefined);
  const next = { id: 4, tick: 61, skill: 0, slot: 0 },
    cancel = { id: 5, tick: 64, skill: 1, slot: 0 };
  assert.equal(player.update([next, cancel], 0, 61, RAID_HZ, resolve).cue.id, 4);
  assert.equal(player.update([next, cancel], 0, 64, RAID_HZ, resolve).cue.id, 5);
  assert.equal(player.update([next, cancel], 0, 125, RAID_HZ, resolve), undefined);
  assert.equal(player.update([cast], 0, 0, RAID_HZ, resolve).cue.id, 1);
});

test('an accepted basic takes over a skill pose and reaches its contact frame with the damage clock', () => {
  const player = new CombatActionPlayback();
  const resolve = (cue) => ({ clip: String(cue.skill), duration: 1, start: cue.tick });
  const cast = { id: 1, slot: 0, tick: 0, skill: 2 };
  const basic = {
    id: 2,
    slot: 0,
    tick: 5,
    skill: 'basic',
    releaseTick: 7,
    basicContactSeconds: 0.2,
  };
  const take = player.update([cast, basic], 0, 6, RAID_HZ, resolve);
  assert.equal(take.cue, basic);
  assert.equal(combatTakeSeconds(take, 6, RAID_HZ), 0.1);
  assert.equal(combatTakeSeconds(take, 7, RAID_HZ), 0.2);
  assert.ok(Math.abs(combatTakeSeconds(take, 10, RAID_HZ) - 0.3) < 1e-9);
});

test('a priority skill yields to a recast, cancellation or manual attack even across skipped frames', () => {
  const player = new CombatActionPlayback();
  const resolve = (cue) => ({
    start: cue.tick,
    clip: String(cue.skill),
    duration: 1,
    finishBeforeAutoBasic: cue.skill !== 'basic',
  });
  const slash = { id: 1, tick: 0, slot: 0, skill: 0 };
  const auto = { id: 2, tick: 1, slot: 0, skill: 'basic', trackedTarget: 0 };
  const recast = { ...slash, id: 3, tick: 8, comboStep: 2 };
  const secondAuto = { ...auto, id: 4, tick: 9 };
  const history = [slash, auto, recast, secondAuto];
  const at = (tick) => player.update(history, 0, tick, RAID_HZ, resolve)?.cue;
  assert.equal(at(5), slash);
  assert.equal(at(13), recast);
  recast.cancelledAt = 14;
  assert.equal(at(14), secondAuto);
  assert.equal(at(40), undefined);
  assert.equal(at(2), slash);
  const manual = { ...auto, id: 5, tick: 4, trackedTarget: undefined, facing: 1 };
  assert.equal(player.update([manual], 0, 4, RAID_HZ, resolve)?.cue, manual);
});

test('a missing skill take and a finished dash-only skill allow the next raid basic to play', () => {
  for (const [hero, skill, available] of [
    ['hammer', 0, ['run', 'basic']],
    ['longshot', 2, ['run', 'basic', 'field']],
  ]) {
    const [runner] = new RaidMatch(hero).combatants;
    const motion = new CombatMotion(hero);
    const clips = { has: (name) => available.includes(name), duration: () => 1 };
    const cues = [
      { id: 1, tick: 0, slot: 0, skill },
      { id: 2, tick: 1, slot: 0, skill: 'basic', trackedTarget: 2 },
    ];
    const frame = motion.resolve(clips, runner, cues, {
      tick: 1,
      subtick: 0,
      preferSkillPose: true,
    });
    assert.equal(frame.cue, cues[1], hero);
    assert.equal(frame.pose?.clip, 'basic', hero);
  }
});

test('basic attacks leave the end of their take free for locomotion during attack recovery', () => {
  const player = new CombatActionPlayback();
  const resolve = (cue) => ({ clip: 'basic', duration: 1, start: cue.tick });
  const first = { id: 1, slot: 0, tick: 0, skill: 'basic' };
  const next = { ...first, id: 2, tick: 34 };
  assert.equal(player.update([first, next], 0, 29, RAID_HZ, resolve).cue, first);
  assert.equal(player.update([first, next], 0, 30, RAID_HZ, resolve), undefined);
  assert.equal(player.update([first, next], 0, 33.9, RAID_HZ, resolve), undefined);
  assert.equal(player.update([first, next], 0, 34, RAID_HZ, resolve).start, 34);
});

test('an early follow-up starts on the actual strike and is never replayed after the last take', () => {
  const player = new CombatActionPlayback();
  const resolve = (cue) => ({ clip: 'basic', duration: 1, start: cue.tick });
  const basics = [0, 8, 16].map((tick, id) => ({ id: id + 1, slot: 0, tick, skill: 'basic' }));
  assert.equal(player.update(basics, 0, 20, RAID_HZ, resolve).start, 16);
  assert.equal(player.update([], 0, 30, RAID_HZ, resolve).start, 16);
  assert.equal(player.update([], 0, 46, RAID_HZ, resolve), undefined);
});

const stationary = { move: { x: 0, z: 0 }, auto: false, shoot: false };

test('basics and targeted skills face their moving target through the authored take', () => {
  for (const input of [{ auto: true }, { skill: 'r', skillTarget: 2 }]) {
    const practice = new HeroPractice('longshot');
    const { match, combatant: runner } = practice;
    practice.step({ ...stationary, ...input });
    const cue = practice.action;
    assert.equal(cue.trackedTarget, input.skillTarget ?? 1);
    const motion = new CombatMotion(practice.hero);
    const clips = { has: () => true, duration: () => 2 };
    const aim = (tick) => {
      const frame = motion.resolve(clips, runner, match.actions, { tick, subtick: 0 });
      return combatPoseFacing(
        runner,
        frame,
        runner,
        (target) => match.actionTargetPoint(runner.slot, target),
        cue,
      );
    };
    const target = match.combatants[cue.trackedTarget];
    target.x = runner.x + 1;
    target.z = runner.z;
    assert.equal(aim(cue.tick), Math.PI / 2);
    target.x = runner.x;
    target.z = runner.z - 1;
    assert.equal(aim(cue.releaseTick + 1), Math.PI);
    assert.equal(aim(cue.tick + 3 * RAID_HZ), undefined);
  }
});

test('the last combat heading persists until a new direction is pressed', () => {
  const practice = new HeroPractice('longshot');
  const heading = new CombatHeading();
  const runner = { ...practice.combatant, yaw: -Math.PI / 2, steeringStrength: 1 };
  const face = (tick, actionFacing) => heading.update(runner, tick, runner.yaw, actionFacing);
  assert.equal(face(0), -Math.PI / 2);
  assert.equal(face(1, 0), 0);
  assert.equal(face(2, Math.PI / 2), Math.PI / 2);
  assert.equal(face(3), Math.PI / 2);
  runner.steeringStrength = 0;
  assert.equal(face(4), Math.PI / 2);
  runner.steeringStrength = 1;
  assert.equal(face(5), -Math.PI / 2);
  assert.equal(face(6, Math.PI), Math.PI);
  runner.yaw = 0;
  assert.equal(face(7), 0);
});

test('ordinary grounded attacks can layer strides while jumps, dashes and spins use full poses', () => {
  const practice = new HeroPractice('hammer');
  const motion = new CombatMotion(practice.hero);
  const clips = { has: () => true, duration: () => 1 };
  const basic = {
    id: 1,
    slot: 0,
    tick: 0,
    skill: 'basic',
    releaseTick: 7,
    basicContactSeconds: 0.2,
  };
  const resolve = (runner, cue = basic) =>
    motion.resolve(clips, runner, [cue], { tick: 3, subtick: 0 });
  const runner = practice.combatant;
  const grounded = resolve(runner);
  assert.equal(grounded.stride, true);
  assert.equal(grounded.pose.clip, 'basic');
  const airborne = resolve({ ...runner, jumping: 10 });
  assert.equal(airborne.pose.clip, 'jump');
  assert.equal(airborne.stride, undefined);
  assert.equal(resolve(runner).pose, undefined);
  assert.equal(
    resolve(runner, { id: 2, slot: 0, tick: 2, skill: 0, phase: 'ground' }).stride,
    true,
  );
  for (const phase of ['dash', 'spin']) {
    assert.equal(
      resolve(runner, { id: phase === 'dash' ? 3 : 4, slot: 0, tick: 2, skill: 0, phase }).stride,
      undefined,
    );
  }
});

function practiceMotion(practice, durations) {
  const motion = new CombatMotion(practice.hero);
  const clips = { has: (name) => name in durations, duration: (name) => durations[name] ?? 0 };
  return () =>
    motion.resolve(clips, practice.combatant, practice.match.actions, {
      tick: practice.tick,
      subtick: 0,
    }).pose;
}

test('Rildin shows his shortened follow-up, hits on its contact frame, then recovers for a normal basic', () => {
  const practice = new HeroPractice('rildin');
  const { match, combatant: runner } = practice;
  const pose = practiceMotion(practice, { basic: 1, bolt: 1.1 });
  const target = match.combatants[1];
  const startingHp = target.hp;
  assert.ok(match.cast(0, 1));
  assert.equal(pose().clip, 'bolt');
  practice.step({ ...stationary, auto: true });
  const quick = practice.action;
  assert.equal(quick.skill, 'basic');
  assert.equal(quick.releaseTick - quick.tick, 2);
  assert.deepEqual(pose(), { clip: 'basic', seconds: 0 });
  const interval = runner.basic;
  practice.step({ ...stationary, auto: true });
  assert.ok(pose().seconds > 0);
  assert.equal(target.hp, startingHp);
  practice.step({ ...stationary, auto: true });
  // On the tick the blow lands the clip shows its own strike, measured in the model.
  assert.equal(pose().seconds, clipStrikeSeconds('rildin', 'basic', 'basic'));
  assert.ok(target.hp < startingHp);
  while (match.tick < quick.tick + interval - 1) practice.step({ ...stationary, auto: true });
  assert.equal(practice.action, undefined);
  practice.step({ ...stationary, auto: true });
  const normal = practice.action;
  assert.equal(normal.tick, quick.tick + interval);
  assert.equal(normal.releaseTick - normal.tick, 6);
});

test('Hammer E and Kaiken R animate through their last active spin tick', () => {
  for (const [hero, skill, clip, seconds, duration] of [
    ['hammer', 'e', 'field', 70 / RAID_HZ, 60],
    ['kaiken', 'r', 'fury', 0.8, 75],
  ]) {
    const practice = new HeroPractice(hero);
    const pose = practiceMotion(practice, { [clip]: seconds });
    practice.step({ ...stationary, skill });
    for (let tick = 1; tick < duration; tick++) {
      const elapsed = hero === 'hammer' ? (tick / duration) * seconds : tick / RAID_HZ;
      assert.deepEqual(pose(), { clip, seconds: elapsed, loop: true }, hero);
      practice.step(stationary);
    }
    assert.equal(pose(), undefined, hero);
  }
});

test('cancelled spins stop immediately and ordinary casts use their equipped clip length', () => {
  const hammer = new HeroPractice('hammer');
  const spin = practiceMotion(hammer, { field: 70 / RAID_HZ });
  hammer.step({ ...stationary, skill: 'e' });
  assert.equal(spin().loop, true);
  for (let i = 0; i < 19; i++) hammer.step(stationary);
  hammer.step({ ...stationary, skill: 'e' });
  assert.equal(spin(), undefined);

  const flare = new HeroPractice('flare');
  const fire = practiceMotion(flare, { pulse: 34 / RAID_HZ });
  flare.step({ ...stationary, skill: 'q', target: { x: 1, z: 2 } });
  // The fireball leaves on the clip's own release frame, so the clip runs at its own pace.
  for (let tick = 1; tick < 34; tick++) {
    const { clip, seconds } = fire();
    assert.equal(clip, 'pulse');
    assert.ok(Math.abs(seconds - tick / RAID_HZ) < 1e-9, `${seconds} at tick ${tick}`);
    flare.step(stationary);
  }
  assert.equal(fire(), undefined);
});
