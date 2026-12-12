/** sRGB hex to linear RGB from 0 to 1. */
export function linearRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.replace('#', '').slice(0, 6), 16);
  const channel = (shift: number) => {
    const srgb = ((value >> shift) & 255) / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return [channel(16), channel(8), channel(0)];
}

/** sRGB hex as the 0 to 1 channels Lite's Standard material takes, which it treats as gamma. */
export function srgbRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.replace('#', '').slice(0, 6), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

/**
 * sRGB hex in the space of the material colour it is mixed into: a glTF base colour is linear,
 * a Standard diffuse colour is gamma.
 */
export function surfaceRgb(
  hex: string,
  key: 'baseColorFactor' | 'diffuseColor',
): [number, number, number] {
  return key === 'baseColorFactor' ? linearRgb(hex) : srgbRgb(hex);
}
