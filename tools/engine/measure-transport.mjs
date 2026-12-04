/**
 * Measure what it costs to send raid-scale frames across a JSON bridge such as Unity Web's
 * SendMessage: flattening the frame, writing it as JSON text, the size of that text, and reading
 * it back. The reading side here is V8's JSON.parse, which stands in for the receiver; Unity's own
 * JsonUtility and the SendMessage string copy are not measured by this tool.
 *
 * Usage: node --experimental-strip-types tools/engine/measure-transport.mjs [--frames 2000]
 */
import { Buffer } from 'node:buffer';
import console from 'node:console';
import { performance } from 'node:perf_hooks';
import process from 'node:process';
import { encodeFrame } from '../../src/engine-interface/runtime/wire-codec.ts';

const argument = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index < 0 ? fallback : Number(process.argv[index + 1]);
};
const frames = argument('frames', 2000);
const runners = argument('runners', 10);

/** A frame of a raid in full swing: ten runners, a boss, and a few hundred primitives. */
function raidFrame(seconds) {
  const wave = (phase) => Math.sin(seconds * 2 + phase);
  const at = (index, y = 0) => ({ x: wave(index) * 9, y, z: index * 1.7 + wave(index * 0.3) });
  const ink = (color, opacity) => ({ color, opacity });
  const nodes = [];
  const draws = [];
  for (let index = 0; index < runners + 1; index++) {
    nodes.push({
      id: index,
      model: index < runners ? `hero-${index % 4}` : 'boss',
      visible: true,
      position: at(index),
      yaw: wave(index) * Math.PI,
      pose: [
        { clip: 'idle', seconds, loop: true, weight: 1 },
        { clip: 'run', seconds: seconds * 1.3, loop: true, weight: 0.6, mask: 'legs' },
        { clip: 'attack', seconds: seconds % 0.8, loop: false, weight: 0.8 },
      ],
      ...(index % 3 === 0 && { tint: '#ffb0b0', opacity: 0.85 }),
    });
    draws.push(
      { kind: 'blob', center: at(index, 0.02), radius: 0.6, ink: ink('#000000', 0.4) },
      {
        kind: 'bar',
        anchor: at(index, 2.1),
        width: 1.2,
        thickness: 0.14,
        hp: 60 + wave(index) * 30,
        barrier: 10,
        max: 100,
        ally: index < runners,
        segment: 25,
      },
      { kind: 'ring', center: at(index, 0.05), radius: 0.7, ink: ink('#7fd4ff', 0.8) },
    );
  }
  // Telegraphs and effects: 80 rings, 60 discs, 40 sectors, 40 trails of 12 points, 50 shapes.
  for (let index = 0; index < 80; index++)
    draws.push({
      kind: 'ring',
      center: at(index, 0.05),
      radius: 1 + (index % 5),
      thickness: 0.12,
      ink: { color: '#ff5a3c', opacity: 0.7, pattern: 'haze', blend: 'add' },
    });
  for (let index = 0; index < 60; index++)
    draws.push({
      kind: 'disc',
      center: at(index, 0.04),
      radius: 0.5 + (index % 4),
      ink: ink('#ffd24d', 0.35),
    });
  for (let index = 0; index < 40; index++)
    draws.push({
      kind: 'sector',
      center: at(index, 0.04),
      yaw: wave(index),
      halfAngle: 0.5,
      radius: 6,
      ink: ink('#ff4d4d', 0.3),
    });
  for (let index = 0; index < 40; index++)
    draws.push({
      kind: 'polyline',
      points: Array.from({ length: 12 }, (_, point) => at(index + point * 0.1, 1 + point * 0.05)),
      closed: false,
      width: 0.2,
      ink: { color: '#ffffff', opacity: 0.6, blend: 'add' },
    });
  for (let index = 0; index < 50; index++)
    draws.push({
      kind: 'shape',
      shape: index % 2 ? 'sphere' : 'box',
      center: at(index, 1),
      size: { x: 0.3, y: 0.3, z: 0.3 },
      yaw: wave(index),
      ink: { color: '#c44dff', opacity: 1, roughness: 0.4 },
    });
  return {
    camera: { eye: { x: 0, y: 14, z: -12 + wave(0) }, look: { x: 0, y: 0, z: 6 } },
    nodes,
    draws,
  };
}

const sorted = (values) => values.toSorted((left, right) => left - right);
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const quantile = (values, share) =>
  sorted(values)[Math.min(values.length - 1, Math.floor(values.length * share))];

const encode = [];
const write = [];
const read = [];
let bytes = 0;
let primitives = 0;
const warmUp = 200;
for (let index = 0; index < frames + warmUp; index++) {
  const frame = raidFrame(index / 60);
  const start = performance.now();
  const wire = encodeFrame(frame);
  const encoded = performance.now();
  const text = JSON.stringify(wire);
  const written = performance.now();
  JSON.parse(text);
  const parsed = performance.now();
  if (index < warmUp) continue;
  encode.push(encoded - start);
  write.push(written - encoded);
  read.push(parsed - written);
  bytes = Math.max(bytes, Buffer.byteLength(text));
  primitives = frame.draws.length;
}

const total = encode.map((value, index) => value + write[index]);
const row = (label, values) =>
  `${label.padEnd(22)} mean ${mean(values).toFixed(3)} ms   p95 ${quantile(values, 0.95).toFixed(3)} ms   max ${quantile(values, 1).toFixed(3)} ms`;
console.log(
  [
    `frames ${frames}, nodes ${runners + 1} with 3 pose layers each, primitives ${primitives}`,
    `JSON text ${(bytes / 1024).toFixed(1)} KiB per frame (${((bytes * 60) / 1024 / 1024).toFixed(2)} MiB/s at 60 fps)`,
    row('flatten (encodeFrame)', encode),
    row('write (JSON.stringify)', write),
    row('sender total', total),
    row('read (JSON.parse)', read),
    `sender share of a 60 fps frame: ${((mean(total) / (1000 / 60)) * 100).toFixed(1)}%`,
  ].join('\n'),
);
