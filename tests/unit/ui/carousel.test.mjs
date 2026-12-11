import assert from 'node:assert/strict';
import test from 'node:test';
import { slideAfterDrag, wrapSlide } from '../../../src/ui/carousel.ts';

test('stepping past the last or first slide comes round to the other end', () => {
  assert.equal(wrapSlide(3, 3), 0);
  assert.equal(wrapSlide(-1, 3), 2);
  assert.equal(wrapSlide(1, 3), 1);
});

test('a drag turns one slide against the pull once it passes the threshold', () => {
  assert.equal(slideAfterDrag(1, 3, -200, 1000), 2);
  assert.equal(slideAfterDrag(1, 3, 200, 1000), 0);
  assert.equal(slideAfterDrag(1, 3, -100, 1000), 1);
});

test('a drag stops at the ends instead of coming round', () => {
  assert.equal(slideAfterDrag(0, 3, 400, 1000), 0);
  assert.equal(slideAfterDrag(2, 3, -400, 1000), 2);
});
