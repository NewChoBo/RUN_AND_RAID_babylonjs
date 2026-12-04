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

/**
 * The same cracks as centre lines for a unit radius, with the width of each line. Engines that
 * draw lines instead of the triangle mesh lose only the taper toward each tip.
 */
export function groundCrackLines(): readonly {
  readonly points: readonly { readonly x: number; readonly z: number }[];
  readonly width: number;
}[] {
  const lines: { points: { x: number; z: number }[]; width: number }[] = [];
  for (const [index, length] of rays.entries()) {
    const angle = (index * Math.PI * 2) / rays.length + (index % 2) * 0.18;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    const turn = index % 2 === 0 ? 1 : -1;
    const point = (distance: number, offset: number) => ({
      x: x * distance - z * offset * turn,
      z: z * distance + x * offset * turn,
    });
    const elbow = point(length * 0.34, 0.072);
    lines.push(
      {
        points: [point(0.022, 0), elbow, point(length * 0.65, -0.041), point(length, 0.1)],
        width: 0.02,
      },
      { points: [elbow, point(length * 0.71, 0.23)], width: 0.012 },
    );
  }
  return lines;
}
