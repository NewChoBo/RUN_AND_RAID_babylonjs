import assert from 'node:assert/strict';
import test from 'node:test';
import { ENGINE_CONTRACT_VERSION } from '@run-and-raid/engine-core/contract/driver.ts';
import { barPainter } from '@run-and-raid/engine-core/runtime/bar-painter.ts';
import { clipTable } from '@run-and-raid/engine-core/runtime/clips.ts';
import { createLightMaskPixels } from '@run-and-raid/engine-core/runtime/light-mask.ts';
import { openStage } from '@run-and-raid/engine-core/runtime/stage-session.ts';
import { visibleProjectedPoint } from '@run-and-raid/engine-core/runtime/viewport.ts';
import {
  conformanceFrame,
  conformanceMarkers,
  conformanceStage,
} from '@run-and-raid/engine-core/testing/conformance.ts';
import {
  createRecordingDriver,
  serializableFrame,
} from '@run-and-raid/engine-core/testing/recording-driver.ts';
import { graphicsPreset } from '@run-and-raid/engine-core/runtime/graphics-preset.ts';

const features = graphicsPreset({
  quality: 'high',
  strength: 'weak',
});
const options = {
  ...features,
  pixelRatio: 1,
  api: 'auto',
  fpsLimit: null,
  reducedMotion: false,
  capture: false,
  debug: '',
};
const rect = { left: 10, top: 20, width: 1280, height: 720 };
const model = { id: 'hero', url: './hero.glb', asset: 'hero', scale: 1 };
const report = {
  models: {
    hero: {
      clips: [
        { name: 'idle', seconds: 2 },
        { name: 'run', seconds: 0.8 },
      ],
      box: { foot: 0, head: 2, halfWidth: 0.5, halfDepth: 0.3 },
    },
  },
};

test('survival and raid use stage contract 3.0', () => {
  assert.equal(ENGINE_CONTRACT_VERSION, '3.2');
});

test('a stage session loads the stage, presents frames and answers from the last camera', async () => {
  const { driver, recording } = createRecordingDriver(report);
  const controller = new AbortController();
  const spec = conformanceStage(model);
  const session = await openStage(driver, null, spec, options, controller.signal, () => rect);
  assert.deepEqual(recording.specs, [spec]);
  assert.equal(session.report, report);
  assert.equal(session.frame, undefined);
  assert.deepEqual(session.nodeCandidates(), []);
  assert.throws(() => session.viewport.project({ x: 0, y: 0, z: 0 }), /has not presented/);

  const frame = conformanceFrame(model);
  session.present(frame);
  assert.equal(recording.frames[0], frame);
  assert.equal(session.frame, frame);

  // Every marker of the conformance grid is on screen, ordered left to right and far to near.
  const markers = conformanceMarkers().map((marker) =>
    visibleProjectedPoint(session.viewport.project(marker)),
  );
  assert.ok(markers.every(Boolean), 'a conformance marker is off screen');
  for (let row = 0; row < 3; row++)
    for (let column = 1; column < 5; column++)
      assert.ok(markers[row * 5 + column].x > markers[row * 5 + column - 1].x);
  for (let row = 1; row < 3; row++) assert.ok(markers[row * 5].y < markers[(row - 1) * 5].y);

  // A node is picked through the box its model reported.
  const [node] = frame.nodes;
  const centre = session.viewport.projectToScreen({ ...node.position, y: 1 });
  assert.equal(session.nodeCandidates().length, 1);
  assert.equal(
    session.pick(centre, 4, session.nodeCandidates(), () => true),
    node.id,
  );
  assert.equal(
    session.pick(
      { clientX: rect.left + 2, clientY: rect.top + 2 },
      4,
      session.nodeCandidates(),
      () => true,
    ),
    undefined,
  );

  let drawn = 0;
  const loop = () => drawn++;
  session.startRendering(loop);
  recording.tick();
  session.stopRendering(loop);
  recording.tick();
  assert.equal(drawn, 1);

  session.setOptions({ shadows: 'off' });
  assert.equal(recording.options.at(-1).shadows, 'off');
  assert.equal(recording.options.at(-1).grading, 'weak');
  controller.abort();
  assert.equal(recording.disposed, true);
});

test('a stage session asks the driver where a bone held points, when the driver can tell', async () => {
  const point = { x: 0.1, y: 0, z: 0.9 };
  const plain = createRecordingDriver(report).driver;
  const still = await openStage(
    plain,
    null,
    conformanceStage(model),
    options,
    new AbortController().signal,
    () => rect,
  );
  assert.equal(still.bonePoints(0, 'hand', [point]), undefined);
  const asked = [];
  const posing = {
    ...plain,
    async open(...args) {
      const stage = await plain.open(...args);
      return {
        ...stage,
        bonePoints(node, bone, points) {
          asked.push([node, bone]);
          return points.map(({ x, y, z }) => ({ x, y: y + 1, z }));
        },
      };
    },
  };
  const session = await openStage(
    posing,
    null,
    conformanceStage(model),
    options,
    new AbortController().signal,
    () => rect,
  );
  assert.deepEqual(session.bonePoints(2, 'hand', [point]), [{ x: 0.1, y: 1, z: 0.9 }]);
  assert.deepEqual(asked, [[2, 'hand']]);
});

