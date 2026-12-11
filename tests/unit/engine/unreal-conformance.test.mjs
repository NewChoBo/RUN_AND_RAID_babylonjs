import assert from 'node:assert/strict';
import test from 'node:test';
import { findCompiler, runUnrealConformance } from '../../../tools/engine/unreal-conformance.mjs';

// The Unreal plugin's engine-free core, built with the machine's C++ compiler and fed the
// conformance scenes. Without MSVC or `c++` the test is skipped. engines/unreal/README.md
const compiler = findCompiler();

test(
  'the Unreal plugin core reads the conformance scenes as the TypeScript side sent them',
  { skip: compiler ? false : 'no C++ compiler (MSVC or c++) found', timeout: 300000 },
  (t) => {
    const outcome = runUnrealConformance({ compiler });
    t.diagnostic(`${outcome.passed} of ${outcome.checks.length} checks passed`);
    assert.deepEqual(
      outcome.failed.map(({ name, detail }) => `${name}: ${detail}`),
      [],
    );
  },
);
