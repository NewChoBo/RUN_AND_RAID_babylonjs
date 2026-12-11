import assert from 'node:assert/strict';
import test from 'node:test';
import { burstStrays, whirlStrays } from '#content/combat/stray-strokes.ts';
import { combatAccentDraws } from '#presentation/combat/effects/combat-accent-draws.ts';
import { sampleStrayStrokes } from '#presentation/combat/effects/stray-strokes.ts';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';

// A chase camera behind and above the road.
const camera = { eye: { x: 0, y: 6, z: -40 }, look: { x: 0, y: 1, z: -25 } };

const lengthOf = ({ points }) =>
  points
    .slice(1)
    .reduce((sum, to, i) => sum + Math.hypot(to.x - points[i].x, to.z - points[i].z), 0);

test('stray strokes are the same on every draw of a tick and gone when their life is over', () => {
  const first = sampleStrayStrokes(burstStrays, 41, 3, 2);
  assert.deepEqual(sampleStrayStrokes(burstStrays, 41, 3, 2), first);
  assert.ok(first.length > 0);
  assert.notDeepEqual(sampleStrayStrokes(burstStrays, 42, 3, 2), first);
  assert.deepEqual(sampleStrayStrokes(burstStrays, 41, 3, -1), []);
  assert.deepEqual(sampleStrayStrokes(burstStrays, 41, 3, burstStrays.lifeTicks), []);
});

test('stray strokes are uneven: mixed sizes, uneven spacing, their own bends and some gaps', () => {
  const lengths = [];
  const gaps = [];
  let whole = 0;
  let pieces = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const strokes = sampleStrayStrokes(burstStrays, seed, 3, 2.5, 12);
    const angles = strokes
      .map(({ points }) => Math.atan2(points[0].x, points[0].z))
      .sort((a, b) => a - b);
    for (let i = 1; i < angles.length; i++) gaps.push(angles[i] - angles[i - 1]);
    for (const stroke of strokes) {
      lengths.push(lengthOf(stroke));
      if (stroke.points.length === 4) whole++;
      else pieces++;
      // A stroke stays near the edge it left and inside its reach.
      for (const { x, z } of stroke.points) {
        const distance = Math.hypot(x, z);
        assert.ok(distance > 3 * 0.8 && distance < 3 * 1.9, `distance ${distance}`);
      }
      assert.ok(stroke.opacity > 0 && stroke.opacity <= burstStrays.opacity);
    }
  }
  const spread = (values) => Math.max(...values) / Math.min(...values.filter((v) => v > 1e-3));
  // The longest strokes are several times the shortest, and no two neighbours sit evenly apart.
  assert.ok(spread(lengths) > 4, `length spread ${spread(lengths)}`);
  assert.ok(spread(gaps) > 3, `gap spread ${spread(gaps)}`);
  assert.ok(whole > 0 && pieces > 0);
});

test('a spin flings its strokes along the turn, a burst sends them outward', () => {
  const along = (style) => {
    let sum = 0;
    let count = 0;
    for (let seed = 1; seed <= 30; seed++)
      for (const { points } of sampleStrayStrokes(style, seed, 3, 1)) {
        const [from] = points;
        const to = points.at(-1);
        const radial = Math.hypot(to.x, to.z) - Math.hypot(from.x, from.z);
        sum += Math.abs(radial) / Math.hypot(to.x - from.x, to.z - from.z);
        count++;
      }
    return sum / count;
  };
  assert.ok(along(burstStrays) > 0.8);
  assert.ok(along(whirlStrays) < 0.6);
});

test('a burst puts its strokes on the frame as beams, and reduced motion draws none', () => {
  const match = new RaidMatch(['flare', 'hammer', 'longshot', 'jade']);
  for (let i = 0; i < 30; i++) match.step();
  assert.ok(match.cast(0, 1));
  match.step();
  match.step();
  const scene = {
    view: match,
    subtick: 0,
    positions: match.combatants,
    height: () => 0,
    camera,
    reducedMotion: false,
    groundTick: match.tick,
    groundPointAfter: raidEffectSpace.groundPointAfter,
  };
  // Flare W also raises a dome over the blast; the strokes are the beams.
  const strokes = (frame) => combatAccentDraws(frame).filter(({ kind }) => kind === 'beam');
  const draws = strokes(scene);
  assert.ok(draws.length >= 4);
  const { radius } = match.skillRange(0, 1);
  const [caster] = match.combatants;
  for (const draw of draws) {
    assert.equal(draw.ink.blend, 'add');
    assert.ok(draw.width > 0 && draw.width <= burstStrays.width);
    // Around the edge of the hit: near the radius, never deep inside it.
    const distance = Math.hypot(draw.from.x - caster.x, draw.from.z - caster.z);
    assert.ok(distance > radius * 0.6 && distance < radius * 2, `distance ${distance}`);
  }
  assert.deepEqual(strokes({ ...scene, reducedMotion: true }), []);
  for (let i = 0; i < burstStrays.lifeTicks + 2; i++) match.step();
  assert.deepEqual(strokes({ ...scene, groundTick: match.tick }), []);
});

test('a burst is laid on the road a little ahead of its caster and falls behind with it', async () => {
  const { isSelfBurst, groundPulseCenter, visibleActionEffect } =
    await import('#presentation/combat/effects/action-effects.ts');
  const { heroSkill } = await import('../../../src/game/heroes/hero-catalog.ts');
  const { burstLeadTicks } = await import('#content/combat/hero-fx/types.ts');
  /** Where the effect of a skill is drawn `ticks` after its cast, and where it was cast. */
  const centre = (hero, skill, ticks) => {
    const match = new RaidMatch([hero, 'hammer', 'longshot', 'jade']);
    for (let i = 0; i < 30; i++) match.step();
    const [caster] = match.combatants;
    caster.rage = 100;
    const rival = match.combatants.find(({ team }) => team !== caster.team);
    const aimed = heroSkill(hero, skill).kind === 'pulse' ? undefined : { x: rival.x, z: rival.z };
    assert.ok(match.cast(0, skill, aimed), hero + ' casts');
    const start = { x: caster.x, z: caster.z };
    const castTick = match.tick;
    // Far enough for a windup to end.
    for (let i = 0; i <= ticks; i++) match.step();
    const cue = match.actions.find((action) => action.slot === 0 && action.skill === skill);
    const effect = visibleActionEffect(match, cue, castTick + ticks);
    assert.ok(effect, hero + ' effect is visible');
    const at = groundPulseCenter(effect, castTick + ticks, raidEffectSpace.groundPointAfter, 30);
    return { cue, at, start };
  };
  const grown = burstLeadTicks;
  // Ahead of Flare at first, on her a moment later, behind her afterwards.
  const early = centre('flare', 1, 0);
  assert.ok(isSelfBurst(early.cue));
  assert.ok(early.at.z > early.start.z);
  const full = centre('flare', 1, grown);
  assert.ok(Math.abs(full.at.z - full.start.z) < 1e-9);
  const late = centre('flare', 1, grown + 6);
  assert.ok(late.at.z < late.start.z);
  // It never leaves its line on the road.
  assert.equal(early.at.x, early.start.x);
  // Frozen ground forms where Froze stands when her windup ends, with no lead.
  const froze = centre('froze', 3, 21);
  assert.ok(!isSelfBurst(froze.cue));
  assert.deepEqual(froze.at, froze.cue.impactOrigin);
  // An aimed field is a place on the ground, not a burst around the caster.
  assert.ok(!isSelfBurst(centre('flare', 3, 0).cue));
});

test('a cast aura winds ribbons around its caster and is gone when its life is over', async () => {
  const { sampleCastAura } = await import('#presentation/combat/effects/status/cast-aura.ts');
  const { flareFx } = await import('#content/combat/hero-fx/flare.ts');
  const style = flareFx.skills.e.castAura;
  const early = sampleCastAura(style, 9, 2);
  assert.equal(early.length, style.ribbons);
  assert.deepEqual(sampleCastAura(style, 9, 2), early);
  assert.deepEqual(sampleCastAura(style, 9, style.ticks), []);
  assert.deepEqual(sampleCastAura(style, 9, -1), []);
  const spans = [];
  for (const age of [2, 6, 10, 14])
    for (const { points, opacity } of sampleCastAura(style, 9, age)) {
      assert.ok(opacity > 0 && opacity <= style.opacity);
      for (const { x, y, z } of points) {
        // Around the body: within reach of the caster and between the knees and above the head.
        const distance = Math.hypot(x, z);
        assert.ok(distance > 0.5 * style.radius && distance < 1.2 * style.radius);
        assert.ok(y > 0 && y < style.height[1] + 1.2, `height ${y}`);
      }
      const [tail] = points;
      const head = points.at(-1);
      if (age === 10) spans.push(Math.hypot(head.x - tail.x, head.z - tail.z));
    }
  // The ribbons are not copies of one another.
  assert.ok(Math.max(...spans) - Math.min(...spans) > 0.05);
  // A ribbon has turned on between two moments.
  const later = sampleCastAura(style, 9, 6);
  assert.notDeepEqual(later[0].points.at(-1), early[0].points.at(-1));
});

