export const survivalTerrain = {
  background: '#212e26',
  outsideSize: 200,
  outsideY: -0.12,
  subdivisions: 120,
  repeatMetres: 5,
  grass: '#8ca66e',
  path: '#b0a07a',
  edge: '#64794e',
  stone: '#7d796a',
} as const;

const pathDistance = (x: number, z: number) =>
  Math.min(Math.abs(x - 4 * Math.sin(z / 13)), Math.abs(z - 3 * Math.sin(x / 10)));

export function terrainTint(x: number, z: number) {
  const boundary = pathDistance(x, z) + 0.25 * Math.sin(x * 1.7 + z * 0.9);
  return {
    blend: Math.max(0, Math.min(1, (2.9 - boundary) / 1.6)),
    shade: 0.88 + 0.07 * Math.sin(x * 0.42 + z * 0.18) + 0.05 * Math.cos(z * 0.7),
  };
}

export function* survivalTerrainProps() {
  for (let index = 0; index < 132; index++) {
    const spread = index < 24 ? 30 : 114;
    const x = ((index * 37 + 19) % spread) - spread / 2;
    const z = ((index * 73 + 11) % spread) - spread / 2;
    if (pathDistance(x, z) < 3 || Math.hypot(x, z) < 4) continue;
    yield {
      x,
      y: 0.06,
      z,
      depth: 0.43,
      yaw: index,
      kind: index % 3 ? 'scrub' : 'stone',
      width: 0.37 + (index % 4) * 0.18,
      height: 0.16 + (index % 5) * 0.08,
    } as const;
  }
}
