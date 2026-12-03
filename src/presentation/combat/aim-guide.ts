import { combatLeapHeight } from '#game/combat/combatant-height.ts';
import type { CombatAim } from '#game/combat/combat-state.ts';
import type { Vec3 } from '#engine-interface/vec3.ts';

const leapSegments = 24;
// Local +Z spans the cast distance. Height stays in metres at every range.
export const aimPolylines = [
  {
    id: 'leap',
    name: 'leap trajectory',
    color: '#62f5cf',
    points: Array.from({ length: leapSegments + 1 }, (_, index) => {
      const z = index / leapSegments;
      return { x: 0, y: combatLeapHeight(z), z };
    }),
  },
] as const;

export interface AimPolylinePose {
  id: (typeof aimPolylines)[number]['id'];
  position: Vec3;
  yaw: number;
  length: number;
}

export function bindAimPolylines(
  create: (shape: (typeof aimPolylines)[number]) => (pose?: AimPolylinePose) => void,
) {
  const lines = aimPolylines.map((shape) => ({ id: shape.id, apply: create(shape) }));
  return (poses: readonly AimPolylinePose[]) => {
    for (const line of lines) line.apply(poses.find((pose) => pose.id === line.id));
  };
}

export const aimSectorSegments = 32;
export function sampleAimSector<T>(angles: readonly number[], pointAt: (angle: number) => T): T[] {
  const start = Math.min(...angles);
  const end = Math.max(...angles);
  return Array.from({ length: aimSectorSegments + 1 }, (_, index) =>
    pointAt(start + ((end - start) * index) / aimSectorSegments),
  );
}

export function aimGuideStyle(aim: CombatAim) {
  const { kind, status, point, range, radius, origin } = aim;
  const end = aim.dash?.end ?? aim.blinkEnd;
  const landing = kind === 'leap' && status === 'ready' ? (aim.landingImpact ?? aim.landing) : null;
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
    lines: landing
      ? [
          {
            id: 'leap' as const,
            position: { x: origin.x, y: 0.12, z: origin.z },
            yaw: Math.atan2(landing.x - origin.x, landing.z - origin.z),
            length: Math.hypot(landing.x - origin.x, landing.z - origin.z),
          },
        ]
      : [],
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
