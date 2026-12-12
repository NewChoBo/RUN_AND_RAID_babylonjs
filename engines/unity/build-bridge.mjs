import { fileURLToPath, URL } from 'node:url';
import { build } from 'vite';

await build({
  configFile: false,
  publicDir: false,
  // Model addresses carry no revision: Unity finds them among the files setup.ps1 baked.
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