test('a stage session adds the models it prepares to its report', async () => {
  const late = { clips: [], box: { foot: 0, head: 2, halfWidth: 0.5, halfDepth: 0.5 } };
  const { driver, recording } = createRecordingDriver({
    models: { ...report.models, late },
  });
  const controller = new AbortController();
  const session = await openStage(
    driver,
    null,
    conformanceStage(model),
    options,
    controller.signal,
    () => rect,
  );
  const spec = { id: 'late', url: './late.glb', asset: 'late', scale: 1 };
  const missing = { id: 'missing', url: './missing.glb', asset: 'missing', scale: 1 };
  const added = await session.prepare([spec, missing]);
  assert.deepEqual(recording.prepared, [[spec, missing]]);
  // A model the driver could not load is left out.
  assert.deepEqual(added, { models: { late } });
  assert.equal(session.report.models.late, late);
  assert.equal(session.report.models.missing, undefined);
  controller.abort();
});

test('a stage that fails to load releases its driver', async () => {
  const { driver, recording } = createRecordingDriver(report);
  const failing = {
    ...driver,
    async open(...args) {
      const stage = await driver.open(...args);
      return { ...stage, load: () => Promise.reject(new Error('missing model')) };
    },
  };
  await assert.rejects(
    openStage(failing, null, conformanceStage(), options, new AbortController().signal, () => rect),
    /missing model/,
  );
  assert.equal(recording.disposed, true);
});

test('recorded frames compare at a stable precision', () => {
  const frame = conformanceFrame();
  const plain = serializableFrame(frame);
  assert.equal(
    serializableFrame({ ...frame, camera: { eye: { x: 1 / 3 }, look: {} } }).camera.eye.x,
    0.33333,
  );
  assert.deepEqual(JSON.parse(JSON.stringify(plain)), plain);
  // One draw of every kind the contract has.
  assert.deepEqual([...new Set(frame.draws.map((draw) => draw.kind))].sort(), [
    'bar',
    'beam',
    'blob',
    'disc',
    'polyline',
    'ring',
    'sector',
    'shape',
    'sprite',
  ]);
});

test('clip tables answer for missing clips', () => {
  const clips = clipTable(report.models.hero.clips);
  assert.equal(clips.has('run'), true);
  assert.equal(clips.duration('run'), 0.8);
  assert.equal(clips.has('jump'), false);
  assert.equal(clips.duration('jump'), 0);
  assert.equal(clipTable().has('idle'), false);
});

test('the bar painter repaints only when the bar changes', () => {
  const calls = [];
  const context = {
    fillStyle: '',
    clearRect: (...args) => calls.push(['clear', ...args]),
    fillRect(...args) {
      calls.push([this.fillStyle, ...args]);
    },
  };
  const paint = barPainter(context, 104, 12);
  const bar = { hp: 50, barrier: 25, max: 100, ally: true, segment: 25 };
  assert.equal(paint(bar), true);
  assert.deepEqual(calls, [
    ['clear', 0, 0, 104, 12],
    ['#191c22', 0, 0, 104, 12],
    ['#363e46', 2, 2, 100, 8],
    ['#8fd34d', 2, 2, 50, 8],
    ['#77ecf3', 52, 2, 25, 8],
    ['rgba(18,23,27,0.78)', 27, 2, 2, 8],
    ['rgba(18,23,27,0.78)', 52, 2, 2, 8],
    ['rgba(18,23,27,0.78)', 77, 2, 2, 8],
  ]);
  assert.equal(paint({ ...bar }), false);
  calls.length = 0;
  assert.equal(
    paint({
      ...bar,
      ally: false,
      segment: undefined,
      accents: { top: '#fff', bottom: ['#111', '#222'] },
    }),
    true,
  );
  assert.deepEqual(calls.slice(3), [
    ['#ed644d', 2, 2, 50, 8],
    ['#77ecf3', 52, 2, 25, 8],
    ['#111', 0, 10, 104, 2],
    ['#222', 0, 8, 104, 2],
    ['#fff', 0, 0, 104, 2],
  ]);
  assert.equal(
    paint({
      ...bar,
      ally: false,
      segment: undefined,
      accents: { top: '#fff', bottom: ['#111', '#222'] },
    }),
    false,
  );
  // Health just lost stays white past the health and the barrier, and repaints as it drains.
  calls.length = 0;
  assert.equal(paint({ ...bar, segment: undefined, trail: 65 }), true);
  assert.deepEqual(calls.slice(3), [
    ['#8fd34d', 2, 2, 50, 8],
    ['#77ecf3', 52, 2, 25, 8],
    ['#f4f7f8', 77, 2, 15, 8],
  ]);
  assert.equal(paint({ ...bar, segment: undefined, trail: 60 }), true);
  assert.equal(paint({ ...bar, segment: undefined, trail: 60 }), false);
});

test('a rough light mask fades out at its rim instead of wrapping to opaque', () => {
  // A rough edge pushes these patterns' rims below zero, which a byte array would wrap to bright
  // specks: the outermost ring would then be as bright as the light inside it.
  const ring = ({ size, pixels }, from, to) => {
    let sum = 0;
    let count = 0;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const radius = Math.hypot(((x + 0.5) * 2) / size - 1, ((y + 0.5) * 2) / size - 1);
        if (radius <= from || radius >= to) continue;
        sum += pixels[(y * size + x) * 4 + 3];
        count++;
      }
    return sum / count;
  };
  for (const pattern of ['fire-rim', 'burst', 'void'])
    for (const roughness of [0.5, 1]) {
      const mask = createLightMaskPixels(pattern, roughness);
      assert.ok(
        ring(mask, 0.97, 1) < 0.8 * ring(mask, 0.85, 0.9),
        `${pattern} ${roughness}: ${ring(mask, 0.97, 1)} at the rim`,
      );
    }
});
