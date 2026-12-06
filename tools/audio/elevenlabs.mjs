// Generate sound and voice candidates with ElevenLabs, review them, and install the chosen takes.
//
//   node tools/audio/elevenlabs.mjs status
//   node tools/audio/elevenlabs.mjs design [voice…]              preview voices (default: those planned lines use)
//   node tools/audio/elevenlabs.mjs cast <voice> <preview id>     keep a preview as the hero's voice
//   node tools/audio/elevenlabs.mjs generate [id|hero…] [--takes N | --more N]
//   node tools/audio/elevenlabs.mjs review [--port 5390]          listen, pick voices, adopt takes
//   node tools/audio/elevenlabs.mjs adopt <picks.json> [--replace]  adopt a list of { id, take, offset, duration, gain }
//
// The plan is tools/audio/sound-plan.json. Candidates go to the private asset repository
// (`audio/candidates/<id>/`, `audio/voices/<voice>/`), found at RUN_RAID_ASSETS or beside this
// project. A sound keeps several adopted takes (`variants` in the plan: three for effects), and
// the game plays one of them at random each time. Each is copied to
// public/assets/heroes/<hero>/audio/ and listed in src/content/combat/sound-takes.json with where
// it starts, how long it plays and its gain.
// The API key is read from ELEVENLABS_API_KEY, or from the git-ignored .env at the project root. docs/restoration/SOUND-PRODUCTION.md#생성-도구
import { Buffer } from 'node:buffer';
import console from 'node:console';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, URL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const planPath = join(here, 'sound-plan.json');
const voicesPath = join(here, 'voices.json');
const takesPath = join(root, 'src/content/combat/sound-takes.json');
const hashesPath = join(root, '.github/pages-assets.sha256');
const recordings = 'assets/heroes';
const assets = resolve(process.env.RUN_RAID_ASSETS || join(root, '..', 'RUN_AND_RAID_assets'));
const audio = join(assets, 'audio');
const api = 'https://api.elevenlabs.io';
// The key lives in the git-ignored .env at the project root (`npx @elevenlabs/cli onboard init`).
if (!process.env.ELEVENLABS_API_KEY && existsSync(join(root, '.env')))
  process.loadEnvFile(join(root, '.env'));

const readJson = (path, fallback) =>
  existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback;
const writeJson = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
const today = () => new Date().toISOString().slice(0, 10);
const plan = () => readJson(planPath);
const takeCount = (sound, defaults) => sound.takes ?? defaults.takes[sound.kind];
const variantCount = (sound, defaults) => sound.variants ?? defaults.variants[sound.kind];

// --- ElevenLabs ---------------------------------------------------------------------------------

async function call(path, body, { query = {}, json = false } = {}) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error('ELEVENLABS_API_KEY is not set');
  const url = new URL(path, api);
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, String(value));
  for (let attempt = 0; ; attempt++) {
    const response = await globalThis.fetch(url, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (response.ok) {
      const requestId = response.headers.get('request-id') ?? undefined;
      const data = json ? await response.json() : Buffer.from(await response.arrayBuffer());
      return { data, requestId };
    }
    // Busy or rate limited: wait and try again.
    if (
      (response.status === 429 || response.status === 409 || response.status >= 500) &&
      attempt < 4
    ) {
      await sleep(2000 * 2 ** attempt);
      continue;
    }
    throw new Error(`${path} ${response.status}: ${(await response.text()).slice(0, 500)}`);
  }
}

function request(sound, defaults, voices) {
  const query = { output_format: defaults.outputFormat };
  // A line whose hero has no stored voice yet is performed by the effect model from its
  // `prompt`, which describes the same voice (Starter keeps only ten voices).
  const actor = sound.kind === 'voice' ? voices[sound.voice] : undefined;
  if (sound.kind === 'sfx' || (!actor && sound.prompt)) {
    return {
      path: '/v1/sound-generation',
      query,
      body: {
        text: sound.prompt,
        duration_seconds: sound.seconds,
        prompt_influence: sound.influence ?? defaults.influence,
        model_id: sound.model ?? defaults.sfxModel,
        ...(sound.loop ? { loop: true } : {}),
      },
    };
  }
  // Every line of a hero is read by the voice chosen for it, with the model and direction fixed
  // when it was chosen: the hero keeps one actor and one tone across attacks, hurts and defeat.
  if (!actor) return undefined;
  return {
    path: `/v1/text-to-speech/${actor.voiceId}`,
    query,
    body: {
      text: sound.text,
      model_id: actor.model,
      voice_settings: { ...actor.settings, ...sound.settings },
    },
  };
}