test('Flare E wraps Flare in its cast aura while the cast is fresh', () => {
  const match = new RaidMatch(['flare', 'hammer', 'longshot', 'jade']);
  for (let i = 0; i < 30; i++) match.step();
  const [flare] = match.combatants;
  const rival = match.combatants.find(({ team }) => team !== flare.team);
  assert.ok(match.cast(0, 2, rival.slot));
  for (let i = 0; i < 4; i++) match.step();
  const scene = {
    view: match,
    subtick: 0,
    positions: match.combatants,
    height: () => 0,
    camera,
    reducedMotion: false,
    groundTick: match.tick,
    groundPointAfter: raidEffectSpace.groundPointAfter,
  };
  const near = (draw) => Math.hypot(draw.from.x - flare.x, draw.from.z - flare.z) < 1.5;
  const aura = combatAccentDraws(scene).filter(near);
  assert.ok(aura.length >= 12, `beams ${aura.length}`);
  assert.ok(aura.every(({ kind, ink }) => kind === 'beam' && ink.blend === 'add'));
  for (let i = 0; i < 20; i++) match.step();
  assert.equal(combatAccentDraws({ ...scene, groundTick: match.tick }).filter(near).length, 0);
});

test('a dash leaves a wake that keeps clear of the body and changes line by line', async () => {
  const { sampleDashWake } = await import('#presentation/combat/effects/motion/dash-wake.ts');
  const { defaultDashWake } = await import('#content/combat/dash-wake.ts');
  const style = defaultDashWake;
  const wake = sampleDashWake(style, 5, 4, 12, 20);
  assert.equal(wake.length, 2 + style.lines.count);
  assert.deepEqual(sampleDashWake(style, 5, 4, 12, 20), wake);
  for (const streak of wake) {
    // Behind the mover, to one side of its own line, and never drawn backwards.
    assert.ok(streak.near > 0 && streak.far > streak.near);
    assert.ok(Math.abs(streak.side) >= 0.25, `side ${streak.side}`);
    assert.ok(streak.opacity >= 0 && streak.opacity <= 1 && streak.width > 0);
  }
  // The pair of long streaks covers the path just travelled, up to its limit.
  const [left, right] = wake;
  assert.equal(left.side, -right.side);
  assert.ok(Math.abs(left.far - left.near - 20 * style.streak.seconds) < 1e-9);
  assert.ok(sampleDashWake(style, 5, 4, 12, 200)[0].far - 0.3 <= style.streak.maxLength + 1e-9);
  // It comes up at the start, dies toward the end, and is gone outside the dash.
  assert.ok(sampleDashWake(style, 5, 0, 12, 20)[0].opacity < left.opacity);
  assert.ok(sampleDashWake(style, 5, 11, 12, 20)[0].opacity < left.opacity);
  assert.deepEqual(sampleDashWake(style, 5, 12, 12, 20), []);
  assert.deepEqual(sampleDashWake(style, 5, -1, 12, 20), []);
  // The lines do not all change on the same tick, and they differ in length.
  const lengths = wake.slice(2).map(({ near, far }) => far - near);
  assert.ok(Math.max(...lengths) > 1.3 * Math.min(...lengths));
  const changed = (from, to) =>
    sampleDashWake(style, 5, to, 30, 20)
      .slice(2)
      .filter((line, index) => line.side !== sampleDashWake(style, 5, from, 30, 20)[index + 2].side)
      .length;
  assert.ok(changed(8, 9) < style.lines.count);
  assert.ok(changed(8, 8 + 2 * style.lines.lifeTicks) > 0);
});

test('Kaiken E leaves its wake behind Kaiken while the dash lasts', async () => {
  const { heroSkill } = await import('../../../src/game/heroes/hero-catalog.ts');
  const match = new RaidMatch(['kaiken', 'hammer', 'longshot', 'jade']);
  for (let i = 0; i < 30; i++) match.step();
  const [kaiken] = match.combatants;
  const rival = match.combatants.find(({ team }) => team !== kaiken.team);
  const { kind } = heroSkill('kaiken', 2);
  const aim =
    kind === 'direction'
      ? { dx: 0, dz: 1 }
      : kind === 'pulse'
        ? undefined
        : { x: rival.x, z: rival.z };
  assert.ok(match.cast(0, 2, aim), 'Kaiken casts E as a ' + kind);
  let seen = 0;
  for (let i = 0; i < 20 && seen === 0; i++) {
    match.step();
    if (!kaiken.dash) continue;
    const draws = combatAccentDraws({
      view: match,
      subtick: 0,
      positions: match.combatants,
      height: () => 0,
      camera,
      reducedMotion: false,
      groundTick: match.tick,
      groundPointAfter: raidEffectSpace.groundPointAfter,
    });
    const { from, to } = kaiken.dash;
    const along = (point) =>
      (point.x - kaiken.x) * (to.x - from.x) + (point.z - kaiken.z) * (to.z - from.z);
    const wake = draws.filter(({ kind, from: start }) => kind === 'beam' && along(start) < 0);
    seen = wake.length;
    // Every piece of the wake lies behind Kaiken along the dash.
    assert.ok(wake.every((draw) => along(draw.to) < along(draw.from)));
  }
  assert.ok(seen >= 6, `wake beams ${seen}`);
});

test('a slash arc is drawn in along the cut, stands, and wears away from where it began', async () => {
  const { sampleSlashArc } = await import('#presentation/combat/effects/motion/slash-arc.ts');
  const { defaultSlashArc } = await import('#content/combat/slash-arc.ts');
  const style = defaultSlashArc;
  const span = ([main]) => [main.points[0].along, main.points.at(-1).along];
  const early = sampleSlashArc(style, 3, 0.5, 3, 2);
  const full = sampleSlashArc(style, 3, 3, 3, 2);
  const late = sampleSlashArc(style, 3, 6.5, 3, 2);
  assert.deepEqual(sampleSlashArc(style, 3, 3, 3, 2), full);
  // The leading end runs ahead first; the start is eaten later.
  assert.equal(span(early)[0], 0);
  assert.ok(span(early)[1] < 1);
  assert.deepEqual(span(full), [0, 1]);
  assert.ok(span(late)[0] > 0.3 && span(late)[1] === 1);
  assert.ok(late[0].opacity < full[0].opacity);
  assert.deepEqual(sampleSlashArc(style, 3, style.ticks, 3, 2), []);
  assert.deepEqual(sampleSlashArc(style, 3, -1, 3, 2), []);
  const [main, ...echoes] = full;
  assert.equal(full.length, style.layers);
  // A crescent: a point at each end, widest in the middle, at the reach of the hit.
  const widths = main.points.map(({ width }) => width);
  assert.ok(widths[0] < 0.01 && widths.at(-1) < 0.01);
  assert.ok(Math.abs(Math.max(...widths) - style.thickness) < 0.02);
  for (const { ahead, right, up } of main.points)
    assert.ok(
      Math.abs(Math.hypot(ahead, right, up - style.height) - 3 * style.reachInRadii) < 1e-9,
    );
  // Echoes are thinner and dimmer, and no two lie on the same curve.
  for (const echo of echoes) {
    assert.ok(Math.max(...echo.points.map(({ width }) => width)) < 0.5 * style.thickness);
    assert.ok(echo.opacity < main.opacity);
  }
  const middle = (layer) => layer.points[Math.floor(layer.points.length / 2)];
  assert.notDeepEqual(middle(echoes[0]), middle(echoes[1]));
  // The other hand cuts the other way.
  const mirrored = sampleSlashArc(style, 3, 0.5, 3, 2, -1);
  assert.ok(early[0].points[0].right * mirrored[0].points[0].right < 0);
});

test('a skill that cuts draws its arc in front of the cutter; a basic attack draws none', async () => {
  const { heroSkill } = await import('../../../src/game/heroes/hero-catalog.ts');
  const match = new RaidMatch(['rildin', 'hammer', 'longshot', 'jade']);
  for (let i = 0; i < 30; i++) match.step();
  const [rildin] = match.combatants;
  const scene = () => ({
    view: match,
    subtick: 0,
    positions: match.combatants,
    height: () => 0,
    camera,
    reducedMotion: false,
    groundTick: match.tick,
    groundPointAfter: raidEffectSpace.groundPointAfter,
  });
  assert.equal(combatAccentDraws(scene()).length, 0);
  assert.equal(heroSkill('rildin', 0).kind, 'pulse');
  assert.ok(match.cast(0, 0));
  match.step();
  match.step();
  const cue = match.actions.find((action) => action.slot === 0 && action.skill === 0);
  // Each crescent is one unbroken ribbon: a soft halo and a thin core, never a row of beams.
  const arc = combatAccentDraws(scene()).filter(
    ({ kind, offsets }) => kind === 'polyline' && offsets,
  );
  assert.ok(arc.length >= 2 && arc.length % 2 === 0, `ribbons ${arc.length}`);
  for (const { points, offsets, ink } of arc) {
    assert.equal(ink.blend, 'add');
    // Pointed at both ends.
    for (const end of [offsets[0], offsets.at(-1)])
      assert.ok(Math.hypot(end.x, end.y, end.z) < 0.02);
    for (const point of points) {
      // Out in front, about the reach of the hit: an echo may stand a little farther out.
      const distance = Math.hypot(point.x - rildin.x, point.z - rildin.z);
      assert.ok(distance <= 1.22 * cue.footprint.radius + 1e-6, `distance ${distance}`);
      assert.ok(point.z > rildin.z - 0.5);
    }
  }
});

