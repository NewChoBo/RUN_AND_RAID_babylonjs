// Check the Unreal plugin's engine-free core against the conformance scenes.
//
//   node --experimental-strip-types tools/engine/unreal-conformance.mjs
//
// The script builds the conformance stage and frames (packages/engine-core/src/testing/conformance.ts)
// with a few more draws, encodes them with the wire codec into the envelopes a bridge carries, and
// writes them to engines/unreal/Harness/Build/session.jsonl. It compiles Harness/StageCoreTest.cpp
// with the plugin's StageCore.cpp and the generated contract, using MSVC (Visual Studio C++ tools)
// on Windows or `c++` elsewhere, runs it, and compares what the core made of every message with
// what the TypeScript side sent. Without a compiler it reports that it skipped.
// tests/unit/engine/unreal-conformance.test.mjs runs the same checks.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import console from 'node:console';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL, URL } from 'node:url';
import { ENGINE_CONTRACT_VERSION } from '@run-and-raid/engine-core/contract/driver.ts';
import {
  encodeFrame,
  encodeModels,
  encodeOptions,
  encodeStage,
  decodeHello,
  decodeReport,
} from '@run-and-raid/engine-core/runtime/wire-codec.ts';
import {
  conformanceFrame,
  conformanceStage,
} from '@run-and-raid/engine-core/testing/conformance.ts';

const unreal = new URL('../../engines/unreal/', import.meta.url);
const folder = (path) => fileURLToPath(new URL(path, unreal));
const publicHeaders = folder('Plugins/RaidStage/Source/RaidStage/Public/');
const sources = [
  folder('Harness/StageCoreTest.cpp'),
  folder('Plugins/RaidStage/Source/RaidStage/Private/StageCore.cpp'),
];
const headers = ['StageContract.h', 'StageContractJson.h', 'StageJson.h', 'StageCore.h'].map(
  (name) => join(publicHeaders, name),
);
/** Build output, ignored by git. */
export const harnessBuild = folder('Harness/Build/');

const msvcFlags = [
  '/nologo',
  '/std:c++17',
  // As Unreal modules build: no exceptions or RTTI, and warnings are errors.
  '/EHs-c-',
  '/D_HAS_EXCEPTIONS=0',
  '/GR-',
  '/W4',
  '/WX',
  '/permissive-',
  '/utf-8',
  '/O1',
];
const gccFlags = [
  '-std=c++17',
  '-O1',
  '-Wall',
  '-Wextra',
  '-Werror',
  '-fno-exceptions',
  '-fno-rtti',
];

function found(file) {
  return file && existsSync(file) ? file : undefined;
}

/** vcvars64.bat of an installed Visual Studio with the C++ tools. */
function findVcvars() {
  const programs = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
  const vswhere = found(join(programs, 'Microsoft Visual Studio', 'Installer', 'vswhere.exe'));
  if (vswhere) {
    const answer = spawnSync(
      vswhere,
      [
        '-latest',
        '-products',
        '*',
        '-requires',
        'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
        '-property',
        'installationPath',
      ],
      { encoding: 'utf8', timeout: 15000 },
    );
    for (const path of (answer.stdout ?? '').split(/\r?\n/).filter(Boolean)) {
      const vcvars = found(join(path, 'VC', 'Auxiliary', 'Build', 'vcvars64.bat'));
      if (vcvars) return vcvars;
    }
  }
  // Installations vswhere does not list, under the usual folders.
  for (const base of [process.env.ProgramFiles ?? 'C:\\Program Files', programs]) {
    const studio = join(base, 'Microsoft Visual Studio');
    if (!existsSync(studio)) continue;
    for (const version of readdirSync(studio).sort().reverse())
      for (const edition of existsSync(join(studio, version))
        ? readdirSync(join(studio, version))
        : []) {
        const vcvars = found(
          join(studio, version, edition, 'VC', 'Auxiliary', 'Build', 'vcvars64.bat'),
        );
        if (vcvars) return vcvars;
      }
  }
  return undefined;
}

/**
 * A C++ compiler for the harness, or undefined when there is none: MSVC from a developer prompt
 * or an installed Visual Studio on Windows, `c++` elsewhere.
 */
