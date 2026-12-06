// The review page served by `node tools/audio/elevenlabs.mjs review`.
import { analyseTake, describeTake } from './trim.mjs';

const $ = (id) => document.getElementById(id);
const audio = new AudioContext();
const decoded = new Map();
let state;
let playing;

function status(text, error = false) {
  $('status').textContent = text;
  $('status').className = error ? 'error' : '';
}

async function decode(url) {
  if (!decoded.has(url)) {
    decoded.set(
      url,
      fetch(url)
        .then((response) => response.arrayBuffer())
        .then((bytes) => audio.decodeAudioData(bytes))
        .then((buffer) => {
          const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
            buffer.getChannelData(i),
          );
          return {
            buffer,
            cut: analyseTake(channels, buffer.sampleRate),
            look: describeTake(channels, buffer.sampleRate),
          };
        }),
    );
  }
  return decoded.get(url);
}

/**
 * Play as the game will: from the trimmed start, for the trimmed length, at the adopted gain.
 * `whole` plays the file as recorded, from `from` seconds.
 */
async function play(url, whole = false, from = 0) {
  await audio.resume();
  const { buffer, cut } = await decode(url);
  playing?.stop();
  const source = audio.createBufferSource();
  const gain = audio.createGain();
  source.buffer = buffer;
  gain.gain.value = whole ? 1 : cut.gain;
  source.connect(gain).connect(audio.destination);
  if (whole) source.start(0, from);
  else source.start(0, cut.offset, cut.duration);
  playing = source;
}

/** Length, level and brightness, to set a candidate beside the original. */
const measures = (look) =>
  `${look.seconds.toFixed(2)}초 · RMS ${look.rmsDb}dB · 밝기 ${look.centroidHz.toLocaleString()}Hz`;

const originalUrl = (key) => `/media/original/${key}.mp3`;

/** The original game's recording of a moment, from a phase inside it when one is named. */
function originalRow(key, at, label) {
  const original = state.originals[key];
  const row = element('div', 'take original');
  row.append(element('span', 'name', `원작 ${key}${at ? ` · ${at}초` : ''}`));
  if (!original?.usable) {
    row.append(element('span', 'info', original?.reason ?? '원작 표본 없음'));
    return row;
  }
  row.append(button(label ?? '▶ 원작', () => play(originalUrl(key), true, at ?? 0)));
  const notes = [measures(original)];
  if (original.speech) notes.push('말소리 섞임');
  row.append(element('span', 'info', notes.join(' · ')));
  return row;
}

async function post(path, body, message) {
  status(message);
  document.querySelectorAll('button').forEach((button) => (button.disabled = true));
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    state = result.state;
    status(result.logs.at(-1) ?? '완료');
  } catch (error) {
    status(String(error.message ?? error), true);
  }
  render();
}

function button(label, onClick, primary = false) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = label;
  if (primary) element.className = 'primary';
  element.addEventListener('click', onClick);
  return element;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderVoices(hero) {
  const section = $('voices');
  section.replaceChildren(element('h2', '', '목소리'));
  for (const voice of state.voices) {
    if (hero && voice.name !== hero) continue;
    const card = element('div', voice.chosen ? 'card adopted' : 'card');
    const title = element('div', 'title');
    title.append(element('strong', '', voice.name));
    const standing = voice.locked
      ? '고정됨 · 채택한 대사가 있음'
      : voice.chosen
        ? '결정됨'
        : '미정';
    title.append(element('span', voice.chosen ? 'chip good' : 'chip', standing));
    if (voice.chosen) {
      const { model, settings } = voice.chosen;
      title.append(element('span', 'chip', `${model} · 안정성 ${settings?.stability ?? '-'}`));
    }
    card.append(title, element('p', 'prompt', voice.description));
    for (const preview of voice.previews) {
      const chosen = voice.chosen?.generatedVoiceId === preview.generatedVoiceId;
      const row = element('div', chosen ? 'take chosen' : 'take');
      row.append(element('span', 'name', preview.generatedVoiceId.slice(0, 18)));
      row.append(
        button('▶ 듣기', () => play(`/media/voices/${voice.name}/${preview.name}.mp3`, true)),
      );
      if (!chosen && !voice.locked) {
        row.append(
          button('이 목소리로 결정', () =>
            post(
              '/api/voice',
              { voice: voice.name, generatedVoiceId: preview.generatedVoiceId },
              `${voice.name} 목소리를 저장하는 중…`,
            ),
          ),
        );
      }
      card.append(row);
    }
    if (!voice.locked) {
      const actions = element('div', 'actions');
      actions.append(
        button(
          voice.previews.length ? '미리듣기 더 뽑기' : '미리듣기 뽑기',
          () => post('/api/design', { voice: voice.name }, `${voice.name} 미리듣기를 만드는 중…`),
          !voice.previews.length,
        ),
      );
      card.append(actions);
    }
    section.append(card);
  }
}

const lastPlayed = new Map();

