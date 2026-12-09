import assert from 'node:assert/strict';
import test from 'node:test';
import { getLocale, setLocale } from '../../../src/content/locales/locale.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { raidRespawnSeconds } from '../../../src/features/raid/battle/raid-battle-activity.ts';
import {
  performanceReadings,
  teamCallMessage,
} from '../../../src/features/raid/battle/raid-scoreboard.ts';

test('the scoreboard distinguishes an offline match, a pending sample and a measured zero', () => {
  assert.deepEqual(performanceReadings(null, 86, false), { fps: '—', ping: null });
  assert.deepEqual(performanceReadings(null, null, true), { fps: '—', ping: '—' });
  assert.deepEqual(performanceReadings(59.8, 31.5, true), { fps: '60', ping: '32 ms' });
  assert.deepEqual(performanceReadings(0, 0, true), { fps: '0', ping: '0 ms' });
  assert.deepEqual(performanceReadings(NaN, -1, true), { fps: '—', ping: '—' });
});

test('portrait and local respawn timers stay at one until the last tick, then disappear', () => {
  assert.equal(raidRespawnSeconds(300), 10);
  assert.equal(raidRespawnSeconds(300, 1), 10);
  assert.equal(raidRespawnSeconds(300, 270), 1);
  assert.equal(raidRespawnSeconds(300, 299), 1);
  assert.equal(raidRespawnSeconds(300, 300), 0);
});

test('only the local team sees its active call, using the localized movement or attack target', (t) => {
  const original = getLocale();
  t.after(() => setLocale(original));
  const roster = ['hammer', 'longshot', 'alice', 'kaiken'];
  for (const [intent, korean, english] of [
    ['advance', '팀원메시지: 전진! 앞으로 가자', 'Team message: Advance! Push forward!'],
    ['retreat', '팀원메시지: 후퇴! 뒤로 가자', 'Team message: Retreat! Fall back!'],
    ['enemy1', '팀원메시지: 앨리스 공격 요청', 'Team message: Focus fire on Alice!'],
    ['wagon', '팀원메시지: 마차 공격 요청', 'Team message: Focus fire on the wagon!'],
  ]) {
    const match = new RaidMatch(roster);
    assert.ok(match.callTarget(1, intent));
    setLocale('ko');
    assert.deepEqual(teamCallMessage(match, 0), { text: korean, label: '롱샷의 팀원메시지' });
    assert.equal(teamCallMessage(match, 1), null);
    setLocale('en');
    assert.deepEqual(teamCallMessage(match, 0), {
      text: english,
      label: 'Team message from Longshot',
    });

    const lastFrame = { calls: match.calls, combatants: match.combatants, tick: match.tick };
    assert.equal(teamCallMessage({ ...lastFrame, tick: match.calls[0].until }, 0), null);
    assert.equal(teamCallMessage({ ...lastFrame, result: { reason: 'time', winner: 0 } }, 0), null);
    assert.equal(teamCallMessage(new RaidMatch(roster), 0), null);
  }
});
