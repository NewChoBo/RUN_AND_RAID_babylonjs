import assert from 'node:assert/strict';
import test from 'node:test';
import { createDrawCards } from '../../../src/ui/draw-cards.ts';

/** Just enough of the DOM for the hand: elements with data, children and attributes. */
function mockDom(t, { reducedMotion = false } = {}) {
  function node(tag) {
    const el = {
      tagName: tag.toUpperCase(),
      className: '',
      textContent: '',
      dataset: {},
      attributes: {},
      children: [],
      style: { setProperty() {} },
      append(...items) {
        el.children.push(...items);
      },
      replaceChildren(...items) {
        el.children = [...items];
      },
      setAttribute(name, value) {
        el.attributes[name] = value;
      },
    };
    return el;
  }
  const globals = {
    document: { createElement: node },
    window: globalThis,
    matchMedia: () => ({ matches: reducedMotion }),
  };
  const saved = Object.keys(globals).map((key) => [
    key,
    Object.getOwnPropertyDescriptor(globalThis, key),
  ]);
  Object.assign(globalThis, globals);
  t.after(() => {
    for (const [key, descriptor] of saved)
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  return node('div');
}

const card = (rarity, title) => ({
  rarity,
  ribbon: rarity,
  emblem: { tagName: 'SVG' },
  title,
  note: 'New',
  body: title + ' body',
  level: { held: 1, max: 3 },
  key: '1',
});
const faces = (hand) => hand.element.children.map((button) => button.dataset.face);

test('a hand turns over in order, and a card rarer than the rest gathers light first', (t) => {
  const parent = mockDom(t);
  const hand = createDrawCards(parent, () => {});
  hand.deal([card('common', 'a'), card('common', 'b'), card('rare', 'c')]);
  assert.deepEqual(faces(hand), ['down', 'down', 'down']);
  assert.equal(hand.element.dataset.state, 'dealing');
  t.mock.timers.tick(260);
  assert.deepEqual(faces(hand), ['up', 'down', 'down']);
  t.mock.timers.tick(240);
  assert.deepEqual(faces(hand), ['up', 'up', 'down']);
  t.mock.timers.tick(240);
  assert.deepEqual(faces(hand), ['up', 'up', 'charging']);
  assert.equal(hand.ready, false);
  t.mock.timers.tick(260);
  assert.deepEqual(faces(hand), ['up', 'up', 'up']);
  assert.equal(hand.element.dataset.state, 'ready');
  assert.equal(hand.ready, true);
  // The card names itself even while face down, and lights the level it gives.
  const [first] = hand.element.children;
  assert.equal(first.attributes['aria-label'], 'a. New. a body');
  const pips = first.children[0].children[1].children.find(
    (part) => part.className === 'draw-card-pips',
  );
  assert.deepEqual(
    pips.children.map((pip) => pip.dataset.pip),
    ['held', 'next', 'open'],
  );
});

test('a hand of equals turns at an even pace', (t) => {
  const hand = createDrawCards(mockDom(t), () => {});
  hand.deal([card('epic', 'a'), card('epic', 'b'), card('epic', 'c')]);
  t.mock.timers.tick(260 + 240 + 240);
  assert.deepEqual(faces(hand), ['up', 'up', 'up']);
});

test('a press during the deal shows every card instead of taking an unseen one', (t) => {
  const picks = [];
  const hand = createDrawCards(mockDom(t), (index) => picks.push(index));
  hand.deal([card('common', 'a'), card('rare', 'b'), card('epic', 'c')]);
  hand.pick(2);
  assert.deepEqual(faces(hand), ['up', 'up', 'up']);
  assert.deepEqual(picks, []);
  // The timers left from the deal no longer touch the cards.
  t.mock.timers.tick(5000);
  assert.deepEqual(faces(hand), ['up', 'up', 'up']);

  hand.pick(2);
  assert.equal(hand.element.dataset.state, 'picked');
  assert.deepEqual(
    hand.element.children.map((button) => button.dataset.pick),
    ['left', 'left', 'taken'],
  );
  hand.pick(0);
  assert.deepEqual(picks, []);
  t.mock.timers.tick(420);
  assert.deepEqual(picks, [2]);
  assert.equal(hand.ready, false);
});

test('with reduced motion the cards are face up at once and a pick is taken at once', (t) => {
  const picks = [];
  const hand = createDrawCards(mockDom(t, { reducedMotion: true }), (index) => picks.push(index));
  hand.deal([card('common', 'a'), card('epic', 'b')]);
  assert.deepEqual(faces(hand), ['up', 'up']);
  hand.pick(1);
  assert.deepEqual(picks, [1]);
});

test('a new deal starts over after a pick', (t) => {
  const picks = [];
  const hand = createDrawCards(mockDom(t), (index) => picks.push(index));
  hand.deal([card('common', 'a')]);
  hand.showAll();
  hand.pick(0);
  t.mock.timers.tick(420);
  hand.deal([card('common', 'b'), card('common', 'c')]);
  assert.equal(hand.element.dataset.state, 'dealing');
  assert.deepEqual(faces(hand), ['down', 'down']);
  hand.showAll();
  hand.pick(1);
  t.mock.timers.tick(420);
  assert.deepEqual(picks, [0, 1]);
});
