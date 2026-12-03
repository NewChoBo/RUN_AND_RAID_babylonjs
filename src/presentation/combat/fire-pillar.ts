import type { FirePillarStyle } from '#content/combat/hero-fx/types.ts';
import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { CombatAction } from '#game/combat/combat-state.ts';

/**
 * The fire pillar of a cue at match time `now`. The radius is the cue's hit circle and the
 * clock starts on its damage tick, so both renderers draw the same warning, hit and fade.
 */
export function firePillarFrame(
  cue: CombatAction,
  now: number,
  tickRate: number,
  reducedMotion: boolean,
) {
  const style = skillFx(cue.skillId)?.firePillar;
  const radius = cue.footprint?.radius;
  if (!style || !radius) return;
  const age = (now - (cue.fieldImpactTick ?? cue.tick)) / tickRate;
  const sample = sampleFirePillar(style, radius, age, reducedMotion);
  return sample && { style, ...sample };
}

export function sampleFirePillar(
  style: FirePillarStyle,
  radius: number,
  age: number,
  reducedMotion: boolean,
) {
  const fade = 1 - Math.max(0, age) / style.seconds;
  if (fade <= 0) return;
  const erupting = age >= 0;
  const rise = reducedMotion ? 0.72 : Math.min(1, 0.2 + age / style.riseSeconds);
  const ribbon = style.ribbon;
  const debris = style.debris;
  const debrisAge = (age - debris.delaySeconds) / (style.seconds - debris.delaySeconds);
  const { warning, strikeRim, curtain } = style;
  // Before the hit the rim breathes at 1.5 Hz; on the hit it flares and then fades with the fire.
  const breath = reducedMotion
    ? 1
    : 1 - (warning.pulse ?? 0) * (0.5 + 0.5 * Math.cos(age * 3 * Math.PI));
  const strike =
    erupting && strikeRim && age < strikeRim.seconds
      ? strikeRim.opacity * (1 - age / strikeRim.seconds)
      : 0;
  const flameOpacity = style.flameOpacity ?? 1;
  return {
    radius,
    erupting,
    rimOpacity: erupting ? Math.max(warning.opacity * fade, strike) : warning.opacity * breath,
    glowOpacity: erupting ? style.glow.opacity * fade : style.glow.warningOpacity,
    flames: erupting
      ? style.flames.map(({ offset: [x, z], width, height }) => ({
          x: x * radius,
          z: z * radius,
          width: width * (0.7 + 0.3 * rise),
          height: height * rise,
          opacity: fade * flameOpacity,
          coreOpacity: reducedMotion ? 0 : style.core.opacity * fade * flameOpacity,
        }))
      : [],
    // The wall of fire stands on the hit circle, so its edge reads as the damage range.
    curtain:
      erupting && curtain
        ? Array.from({ length: curtain.count }, (_, i) => {
            const angle = (2 * Math.PI * (i + 0.5 * (i % 2))) / curtain.count;
            const [low, high] = curtain.height;
            const height =
              (low + ((high - low) * ((i * 7) % curtain.count)) / curtain.count) * rise;
            return {
              x: Math.cos(angle) * radius * curtain.radiusScale,
              z: Math.sin(angle) * radius * curtain.radiusScale,
              width: curtain.width * (0.75 + 0.25 * rise),
              height,
              opacity: curtain.opacity * fade,
            };
          })
        : [],
    ribbons:
      erupting && !reducedMotion
        ? ribbon.colors.map((_, index) => ({
            radius: radius * ribbon.radiusScale * (0.77 + 0.23 * rise),
            height: ribbon.height * rise,
            y: index * 0.23,
            yaw: age * ribbon.spin + index * 0.52,
            opacity: ribbon.opacity * fade,
          }))
        : [],
    debris:
      debrisAge >= 0 && !reducedMotion
        ? Array.from({ length: debris.count }, (_, i) => {
            const angle = (2 * Math.PI * i) / debris.count + i * 0.17;
            const distance = radius * debris.radiusScale * (0.18 + 0.82 * debrisAge);
            const lift = 4 * debrisAge * (1 - debrisAge);
            return {
              x: distance * Math.cos(angle),
              y: (0.5 + (i % 4) * 0.16) * debris.height * lift,
              z: distance * Math.sin(angle),
              size: debris.size * (0.65 + (i % 3) * 0.23),
              roll: age * (4 + i),
              yaw: angle + age * 3,
              opacity: Math.min(1, debrisAge * 8, (1 - debrisAge) * 4),
            };
          })
        : [],
  };
}

export function firePillarRibbonPath(turns: number, widthRatio: number) {
  return Array.from({ length: 41 }, (_, i) => {
    const height = i / 40;
    const angle = height * 2 * Math.PI * turns;
    const radius = 1 - 0.18 * height;
    return {
      x: radius * Math.cos(angle),
      y: height,
      z: radius * Math.sin(angle),
      width: widthRatio * Math.sin(height * Math.PI),
    };
  });
}
