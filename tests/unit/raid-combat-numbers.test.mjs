import assert from 'node:assert/strict';
import test from 'node:test';
import { createRaidCombatNumbers } from '../../src/features/raid/combat-feedback/raid-combat-numbers.ts';

test('damage numbers use elemental hit cues, mitigation school and an independent incoming sign', (t) => {
  function node() {
    return {
      children: [],
      dataset: {},
      attributes: {},
      style: { setProperty() {} },
      append(...children) {
        this.children.push(...children);
      },
      replaceChildren() {
        this.children.length = 0;
      },
      setAttribute(key, value) {
        this.attributes[key] = value;
      },
    };
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: node, createElementNS: node },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  });
  const parent = node();
  const draw = createRaidCombatNumbers(parent);
  const base = { from: 0, target: 2, tick: 10, amount: -23, x: 0, z: 0, elevation: 0 };
  draw(
    [
      { ...base, visual: 'physical', school: 'magic' },
      { ...base, visual: 'magic', school: 'physical' },
      { ...base, visual: 'fire', school: 'physical' },
      { ...base, visual: 'poison', school: 'magic' },
      { ...base, visual: 'ice', school: 'magic' },
      { ...base, visual: 'lightning', from: null, target: 0 },
      { ...base, visual: 'heal', target: 0, amount: 15 },
      { ...base, visual: 'magic', amount: 0, absorbed: 12 },
    ],
    10,
    0,
    () => ({ x: 0.5, y: 0.5 }),
  );
  const labels = parent.children[0].children;
  assert.equal(labels.length, 7);
  const [heal, boss, ...dealt] = labels;
  assert.equal(heal.className, 'heal');
  assert.equal(heal.textContent, '+15');
  assert.deepEqual(heal.dataset, {});
  assert.equal(boss.className, 'taken');
  assert.equal(boss.dataset.damage, 'lightning');
  assert.equal(boss.children[0].children[0].attributes.href, '#ui-damage-lightning');
  assert.equal(boss.children[1].textContent, '−');
  assert.equal(boss.children[2], '23');
  assert.deepEqual(
    dealt.map((label) => label.dataset.damage),
    ['ice', 'poison', 'fire', 'physical', 'magic'],
  );
  assert.deepEqual(
    dealt.map((label) => label.children[0].children[0].attributes.href),
    ['#ui-damage-ice', '#ui-damage-poison', '#ui-damage-fire', '#ui-kill', '#ui-damage-magic'],
  );
});
