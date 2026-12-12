import { existsSync } from 'node:fs';
import { basename, delimiter, join } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

export async function loadPlaywright() {
  for (const name of ['playwright', 'playwright-core']) {
    try {
      return await import(name);
    } catch {
      // Not a dependency of this project; look at what npx put on PATH instead.
    }
  }
  for (const entry of (process.env.PATH ?? '').split(delimiter)) {
    const module = join(entry, '..', 'playwright', 'index.mjs');
    if (basename(entry) === '.bin' && existsSync(module)) return import(pathToFileURL(module).href);
  }
  throw new Error(
    'Playwright was not found. Run this through npx:\n' + '  npx -y -p playwright node <tool.mjs>',
  );
}

export async function launch() {
  const { chromium } = await loadPlaywright();
  return chromium.launch({
    channel: process.env.BROWSER_CHANNEL ?? 'chrome',
    args: [
      '--ignore-gpu-blocklist',
      '--enable-unsafe-swiftshader',
      '--disable-background-timer-throttling',
    ],
  });
}

/** The page tools draw a stage into: one canvas filling the window, on black. */
const baselinePage =
  '<!doctype html><style>html,body{margin:0;background:#000}' +
  'canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>';

/** Serve `engine-baseline.html` on `page` as that bare canvas. */
export const routeBaselinePage = (page) =>
  page.route('**/engine-baseline.html*', (route) =>
    route.fulfill({ contentType: 'text/html', body: baselinePage }),
  );

/**
 * A Vite dev server for a tool, run from the project root: on `port` or the next free one, without
 * hot reload. `options` adds to or overrides that, as a cache folder of its own.
 */
export async function startToolServer(port, options = {}) {
  const { createServer } = await import('vite');
  const server = await createServer({
    logLevel: 'warn',
    ...options,
    server: { port, strictPort: false, hmr: false, ...options.server },
  });
  await server.listen();
  return server;
}
