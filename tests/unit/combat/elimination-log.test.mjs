import assert from 'node:assert/strict';
import test from 'node:test';
import { EliminationLog } from '../../../src/game/combat/damage/elimination-log.ts';

test('an elimination log keeps simultaneous events in order and expires them on the chosen tick', () => {
  const log = new EliminationLog(60);
  const first = { tick: 100, attacker: 'red-1', victim: 'blue-1', assists: ['red-2'] };
  const second = { tick: 100, attacker: null, victim: 'red-3', assists: [] };
  const later = { tick: 101, attacker: 'blue-2', victim: 'red-1', assists: [] };
  for (const event of [first, second, later]) log.record(event);

  log.prune(159);
  assert.deepEqual(log.events, [first, second, later]);
  log.prune(160);
  assert.deepEqual(log.events, [later]);
  log.prune(161);
  assert.deepEqual(log.events, []);
});
