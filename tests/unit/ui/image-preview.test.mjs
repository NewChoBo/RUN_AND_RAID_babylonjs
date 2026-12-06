import assert from 'node:assert/strict';
import test from 'node:test';
import { clearImagePreview, loadImagePreview } from '../../../src/ui/image-preview.ts';

function controlledImage() {
  const decodes = [];
  const image = {
    style: {
      removeProperty(name) {
        delete this[name];
      },
    },
    removeAttribute(name) {
      delete this[name];
    },
    decode() {
      const gate = Promise.withResolvers();
      decodes.push({ ...gate, src: this.src });
      return gate.promise;
    },
    get currentSrc() {
      return this.src;
    },
  };
  return { image, decodes };
}

test('a superseded image failure cannot reveal artwork or request its fallback', async () => {
  const { image, decodes } = controlledImage();
  const shown = [];
  const failed = () => assert.fail('Superseded image reported failure');
  const old = loadImagePreview(image, { src: 'old.jpg', fallback: 'old.png', failed });
  const latest = loadImagePreview(image, { src: 'latest.jpg', ready: (src) => shown.push(src) });

  decodes[0].reject(new Error('source changed'));
  await old;
  assert.equal(image.style.visibility, 'hidden');
  assert.deepEqual(
    decodes.map(({ src }) => src),
    ['old.jpg', 'latest.jpg'],
  );
  decodes[1].resolve();
  await latest;
  assert.equal(image.style.visibility, undefined);
  assert.deepEqual(shown, ['latest.jpg']);
});

test('leaving an image preview suppresses its pending decode callback', async () => {
  const { image, decodes } = controlledImage();
  const loading = loadImagePreview(image, {
    src: 'old.jpg',
    srcset: 'old.webp 640w',
    ready: () => assert.fail('Cleared preview became visible'),
  });
  clearImagePreview(image);
  decodes[0].resolve();
  await loading;
  assert.equal(image.src, undefined);
  assert.equal(image.srcset, undefined);
  assert.equal(image.style.visibility, 'hidden');
});
