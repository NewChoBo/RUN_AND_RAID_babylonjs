import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import ts from 'typescript';
import { build } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const folder = await mkdtemp(join(tmpdir(), 'gate-editor-pack-'));
const destination = resolve(root, 'output/creator-kit');
await mkdir(destination, { recursive: true });
await build({
  root,
  configFile: false,
  base: './',
  publicDir: false,
  define: { __MODEL_VERSIONS__: '{}' },
  plugins: [svelte()],
  build: {
    target: 'es2022',
    outDir: join(folder, 'runtime'),
    reportCompressedSize: false,
    lib: {
      entry: resolve(root, 'tools/creator-kit/runtime.js'),
      formats: ['es'],
      fileName: () => 'index.js',
      cssFileName: 'editor',
    },
  },
});

// Only content needed by the included field, palette and Longshot is in the local installation.
const assets = [
  'terrain',
  'monsters/green-blob.glb',
  'heroes/longshot/audio',
  'licenses',
  'raid/characters/longshot/pick-faces',
  'raid/characters/longshot/skill-icons',
  'raid/characters/longshot/models/longshot-default.glb',
  'raid/characters/longshot/materials',
  'raid/arena/textures/rock_pitted_mossy_diff_1k.webp',
  'raid/arena/textures/rock_pitted_mossy_nor_gl_512.webp',
  'raid/audio/effects',
  'raid/combat-feedback',
];
for (const asset of assets) {
  const to = join(folder, 'assets', asset);
  await mkdir(dirname(to), { recursive: true });
  await cp(join(root, 'public/assets', asset), to, { recursive: true });
}
for (const [source, name] of [
  ['tools/creator-kit/index.ts', 'index'],
  ['src/game/session/map-scenario.ts', 'map-scenario'],
]) {
  let input = await readFile(join(root, source), 'utf8');
  if (name === 'map-scenario') {
    const schema = ts.createSourceFile(source, input, ts.ScriptTarget.ES2022);
    input = schema.statements
      .filter(
        (statement) => ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement),
      )
      .map((statement) => statement.getFullText(schema))
      .join('\n');
  }
  const result = ts.transpileDeclaration(input, {
    fileName: source,
    compilerOptions: { declaration: true, target: ts.ScriptTarget.ES2022 },
  });
  if (result.diagnostics?.length)
    throw new Error(ts.flattenDiagnosticMessageText(result.diagnostics[0].messageText, '\n'));
  await writeFile(
    join(folder, name + '.d.ts'),
    result.outputText.replaceAll('#game/session/map-scenario.ts', './map-scenario.js'),
  );
}
await cp(join(root, 'tools/creator-kit/build-web.mjs'), join(folder, 'build-web.mjs'));
await cp(join(root, 'tools/creator-kit/build-web.d.mts'), join(folder, 'build-web.d.mts'));
await cp(join(root, 'examples/maps/gate-break.json'), join(folder, 'gate-break.json'));
await writeFile(
  join(folder, 'package.json'),
  JSON.stringify(
    {
      name: '@run-and-raid/gate-editor',
      version: '0.1.0',
      private: true,
      type: 'module',
      exports: {
        '.': { types: './index.d.ts', default: './runtime/index.js' },
        './build': { types: './build-web.d.mts', default: './build-web.mjs' },
        './gate-break.json': './gate-break.json',
      },
    },
    null,
    2,
  ),
);
execFileSync(
  process.execPath,
  [process.env.npm_execpath, 'pack', '--silent', '--pack-destination', destination],
  { cwd: folder, stdio: 'inherit' },
);
await rm(folder, { recursive: true });