export function findCompiler() {
  if (process.platform === 'win32') {
    if (
      process.env.VCToolsInstallDir &&
      spawnSync('where', ['cl'], { stdio: 'ignore' }).status === 0
    )
      return { kind: 'msvc' };
    const vcvars = findVcvars();
    return vcvars ? { kind: 'msvc', vcvars } : undefined;
  }
  for (const command of [process.env.CXX, 'c++', 'g++', 'clang++'].filter(Boolean))
    if (spawnSync(command, ['--version'], { stdio: 'ignore', timeout: 15000 }).status === 0)
      return { kind: 'gcc', command };
  return undefined;
}

function build(compiler, executable) {
  const hash = createHash('sha256');
  hash.update(JSON.stringify({ compiler, msvcFlags, gccFlags }));
  for (const file of [...sources, ...headers]) hash.update(readFileSync(file));
  const stamp = hash.digest('hex');
  const stampFile = join(harnessBuild, 'stamp.txt');
  if (existsSync(executable) && found(stampFile) && readFileSync(stampFile, 'utf8') === stamp)
    return { built: false };
  let result;
  if (compiler.kind === 'msvc') {
    const lines = ['@echo off'];
    if (compiler.vcvars) lines.push(`call "${compiler.vcvars}" >nul 2>nul || exit /b 1`);
    lines.push(
      [
        'cl',
        ...msvcFlags,
        `/I "${publicHeaders.replace(/\\$/, '')}"`,
        // A backslash before a closing quote escapes it, so the folder ends in two.
        `/Fo"${harnessBuild.replace(/[\\/]$/, '')}\\\\"`,
        `/Fe"${executable}"`,
        ...sources.map((file) => `"${file}"`),
      ].join(' '),
    );
    const script = join(harnessBuild, 'build.bat');
    writeFileSync(script, lines.join('\r\n') + '\r\n');
    result = spawnSync('cmd.exe', ['/d', '/s', '/c', `"${script}"`], {
      encoding: 'utf8',
      windowsVerbatimArguments: true,
      timeout: 300000,
    });
  } else
    result = spawnSync(
      compiler.command,
      [...gccFlags, '-I', publicHeaders, ...sources, '-o', executable],
      { encoding: 'utf8', timeout: 300000 },
    );
  if (result.status !== 0)
    throw new Error(`The harness did not compile:\n${result.stdout ?? ''}${result.stderr ?? ''}`);
  writeFileSync(stampFile, stamp);
  return { built: true };
}

// The scenes.

const hero = {
  id: 'hero',
  url: './assets/hammer.glb',
  asset: 'hammer',
  scale: 1.2,
  takes: ['idle', 'Animation', 'fall', 'basic'],
  aliases: { run: 'Animation', death: 'fall', jump: 'missing' },
  masks: { legs: { pattern: 'Thigh|Calf|Foot' } },
};
const ghost = { id: 'ghost', url: './assets/ghost.glb', asset: 'ghost', scale: 2, instances: 2 };
const slime = {
  id: 'slime',
  url: './assets/slime.glb',
  asset: 'slime',
  scale: 1,
  keepOrigin: true,
};

const options = {
  shadows: 'near',
  postProcessing: true,
  antialiasing: true,
  grading: 'medium',
  rimLight: true,
  surfaceRelief: 'medium',
  characterFinish: 'medium',
  metals: 'polished',
  pixelRatio: 1.25,
  fpsLimit: null,
  api: 'webgl',
  reducedMotion: false,
  capture: false,
  debug: '',
};

