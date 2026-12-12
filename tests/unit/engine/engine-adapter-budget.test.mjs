import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * Engine adapters should draw a scene description, not read the game. Each number is how many
 * imports an adapter still takes from a game layer; it may only go down.
 * docs/architecture/ENGINE.md#검증
 */
/**
 * A stage driver draws `StageSpec` and `Frame` and nothing else: its package imports its own
 * files, the engine core and its SDK.
 */
const drivers = {
  'engine-driver-babylon': /^@babylonjs\/(?:core|loaders)(?:\/|$)/,
  'engine-driver-babylon-lite': /^@babylonjs\/lite$/,
};

const budgets = {
  // content went from 46 to 48 and presentation from 55 to 56 when the training gallery's exhibit
  // table left features/raid and the health meter painter left ui. This count did not see those
  // two layers, which sit above the adapter; it reads nothing new. presentation went from 56 to
  // 57 with the summon hologram's custom draw, which reads only its key and parameters from the
  // aim guide that makes them, as the flight lane's does. It went back to 56 when the ground
  // pulse's cracks became shared accents. game went from 88 to 87 and content from 37 to 35 when
  // the blade trail became a trail draw of the frame. game went from 87 to 78, content from 35 to
  // 31 and presentation from 47 to 41 when the spin trail, the empowered blade, trap lights, link
  // lines, the ward orb, the vortex, the fire pillar, area flames and arrow rain became shared
  // draws of the frame. game went from 78 to 67, content from 30 to 27 and presentation from 39
  // to 36 when the hammer throw's impact, the ground pulse, dash and charge wind, Kali's shadow
  // blades and Swift's quarry mark became shared draws of the frame. content went from 27 to 26
  // when status marks with their names, hit bursts and burns became shared draws of the frame.
  // game went from 67 to 42, content from 26 to 20 and presentation from 36 to 27 when shots in
  // flight, arrows shot into the air, Swift's dagger, Drizz's hands, Froze's ice and Hammer's
  // thrown weapon became shared draws of the frame. game went from 42 to 10, content from 20 to 11
  // and presentation from 27 to 9 when the body of each action's effect, Hof's turrets and the
  // training ground became shared draws and nodes of the frame and custom draws went away. What
  // is left is the FX lab's own view, the hero finishes and the model previews. game went from 10
  // to 7 and presentation from 9 to 7 when the unused hero model loader and burn drawing went away.
  // Every count went to 0 when the hero finishes became model parts, paints and a look profile of
  // the stage, and the map editor, the model previews and the FX lab became stages of the
  // contract on whichever renderer can draw them.
  babylon: { game: 0, content: 0, presentation: 0 },
  'babylon-lite': { game: 0, content: 0, presentation: 0 },
  // presentation went from 2 to 0 when the Unity player became a stage driver: it carries the
  // contract's wire messages and no longer builds the practice field's own frame.
  unity: { game: 0, content: 0, presentation: 0 },
  // The Unreal host carries the same wire messages over a local WebSocket.
  unreal: { game: 0, content: 0, presentation: 0 },
};

const source = new URL('../../../src/', import.meta.url);
const importSpecifier = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g;

function measure(folder) {
  const counts = { game: 0, content: 0, presentation: 0 };
  let files = 0;
  let lines = 0;
  for (const file of readdirSync(folder, { recursive: true })) {
    if (!file.endsWith('.ts')) continue;
    const url = new URL(file.replaceAll('\\', '/'), folder);
    const text = readFileSync(url, 'utf8');
    files++;
    lines += text.split('\n').length - 1;
    for (const [, specifier] of text.matchAll(importSpecifier)) {
      const path = specifier.startsWith('.')
        ? new URL(specifier, url).pathname.slice(source.pathname.length)
        : specifier.startsWith('#')
          ? specifier.slice(1)
          : '';
      const layer = path.split('/')[0];
      if (layer in counts) counts[layer]++;
    }
  }
  return { counts, files, lines };
}

for (const [adapter, budget] of Object.entries(budgets)) {
  test(`the ${adapter} adapter imports no more of the game than its budget`, (t) => {
    const { counts, files, lines } = measure(new URL(`platform/browser/${adapter}/`, source));
    t.diagnostic(`${adapter}: ${files} files, ${lines} lines, ${JSON.stringify(counts)}`);
    for (const [layer, allowed] of Object.entries(budget)) {
      assert.ok(
        counts[layer] <= allowed,
        `${adapter} imports ${counts[layer]} modules from ${layer}, over its budget of ${allowed}. ` +
          'Move the game logic into src/presentation and pass the adapter plain scene data.',
      );
      assert.equal(
        counts[layer],
        allowed,
        `${adapter} now imports ${counts[layer]} modules from ${layer}. ` +
          `Lower its budget in ${import.meta.url.split('/').pop()} from ${allowed} to keep the gain.`,
      );
    }
  });
}

for (const [name, sdk] of Object.entries(drivers)) {
  test(`the ${name} package imports only itself, the engine core and its SDK`, (t) => {
    const folder = new URL(`../../../packages/${name}/src/`, import.meta.url);
    let files = 0;
    let lines = 0;
    for (const file of readdirSync(folder, { recursive: true })) {
      if (!file.endsWith('.ts')) continue;
      const url = new URL(file.replaceAll('\\', '/'), folder);
      const text = readFileSync(url, 'utf8');
      files++;
      lines += text.split('\n').length - 1;
      for (const [, specifier] of text.matchAll(importSpecifier))
        assert.ok(
          specifier.startsWith('.')
            ? new URL(specifier, url).pathname.startsWith(folder.pathname)
            : specifier.startsWith('@run-and-raid/engine-core/') || sdk.test(specifier),
          `${name}/${file} imports ${specifier}`,
        );
    }
    t.diagnostic(`${name}: ${files} files, ${lines} lines`);
  });
}
