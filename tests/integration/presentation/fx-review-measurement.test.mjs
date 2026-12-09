import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ORIGINAL_HERO_IDS } from '../../../src/game/heroes/hero-id.ts';
import {
  fxAreaCases,
  fxBasicEvidence,
} from '../../../src/features/shop/fx-review/fx-review-criteria.ts';
import {
  measureFxArea,
  measureFxSkills,
  readFxAimKinds,
} from '../../../src/features/shop/fx-review/fx-review-measurement.ts';
import { raidFxArena } from '../../../src/features/raid/shop/raid-fx-arena.ts';

test('the input audit includes every original skill slot and reads current aim rules', async () => {
  const audit = JSON.parse(
    readFileSync(
      new URL('../../../src/features/shop/fx-review/original-aim-audit.json', import.meta.url),
    ),
  );
  const ids = [...ORIGINAL_HERO_IDS, 'magnus-shield'].flatMap((hero) =>
    [...'qwer'].map((key) => hero + '-' + key),
  );
  assert.deepEqual(Object.keys(audit).sort(), ids.sort());
  assert.equal(audit['longshot-r'].kind, 'enemy');
  assert.equal(audit['longshot-r'].confidence, 'likely');
  assert.equal((await readFxAimKinds('longshot', false))[3], '적 지정');
  assert.equal((await readFxAimKinds('magnus', false))[0], '즉발');
  assert.equal((await readFxAimKinds('magnus', true))[0], '즉발 · 이동 방향 연동');
});

test('every original skill scene has a comparison record', () => {
  const read = (file) =>
    JSON.parse(
      readFileSync(new URL('../../../src/features/shop/fx-review/' + file, import.meta.url)),
    );
  const scenes = read('original-scenes.json');
  const audit = read('original-skill-audit.json');
  const aim = read('original-aim-audit.json');
  for (const id of Object.keys(scenes)) assert.ok(audit[id], id);
  for (const [id, { status, note }] of Object.entries(audit)) {
    assert.ok(aim[id], id);
    assert.ok(['matched', 'difference', 'evidence', 'updated'].includes(status));
    assert.ok(note.trim());
  }
});

test('archived original footage is available as a bundled GIF', () => {
  const scenes = JSON.parse(
    readFileSync(
      new URL('../../../src/features/shop/fx-review/original-scenes.json', import.meta.url),
    ),
  );
  const assertGif = (file) => {
    const url = new URL('../../../public/assets/raid/skill-fx/' + file, import.meta.url);
    assert.match(readFileSync(url).subarray(0, 6).toString(), /^GIF8[79]a$/, file);
  };

  for (const [id, scene] of Object.entries(scenes)) {
    if (scene.sourceUrl) assert.ok(scene.archivedFile, id);
    assertGif('original/' + (scene.archivedFile ?? id + '.gif'));
  }
  for (const sample of fxBasicEvidence) {
    if (sample.sourceUrl) assert.ok(sample.clip, sample.id);
    assertGif('original-basic/' + (sample.clip ?? sample.id + '.gif'));
  }
});

test('FX area samples distinguish projectile splash, caster burst and direct-only hits', async () => {
  const [fireball, burst, explosiveRound, slam] = await Promise.all(
    fxAreaCases.map((sample) => measureFxArea(sample, 3, raidFxArena)),
  );
  assert.deepEqual(
    fireball.map(({ probeDamage }) => probeDamage > 0),
    [true, true, false, false],
  );
  assert.ok(fireball[1].impactDistance < 1.5 && fireball[2].impactDistance > 1.5);
  assert.deepEqual(
    burst.map(({ probeDamage }) => probeDamage > 0),
    [true, true, false],
  );
  assert.ok(
    explosiveRound.every(({ primaryDamage, probeDamage }) => primaryDamage > 0 && !probeDamage),
  );
  const outOfRange = await measureFxArea(fxAreaCases[2], 11, raidFxArena);
  assert.ok(
    outOfRange.every(({ accepted, impactDistance }) => !accepted && impactDistance === undefined),
  );
  assert.ok(slam.every(({ range, radius, accepted }) => range === 0 && radius === 3 && accepted));
  assert.deepEqual(
    slam.map(({ probeDamage }) => probeDamage > 0),
    [true, true, true, false, false],
  );
});

test('FX measurements distinguish a melee windup from ranged flight after release', async () => {
  const hammer = (await measureFxSkills('hammer', false, 3, raidFxArena)).at(-1);
  const longshot = (await measureFxSkills('longshot', false, 3, raidFxArena)).at(-1);
  assert.equal(hammer.skill, 'basic');
  assert.deepEqual(hammer.timing.cues, [{ cue: 0, release: 7 }]);
  assert.deepEqual(
    hammer.timing.contacts.map(({ tick, numberTick }) => [tick, numberTick]),
    [[7, 7]],
  );
  assert.deepEqual(longshot.timing.cues, [{ cue: 0, release: 4 }]);
  assert.equal(longshot.timing.contacts[0].tick, longshot.timing.cues[0].release + 3);
  assert.equal((await measureFxSkills('hammer', false, 4, raidFxArena)).at(-1).accepted, false);
});

test('FX timeline tracks a released shot separately from its contact and silence', async () => {
  const [shot] = await measureFxSkills('abyss', false, 3, raidFxArena);
  assert.deepEqual(shot.timing.cues, [{ cue: 0, release: 8 }]);
  assert.deepEqual(
    shot.timing.contacts.map(({ tick, visual }) => [tick, visual]),
    [[12, 'magic']],
  );
  assert.deepEqual(shot.timing.conditions, [
    { side: 'target', effect: 'silence', from: 12, until: 42 },
  ]);
});

test('FX timeline retains the control handoff and damage ticks for periodic attacks', async () => {
  const freeze = (await measureFxSkills('froze', false, 3, raidFxArena))[3];
  assert.deepEqual(
    freeze.timing.conditions.filter(({ effect }) => effect === 'stun' || effect === 'slow'),
    [
      // Frozen Ground strikes when its 21-tick windup ends.
      { side: 'target', effect: 'stun', from: 21, until: 36 },
      { side: 'target', effect: 'slow', from: 36, until: 96 },
    ],
  );
  const poison = (await measureFxSkills('kali', false, 3, raidFxArena))[1];
  assert.deepEqual(
    poison.timing.contacts.map(({ tick }) => tick),
    [43, 73, 103],
  );
  assert.equal(poison.hits, 3);
});