/** The conformance frame with the draws its scene leaves out, a moved static and fog. */
function richFrame() {
  const base = conformanceFrame(hero, 0.5);
  return {
    ...base,
    camera: { eye: { x: -6, y: 12, z: -10 }, look: { x: 0.5, y: 1, z: 0 } },
    nodes: base.nodes.map((node) => ({
      ...node,
      pitch: 0.2,
      roll: -0.1,
      scale: 1.5,
      tint: '#ff8080',
      opacity: 0.3,
    })),
    draws: [
      ...base.draws,
      {
        kind: 'label',
        anchor: { x: 1, y: 3.1, z: -2 },
        size: 0.285,
        lines: [
          [
            { text: '기절', color: '#ffc457' },
            { text: 'Burning "hot"', color: '#ff955c' },
          ],
          [{ text: 'Slowed', color: '#86baff' }],
        ],
        outline: '#211d26',
      },
      {
        kind: 'trail',
        rows: [1, 2, 3].map((x) => ({
          inner: { x, y: 1, z: 0 },
          outer: { x, y: 2, z: 0.5 },
          alpha: 1 - x / 4,
          along: x * 0.12,
        })),
        head: {
          socket: { node: 0, bone: 'wp_bn' },
          inner: { x: 0, y: 0, z: 0.2 },
          outer: { x: 0, y: 0, z: 1.1 },
          alpha: 0.9,
          along: 0,
        },
        innerColor: '#fffcf2',
        outerColor: '#fffceb',
        innerOpacity: 0.6,
        outerOpacity: 0.6,
        roughness: 0.75,
      },
      {
        kind: 'veil',
        minX: -2,
        minZ: -1,
        cell: 1,
        columns: 3,
        rows: 2,
        color: '#050907',
        heights: Float32Array.of(0, 0.5, 1, 1.5, 0, 0),
        shade: Float32Array.of(0, 0.25, 0.5, 1, 1, 1),
        version: 7,
      },
      {
        kind: 'shape',
        shape: 'cone',
        center: { x: -0.2, y: 0, z: 0.23 },
        size: { x: 0.2, y: 0.7, z: 0.2 },
        yaw: 1.5,
        pitch: 1.2,
        surface: 'flat',
        ink: { color: '#7bdcff', opacity: 1 },
        socket: { node: 0, bone: 'Backbone' },
      },
      {
        kind: 'shape',
        shape: 'box',
        center: { x: 0, y: 0, z: 0 },
        size: { x: 1, y: 1, z: 1 },
        yaw: 0,
        ink: { color: '#ffffff', opacity: 1 },
        socket: { node: 0, bone: 'No such bone' },
      },
    ],
    statics: [{ id: 'corners', offset: { x: 0, y: 0, z: 3.5 } }],
    fog: { start: 44, end: 124 },
  };
}

const at = (x, y, z) => ({ x, y, z });
const node = (id, model, position, extra = {}) => ({
  id,
  model,
  visible: true,
  position,
  yaw: 0.3 * id,
  ...extra,
});
const bare = (camera, nodes) => ({ camera, nodes, draws: [] });
const view = (eye) => ({ eye, look: at(0, 0.9, 0) });

/** The messages of the harness, in order, with the frames the core should draw. */
export function conformanceSession() {
  const lines = [];
  const send = (session, kind, data) =>
    lines.push(
      JSON.stringify(
        data === undefined ? { session, kind } : { session, kind, data: JSON.stringify(data) },
      ),
    );
  const pump = () => lines.push(JSON.stringify({ session: 0, kind: 'pump' }));
  const drawn = [];

  send(1, 'open');
  send(1, 'options', encodeOptions(options));
  send(1, 'stage', encodeStage(conformanceStage(hero)));
  pump();
  // Two frames in one pump: only the newer is drawn.
  send(1, 'frame', encodeFrame(conformanceFrame(hero, 0.1)));
  const rich = richFrame();
  send(1, 'frame', encodeFrame(rich));
  pump();
  drawn.push(rich);
  send(1, 'models', encodeModels([ghost, slime]));
  pump();
  const crowd = bare(view(at(-8, 9, -9)), [
    node(0, 'hero', at(1, 0, 2)),
    node(5, 'ghost', at(-1, 0, 1)),
    node(6, 'ghost', at(-2, 0, 1)),
    node(9, 'slime', at(3, 0, 3)),
    { ...node(10, 'slime', at(0, 0, 0)), visible: false },
    node(11, 'nobody', at(0, 0, 0)),
  ]);
  send(1, 'frame', encodeFrame(crowd));
  pump();
  drawn.push(crowd);
  const moved = bare(view(at(-8, 9, -8)), [
    node(0, 'hero', at(1, 0, 2.5)),
    node(6, 'ghost', at(-2, 0, 1.5)),
    node(7, 'ghost', at(2, 0, -1)),
  ]);
  send(1, 'frame', encodeFrame(moved));
  pump();
  drawn.push(moved);
  // Node 5 left in the last frame: its copy waits for the next node.
  const later = bare(view(at(-8, 9, -7)), [
    node(0, 'hero', at(1, 0, 3)),
    node(6, 'ghost', at(-2, 0, 2)),
    node(8, 'ghost', at(2, 0, -2)),
  ]);
  send(1, 'frame', encodeFrame(later));
  pump();
  drawn.push(later);
  // A frame sent before models is drawn before they load.
  const before = bare(view(at(-7, 8, -7)), [node(0, 'hero', at(0, 0, 0))]);
  send(1, 'frame', encodeFrame(before));
  send(1, 'models', encodeModels([{ ...hero, scale: 1 }]));
  pump();
  drawn.push(before);
  send(1, 'close');

  send(2, 'open');
  send(2, 'stage', { ...encodeStage(conformanceStage()), version: '0.3' });
  send(2, 'frame', encodeFrame(conformanceFrame()));
  pump();
  send(1, 'stage', encodeStage(conformanceStage()));
  send(2, 'stage', encodeStage(conformanceStage()));
  const plain = conformanceFrame();
  send(2, 'frame', encodeFrame(plain));
  pump();
  drawn.push(plain);
  send(2, 'close');
  pump();
  return { text: lines.join('\n') + '\n', lines, drawn };
}

