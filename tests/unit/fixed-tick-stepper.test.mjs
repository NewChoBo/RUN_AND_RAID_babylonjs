import assert from 'node:assert/strict';
import test from 'node:test';
import { FixedTickStepper } from '../../src/game/session/fixed-tick-stepper.ts';

test('fixed ticks accumulate independently of frame boundaries', () => {
  const simulate = (frames) => {
    const stepper = new FixedTickStepper();
    let ticks = 0;
    let subtick;
    for (const elapsed of frames)
      subtick = stepper.advance(
        elapsed,
        () => true,
        () => ticks++,
      );
    return { ticks, subtick };
  };
  assert.deepEqual(simulate([0.5, 1.25, 8, 0.75]), { ticks: 10, subtick: 0.5 });
  assert.deepEqual(simulate([10.5]), { ticks: 10, subtick: 0.5 });
});

test('a session result stops catch-up immediately', () => {
  const stepper = new FixedTickStepper();
  let ticks = 0;
  stepper.advance(
    8.75,
    () => ticks < 2,
    () => ticks++,
  );
  stepper.advance(
    1,
    () => ticks < 2,
    () => ticks++,
  );
  assert.equal(ticks, 2);
});

test('reset in a tutorial step drops the unused time before play resumes', () => {
  const stepper = new FixedTickStepper();
  let ticks = 0;
  const remaining = stepper.advance(
    5.75,
    () => true,
    () => {
      ticks++;
      stepper.reset();
    },
  );
  assert.equal(remaining, 0);
  assert.equal(
    stepper.advance(
      0.5,
      () => true,
      () => ticks++,
    ),
    0.5,
  );
  assert.equal(ticks, 1);
  assert.equal(
    stepper.advance(
      0.5,
      () => true,
      () => ticks++,
    ),
    0,
  );
  assert.equal(ticks, 2);
});