// --- Candidates ---------------------------------------------------------------------------------

const takeFolder = (id) => join(audio, 'candidates', id);
const voiceFolder = (voice) => join(audio, 'voices', voice);

function takes(id) {
  const folder = takeFolder(id);
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => name.endsWith('.mp3'))
    .sort()
    .map((name) => ({
      name: name.slice(0, -4),
      ...readJson(join(folder, name.slice(0, -4) + '.json'), {}),
    }));
}

function previews(voice) {
  const folder = voiceFolder(voice);
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => name.endsWith('.mp3'))
    .sort()
    .map((name) => ({
      name: name.slice(0, -4),
      ...readJson(join(folder, name.slice(0, -4) + '.json'), {}),
    }));
}

function pick(selectors) {
  const { sounds } = plan();
  if (!selectors.length) return sounds;
  const chosen = sounds.filter((s) => selectors.includes(s.id) || selectors.includes(s.hero));
  const unknown = selectors.filter((name) => !sounds.some((s) => s.id === name || s.hero === name));
  if (unknown.length) throw new Error(`Not in the plan: ${unknown.join(', ')}`);
  return chosen;
}

/** Bring each sound up to `count` candidates (or add `more`), skipping voices not yet chosen. */
async function generate(sounds, { count, more = 0, log = console.log } = {}) {
  const { defaults } = plan();
  const voices = readJson(voicesPath, {});
  for (const sound of sounds) {
    const existing = takes(sound.id);
    const wanted = more ? existing.length + more : (count ?? takeCount(sound, defaults));
    const spec = request(sound, defaults, voices);
    if (!spec) {
      log(`${sound.id}: choose a voice for ${sound.voice} first`);
      continue;
    }
    const folder = takeFolder(sound.id);
    mkdirSync(folder, { recursive: true });
    for (let n = existing.length + 1; n <= wanted; n++) {
      const name = `${sound.id}-${String(n).padStart(2, '0')}`;
      const { data, requestId } = await call(spec.path, spec.body, { query: spec.query });
      writeFileSync(join(folder, name + '.mp3'), data);
      writeJson(join(folder, name + '.json'), {
        id: sound.id,
        kind: sound.kind,
        endpoint: spec.path.startsWith('/v1/text-to-speech/')
          ? '/v1/text-to-speech/{voice_id}'
          : spec.path,
        voice: sound.voice,
        voiceId: sound.kind === 'voice' ? voices[sound.voice]?.voiceId : undefined,
        request: { ...spec.body, ...spec.query },
        requestId,
        created: new Date().toISOString(),
      });
      log(`${name}: ${data.length} bytes`);
    }
  }
}

async function design(voice, log = console.log) {
  const { defaults, voices } = plan();
  const spec = voices[voice];
  if (!spec) throw new Error(`No voice ${voice} in the plan`);
  const body = {
    voice_description: spec.description,
    model_id: spec.model ?? defaults.designModel,
    text: spec.sample,
  };
  const { data } = await call('/v1/text-to-voice/design', body, {
    query: { output_format: defaults.outputFormat },
    json: true,
  });
  const folder = voiceFolder(voice);
  mkdirSync(folder, { recursive: true });
  for (const preview of data.previews) {
    const name = preview.generated_voice_id;
    writeFileSync(join(folder, name + '.mp3'), Buffer.from(preview.audio_base_64, 'base64'));
    writeJson(join(folder, name + '.json'), {
      voice,
      generatedVoiceId: name,
      request: body,
      seconds: preview.duration_secs,
      created: new Date().toISOString(),
    });
    log(`${voice}: preview ${name}`);
  }
}

/** The lines read by `voice` that have adopted takes. */
const adoptedLines = (voice) =>
  plan().sounds.filter((s) => s.voice === voice && readJson(takesPath, {})[s.id]?.length);

/**
 * Save a preview as the hero's voice, with the model and direction every line will use. Once a
 * line is adopted the voice is fixed: drop those takes first to cast another.
 */
