// Cut the original game's sound from its recorded videos and measure it, as references for the
// sounds we generate.
//
//   node tools/audio/originals.mjs
//
// Moments: every skill scene in src/features/shop/fx-review/original-scenes.json, the other and
// additional takes in original-audio.json beside it, and tools/audio/original-moments.json. Each
// video's audio track is in the private asset repository (`audio/sources/`); clips go to
// `audio/original/<moment>.mp3` there. What each sounds like (onset, length, level, brightness)
// and whether the video holds game sound at all goes to tools/audio/original-analysis.json.
// ffmpeg is read from FFMPEG, the PATH, or the copy under .asset-work/fancafe-capture.
// docs/restoration/SOUND-PRODUCTION.md#원작-표본
import console from 'node:console';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { describeTake } from './trim.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const review = join(root, 'src/features/shop/fx-review');
const assets = resolve(process.env.RUN_RAID_ASSETS || join(root, '..', 'RUN_AND_RAID_assets'));
const sources = join(assets, 'audio', 'sources');
const clips = join(assets, 'audio', 'original');
const output = join(here, 'original-analysis.json');
const rate = 44100;
/** A recording quieter than this holds no game sound: the video was captured without it. */
const silent = 0.01;

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));

function ffmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return 'ffmpeg';
  } catch {
    const folder = join(root, '.asset-work/fancafe-capture/tools/imageio_ffmpeg/binaries');
    const found =
      existsSync(folder) && readdirSync(folder).find((name) => name.startsWith('ffmpeg'));
    if (found) return join(folder, found);
    throw new Error('No ffmpeg: install it or set FFMPEG');
  }
}

/** Every moment to cut, keyed by name, with its scene's note and phases inside the clip. */
function moments() {
  const scenes = read(join(review, 'original-scenes.json'));
  const audio = read(join(review, 'original-audio.json'));
  const speech = new Set([...audio.muted, ...audio.withheldSkills]);
  const found = {};
  const add = (key, moment, title) => {
    const phases = (audio.phases[key] ?? []).map(({ at, label }) => ({
      at: Math.round((at - moment.start) * 1000) / 1000,
      label,
    }));
    found[key] = {
      hero: key.split('-')[0],
      title: title ?? moment.title ?? moment.note ?? '',
      video: moment.video,
      start: moment.start,
      duration: moment.duration,
      ...(phases.length ? { phases } : {}),
      ...(speech.has(key) ? { speech: true } : {}),
    };
  };
  for (const [key, scene] of Object.entries(scenes)) if (scene?.video) add(key, scene);
  for (const list of Object.values(audio.other)) for (const moment of list) add(moment.id, moment);
  for (const [base, list] of Object.entries(audio.additional)) {
    for (const moment of list) add(moment.id, moment, `${found[base]?.title ?? base} (다른 실행)`);
  }
  for (const [key, moment] of Object.entries(read(join(here, 'original-moments.json')))) {
    add(key, moment);
  }
  return found;
}

/** The video's audio file and the video time it starts at (a clip saved from the middle). */
function source(video) {
  if (!existsSync(sources)) return undefined;
  for (const name of readdirSync(sources)) {
    const match = name.match(/^(.+?)(?:-(\d+(?:\.\d+)?))?\.(m4a|mp4|webm|opus)$/);
    if (match && match[1] === video)
      return { file: join(sources, name), offset: Number(match[2] ?? 0) };
  }
  return undefined;
}

const tool = ffmpeg();
mkdirSync(clips, { recursive: true });
const results = {};
for (const [key, moment] of Object.entries(moments())) {
  const audio = source(moment.video);
  if (!audio) {
    results[key] = { ...moment, usable: false, reason: '영상 소리 없음' };
    continue;
  }
  const cut = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-ss',
    String(Math.round((moment.start - audio.offset) * 10000) / 10000),
    '-i',
    audio.file,
    '-t',
    String(moment.duration),
    '-map',
    '0:a:0',
  ];
  const raw = execFileSync(
    tool,
    [...cut, '-ac', '1', '-ar', String(rate), '-f', 'f32le', 'pipe:1'],
    {
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  let peak = 0;
  for (const value of samples) peak = Math.max(peak, Math.abs(value));
  if (samples.length < rate * moment.duration * 0.9 || peak < silent) {
    results[key] = { ...moment, usable: false, reason: '게임 소리가 녹음되지 않은 영상' };
    continue;
  }
  execFileSync(tool, [
    ...cut,
    '-y',
    '-vn',
    '-c:a',
    'libmp3lame',
    '-b:a',
    '128k',
    join(clips, key + '.mp3'),
  ]);
  results[key] = { ...moment, usable: true, ...describeTake([samples], rate) };
}
const sorted = Object.fromEntries(Object.entries(results).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync(output, JSON.stringify(sorted, null, 2) + '\n');
const usable = Object.values(results).filter((r) => r.usable).length;
console.log(`${usable} of ${Object.keys(results).length} moments hold game sound`);
console.log(
  'silent:',
  Object.keys(results)
    .filter((k) => !results[k].usable)
    .join(' '),
);
