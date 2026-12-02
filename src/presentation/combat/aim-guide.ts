import type { CombatAim } from '#game/combat/combat-state.ts';

export function aimGuideStyle(aim: CombatAim) {
  const { kind, status, point, range, radius, origin } = aim;
  const end = aim.dash?.end ?? aim.blinkEnd;
  const footprint =
    point &&
    (kind === 'leap' ||
      kind === 'field' ||
      kind === 'pulse' ||
      (status === 'ready' && (kind === 'ward' || kind === 'target')))
      ? { point: aim.landingImpact ?? point, radius: radius || 0.8 }
      : null;
  return {
    color:
      kind === 'direction'
        ? '#82e6ed'
        : status !== 'ready'
          ? '#ff727b'
          : aim.count === 0 && !aim.allies
            ? '#ffe099'
            : '#62f5cf',
    extent:
      kind !== 'pulse' && aim.flight?.guide !== 'sector' ? { point: origin, radius: range } : null,
    footprint,
    field: kind === 'field' && point && radius > 0 ? { point, radius } : null,
    landing: kind === 'leap' && status === 'ready' ? (aim.landingImpact ?? aim.landing) : null,
    arrival: kind === 'target' && status === 'ready' ? end : null,
  };
}

const straight = [0];
export function aimFlight(aim: CombatAim) {
  const target = aim.kind === 'target' && aim.status === 'ready' && (aim.dash?.end || aim.flight);
  const point = aim.dash?.end ?? aim.point;
  if (!point || (aim.kind !== 'direction' && !target)) return;
  const x = point.x - aim.origin.x;
  const z = point.z - aim.origin.z;
  const distance = Math.hypot(x, z);
  if (distance < 0.000001) return;
  return {
    distance: aim.dash ? distance : aim.range,
    yaw: Math.atan2(x, z),
    angles: aim.flight?.angles ?? straight,
    sector: aim.flight?.guide === 'sector',
  };
}
