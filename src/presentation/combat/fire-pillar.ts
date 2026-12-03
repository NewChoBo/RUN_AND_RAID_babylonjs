import type { FirePillarStyle } from '#content/combat/hero-fx/types.ts';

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
  return {
    radius,
    rimOpacity: style.warning.opacity * fade,
    glowOpacity: erupting ? style.glow.opacity * fade : style.glow.warningOpacity,
    flames: erupting
      ? style.flames.map(({ offset: [x, z], width, height }) => ({
          x: x * radius,
          z: z * radius,
          width: width * (0.7 + 0.3 * rise),
          height: height * rise,
          opacity: fade,
          coreOpacity: reducedMotion ? 0 : style.core.opacity * fade,
        }))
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
