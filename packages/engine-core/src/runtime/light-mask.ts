import type { LightPattern } from '../fx.ts';

export function lightRoughnessLevel(roughness: number) {
  return Number.isFinite(roughness) ? Math.round(4 * Math.max(0, Math.min(1, roughness))) / 4 : 0;
}

function lightAlpha(shape: LightPattern, pointU: number, pointV: number, roughness: number) {
  let u = pointU;
  let v = pointV;
  const radiusSquared = u * u + v * v;
  if (radiusSquared >= 1 && shape !== 'flame') return 0;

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
      // The burning band sits just inside the edge, so the edge of the light is the edge of the
      // area it marks, and thinner flames cover the floor inside it.
      const bed = Math.exp(-70 * (radius - 0.9) ** 2);
      const tongues = flame ** 2.3 * Math.exp(-37 * (radius - 0.86 - flame * 0.08) ** 2);
      const floor = 0.2 + 0.22 * flame * (0.4 + 0.6 * radius);
      const rim = Math.min(1, (1 - radius) * 14);
      return texture * Math.min(1, 0.6 * bed + 0.7 * tongues + floor) * rim;
    }
    case 'frost': {
      // Shards of uneven length reach out to the edge over a thin sheet of ice. They are densest
      // near the edge, so a frozen patch keeps its outline while it thins.
      const radius = Math.sqrt(r2);
      const angle = Math.atan2(v, u);
      const spoke =
        0.5 + 0.5 * Math.cos(23 * angle + 1.3 * Math.sin(7 * angle) + 2.2 * Math.sin(11 * radius));
      const reach = 0.92 + 0.06 * Math.sin(9 * angle + 0.6);
      const shard =
        spoke ** 2.2 * Math.min(1, Math.max(0, (reach - radius) * 14)) * (0.2 + 0.8 * radius);
      const sheet = 0.3 * Math.min(1, (0.99 - radius) * 25);
      return texture * Math.min(1, Math.max(0, sheet) + 0.85 * shard);
    }
    case 'burst': {
      // Light thrown outward from a point: it fills the whole area, in uneven rays that separate
      // toward the edge, over a brighter middle. A halo is only lit near its centre; this is the
      // body of a burst that has to show how far it reaches.
      const radius = Math.sqrt(r2);
      const angle = Math.atan2(v, u);
      const ray = 0.5 + 0.5 * Math.cos(13 * angle + 1.7 * Math.sin(5 * angle) + 4 * radius);
      const rays = 1 - (0.25 + 0.55 * radius) * (1 - ray ** 1.5);
      const rim = Math.min(1, (1 - radius) * 7);
      return texture * Math.min(1, (0.42 + 0.3 * radius) * rays + 0.4 * edge ** 3) * rim;
    }
    case 'void': {
      // Darkness that covers what is under it: all but opaque in the middle, and toward the edge
      // three arms that wind inward with thinner dark between them. It is drawn over the picture,
      // not added to it, so a dark ink makes a hole in the ground.
      const radius = Math.sqrt(r2);
      const angle = Math.atan2(v, u);
      const arm = 0.5 + 0.5 * Math.cos(3 * angle + 7 * radius);
      const rim = Math.min(1, (1 - radius) * 9);
      return texture * 0.97 * (1 - 0.45 * radius * (1 - arm)) * rim;
    }
    case 'gloom': {
      // A puff of darkness: dense through its middle and soft all the way out, a little lopsided
      // so that puffs laid over one another do not read as discs. Laid over the picture.
      const radius = Math.sqrt(r2);
      const angle = Math.atan2(v, u);
      const lobes = 0.82 + 0.18 * Math.cos(3 * angle + 4 * radius);
      return texture * 0.92 * edge ** 1.3 * lobes;
    }
    case 'flame': {
      // A tongue of fire standing on its sprite's bottom edge: a broad ember bed narrowing into an
      // off-centre, curling tip. It ignores the circle the other patterns fill.
      const height = (v + 1) / 2;
      const width = Math.sin(Math.PI * height) ** 0.47 * (1 - 0.78 * height);
      const bend = height * (0.23 * Math.sin(7 * height) + 0.16 * Math.sin(14 * height));
      const offset = width > 0 ? (u - bend) / width : 2;
      const heat = Math.max(0, 1 - offset * offset);
      return Math.max(0, texture) * 0.86 * heat * Math.min(1, height * 14, (1 - height) * 7);
    }
    case 'halo':
      return texture * edge ** 3;
  }
}

/** Baked when a light style is first used. Draws and replay seeks share the same mask. */
export function createLightMaskPixels(shape: LightPattern, roughness: number) {
  // Patterns with fine structure cover areas many metres across and need the detail.
  const size =
    shape === 'fire-rim' || shape === 'frost' || shape === 'burst' || shape === 'void'
      ? 256
      : shape === 'status-spread'
        ? 128
        : 64;
  const pixels = new Uint8Array(size * size * 4);
  const level = lightRoughnessLevel(roughness);
  for (let y = 0; y < size; y++) {
    const v = ((y + 0.5) * 2) / size - 1;
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) * 2) / size - 1;
      const offset = (y * size + x) * 4;
      pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 255;
      // A rough edge can push a pattern's rim below zero; a byte array would wrap that to opaque.
      pixels[offset + 3] = Math.round(
        255 * Math.max(0, Math.min(1, lightAlpha(shape, u, v, level))),
      );
    }
  }
  return { size, pixels };
}
