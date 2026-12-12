import assert from 'node:assert/strict';
import test from 'node:test';
import { hitBursts, hitBurstWeights } from '#content/combat/hit-burst.ts';
import { fxLifeTicks } from '#content/combat/hero-fx/types.ts';
import { hitBurstTicks, sampleHitBurst } from '#presentation/combat/effects/hit-burst.ts';

const burst = (fields = {}) => ({
  seed: 11,
  ageTicks: 3,
  scale: 1,
  coreOnly: false,
  tint: { color: '#ffffff', opacity: 1 },
  ...fields,
});
const kinds = Object.keys(hitBursts);
const heaviest = hitBurstWeights.attack.ultimate * hitBurstWeights.impact.heavy;

/** The way a piece is going, from its tail to its head: 0 is the way the hit went. */
const heading = ({ points }) => {
  const [tail, head] = [points[0], points.at(-1)];
  return Math.atan2(head.side - tail.side, head.ahead - tail.ahead);
};

/** The pieces of many hits of a kind, each `ageTicks` after it landed. */
function manyPieces(kind, ageTicks, scale = 1) {
  const pieces = [];
  for (let seed = 1; seed <= 60; seed++)
    pieces.push(...sampleHitBurst(hitBursts[kind], burst({ seed, ageTicks, scale })).pieces);
  return pieces;
}

test('a hit burst comes from its seed alone', () => {
  for (const kind of kinds) {
    const first = sampleHitBurst(hitBursts[kind], burst());
    assert.deepEqual(sampleHitBurst(hitBursts[kind], burst()), first, kind);
    assert.notDeepEqual(sampleHitBurst(hitBursts[kind], burst({ seed: 12 })), first, kind);
  }
  assert.deepEqual(sampleHitBurst(hitBursts.slash, burst({ ageTicks: -1 })), { pieces: [] });
});

test('the pieces leave mostly the way the hit went', () => {
  for (const kind of kinds) {
    const pieces = manyPieces(kind, 3);
    assert.ok(pieces.length > 60, kind);
    let ahead = 0;
    let side = 0;
    for (const { points } of pieces) {
      ahead += points.at(-1).ahead;
      side += points.at(-1).side;
    }
    assert.ok(ahead > 0, kind);
    // Away from whoever struck, not off to one side.
    assert.ok(ahead > 2 * Math.abs(side), `${kind}: ${ahead} ahead, ${side} aside`);
  }
});

test('the way of the hit is a leaning, never a wedge: pieces scatter, and some fly off it', () => {
  for (const kind of kinds) {
    const headings = manyPieces(kind, 2).map(heading);
    const mean = headings.reduce((sum, value) => sum + value, 0) / headings.length;
    const deviation = Math.sqrt(
      headings.reduce((sum, value) => sum + (value - mean) ** 2, 0) / headings.length,
    );
    assert.ok(deviation > 0.25, `${kind}: spread ${deviation}`);
    // Sideways or back: a few, never most.
    const off = headings.filter((value) => Math.abs(value) > Math.PI / 2).length / headings.length;
    assert.ok(off > 0.03 && off < 0.4, `${kind}: ${off} off the way`);
  }
  // Within one burst no two neighbours are the same angle apart.
  const angles = sampleHitBurst(hitBursts.physical, burst({ ageTicks: 3, scale: heaviest }))
    .pieces.map(heading)
    .sort((a, b) => a - b);
  const gaps = angles.slice(1).map((angle, index) => angle - angles[index]);
  assert.ok(Math.max(...gaps) > 2 * Math.min(...gaps));
});

