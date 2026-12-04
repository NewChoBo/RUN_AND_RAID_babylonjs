import type { AreaFlameStyle } from '#content/combat/hero-fx/types.ts';
import { fadeOut } from '@run-and-raid/engine-core/runtime/envelope.ts';

export function sampleAreaFlames(
  style: AreaFlameStyle,
  radius: number,
  age: number,
  reducedMotion: boolean,
) {
  const rise = reducedMotion ? 0.72 : Math.min(1, 0.35 + (0.65 * age) / style.riseSeconds);
  const fade = fadeOut(age / style.seconds);
  return {
    rim: { color: style.rim.color, opacity: style.rim.opacity * fade },
    flames: style.flames.map(({ offset: [x, z], width, height }) => ({
      x: x * radius,
      z: z * radius,
      width: width * (0.8 + 0.2 * rise),
      height: height * rise,
      opacity: fade,
    })),
  };
}