/** Play one adopted take at random, never the one just heard while another exists: as the game does. */
function playRandom(id, variants) {
  const choices =
    variants.length > 1 ? variants.filter((v) => v.take !== lastPlayed.get(id)) : variants;
  const variant = choices[Math.floor(Math.random() * choices.length)];
  lastPlayed.set(id, variant.take);
  status(`${variant.take} 재생`);
  return play(`/media/candidates/${id}/${variant.take}.mp3`);
}

function renderSounds(hero, pendingOnly) {
  const section = $('sounds');
  section.replaceChildren(element('h2', '', '효과음·음성'));
  for (const sound of state.sounds) {
    const adopted = state.adopted[sound.id] ?? [];
    const done = adopted.length >= sound.variants;
    if ((hero && sound.hero !== hero) || (pendingOnly && done)) continue;
    const card = element('div', done ? 'card adopted' : 'card');
    const title = element('div', 'title');
    title.append(element('strong', '', sound.id));
    title.append(
      element('span', 'chip', sound.kind === 'sfx' ? '효과음' : `음성 · ${sound.voice}`),
    );
    title.append(element('span', 'chip', sound.event));
    title.append(
      element('span', done ? 'chip good' : 'chip', `채택 ${adopted.length}/${sound.variants}`),
    );
    card.append(title, element('p', 'prompt', sound.prompt ?? sound.text));
    if (sound.reference) {
      card.append(originalRow(sound.reference.original, sound.reference.at));
    }
    for (const take of sound.takes) {
      const url = `/media/candidates/${sound.id}/${take.name}.mp3`;
      const chosen = adopted.some((variant) => variant.take === take.name);
      const row = element('div', chosen ? 'take chosen' : 'take');
      const info = element('span', 'info', '');
      row.append(element('span', 'name', take.name));
      row.append(button('▶ 게임처럼', () => play(url)));
      row.append(button('원본', () => play(url, true)));
      row.append(info);
      if (take.otherVoice && !chosen) {
        row.append(element('span', 'chip', '다른 목소리 · 채택 불가'));
      } else if (chosen) {
        row.append(
          button('채택 취소', () =>
            post('/api/drop', { id: sound.id, take: take.name }, '채택 취소하는 중…'),
          ),
        );
      } else {
        row.append(
          button(
            '채택',
            async () => {
              const { cut } = await decode(url);
              await post(
                '/api/adopt',
                { id: sound.id, take: take.name, ...cut },
                `${take.name} 채택하는 중…`,
              );
            },
            !done,
          ),
        );
      }
      decode(url).then(({ buffer, cut, look }) => {
        info.textContent = `${buffer.duration.toFixed(2)}초 → ${measures(look)} · 음량 ×${cut.gain}`;
      });
      card.append(row);
    }
    const waiting =
      sound.kind === 'voice' && !state.voices.find((v) => v.name === sound.voice)?.chosen;
    const actions = element('div', 'actions');
    if (adopted.length) {
      actions.append(button('▶ 랜덤 재생', () => playRandom(sound.id, adopted), true));
    }
    const more = button(
      sound.takes.length ? '후보 2개 더 뽑기' : '후보 뽑기',
      () =>
        post(
          '/api/generate',
          { id: sound.id, more: sound.takes.length ? 2 : 0 },
          `${sound.id} 후보를 만드는 중…`,
        ),
      !sound.takes.length,
    );
    more.disabled = waiting;
    if (waiting) more.title = '목소리를 먼저 결정하세요';
    actions.append(more);
    card.append(actions);
    section.append(card);
  }
}

/** Every recorded moment of the original game, by hero, with the phases read from its video. */
function renderOriginals(hero) {
  const section = $('originals');
  const entries = Object.entries(state.originals).filter(
    ([, original]) => !hero || original.hero === hero,
  );
  const usable = entries.filter(([, original]) => original.usable);
  section.replaceChildren(element('h2', '', `원작 표본 ${usable.length}/${entries.length}`));
  const details = element('details');
  details.append(element('summary', '', '원작 영상에서 잘라 낸 소리와 측정값'));
  for (const [key, original] of entries) {
    const card = element('div', 'card');
    const title = element('div', 'title');
    title.append(element('strong', '', key));
    title.append(element('span', 'chip', `${original.video} ${original.start}초`));
    card.append(title, element('p', 'prompt', original.title));
    card.append(originalRow(key));
    for (const phase of original.phases ?? []) {
      card.append(originalRow(key, phase.at, `▶ ${phase.label}`));
    }
    details.append(card);
  }
  section.append(details);
}

function render() {
  const hero = $('hero').value;
  renderVoices(hero);
  renderSounds(hero, $('pending').checked);
  renderOriginals(hero);
  if (!state.keyReady)
    status('ELEVENLABS_API_KEY가 없어 새로 뽑을 수 없습니다. 듣기·채택은 됩니다.', true);
}

state = await (await fetch('/api/state')).json();
const heroes = [
  ...new Set([
    ...state.sounds.map((sound) => sound.hero),
    ...Object.values(state.originals).map((original) => original.hero),
  ]),
];
$('hero').replaceChildren(new Option('전체', ''), ...heroes.map((hero) => new Option(hero, hero)));
$('hero').addEventListener('change', render);
$('pending').addEventListener('change', render);
render();
