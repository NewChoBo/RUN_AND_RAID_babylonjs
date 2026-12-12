// Browser workloads for measure-match.mjs. Timing and profiling stay outside the game loop.
import raidFile from '../../tests/fixtures/raid/hammer-current.replay.json';
import arenaFile from '../../tests/fixtures/arena-5v5.json';
import { replayRoom } from '../arena/replay-room.mjs';
import { createRaidReplayPlayer } from '#game/raid/replay/raid-replay-player.ts';
import { encodeFrame } from '@run-and-raid/engine-core/runtime/wire-codec.ts';
import { profileStage } from './profile-stage.js';
import {
  stageViewOptions,
  stageRenderOptions,
} from '../../src/platform/browser/rendering/stage-options.ts';

export async function openMatch(mode) {
  if (mode === 'raid') {
    const player = await createRaidReplayPlayer(raidFile.tape);
    return {
      match: player.match,
      duration: raidFile.tape.durationTicks,
      seats: raidFile.tape.heroes.length,
      step: () => player.step(),
      // The replay player checks both scores and the winner on its last step.
      verify() {
        if (player.match.tick !== raidFile.tape.durationTicks) throw new Error('Incomplete raid');
      },
    };
  }
  const { game, step, verify } = await replayRoom(arenaFile);
  return {
    game,
    match: game.match,
    duration: arenaFile.durationTicks,
    seats: game.players.length,
    step,
    verify,
  };
}

function percentiles(values) {
  values.sort((a, b) => a - b);
  const at = (p) => values[Math.ceil(values.length * p) - 1];
  return { samples: values.length, p95: at(0.95), p99: at(0.99) };
}

export function runCore(player, measured) {
  const times = measured ? new Float64Array(player.duration) : undefined;
  const clock = globalThis.performance;
  clock.mark('match-core-start');
  for (let i = 0; i < player.duration; i++) {
    if (times) {
      const before = clock.now();
      player.step();
      times[i] = clock.now() - before;
    } else player.step();
  }
  clock.mark('match-core-end');
  player.verify();
  return {
    seats: player.seats,
    ticks: player.duration,
    result: player.match.result,
    tickMs: times && percentiles(times),
  };
}

/** Capture the frame at the same hand-off where a driver receives it in play. */
async function openView(player, mode, renderer, wire) {
  const canvas = globalThis.document.querySelector('canvas');
  const { babylonBattleEngine } =
    await import('../../src/platform/browser/babylon/battle-engine.ts');
  if (renderer !== 'babylon') throw new Error(`No ${renderer} engine to measure`);
  const engine = babylonBattleEngine;
  // Every mode opens its stage on the engine's one field driver.
  const driver = await engine.driver();
  let frame, drawMs;
  const now = () => globalThis.performance.now();
  const measured = {
    ...driver,
    async open(...args) {
      const stage = await driver.open(...args);
      return {
        ...stage,
        present(next) {
          frame = next;
          if (wire) return;
          const before = now();
          stage.present(next);
          drawMs = now() - before;
        },
      };
    },
  };
  const lifetime = new globalThis.AbortController();
  let render;
  if (mode === 'raid') {
    const { openRaidStage } =
      await import('../../src/platform/browser/rendering/raid/raid-stage.ts');
    const stage = await openRaidStage(measured, canvas, () => {}, lifetime.signal);
    const outfits = raidFile.outfits.map((outfit) => outfit ?? undefined);
    const loaded = await Promise.all(
      raidFile.tape.heroes.map((hero, i) => stage.prepareRunner(hero, outfits[i])),
    );
    if (loaded.includes(false)) throw new Error('Missing raid model');
    render = (dt, subtick) => stage.render(player.match, dt, subtick, raidFile.slot, outfits);
  } else {
    const { openStage } = await import('@run-and-raid/engine-core/runtime/stage-session.ts');
    const { arenaStageSpec, createArenaScene } =
      await import('#presentation/combat/arena-scene.ts');
    const { createThirdPersonCamera } = await import('#presentation/third-person/camera.ts');
    const { heroModelSource } =
      await import('../../src/platform/browser/assets/hero-model-source.ts');
    const rect = () => canvas.getBoundingClientRect();
    const stage = await openStage(
      measured,
      canvas,
      arenaStageSpec(player.game, heroModelSource),
      stageRenderOptions(canvas, stageViewOptions(), false),
      lifetime.signal,
      rect,
    );
    if (arenaFile.heroes.some((hero) => !stage.report.models[hero]))
      throw new Error('Missing arena model');
    // The same third-person look the arena screen hands its host.
    const camera = createThirdPersonCamera();
    const scene = createArenaScene(player.game, 1, stage.report, (yaw) => camera({ yaw }));
    render = (dt, subtick) =>
      stage.present(
        scene(
          { dt, subtick, seconds: (player.match.tick + subtick) / player.match.tickRate },
          false,
        ),
      );
  }
  return {
    render,
    get frame() {
      return frame;
    },
    get drawMs() {
      return drawMs;
    },
    close: () => lifetime.abort(),
  };
}

export async function runView(mode, renderer, wire) {
  const player = await openMatch(mode);
  const start = mode === 'raid' ? 1500 : 60;
  const ticks = 600;
  if (start + ticks > player.duration)
    throw new Error('Recording too short for the measured interval');
  for (let i = 0; i < start; i++) player.step();
  const view = await openView(player, mode, renderer, wire);
  try {
    view.render(0, 0);
    const frames = 2 * ticks;
    const dt = 1 / (2 * player.match.tickRate);
    const gl = globalThis.document.querySelector('canvas').getContext('webgl2');
    if (!gl) throw new Error('WebGL 2 is required for this comparison');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
    const meta = {
      mode,
      renderer,
      seats: player.seats,
      firstTick: start + 1,
      lastTick: start + ticks,
    };
    const draws = [],
      assembly = [],
      encoding = [],
      json = [],
      sender = [],
      bytes = [];
    const utf8 = new globalThis.TextEncoder();
    const now = () => globalThis.performance.now();
    let frameIndex = 0;
    function step() {
      const subtick = (frameIndex++ % 2) / 2;
      if (subtick === 0) player.step();
      const begin = now();
      view.render(dt, subtick);
      const built = now();
      if (wire) {
        const message = encodeFrame(view.frame);
        const flat = now();
        const text = JSON.stringify(message);
        const written = now();
        json.push(written - flat);
        sender.push(written - built);
        encoding.push(flat - built);
        bytes.push(utf8.encode(text).length);
      } else {
        draws.push(view.drawMs);
        assembly.push(built - begin - view.drawMs);
      }
    }
    if (wire) {
      // Warm the codec without consuming commands from the measured interval.
      for (let i = 0; i < 60; i++) JSON.stringify(encodeFrame(view.frame));
      for (let i = 0; i < frames; i++) step();
      return {
        ...meta,
        flattenMs: percentiles(encoding),
        jsonMs: percentiles(json),
        senderMs: percentiles(sender),
        bytes: percentiles(bytes),
      };
    }
    const timings = await profileStage(
      [{ ticks: frames }],
      { step, redraw: () => view.render(0, 0) },
      gl,
    );
    const options = stageViewOptions();
    return {
      ...meta,
      gpu,
      backend: 'webgl2',
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
      quality: options.graphics().quality,
      strength: options.graphics().strength,
      custom: options.graphics().custom,
      ...timings,
      presentationMs: percentiles(assembly),
      driverMs: percentiles(draws),
    };
  } finally {
    view.close();
  }
}
