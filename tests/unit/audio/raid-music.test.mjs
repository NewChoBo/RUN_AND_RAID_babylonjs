import assert from 'node:assert/strict';
import test from 'node:test';
import { setMusicVolume } from '../../../src/platform/browser/device/battle-settings.ts';
import { createRaidMusic } from '../../../src/platform/browser/audio/raid/raid-music.ts';

test('a single gesture-unlocked stream follows draft, battle, visibility and pause', (t) => {
  const page = Object.assign(new EventTarget(), { hidden: false });
  const plays = [];
  let player;
  class Audio {
    src = '';
    paused = true;
    play() {
      this.paused = false;
      plays.push(this.src);
      return Promise.resolve();
    }
    pause() {
      this.paused = true;
    }
    getAttribute() {
      return this.src;
    }
    removeAttribute() {
      this.src = '';
    }
    load() {}
  }
  for (const [key, value] of Object.entries({ Audio, document: page })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  const gain = { gain: { value: -1 }, connect() {} };
  const context = {
    createGain: () => gain,
    createMediaElementSource(element) {
      assert.equal(player, undefined);
      player = element;
      return { connect: () => gain };
    },
  };
  const music = createRaidMusic();
  music.unlock(context, false);
  assert.deepEqual(plays, []);
  music.unlock(context, true);
  assert.equal(gain.gain.value, 0);
  music.play('draft');
  music.play('draft');
  const draft = './assets/raid/audio/music/wasteland-showdown.mp3';
  const battle = './assets/raid/audio/music/heroic-demise.mp3';
  assert.deepEqual(plays, ['./assets/raid/audio/effects/count.wav', draft]);
  assert.equal(player.loop, true);
  setMusicVolume(17);
  assert.equal(gain.gain.value, 0.17);
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(player.paused, true);
  music.play('battle');
  assert.equal(plays.at(-1), draft);
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(plays.at(-1), battle);
  music.pause();
  music.unlock(context, true);
  assert.equal(player.paused, true);
  music.play('battle');
  assert.equal(player.paused, false);
  setMusicVolume(0);
  assert.equal(player.paused, true);
  setMusicVolume(20);
  assert.equal(player.paused, false);
  music.stop();
  assert.equal(player.paused, true);
  assert.equal(player.src, '');
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(player.paused, true);
  music.play('draft');
  assert.equal(plays.at(-1), draft);
});
