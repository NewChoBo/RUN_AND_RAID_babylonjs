import assert from 'node:assert/strict';
import test from 'node:test';
import { hofFx, hofTurretModel } from '#content/combat/hero-fx/hof.ts';
import {
  SUMMON_NODE,
  createSummonModels,
  summonModelId,
  summonPreviewFrame,
} from '#presentation/combat/aim/summon-preview.ts';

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
const box = { foot: 0, head: 1.2, halfWidth: 0.5, halfDepth: 0.4 };
const loaded = { clips: [{ name: 'Idle', seconds: 2 }], box };
/** A hologram with every model loaded, unless `model` says otherwise. */
const frame = (options) => summonPreviewFrame({ seconds: 0, model: () => loaded, ...options });
const node = (shown) => {
  assert.equal(shown.nodes.length, 1);
  return shown.nodes[0];
};

test('a turret skill shows its turret where it will stand, moved with the drawn caster', () => {
  const shown = frame({
    aim: aim(),
    hero: 'hof',
    casterOnScreen: { x: 1.5, z: 1.75 },
    groundAt: (x, z) => x * 0.1 + z,
  });
  const turret = node(shown);
  const { color, opacity } = hofFx.skills.q.summonPreview;
  assert.equal(turret.id, SUMMON_NODE);
  assert.equal(turret.model, summonModelId(hofTurretModel('default', 0)));
  assert.equal(turret.position.x, 4.5);
  assert.equal(turret.position.z, 5.75);
  assert.ok(Math.abs(turret.position.y - (0.45 + 5.75)) < 1e-9);
  // The whole model glows in one see-through colour, held in its resting pose.
  assert.deepEqual(turret.flash, { color, amount: 1 });
  assert.equal(turret.opacity, opacity);
  assert.deepEqual(turret.pose, [{ clip: 'Idle', seconds: 0, loop: false, weight: 1 }]);
  // Its shell, scan lines and foot glow are drawn around it in the same colour.
  assert.ok(shown.draws.length > 4);
  assert.ok(shown.draws.every(({ ink }) => ink.color === color && ink.blend === 'add'));
  const shell = shown.draws.find((draw) => draw.kind === 'shape');
  assert.equal(shell.surface, 'shell');
  assert.ok(shell.size.x > 2 * box.halfWidth && shell.size.y > box.head);
  assert.ok(shown.draws.some((draw) => draw.kind === 'disc'));
  const lines = shown.draws.filter((draw) => draw.kind === 'ring');
  assert.ok(lines.length >= 10, 'scan lines climb the shell');
});

test('each turret skill shows its own turret, in the skin the outfit names', () => {
  for (const skill of [0, 1, 2])
    assert.equal(
      node(frame({ aim: aim({ skill }), hero: 'hof', outfit: 'hof/western' })).model,
      summonModelId(hofTurretModel('western', skill)),
    );
  // An outfit without turrets of its own shows the default ones.
  assert.equal(
    node(frame({ aim: aim({ skill: 1 }), hero: 'hof', outfit: 'hof/unknown' })).model,
    summonModelId(hofTurretModel('default', 1)),
  );
});

test('a point the skill cannot take turns the hologram red', () => {
  const ready = node(frame({ aim: aim(), hero: 'hof' })).flash.color;
  for (const status of ['outOfRange', 'invalidGround', 'unavailable']) {
    const shown = frame({ aim: aim({ status }), hero: 'hof' });
    assert.equal(node(shown).flash.color, '#ff727b', status);
    assert.ok(shown.draws.every(({ ink }) => ink.color === '#ff727b'));
    assert.notEqual(ready, '#ff727b');
  }
});

test('reduced motion holds the scan lines still and leaves out the sweeping band', () => {
  const heights = (shown) =>
    shown.draws.filter((draw) => draw.kind === 'ring').map(({ center }) => center.y);
  const still = (seconds) => frame({ aim: aim(), hero: 'hof', reducedMotion: true, seconds });
  assert.deepEqual(heights(still(0)), heights(still(0.7)));
  const moving = (seconds) => frame({ aim: aim(), hero: 'hof', seconds });
  assert.notDeepEqual(heights(moving(0)), heights(moving(0.1)));
  const shapes = (shown) => shown.draws.filter((draw) => draw.kind === 'shape').length;
  assert.equal(shapes(moving(0)), shapes(still(0)) + 1);
});

test('until its model has loaded, the shell stands alone at a stand-in size', () => {
  const shown = frame({ aim: aim(), hero: 'hof', model: () => undefined });
  assert.deepEqual(shown.nodes, []);
  assert.ok(shown.draws.some((draw) => draw.kind === 'shape'));
});

test('nothing shows for a skill that sets nothing down or has no point yet', () => {
  const none = (options) => assert.deepEqual(frame(options), { nodes: [], draws: [] });
  none({ aim: aim({ point: null, status: 'needTarget' }), hero: 'hof' });
  none({ aim: aim({ skill: 3, kind: 'pulse' }), hero: 'hof' });
  none({ aim: aim({ skill: undefined }), hero: 'hof' });
  none({ aim: aim(), hero: 'vallet' });
  none({ aim: aim(), hero: undefined });
});

test('without a drawn caster or ground the hologram stands on the aimed point', () => {
  assert.deepEqual(node(frame({ aim: aim(), hero: 'hof' })).position, { x: 4, y: 0, z: 6 });
});

test('a stage loads each hologram model once, as it learns of the heroes', async () => {
  const asked = [];
  const summons = createSummonModels(async (specs) => {
    asked.push(...specs.map(({ id }) => id));
    return { models: Object.fromEntries(specs.map(({ id }) => [id, loaded])) };
  });
  summons.want('hof', 'hof/western');
  summons.want('hof', 'hof/western');
  summons.want('vallet');
  assert.equal(asked.length, 3);
  await Promise.resolve();
  const id = summonModelId(hofTurretModel('western', 0));
  assert.equal(summons.model(id), loaded);
  assert.equal(summons.model(summonModelId(hofTurretModel('default', 0))), undefined);
});
