import assert from 'node:assert/strict';
import test from 'node:test';
import { checkCatalog } from '@run-and-raid/fx/check.ts';

const file = (name) => ({ format: 'effekseer', url: `./fx/${name}`, asset: `fx/${name}` });
const element = (id, kind, name = id.replace('/', '-')) => ({
  id,
  kind,
  length: 30,
  files: [file(`${name}.efkefc`)],
  source: 'test',
});
const sound = {
  elements: [element('hit/spark', 'hit'), element('area/ring', 'area')],
  recipes: [{ id: 'hit/blast', parts: [{ element: 'area/ring' }, { element: 'hit/spark' }] }],
};

test('a sound catalog has no problems', () => {
  assert.deepEqual(
    checkCatalog(sound, {
      referenced: ['hit/blast', 'area/ring'],
      forbidden: ['orc', 'third-person'],
    }),
    [],
  );
});

test('ids are unique across elements and recipes', () => {
  const problems = checkCatalog({
    elements: [...sound.elements, element('hit/spark', 'hit', 'other')],
    recipes: [{ id: 'area/ring', parts: [] }],
  });
  assert.deepEqual(problems, [
    'hit/spark is listed more than once',
    'area/ring is listed more than once',
  ]);
});

test('an id is <kind>/<name> and begins with its own kind', () => {
  const problems = checkCatalog({
    elements: [
      element('spark', 'hit'),
      element('Hit/Spark', 'hit'),
      element('area/spark', 'hit'),
      element('glow/spark', 'hit'),
    ],
    recipes: [{ id: 'glow/blast', parts: [] }],
  });
  assert.deepEqual(problems, [
    'spark is not <kind>/<name> in lower-case words',
    'Hit/Spark is not <kind>/<name> in lower-case words',
    'area/spark is of kind hit, not area',
    'glow/spark begins with an unknown kind glow',
    'glow/spark is of kind hit, not glow',
    'glow/blast begins with an unknown kind glow',
  ]);
});

test('a recipe plays only elements, and every played id is in the catalog', () => {
  const problems = checkCatalog(
    { ...sound, recipes: [{ id: 'hit/blast', parts: [{ element: 'hit/blast' }] }] },
    { referenced: ['hit/spark', 'aura/barrier'] },
  );
  assert.deepEqual(problems, [
    'hit/blast plays hit/blast, which is no element',
    'aura/barrier is played but not in the catalog',
  ]);
});

test('no id holds a forbidden word, matched as whole words', () => {
  const problems = checkCatalog(
    {
      elements: [
        element('hit/force', 'hit'),
        element('signature/orc-maw', 'signature'),
        element('area/third-person-ring', 'area'),
      ],
      recipes: [],
    },
    { forbidden: ['orc', 'third-person'] },
  );
  assert.deepEqual(problems, [
    'signature/orc-maw names orc',
    'area/third-person-ring names third-person',
  ]);
});

test('no two elements register the same file', () => {
  const problems = checkCatalog({
    elements: [element('hit/spark', 'hit'), element('hit/flash', 'hit', 'hit-spark')],
    recipes: [],
  });
  assert.deepEqual(problems, [
    'hit/flash and hit/spark both use ./fx/hit-spark.efkefc',
    'hit/flash and hit/spark both use fx/hit-spark.efkefc',
  ]);
});
