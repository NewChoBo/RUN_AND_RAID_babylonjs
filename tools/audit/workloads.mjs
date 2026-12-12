// Headless workloads for the audit: simulation ticks and frame building, with the time, the
// allocation and the wire size of each. Every scenario is fixed (heroes, seeds, recordings), so
// two runs of one version give the same counts and bytes; only times change with the machine.
import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { Session } from 'node:inspector/promises';
import { performance } from 'node:perf_hooks';
import { setTimeout } from 'node:timers/promises';
import { URL } from 'node:url';
import { encodeFrame } from '@run-and-raid/engine-core/runtime/wire-codec.ts';
import { HERO_IDS } from '#game/heroes/hero-id.ts';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import { RaidMatch } from '#game/raid/raid-match.ts';
import { createRaidReplayPlayer } from '#game/raid/replay/raid-replay-player.ts';
import { RaidSimulation } from '#game/raid/session/raid-simulation.ts';
import { survivalRunField } from '#game/survivors/survival-practice.ts';
import { createArenaScene } from '#presentation/combat/arena-scene.ts';
import { createPracticeScene } from '#presentation/field/practice-scene.ts';
import { createRaidPresentation } from '#presentation/raid/raid-presentation.ts';
import { createRaidScene } from '#presentation/raid/raid-scene.ts';
import { replayRoom } from '../arena/replay-room.mjs';
import { runBotInput } from '../survivors/run-bot.mjs';

const readJson = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url)));
const raidReplay = readJson('tests/fixtures/raid/hammer-current.replay.json');
const arenaRecord = readJson('tests/fixtures/arena-5v5.json');
const raidHeroes = [
  'hammer',
  'hof',
  'longshot',
  'jade',
  'flare',
  'kaiken',
  'rildin',
  'froze',
  'alice',
  'swift',
];

/** Mean, p99 and max of a list of numbers. */
function spread(values) {
  const sorted = Float64Array.from(values).sort();
  const sum = sorted.reduce((total, value) => total + value, 0);
  const at = (share) => sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * share) - 1)];
  return { mean: sum / sorted.length, p99: at(0.99), max: sorted[sorted.length - 1] };
}

/** Bytes allocated while `run` runs, from V8's sampling heap profiler, as measure-match counts. */
async function allocated(run) {
  const session = new Session();
  session.connect();
  await session.post('HeapProfiler.enable');
  await session.post('HeapProfiler.collectGarbage');
  await session.post('HeapProfiler.startSampling', {
    samplingInterval: 4096,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  });
  run();
  const { profile } = await session.post('HeapProfiler.stopSampling');
  session.disconnect();
  const size = (node) => node.selfSize + node.children.reduce((sum, child) => sum + size(child), 0);
  return size(profile.head);
}

const simulations = {
  /** Four seats replaying a recorded raid. */
  async 'raid-replay-4'() {
    const player = await createRaidReplayPlayer(raidReplay.tape);
    return { ticks: raidReplay.tape.durationTicks, step: () => player.step(), done: () => false };
  },
  /** Ten heroes, all bots, to the result. */
  'raid-bots-10'() {
    const match = new RaidMatch(raidHeroes);
    const simulation = new RaidSimulation(match, new Set());
    return { ticks: 9000, step: () => simulation.step(), done: () => Boolean(match.result) };
  },
  /** A recorded five against five deathmatch. */
  async 'arena-5v5'() {
    const room = await replayRoom(arenaRecord);
    return { ticks: arenaRecord.durationTicks, step: () => room.step(), done: () => false };
  },
  /** A survivors run of the hammer on seed 1 with the kite bot, to its end. */
  'survival-run'() {
    const game = survivalRunField('hammer', 1);
    return {
      ticks: 20 * 60 * 30,
      step: () => game.step(runBotInput(game)),
      done: () => Boolean(game.run.outcome),
    };
  },
};

/** Tick times of a fresh run after a warm-up, and the bytes a third run allocates per tick. */
async function measureSimulation(name) {
  const warm = await simulations[name]();
  for (let tick = 0; tick < Math.min(warm.ticks, 3000) && !warm.done(); tick++) warm.step();
  const timed = await simulations[name]();
  const times = [];
  for (let tick = 0; tick < timed.ticks && !timed.done(); tick++) {
    const start = performance.now();
    timed.step();
    times.push(performance.now() - start);
  }
  const counted = await simulations[name]();
  let ticks = 0;
  const bytes = await allocated(() => {
    for (; ticks < counted.ticks && !counted.done(); ticks++) counted.step();
  });
  return { ticks, tickMs: spread(times), allocPerTick: bytes / ticks };
}