async function chooseVoice(voice, generatedVoiceId) {
  const { defaults, voices: planned } = plan();
  const spec = planned[voice];
  const locked = adoptedLines(voice);
  if (locked.length) {
    throw new Error(
      `${voice} 목소리로 채택한 대사가 있어 바꿀 수 없습니다: ${locked.map((s) => s.id).join(', ')}`,
    );
  }
  const { data } = await call(
    '/v1/text-to-voice',
    {
      voice_name: `Run and Raid ${voice}`,
      voice_description: spec.description,
      generated_voice_id: generatedVoiceId,
    },
    { json: true },
  );
  const voices = readJson(voicesPath, {});
  voices[voice] = {
    voiceId: data.voice_id,
    generatedVoiceId,
    chosen: today(),
    description: spec.description,
    model: spec.model ?? defaults.voiceModel,
    settings: { ...defaults.voiceSettings, ...spec.settings },
  };
  writeJson(voicesPath, voices);
  return voices[voice];
}

// --- Adopting -----------------------------------------------------------------------------------

function setHash(path, file) {
  const lines = readFileSync(hashesPath, 'utf8').split('\n').filter(Boolean);
  const entries = new Map(lines.map((line) => [line.slice(66), line.slice(0, 64)]));
  if (file) entries.set(path, createHash('sha256').update(readFileSync(file)).digest('hex'));
  else entries.delete(path);
  const sorted = [...entries.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  writeFileSync(hashesPath, sorted.map((p) => `${entries.get(p)}  ${p}\n`).join(''));
}

function adopt({ id, take, offset, duration, gain }) {
  const source = join(takeFolder(id), take + '.mp3');
  if (
    !plan().sounds.some((s) => s.id === id) ||
    !take.startsWith(id + '-') ||
    !existsSync(source)
  ) {
    throw new Error(`No take ${take} for ${id}`);
  }
  const sound = plan().sounds.find((s) => s.id === id);
  if (sound.kind === 'voice') {
    const meta = readJson(join(takeFolder(id), take + '.json'), {});
    if (meta.voiceId !== readJson(voicesPath, {})[sound.voice]?.voiceId) {
      throw new Error(`${take}: ${sound.voice}의 지금 목소리가 아닌 이전 목소리로 읽은 후보입니다`);
    }
  }
  const file = `${sound.hero}/audio/${take}.mp3`;
  const target = join(root, 'public', recordings, file);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
  setHash(`${recordings}/${file}`, target);
  const chosen = readJson(takesPath, {});
  const variants = (chosen[id] ?? []).filter((variant) => variant.take !== take);
  variants.push({ file, take, offset, duration, gain, adopted: today() });
  chosen[id] = variants.sort((a, b) => (a.take < b.take ? -1 : 1));
  writeJson(takesPath, Object.fromEntries(Object.entries(chosen).sort()));
}

/** Drop one adopted take of a sound, or all of them. */
function drop(id, take) {
  const chosen = readJson(takesPath, {});
  const variants = chosen[id] ?? [];
  for (const variant of variants.filter((v) => !take || v.take === take)) {
    rmSync(join(root, 'public', recordings, variant.file), { force: true });
    setHash(`${recordings}/${variant.file}`, undefined);
  }
  const kept = take ? variants.filter((v) => v.take !== take) : [];
  if (kept.length) chosen[id] = kept;
  else delete chosen[id];
  writeJson(takesPath, chosen);
}

// --- Review page --------------------------------------------------------------------------------

function state() {
  const { defaults, voices, sounds } = plan();
  const chosenVoices = readJson(voicesPath, {});
  return {
    keyReady: Boolean(process.env.ELEVENLABS_API_KEY),
    assets,
    defaults,
    voices: Object.entries(voices).map(([name, spec]) => ({
      name,
      ...spec,
      chosen: chosenVoices[name],
      locked: adoptedLines(name).length > 0,
      previews: previews(name),
    })),
    sounds: sounds.map((sound) => ({
      ...sound,
      takes: takes(sound.id).map((take) => ({
        ...take,
        // Read before the hero's voice was recast: it may not be adopted.
        otherVoice: sound.kind === 'voice' && take.voiceId !== chosenVoices[sound.voice]?.voiceId,
      })),
      variants: variantCount(sound, defaults),
    })),
    adopted: readJson(takesPath, {}),
    originals: readJson(join(here, 'original-analysis.json'), {}),
  };
}

const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.mp3': 'audio/mpeg' };

function serve(port) {
  const pages = { '/': 'review.html', '/review.mjs': 'review.mjs', '/trim.mjs': 'trim.mjs' };
  const server = createServer(async (req, res) => {
    const reply = (status, body, type = 'application/json') => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && pages[url.pathname]) {
        const file = join(here, pages[url.pathname]);
        return reply(200, readFileSync(file), types[extname(file)]);
      }
      if (req.method === 'GET' && url.pathname === '/api/state') return reply(200, state());
      if (req.method === 'GET' && url.pathname.startsWith('/media/')) {
        const file = resolve(audio, decodeURIComponent(url.pathname.slice('/media/'.length)));
        if (!file.startsWith(audio + sep) || !existsSync(file))
          return reply(404, { error: 'not found' });
        return reply(200, readFileSync(file), types[extname(file)] ?? 'application/octet-stream');
      }
      if (req.method !== 'POST') return reply(404, { error: 'not found' });
      let text = '';
      for await (const chunk of req) text += chunk;
      const body = text ? JSON.parse(text) : {};
      const logs = [];
      const log = (line) => logs.push(line);
      if (url.pathname === '/api/adopt') adopt(body);
      else if (url.pathname === '/api/drop') drop(body.id, body.take);
      else if (url.pathname === '/api/voice') await chooseVoice(body.voice, body.generatedVoiceId);
      else if (url.pathname === '/api/design') await design(body.voice, log);
      else if (url.pathname === '/api/generate')
        await generate(pick([body.id]), { more: body.more ?? 0, log });
      else return reply(404, { error: 'not found' });
      return reply(200, { logs, state: state() });
    } catch (error) {
      return reply(500, { error: String(error.message ?? error) });
    }
  });
  // Only this machine may reach the page: it can spend credits and write into the project.
  server.listen(port, '127.0.0.1', () => console.log(`Review at http://127.0.0.1:${port}/`));
}