test('Kaiken Q flies as one shallow white crescent with thin speed lines', async () => {
  const match = new RaidMatch(['kaiken', 'hammer', 'longshot', 'jade']);
  for (let i = 0; i < 30; i++) match.step();
  const scene = () => ({
    view: match,
    subtick: 0,
    positions: match.combatants,
    height: () => 0,
    camera,
    reducedMotion: false,
    groundTick: match.tick,
    groundPointAfter: raidEffectSpace.groundPointAfter,
  });
  assert.ok(match.cast(0, 0, { dx: -0.6, dz: 0.8 }));
  let flying;
  for (let i = 0; i < 30 && !flying; i++) {
    match.step();
    [flying] = match.projectiles;
  }
  assert.ok(flying, 'the blade is in flight');
  for (let i = 0; i < 3; i++) match.step();
  const [blade] = match.projectiles;
  const draws = combatAccentDraws(scene());
  const ribbons = draws.filter(({ kind, offsets }) => kind === 'polyline' && offsets);
  const beams = draws.filter(({ kind }) => kind === 'beam');
  const wake = ribbons.filter(({ ink }) => ink.color === '#bfd6ff');
  const faces = ribbons.filter(({ ink }) => ink.color === '#ffffff');
  assert.equal(faces.length, 2);
  assert.ok(wake.length > 1);
  for (const [i, band] of wake.entries()) {
    const mid = Math.floor(band.points.length / 2);
    const front = band.points[mid];
    const previous = (wake[i - 1] ?? faces[0]).points[mid];
    assert.ok((previous.x - front.x) * blade.dx + (previous.z - front.z) * blade.dz > 0);
    assert.ok(band.ink.opacity < (wake[i - 1] ?? faces[0]).ink.opacity);
    assert.equal(band.offsets[0].z, 0);
  }
  // It gives off a little light: one soft halo on the blade and one patch on the ground under it.
  const halo = draws.filter(({ kind }) => kind === 'sprite');
  const patch = draws.filter(({ kind }) => kind === 'disc');
  assert.equal(halo.length, 1);
  assert.equal(patch.length, 1);
  assert.deepEqual([halo[0].center.x, halo[0].center.z], [blade.x, blade.z]);
  assert.deepEqual([patch[0].center.x, patch[0].center.z], [blade.x, blade.z]);
  assert.ok(patch[0].center.y < 0.1 && halo[0].center.y > 1);
  for (const { ink } of [...halo, ...patch]) {
    assert.deepEqual([ink.pattern, ink.blend], ['halo', 'add']);
    assert.equal(ink.color, '#ffffff');
    // Faint: the blade is the light, not the glow.
    assert.ok(ink.opacity > 0.1 && ink.opacity <= 0.6, `glow ${ink.opacity}`);
  }
  for (const { points, offsets, ink } of faces) {
    const mid = Math.floor(points.length / 2);
    const first = points[0];
    const last = points.at(-1);
    const span = Math.hypot(last.x - first.x, last.z - first.z);
    assert.ok(Math.abs(span - 2 * blade.attack.flight.contact.halfWidth) < 1e-6);
    const dx = points[mid].x + offsets[mid].x - (first.x + last.x) / 2;
    const dz = points[mid].z + offsets[mid].z - (first.z + last.z) / 2;
    const sag = dx * blade.dx + dz * blade.dz;
    assert.ok(sag > 0 && sag < 0.8);
    assert.ok(Math.abs(dx * blade.dz - dz * blade.dx) < 1e-6);
    assert.equal(ink.color, '#ffffff');
    assert.ok(offsets[mid].z > 0 && offsets[0].z === 0 && offsets.at(-1).z === 0);
  }
  assert.ok(faces[1].offsets[16].z < faces[0].offsets[16].z);
  // Everything else is a thin speed line running straight back from the blade.
  assert.ok(beams.length >= 6, `beams ${beams.length}`);
  for (const { from, to, width } of beams) {
    assert.ok(width <= 0.03, `line width ${width}`);
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    assert.ok(Math.abs(dx * blade.dz - dz * blade.dx) < 0.01);
    assert.ok(dx * blade.dx + dz * blade.dz < 0);
  }
});

test('Kaiken W sends one partly buried crescent along each of its three lanes', () => {
  const match = new RaidMatch(['kaiken', 'hammer', 'longshot', 'jade']);
  for (let i = 0; i < 30; i++) match.step();
  assert.ok(match.cast(0, 1, { dx: 0.6, dz: 0.8 }));
  for (let i = 0; i < 30 && !match.projectiles.length; i++) match.step();
  assert.equal(match.projectiles.length, 3);
  const bladesAt = (subtick = 0) =>
    combatAccentDraws({
      view: match,
      subtick,
      positions: match.combatants,
      height: () => 0,
      camera,
      reducedMotion: false,
      groundTick: match.tick,
      groundPointAfter: raidEffectSpace.groundPointAfter,
    }).filter((draw) => draw.kind === 'polyline' && draw.offsets);
  const sheets = bladesAt();
  assert.equal(sheets.length, 6);
  for (const [index, { points, offsets, ink }] of sheets.entries()) {
    const shot = match.projectiles[Math.floor(index / 2)];
    const width = (i) => Math.abs(offsets[i].x * shot.dz - offsets[i].z * shot.dx) * 4;
    const ground = points.findIndex(({ y }) => y >= 0);
    const halfHeight = points.at(-1).y / 2;
    const shoulder = points.findIndex(({ y }) => y >= halfHeight);
    assert.ok(width(ground) > 0.9 && width(shoulder) < 0.55 * width(ground));
    assert.equal(ink.color, '#ffffff');
    assert.ok(points[0].y < 0 && points.at(-1).y > 2);
    const mid = Math.floor(points.length / 2);
    assert.ok(Math.hypot(offsets[mid].x, offsets[mid].z) > 0);
    const tip = points.at(-1);
    const dx = points[mid].x - offsets[mid].x - tip.x;
    const dz = points[mid].z - offsets[mid].z - tip.z;
    const sag = dx * shot.dx + dz * shot.dz;
    assert.ok(sag > 0 && sag < 1, 'the tips trail the crest by less than a metre');
    assert.ok(Math.abs(dx * shot.dz - dz * shot.dx) < 1e-6, 'the crest follows its own lane');
    assert.equal(Math.hypot(offsets.at(-1).x, offsets.at(-1).z), 0);
  }
  const tips = (subtick) => bladesAt(subtick).map(({ points }) => points.at(-1).y);
  const start = tips(0);
  const halfwayToNextTick = tips(0.5);
  match.step();
  const next = tips(0);
  for (let i = 0; i < 9; i++) match.step();
  const mature = tips(0);
  assert.equal(mature.length, 6);
  for (let i = 0; i < mature.length; i++) {
    assert.ok(start[i] < halfwayToNextTick[i] && halfwayToNextTick[i] < next[i]);
    assert.ok(next[i] < mature[i]);
    assert.ok(Math.abs(mature[i] - (0.76 + 2.85) * 1.3) < 1e-6);
  }
  match.step();
  assert.deepEqual(tips(0), mature);
});

test('speed lines stay thin', async () => {
  const { defaultDashWake, defaultFlightLines } = await import('#content/combat/dash-wake.ts');
  const { heroFx } = await import('#content/combat/hero-fx/catalog.ts');
  const { KIT_IDS } = await import('../../../src/game/heroes/hero-id.ts');
  const { levelBladeWave, uprightBladeWave, crossedBladeWave } =
    await import('#content/combat/blade-wave.ts');
  const lines = [
    defaultDashWake.lines,
    defaultFlightLines,
    levelBladeWave.lines,
    uprightBladeWave.lines,
    crossedBladeWave.lines,
  ];
  const streaks = [defaultDashWake.streak];
  for (const hero of KIT_IDS)
    for (const skill of Object.values(heroFx(hero)?.skills ?? {})) {
      if (skill.dashWake) {
        lines.push(skill.dashWake.lines);
        streaks.push(skill.dashWake.streak);
      }
      if (skill.flightLines) lines.push(skill.flightLines);
    }
  // A line is a few centimetres across and many times longer than it is wide.
  for (const { width, length } of lines) {
    assert.ok(width <= 0.03, `line width ${width}`);
    assert.ok(length[0] >= 20 * width);
  }
  for (const { width } of streaks) assert.ok(width <= 0.1, `streak width ${width}`);
});

