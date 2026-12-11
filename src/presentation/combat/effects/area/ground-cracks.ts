const rays = [0.74, 0.91, 0.61, 0.94, 0.78, 0.85, 0.68];

/**
 * Cracks from a centre for a unit radius: each line through its points, with the sideways reach of
 * the crack at each point. The cracks taper to nothing at their tips.
 */
export function groundCrackLines(): readonly {
  readonly points: readonly { readonly x: number; readonly z: number }[];
  readonly across: readonly { readonly x: number; readonly z: number }[];
}[] {
  const lines: { points: { x: number; z: number }[]; across: { x: number; z: number }[] }[] = [];
  for (const [index, length] of rays.entries()) {
    const angle = (index * Math.PI * 2) / rays.length + (index % 2) * 0.18;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    const turn = index % 2 === 0 ? 1 : -1;
    const point = (distance: number, offset: number) => ({
      x: x * distance - z * offset * turn,
      z: z * distance + x * offset * turn,
    });
    const side = (halfWidth: number) => ({ x: -z * halfWidth, z: x * halfWidth });
    const elbow = point(length * 0.34, 0.072);
    lines.push(
      {
        points: [point(0.022, 0), elbow, point(length * 0.65, -0.041), point(length, 0.1)],
        across: [side(0.012), side(0.013), side(0.009), side(0)],
      },
      { points: [elbow, point(length * 0.71, 0.23)], across: [side(0.013), side(0)] },
    );
  }
  return lines;
}
