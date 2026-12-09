// Compare each hero's attack animations with when its attacks land in the match.
//
//   node --experimental-strip-types --import ./tests/load-raid-heroes.mjs tools/assets/characters/attack-timing-audit.mjs [hero…]
//
// For every attack clip the model carries it finds the swing: the moment the weapon (the
// `Bip001 Prop1` bone, or the right hand without one) moves fastest. For the match it casts each
// attack at a training dummy and reads when the action releases and when damage first lands.
// It prints both, the gap between them, and how much of each clip the match lets play before the
// hero may act again.
import console from 'node:console';
import { existsSync, readFileSync } from 'node:fs';
import process from 'node:process';
import {
  LoadAssetContainerAsync,
  NullEngine,
  Scene,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import { createPoseSampler } from '@run-and-raid/engine-driver-babylon/pose.ts';
import { loadHeroes } from '../../../src/game/heroes/hero-catalog.ts';
import { ORIGINAL_HERO_IDS } from '../../../src/game/heroes/hero-id.ts';
import { HeroPractice } from '../../../src/game/survivors/hero-practice.ts';
import { heroMotionProfile } from '../../../src/content/combat/hero-motion.ts';

const heroes = process.argv.slice(2).length ? process.argv.slice(2) : ORIGINAL_HERO_IDS;
const keys = ['q', 'w', 'e', 'r'];
const castClips = ['pulse', 'bolt', 'field', 'fury'];
const step = 1 / 60;

/** Each clip's length and the time its weapon moves fastest. */
async function measureClips(engine, hero) {
  const url = `public/assets/raid/characters/${hero}/models/${hero}-default.glb`;
  if (!existsSync(url)) return undefined;
  const scene = new Scene(engine);
  const asset = await LoadAssetContainerAsync(new Uint8Array(readFileSync(url)), scene, {
    pluginExtension: '.glb',
    pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
  });
  const node = (name) => asset.transformNodes.find((each) => each.name === name);
  // A body with no bones lunges and turns as a whole: follow a point a metre ahead of it.
  const body = node('Battle motion');
  const ahead = body && new TransformNode('strike probe', scene);
  if (ahead) {
    ahead.parent = body;
    ahead.position.set(0, 1, 1);
  }
  const weapon = node('Bip001 Prop1') ?? node('Bip001 R Hand') ?? ahead;
  const sampler = createPoseSampler(asset.animationGroups, {});
  const clips = new Map();
  for (const { name, seconds } of sampler.clips) {
    let last,
      peak = 0,
      at = 0;
    for (let time = 0; time <= seconds + 1e-9; time += step) {
      sampler.pose([{ clip: name, seconds: time, loop: false, weight: 1 }]);
      for (const each of asset.transformNodes) each.computeWorldMatrix(true);
      weapon.computeWorldMatrix(true);
      const point = weapon.getAbsolutePosition().clone();
      if (last) {
        const speed = Vector3.Distance(point, last) / step;
        if (speed > peak) [peak, at] = [speed, time - step / 2];
      }
      last = point;
    }
    clips.set(name, { seconds, swing: at, speed: peak });
  }
  scene.dispose();
  return clips;
}

const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };
const dummy = { x: 0, z: 2.25 };

/** When an attack releases and first deals damage, and when the hero may act again. */
function measureMatch(hero, order) {
  const practice = new HeroPractice(hero, 'practice', 1);
  const { match } = practice;
  match.combatants[0].rage = 100;
  const start = match.tick;
  practice.step({ ...idle, ...order });
  const action = match.actions.find((cue) => cue.slot === 0 && cue.tick >= start);
  let hit;
  for (let i = 0; i < 90 && hit === undefined; i++) {
    const damage = match.healthChanges.find(
      (change) => change.from === 0 && change.amount < 0 && change.tick > start,
    );
    if (damage) hit = damage.tick;
    practice.step({ ...idle, auto: order.auto ?? false });
  }
  const rate = match.tickRate;
  return {
    clip: action?.skill,
    release:
      action?.releaseTick === undefined ? undefined : (action.releaseTick - action.tick) / rate,
    hit: hit === undefined || !action ? undefined : (hit - action.tick) / rate,
    cooldown: order.auto ? match.combatants[0].stats.cooldown / rate : undefined,
  };
}

const fmt = (value) => (value === undefined ? '  -  ' : value.toFixed(2).padStart(5));
const engine = new NullEngine();
await loadHeroes([...heroes, 'rend']);
console.log('hero      attack  clip      clip_s swing  release hit    gap   shown');
for (const hero of heroes) {
  const clips = await measureClips(engine, hero);
  if (!clips) {
    console.log(`${hero.padEnd(9)} (no model)`);
    continue;
  }
  const profile = heroMotionProfile(hero);
  const rows = [['basic', 'basic', { auto: true }]];
  for (const [index, key] of keys.entries()) {
    const clip = (profile.castClips ?? castClips)[index];
    rows.push([key, clip, { skill: key, target: dummy, skillTarget: 1 }]);
  }
  for (const [label, clip, order] of rows) {
    const authored = clips.get(clip);
    const sim = measureMatch(hero, order);
    const landed = sim.release ?? sim.hit;
    const gap = authored && landed !== undefined ? landed - authored.swing : undefined;
    // How much of the clip plays before the hero swings again (basic) or the clip ends.
    const shown =
      authored && sim.cooldown !== undefined ? Math.min(1, sim.cooldown / authored.seconds) : 1;
    console.log(
      `${hero.padEnd(9)} ${label.padEnd(7)} ${clip.padEnd(9)} ${fmt(authored?.seconds)}  ${fmt(authored?.swing)}  ${fmt(sim.release)}  ${fmt(sim.hit)}  ${fmt(gap)}  ${(shown * 100).toFixed(0).padStart(4)}%`,
    );
  }
}
engine.dispose();
