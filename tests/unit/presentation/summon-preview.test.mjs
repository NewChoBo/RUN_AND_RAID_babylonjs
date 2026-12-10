import assert from 'node:assert/strict';
import test from 'node:test';
import { hofFx, hofTurretModel } from '#content/combat/hero-fx/hof.ts';
import { AIM_SUMMON, summonPreviewDraws } from '#presentation/combat/aim/summon-preview.ts';

const aim = (overrides = {}) => ({
  kind: 'field',
  skill: 0,
  status: 'ready',
  origin: { x: 1, z: 2 },
  point: { x: 4, z: 6 },
  range: 6,
  radius: 3,
  distance: 5,
  ...overrides,
});
const params = (draws) => {
  assert.equal(draws.length, 1);
  assert.equal(draws[0].key, AIM_SUMMON);
  return draws[0].params;
};

test('a turret skill shows its turret where it will stand, moved with the drawn caster', () => {
  const draws = summonPreviewDraws({
    aim: aim(),
    hero: 'hof',
    casterOnScreen: { x: 1.5, z: 1.75 },
    groundAt: (x, z) => x * 0.1 + z,
  });
  const { model, x, y, z, color, opacity, scan } = params(draws);
  assert.equal(model, hofTurretModel('default', 0));
  assert.equal(x, 4.5);
  assert.equal(z, 5.75);
  assert.ok(Math.abs(y - (0.45 + 5.75)) < 1e-9);
  assert.equal(color, hofFx.skills.q.summonPreview.color);
  assert.equal(opacity, hofFx.skills.q.summonPreview.opacity);
  assert.equal(scan, true);
  // Other renderers draw a ring at its feet in the same colour.
  assert.equal(draws[0].fallback[0].kind, 'ring');
  assert.equal(draws[0].fallback[0].ink.color, color);
});

test('each turret skill shows its own turret, in the skin the outfit names', () => {
  for (const skill of [0, 1, 2])
    assert.equal(
      params(summonPreviewDraws({ aim: aim({ skill }), hero: 'hof', outfit: 'hof/western' })).model,
      hofTurretModel('western', skill),
    );
  // An outfit without turrets of its own shows the default ones.
  assert.equal(
    params(summonPreviewDraws({ aim: aim({ skill: 1 }), hero: 'hof', outfit: 'hof/unknown' }))
      .model,
    hofTurretModel('default', 1),
  );
});

test('a point the skill cannot take turns the hologram red', () => {
  const ready = params(summonPreviewDraws({ aim: aim(), hero: 'hof' })).color;
  for (const status of ['outOfRange', 'invalidGround', 'unavailable']) {
    const { color } = params(summonPreviewDraws({ aim: aim({ status }), hero: 'hof' }));
    assert.equal(color, '#ff727b', status);
    assert.notEqual(color, ready);
  }
});

test('reduced motion holds the scan lines still', () => {
  const { scan } = params(summonPreviewDraws({ aim: aim(), hero: 'hof', reducedMotion: true }));
  assert.equal(scan, false);
});

test('nothing shows for a skill that sets nothing down or has no point yet', () => {
  const none = (options) => assert.deepEqual(summonPreviewDraws(options), []);
  none({ aim: aim({ point: null, status: 'needTarget' }), hero: 'hof' });
  none({ aim: aim({ skill: 3, kind: 'pulse' }), hero: 'hof' });
  none({ aim: aim({ skill: undefined }), hero: 'hof' });
  none({ aim: aim(), hero: 'vallet' });
  none({ aim: aim(), hero: undefined });
});

test('without a drawn caster or ground the hologram stands on the aimed point', () => {
  const { x, y, z } = params(summonPreviewDraws({ aim: aim(), hero: 'hof' }));
  assert.deepEqual({ x, y, z }, { x: 4, y: 0, z: 6 });
});