// Frame scenes resolve every model at once with the same clips, as a recording host does.
const clipNames = ['idle', 'run', 'walk', 'jump', 'fall', 'death', 'basic', 'pulse', 'bolt'];
const clips = clipNames.map((name) => ({ name, seconds: 1 }));
const box = { foot: 0, head: 2, halfWidth: 0.6, halfDepth: 0.5 };
const anyModel = { clips, box };
const report = {
  models: new Proxy({}, { get: (_, key) => (typeof key === 'string' ? anyModel : undefined) }),
};

const frameScenes = {
  /** The survivors run above from tick 5,400, deep in a crowded round. */
  survival() {
    const game = survivalRunField('hammer', 1);
    for (let tick = 0; tick < 5400 && !game.run.outcome; tick++) game.step(runBotInput(game));
    const scene = createPracticeScene(game, report, null, undefined, (name) => name);
    let last = { ...game.position };
    let seconds = 0;
    return {
      tick: () => game.step(runBotInput(game)),
      frame(subtick) {
        seconds += 1 / 60;
        const position = game.position;
        const delta = { x: position.x - last.x, z: position.z - last.z };
        last = { ...position };
        return scene({ position, delta, height: 0, seconds, dt: 1 / 60, subtick }).frame;
      },
    };
  },
  /** The ten bot raid above from tick 3,000. */
  async raid() {
    const match = new RaidMatch(raidHeroes);
    const simulation = new RaidSimulation(match, new Set());
    for (let tick = 0; tick < 3000 && !match.result; tick++) simulation.step();
    const scene = createRaidScene({
      model: (hero, outfit) => ({ url: `${hero}-${outfit ?? 'default'}.glb`, authored: true }),
      prepare: async (models) => ({
        models: Object.fromEntries(models.map(({ id }) => [id, anyModel])),
      }),
      statusName: (name) => name,
    });
    let built;
    const presentation = createRaidPresentation(
      (next) => (built = next),
      () => false,
    );
    // Let the models load, so runners are posed nodes as in play.
    presentation.render(match, 1 / 60, 0, 0, []);
    scene.frame(built, null);
    await setTimeout(10);
    return {
      tick: () => simulation.step(),
      frame(subtick) {
        presentation.render(match, 1 / 60, subtick, 0, []);
        return scene.frame(built, null).frame;
      },
    };
  },
  /** The recorded deathmatch above from tick 200, seen by seat 1. */
  async arena() {
    const room = await replayRoom(arenaRecord);
    for (let tick = 0; tick < 200; tick++) room.step();
    const { game } = room;
    const look = (position, height) => ({
      eye: { x: position.x, y: height + 3, z: position.z - 6 },
      look: { x: position.x, y: height, z: position.z },
    });
    const scene = createArenaScene(game, 1, report, () => ({ camera: look }));
    let seconds = 0;
    return {
      tick: () => room.step(),
      frame(subtick) {
        seconds += 1 / 60;
        const me = game.players[1];
        const input = { position: me.position, delta: { x: 0, z: 0 }, height: me.height };
        return scene({ ...input, seconds, dt: 1 / 60, subtick }, false);
      },
    };
  },
};

/**
 * Build times and wire bytes of 1,200 frames at 60 fps (two per tick) after a warm-up, and the
 * bytes 600 more frames allocate each, with the ticks left out of the count.
 */
async function measureFrames(name) {
  const warm = await frameScenes[name]();
  for (let index = 0; index < 240; index++) {
    if (index % 2 === 0) warm.tick();
    warm.frame((index % 2) / 2);
  }
  const timed = await frameScenes[name]();
  const times = [];
  const bytes = [];
  for (let index = 0; index < 1200; index++) {
    if (index % 2 === 0) timed.tick();
    const start = performance.now();
    const frame = timed.frame((index % 2) / 2);
    times.push(performance.now() - start);
    bytes.push(Buffer.byteLength(JSON.stringify(encodeFrame(frame))));
  }
  const counted = await frameScenes[name]();
  for (let index = 0; index < 60; index++) counted.frame(0);
  const frames = 600;
  const allocation = await allocated(() => {
    for (let index = 0; index < frames; index++) counted.frame((index % 2) / 2);
  });
  return { buildMs: spread(times), wireBytes: spread(bytes), allocPerFrame: allocation / frames };
}

/** Every simulation and frame scenario, in a fixed order. */
export async function measureWorkloads(log = () => {}) {
  globalThis.__MODEL_VERSIONS__ ??= {};
  await loadHeroes(HERO_IDS);
  const result = { simulation: {}, frames: {} };
  for (const name of Object.keys(simulations)) {
    log(`simulation ${name}`);
    result.simulation[name] = await measureSimulation(name);
  }
  for (const name of Object.keys(frameScenes)) {
    log(`frames ${name}`);
    result.frames[name] = await measureFrames(name);
  }
  return result;
}