test('a blade wave is as wide as what it hits and stands the way its form says', async () => {
  const { sampleBladeWave } = await import('#presentation/combat/effects/motion/blade-wave.ts');
  const { levelBladeWave, uprightBladeWave, fangBladeWave } =
    await import('#content/combat/blade-wave.ts');
  // Level: two halves that meet at the front and sweep back, reaching the edge of the hit.
  const level = sampleBladeWave(levelBladeWave, 3);
  assert.equal(level.lenses.length, 4);
  for (const { shape, side, yaw, size, roll } of level.lenses) {
    assert.deepEqual([shape, roll], ['sphere', 0]);
    assert.ok(side * yaw > 0, 'each half sweeps back on its own side');
    const tip = Math.abs(side) + (size.x / 2) * Math.cos(yaw);
    assert.ok(tip >= 3 * 0.98 && tip < 3 * 1.2, `tip ${tip}`);
  }
  // The edge is in front of the body, shallower and brighter.
  const [body, , edge] = level.lenses;
  assert.ok(edge.back < body.back && edge.size.z < body.size.z && edge.opacity > body.opacity);
  // A narrow hit still gets a blade of its least width.
  const narrow = sampleBladeWave(levelBladeWave, 0.2);
  assert.ok(narrow.lenses[0].size.x < level.lenses[0].size.x);
  assert.ok(Math.abs(narrow.lenses[0].side) * 2 === levelBladeWave.halfSpan);
  // Its strokes comb through it from just behind the edge, and are short.
  assert.ok(level.linesFrom < 0.5 * levelBladeWave.depth);
  assert.ok(level.lines.length[1] < levelBladeWave.depth);
  // Upright: one tall blade turned on its edge, whatever it hits.
  const upright = sampleBladeWave(uprightBladeWave, 1);
  assert.equal(upright.lenses.length, 2);
  assert.ok(upright.lenses.every(({ roll, size }) => roll === Math.PI / 2 && size.x > 3));
  // Both blades of Swift Q share its crescent profile, a quarter turn apart.
  const { heroFx } = await import('#content/combat/hero-fx/catalog.ts');
  const swift = heroFx('swift').skills.q.bladeWave;
  const single = sampleBladeWave({ ...swift, form: 'crescent' }, 3);
  const crossed = sampleBladeWave(swift, 3);
  assert.equal(crossed.ribbons.length, 6);
  // The bevel exposes a narrow lit face along each axis when viewed along the shot.
  assert.ok(crossed.ribbons[2].offsets.some(({ y }) => y > 0.05));
  assert.ok(crossed.ribbons[5].offsets.some(({ x }) => x < -0.05));
  for (let i = 0; i < 2; i++) {
    const horizontal = crossed.ribbons[i];
    const vertical = crossed.ribbons[i + 3];
    assert.deepEqual(horizontal.points, single.ribbons[i].points);
    assert.deepEqual(horizontal.offsets, single.ribbons[i].offsets);
    assert.deepEqual(
      vertical.points,
      horizontal.points.map(({ x, y, z }) => ({
        x: swift.thickness - y,
        y: swift.thickness + x,
        z,
      })),
    );
    const middle = Math.floor(vertical.points.length / 2);
    const crossingHeight = swift.height + vertical.points[middle].y + vertical.offsets[middle].y;
    assert.ok(
      crossingHeight >= 1.35 && crossingHeight <= 1.55,
      'the crest passes at shoulder height',
    );
    assert.ok(swift.height + vertical.points[0].y < 0, 'the lower tip passes below the road');
  }
  // The speed lines stream back from the length of the blade.
  assert.ok(level.lines.spread > 2 && upright.lines.spread < 0.3);
  assert.ok(upright.lines.height[1] > 1 && level.lines.height[1] < 0.2);
  // The halo follows the blade: wide for a level one, tall for an upright one.
  assert.ok(level.glow.width > 6 && level.glow.height < 2);
  assert.ok(upright.glow.height > 3.4 && upright.glow.width < 2);
  assert.ok(crossed.glow.width === crossed.glow.height);

  // A fang: cones that stand on the ground, lean the way they go, with a smaller one behind.
  const fang = sampleBladeWave(fangBladeWave, 1, 4);
  assert.equal(fang.lenses.length, 3);
  for (const { shape, up, size, pitch } of fang.lenses) {
    assert.equal(shape, 'cone');
    assert.ok(pitch > 0);
    // Its base is on the ground: the middle of a cone is half its height above it.
    assert.ok(Math.abs(fangBladeWave.height + up - size.y / 2) < 1e-9);
    // Broad at the base both ways, and far taller than it is broad.
    assert.ok(size.y > 1.5 * size.z || size.y > 1.5);
  }
  const [main, , follower] = fang.lenses;
  assert.ok(follower.size.y < 0.7 * main.size.y && follower.back > main.back);
  assert.ok(main.size.x >= 0.8, 'broad seen from behind');
  // No two fangs are the same height, and a fang keeps its height from tick to tick.
  assert.notEqual(sampleBladeWave(fangBladeWave, 1, 5).lenses[0].size.y, main.size.y);
  assert.equal(sampleBladeWave(fangBladeWave, 1, 4).lenses[0].size.y, main.size.y);
  // Its lines are scored into the road.
  const [low, high] = fang.lines.height;
  assert.ok(fangBladeWave.height + low > 0 && fangBladeWave.height + high < 0.5);
});

test('a skill hit bursts on its target; a basic hit and a heal do not', async () => {
  const { sampleHitBurst } = await import('#presentation/combat/effects/hit-burst.ts');
  const { defaultHitBurst, hitBurstWeights } = await import('#content/combat/hit-burst.ts');
  const first = sampleHitBurst(defaultHitBurst, 11, 0.5, 1);
  assert.deepEqual(sampleHitBurst(defaultHitBurst, 11, 0.5, 1), first);
  assert.ok(first.flash && first.rays.length === defaultHitBurst.rays.count);
  // The flash goes out at once; the rays outlast it and then are gone too.
  const later = sampleHitBurst(defaultHitBurst, 11, defaultHitBurst.flash.ticks, 1);
  assert.equal(later.flash, undefined);
  assert.ok(later.rays.length > 0);
  assert.deepEqual(sampleHitBurst(defaultHitBurst, 11, defaultHitBurst.rays.lifeTicks, 1).rays, []);
  assert.deepEqual(sampleHitBurst(defaultHitBurst, 11, -1, 1), { rays: [] });
  for (const { from, to, width } of first.rays) {
    assert.ok(to > from && from >= defaultHitBurst.rays.start - 1e-9);
    assert.ok(width <= 0.03);
  }
  // Uneven lengths, and a heavy hit throws more and farther than one that repeats.
  const reach = (burst) => Math.max(...burst.rays.map(({ to }) => to));
  const lengths = first.rays.map(({ from, to }) => to - from);
  assert.ok(Math.max(...lengths) > 1.5 * Math.min(...lengths));
  const heavy = sampleHitBurst(defaultHitBurst, 11, 0.5, hitBurstWeights.heavy);
  const repeated = sampleHitBurst(defaultHitBurst, 11, 0.5, hitBurstWeights.repeated);
  assert.ok(heavy.rays.length > repeated.rays.length && reach(heavy) > reach(repeated));
  assert.ok(heavy.flash.width > repeated.flash.width);

  // In a match: Flare W hits the rival beside her.
  const match = new RaidMatch(['flare', 'hammer', 'longshot', 'jade']);
  for (let i = 0; i < 30; i++) match.step();
  const [flare] = match.combatants;
  const rival = match.combatants.find(({ team }) => team !== flare.team);
  Object.assign(rival, { x: flare.x + 1.5, z: flare.z });
  const scene = () => ({
    view: match,
    subtick: 0,
    positions: match.combatants,
    height: () => 0,
    camera,
    reducedMotion: false,
    groundTick: match.tick,
    groundPointAfter: raidEffectSpace.groundPointAfter,
  });
  assert.ok(match.cast(0, 1));
  match.step();
  const hit = match.healthChanges.find(({ skill, target }) => skill === 1 && target === rival.slot);
  assert.ok(hit, 'the burst hit the rival');
  const flashes = combatAccentDraws(scene()).filter(({ kind }) => kind === 'sprite');
  assert.equal(flashes.length, 1);
  assert.deepEqual([flashes[0].center.x, flashes[0].center.z], [hit.x, hit.z]);
  assert.equal(flashes[0].ink.pattern, 'glint');
});

test('a shockwave leaves fast, stops at the radius of the hit and never runs past it', async () => {
  const { sampleShockwave } = await import('#presentation/combat/effects/area/shockwave.ts');
  const { defaultShockwave } = await import('#content/combat/shockwave.ts');
  const style = defaultShockwave;
  const outer = (age, reduced = false) => sampleShockwave(style, 4, age, reduced)[0];
  assert.equal(outer(0).radius, 4 * style.startScale);
  assert.equal(outer(style.expandTicks).radius, 4);
  assert.equal(outer(style.lifeTicks).radius, 4);
  // Fast at first: more than half the way in the first two fifths of the spread.
  const early = outer(0.4 * style.expandTicks).radius - outer(0).radius;
  assert.ok(early > 0.6 * (4 - outer(0).radius));
  for (let age = 0; age <= style.lifeTicks; age += 0.5)
    for (const { radius } of sampleShockwave(style, 4, age, false)) assert.ok(radius <= 4 + 1e-9);
  // Full strength for a third of its life, then gone by the end.
  assert.equal(outer(style.lifeTicks / 3).opacity, style.rings[0].opacity);
  assert.ok(outer(0.8 * style.lifeTicks).opacity < style.rings[0].opacity);
  assert.equal(outer(style.lifeTicks).opacity, 0);
  // Without motion it stands at the radius.
  assert.equal(outer(0, true).radius, 4);
  // An inner ring follows at its own share of the radius.
  const [, inner] = sampleShockwave(style, 4, style.expandTicks, false);
  assert.equal(inner.radius, 4 * style.rings[1].radiusScale);
});

