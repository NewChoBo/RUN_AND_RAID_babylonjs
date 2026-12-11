import { fileURLToPath, URL } from 'node:url';
import { build } from 'vite';

await build({
  configFile: false,
  publicDir: false,
  // The bundle names models by their Unity asset; it fetches no model file.
  define: { __MODEL_VERSIONS__: '{}' },
  build: {
    target: 'es2022',
    outDir: fileURLToPath(new URL('./Assets/Resources/', import.meta.url)),
    emptyOutDir: false,
    lib: {
      entry: fileURLToPath(new URL('./practice-bridge.ts', import.meta.url)),
      name: 'RaidUnity',
      formats: ['iife'],
      fileName: () => 'RaidPractice.bytes',
    },
  },
});
