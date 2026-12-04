// The live comparison page: a saved baseline capture beside the current code, which runs in a
// frame (compare-live.js) up to the same tick of the same scripted session.
//
//   node tools/engine/capture-baseline.mjs --live [baseline label]
//
// docs/architecture/ENGINE-ROADMAP.md
import { conformanceShots, stages, timeline } from './scripted-stages.js';

const { document, location } = globalThis;
const size = { width: 1280, height: 720 };
const params = new globalThis.URLSearchParams(location.search);
const label = params.get('baseline') ?? 'phase1';
const [mode, renderer] = (params.get('stage') ?? 'survival/three').split('/');
const shotNames =
  mode === 'conformance'
    ? conformanceShots.map(([name]) => name)
    : timeline.flatMap(({ shot }) => (shot ? [shot] : []));
const shot = shotNames.includes(params.get('shot')) ? params.get('shot') : shotNames[0];
const folder = `/output/playwright/engine-baseline/${encodeURIComponent(label)}/`;

const element = (id) => document.querySelector('#' + id);
const status = element('status');
const beforeImage = document.querySelector('#before img');
const beforeCaption = document.querySelector('#before figcaption');
const afterCaption = document.querySelector('#after figcaption');
const ghost = element('ghost');
const marks = element('marks');
const split = element('split');

/** Reload on another baseline, stage or shot: every stage starts from a fresh session. */
function show(change) {
  const next = new globalThis.URLSearchParams({
    baseline: label,
    stage: `${mode}/${renderer}`,
    shot,
  });
  for (const [key, value] of Object.entries(change)) next.set(key, value);
  location.search = next.toString();
}

element('baseline').value = label;
element('baseline').addEventListener('change', (event) => show({ baseline: event.target.value }));
for (const [name, renderers] of Object.entries(stages))
  for (const engine of renderers) {
    const option = document.createElement('option');
    option.value = option.textContent = `${name}/${engine}`;
    option.selected = name === mode && engine === renderer;
    element('stage').append(option);
  }
// A stage has its own shot names; an unknown one falls back to the first.
element('stage').addEventListener('change', (event) => show({ stage: event.target.value }));
for (const name of shotNames) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = name;
  button.setAttribute('aria-pressed', String(name === shot));
  button.addEventListener('click', () => show({ shot: name }));
  element('shots').append(button);
}

// Both sides keep the capture's size and are scaled to the space they have.
for (const fit of document.querySelectorAll('.fit')) {
  const scale = () =>
    (fit.firstElementChild.style.transform = `scale(${fit.clientWidth / size.width})`);
  new globalThis.ResizeObserver(scale).observe(fit);
  scale();
}

function layout() {
  const overlaid = element('overlay').checked;
  element('panes').classList.toggle('overlaid', overlaid);
  ghost.hidden = !overlaid || beforeImage.hidden;
  split.hidden = !overlaid;
  // The baseline covers the left of the boundary, the live frame shows to its right.
  ghost.style.clipPath = `inset(0 ${100 - split.value}% 0 0)`;
}
element('overlay').addEventListener('change', layout);
split.addEventListener('input', layout);

const file = `${mode}-${renderer}-${shot}.png`;
const baselineShown = new Promise((resolve) => {
  beforeImage.addEventListener('load', () => resolve(true));
  beforeImage.addEventListener('error', () => resolve(false));
});
beforeImage.src = ghost.src = folder + file;
if (await baselineShown) {
  // A folder without a manifest, or a page served in its place, still shows its picture.
  const manifest = await globalThis
    .fetch(folder + 'manifest.json')
    .then((response) => response.json())
    .catch(() => null);
  const saved = manifest?.shots?.find((entry) => entry.file === file);
  beforeCaption.append(
    Object.assign(document.createElement('strong'), { textContent: '기준' }),
    ` · 저장된 캡처 ${label}` +
      (manifest ? ` · 리비전 ${manifest.revision}` : '') +
      (saved?.tick ? ` · tick ${saved.tick}` : ''),
  );
} else {
  beforeImage.hidden = true;
  beforeCaption.textContent =
    `기준 캡처 "${label}"에 이 화면이 없습니다. 기준으로 삼을 리비전에서 ` +
    `npx -y -p playwright node tools/engine/capture-baseline.mjs ${label} 로 만듭니다.`;
}
layout();

function describe(text) {
  afterCaption.replaceChildren(
    Object.assign(document.createElement('strong'), { textContent: '현재' }),
    ` · ${text}`,
  );
}

describe('불러오는 중');
const frame = element('live');
const loaded = new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
frame.src =
  './compare-live.html?' +
  new globalThis.URLSearchParams({ capture: '1', stage: `${mode}/${renderer}`, shot });
await loaded;
let live;
try {
  live = await frame.contentWindow.live;
} catch (error) {
  describe('열지 못했습니다');
  status.textContent = String(error?.message ?? error);
  throw error;
}
if (!live) {
  describe(`${renderer} 렌더러는 이 PC에서 ${mode} 장면을 열 수 없습니다`);
} else {
  const held = () => {
    const tick = live.tick();
    describe(`이 페이지에서 실행 중 · ${renderer}` + (tick === undefined ? '' : ` · tick ${tick}`));
  };
  held();

  function pixels(source) {
    const canvas = new globalThis.OffscreenCanvas(size.width, size.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(source, 0, 0, size.width, size.height);
    return context.getImageData(0, 0, size.width, size.height).data;
  }
  /** The same measure as the capture tool's `--compare`, over the baseline and the live frame. */
  function measure() {
    if (beforeImage.hidden) return (element('difference').textContent = '기준 캡처가 없습니다');
    const before = pixels(beforeImage);
    // A canvas may keep its picture only until the browser shows it: draw, then read at once.
    live.redraw();
    const after = pixels(live.canvas);
    const context = marks.getContext('2d');
    const mark = context.createImageData(size.width, size.height);
    let total = 0;
    let changed = 0;
    for (let index = 0; index < before.length; index += 4) {
      const red = Math.abs(before[index] - after[index]);
      const green = Math.abs(before[index + 1] - after[index + 1]);
      const blue = Math.abs(before[index + 2] - after[index + 2]);
      total += red + green + blue;
      if (Math.max(red, green, blue) <= 24) continue;
      changed++;
      mark.data.set([255, 0, 200, 200], index);
    }
    context.putImageData(mark, 0, 0);
    const count = size.width * size.height;
    element('difference').textContent =
      `평균 ${(total / (count * 3)).toFixed(2)}/255 · ` +
      `달라진 화소 ${((100 * changed) / count).toFixed(2)}%`;
  }
  element('measure').addEventListener('click', measure);
  element('highlight').addEventListener('change', (event) => {
    if (event.target.checked) measure();
    marks.hidden = !event.target.checked;
  });

  let playing;
  element('play').hidden = !live.advance;
  element('play').addEventListener('click', (event) => {
    const start = !playing;
    event.currentTarget.setAttribute('aria-pressed', String(start));
    event.currentTarget.textContent = start ? '멈춤' : '이어서 진행';
    if (!start) {
      globalThis.clearInterval(playing);
      playing = undefined;
      return;
    }
    // The scripted input carries on from this tick.
    playing = globalThis.setInterval(() => {
      live.advance();
      held();
    }, 1000 / 30);
  });
  status.textContent =
    '왼쪽은 저장된 기준 캡처, 오른쪽은 현재 코드가 같은 입력으로 같은 틱까지 실행한 화면입니다.';
}
