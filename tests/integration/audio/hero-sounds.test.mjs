import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  heroSounds,
  soundAdopted,
  soundSlots,
  soundStages,
  stageIds,
} from '../../../src/content/combat/hero-sounds/catalog.ts';
import { usesSteering } from '../../../src/game/combat/skills/skill-input.ts';
import { loadHeroes, heroSkill } from '../../../src/game/heroes/hero-catalog.ts';
import { ORIGINAL_HERO_IDS } from '../../../src/game/heroes/hero-id.ts';
import { RAID_FRONT_Z, RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { RAID_HZ } from '../../../src/game/raid/raid-rules.ts';
import { HeroPractice } from '../../../src/game/session/hero-practice.ts';
import { createCombatSounds } from '../../../src/presentation/combat/audio/combat-sounds.ts';

await loadHeroes([...ORIGINAL_HERO_IDS, 'rend']);
const plan = JSON.parse(readFileSync('tools/audio/sound-plan.json', 'utf8'));
const planned = new Set(plan.sounds.map((sound) => sound.id));

/** Stages whose producer needs a situation this setup does not make: an injured ally in reach, a
 * blocked hit to counter, or a hit that lands only on a target standing in the skill's shape. */
const situational = new Set([
  'alice-w-heal',
  'freesia-w-shield',
  'froze-e-hit',
  'rildin-w-counter',
  'kali-q-hit',
  'kali-w-tick',
  'magnus-q-hit',
  'theresa-e-launch',
  'drizz-w-launch',
]);

function kits(profile) {
  return [profile, profile.forms?.shield].filter(Boolean);
}

test('every hero sound names a planned sound', () => {
  for (const hero of ORIGINAL_HERO_IDS) {
    const profile = heroSounds(hero);
    assert.ok(profile, hero);
    const ids = [
      ...kits(profile).flatMap((kit) =>
        soundSlots.flatMap((slot) =>
          [kit[slot] ?? {}, ...(kit[slot]?.steps ?? [])].flatMap((stages) =>
            soundStages.flatMap((stage) => stageIds(stages[stage])),
          ),
        ),
      ),
      ...Object.values(profile.cues ?? {}).flatMap(stageIds),
      ...Object.values(profile.voice ?? {}).flat(),
    ];
    for (const id of ids) assert.ok(planned.has(id), `${hero}: ${id} is not in the plan`);
  }
});

/** The generated sounds heard over ten seconds after `hero` casts `skill` in a raid. */
function heardAfterCast(hero, skill, shield) {
  const match = new RaidMatch([hero, 'theresa', 'flare', 'jade'], undefined, [], {
    2: { hp: 10000 },
    1: { hp: 300 },
  });
  const [player, ally, target, other] = match.combatants;
  const cast = (key) => {
    const rule = heroSkill(hero, key);
    if (rule.kind === 'target') return match.cast(0, key, target.slot);
    if (rule.kind === 'ward') return match.cast(0, key, 0);
    if (rule.kind === 'field' || rule.kind === 'leap')
      return match.cast(0, key, { x: target.x, z: target.z });
    if (rule.kind === 'direction' && !usesSteering(rule))
      return match.cast(0, key, { dx: 0, dz: 1 });
    return match.cast(0, key);
  };
  const step = (ticks) => {
    for (let i = 0; i < ticks; i++) match.step(1);
  };
  for (const runner of match.combatants) runner.basic = 10000;
  player.rage = 100;
  if (shield) {
    cast(3);
    step(player.cooldowns[3] * 3);
    player.rage = 100;
  }
  const z = RAID_FRONT_Z - 4;
  Object.assign(player, { x: 0, z });
  Object.assign(ally, { x: -2, z, hp: 100 });
  // Inside the shortest reach that still has a contact sound (Rildin's Chain Slash, 2.5 m).
  Object.assign(target, { x: 0, z: z + 2.4 });
  Object.assign(other, { x: 5, z: z + 2 });
  const sounds = createCombatSounds(RAID_HZ, () => 0);
  sounds.skipPast(match, 0);
  if (hero === 'froze' && skill === 1 && cast(0)) step(66);
  if (heroSkill(hero, skill).requiresJump) {
    match.jump(0);
    step(9);
  }
  if (!cast(skill)) return undefined;
  const heard = new Set();
  for (let tick = 0; tick < 10 * RAID_HZ; tick++) {
    match.step(1);
    for (const request of sounds.update(match, 0)) if (request.sound) heard.add(request.sound);
  }
  return heard;
}

function heardBasic(hero) {
  const practice = new HeroPractice(hero);
  const sounds = createCombatSounds(practice.tickRate, () => 0);
  const heard = new Set();
  const input = { move: { x: 0, z: 0 }, jump: false, auto: true, shoot: false };
  for (let tick = 0; tick < 3 * practice.tickRate; tick++) {
    practice.step(input);
    for (const request of sounds.update(practice.combatView, practice.playerSlot))
      if (request.sound) heard.add(request.sound);
  }
  return heard;
}

test('every adopted stage of every hero is heard when its skill is used', () => {
  const missing = [];
  for (const hero of ORIGINAL_HERO_IDS) {
    const profile = heroSounds(hero);
    // Magnus's R switches the stance first, so it sounds as the other stance's R.
    for (const [form, kit] of [
      [undefined, profile],
      ['shield', profile.forms?.shield],
    ]) {
      if (!kit) continue;
      for (const [index, slot] of soundSlots.entries()) {
        if (form && slot === 'basic') continue;
        const skill = index - 1;
        const sounds =
          slot === 'r' && profile.forms ? (form ? profile : profile.forms.shield) : kit;
        const wanted = soundStages
          .flatMap((stage) => stageIds(sounds[slot]?.[stage]))
          .filter((id) => soundAdopted(id) && !situational.has(id));
        if (!wanted.length) continue;
        const heard = slot === 'basic' ? heardBasic(hero) : heardAfterCast(hero, skill, form);
        if (!heard) continue; // Needs a setup the raid cannot make here (Hof's R needs turrets).
        for (const id of wanted)
          if (!heard.has(id)) missing.push(`${hero} ${form ?? ''} ${slot}: ${id}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});
