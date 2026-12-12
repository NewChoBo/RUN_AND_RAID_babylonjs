// Measure the repository against tools/audit/budgets.json: dead code, download sizes, frame and
// simulation allocation, wire bytes and tick times. A limit that is passed fails the run; a
// warning is only reported, since times change with the machine.
//
//   npm run audit [-- --dist <build made with --manifest>] [--json <report.json>]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { URL, fileURLToPath } from 'node:url';
import { measureTransport } from '../engine/transport-workload.mjs';
import { measureBundle } from './bundle.mjs';
import { measureWorkloads } from './workloads.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const option = (name) => {
  const index = process.argv.indexOf(`--${name}`);
  return index < 0 ? undefined : process.argv[index + 1];
};
const log = (line) => process.stderr.write(`audit: ${line}\n`);
const kib = (bytes) => bytes / 1024;

/** Unused files and exports as knip finds them with the repository's knip.json. */
function deadCode() {
  log('dead code (knip)');
  const knip = join(root, 'node_modules', 'knip', 'bin', 'knip.js');
  const text = execFileSync(
    process.execPath,
    [knip, '--reporter', 'json', '--no-exit-code', '--no-progress'],
    { cwd: root, encoding: 'utf8', maxBuffer: 64 * 2 ** 20 },
  );
  const report = JSON.parse(text);
  const count = (kind) => report.issues.reduce((sum, issue) => sum + issue[kind].length, 0);
  return {
    unusedFiles: report.files.length,
    unusedExports: count('exports'),
    unusedTypes: count('types'),
    duplicateExports: count('duplicates'),
  };
}

/** Download sizes of a production build, built here unless one is given. */
async function bundle() {
  const given = option('dist');
  if (given) return measureBundle(given);
  log('production build');
  const outDir = mkdtempSync(join(tmpdir(), 'run-and-raid-audit-'));
  try {
    const { build } = await import('vite');
    await build({
      root,
      logLevel: 'warn',
      build: { outDir, emptyOutDir: true, manifest: true, copyPublicDir: false },
    });
    return measureBundle(outDir);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

const dead = deadCode();
const sizes = await bundle();
log('workloads');
const workloads = await measureWorkloads(log);
log('transport');
const transport = measureTransport({ frames: 600 });

/** Every measured value, by the names budgets.json uses. */
const measured = {
  'deadCode.unusedFiles': dead.unusedFiles,
  'deadCode.unusedExports': dead.unusedExports,
  'deadCode.unusedTypes': dead.unusedTypes,
  'deadCode.duplicateExports': dead.duplicateExports,
  'bundle.homeGzipKiB': kib(sizes.home.gzip),
  'bundle.routesGzipKiB': kib(sizes.routes.gzip),
  'bundle.fieldScreensGzipKiB': kib(sizes.fieldScreens.gzip),
  'bundle.babylonGzipKiB': kib(sizes.babylon.gzip),
  'bundle.babylonLiteGzipKiB': kib(sizes.babylonLite.gzip),
  'bundle.unityGzipKiB': kib(sizes.unity.gzip),
  'bundle.allJsGzipKiB': kib(sizes.allJs.gzip),
  'transport.wireKiB': kib(transport.bytes),
};
for (const [name, run] of Object.entries(workloads.simulation)) {
  measured[`simulation.${name}.allocKiBPerTick`] = kib(run.allocPerTick);
  measured[`simulation.${name}.tickP99Ms`] = run.tickMs.p99;
}
for (const [name, run] of Object.entries(workloads.frames)) {
  measured[`frames.${name}.allocKiBPerFrame`] = kib(run.allocPerFrame);
  measured[`frames.${name}.wireMeanKiB`] = kib(run.wireBytes.mean);
  measured[`frames.${name}.wireMaxKiB`] = kib(run.wireBytes.max);
  measured[`frames.${name}.buildP99Ms`] = run.buildMs.p99;
}

const budgets = JSON.parse(readFileSync(join(root, 'tools/audit/budgets.json'), 'utf8'));
const rows = [];
const failures = [];
for (const [name, value] of Object.entries(measured)) {
  const limit = budgets.limits[name];
  const warning = budgets.warnings[name];
  const budget = limit ?? warning;
  const over = budget !== undefined && value > budget;
  const status = !over ? (budget === undefined ? '' : 'ok') : limit !== undefined ? 'FAIL' : 'warn';
  if (status === 'FAIL') failures.push(name);
  rows.push({ name, value: +value.toFixed(3), budget: budget ?? '', status });
}
for (const name of [...Object.keys(budgets.limits), ...Object.keys(budgets.warnings)])
  if (!(name in measured)) {
    failures.push(name);
    rows.push({ name, value: 'not measured', budget: '', status: 'FAIL' });
  }

const width = Math.max(...rows.map((row) => row.name.length));
for (const row of rows)
  process.stdout.write(
    `${row.name.padEnd(width)}  ${String(row.value).padStart(12)}  ${String(row.budget).padStart(9)}  ${row.status}\n`,
  );
const out = option('json');
if (out) writeFileSync(out, JSON.stringify({ measured, sizes, dead, workloads }, null, 1));
if (failures.length) {
  process.stderr.write(`audit: over budget: ${failures.join(', ')}\n`);
  process.exitCode = 1;
}