test('the main pieces of one burst share its spread instead of bunching where chance puts them', () => {
  for (const kind of kinds) {
    const { spread } = hitBursts[kind].spray;
    const spans = [];
    for (let seed = 1; seed <= 200; seed++) {
      const angles = sampleHitBurst(hitBursts[kind], burst({ seed, ageTicks: 3 }))
        .pieces.filter(({ stray }) => !stray)
        .map(heading);
      if (angles.length >= 3) spans.push((Math.max(...angles) - Math.min(...angles)) / spread);
    }
    spans.sort((a, b) => a - b);
    // Hardly any burst keeps its pieces to a narrow part of its spread.
    assert.ok(spans[Math.floor(spans.length / 20)] > 0.8, `${kind}: ${spans[10]}`);
  }
  // Ice shards, most of all: the solid pieces read as a clump when they do.
  const shards = [];
  for (let seed = 1; seed <= 200; seed++) {
    const angles = sampleHitBurst(hitBursts.ice, burst({ seed, ageTicks: 3 }))
      .pieces.filter(({ stray }) => !stray)
      .map(heading);
    if (angles.length >= 3)
      shards.push((Math.max(...angles) - Math.min(...angles)) / hitBursts.ice.spray.spread);
  }
  assert.ok(Math.min(...shards) > 0.5);
});

test('pieces come in three sizes, the smallest most often', () => {
  const sizes = manyPieces('ice', 3).map(({ size }) => size);
  const count = (size) => sizes.filter((value) => Math.abs(value - size) < 1e-9).length;
  assert.ok(count(1) > 0 && count(0.62) > count(1) && count(0.36) > count(1));
  // The pieces themselves are of uneven lengths.
  const lengths = manyPieces('arrow', 2).map(({ length }) => length);
  assert.ok(Math.max(...lengths) > 2 * Math.min(...lengths));
});

test('a burst peaks in its first quarter and is gone within a short element', () => {
  for (const kind of kinds) {
    const style = hitBursts[kind];
    for (const scale of [
      hitBurstWeights.attack.basic * hitBurstWeights.impact.repeated,
      heaviest,
    ]) {
      const end = hitBurstTicks(style, scale);
      assert.ok(end <= fxLifeTicks.brief, kind);
      assert.deepEqual(
        sampleHitBurst(style, burst({ ageTicks: end, scale })),
        { pieces: [] },
        kind,
      );
      const coreEnd = hitBurstTicks({ core: style.core, spray: { lifeTicks: 0 } }, scale);
      const open = sampleHitBurst(style, burst({ ageTicks: coreEnd / 4, scale })).core;
      assert.ok(Math.abs(open.width - scale * style.core.width[1]) < 1e-9, kind);
      const start = sampleHitBurst(style, burst({ ageTicks: 0, scale })).core;
      assert.ok(start.opacity >= open.opacity, kind);
    }
  }
});

test('a basic attack bursts smaller than a skill, and an ultimate the biggest', () => {
  const at = (attack) =>
    sampleHitBurst(hitBursts.slash, burst({ ageTicks: 1, scale: hitBurstWeights.attack[attack] }));
  const [basic, skill, ultimate] = ['basic', 'skill', 'ultimate'].map(at);
  assert.ok(basic.core.width < skill.core.width && skill.core.width < ultimate.core.width);
  assert.ok(basic.mark.width < ultimate.mark.width);
  const count = (scale) => manyPieces('slash', 2, scale).length;
  assert.ok(count(hitBurstWeights.attack.basic) < count(hitBurstWeights.attack.ultimate));
});

test('with reduced motion only the core shows, open from the start', () => {
  for (const kind of kinds) {
    const style = hitBursts[kind];
    const still = sampleHitBurst(style, burst({ ageTicks: 0, coreOnly: true }));
    assert.deepEqual(Object.keys(still).sort(), ['core', 'pieces'], kind);
    assert.deepEqual(still.pieces, [], kind);
    assert.equal(still.core.width, style.core.width[1], kind);
  }
  // A tint fades all of it alike.
  const faint = sampleHitBurst(
    hitBursts.fire,
    burst({ ageTicks: 1, tint: { color: '#fff', opacity: 0.5 } }),
  );
  const full = sampleHitBurst(hitBursts.fire, burst({ ageTicks: 1 }));
  assert.ok(Math.abs(faint.core.opacity - full.core.opacity / 2) < 1e-9);
  assert.ok(Math.abs(faint.mark.opacity - full.mark.opacity / 2) < 1e-9);
});