// Comparisons.

const degrees = 180 / Math.PI;
const toUe = ({ x, y, z }) => [z * 100, x * 100, y * 100];
const near = (a, b, tolerance = 1e-3) => Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(b));
const nearAll = (a, b, tolerance) =>
  a.length === b.length && a.every((value, index) => near(value, b[index], tolerance));
/** Angles in degrees match when they are the same turn. */
const sameAngle = (a, b) => near(((((a - b) % 360) + 540) % 360) - 180, 0, 1e-3);

/** Whether a value read and written again by C++ is the JSON that was sent, to float precision. */
function same(back, sent, path, problems) {
  if (typeof sent === 'number') {
    if (typeof back !== 'number' || !near(back, sent, 1e-6))
      problems.push(`${path}: ${back} != ${sent}`);
    return;
  }
  if (Array.isArray(sent)) {
    if (!Array.isArray(back) || back.length !== sent.length)
      return problems.push(`${path}: a list of ${back?.length} for ${sent.length}`);
    sent.forEach((item, index) => same(back[index], item, `${path}[${index}]`, problems));
    return;
  }
  if (sent && typeof sent === 'object') {
    const keys = Object.keys(sent).sort();
    if (
      !back ||
      typeof back !== 'object' ||
      JSON.stringify(Object.keys(back).sort()) !== JSON.stringify(keys)
    )
      return problems.push(`${path}: fields ${Object.keys(back ?? {})} for ${keys}`);
    for (const key of keys) same(back[key], sent[key], `${path}.${key}`, problems);
    return;
  }
  if (back !== sent) problems.push(`${path}: ${JSON.stringify(back)} != ${JSON.stringify(sent)}`);
}

function cameraRotation({ eye, look }) {
  const [ex, ey, ez] = toUe(eye);
  const [lx, ly, lz] = toUe(look);
  const [x, y, z] = [lx - ex, ly - ey, lz - ez];
  return [Math.atan2(z, Math.hypot(x, y)) * degrees, Math.atan2(y, x) * degrees, 0];
}

/** Draw lists of a wire frame, without the shapes no bone holds. */
function expectedDraws(wire) {
  const kinds = { ...wire };
  kinds.shapes = wire.shapes.filter(
    (shape) => !shape.socketBone || ['wp_bn', 'Backbone'].includes(shape.socketBone),
  );
  const lists = [
    'rings',
    'discs',
    'sectors',
    'polylines',
    'shapes',
    'sprites',
    'beams',
    'bars',
    'blobs',
    'veils',
    'trails',
    'labels',
  ];
  return Object.fromEntries(
    lists.filter((list) => kinds[list].length).map((list) => [list, kinds[list]]),
  );
}

