import assert from 'node:assert/strict';
import test from 'node:test';
import { setMusicVolume } from '../../../src/platform/browser/device/battle-settings.ts';
import { createRaidMusic } from '../../../src/platform/browser/audio/raid/raid-music.ts';

import { createMusicPlayer } from '../../../src/platform/browser/audio/music-player.ts';

test('one gesture-unlocked stream follows the lobby, survival and raid, visibility and pause', (t) => {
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
  class AudioContext {
    constructor() {
      return context;
    }
  }
  for (const [key, value] of Object.entries({
    Audio,
    AudioContext,
    document: page,
    window: { AudioContext },
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  const gain = { gain: { value: -1 }, connect() {} };
  const context = {
    state: 'running',
    createGain: () => gain,
    createMediaElementSource(element) {
      assert.equal(player, undefined);
      player = element;
      return { connect: () => gain };
    },
  };
  const stream = createMusicPlayer();
  const music = createRaidMusic(stream);
  stream.unlock({ isTrusted: false });
  assert.deepEqual(plays, []);
  stream.unlock({ isTrusted: true });
  assert.equal(gain.gain.value, 0);
  assert.match(plays[0], /^data:audio\/wav/);
  const lobby = './assets/music/lobby/woodland-fantasy.mp3';
  const survival = './assets/music/survivors/wasteland-overdrive.mp3';
  stream.play(lobby);
  stream.play(lobby);
  stream.play(survival);
  music.stop();
  music.pause();
  assert.equal(player.paused, false);
  assert.equal(stream.current, survival);
  stream.play(lobby);
  music.play('draft');
  music.play('draft');
  const draft = './assets/raid/audio/music/wasteland-showdown.mp3';
  const battle = './assets/raid/audio/music/heroic-demise.mp3';
  assert.deepEqual(plays.slice(1), [lobby, survival, lobby, draft]);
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
  stream.unlock({ isTrusted: true });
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
