import type { PlacedBox, TerrainPoint3 } from './terrain.ts';

// Entry and exit times on one axis. A stationary point inside the slab stays there.
function entry(p: number, delta: number, half: number) {
  return delta
    ? (-Math.sign(delta) * half - p) / delta
    : Math.abs(p) <= half
      ? -Infinity
      : Infinity;
}

export function boxContact(a: TerrainPoint3, dx: number, dy: number, dz: number, box: PlacedBox) {
  const x = a.x - box.x,
    z = a.z - box.z;
  const halfY = (box.top - box.bottom) / 2,
    y = a.y - (box.bottom + halfY);
  const start = Math.max(0, entry(x, dx, box.halfX), entry(y, dy, halfY), entry(z, dz, box.halfZ));
  const end = Math.min(
    1,
    -entry(x, -dx, box.halfX),
    -entry(y, -dy, halfY),
    -entry(z, -dz, box.halfZ),
  );
  return start <= end ? start : null;
}

export function hitsBox(a: TerrainPoint3, dx: number, dy: number, dz: number, box: PlacedBox) {
  return boxContact(a, dx, dy, dz, box) !== null;
}

export function diskTouches(x: number, z: number, radius: number, box: PlacedBox) {
  const edgeX = Math.max(0, Math.abs(x - box.x) - box.halfX);
  const edgeZ = Math.max(0, Math.abs(z - box.z) - box.halfZ);
  return edgeX * edgeX + edgeZ * edgeZ <= radius * radius;
}

// Sweep the centre against the rectangle expanded by the radius. Between two faces
// the actual boundary is a quarter circle around their shared corner.
export function diskEntry(
  centreX: number,
  centreZ: number,
  dx: number,
  dz: number,
  radius: number,
  box: PlacedBox,
) {
  const x = centreX - box.x;
  const z = centreZ - box.z;
  const hx = box.halfX + radius,
    hz = box.halfZ + radius;
  const start = Math.max(0, entry(x, dx, hx), entry(z, dz, hz));
  const end = Math.min(1, -entry(x, -dx, hx), -entry(z, -dz, hz));
  if (start > end) return Infinity;
  const px = x + start * dx,
    pz = z + start * dz;
  // A body already embedded may escape. At a touching face only inward motion is blocked.
  if (start === 0) {
    const nx = x - Math.max(-box.halfX, Math.min(box.halfX, x));
    const nz = z - Math.max(-box.halfZ, Math.min(box.halfZ, z));
    const d2 = nx * nx + nz * nz;
    if (
      d2 < radius * radius ||
      (d2 === radius * radius &&
        (radius ? nx * dx + nz * dz >= 0 : end === 0 || (Math.abs(x) < hx && Math.abs(z) < hz)))
    )
      return Infinity;
  }
  if (Math.abs(px) <= box.halfX || Math.abs(pz) <= box.halfZ) return start;
  const cx = x - Math.sign(px) * box.halfX,
    cz = z - Math.sign(pz) * box.halfZ;
  const a = dx * dx + dz * dz,
    b = cx * dx + cz * dz;
  const disc = b * b - a * (cx * cx + cz * cz - radius * radius);
  if (disc < 0 || !a) return Infinity;
  const contact = (-b - Math.sqrt(disc)) / a;
  return contact >= start && contact <= end ? contact : Infinity;
}