function compare(result, session) {
  const checks = [];
  /** A check made for many items counts once; it keeps the first failure. */
  const check = (name, ok, detail = '') => {
    const known = checks.find((item) => item.name === name);
    if (!known) checks.push({ name, ok: !!ok, detail: ok ? '' : detail });
    else if (!ok && known.ok) Object.assign(known, { ok: false, detail });
  };

  // The messages read back as they were sent.
  const sent = session.lines
    .map((line) => JSON.parse(line))
    .filter(({ kind }) => ['stage', 'models', 'frame', 'options'].includes(kind));
  check(
    'C++ read every message',
    result.crossed.length === sent.length,
    `${result.crossed.length} of ${sent.length}`,
  );
  for (const [index, { kind, json }] of result.crossed.entries()) {
    const problems = [];
    same(json, JSON.parse(sent[index]?.data ?? 'null'), kind, problems);
    check(
      `a ${kind} message reads into the generated structs and writes back the same`,
      !problems.length,
      problems.slice(0, 3).join('; '),
    );
  }

  // Answers.
  const replies = result.replies;
  check(
    'the core answers hello, a report per stage and models, and failed, in order',
    JSON.stringify(replies.map(({ session: id, kind }) => `${id} ${kind}`)) ===
      JSON.stringify([
        '1 hello',
        '1 report',
        '1 report',
        '1 report',
        '2 hello',
        '2 failed',
        '2 report',
      ]),
    JSON.stringify(replies.map(({ session: id, kind }) => `${id} ${kind}`)),
  );
  try {
    const hello = decodeHello(JSON.parse(replies[0].data));
    check('hello is the contract version the codec reads', hello.poseLayers, JSON.stringify(hello));
    check(
      'hello lists the project assets',
      JSON.stringify(JSON.parse(replies[0].data).assets) ===
        '["assets/hammer.glb","assets/slime.glb"]',
    );
  } catch (error) {
    check('hello is the contract version the codec reads', false, String(error));
  }
  const reports = replies
    .filter(({ kind }) => kind === 'report')
    .map(({ data }) => decodeReport(JSON.parse(data)).models);
  const first = reports[0]?.hero;
  const clips = Object.fromEntries(
    (first?.clips ?? []).map(({ name, seconds }) => [name, seconds]),
  );
  check(
    'a model reports the takes it asked for and the aliases of takes it has',
    JSON.stringify(Object.keys(clips).sort()) ===
      JSON.stringify(['Animation', 'basic', 'death', 'fall', 'idle', 'run']) &&
      near(clips.run, 0.8) &&
      near(clips.death, 1.2),
    JSON.stringify(clips),
  );
  const box = (report) =>
    report && [report.box.foot, report.box.head, report.box.halfWidth, report.box.halfDepth];
  check(
    'a model box is measured at its scale, on the game axes',
    nearAll(box(first) ?? [], [0, 2.16, 0.48, 0.36]),
    JSON.stringify(box(first)),
  );
  check(
    'a model without an asset reports the stand-in cylinder',
    nearAll(box(reports[1]?.ghost) ?? [], [0, 1.8, 0.4, 0.4]) &&
      reports[1].ghost.clips.length === 0,
    JSON.stringify(reports[1]?.ghost),
  );
  check(
    'a model keeps its own clips and box',
    nearAll(box(reports[1]?.slime) ?? [], [0, 0.6, 0.5, 0.5]) &&
      reports[1].slime.clips.length === 1,
  );
  check(
    'a model asked for again with another spec is measured again',
    near(reports[2]?.hero?.box.head, 1.8),
    JSON.stringify(reports[2]?.hero),
  );
  check(
    'a stage of another contract version fails',
    (replies[5]?.data ?? '').includes(`Stage contract 0.3 is not ${ENGINE_CONTRACT_VERSION}.`),
    replies[5]?.data,
  );

  // Frames.
  const shots = result.snapshots;
  check(
    'each pump draws its newest frame and a failed stage draws none',
    shots.length === session.drawn.length,
    `${shots.length} frames for ${session.drawn.length}`,
  );
  for (const [index, frame] of session.drawn.entries()) {
    const shot = shots[index];
    if (!shot) break;
    const wire = encodeFrame(frame);
    check(
      'the camera stands at the eye on Unreal axes',
      nearAll(shot.camera.location, toUe(frame.camera.eye)),
      `${shot.camera.location}`,
    );
    const rotation = cameraRotation(frame.camera);
    check(
      'the camera looks at the look point',
      shot.camera.rotation.every((angle, axis) => sameAngle(angle, rotation[axis])),
      `${shot.camera.rotation} vs ${rotation}`,
    );
    const lists = expectedDraws(wire);
    check(
      'the core draws every draw of the frame, by kind',
      JSON.stringify(shot.counts) ===
        JSON.stringify(
          Object.fromEntries(
            Object.entries(lists)
              .map(([list, items]) => [list, items.length])
              .sort(),
          ),
        ),
      `${JSON.stringify(shot.counts)}`,
    );
    for (const [list, items] of Object.entries(lists)) {
      const made = shot.draws.filter((draw) => draw.kind === list);
      for (const [order, item] of items.entries()) {
        const draw = made[order];
        if (!draw) continue;
        const place = item.center ?? item.anchor;
        if (place && !(list === 'shapes' && item.socketBone))
          check(
            `${list} stand where the frame puts them`,
            nearAll(draw.location, toUe(place)),
            `${list}[${order}] ${draw.location}`,
          );
        if (list === 'shapes')
          check(
            'shapes turn and stretch on Unreal axes',
            nearAll(draw.rotation, [
              -item.pitch * degrees,
              item.yaw * degrees,
              -item.roll * degrees,
            ]) && nearAll(draw.scale, [item.size.z, item.size.x, item.size.y]),
            `${draw.rotation} ${draw.scale}`,
          );
        if (list === 'sprites')
          check(
            'sprites face the camera and turn about it',
            nearAll(draw.rotation.slice(0, 2), rotation.slice(0, 2)) &&
              near(draw.rotation[2], -item.rotation * degrees),
            `${draw.rotation}`,
          );
        if (list === 'beams') {
          const length = Math.hypot(
            item.to.x - item.from.x,
            item.to.y - item.from.y,
            item.to.z - item.from.z,
          );
          check(
            'beams reach from end to end',
            near(draw.scale[2], length) &&
              nearAll(
                draw.location,
                toUe({
                  x: (item.from.x + item.to.x) / 2,
                  y: (item.from.y + item.to.y) / 2,
                  z: (item.from.z + item.to.z) / 2,
                }),
              ),
            `${draw.scale} ${draw.location}`,
          );
        }
        if (list === 'labels')
          check(
            'a label has a run of words per span',
            JSON.stringify(draw.words.map(({ text }) => text)) ===
              JSON.stringify(item.spans.map(({ text }) => text)),
            JSON.stringify(draw.words),
          );
        if (list === 'trails')
          check(
            'a trail has its rows and the live head of its bone',
            draw.vertices === 2 * (item.rows.length + (item.headBone ? 1 : 0)),
            `${draw.vertices}`,
          );
        if (list === 'veils')
          check(
            'a veil has a corner per cell',
            draw.vertices === item.columns * item.rows &&
              draw.triangles === 2 * (item.columns - 1) * (item.rows - 1),
          );
        if (item.ink)
          check(
            'inks blend as they ask',
            draw.blend ===
              (list === 'shapes' && item.surface === 'lit'
                ? item.ink.opacity >= 0.999
                  ? 'opaque'
                  : 'translucent'
                : item.ink.add
                  ? 'additive'
                  : 'translucent'),
            `${list}[${order}] ${draw.blend}`,
          );
      }
    }
    // Nodes.
    const shownNodes = wire.nodes.filter(({ model }) => ['hero', 'ghost', 'slime'].includes(model));
    check(
      'a node is shown for each node of a loaded model',
      JSON.stringify(shot.nodes.map(({ id }) => id)) ===
        JSON.stringify(shownNodes.map(({ id }) => id)),
      JSON.stringify(shot.nodes.map(({ id }) => id)),
    );
    for (const item of shownNodes) {
      const made = shot.nodes.find(({ id }) => id === item.id);
      if (!made || !item.visible) continue;
      check(
        'nodes stand where the frame puts them',
        nearAll(made.location, toUe(item.position)),
        `${item.id}: ${made.location}`,
      );
      check(
        'nodes turn by yaw, and by pitch and roll the other way',
        nearAll(made.rotation, [-item.pitch * degrees, item.yaw * degrees, -item.roll * degrees]),
        `${item.id}: ${made.rotation}`,
      );
      check(
        'a node shows its model, or the stand-in for a missing asset',
        made.asset ===
          (item.model === 'ghost'
            ? ''
            : item.model === 'hero'
              ? 'assets/hammer.glb'
              : 'assets/slime.glb'),
      );
    }
  }
  const [rich, crowd, moved, later, before, plain] = shots;
  if (rich) {
    const hero0 = rich.nodes[0];
    check(
      'a node scales its model about its origin',
      near(hero0?.scale ?? 0, hero.scale * 1.5),
      String(hero0?.scale),
    );
    check(
      'pose layers sample their takes in their regions',
      JSON.stringify(hero0?.pose.map(({ take, region }) => `${take}@${region}`)) ===
        JSON.stringify(['basic@', 'Animation@legs']) &&
        near(hero0.pose[0].seconds, 0.2) &&
        near(hero0.pose[1].seconds, 0.5) &&
        hero0.pose.every(({ weight }) => near(weight, 1)),
      JSON.stringify(hero0?.pose),
    );
    check(
      "a model is lifted to stand on its feet, and by its node's scale",
      near(hero0?.lift, 6 * 1.5),
      `${hero0?.lift}`,
    );
    check('a node fading below a third hides and keeps its tint', hero0?.hidden && hero0?.tinted);
    check(
      'a frame moves a static and leaves the others',
      nearAll(rich.statics.find(({ id }) => id === 'corners')?.offset ?? [], [350, 0, 0]) &&
        nearAll(rich.statics.find(({ id }) => id === 'floor')?.offset ?? [], [0, 0, 0]),
    );
    check('a frame moves the fog', nearAll(rich.fog, [4400, 12400]), `${rich.fog}`);
    check(
      'a shape hangs on a bone the pose has',
      rich.draws.some(({ socketBone }) => socketBone === 'Backbone'),
    );
    const linear = (hex) => {
      const value = parseInt(hex, 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    };
    check(
      'the background is the stage colour in linear light',
      nearAll(rich.environment.background, [linear('20'), linear('24'), linear('2c'), 1], 1e-4),
      `${rich.environment.background}`,
    );
  }
  if (crowd && moved && later) {
    const copy = (shot, id) => shot.nodes.find((item) => item.id === id)?.copy;
    check(
      'nodes of one model take their own copies',
      copy(crowd, 5) !== copy(crowd, 6) && copy(crowd, 9) !== copy(crowd, 10),
      JSON.stringify(crowd.nodes),
    );
    check(
      'a node keeps its copy from frame to frame',
      copy(moved, 6) === copy(crowd, 6) && copy(later, 6) === copy(crowd, 6),
    );
    check(
      'a node that left gives its copy to a node of a later frame',
      copy(later, 8) === copy(crowd, 5) &&
        ![copy(crowd, 5), copy(crowd, 6)].includes(copy(moved, 7)),
      `${copy(crowd, 5)} ${copy(moved, 7)} ${copy(later, 8)}`,
    );
    check('a keep-origin model is not lifted', crowd.nodes.find(({ id }) => id === 9)?.lift === 0);
    check(
      'an invisible node is kept hidden',
      crowd.nodes.find(({ id }) => id === 10)?.visible === false,
    );
  }
  if (before)
    check(
      'a frame sent before models is drawn',
      nearAll(before.camera.location, toUe(session.drawn[4].camera.eye)),
    );
  if (plain) check('a stage without models draws no nodes', plain.nodes.length === 0);
  return checks;
}

/**
 * Compile and run the harness. Returns { skipped } without a compiler, else the checks of C++ and
 * of this script with the names of the failed ones.
 */
export function runUnrealConformance({ compiler = findCompiler() } = {}) {
  if (!compiler) return { skipped: 'no C++ compiler (MSVC or c++) found' };
  mkdirSync(harnessBuild, { recursive: true });
  const executable = join(
    harnessBuild,
    process.platform === 'win32' ? 'StageCoreTest.exe' : 'StageCoreTest',
  );
  const { built } = build(compiler, executable);
  const session = conformanceSession();
  const input = join(harnessBuild, 'session.jsonl');
  const output = join(harnessBuild, 'result.json');
  writeFileSync(input, session.text);
  const run = spawnSync(executable, [input, output], { encoding: 'utf8', timeout: 120000 });
  if (!existsSync(output))
    throw new Error(`The harness did not run:\n${run.stdout ?? ''}${run.stderr ?? ''}`);
  const result = JSON.parse(readFileSync(output, 'utf8'));
  for (const reply of result.replies) reply.data ??= '';
  const checks = [
    ...result.checks.map((item) => ({ ...item, name: `C++: ${item.name}` })),
    ...compare(result, session),
  ];
  return {
    built,
    compiler: compiler.kind,
    checks,
    passed: checks.filter(({ ok }) => ok).length,
    failed: checks.filter(({ ok }) => !ok),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outcome = runUnrealConformance();
  if (outcome.skipped) console.log(`Skipped: ${outcome.skipped}`);
  else {
    for (const { name, detail } of outcome.failed)
      console.error(`FAIL ${name}${detail ? `: ${detail}` : ''}`);
    console.log(
      `${outcome.passed} of ${outcome.checks.length} checks passed (${outcome.compiler}${outcome.built ? ', built' : ''}).`,
    );
    if (outcome.failed.length) process.exitCode = 1;
  }
}