test('an area hit with no effect of its own sends a shockwave; one with a ground pulse does not', () => {
  const rings = (hero, skill) => {
    const match = new RaidMatch(
      [hero, 'hammer', 'longshot', 'jade']
        .filter((h, i, all) => all.indexOf(h) === i)
        .concat('hammer')
        .slice(0, 4),
    );
    for (let i = 0; i < 30; i++) match.step();
    match.combatants[0].rage = 100;
    assert.ok(match.cast(0, skill), hero + ' casts');
    match.step();
    match.step();
    const cue = match.actions.find((action) => action.slot === 0 && action.skill === skill);
    const draws = combatAccentDraws({
      view: match,
      subtick: 0,
      positions: match.combatants,
      height: () => 0,
      camera,
      reducedMotion: false,
      groundTick: match.tick,
      groundPointAfter: raidEffectSpace.groundPointAfter,
    });
    return { cue, rings: draws.filter(({ kind }) => kind === 'ring') };
  };
  const kali = rings('kali', 0);
  assert.equal(kali.rings.length, 2);
  for (const { radius, thickness } of kali.rings)
    assert.ok(radius + thickness / 2 <= kali.cue.footprint.radius + 1e-9);
  // Flare W has its own pulse and rings.
  assert.equal(rings('flare', 1).rings.length, 0);
});

test('darkness hangs about Abyss and wraps them when a skill is cast', async () => {
  const { sampleAuraWisps } = await import('#presentation/combat/effects/status/cast-aura.ts');
  const { abyssFx } = await import('#content/combat/hero-fx/abyss.ts');
  const { lightBlend } = await import('@run-and-raid/engine-core/fx.ts');
  const style = abyssFx.aura;
  const wisps = sampleAuraWisps(style, 5, 12);
  assert.equal(wisps.length, style.count);
  assert.deepEqual(sampleAuraWisps(style, 5, 12), wisps);
  for (const { x, y, z, width, opacity } of wisps) {
    // Around the body, between the feet and above the head, never stronger than the style.
    assert.ok(Math.hypot(x, z) <= style.radius + 1e-9);
    assert.ok(y >= style.height[0] && y <= style.height[1]);
    assert.ok(width > 0 && opacity >= 0 && opacity <= style.opacity);
  }
  // They rise on their own clocks: not all at one height.
  const heights = wisps.map(({ y }) => y);
  assert.ok(Math.max(...heights) - Math.min(...heights) > 0.3);
  assert.equal(
    sampleAuraWisps(style, 5, 12, 0).every(({ opacity }) => opacity === 0),
    true,
  );

  const match = new RaidMatch(['abyss', 'longshot', 'jade', 'hammer']);
  for (let i = 0; i < 30; i++) match.step();
  const [abyss] = match.combatants;
  const scene = () => ({
    view: match,
    subtick: 0,
    positions: match.combatants,
    height: () => 0,
    camera,
    reducedMotion: false,
    groundTick: match.tick,
    groundPointAfter: raidEffectSpace.groundPointAfter,
  });
  const near = ({ center }) => Math.hypot(center.x - abyss.x, center.z - abyss.z) < 1.2;
  const puffs = () => combatAccentDraws(scene()).filter((d) => d.kind === 'sprite' && near(d));
  // At rest: a few faint puffs of darkness, laid over the picture.
  const resting = puffs();
  assert.ok(resting.length >= 2);
  for (const { ink } of resting) {
    assert.equal(lightBlend(ink.pattern), 'normal');
    assert.equal(ink.blend, 'normal');
    assert.ok(ink.opacity <= style.opacity);
  }
  // On a cast: more of it, and black ribbons each with a line of violet along it.
  assert.ok(match.cast(0, 2));
  for (let i = 0; i < 5; i++) match.step();
  assert.ok(puffs().length > resting.length);
  const beams = combatAccentDraws(scene()).filter(({ kind }) => kind === 'beam');
  const { castAura } = abyssFx.skills.e;
  const dark = beams.filter(({ ink }) => ink.color === castAura.color && ink.blend === 'normal');
  const edges = beams.filter(({ ink }) => ink.color === castAura.edgeColor && ink.blend === 'add');
  assert.ok(dark.length >= 12 && edges.length === dark.length);
  assert.ok(edges.every(({ width }, index) => width < dark[index].width));
});

test('the grain of an effect follows its travel and its turn', async () => {
  const { screenTurn, clockwise, anticlockwise } =
    await import('#presentation/combat/effects/grain.ts');
  const { sampleVortexField, visibleActionEffect } =
    await import('#presentation/combat/effects/action-effects.ts');
  const { orbFlightLights } = await import('#presentation/combat/projectile-view.ts');
  const { flareFx } = await import('#content/combat/hero-fx/flare.ts');
  const { hammerFx } = await import('#content/combat/hero-fx/hammer.ts');
  const { eye, look } = camera;
  const close = (a, b) => Math.abs(a - b) < 1e-9;
  // Seen from behind: away from the viewer runs up the picture, to the right lies on its side.
  assert.ok(close(screenTurn(eye, look, { x: 0, y: 0, z: 1 }), 0));
  assert.ok(close(screenTurn(eye, look, { x: 1, y: 0, z: 0 }), -Math.PI / 2));
  assert.ok(close(screenTurn(eye, look, { x: -1, y: 0, z: 0 }), Math.PI / 2));
  assert.ok(close(screenTurn(eye, look, { x: 0, y: 1, z: 0 }), 0));
  assert.ok(screenTurn(eye, look, { x: 1, y: 0, z: 1 }) < 0);
  // Straight along the line of sight there is nothing to lie along.
  const sight = { x: look.x - eye.x, y: look.y - eye.y, z: look.z - eye.z };
  assert.equal(screenTurn(eye, look, sight), 0);

  // A wake is streaked along the flight: a shot to the right lays its wake on its side.
  const shot = (dx, dz) => ({
    caster: 0,
    dx,
    dz,
    remaining: 10,
    attack: { flight: { reach: 20 } },
  });
  const wake = (dx, dz) =>
    orbFlightLights(flareFx.skills.q.orbFlight, shot(dx, dz), { x: 0, z: 0 }, 0, 0, false, camera)
      .slice(1)
      .map(({ rotation }) => rotation);
  assert.ok(wake(1, 0).every((turn) => Math.abs(Math.abs(turn) - Math.PI / 2) < 0.3));
  assert.ok(wake(0, 1).every((turn) => Math.abs(turn) < 0.3 || Math.abs(turn) > Math.PI - 0.3));

  // A pulling field and what it draws in turn the same way, clockwise, on the clock.
  const match = new RaidMatch(['abyss', 'longshot', 'jade', 'hammer']);
  for (let i = 0; i < 30; i++) match.step();
  const [abyss] = match.combatants;
  abyss.rage = 100;
  assert.ok(match.cast(0, 3, { x: abyss.x, z: abyss.z + 4 }));
  match.step();
  const cue = match.actions.find((action) => action.slot === 0 && action.skill === 3);
  const field = (ticks) =>
    sampleVortexField(visibleActionEffect(match, cue, cue.tick + ticks), 30, false);
  const early = field(2);
  const later = field(8);
  assert.ok(later.turn > early.turn && early.turn > 0);
  assert.equal(field(8).turn, later.turn);
  const yaw = ({ x, z }) => Math.atan2(x, z);
  const swept = Math.atan2(
    Math.sin(yaw(later.wisps[0]) - yaw(early.wisps[0])),
    Math.cos(yaw(later.wisps[0]) - yaw(early.wisps[0])),
  );
  assert.ok(swept * clockwise > 0, 'a wisp is drawn in clockwise');

  // What Hammer's whirl flings off leans the way the hammer turns, which is anticlockwise.
  assert.equal(hammerFx.weaponTrail.spinTurn, anticlockwise);
  const whirl = new RaidMatch(['hammer', 'longshot', 'jade', 'flare']);
  for (let i = 0; i < 30; i++) whirl.step();
  const [hammer] = whirl.combatants;
  assert.ok(whirl.cast(0, 2));
  let lean = 0;
  let strokes = 0;
  for (let i = 0; i < 12; i++) {
    whirl.step();
    if (!hammer.spin) continue;
    const draws = combatAccentDraws({
      view: whirl,
      subtick: 0,
      positions: whirl.combatants,
      height: () => 0,
      camera,
      reducedMotion: false,
      groundTick: whirl.tick,
      groundPointAfter: raidEffectSpace.groundPointAfter,
    });
    for (const { kind, from, to } of draws) {
      if (kind !== 'beam') continue;
      // Clockwise round Hammer at a point is (dz, -dx) of that point from him.
      const out = { x: from.x - hammer.x, z: from.z - hammer.z };
      lean += (to.x - from.x) * out.z - (to.z - from.z) * out.x;
      strokes++;
    }
  }
  assert.ok(strokes > 10, `strokes ${strokes}`);
  assert.ok(lean < 0, 'flung anticlockwise');
});

