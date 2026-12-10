import assert from 'node:assert/strict';
import test from 'node:test';
import { pageOf } from '../../../src/ui/pager.ts';

const items = Array.from({ length: 10 }, (_, index) => index);

test('a list splits into pages of the given size with a shorter last page', () => {
  assert.deepEqual(pageOf(items, 0, 6), { items: [0, 1, 2, 3, 4, 5], page: 0, count: 2 });
  assert.deepEqual(pageOf(items, 1, 6), { items: [6, 7, 8, 9], page: 1, count: 2 });
});

test('a page outside the list clamps to its first or last page', () => {
  assert.equal(pageOf(items, -3, 6).page, 0);
  assert.equal(pageOf(items, 9, 6).page, 1);
  assert.equal(pageOf(items, Number.NaN, 6).page, 0);
});

test('a list that fits one page has a single page, so the pager hides', () => {
  assert.equal(pageOf(items.slice(0, 6), 0, 6).count, 1);
  assert.deepEqual(pageOf([], 0, 6), { items: [], page: 0, count: 1 });
});
