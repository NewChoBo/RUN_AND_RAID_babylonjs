import assert from 'node:assert/strict';
import test from 'node:test';
import { courtyard } from '#content/terrain/courtyard.ts';
import {
  draftFieldMap,
  draftGroundAt,
  fitPiece,
  newMapDraft,
  readMapDraft,
} from '#content/terrain/map-draft.ts';
import { buildTerrain } from '#game/terrain/build-terrain.ts';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import { editorFrame } from '#presentation/terrain/editor-scene.ts';

test('a courtyard copy can move, resize and remove geometry without changing the official map', () => {
  const draft = newMapDraft();
  assert.deepEqual(draftFieldMap(draft).spec.shapes, courtyard.shapes);
  const block = { ...draft[0], x: 0, z: 6, scale: 2 };
  const crate = fitPiece({ id: 'crate-1', asset: 'crate', x: 0, z: 6, scale: 2 });
  const edited = [block, crate];
  const map = draftFieldMap(edited);
  const terrain = buildTerrain(map.spec);
  assert.equal(map.spec.shapes.length, 1);
  assert.deepEqual(terrain.placed, [draftGroundAt(edited, 0, 6)]);
  assert.equal(terrain.placed[0], 2);
  assert.equal(map.props[0].scale, 12);
  const preview = editorFrame(edited, crate.id);
  const shown = preview.pieces.find((p) => p.id === preview.selected);
  assert.deepEqual(shown.position, { x: map.props[0].x, y: terrain.placed[0], z: map.props[0].z });
  assert.equal(shown.appearance.scale * shown.scale, map.props[0].scale);
  const match = new HeroPractice('hammer', 'practice', 1, map, 'direct');
  assert.equal(match.map, map);
  assert.ok(match.terrain.supportAt(0, 6, 10) > 2);
  assert.equal(buildTerrain(draftFieldMap([block]).spec).groundAt(0, 6), 2);
  assert.equal(courtyard.shapes[0].x, -5);
  assert.equal(courtyard.shapes.length, 8);
});

test('saved drafts keep an empty map, restore transforms and reject invalid asset references', () => {
  const stored = (pieces) => JSON.stringify({ version: 1, pieces });
  assert.deepEqual(readMapDraft(stored([])), []);
  const moved = fitPiece({ id: 'tree', asset: 'tree-a', x: 100, z: -100, scale: 20 });
  assert.ok(moved.x < 14 && moved.z > -16 && moved.scale === 3);
  assert.deepEqual(readMapDraft(stored([moved])), [moved]);
  assert.equal(readMapDraft(stored([moved, moved])), undefined);
  assert.equal(readMapDraft(stored([{ ...moved, asset: '__proto__' }])), undefined);
  assert.equal(readMapDraft('broken'), undefined);
});
