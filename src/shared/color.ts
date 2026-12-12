import { clamp01 } from './math.ts';

/** A colour channel from 0 to 1 as two hex digits, clamped into range. */
export const hexByte = (share: number) =>
  Math.round(clamp01(share) * 255)
    .toString(16)
    .padStart(2, '0');

/** `#rrggbb` from red, green and blue between 0 and 1. */
export const rgbHex = (red: number, green: number, blue: number) =>
  '#' + hexByte(red) + hexByte(green) + hexByte(blue);
