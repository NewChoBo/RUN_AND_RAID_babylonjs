/**
 * What the surface of a protective shell is made of. `facets` is plates with bright seams, for
 * something hard. `ripple` is soft bands that drift, for water or light. `crackle` is thin
 * branching veins, for something charged. A shell with no surface is clear glass.
 */
export const barrierSurfaces = ['facets', 'ripple', 'crackle'] as const;
export type BarrierSurface = (typeof barrierSurfaces)[number];

function grain(a: number, b: number) {
  const value = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/** How near a point is to the nearest seam between cells, 0 on the seam. Repeats across U. */
function seam(u: number, v: number, columns: number, rows: number, wander: number) {
  const x = u * columns;
  const y = v * rows;
  let nearest = Infinity;
  let second = Infinity;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const cellX = Math.floor(x) + dx;
      const cellY = Math.floor(y) + dy;
      const wrapped = ((cellX % columns) + columns) % columns;
      // Offset every other row, so even cells make a honeycomb and wandering ones make veins.
      const px = cellX + 0.5 + (cellY % 2 ? 0.5 : 0) + wander * (grain(wrapped, cellY) - 0.5);
      const py = cellY + 0.5 + wander * (grain(wrapped + 17, cellY + 5) - 0.5);
      const distance = Math.hypot(x - px, y - py);
      if (distance < nearest) {
        second = nearest;
        nearest = distance;
      } else if (distance < second) second = distance;
    }
  return second - nearest;
}

/**
 * The opacity of a shell's surface, wrapped once around it: U runs around the shell and repeats,
 * V runs from its foot to its crown. Baked once for a surface.
 */
export function createBarrierMaskPixels(surface: BarrierSurface) {
  const width = 256;
  const height = 128;
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    // Thin out toward the poles, where the wrap pinches.
    const poles = Math.min(1, 6 * v, 6 * (1 - v));
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      let alpha: number;
      if (surface === 'facets') {
        // Plates: a bright line on every seam and a faint sheen across each plate.
        const edge = seam(u, v, 10, 6, 0);
        alpha = Math.max(0, 1 - edge / 0.07) ** 2 + 0.07;
      } else if (surface === 'ripple') {
        const wave = Math.sin(2 * Math.PI * (7 * v + 0.12 * Math.sin(2 * Math.PI * 3 * u)));
        alpha = 0.08 + 0.5 * Math.max(0, wave) ** 3;
      } else {
        // Veins: thin, uneven, and broken along their length.
        const edge = seam(u, v, 7, 4, 0.9);
        const broken = 0.5 + 0.5 * Math.sin(2 * Math.PI * (9 * u + 5 * v));
        alpha = Math.max(0, 1 - edge / 0.045) ** 2 * (0.45 + 0.55 * broken);
      }
      const offset = (y * width + x) * 4;
      pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 255;
      pixels[offset + 3] = Math.round(255 * Math.min(1, alpha) * poles);
    }
  }
  return { width, height, pixels };
}
