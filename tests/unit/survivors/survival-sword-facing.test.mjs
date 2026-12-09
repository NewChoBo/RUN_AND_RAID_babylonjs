import assert from 'node:assert/strict';
import test from 'node:test';
import { loadHeroes } from '../../../src/game/heroes/hero-catalog.ts';
import { HeroPractice } from '../../../src/game/survivors/hero-practice.ts';

await loadHeroes(['rildin']);
const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };

test('on open ground Rildin slashes the way he heads, every way, without a backstep', () => {
  for (const [name, x, z] of [
    ['north', 0, 1],
    ['east', 1, 0],
    ['south', 0, -1],
    ['west', -1, 0],
  ]) {
    const practice = new HeroPractice('rildin', 'slime', 1);
    const { match } = practice;
    const hero = match.combatants[0];
    const slime = match.combatants[1];
    // Head that way for a moment, then stand with the slime just in front.
    practice.step({ ...idle, move: { x, z } });
    practice.step(idle);
    Object.assign(slime, { x: hero.x + 1.6 * x, z: hero.z + 1.6 * z });
    const hp = slime.hp;
    const from = { x: hero.x, z: hero.z };
    practice.step({ ...idle, skill: 'q' });
    for (let i = 0; i < 12; i++) practice.step(idle);
    assert.ok(slime.hp < hp, `the slash cut the slime to the ${name}`);
    assert.ok(Math.hypot(hero.x - from.x, hero.z - from.z) < 0.5, `no backstep to the ${name}`);
  }
});
