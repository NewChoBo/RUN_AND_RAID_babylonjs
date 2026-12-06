import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { analyseTake, describeTake } from '../../../tools/audio/trim.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const plan = read('../../../tools/audio/sound-plan.json');
const adopted = read('../../../src/content/combat/sound-takes.json');

test('every planned sound can be requested from ElevenLabs as written', () => {
  const ids = plan.sounds.map((sound) => sound.id);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  for (const sound of plan.sounds) {
    assert.match(sound.id, /^[a-z]+-[a-z0-9-]+$/, sound.id);
    assert.ok(sound.id.startsWith(sound.hero + '-'), `${sound.id} starts with its hero`);
    assert.ok(sound.event, `${sound.id} names the game event it plays on`);
    if (sound.kind === 'sfx') {
      assert.ok(sound.prompt.length >= 20, `${sound.id} describes the sound`);
      // The sound-generation endpoint takes at most 450 characters.
      assert.ok(sound.prompt.length <= 450, `${sound.id} prompt fits the endpoint`);
      // The sound-generation endpoint takes 0.5 to 30 seconds.
      assert.ok(sound.seconds >= 0.5 && sound.seconds <= 30, `${sound.id} length`);
    } else {
      assert.equal(sound.kind, 'voice', sound.id);
      assert.ok(plan.voices[sound.voice], `${sound.id} uses a planned voice`);
      assert.ok(sound.text.trim(), `${sound.id} has a line`);
      // Without a stored voice the line is performed by the effect model from its prompt.
      assert.ok(
        !sound.prompt || sound.prompt.length <= 450,
        `${sound.id} prompt fits the endpoint`,
      );
    }
  }
  for (const [name, voice] of Object.entries(plan.voices)) {
    // Voice design takes a 20-1000 character description and a 100-1000 character sample.
    assert.ok(voice.description.length >= 20 && voice.description.length <= 1000, name);
    assert.ok(voice.sample.length >= 100 && voice.sample.length <= 1000, name);
  }
});

test('adopted takes are planned and installed', () => {
  for (const [id, variants] of Object.entries(adopted)) {
    const sound = plan.sounds.find((s) => s.id === id);
    assert.ok(sound, `${id} is planned`);
    assert.ok(Array.isArray(variants) && variants.length, `${id} keeps its takes in a list`);
    for (const take of variants) {
      assert.ok(take.take.startsWith(id + '-'), `${take.take} is a take of ${id}`);
      assert.equal(take.file, `${sound.hero}/audio/${take.take}.mp3`);
      const file = new URL(`../../../public/assets/heroes/${take.file}`, import.meta.url);
      assert.ok(existsSync(file), `${take.file} is installed`);
      assert.ok(take.duration > 0 && take.gain > 0 && take.offset >= 0, take.take);
    }
  }
  for (const kind of ['sfx', 'voice']) {
    assert.ok(
      plan.defaults.takes[kind] >= plan.defaults.variants[kind],
      `${kind} draws enough takes`,
    );
  }
});

test('a take is trimmed to its sound and brought to the common loudness', () => {
  const rate = 1000;
  const samples = new Float32Array(1000);
  // Silence, then 0.2 s of a 0.5 tone, then silence.
  for (let i = 300; i < 500; i++) samples[i] = i % 2 ? 0.5 : -0.5;
  const cut = analyseTake([samples], rate);
  assert.ok(Math.abs(cut.offset - 0.295) < 0.002, `starts just before the sound: ${cut.offset}`);
  assert.ok(
    Math.abs(cut.offset + cut.duration - 0.54) < 0.002,
    `keeps a short tail: ${cut.duration}`,
  );
  assert.equal(cut.peak, 0.5);
  // A loud take is held below the ceiling; a quiet one is raised.
  assert.ok(cut.gain * cut.peak <= 0.95);
  const quiet = analyseTake([samples.map((value) => value / 10)], rate);
  assert.ok(quiet.gain > cut.gain);
  assert.deepEqual(analyseTake([new Float32Array(10)], rate).gain, 1);
});

test('references point at original recordings that hold game sound', () => {
  const originals = read('../../../tools/audio/original-analysis.json');
  for (const sound of plan.sounds.filter((s) => s.reference)) {
    const original = originals[sound.reference.original];
    assert.ok(original?.usable, `${sound.id} refers to a usable original`);
    const at = sound.reference.at ?? 0;
    assert.ok(at >= 0 && at < original.duration, `${sound.id} points inside the clip`);
  }
});

test('brightness reads the pitch of a pure tone', () => {
  const rate = 8000;
  const tone = Float32Array.from(
    { length: rate },
    (_, i) => 0.5 * Math.sin((2 * Math.PI * 1000 * i) / rate),
  );
  const look = describeTake([tone], rate);
  assert.ok(Math.abs(look.centroidHz - 1000) < 60, `centroid ${look.centroidHz}`);
  assert.ok(Math.abs(look.rmsDb - -9) < 0.2, `rms ${look.rmsDb}`);
});

test('every hero keeps one voice, model and direction for all its lines', () => {
  // Eleven v3 reads stability as one of three settings: creative, natural, robust.
  assert.ok([0, 0.5, 1].includes(plan.defaults.voiceSettings.stability));
  const voices = existsSync(new URL('../../../tools/audio/voices.json', import.meta.url))
    ? read('../../../tools/audio/voices.json')
    : {};
  for (const [name, actor] of Object.entries(voices)) {
    assert.ok(plan.voices[name], `${name} is a planned voice`);
    assert.ok(
      actor.voiceId && actor.model && actor.settings,
      `${name} fixes its voice and direction`,
    );
  }
  for (const sound of plan.sounds.filter((s) => s.kind === 'voice')) {
    // A line may not change the actor's direction on its own.
    assert.equal(sound.settings, undefined, `${sound.id} reads with its voice's direction`);
    assert.equal(sound.model, undefined, `${sound.id} reads with its voice's model`);
  }
});
