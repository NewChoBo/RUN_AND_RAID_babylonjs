import type { SwordStroke } from '#content/combat/hero-fx/types.ts';

export function swordStrokePixels(stroke: SwordStroke) {
  const width = 64;
  const rgba = new Uint8Array(width * 4);
  const stops = stroke.ink;
  let next = 1;
  for (let x = 0; x < width; x++) {
    const fraction = x / (width - 1);
    while (next < stops.length - 1 && fraction > stops[next]![0]) next++;
    const [start, rgbA, alphaA] = stops[next - 1]!;
    const [end, rgbB, alphaB] = stops[next]!;
    const t = (fraction - start) / (end - start);
    for (let c = 0; c < 3; c++) {
      const shift = 16 - c * 8;
      const a = (rgbA >> shift) & 0xff,
        b = (rgbB >> shift) & 0xff;
      rgba[4 * x + c] = Math.round(a + (b - a) * t);
    }
    rgba[4 * x + 3] = Math.round(255 * (alphaA + (alphaB - alphaA) * t));
  }
  return { width, rgba };
}
