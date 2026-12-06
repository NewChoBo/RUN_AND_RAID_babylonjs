// Where a generated one-shot starts and ends, and how loud to play it.
//
// The game plays an adopted take as it was generated, from `offset` for `duration` seconds at
// `gain` (src/content/combat/sound-takes.ts), so nothing is re-encoded. The review page and the
// tests both use this. docs/restoration/SOUND-PRODUCTION.md#생성-도구

/** Silence below this share of the take's peak is trimmed away. */
const floor = 0.02;
/** Kept before the first sound and after the last, in seconds, so attacks and tails stay whole. */
const lead = 0.005;
const tail = 0.04;
/** The loudness every take is brought to (RMS of its sounding part), and the peak it may reach. */
const targetRms = 0.18;
const ceiling = 0.95;

/**
 * @param {readonly Float32Array[]} channels
 * @param {number} sampleRate
 * @returns {{ offset: number, duration: number, gain: number, peak: number }}
 */
export function analyseTake(channels, sampleRate) {
  const length = Math.min(...channels.map((channel) => channel.length));
  const level = new Float32Array(length);
  for (const channel of channels) {
    for (let i = 0; i < length; i++) level[i] = Math.max(level[i], Math.abs(channel[i]));
  }
  let peak = 0;
  for (let i = 0; i < length; i++) peak = Math.max(peak, level[i]);
  if (!(peak > 0)) return { offset: 0, duration: length / sampleRate, gain: 1, peak: 0 };
  const threshold = peak * floor;
  let first = 0;
  while (first < length && level[first] < threshold) first++;
  let last = length - 1;
  while (last > first && level[last] < threshold) last--;
  const start = Math.max(0, first - Math.round(lead * sampleRate));
  const end = Math.min(length, last + 1 + Math.round(tail * sampleRate));
  let energy = 0;
  for (let i = start; i < end; i++) energy += level[i] * level[i];
  const rms = Math.sqrt(energy / Math.max(1, end - start));
  const gain = Math.min(ceiling / peak, targetRms / rms);
  const round = (value) => Math.round(value * 1000) / 1000;
  return {
    offset: round(start / sampleRate),
    duration: round((end - start) / sampleRate),
    gain: round(gain),
    peak: round(peak),
  };
}

const decibels = (value) => (value > 0 ? Math.round(20 * Math.log10(value) * 10) / 10 : -Infinity);

/** In-place radix-2 FFT of `re`/`im` (length a power of two). */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const step = (-2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < size / 2; k++) {
        const cos = Math.cos(step * k);
        const sin = Math.sin(step * k);
        const a = start + k;
        const b = a + size / 2;
        const tr = re[b] * cos - im[b] * sin;
        const ti = re[b] * sin + im[b] * cos;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

/**
 * What a take sounds like, to set candidates beside the original's recording: when it starts,
 * how long it sounds, its peak and RMS level (dBFS) and its brightness, the spectral centroid of
 * its sounding part in hertz. A recording mixed with music or speech reads brighter and longer.
 * @param {readonly Float32Array[]} channels
 * @param {number} sampleRate
 */
export function describeTake(channels, sampleRate) {
  const cut = analyseTake(channels, sampleRate);
  const start = Math.round(cut.offset * sampleRate);
  const end = Math.min(
    start + Math.round(cut.duration * sampleRate),
    Math.min(...channels.map((c) => c.length)),
  );
  const mono = new Float32Array(Math.max(0, end - start));
  for (const channel of channels) {
    for (let i = 0; i < mono.length; i++) mono[i] += channel[start + i] / channels.length;
  }
  let energy = 0;
  for (const value of mono) energy += value * value;
  const rms = Math.sqrt(energy / Math.max(1, mono.length));
  const size = 2048;
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  let weighted = 0;
  let total = 0;
  for (let from = 0; from + size <= mono.length || (from === 0 && mono.length); from += size / 2) {
    for (let i = 0; i < size; i++) {
      const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
      re[i] = (mono[from + i] ?? 0) * window;
      im[i] = 0;
    }
    fft(re, im);
    for (let bin = 1; bin < size / 2; bin++) {
      const magnitude = Math.hypot(re[bin], im[bin]);
      weighted += magnitude * ((bin * sampleRate) / size);
      total += magnitude;
    }
  }
  return {
    onset: cut.offset,
    seconds: cut.duration,
    peakDb: decibels(cut.peak),
    rmsDb: decibels(rms),
    centroidHz: total ? Math.round(weighted / total) : 0,
  };
}