// --- Command line -------------------------------------------------------------------------------

function status() {
  const s = state();
  console.log(
    `assets: ${relative(root, s.assets) || s.assets}  key: ${s.keyReady ? 'set' : 'missing'}`,
  );
  for (const voice of s.voices) {
    console.log(
      `voice ${voice.name}: ${voice.chosen ? voice.chosen.voiceId : `not chosen (${voice.previews.length} previews)`}`,
    );
  }
  for (const sound of s.sounds) {
    const adopted = `${s.adopted[sound.id]?.length ?? 0}/${sound.variants}`;
    console.log(
      `${sound.id.padEnd(24)} ${sound.kind.padEnd(5)} takes ${String(sound.takes.length).padStart(2)}  adopted ${adopted}`,
    );
  }
}

const [command = 'status', ...rest] = process.argv.slice(2);
const flag = (name) => {
  const at = rest.indexOf(name);
  if (at < 0) return undefined;
  const [, value] = rest.splice(at, 2);
  return value;
};
if (!existsSync(join(assets, '.git'))) {
  console.error(`No asset repository at ${assets}: clone it there or set RUN_RAID_ASSETS`);
  process.exit(1);
}
try {
  if (command === 'status') status();
  else if (command === 'design') {
    const chosen = readJson(voicesPath, {});
    // Without names: only the voices that planned lines read, and that are not chosen yet.
    const needed = new Set(
      plan()
        .sounds.map((sound) => sound.voice)
        .filter(Boolean),
    );
    const names = rest.length ? rest : [...needed].filter((voice) => !chosen[voice]);
    for (const name of names) await design(name);
  } else if (command === 'generate') {
    const count = flag('--takes');
    const more = flag('--more');
    await generate(pick(rest), {
      count: count === undefined ? undefined : Number(count),
      more: more === undefined ? 0 : Number(more),
    });
  } else if (command === 'cast') {
    const [voice, generatedVoiceId] = rest;
    if (!voice || !generatedVoiceId) throw new Error('Usage: cast <voice> <preview id>');
    console.log(`${voice}: ${(await chooseVoice(voice, generatedVoiceId)).voiceId}`);
  } else if (command === 'adopt') {
    // A list of picks made elsewhere: [{ id, take, offset, duration, gain }, …]. With --replace,
    // the sounds it names drop their earlier takes first.
    const replace = rest.includes('--replace');
    const list = rest.find((arg) => arg !== '--replace');
    if (!list) throw new Error('Usage: adopt <picks.json> [--replace]');
    const picks = readJson(resolve(list));
    if (replace) for (const id of new Set(picks.map((choice) => choice.id))) drop(id);
    for (const choice of picks) adopt(choice);
    console.log(`adopted ${picks.length} takes`);
  } else if (command === 'review') serve(Number(flag('--port') ?? 5390));
  else throw new Error(`Unknown command ${command}`);
} catch (error) {
  console.error(String(error.message ?? error));
  process.exit(1);
}
