import assert from 'node:assert/strict';
import test from 'node:test';
import { RAID_TOUCH } from '../../../src/content/raid/battle/controls.ts';
import { createPingSwipe } from '../../../src/features/raid/ping/raid-ping-swipe.ts';

const center = { clientX: 310, clientY: 155 };
const point = (dx, dy) => ({ clientX: center.clientX + dx, clientY: center.clientY + dy });
const swipe = (press = center, onTrigger = true) =>
  createPingSwipe(center.clientX, center.clientY, press, onTrigger);

test('a slightly shaky press at the rim is still a tap', () => {
  const gesture = swipe(point(-17, 3));
  assert.equal(gesture.direction(point(-18, 5)), null);
  assert.equal(gesture.isTap, true);
});

test('all four visible directions continue beyond the icons even on the first released sample', () => {
  for (const [dx, dy, expected] of [
    [0, -RAID_TOUCH.pingDeadZonePx, 'advance'],
    [4, -138, 'advance'],
    [-5, 125, 'retreat'],
    [-140, -34, 'enemy1'],
    [160, 118, 'enemy2'],
  ]) {
    const gesture = swipe();
    assert.equal(gesture.direction(point(dx, dy)), expected);
    assert.equal(gesture.isTap, false);
  }
});

test('a short vertical swipe starting at the right rim selects up, with either centre available to cancel', () => {
  const edge = point(18, 0);
  const gesture = swipe(edge);
  assert.equal(gesture.direction(point(18, -15)), 'advance');
  assert.equal(gesture.direction(edge), null);
  assert.equal(gesture.isTap, false);
  assert.equal(gesture.direction(point(-80, 5)), 'enemy1');
  assert.equal(gesture.direction(center), null);
});

test('the release direction wins and returning to the centre cancels a drag', () => {
  const gesture = swipe();
  assert.equal(gesture.direction(point(-100, -8)), 'enemy1');
  assert.equal(gesture.direction(point(8, 100)), 'retreat');
  assert.equal(gesture.direction(point(2, -1)), null);
  assert.equal(gesture.isTap, false);
});

test('an already open choice accepts a direct tap and can still be redirected', () => {
  const gesture = swipe(point(32, 2), false);
  assert.equal(gesture.direction(point(32, 2)), 'enemy2');
  assert.equal(gesture.direction(point(-8, -88)), 'advance');
  assert.equal(gesture.direction(center), null);
});
