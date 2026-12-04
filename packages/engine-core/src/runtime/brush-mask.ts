import { lightRoughnessLevel } from './light-mask.ts';

/** A repeatable value in [0, 1) for a pair of whole numbers. */
function grain(a: number, b: number) {
  const value = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/** Smooth noise along a row that repeats after `cycles` steps. */
function drift(position: number, cycles: number, row: number) {
  const whole = Math.floor(position);
  const t = position - whole;
  const ease = t * t * (3 - 2 * t);
  const from = grain(((whole % cycles) + cycles) % cycles, row);
  const to = grain((((whole + 1) % cycles) + cycles) % cycles, row);
  return from + (to - from) * ease;
}

/**
 * The opacity of a dry brush dragged along U: bristles of uneven weight run the length of the
 * stroke, each lifting off the surface in its own places, and both long edges are ragged. The
 * mask repeats along U, so a trail can pin it to where the stroke was laid. Roughness 0 is an
 * even stroke; 1 is the most broken.
 */
export function createBrushMaskPixels(roughness: number) {
  const width = 256;
  const height = 64;
  const level = lightRoughnessLevel(roughness);
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const across = (y + 0.5) / height;
    // Neighbouring bristles share some of their weight, so the streaks have width.
    const coarse = Math.floor(across * 9);
    const weight = 0.55 * grain(coarse, 7) + 0.45 * grain(y, 3);
    const cycles = 3 + Math.floor(4 * grain(coarse, 11));
    const shift = 8 * grain(y, 5);
    const side = Math.min(across, 1 - across);
    for (let x = 0; x < width; x++) {
      const along = x / width;
      const lift = drift(along * cycles + shift, cycles, coarse);
      const fine = drift(along * 24 + shift, 24, y);
      // A bristle prints where its pressure is above the level the roughness asks for.
      const pressure = 0.6 * lift + 0.25 * weight + 0.15 * fine;
      const printed = Math.min(1, Math.max(0, (pressure - 0.6 * level + 0.12) / 0.14));
      const reach = 0.04 + level * (0.1 + 0.16 * drift(along * 11 + 3, 11, 97));
      const edge = Math.min(1, side / reach);
      const body = 1 - level * 0.45 * (1 - weight);
      const offset = (y * width + x) * 4;
      pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 255;
      pixels[offset + 3] = Math.round(255 * body * (1 - level + level * printed) * edge);
    }
  }
  return { width, height, pixels };
}
