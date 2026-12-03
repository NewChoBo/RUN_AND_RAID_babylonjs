import type { LightPattern } from '#engine-interface/fx.ts';

export function lightRoughnessLevel(roughness: number) {
  return Number.isFinite(roughness) ? Math.round(4 * Math.max(0, Math.min(1, roughness))) / 4 : 0;
}

function lightAlpha(shape: LightPattern, u: number, v: number, roughness: number) {
  const radiusSquared = u * u + v * v;
  if (radiusSquared >= 1) return 0;

  let texture = 1;
  if (roughness > 0 && radiusSquared > 0) {
    const radius = Math.sqrt(radiusSquared);
    const angle = Math.atan2(v, u);
    const fringe = 0.2 * Math.sin(17 * angle) + 0.12 * Math.cos(29 * angle + radius * 36);
    const warp = 1 + roughness * radius * fringe;
    u *= warp;
    v *= warp;
    const flecks = (1 + Math.sin(74 * u + Math.cos(53 * v)) * Math.cos(68 * v - 13 * u)) / 2;
    texture -= 0.9 * roughness * radius * flecks;
  }

  const r2 = u * u + v * v;
  const edge = Math.max(0, 1 - r2);
  switch (shape) {
    case 'glint': {
      const rays = Math.exp(-125 * u * u) + Math.exp(-240 * v * v);
      return texture * edge ** 2 * Math.min(1, rays + 0.18 * edge ** 3);
    }
    case 'haze': {
      const bend = u - 0.24 * Math.sin(4 * v + 0.6);
      return (
        texture * edge ** 2 * Math.exp(-3 * bend * bend) * (0.8 + 0.2 * Math.sin(8 * u - 3 * v))
      );
    }
    case 'mist': {
      const curl = u + 0.34 * Math.sin(4.5 * v);
      const wisps = 0.69 + 0.19 * Math.sin(9 * curl + 4 * v) + 0.12 * Math.cos(13 * v);
      return texture * edge ** 2 * Math.exp(-1.8 * curl * curl) * wisps;
    }
    case 'status-spread': {
      const radius = Math.sqrt(r2);
      const angle = Math.atan2(v, u);
      const length = 0.81 + 0.13 * Math.sin(7 * angle + 1.2);
      const ray = 0.5 + 0.5 * Math.cos(14 * angle + 0.75 * Math.sin(5 * angle) - radius);
      const falloff = Math.max(0, 1 - radius / length);
      return texture * Math.min(1, 0.27 * edge ** 5 + ray ** (3 + 8 * radius) * falloff ** 1.25);
    }
    case 'fire-rim': {
      const radius = Math.sqrt(r2);
      const angle = Math.atan2(v, u);
      const flame = 0.5 + 0.5 * Math.sin(21 * angle + 0.9 * Math.sin(9 * angle) - 19 * radius);
      const bed = Math.exp(-70 * (radius - 0.76) ** 2);
      const tongues = flame ** 2.3 * Math.exp(-37 * (radius - 0.8 - flame * 0.08) ** 2);
      return texture * Math.min(1, (0.54 * bed + 0.65 * tongues + 0.28 * edge ** 2) * edge * 3);
    }
    case 'halo':
      return texture * edge ** 3;
  }
}

/** Baked when a light style is first used. Draws and replay seeks share the same mask. */
export function createLightMaskPixels(shape: LightPattern, roughness: number) {
  const size = shape === 'status-spread' || shape === 'fire-rim' ? 128 : 64;
  const pixels = new Uint8Array(size * size * 4);
  const level = lightRoughnessLevel(roughness);
  for (let y = 0; y < size; y++) {
    const v = ((y + 0.5) * 2) / size - 1;
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) * 2) / size - 1;
      const offset = (y * size + x) * 4;
      pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 255;
      pixels[offset + 3] = Math.round(255 * lightAlpha(shape, u, v, level));
    }
  }
  return { size, pixels };
}
