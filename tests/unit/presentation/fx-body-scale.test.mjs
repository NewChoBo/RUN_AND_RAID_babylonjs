import assert from 'node:assert/strict';
import test from 'node:test';
import {
  fxBodyScale,
  fxObjectiveBody,
  standardFxBody,
  unitFxBodyScale,
} from '#presentation/combat/effects/body-scale.ts';
import { sampleBurnFlames } from '#presentation/combat/effects/status/burn-flames.ts';
import { monsterKinds } from '#game/monsters/monster-kinds.ts';
import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import { heroKit } from '#game/heroes/hero-id.ts';
import { WAGON_BODY } from '#game/structures/wagon.ts';
import { wagonTarget } from '#game/raid/arena/wagon.ts';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';

const kingSlime = {
  height: monsterKinds.kingSlime.bodyHeight,
  radius: monsterKinds.kingSlime.bodyRadius,
};

test('a hero’s body and a body of no size keep status effects at their authored size', () => {
  assert.deepEqual(fxBodyScale(undefined), unitFxBodyScale);
  assert.deepEqual(fxBodyScale(standardFxBody), unitFxBodyScale);
  // A body smaller than a hero's does not shrink them.
  assert.deepEqual(fxBodyScale({ height: 0.8, radius: 0.3 }), unitFxBodyScale);
});

test('a big body widens and raises status effects with its radius and height', () => {
  const scale = fxBodyScale(kingSlime);
  assert.equal(scale.around, kingSlime.radius / standardFxBody.radius);
  assert.equal(scale.up, kingSlime.height / standardFxBody.height);
  assert.ok(scale.size > 1);
});

test('burn flames on a hero’s body stay as they were authored', () => {
  const { burn } = heroFx(heroKit('flare'));
  const still = sampleBurnFlames('flare', 0, true, fxBodyScale(standardFxBody));
  assert.deepEqual(still.ember, burn.ember);
  assert.equal(still.ignition.width, burn.ignition.width[0]);
  assert.deepEqual(still.flames, [
    {
      x: 0,
      y: burn.tongues.baseHeight + 0.5 * burn.tongues.lift,
      z: 0,
      width: burn.tongues.width[1],
      height: burn.tongues.height[1],
      rotation: 0,
      opacity: burn.tongues.opacity,
    },
  ]);
  for (const age of [0, 0.1, 0.7])
    for (const reducedMotion of [false, true])
      assert.deepEqual(
        sampleBurnFlames('flare', age, reducedMotion, fxBodyScale(standardFxBody)),
        sampleBurnFlames('flare', age, reducedMotion),
      );
});

test('burn flames on a big body stand wider, higher and larger', () => {
  const small = sampleBurnFlames('flare', 0.1, false);
  const big = sampleBurnFlames('flare', 0.1, false, fxBodyScale(kingSlime));
  const out = (flame) => Math.hypot(flame.x, flame.z);
  small.flames.forEach((flame, index) => {
    const grown = big.flames[index];
    assert.ok(out(grown) > out(flame));
    assert.ok(grown.y > flame.y);
    assert.ok(grown.width > flame.width && grown.height > flame.height);
    assert.equal(grown.opacity, flame.opacity);
  });
  assert.ok(big.ember.height > small.ember.height);
  assert.ok(big.ember.diameter > small.ember.diameter);
  assert.ok(big.ignition.width > small.ignition.width);
});

test('a burn on the raid wagon grows around the wagon and its rider', () => {
  const wagon = raidEffectSpace.objectiveBody(wagonTarget.id);
  assert.deepEqual(
    wagon,
    fxObjectiveBody({
      radius: Math.min(WAGON_BODY.halfWidth, WAGON_BODY.halfDepth),
      height: WAGON_BODY.height,
    }),
  );
  assert.ok(WAGON_BODY.height > standardFxBody.height);
  assert.ok(wagon.scale.around > 1 && wagon.scale.up > 1 && wagon.scale.size > 1);
  // A runner is a combatant: its burn follows its own body, not an objective's.
  assert.equal(raidEffectSpace.objectiveBody(0), undefined);
  const small = sampleBurnFlames('flare', 0.1, false);
  const big = sampleBurnFlames('flare', 0.1, false, wagon.scale);
  big.flames.forEach((flame, index) => {
    assert.ok(flame.y > small.flames[index].y);
    assert.ok(flame.width > small.flames[index].width);
    assert.ok(flame.height > small.flames[index].height);
  });
  assert.ok(wagon.floor + big.ember.height > small.ember.height);
});
