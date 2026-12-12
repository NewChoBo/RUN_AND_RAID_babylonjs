// Download sizes of a production build, read from Vite's manifest.
// node tools/audit/bundle.mjs <dist built with --manifest>
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

/** Lazy modules whose download the budgets follow, by manifest key. */
const roots = {
  routes: 'src/app/routes.ts',
  fieldScreens: 'src/app/field-screens.ts',
  babylon: 'src/platform/browser/babylon/stage-driver.ts',
  babylonLite: 'src/platform/browser/babylon-lite/stage-driver.ts',
  unity: 'src/platform/browser/unity/stage-driver.ts',
};

/**
 * Sizes in bytes. `home` is what the first page loads before any script runs; each lazy root is
 * counted beyond `home`, so a chunk the home page already has is not counted twice.
 */
export function measureBundle(dist) {
  const manifest = JSON.parse(readFileSync(join(dist, '.vite', 'manifest.json'), 'utf8'));
  const sizes = new Map();
  const sizeOf = (file) => {
    if (!sizes.has(file)) {
      const text = readFileSync(join(dist, file));
      sizes.set(file, { raw: text.length, gzip: gzipSync(text, { level: 9 }).length });
    }
    return sizes.get(file);
  };
  const closure = (key) => {
    const seen = new Set();
    const stack = [key];
    while (stack.length) {
      const next = stack.pop();
      const chunk = manifest[next];
      if (!chunk || seen.has(chunk.file)) continue;
      seen.add(chunk.file);
      stack.push(...(chunk.imports ?? []));
    }
    return seen;
  };
  const total = (files, minus = new Set()) => {
    let raw = 0;
    let gzip = 0;
    for (const file of files) {
      if (minus.has(file) || !file.endsWith('.js')) continue;
      const size = sizeOf(file);
      raw += size.raw;
      gzip += size.gzip;
    }
    return { raw, gzip };
  };
  const home = closure('index.html');
  const result = { home: total(home) };
  for (const [name, key] of Object.entries(roots)) {
    if (!manifest[key]) throw new Error(`${key} is not in the build`);
    result[name] = total(closure(key), home);
  }
  result.routesChunk = sizeOf(manifest[roots.routes].file);
  const scripts = readdirSync(join(dist, 'assets'))
    .filter((file) => file.endsWith('.js'))
    .map((file) => 'assets/' + file);
  result.allJs = { ...total(scripts), chunks: scripts.length };
  const largest = [...scripts].sort((a, b) => sizeOf(b).gzip - sizeOf(a).gzip)[0];
  result.largestChunk = { file: largest, ...sizeOf(largest) };
  return result;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const kb = (n) => (n / 1024).toFixed(1).padStart(9) + ' KiB';
  for (const [name, size] of Object.entries(measureBundle(process.argv[2] ?? 'dist')))
    process.stdout.write(
      `${name.padEnd(14)} ${kb(size.raw)} raw ${kb(size.gzip)} gzip${size.file ? ' ' + size.file : ''}\n`,
    );
}