test('a line that marks a range is thin and as wide whatever the range', async () => {
  const { rangeLineMetres } = await import('#presentation/combat/effects/area/area-impact-rim.ts');
  const { combatEffectDraws } = await import('#presentation/combat/effects/combat-effect-draws.ts');
  const { defaultShockwave } = await import('#content/combat/shockwave.ts');
  assert.ok(rangeLineMetres <= 0.04);
  // The rim of a small hit and of a large one are the same width, with its outer edge on the radius.
  const rims = (hero, skill) => {
    const match = new RaidMatch([hero, 'hammer', 'longshot', 'jade']);
    for (let i = 0; i < 30; i++) match.step();
    match.combatants[0].rage = 100;
    assert.ok(match.cast(0, skill), hero + ' casts');
    match.step();
    const cue = match.actions.find((action) => action.slot === 0 && action.skill === skill);
    const scene = {
      view: match,
      subtick: 0,
      positions: match.combatants,
      height: () => 0,
      camera,
      reducedMotion: false,
      groundTick: match.tick,
      groundPointAfter: raidEffectSpace.groundPointAfter,
    };
    const outer = ({ radius, thickness }) => radius + thickness / 2;
    const reach = cue.footprint.radius;
    return {
      reach,
      rim: combatEffectDraws(scene).filter(
        (draw) => draw.kind === 'ring' && Math.abs(outer(draw) - reach) < 1e-6,
      ),
      waves: combatAccentDraws(scene).filter(({ kind }) => kind === 'ring'),
    };
  };
  const small = rims('kali', 0);
  const large = rims('alice', 3);
  assert.ok(large.reach > 3 * small.reach);
  for (const { rim } of [small, large]) {
    assert.ok(rim.length >= 1);
    assert.ok(rim.every(({ thickness }) => Math.abs(thickness - rangeLineMetres) < 1e-9));
  }
  // The default shockwave is a line of one width too, not a band that grows with the hit.
  const widths = defaultShockwave.rings.map(({ width }) => width);
  assert.ok(widths.every((width) => width > 0 && width <= 0.04));
  for (const { waves } of [small, large])
    assert.deepEqual(
      waves.map(({ thickness }) => thickness),
      widths,
    );
});

test('Frozen Ground gathers on Froze, then strikes where she stands when the windup ends', async () => {
  const { sampleGathering } = await import('#presentation/combat/effects/gathering.ts');
  const { frozeFx } = await import('#content/combat/hero-fx/froze.ts');
  const { frozeTuning } = await import('../../../src/game/heroes/froze/tuning.ts');
  const style = frozeFx.skills.r.gathering;
  const windup = frozeTuning.r.windupFrames;
  // Streaks point inward, start no farther than the reach, and grow stronger; the ring closes.
  const early = sampleGathering(style, 3, 2, windup, 3);
  const late = sampleGathering(style, 3, windup - 2, windup, 3);
  assert.equal(early.streaks.length, style.count);
  for (const { from, to } of [...early.streaks, ...late.streaks]) {
    assert.ok(Math.hypot(to.x, to.z) < Math.hypot(from.x, from.z), 'the head is nearer');
    assert.ok(Math.hypot(to.x, to.z) <= 3 + 1e-9);
  }
  const strength = ({ streaks }) => Math.max(...streaks.map(({ opacity }) => opacity));
  assert.ok(strength(late) > strength(early));
  assert.ok(early.ring.radius > 2.9 && late.ring.radius < 1.2);
  assert.ok(late.ring.opacity > early.ring.opacity);
  assert.deepEqual(sampleGathering(style, 3, windup, windup, 3).streaks, []);

  const match = new RaidMatch(['froze', 'hammer', 'flare', 'longshot']);
  for (const runner of match.combatants) Object.assign(runner, { x: 0, z: -20, basic: 9999 });
  const [froze, , rival] = match.combatants;
  froze.rage = 100;
  const scene = () => ({
    view: match,
    subtick: 0,
    positions: match.combatants,
    height: () => 0,
    camera,
    reducedMotion: false,
    groundTick: match.tick,
    groundPointAfter: raidEffectSpace.groundPointAfter,
  });
  const hp = rival.hp;
  assert.ok(match.cast(0, 3));
  const cue = match.actions.at(-1);
  assert.equal(cue.releaseTick - cue.tick, windup);
  // While it gathers nothing is hurt, and the closing ring is on the frame.
  for (let i = 0; i < 10; i++) match.step();
  assert.equal(rival.hp, hp);
  assert.equal(rival.stunned, 0);
  const closing = combatAccentDraws(scene()).filter(({ kind }) => kind === 'ring');
  assert.equal(closing.length, 1);
  assert.ok(closing[0].radius < cue.footprint.radius);
  // It strikes on the tick the windup ends, around where Froze is by then.
  while (match.tick < cue.releaseTick) match.step();
  assert.ok(rival.hp < hp && rival.stunned > 0);
  assert.deepEqual(cue.impactOrigin, { x: froze.x, z: froze.z });
  assert.equal(combatAccentDraws(scene()).filter(({ ink }) => ink.color === style.color).length, 0);

  // A Froze who is stunned while she gathers strikes nothing.
  const broken = new RaidMatch(['froze', 'hammer', 'flare', 'longshot']);
  for (const runner of broken.combatants) Object.assign(runner, { x: 0, z: -20, basic: 9999 });
  broken.combatants[0].rage = 100;
  const before = broken.combatants[2].hp;
  assert.ok(broken.cast(0, 3));
  for (let i = 0; i < 5; i++) broken.step();
  broken.combatants[0].stunned = 30;
  for (let i = 0; i < 30; i++) broken.step();
  assert.equal(broken.combatants[2].hp, before);
});

test('a charged shell crackles: arcs lie on the shell, jump on their own ticks and flash as they land', async () => {
  const { fitBarrierShell, sampleBarrierArcs } =
    await import('#presentation/combat/effects/status/barrier-shell.ts');
  const { electricBarrier, magneticBarrier } = await import('#content/combat/barrier-styles.ts');
  const { createBarrierMaskPixels } =
    await import('@run-and-raid/engine-core/runtime/barrier-mask.ts');
  const style = electricBarrier.arcs;
  const arcs = sampleBarrierArcs(style, 5, 10);
  assert.equal(arcs.length, style.count);
  assert.deepEqual(sampleBarrierArcs(style, 5, 10), arcs);
  const { centre, halfWidth, halfHeight, halfDepth } = fitBarrierShell(undefined);
  for (const { points, opacity } of arcs) {
    assert.equal(points.length, style.segments + 1);
    assert.ok(opacity >= 0 && opacity <= style.opacity);
    // Every point is on the shell, just outside the glass.
    for (const { x, y, z } of points) {
      const shell = Math.hypot(x / halfWidth, (y - centre) / halfHeight, z / halfDepth);
      assert.ok(Math.abs(shell - 1.03) < 1e-9, `shell ${shell}`);
    }
    // Kinked, never a straight run.
    const turn = (a, b, c) =>
      Math.abs((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)) +
      Math.abs((b.y - a.y) * (c.x - b.x) - (b.x - a.x) * (c.y - b.y));
    assert.ok(points.slice(2).some((point, i) => turn(points[i], points[i + 1], point) > 1e-4));
  }
  // Over a few ticks every arc has jumped, but not all on the same tick.
  const heads = (tick) => sampleBarrierArcs(style, 5, tick).map(({ points }) => points[0].x);
  const moved = (from, to) => heads(to).filter((x, i) => x !== heads(from)[i]).length;
  assert.equal(moved(10, 10 + 2 * style.everyTicks), style.count);
  assert.ok(moved(10, 11) < style.count);
  // An arc is brightest on the tick it lands.
  const strikes = [];
  for (let tick = 0; tick < 12; tick++)
    for (const arc of sampleBarrierArcs(style, 5, tick)) if (arc.struck) strikes.push(arc.opacity);
  assert.ok(strikes.length > 4 && Math.min(...strikes) > 0.4 * style.opacity);
  // A hit sets more of them off.
  assert.equal(sampleBarrierArcs(style, 5, 10, style.count).length, 2 * style.count);
  // A plated shell sparks less often than a shell of lightning.
  assert.ok(magneticBarrier.arcs.everyTicks > style.everyTicks);

  // The surfaces differ in how much of the shell they cover, and wrap around it without a seam.
  const cover = (surface) => {
    const { width, height, pixels } = createBarrierMaskPixels(surface);
    let lit = 0;
    let seam = 0;
    for (let y = 0; y < height; y++) {
      seam += Math.abs(pixels[y * width * 4 + 3] - pixels[(y * width + width - 1) * 4 + 3]) / 255;
      for (let x = 0; x < width; x++) if (pixels[(y * width + x) * 4 + 3] > 96) lit++;
    }
    return { lit: lit / (width * height), seam: seam / height };
  };
  for (const surface of ['facets', 'ripple', 'crackle']) {
    const { lit, seam } = cover(surface);
    // Lines and bands, never a solid skin.
    assert.ok(lit > 0.02 && lit < 0.5, `${surface} covers ${lit}`);
    assert.ok(seam < 0.2, `${surface} seam ${seam}`);
  }

  // In a match: Jade's ward on an ally crackles around that ally and nowhere else.
  const match = new RaidMatch(['jade', 'hammer', 'longshot', 'flare']);
  for (let i = 0; i < 30; i++) match.step();
  const [jade, ally] = match.combatants;
  assert.equal(ally.team, jade.team);
  assert.ok(match.cast(0, 0, ally.slot));
  match.step();
  assert.ok(ally.barrier.amount > 0);
  const draws = combatAccentDraws({
    view: match,
    subtick: 0,
    positions: match.combatants,
    height: () => 0,
    camera,
    reducedMotion: false,
    groundTick: match.tick,
    groundPointAfter: raidEffectSpace.groundPointAfter,
  });
  const beams = draws.filter(({ kind, ink }) => kind === 'beam' && ink.color === style.color);
  assert.equal(beams.length, style.count * style.segments);
  for (const { from, width } of beams) {
    assert.ok(Math.hypot(from.x - ally.x, from.z - ally.z) <= halfWidth * 1.04 + 1e-9);
    assert.ok(width <= 0.03);
  }
});

