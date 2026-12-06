import type { Draw, PolylineDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { GroundAt } from './ground-aim.ts';

/** Project both edges of a strip independently, so a footprint can follow a slope. */
export function surfaceGuide(
  draw: Extract<Draw, { kind: 'ring' | 'disc' | 'sector' }>,
  groundAt: GroundAt,
  heightLimit = Infinity,
  centerFloor = groundAt(draw.center.x, draw.center.z),
): PolylineDraw[] {
  const { radius, center, ink } = draw;
  if (radius <= 0) return [];
  const outer = radius;
  const inner = draw.kind === 'ring' ? Math.max(0, radius - (draw.thickness ?? 0.06)) : 0;
  const bands = Math.max(1, Math.ceil((outer - inner) / 0.5));
  const halfAngle = draw.kind === 'sector' ? draw.halfAngle : Math.PI;
  const yaw = draw.kind === 'sector' ? draw.yaw : 0;
  const segments = Math.max(16, Math.min(180, Math.ceil((2 * halfAngle * radius) / 0.4)));
  const result: PolylineDraw[] = [];
  const surface = (x: number, z: number) => ({ x, z, y: center.y + groundAt(x, z) });
  const baseline = centerFloor + center.y;
  // Keep the radial strips inside the footprint. Only cells crossing a height boundary
  // need polygon clipping. Find their intersections on the terrain itself, including cliffs.
  const clip = (polygon: Vec3[], limit: number, sign: number) => {
    const inside = (p: Vec3) => sign * (p.y - limit) <= 0;
    const out: Vec3[] = [];
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[(i + polygon.length - 1) % polygon.length]!,
        b = polygon[i]!;
      if (inside(a) !== inside(b)) {
        let good = inside(a) ? a : b,
          bad = inside(a) ? b : a;
        for (let j = 0; j < 9; j++) {
          const mid = surface((good.x + bad.x) / 2, (good.z + bad.z) / 2);
          if (inside(mid)) good = mid;
          else bad = mid;
        }
        out.push(good);
      }
      if (inside(b)) out.push(b);
    }
    return out;
  };
  const clippedPoints: Vec3[] = [],
    clippedOffsets: Vec3[] = [];
  const zero = { x: 0, y: 0, z: 0 };
  const pair = (a: Vec3, b: Vec3) => ({
    middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 },
    offset: { x: (b.x - a.x) / 2, y: (b.y - a.y) / 2, z: (b.z - a.z) / 2 },
  });
  for (let band = 0; band < bands; band++) {
    const r0 = inner + ((outer - inner) * band) / bands;
    const r1 = inner + ((outer - inner) * (band + 1)) / bands;
    let points: Vec3[] = [],
      offsets: Vec3[] = [];
    const flush = () => {
      if (points.length >= 2)
        result.push({ kind: 'polyline', points, offsets, closed: false, width: r1 - r0, ink });
      points = [];
      offsets = [];
    };
    const edge = (i: number) => {
      const angle = yaw - halfAngle + (2 * halfAngle * i) / segments;
      const at = (r: number) =>
        surface(center.x + Math.sin(angle) * r, center.z + Math.cos(angle) * r);
      return [at(r0), at(r1)] as const;
    };
    let previous = edge(0);
    for (let i = 1; i <= segments; i++) {
      const next = edge(i);
      const corners = [previous[0], previous[1], next[1], next[0]];
      if (corners.every((p) => Math.abs(p.y - baseline) <= heightLimit)) {
        if (!points.length) {
          const first = pair(...previous);
          points.push(first.middle);
          offsets.push(first.offset);
        }
        const last = pair(...next);
        points.push(last.middle);
        offsets.push(last.offset);
      } else {
        flush();
        const face = clip(clip(corners, baseline - heightLimit, -1), baseline + heightLimit, 1);
        // Zero-width joins let disjoint triangles share one draw without joining their areas.
        for (let j = 2; j < face.length; j++) {
          const a = face[0]!,
            b = face[j - 1]!,
            c = face[j]!;
          const side = pair(b, c);
          clippedPoints.push(a, side.middle, b);
          clippedOffsets.push(zero, side.offset, zero);
        }
      }
      previous = next;
    }
    flush();
  }
  if (clippedPoints.length)
    result.push({
      kind: 'polyline',
      points: clippedPoints,
      offsets: clippedOffsets,
      closed: false,
      width: 1,
      ink,
    });
  return result;
}
