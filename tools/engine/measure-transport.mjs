/**
 * Measure what it costs to send raid-scale frames across a JSON bridge such as Unity Web's
 * SendMessage: flattening the frame, writing it as JSON text, the size of that text, and reading
 * it back. The reading side here is V8's JSON.parse, which stands in for the receiver; Unity's own
 * JsonUtility and the SendMessage string copy are not measured by this tool.
 *
 * Usage: node --experimental-strip-types tools/engine/measure-transport.mjs [--frames 2000]
 */
import console from 'node:console';
import process from 'node:process';
import { measureTransport } from './transport-workload.mjs';

const argument = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index < 0 ? fallback : Number(process.argv[index + 1]);
};
const frames = argument('frames', 2000);
const runners = argument('runners', 10);

const sorted = (values) => values.toSorted((left, right) => left - right);
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const quantile = (values, share) =>
  sorted(values)[Math.min(values.length - 1, Math.floor(values.length * share))];

const { primitives, bytes, encode, write, read } = measureTransport({ frames, runners });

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