test('Jade R pillars stand together, then part and move out upright, as wide as they hit', async () => {
  const { samplePillarLanes } = await import('#presentation/combat/effects/pillar-lanes.ts');
  const { jadeFx } = await import('#content/combat/hero-fx/jade.ts');
  const { ultimateReach, ultimateHeadings } =
    await import('../../../src/game/heroes/jade/tuning.ts');
  const style = jadeFx.skills.r.pillarLanes;
  // They stand together, then move out at an even pace, stand at their ends, then fade.
  const at = (age) => samplePillarLanes(style, 3, age, 5);
  const grown = style.holdTicks + style.extendTicks;
  assert.equal(at(style.holdTicks).reach, 0);
  assert.equal(at(style.holdTicks + style.extendTicks / 2).reach, 0.5);
  assert.equal(at(grown).reach, 1);
  assert.equal(at(grown).core, 1);
  assert.ok(at(style.lifeTicks - 2).halo < 0.3 * style.opacity);
  assert.equal(at(style.lifeTicks), undefined);
  // Each spine runs from the ground to the top, touches down in the middle and wanders inside
  // the pillar; the strands fray beside it. The electricity is redrawn every few ticks.
  const { pillars } = at(grown);
  assert.equal(pillars.length, 5);
  for (const { spine, strands } of pillars) {
    assert.deepEqual([spine[0].up, spine.at(-1).up], [0, style.height]);
    assert.equal(Math.hypot(spine[0].side, spine[0].forward), 0);
    assert.ok(spine.some(({ side }) => Math.abs(side) > 0.02));
    assert.ok(spine.every(({ side }) => Math.abs(side) <= style.width / 2));
    assert.equal(strands.length, style.strands);
  }
  const spines = (age) => at(age).pillars.map(({ spine }) => spine[4].side);
  assert.deepEqual(spines(grown), spines(grown + 1 - (grown % style.flickerTicks)));
  assert.notDeepEqual(spines(grown), spines(grown + style.flickerTicks));

  const match = new RaidMatch(['jade', 'hammer', 'longshot', 'flare']);
  for (let i = 0; i < 30; i++) match.step();
  const [jade] = match.combatants;
  jade.rage = 100;
  assert.ok(match.cast(0, 3));
  const cast = match.actions.find((action) => action.slot === 0 && action.skill === 3);
  assert.equal(cast.lines.length, 5);
  const drawn = () =>
    combatAccentDraws({
      view: match,
      subtick: 0,
      positions: match.combatants,
      height: () => 0,
      camera,
      reducedMotion: false,
      groundTick: match.tick,
      groundPointAfter: raidEffectSpace.groundPointAfter,
    });
  // The widest layer of each pillar's glow, from the ground.
  const pillarsNow = () =>
    drawn().filter(
      ({ kind, width, from }) => kind === 'beam' && width === style.width && from.y < 0.1,
    );
  // Together on Jade, they are one pillar: nothing else stands there. The five ways they will go
  // already show on the ground, as wide as they hit, out to their ends.
  match.step();
  const together = pillarsNow();
  assert.equal(together.length, 1);
  assert.deepEqual([together[0].from.x, together[0].from.z], [jade.x, jade.z]);
  const paths = drawn().filter(({ kind, width }) => kind === 'polyline' && width === style.width);
  assert.equal(paths.length, 5);
  for (const { points } of paths) {
    const [from, to] = points;
    assert.ok(Math.hypot(from.x - jade.x, from.z - jade.z) < 1e-9);
    assert.ok(Math.abs(Math.hypot(to.x - from.x, to.z - from.z) - ultimateReach) < 1e-6);
  }
  // Halfway out, each stands upright halfway along its line, from where Jade stood as they parted.
  for (let i = 1; i < style.holdTicks + style.extendTicks / 2; i++) match.step();
  const cue = match.actions.find((action) => action.skill === 3 && action.followUp);
  const origin = cue.lines[0].from;
  const halfway = pillarsNow();
  assert.equal(halfway.length, 5);
  for (const { from, to } of halfway) {
    assert.deepEqual([from.x, from.z], [to.x, to.z]);
    assert.ok(to.y - from.y > 0.8 * style.height);
    const out = Math.hypot(from.x - origin.x, from.z - origin.z);
    assert.ok(Math.abs(out - ultimateReach / 2) < 0.05 * ultimateReach, `${out}`);
  }
  // At the end they stand at the ends of the lines, leaning toward where Jade's orb faced.
  for (let i = 0; i < style.extendTicks / 2; i++) match.step();
  const ends = pillarsNow();
  assert.equal(ends.length, 5);
  const facing = Math.atan2(cue.lines[0].to.x - origin.x, cue.lines[0].to.z - origin.z);
  const turns = ends
    .map(({ from }) => {
      assert.ok(Math.abs(Math.hypot(from.x - origin.x, from.z - origin.z) - ultimateReach) < 1e-6);
      const turn = Math.atan2(from.x - origin.x, from.z - origin.z) - facing;
      return Math.round(((((turn + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * 180) / Math.PI);
    })
    .sort((a, b) => a - b);
  assert.deepEqual(
    turns,
    [...ultimateHeadings].sort((a, b) => a - b),
  );
  assert.ok(ultimateHeadings.filter((degrees) => Math.abs(degrees) < 90).length === 3);
  // No column stays behind at the start, nothing circles Jade, nothing lies on the ground.
  const draws = drawn();
  const upright = draws.filter(({ kind, from, to }) => kind === 'beam' && to.y - from.y > 2);
  assert.ok(
    upright.every(
      ({ from }) => Math.hypot(from.x - origin.x, from.z - origin.z) > 0.9 * ultimateReach,
    ),
  );
  assert.equal(draws.filter(({ kind }) => kind === 'ring').length, 0);
  assert.equal(draws.filter(({ kind }) => kind === 'polyline').length, 0);
});

test('the Jade R column moves with its carrier while it gathers and parts from there', async () => {
  const { jadeFx } = await import('#content/combat/hero-fx/jade.ts');
  const style = jadeFx.skills.r.pillarLanes;
  const match = new RaidMatch(['jade', 'hammer', 'longshot', 'flare']);
  for (let i = 0; i < 30; i++) match.step();
  const [jade] = match.combatants;
  jade.rage = 100;
  assert.ok(match.cast(0, 3));
  const origin = { ...match.actions.findLast((action) => action.skill === 3).lines[0].from };
  const pillars = () =>
    combatAccentDraws({
      view: match,
      subtick: 0,
      positions: match.combatants,
      height: () => 0,
      camera,
      reducedMotion: false,
      groundTick: match.tick,
      groundPointAfter: raidEffectSpace.groundPointAfter,
    }).filter(({ kind, width, from }) => kind === 'beam' && width === style.width && from.y < 0.1);
  match.step();
  // Jade steps aside while the column gathers: it stands on Jade, not where it landed.
  jade.x = origin.x + 2;
  const gathering = pillars();
  assert.equal(gathering.length, 1);
  assert.ok(Math.abs(gathering[0].from.x - jade.x) < 1e-9);
  // Once they part, all five leave from where Jade stood then, one drawing of them.
  for (let i = 1; i < style.holdTicks + style.extendTicks / 2; i++) match.step();
  const parted = pillars();
  assert.equal(parted.length, 5);
  const from = match.actions.find((action) => action.skill === 3 && action.followUp).lines[0].from;
  assert.ok(Math.abs(from.x - (origin.x + 2)) < 0.05);
  for (const pillar of parted)
    assert.ok(Math.hypot(pillar.from.x - from.x, pillar.from.z - from.z) > 1);
});

test('a guard held with a blade is strokes in front of the body, never a shell around it', async () => {
  const { bladeGuard } = await import('#content/combat/hero-fx/guard-mark.ts');
  const { sampleGuardMark } = await import('#presentation/combat/effects/status/guard-mark.ts');
  const { standsInShell } = await import('#presentation/combat/effects/status/barrier-shell.ts');
  const { healthMeter } = await import('#presentation/combat/hud/health-display.ts');

  // The strokes stay in front of the body and lean both ways, so two of them cross.
  const mark = sampleGuardMark(bladeGuard, 5, 10, 20);
  assert.equal(mark.strokes.length, bladeGuard.strokes);
  assert.equal(mark.glint, undefined);
  const climbs = mark.strokes.map(({ points }) => Math.sign(points.at(-1).y - points[0].y));
  assert.deepEqual(climbs, [1, -1]);
  for (const { points, opacity } of mark.strokes) {
    assert.ok(opacity > 0 && opacity <= 1);
    for (const { x, z } of points) {
      assert.ok(z > 0, `behind the body: ${z}`);
      assert.ok(Math.abs(Math.hypot(x, z) - bladeGuard.radius) < 1e-9);
    }
  }
  // It glints as the guard is taken up, catches the light anew every few ticks, and dies away.
  const taken = sampleGuardMark(bladeGuard, 5, 0, 30);
  assert.equal(taken.glint.opacity, 1);
  assert.deepEqual(sampleGuardMark(bladeGuard, 5, 10, 20), mark);
  const looks = new Set();
  for (let age = 8; age < 28; age++)
    looks.add(sampleGuardMark(bladeGuard, 5, age, 30).strokes[0].opacity.toFixed(3));
  assert.ok(looks.size >= 3, `looks ${looks.size}`);
  const ending = sampleGuardMark(bladeGuard, 5, 29, 1).strokes;
  assert.ok(
    ending.every(({ opacity }, index) => opacity < 0.5 * mark.strokes[index].opacity + 0.2),
  );
  assert.deepEqual(sampleGuardMark(bladeGuard, 5, 31, 0).strokes, []);

  const match = new RaidMatch(['rildin', 'jade', 'flare', 'hammer']);
  for (const runner of match.combatants) runner.basic = 999;
  const [rildin, jade] = match.combatants;
  Object.assign(rildin, { x: 0, z: -15 });
  Object.assign(match.combatants[2], { x: 6, z: -4 });
  Object.assign(match.combatants[3], { x: -6, z: -4 });
  let facing = 0;
  const strokes = () =>
    combatAccentDraws({
      view: match,
      subtick: 0,
      positions: match.combatants.map(({ x, z }) => ({ x, z })),
      height: () => 0,
      facing: () => facing,
      camera,
      reducedMotion: false,
      groundPointAfter: raidEffectSpace.groundPointAfter,
    }).filter((draw) => draw.kind === 'beam' && draw.ink.color === bladeGuard.color);
  assert.equal(strokes().length, 0);
  assert.ok(match.cast(0, 1));
  for (let i = 0; i < 10; i++) match.step();
  assert.ok(rildin.heroView.guardUntil > match.tick);
  // Guarding is no shell; a barrier and the protection after a respawn are.
  const vitals = healthMeter(rildin, match.tick);
  assert.equal(vitals.guarding, true);
  assert.equal(standsInShell(vitals), false);
  assert.equal(standsInShell({ invulnerable: false, barrier: 30 }), true);
  assert.equal(standsInShell({ invulnerable: true, barrier: 0 }), true);
  const ahead = strokes();
  assert.ok(ahead.length > 0);
  assert.ok(ahead.every(({ from, to }) => from.z > rildin.z && to.z > rildin.z));
  // It turns with the body.
  facing = Math.PI / 2;
  assert.ok(strokes().every(({ from, to }) => from.x > rildin.x && to.x > rildin.x));
  // A hero with no guard of their own draws nothing for it.
  assert.equal(jade.heroView.guardUntil ?? 0, 0);
  while (rildin.heroView.guardUntil > match.tick) match.step();
  assert.equal(strokes().length, 0);
});

test('a shell is fitted to the body: a sphere takes in the whole box, an egg stands close', async () => {
  const { barrierShell, fitBarrierShell, sampleBarrierArcs } =
    await import('#presentation/combat/effects/status/barrier-shell.ts');
  const { electricBarrier, magneticBarrier } = await import('#content/combat/barrier-styles.ts');
  const { heroFx } = await import('#content/combat/hero-fx/catalog.ts');
  // Every shield is a ball, as the original's were, unless a hero's style asks for an egg.
  const ovoid = { shell: 'egg' };
  for (const style of [
    heroFx('magnus').skills.w.barrier,
    heroFx('magnus').skills.r.barrier,
    electricBarrier,
    heroFx('alice').skills.e.barrier,
    heroFx('freesia').skills.w.barrier,
  ])
    assert.notEqual(style.shell, 'egg');
  const ball = fitBarrierShell({ foot: 0, head: 2, halfWidth: 0.4, halfDepth: 0.3 });
  assert.equal(ball.halfWidth, ball.halfHeight);

  // A body of no measured size keeps the egg it always had, at the size asked.
  const { radius, heightScale, centre } = barrierShell;
  assert.deepEqual(fitBarrierShell(undefined, ovoid), {
    centre,
    halfWidth: radius,
    halfHeight: radius * heightScale,
    halfDepth: radius,
  });
  const small = fitBarrierShell(undefined, ovoid, 0.75);
  assert.ok(Math.abs(small.centre - 0.75 * centre) < 1e-12);
  assert.ok(Math.abs(small.halfHeight - 0.75 * radius * heightScale) < 1e-12);

  // An egg: as tall as the body and a margin, never thinner than a share of the height.
  const wide = { foot: 0, head: 2, halfWidth: 0.9, halfDepth: 0.3 };
  const egg = fitBarrierShell(wide, ovoid);
  assert.ok(Math.abs(egg.centre - 1) < 1e-12);
  assert.ok(Math.abs(egg.halfHeight - 1.15) < 1e-12);
  assert.ok(Math.abs(egg.halfWidth - 1.15 * 0.9) < 1e-12);
  assert.ok(Math.abs(egg.halfDepth - 1.15 * 0.6) < 1e-12);

  // A sphere: centred at mid-height, round, and past every corner of the box however it turns.
  const sphere = fitBarrierShell(wide, magneticBarrier);
  assert.equal(sphere.centre, 1);
  assert.equal(sphere.halfWidth, sphere.halfHeight);
  assert.equal(sphere.halfWidth, sphere.halfDepth);
  const corner = Math.hypot(wide.head / 2, wide.halfWidth, wide.halfDepth);
  assert.ok(sphere.halfHeight > corner && sphere.halfHeight < 1.3 * corner);
  // Its foot sinks into the ground and its crown clears the head.
  assert.ok(sphere.centre - sphere.halfHeight < 0);
  assert.ok(sphere.centre + sphere.halfHeight > wide.head);
  // The margin is the style's to widen.
  const roomy = fitBarrierShell(wide, { shell: 'sphere', shellMargin: 1.5 });
  assert.ok(Math.abs(roomy.halfHeight - 1.5 * corner) < 1e-12);
  // Without a measured body a sphere still takes in the stand-in the egg stands around.
  const loose = fitBarrierShell(undefined, magneticBarrier);
  assert.ok(Math.abs(loose.centre - centre) < 1e-12);
  assert.ok(loose.halfHeight > centre && loose.halfWidth === loose.halfHeight);

  // The arcs lie on the fitted shell, not on the unmeasured egg.
  for (const shell of [egg, sphere])
    for (const { points } of sampleBarrierArcs(magneticBarrier.arcs, 3, 8, 0, shell))
      for (const { x, y, z } of points) {
        const on = Math.hypot(
          x / shell.halfWidth,
          (y - shell.centre) / shell.halfHeight,
          z / shell.halfDepth,
        );
        assert.ok(Math.abs(on - 1.03) < 1e-9, `shell ${on}`);
      }
});

test("Magnus's field sparks on the sphere fitted to his measured body", async () => {
  const { fitBarrierShell } = await import('#presentation/combat/effects/status/barrier-shell.ts');
  const { magneticBarrier } = await import('#content/combat/barrier-styles.ts');
  const match = new RaidMatch(['magnus', 'hammer', 'longshot', 'flare']);
  for (let i = 0; i < 30; i++) match.step();
  const [magnus] = match.combatants;
  assert.ok(match.cast(0, 1));
  match.step();
  assert.equal(magnus.barrier.source, 'magnus:w');
  const body = { foot: 0, head: 2.2, halfWidth: 0.8, halfDepth: 0.5 };
  const scene = {
    view: match,
    subtick: 0,
    positions: match.combatants,
    height: () => 0,
    facing: () => 0.7,
    camera,
    reducedMotion: false,
    groundTick: match.tick,
    groundPointAfter: raidEffectSpace.groundPointAfter,
  };
  const arcs = (given) =>
    combatAccentDraws(given).filter(
      ({ kind, ink }) => kind === 'beam' && ink.color === magneticBarrier.arcs.color,
    );
  const shell = fitBarrierShell(body, magneticBarrier);
  const fitted = arcs({ ...scene, shellBody: (slot) => (slot === 0 ? body : undefined) });
  assert.equal(fitted.length, magneticBarrier.arcs.count * magneticBarrier.arcs.segments);
  for (const { from, to } of fitted)
    for (const point of [from, to]) {
      const out = Math.hypot(point.x - magnus.x, point.y - shell.centre, point.z - magnus.z);
      assert.ok(Math.abs(out - 1.03 * shell.halfHeight) < 1e-9, `at ${out}`);
    }
  // A body no model has measured keeps the stand-in's shell.
  const loose = fitBarrierShell(undefined, magneticBarrier);
  for (const { from } of arcs(scene))
    assert.ok(
      Math.abs(
        Math.hypot(from.x - magnus.x, from.y - loose.centre, from.z - magnus.z) -
          1.03 * loose.halfHeight,
      ) < 1e-9,
    );
});
