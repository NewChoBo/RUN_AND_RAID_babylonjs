import { fileURLToPath, URL } from 'node:url';
import { build } from 'vite';

await build({
  configFile: false,
  publicDir: false,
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
