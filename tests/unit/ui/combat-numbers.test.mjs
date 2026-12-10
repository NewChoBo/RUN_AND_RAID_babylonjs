import assert from 'node:assert/strict';
import test from 'node:test';
import { createCombatNumbers } from '../../../src/ui/combat-numbers.ts';
import { combatNumberRules } from '../../../src/presentation/combat/hud/health-display.ts';

test('damage numbers use elemental hit cues, mitigation damageType and an independent incoming sign', (t) => {
  function node() {
    return {
      children: [],
      dataset: {},
      attributes: {},
      style: { setProperty() {} },
      append(...children) {
        for (const child of children) {
          if (typeof child === 'object')
            child.remove = () => this.children.splice(this.children.indexOf(child), 1);
        }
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
  const draw = createCombatNumbers(parent, combatNumberRules);
  const base = { from: 0, target: 2, tick: 10, amount: -23, x: 0, z: 0, elevation: 0 };
  draw(
    [
      { ...base, visual: 'physical', damageType: 'magic' },
      { ...base, visual: 'magic', damageType: 'physical' },
      { ...base, visual: 'fire', damageType: 'physical' },
      { ...base, visual: 'poison', damageType: 'magic' },
      { ...base, visual: 'ice', damageType: 'magic' },
      { ...base, visual: 'lightning', from: null, target: 0 },
      { ...base, visual: 'heal', target: 0, amount: 15 },
      { ...base, visual: 'magic', amount: 0, absorbed: 12 },
    ],
    10,
    0,
    30,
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

  const delayed = [{ ...base, visual: 'physical', displayTick: 20 }];
  const project = () => ({ x: 0.5, y: 0.5 });
  draw(delayed, 19, 0, 60, project);
  assert.equal(labels.length, 0);
  draw(delayed, 79.5, 0, 60, project);
  assert.equal(labels.length, 1);
  assert.ok(Number(labels[0].style.opacity) > 0);
  draw(delayed, 80, 0, 60, project);
  assert.equal(labels.length, 0);
});
