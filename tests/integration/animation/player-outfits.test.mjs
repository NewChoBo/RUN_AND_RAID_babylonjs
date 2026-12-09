import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import outfits from '../../../src/content/characters/catalogs/published-outfits.json' with { type: 'json' };
import {
  battleOutfit,
  battleOutfits,
} from '../../../src/content/characters/catalogs/battle-outfits.ts';
import {
  borrowedKits,
  ORIGINAL_HERO_IDS,
  PRACTICE_HERO_IDS,
} from '../../../src/game/heroes/hero-id.ts';
import { HEROES } from '../../../src/game/heroes/hero-catalog.ts';
import { RAID_HZ } from '../../../src/game/raid/raid-match.ts';

test('Magnus keeps both kneepads on the calves in takes authored for the other body', () => {
  const foreignTakes = [
    'shieldRun',
    'shieldJump',
    'shieldBasic',
    'shieldCharge',
    'bolt',
    'field',
    'fury',
  ];
  for (const skin of ['default', 'oz']) {
    const data = readFileSync(
      new URL(
        `../../../public/assets/raid/characters/magnus/models/magnus-${skin}.glb`,
        import.meta.url,
      ),
    );
    const jsonSize = data.readUInt32LE(12);
    const doc = JSON.parse(data.toString('utf8', 20, 20 + jsonSize));
    for (const side of ['L', 'R']) {
      const node = doc.nodes.findIndex((n) => n.name === side + 'calfarmor_bn');
      const calf = doc.nodes.find((n) => n.name === 'Bip001 ' + side + ' Calf');
      assert.ok(calf.children.includes(node));
      for (const name of foreignTakes) {
        const clip = doc.animations.find((a) => a.name === name);
        for (const { target, sampler } of clip.channels.filter((c) => c.target.node === node)) {
          const rotation = target.path === 'rotation';
          const bind =
            doc.nodes[node][target.path] ??
            (rotation ? [0, 0, 0, 1] : target.path === 'scale' ? [1, 1, 1] : [0, 0, 0]);
          const a = doc.accessors[clip.samplers[sampler].output];
          const view = doc.bufferViews[a.bufferView];
          assert.equal(a.componentType, 5126);
          const start = 28 + jsonSize + (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
          for (let i = 0; i < a.count; i++) {
            const at = start + i * (view.byteStride ?? bind.length * 4);
            const values = bind.map((_, j) => data.readFloatLE(at + j * 4));
            const error = rotation
              ? 1 - Math.abs(values.reduce((dot, v, j) => dot + v * bind[j], 0))
              : Math.hypot(...values.map((v, j) => v - bind[j]));
            assert.ok(Math.abs(error) < 1e-5, [skin, name, side, target.path, error].join(' '));
          }
        }
      }
    }
  }
});

test('every original champion battle outfit and each practice runner includes a waiting motion', () => {
  for (const outfit of battleOutfits.filter((o) => ORIGINAL_HERO_IDS.includes(o.group))) {
    assert.ok(outfit.clips.includes('idle'), outfit.id);
    if (outfit.group === 'longshot') assert.ok(outfit.clips.includes('airJump'), outfit.id);
    if (outfit.group === 'hof')
      assert.ok(
        ['jetRise', 'jetFall'].every((name) => outfit.clips.includes(name)),
        outfit.id,
      );
  }
  for (const hero of PRACTICE_HERO_IDS) {
    const data = readFileSync(
      new URL(
        `../../../public/assets/raid/characters/${hero}/models/fallback/${hero}.glb`,
        import.meta.url,
      ),
    );
    const doc = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
    assert.ok(
      doc.animations.some((a) => a.name === 'idle' && a.channels.length),
      hero,
    );
  }
});

test('each published Player outfit embeds the advertised clips and renders its body opaque', () => {
  const paths = new Set();
  const checksums = new Map(
    readFileSync(new URL('../../../.github/pages-assets.sha256', import.meta.url), 'utf8')
      .trim()
      .split(/\r?\n/)
      .map((line) => [line.slice(66), line.slice(0, 64)]),
  );
  for (const outfit of outfits) {
    const skin = outfit.skin.toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
    const path = `assets/raid/characters/${outfit.group}/models/${outfit.group}-${skin}.glb`;
    assert.equal(outfit.model, './' + path);
    assert.ok(!paths.has(path), path);
    paths.add(path);
    const data = readFileSync(new URL('../../../public/' + outfit.model, import.meta.url));
    assert.equal(createHash('sha256').update(data).digest('hex'), checksums.get(path), path);
    const doc = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
    assert.ok(doc.meshes?.length, outfit.model);
    if (outfit.group === 'drizz' && outfit.skin === 'demon') {
      const body = doc.nodes.find((node) => node.mesh !== undefined);
      const joints = doc.skins[body.skin].joints.map((index) => doc.nodes[index].name);
      for (const name of ['Bip001 Pelvis', 'Rhand_bn', 'Rfinger30'])
        assert.ok(joints.includes(name));
    }
    if (outfit.group === 'magnus' && outfit.skin === 'armoredforces') {
      // The equipped shields live on the body rig. Loose copies from the workshop
      // used to render next to the runner and inflate its loading bounds.
      const meshNodes = doc.nodes.filter((node) => node.mesh !== undefined);
      assert.ok(
        meshNodes.every((node) => node.skin !== undefined),
        outfit.model,
      );
      const joints = doc.skins[meshNodes[0].skin].joints.map((index) => doc.nodes[index].name);
      for (const bone of ['ShieldboneL001', 'ShieldboneR001']) assert.ok(joints.includes(bone));
    }
    assert.deepEqual(
      (doc.animations ?? []).map((clip) => clip.name),
      outfit.clips,
      outfit.model,
    );
    const archiveBody = Object.hasOwn(borrowedKits, outfit.group) && outfit.skin === 'default';
    if (archiveBody) {
      for (const name of ['idle', 'run', 'walk', 'jump', 'basic', 'pulse', 'bolt', 'field', 'fury'])
        assert.ok(outfit.clips.includes(name), path + '/' + name);
      assert.ok(outfit.clips.includes('fall') || outfit.clips.includes('death'), path);
    }
    if (outfit.clips.includes('run')) {
      const playableOriginal =
        ORIGINAL_HERO_IDS.includes(outfit.group) &&
        battleOutfit(outfit.group, outfit.group + '/' + outfit.skin);
      for (const clip of doc.animations) {
        if (clip.extras?.battleMotion) {
          assert.ok(archiveBody && !clip.extras.sourceTiming, path);
          const rotation = clip.channels.find(
            ({ target }) =>
              target.path === 'rotation' && doc.nodes[target.node].name === 'Battle motion',
          );
          assert.ok(rotation, path + '/' + clip.name);
          const sampler = clip.samplers[rotation.sampler];
          const input = doc.accessors[sampler.input];
          const output = doc.accessors[sampler.output];
          assert.ok(input.max[0] > 0 && input.count >= 3 && input.count === output.count, path);
          continue;
        }
        // This intact workshop scene predates the frame-timed outfit export.
        if (outfit.group === 'demonslayer' && clip.name === 'Animation') {
          assert.ok(clip.channels.length && outfit.clips.includes('run'), path);
          continue;
        }
        const { seconds, takes } = clip.extras.sourceTiming;
        const duration = takes.reduce(
          (sum, t) => sum + (t.endTick - t.startTick) / (t.ticksPerFrame * t.fps),
          0,
        );
        const inputs = clip.samplers.map((s) => doc.accessors[s.input]);
        const actual =
          Math.max(...inputs.map((a) => a.max[0])) - Math.min(...inputs.map((a) => a.min[0]));
        assert.ok(duration > 0 && Math.abs(seconds - duration) < 1e-6, path);
        assert.ok(Math.abs(actual - duration) < 1e-4, path + '/' + clip.name);
        if (playableOriginal && (clip.name === 'basic' || clip.name === 'shieldBasic')) {
          const recoveryTicks = HEROES[outfit.group].cooldown - actual * RAID_HZ;
          assert.ok(recoveryTicks >= 1 - 1e-4, path + '/' + clip.name + ' has no recovery tick');
        }
      }
    }
    for (const material of doc.materials ?? []) {
      assert.equal(material.alphaMode ?? 'OPAQUE', 'OPAQUE', outfit.model);
    }
    for (const resource of [...doc.buffers, ...(doc.images ?? [])]) {
      assert.equal(resource.uri, undefined, outfit.model);
    }
  }
});
