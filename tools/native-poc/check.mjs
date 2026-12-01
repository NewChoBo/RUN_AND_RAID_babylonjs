import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { TextDecoder } from 'node:util';
import * as combat from './raid-combat.ts';

const fields = ['tick', 'x', 'z', 'height', 'jumpTicks', 'hp', 'barrier', 'cooldown'];
function makeInputs(jumpTicks) {
  return Array.from({ length: 60 }, (_, i) => {
    const tick = i + 1;
    const yaw = [0, Math.PI / 4, -Math.PI / 2, Math.PI][Math.floor(i / 15)];
    return {
      yaw,
      speed: 6,
      jump: jumpTicks.includes(tick),
      attack: [1, 2, 6, 7, 13, 19, 25, 31, 37, 43, 60].includes(tick),
    };
  });
}

const standard = { allowAirJump: false, inputs: makeInputs([1, 4, 22, 23, 60]) };
const doubleJump = { allowAirJump: true, inputs: makeInputs([1, 12, 13, 60]) };
const scenarios = [standard, doubleJump, standard];

const initial = [0, 0, 0, 0, 0, 250, 80, 0];
const diagonal = 3 / Math.sqrt(2);
const checkpoints = [
  [0, initial],
  [1, [1, 0, 0.2, 0, 22, 250, 27, 6]],
  [2, [2, 0, 0.4, (4 * 3.2 * 21) / (22 * 22), 21, 250, 27, 5]],
  [4, [4, 0, 0.8, (4 * 3.2 * 3 * 19) / (22 * 22), 19, 250, 27, 3]],
  [6, [6, 0, 1.2, (4 * 3.2 * 5 * 17) / (22 * 22), 17, 250, 27, 1]],
  [7, [7, 0, 1.4, (4 * 3.2 * 6 * 16) / (22 * 22), 16, 224, -1, 6]],
  [12, [12, 0, 2.4, 3.2, 11, 224, -1, 1]],
  [
    22,
    [22, (7 * diagonal) / 15, 3 + (7 * diagonal) / 15, (4 * 3.2 * 21) / (22 * 22), 1, 118, -1, 3],
  ],
  [23, [23, (8 * diagonal) / 15, 3 + (8 * diagonal) / 15, 0, 22, 118, -1, 2]],
  [30, [30, diagonal, 3 + diagonal, (4 * 3.2 * 7 * 15) / (22 * 22), 15, 65, -1, 1]],
  [45, [45, diagonal - 3, 3 + diagonal, 0, 0, 0, -1, 0]],
  [60, [60, diagonal - 3, diagonal, 0, 22, 0, -1, 0]],
  [61, initial],
];

const doubleJumpCheckpoints = [
  [1, 0, 22],
  [12, 3.2, 27],
  [13, 3.2 + (4 * 3.2 * 21) / (22 * 22), 26],
  [23, 6.4, 16],
  [38, 3.2 - (4 * 3.2 * 26 * 4) / (22 * 22), 1],
  [39, 0, 0],
];

function replay({ reset, step, read }) {
  const snapshot = () => fields.map((_, i) => read(i));
  return scenarios.flatMap(({ allowAirJump, inputs }) => {
    reset(allowAirJump);
    const trace = [snapshot()];
    for (const { yaw, speed, jump, attack } of inputs) {
      step(yaw, speed, jump, attack);
      trace.push(snapshot());
    }
    reset(allowAirJump);
    trace.push(snapshot());
    return trace;
  });
}

function compareRow(actual, expected, label, tolerance = 0) {
  assert.equal(actual?.length, fields.length, label);
  for (const [i, field] of fields.entries()) {
    const context = `${label} ${field}: expected ${expected[i]}, got ${actual[i]}`;
    assert.ok(Number.isFinite(actual[i]), context);
    if (tolerance && i >= 1 && i <= 3) {
      assert.ok(Math.abs(actual[i] - expected[i]) <= tolerance, context);
    } else {
      assert.equal(actual[i], expected[i], context);
    }
  }
}

function compareTrace(actual, reference, target) {
  assert.equal(actual.length, reference.length, target);
  for (const [i, row] of actual.entries()) {
    compareRow(row, reference[i], `${target} snapshot ${i}`);
  }
  console.log(`${target}: ${actual.length} snapshots matched exactly`);
}

