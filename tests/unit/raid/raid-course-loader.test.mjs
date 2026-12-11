import assert from 'node:assert/strict';
import test from 'node:test';

test('a cancelled entry calls nothing on the arena after its models load', async (t) => {
  // The loader runs in a page; give it the timers it reads from `window`.
  const hadWindow = 'window' in globalThis;
  if (!hadWindow) globalThis.window = globalThis;
  t.after(() => {
    if (!hadWindow) delete globalThis.window;
  });
  const { createRaidCourseLoader } =
    await import('../../../src/features/raid/loading/raid-course-loader.ts');

  const calls = [];
  let finishModel;
  let disposed = false;
  const arena = {
    prepareRunner: () => new Promise((resolve) => (finishModel = () => resolve(true))),
    warmMatch: async () => calls.push(`warm, disposed: ${disposed}`),
    showAim() {},
    dispose: () => {
      disposed = true;
      calls.push('dispose');
    },
  };
  const surface = { className: '', dataset: {}, setAttribute() {}, remove() {} };
  const canvas = {
    ownerDocument: { createElement: () => surface },
    before() {},
    classList: { toggle() {}, remove() {} },
  };
  const loader = createRaidCourseLoader(canvas, () => {}, {
    engine: () => ({ renderer: 'babylon', openRaidStage: async () => arena }),
  });

  let current = true;
  const progress = [];
  const prepared = loader.prepare({
    roster: [{ slot: 0, hero: 'hammer' }],
    roundStartsAt: () => undefined,
    isCurrent: () => current,
    modelPrepared: (slot) => calls.push(`model ${slot}, disposed: ${disposed}`),
    progress: (state) => progress.push(state),
  });
  // Wait until the model is loading, then leave as `resetLobby` does.
  while (!finishModel) await new Promise((resolve) => setTimeout(resolve, 1));
  current = false;
  loader.dispose();
  const seen = progress.length;
  finishModel();
  assert.equal(await prepared, undefined);
  assert.deepEqual(calls, ['dispose']);
  // The loading screen of the left entry is not marked complete either.
  assert.equal(
    progress.slice(seen).some((state) => state.step === 'done'),
    false,
  );
});
