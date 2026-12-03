const rays = [0.74, 0.91, 0.61, 0.94, 0.78, 0.85, 0.68];

export function groundCrackTriangles(): readonly number[] {
  const vertices: number[] = [];
  for (const [index, length] of rays.entries()) {
    const angle = (index * Math.PI * 2) / rays.length + (index % 2) * 0.18;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    const turn = index % 2 === 0 ? 1 : -1;
    const point = (distance: number, offset: number, halfWidth: number) => {
      const lateral = offset * turn;
      return [
        [x * distance - z * (lateral - halfWidth), 0, z * distance + x * (lateral - halfWidth)],
        [x * distance - z * (lateral + halfWidth), 0, z * distance + x * (lateral + halfWidth)],
      ] as const;
    };
    const root = point(0.022, 0, 0.012);
    const elbow = point(length * 0.34, 0.072, 0.013);
    const bend = point(length * 0.65, -0.041, 0.009);
    const tip = point(length, 0.1, 0);
    const fork = point(length * 0.71, 0.23, 0);
    for (const [a, b] of [
      [root, elbow],
      [elbow, bend],
      [bend, tip],
      [elbow, fork],
    ] as const) {
      vertices.push(...a[0], ...a[1], ...b[0], ...a[1], ...b[1], ...b[0]);
    }
  }
  return vertices;
}