async function checkCompiled(toolchain, zig, reference) {
  const out = mkdtempSync(join(tmpdir(), 'raid-native-poc-'));
  console.log(`Artifacts: ${out}`);
  const scriptc = join(toolchain, 'node_modules', 'scriptc', 'bin', 'scriptc.exe');
  const runtimes = join(toolchain, 'node_modules', '@scriptc');
  const profilePath = join(out, 'profile.json');
  const profile = JSON.parse(readFileSync(join(import.meta.dirname, 'profile.json'), 'utf8'));
  profile.entry = join(import.meta.dirname, profile.entry).replaceAll('\\', '/');
  writeFileSync(profilePath, JSON.stringify(profile));

  const env = { ...process.env };
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path') ?? 'Path';
  env[pathKey] = `${dirname(zig)};${env[pathKey] ?? ''}`;
  const build = (target, pack, destination) => {
    execFileSync(scriptc, ['build', '--lib', '--profile', profilePath, '-o', destination], {
      cwd: out,
      env: { ...env, SCRIPTC_TARGET: target, SCRIPTC_RUNTIME_PACK: join(runtimes, pack) },
      stdio: 'inherit',
    });
  };
  const archive = join(out, 'raid.lib.a');
  const native = join(out, 'raid-host.exe');
  const wasm = join(out, 'raid.wasm');
  const windows = 'x86_64-windows-gnu';
  build(windows, 'runtime-win32-x64-msvc', archive);
  execFileSync(
    zig,
    [
      'cc',
      '-target',
      windows,
      '-Wall',
      '-Wextra',
      '-Werror',
      join(import.meta.dirname, 'host.c'),
      archive,
      '-liphlpapi',
      '-lws2_32',
      '-o',
      native,
    ],
    { cwd: out, stdio: 'inherit' },
  );
  compareTrace(runNative(native), reference, 'Windows C host');
  build('wasm32-wasi', 'runtime-wasm32-wasi', wasm);
  compareTrace(await runWasm(wasm), reference, 'WASI reactor');
}

function runNative(exe) {
  const stdin = scenarios
    .map(({ allowAirJump, inputs }) => {
      const steps = inputs.map(
        ({ yaw, speed, jump, attack }) => `${yaw} ${speed} ${+jump} ${+attack}`,
      );
      return [`${inputs.length} ${+allowAirJump}`, ...steps, ''].join('\n');
    })
    .join('');
  const stdout = execFileSync(exe, { encoding: 'utf8', input: stdin });
  return stdout
    .trim()
    .split(/\r?\n/)
    .map((line) => line.split(',').map(Number));
}

async function runWasm(path) {
  const { WASI } = await import('node:wasi');
  const wasi = new WASI({ version: 'preview1' });
  const module = await globalThis.WebAssembly.compile(readFileSync(path));
  const instance = await globalThis.WebAssembly.instantiate(module, {
    ...wasi.getImportObject(),
    scriptc: {
      panic(pointer, length) {
        const bytes = new Uint8Array(instance.exports.memory.buffer, pointer, length);
        throw new Error(new TextDecoder().decode(bytes));
      },
    },
  });
  wasi.initialize(instance);
  const { raid_init, raid_read, raid_step, raid_reset } = instance.exports;
  raid_init();
  return replay({ reset: raid_reset, step: raid_step, read: raid_read });
}

const reference = replay(combat);
for (const [i, expected] of checkpoints)
  compareRow(reference[i], expected, `Node standard tick ${i}`, 1e-12);
const scenarioSize = standard.inputs.length + 2;
for (const [tick, height, jumpTicks] of doubleJumpCheckpoints) {
  const expected = reference[tick].slice();
  expected[3] = height;
  expected[4] = jumpTicks;
  compareRow(reference[scenarioSize + tick], expected, `Node double jump tick ${tick}`, 1e-12);
}
console.log(
  `Node: ${checkpoints.length + doubleJumpCheckpoints.length} independent checkpoints passed`,
);
compareTrace(
  reference.slice(2 * scenarioSize),
  reference.slice(0, scenarioSize),
  'Node after reset',
);
const [toolchain, zig] = process.argv.slice(2);
if (toolchain !== '--node-only') {
  assert.ok(
    process.platform === 'win32' && process.arch === 'x64',
    'Use Windows x64 for the native host',
  );
  assert.ok(toolchain && zig, 'Usage: node tools/native-poc/check.mjs <npm-prefix> <zig.exe>');
  await checkCompiled(resolve(toolchain), resolve(zig), reference);
}
