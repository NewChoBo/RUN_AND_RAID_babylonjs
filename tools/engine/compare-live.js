// The current code on one scripted session, drawn in a frame of the capture's size. The
// comparison page (compare.js) holds this frame and drives it through `globalThis.live`.
import { conformanceShots, openScripted, timeline } from './scripted-stages.js';

const { document, location, performance } = globalThis;
const params = new globalThis.URLSearchParams(location.search);
const [mode, renderer] = params.get('stage').split('/');
const shot = params.get('shot');

// Draw under the conditions of a capture, so the two sides differ only where the code does.
// One buffer pixel per capture pixel on any display.
Object.defineProperty(globalThis, 'devicePixelRatio', { value: 1 });
// The capture tool holds the page clock still between ticks; engines read it for their effects.
const captureClock = 3_600_000;
const loadedFor = performance.now.bind(performance);
let clock;
performance.now = () => clock ?? loadedFor();

const nextFrame = () => new Promise((resolve) => globalThis.requestAnimationFrame(resolve));

/** Open the session and bring it to the shot. Null when the renderer cannot show it here. */
async function open() {
  const canvas = document.querySelector('canvas');
  const session = await openScripted(mode, renderer, canvas);
  if (!session) return null;
  // Where the scripted session stands: the next timeline segment and the step inside it.
  let segment = 0;
  let step = 0;
  let tick = 0;
  let elapsed = 0;
  function advance() {
    // After the last segment the hero stands.
    const { ticks, shot: _, ...action } = timeline[segment] ?? { ticks: Infinity };
    // A cast is one press; movement and aim hold for the whole segment.
    tick = session.step({ ...action, cast: step === 0 ? action.cast : undefined }).tick;
    clock = captureClock + Math.round((++elapsed * 1000) / 30);
    if (++step >= ticks) {
      segment++;
      step = 0;
    }
  }
  clock = captureClock;
  if (mode === 'conformance') {
    const [, seconds, look] = conformanceShots.find(([name]) => name === shot);
    session.pose(seconds, look);
  } else {
    const until = timeline.findIndex((entry) => entry.shot === shot) + 1;
    while (segment < until) advance();
  }
  // Engines compile materials in the background: draw the same tick until they have had time.
  for (let settle = 0; settle < 20; settle++) {
    await nextFrame();
    session.redraw();
  }
  return {
    canvas,
    /** The session tick on screen. Undefined for the conformance scene, which has none. */
    tick: () => (mode === 'conformance' ? undefined : tick),
    /** Carry the scripted input on by one tick. */
    advance: mode === 'conformance' ? undefined : advance,
    redraw: session.redraw,
  };
}

globalThis.live = open();
